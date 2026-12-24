// Day-1 gate: runs the canonical 4-company cycle with real transactions and records the evidence.
//
//   node script/live-gate.mjs            BSC Testnet, needs DEPLOYER_PRIVATE_KEY (see README)
//   node script/live-gate.mjs --local    same steps on a prepared local anvil node
//
// The four company keys are derived from the deployer key, so no other secret is stored.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { concat, decodeErrorResult, encodeFunctionData, formatEther, keccak256, parseEventLogs, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { ADDRESSES, assertTestnet, EXPLORER, loadEnvFile, LOCAL, publicClient, sdkFor, timed, tokenAbi, walletFor } from "./stack.mjs";

const here = new URL(".", import.meta.url);
const env = { ...loadEnvFile(new URL("../../.env.testnet", here).pathname), ...process.env };
const artifact = (file, name) => JSON.parse(readFileSync(new URL(`../out/${file}/${name}.json`, here)));
const clearingArtifact = artifact("ScrittaClearing.sol", "ScrittaClearing");
const { abi } = clearingArtifact;

const USDC = 1_000_000n;
const NAMES = ["A", "B", "C", "D"];
const PHASE = { Funding: 3, Settled: 6 };
// The 8 obligations in 6 pair entries: x, y, what x owes y, what y owes x, in cUSDC.
// Every pair files, so the entries themselves say nothing about who trades with whom.
const PAIRS = [
  [0, 1, 20_000n, 0n], [1, 2, 25_000n, 0n], [2, 3, 15_000n, 0n],
  [3, 0, 20_000n, 0n], [0, 2, 10_000n, 5_000n], [1, 3, 15_000n, 10_000n],
];
const EXPECTED_NET = [-5_000n, -10_000n, 15_000n, 0n];
const WRAP = 40_000n * USDC; // differs from every obligation, because wrapping is public

const key = LOCAL
  ? "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" // public anvil test key
  : env.DEPLOYER_PRIVATE_KEY;
if (!key) throw new Error("DEPLOYER_PRIVATE_KEY is not set. See README, live scenario.");
const deployer = privateKeyToAccount(key.startsWith("0x") ? key : `0x${key}`);
const companies = NAMES.map((name) => privateKeyToAccount(keccak256(concat([key.startsWith("0x") ? key : `0x${key}`, stringToHex(`scritta-company-${name}`)]))));

const record = { chainId: LOCAL ? 31337 : 97, startedAt: new Date().toISOString(), transactions: [], checks: {}, latency: {} };
let gasPrice = 0n;

function explain(error) {
  const data = error.walk?.((e) => typeof e.data === "string")?.data ?? error.data;
  try {
    const { errorName, args } = decodeErrorResult({ abi, data });
    return `${errorName}(${args?.join(", ") ?? ""})`;
  } catch {
    return error.shortMessage ?? error.message;
  }
}

const nonces = new Map();
async function nextNonce(address) {
  if (!nonces.has(address)) nonces.set(address, publicClient.getTransactionCount({ address, blockTag: "pending" }));
  const current = nonces.get(address);
  nonces.set(address, current.then((n) => n + 1));
  return current;
}

// Sends one transaction. expectRevert sends it with fixed gas, so the refusal itself lands on-chain.
async function send(label, account, request, { expectRevert = false } = {}) {
  const base = { account: account.address, to: request.to, data: request.data, value: request.value };
  let reason;
  if (expectRevert) {
    reason = await publicClient.call(base).then(() => null, explain);
    if (!reason) throw new Error(`${label}: expected a refusal but the call succeeds`);
  }
  // Public RPC nodes can lag a block behind each other, so an estimate gets three tries.
  let gas = expectRevert ? 600_000n : undefined;
  for (let attempt = 1; !gas; ++attempt) {
    try {
      gas = ((await publicClient.estimateGas(base)) * 120n) / 100n;
    } catch (error) {
      if (LOCAL || attempt === 3) throw new Error(`${label}: ${explain(error)}`);
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
  const start = performance.now();
  const nonce = await nextNonce(account.address);
  const hash = await walletFor(account).sendTransaction({ ...base, account, gas, gasPrice, nonce });
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000, confirmations: LOCAL ? 1 : 2 });
  const seconds = Number(((performance.now() - start) / 1000).toFixed(2));
  const wanted = expectRevert ? "reverted" : "success";
  record.transactions.push({ label, hash, status: receipt.status, gasUsed: Number(receipt.gasUsed), seconds, ...(reason && { reason }) });
  console.log(`${receipt.status.padEnd(8)} ${String(receipt.gasUsed).padStart(8)} gas ${seconds}s ${label}${reason ? ` -> ${reason}` : ""}`);
  if (receipt.status !== wanted) throw new Error(`${label}: status ${receipt.status}, wanted ${wanted}`);
  return receipt;
}

