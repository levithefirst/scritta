// Checks the /api/rpc function against made-up nodes: allow list, limits, and moving on to the next node. No network needed.
//   node e2e/rpc.mjs
import assert from "node:assert/strict";
import { keccak256 } from "viem";
import rpc from "../api/rpc.ts";

let nodes = {}; // host prefix => (call) => answer, or a function that throws
const asked = [];
globalThis.fetch = async (url, { body }) => {
  const calls = JSON.parse(body);
  const name = Object.keys(nodes).find((key) => url.includes(key));
  asked.push([name ?? "down", calls.length]);
  if (!name) throw new TypeError("fetch failed");
  return Response.json(calls.map((call) => ({ jsonrpc: "2.0", id: call.id, ...nodes[name](call) })).reverse());
};
const post = async (body, raw) => {
  asked.length = 0;
  const response = await rpc.fetch(new Request("http://x/api/rpc", { method: "POST", body: raw ? body : JSON.stringify(body) }));
  assert.equal(response.headers.get("cross-origin-resource-policy"), "same-origin");
  return { status: response.status, json: await response.json() };
};
const call = (id, method = "eth_chainId", params = []) => ({ jsonrpc: "2.0", id, method, params });
const ok = () => ({ result: "0x61" });

nodes = { publicnode: ok };
assert.deepEqual((await post(call(7))).json, { jsonrpc: "2.0", id: 7, result: "0x61" });
assert.deepEqual((await post([call("a"), call("a"), call(3)])).json.map((r) => r.id), ["a", "a", 3]);
assert.equal((await post(call(1, "eth_accounts"))).json.error.code, -32601);
assert.equal(asked.length, 0, "a refused method never reaches a node");
const mixed = (await post([call(1), call(2, "debug_traceCall"), null])).json;
assert.deepEqual([mixed[0].result, mixed[1].error.code, mixed[2].error.code], ["0x61", -32601, -32600]);
assert.equal((await post("{", true)).status, 400);
assert.equal((await post(Array.from({ length: 21 }, (_, i) => call(i)))).status, 400);
assert.equal((await post(call(1, "eth_call", ["x".repeat(70_000)]))).status, 413);
assert.equal((await rpc.fetch(new Request("http://x/api/rpc"))).status, 405);

nodes = { "dataseed.bnbchain": ok };
assert.equal((await post(call(1))).json.result, "0x61", "the second node answers when the first is down");
nodes = { publicnode: ({ method }) => (method === "eth_getLogs" ? { error: { code: -32005, message: "limit exceeded" } } : ok()), drpc: () => ({ result: [] }) };
assert.deepEqual((await post([call(1), call(2, "eth_getLogs")])).json.map((r) => r.result), ["0x61", []]);
assert.deepEqual(asked.map(([, count]) => count), [2, 1, 1, 1], "only the open call moves on");
nodes = { drpc: ok };
assert.equal((await post(Array.from({ length: 10 }, (_, i) => call(i)))).json.every((r) => r.result === "0x61"), true);
assert.deepEqual(asked.filter(([name]) => name === "drpc").map(([, count]) => count), [3, 3, 3, 1]);
nodes = { publicnode: () => ({ error: { code: 3, message: "execution reverted", data: "0x767ca957" } }), drpc: ok };
assert.equal((await post(call(1, "eth_call"))).json.error.data, "0x767ca957", "a revert is an answer");
assert.equal(asked.length, 1);
nodes = {};
assert.equal((await post(call(1))).json.error.code, -32603);

// The first node takes the transaction but its reply is lost. The second one calls it a repeat.
nodes = { "dataseed.bnbchain": ({ method, params }) => (method === "eth_sendRawTransaction" ? { error: { code: -32000, message: "nonce too low" } } : { result: { hash: params[0] } }) };
assert.equal((await post(call(1, "eth_sendRawTransaction", ["0xabcd"]))).json.result, keccak256("0xabcd"));
nodes = { publicnode: () => ({ error: { code: -32000, message: "nonce too low" } }) };
assert.equal((await post(call(1, "eth_sendRawTransaction", ["0xabcd"]))).json.error.message, "nonce too low");
console.log("ok rpc");
