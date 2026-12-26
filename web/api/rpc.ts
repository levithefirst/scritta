import { keccak256, type Hex } from "viem";

// A same-origin door to BSC Testnet (chain 97). Phones on some mobile networks cannot reach a public node
// directly, so the page asks this function first and the function asks the nodes, one after the other.
// "batch" is the most calls a node takes in one request.
const NODES = [
  { url: "https://bsc-testnet-rpc.publicnode.com", batch: 10 },
  { url: "https://bsc-testnet-dataseed.bnbchain.org", batch: 10 },
  { url: "https://bsc-testnet.bnbchain.org", batch: 10 },
  { url: "https://bsc-testnet.drpc.org", batch: 3 },
];
const NODE_TIMEOUT_MS = 3500;
const MAX_BYTES = 64 * 1024;
const MAX_CALLS = 20;
const METHODS = new Set([
  "eth_call", "eth_getTransactionByHash", "eth_getTransactionReceipt", "eth_getLogs", "eth_blockNumber", "eth_chainId",
  "eth_getCode", "eth_getBalance", "eth_gasPrice", "eth_estimateGas", "eth_maxPriorityFeePerGas", "eth_feeHistory",
  "eth_getTransactionCount", "eth_sendRawTransaction",
]);

interface Call { jsonrpc: "2.0"; id: number; method: string; params: unknown[] }
interface Answer { result?: unknown; error?: { code: number; message: string; data?: unknown } }

const refuse = (code: number, message: string): Answer => ({ error: { code, message } });

// These errors are an answer: every node would say the same (a revert, bad parameters, a nonce that is too low).
// Everything else, such as a rate limit, is the node's own problem, so the next node is asked.
const isFinal = ({ error }: Answer) => !error || error.code === 3 || error.code === -32000 || error.code === -32602;

async function ask(url: string, calls: Call[]): Promise<Map<number, Answer>> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(calls),
      signal: AbortSignal.timeout(NODE_TIMEOUT_MS),
    });
    const answers: unknown = await response.json();
    if (!Array.isArray(answers)) return new Map();
    return new Map(answers.filter((a) => a && ("result" in a || a.error)).map((a) => [a.id, a.error ? { error: a.error } : { result: a.result }]));
  } catch {
    return new Map(); // no answer, too slow, or not JSON
  }
}

/** Asks node after node until every call has a final answer. */
async function relay(calls: Call[]): Promise<Map<number, Answer>> {
  const answers = new Map<number, Answer>();
  let open = calls;
  for (const [turn, node] of NODES.entries()) {
    if (open.length === 0) break;
    const parts = Array.from({ length: Math.ceil(open.length / node.batch) }, (_, i) => open.slice(i * node.batch, (i + 1) * node.batch));
    for (const part of await Promise.all(parts.map((part) => ask(node.url, part)))) {
      for (const [id, answer] of part) answers.set(id, answer);
    }
    if (turn > 0) await Promise.all(open.map((call) => recognizeSent(node.url, call, answers)));
    open = open.filter(({ id }) => !answers.has(id) || !isFinal(answers.get(id)!));
  }
  return answers;
}

/** A node can take a transaction and then not reply. The next node calls it a repeat, although it was sent. */
async function recognizeSent(url: string, { id, method, params }: Call, answers: Map<number, Answer>) {
  if (method !== "eth_sendRawTransaction" || !/already known|nonce too low/i.test(answers.get(id)?.error?.message ?? "")) return;
  const hash = keccak256(params[0] as Hex);
  const found = await ask(url, [{ jsonrpc: "2.0", id, method: "eth_getTransactionByHash", params: [hash] }]);
  if (found.get(id)?.result) answers.set(id, { result: hash });
}

const reply = (body: unknown, status = 200, headers = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", "Cross-Origin-Resource-Policy": "same-origin", ...headers } });
const reject = (code: number, message: string, status: number, headers = {}) =>
  reply({ jsonrpc: "2.0", id: null, ...refuse(code, message) }, status, headers);

async function handle(request: Request): Promise<Response> {
  if (request.method !== "POST") return reject(-32600, "Send a JSON-RPC request with POST.", 405, { Allow: "POST" });
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return reject(-32600, "The request is too large.", 413);
  const text = await request.text();
  if (text.length > MAX_BYTES) return reject(-32600, "The request is too large.", 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return reject(-32700, "This is not valid JSON.", 400);
  }
  const items: unknown[] = Array.isArray(body) ? body : [body];
  if (items.length === 0 || items.length > MAX_CALLS) return reject(-32600, `Send 1 to ${MAX_CALLS} calls.`, 400);

  // The nodes see our own numbering, so two callers' equal ids inside a batch cannot mix.
  const refused = new Map<number, Answer>();
  const calls: Call[] = [];
  items.forEach((item, id) => {
    const { method, params = [] } = (item ?? {}) as { method?: unknown; params?: unknown };
    if (typeof method !== "string" || !Array.isArray(params)) refused.set(id, refuse(-32600, "This is not a JSON-RPC call."));
    else if (!METHODS.has(method)) refused.set(id, refuse(-32601, `The method ${method.slice(0, 40)} is not available here.`));
    else if (method === "eth_sendRawTransaction" && !/^0x([0-9a-f]{2})+$/i.test(String(params[0]))) refused.set(id, refuse(-32602, "This is not a signed transaction."));
    else calls.push({ jsonrpc: "2.0", id, method, params });
  });
  const answers = await relay(calls);
  const replies = items.map((item, id) => ({
    jsonrpc: "2.0",
    id: (item as { id?: unknown } | null)?.id ?? null,
    ...(refused.get(id) ?? answers.get(id) ?? refuse(-32603, "No BSC Testnet node answered.")),
  }));
  return reply(Array.isArray(body) ? replies : replies[0]);
}

export default { fetch: handle };