let clearing = LOCAL ? undefined : env.SCRITTA_CLEARING;
let token = ADDRESSES.cUSDCMock;
const call = (functionName, args) => ({ to: clearing, data: encodeFunctionData({ abi, functionName, args }) });
const onToken = (to, functionName, args) => ({ to, data: encodeFunctionData({ abi: tokenAbi, functionName, args }) });
const read = (functionName, args) => publicClient.readContract({ address: clearing, abi, functionName, args });
const expect = (condition, message) => {
  if (!condition) throw new Error(`check failed: ${message}`);
};

// The coprocessor needs a moment to publish a new ciphertext, so decryption is retried.
async function patiently(label, work) {
  const started = performance.now();
  for (let attempt = 1; ; ++attempt) {
    try {
      const value = await work();
      record.latency[label] = Number(((performance.now() - started) / 1000).toFixed(2));
      return value;
    } catch (error) {
      if (attempt === 6) throw new Error(`${label}: ${error.message} ${error.cause?.message ?? ""}`);
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}

async function main() {
  await assertTestnet();
  gasPrice = await publicClient.getGasPrice();
  const startBalance = await publicClient.getBalance({ address: deployer.address });
  console.log(`deployer ${deployer.address} has ${formatEther(startBalance)} native, gas price ${gasPrice}`);
  const sdks = companies.map(sdkFor);
  const publicSdk = sdkFor(deployer);

  // ---- deploy and fund
  if (LOCAL) {
    // The local FHEVM stack calls Foundry's cheatcode address to pause gas metering. Anvil has no
    // code there, so a stub that returns nothing stands in for it.
    await publicClient.request({ method: "anvil_setCode", params: ["0x7109709ECfa91a80626fF3989D68f67F5b1DD12D", "0x00"] });
    const mock = await send("deploy local token", deployer, { data: artifact("MockConfidentialToken.sol", "MockConfidentialToken").bytecode.object });
    token = mock.contractAddress;
  }
  if (!clearing) {
    const { encodeDeployData } = await import("viem");
    const data = encodeDeployData({ abi, bytecode: clearingArtifact.bytecode.object, args: [token] });
    clearing = (await send("deploy ScrittaClearing", deployer, { data })).contractAddress;
  }
  record.clearing = clearing;
  record.token = token;
  record.companies = Object.fromEntries(NAMES.map((name, i) => [name, companies[i].address]));
  console.log(`clearing ${clearing}`);

  const perCompany = gasPrice * BigInt(env.COMPANY_GAS_BUDGET ?? 12_000_000);
  await Promise.all(companies.map(async (company, i) => {
    const missing = perCompany - (await publicClient.getBalance({ address: company.address }));
    if (missing > 0n) await send(`gas for ${NAMES[i]}`, deployer, { to: company.address, value: missing });
  }));

  const until = Math.floor(Date.now() / 1000) + 86_400;
  await Promise.all(companies.map(async (company, i) => {
    if (LOCAL) {
      const mintAbi = artifact("MockConfidentialToken.sol", "MockConfidentialToken").abi;
      await send(`${NAMES[i]} gets test cUSDC`, deployer, { to: token, data: encodeFunctionData({ abi: mintAbi, functionName: "mint", args: [company.address, WRAP] }) });
    } else if (BigInt(await publicClient.readContract({ address: token, abi: tokenAbi, functionName: "confidentialBalanceOf", args: [company.address] })) === 0n) {
      await send(`${NAMES[i]} mints test USDC`, company, onToken(ADDRESSES.usdcMock, "mint", [company.address, WRAP]));
      await send(`${NAMES[i]} approves the wrapper`, company, onToken(ADDRESSES.usdcMock, "approve", [token, WRAP]));
      await send(`${NAMES[i]} wraps to cUSDC`, company, onToken(token, "wrap", [company.address, WRAP]));
    }
    await send(`${NAMES[i]} sets clearing as token operator`, company, onToken(token, "setOperator", [clearing, until]));
  }));

  // ---- open and join
  const opened = await send("open cycle", deployer, call("openCycle", [companies.map((c) => c.address), 3600, 3600, 3600]));
  const cycleId = parseEventLogs({ abi, logs: opened.logs, eventName: "CycleOpened" })[0].args.cycleId;
  record.cycleId = Number(cycleId);
  await Promise.all(companies.map((c, i) => send(`${NAMES[i]} joins`, c, call("join", [cycleId]))));

  // ---- encrypt: each company encrypts all of its own numbers under one proof
  // A files a false A-B entry: "B owes me 50,000". C and D first disagree: C says 15,000, D says 1,500.
  const FAKE = [0n, 50_000n];
  const WRONG = 1_500n;
  const wanted = NAMES.map((_, who) => [
    ...PAIRS.flatMap(([x, y, xOwes, yOwes], i) =>
      x === who ? [[`file-${i}`, [xOwes, yOwes]]] : y === who ? [[`file-${i}`, [yOwes, xOwes]]] : []),
    ...(who === 0 ? [["fake", FAKE]] : []),
    ...(who === 3 ? [["wrong", [0n, WRONG]]] : []),
    ["deposit", [EXPECTED_NET[who] < 0n ? -EXPECTED_NET[who] : 0n]],
  ]);
  const inputs = await Promise.all(sdks.map(async (sdk, who) => {
    const { encryptedValues, inputProof } = await patiently(`encrypt inputs of ${NAMES[who]}`, () => sdk.encrypt({
      values: wanted[who].flatMap(([, amounts]) => amounts.map((amount) => ({ type: "euint64", value: amount * USDC }))),
      contractAddress: clearing,
      userAddress: companies[who].address,
    }));
    let next = 0;
    return Object.fromEntries(wanted[who].map(([name, amounts]) => [name, [...amounts.map(() => encryptedValues[next++]), inputProof]]));
  }));
  const idOf = (receipt) => parseEventLogs({ abi, logs: receipt.logs, eventName: "PairProposed" })[0].args.entryId;
  const address = (i) => companies[i].address;
  const REFUSED = 4;
  const statusOf = async (id) => (await read("getEntry", [cycleId, id])).status;
  const openMatches = async (label, ids) => {
    const handles = await Promise.all(ids.map(async (id) => (await read("getEntry", [cycleId, id])).matched));
    const opened = await patiently(`KMS opens ${label}`, () => publicSdk.decryption.decryptPublicValues(handles));
    const results = handles.map((handle) => Boolean(opened.clearValues[handle]));
    await send(`open ${label} with KMS proof`, deployer, call("resolveMatches", [cycleId, ids, results, opened.decryptionProof]));
    return results;
  };

  // ---- (a) dual-sign: a fake claim and a mismatch are refused, then 6 honest entries
  await Promise.all([
    (async () => {
      const id = idOf(await send("A files a fake debt of B", companies[0], call("submitPair", [cycleId, address(1), ...inputs[0].fake])));
      await send("A tries to confirm its own claim", companies[0], call("confirmPair", [cycleId, id, ...inputs[0].fake]), { expectRevert: true });
      await send("B rejects the fake debt", companies[1], call("rejectPair", [cycleId, id]));
      expect((await statusOf(id)) === REFUSED, "the fake debt is refused");
    })(),
    (async () => {
      const id = idOf(await send("C files its pair with D", companies[2], call("submitPair", [cycleId, address(3), ...inputs[2]["file-2"]])));
      await send("D answers with a different amount", companies[3], call("confirmPair", [cycleId, id, ...inputs[3].wrong]));
      const [agreed] = await openMatches("the disputed match bit", [id]);
      expect(!agreed && (await statusOf(id)) === REFUSED, "the mismatch is refused");
    })(),
  ]);
  const ids = await Promise.all(PAIRS.map(async ([x, y], i) =>
    idOf(await send(`${NAMES[x]} files its pair with ${NAMES[y]}`, companies[x], call("submitPair", [cycleId, address(y), ...inputs[x][`file-${i}`]])))));
  await Promise.all(PAIRS.map(([x, y], i) =>
    send(`${NAMES[y]} confirms its pair with ${NAMES[x]}`, companies[y], call("confirmPair", [cycleId, ids[i], ...inputs[y][`file-${i}`]]))));
  expect((await openMatches("6 match bits", ids)).every(Boolean), "all 6 honest entries match");
  record.checks.a = "6 pair entries (8 obligations) confirmed by both sides, 1 fake debt refused, 1 mismatch refused";

  // ---- (b) encrypted netting, in one transaction when it fits
  await send("close submissions", deployer, call("closeSubmissions", [cycleId]));
  let nettingTransactions = 0;
  for (let batch = 100n; Number((await read("getCycle", [cycleId])).phase) < PHASE.Funding;) {
    try {
      await send(`netting batch of ${batch}`, deployer, call("computeNetting", [cycleId, batch]));
      nettingTransactions++;
    } catch (error) {
      if (batch === 1n) throw error;
      console.log(`batch of ${batch} does not fit: ${error.message}`);
      record.checks[`batch ${batch}`] = error.message;
      batch = batch > 8n ? 8n : batch / 2n;
    }
  }

  // ---- (d) each company decrypts only its own net
  const positions = await Promise.all(companies.map((c) => read("getPosition", [cycleId, c.address])));
  const nets = await Promise.all(sdks.map((sdk, i) => patiently(`${NAMES[i]} decrypts its own net`, async () => {
    const handles = [positions[i].netPayable, positions[i].netReceivable];
    const clear = await sdk.decryption.decryptValues(handles.map((encryptedValue) => ({ encryptedValue, contractAddress: clearing })));
    return BigInt(clear[handles[1]]) - BigInt(clear[handles[0]]);
  })));
  nets.forEach((net, i) => expect(net === EXPECTED_NET[i] * USDC, `net of ${NAMES[i]} is ${net}`));
  const snoop = await sdks[0].decryption
    .decryptValues([{ encryptedValue: positions[2].netReceivable, contractAddress: clearing }])
    .then(() => null, (error) => `${error.name}: ${error.message}`);
  expect(snoop, "A must not decrypt C's net");
  record.checks.d = `4 of 4 companies decrypted their own net. A decrypting C's net was refused: ${snoop.slice(0, 200)}`;

  // ---- (c) settlement in cUSDC
  await Promise.all(companies.map((c, i) => send(`${NAMES[i]} deposits an encrypted amount`, c, call("deposit", [cycleId, ...inputs[i].deposit]))));
  const balanceHandles = () => Promise.all(companies.map((c) => publicClient.readContract({ address: token, abi: tokenAbi, functionName: "confidentialBalanceOf", args: [c.address] })));
  const balances = async (label) => {
    const handles = await balanceHandles();
    return Promise.all(sdks.map((sdk, i) => patiently(`${NAMES[i]} decrypts its ${label} balance`, async () =>
      BigInt((await sdk.decryption.decryptValues([{ encryptedValue: handles[i], contractAddress: token }]))[handles[i]]))));
  };
  const before = await balances("pre-settlement");
  await send("compute the funding bit", deployer, call("requestSettlement", [cycleId]));
  const { funded } = await read("getCycle", [cycleId]);
  const bit = await patiently("KMS opens the funding bit", () => publicSdk.decryption.decryptPublicValues([funded]));
  expect(Boolean(bit.clearValues[funded]) === true, "every net debtor is funded");
  await send("open funding bit with KMS proof", deployer, call("finalizeFunding", [cycleId, true, bit.decryptionProof]));
  await send("settle all in cUSDC", deployer, call("settle", [cycleId, 0, 4]));
  const after = await balances("settled");
  const received = [0n, 0n, 15_000n, 0n];
  after.forEach((value, i) => expect(value - before[i] === received[i] * USDC, `payout of ${NAMES[i]} is ${value - before[i]}`));
  record.checks.c = "C received 15,000 cUSDC, A and B paid 5,000 and 10,000 from their deposits, D moved 0";

  // ---- receipt
  const cycle = await read("getCycle", [cycleId]);
  expect(cycle.phase === PHASE.Settled, "the cycle is settled");
  const totals = [cycle.gross, cycle.cancelled, cycle.net];
  const opened3 = await patiently("KMS opens the three totals", () => publicSdk.decryption.decryptPublicValues(totals));
  const [gross, cancelled, net] = totals.map((handle) => BigInt(opened3.clearValues[handle]));
  expect(gross === 120_000n * USDC && cancelled === 105_000n * USDC && net === 15_000n * USDC, `totals are ${gross} ${cancelled} ${net}`);
  await send("verify receipt totals with KMS proof", deployer, call("verifyReceipt", [cycleId, gross, cancelled, net, opened3.decryptionProof]));
  record.checks.b = `gross ${gross / USDC}, cancelled ${cancelled / USDC} (${Number((cancelled * 1000n) / gross) / 10}% saved), net ${net / USDC}, in ${nettingTransactions} netting transaction(s)`;

  // ---- leak scan: no obligation amount as a 32-byte word in any calldata or log
  const secrets = new Map([...PAIRS.flatMap(([, , a, b]) => [a, b]), ...FAKE, WRONG, 5_000n, 10_000n, 15_000n]
    .filter((amount) => amount > 0n)
    .map((amount) => [(amount * USDC).toString(16).padStart(64, "0"), amount]));
  const leaks = [];
  await Promise.all(record.transactions.filter((t) => !t.label.startsWith("verify receipt")).map(async ({ hash, label }) => {
    const [tx, receipt] = await Promise.all([publicClient.getTransaction({ hash }), publicClient.getTransactionReceipt({ hash })]);
    const text = tx.input + receipt.logs.map((l) => l.topics.join("") + l.data).join("");
    for (const [word, amount] of secrets) if (text.includes(word)) leaks.push(`${amount} in ${label}`);
  }));
  // The local stack keeps cleartext inside its stand-in proofs, so there the scan must find it.
  if (LOCAL) expect(leaks.length > 0, "the scan detects plaintext when it is present");
  else expect(leaks.length === 0, `plaintext amounts on-chain: ${leaks}`);
  record.checks.leakScan = LOCAL ? "scan detects the local stack's cleartext proofs, as it should" : `0 obligation amounts in the calldata and logs of ${record.transactions.length - 1} transactions (the receipt transaction publishes the 3 totals on purpose)`;

  for (const sdk of [...sdks, publicSdk]) sdk.terminate();
  record.spentNative = formatEther(startBalance - (await publicClient.getBalance({ address: deployer.address })));
}

const { seconds } = await timed(() => main().catch((error) => {
  record.error = error.message;
}));
record.totalSeconds = seconds;
record.totalGas = record.transactions.reduce((sum, t) => sum + t.gasUsed, 0);
record.gasPriceWei = Number(gasPrice);
const folder = new URL(LOCAL ? "../cache/" : "../../docs/", here);
mkdirSync(folder, { recursive: true });
const name = record.error ? "live-gate.failed.json" : "live-gate.json";
writeFileSync(new URL(name, folder), `${JSON.stringify(record, null, 2)}\n`);
if (!LOCAL && !record.error) console.log(`explorer ${EXPLORER}/address/${record.clearing}`);
console.log(JSON.stringify({ checks: record.checks, latency: record.latency, totalGas: record.totalGas, totalSeconds: seconds, spentNative: record.spentNative, error: record.error }, null, 2));
process.exit(record.error ? 1 : 0);
