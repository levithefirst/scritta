// Eight companies, all 28 pairs, netted in batches with real transactions, to measure gas and HCU.
//
//   node script/scale-run.mjs [--local]     needs a finished live-gate run and the same key
//
// Writes docs/scale-run.json. Gas comes from the receipts. HCU, Zama's unit for encrypted work, is
// not part of a receipt, so it comes from the same batches in contracts/test/Limits.t.sol
// (test_limits_8). It depends on the operations and not on the amounts.
import { readFileSync, writeFileSync } from "node:fs";
import { encodeFunctionData } from "viem";
import { abi, createRunner, deployer, eight, eventArgs, expect, onToken, PHASE, USDC } from "./runner.mjs";
import { ADDRESSES, assertTestnet, LOCAL, publicClient, sdkFor, timed, tokenAbi } from "./stack.mjs";

const folder = new URL(LOCAL ? "../cache/" : "../../docs/", import.meta.url);
const { clearing, token } = JSON.parse(readFileSync(new URL("live-gate.json", folder)));
const record = { chainId: LOCAL ? 31337 : 97, clearing, startedAt: new Date().toISOString(), companies: 8, transactions: [], checks: {}, latency: {} };
const call = (functionName, args) => ({ to: clearing, data: encodeFunctionData({ abi, functionName, args }) });
const read = (functionName, args) => publicClient.readContract({ address: clearing, abi, functionName, args });
const N = eight.length;
const NAME = (i) => "ABCDEFGH"[i];
const WRAP = 2_000n * USDC;
const BATCH = 20n;

// A ring of 1,000 each around all eight, which cancels to nothing, plus 100 that A owes each of the
// others. Every other direction is an encrypted zero. So A pays 700 net and the others receive 100.
const pairs = [];
for (let x = 0; x < N; ++x) for (let y = x + 1; y < N; ++y) {
  const xOwes = (y === x + 1 ? 1_000n : 0n) + (x === 0 ? 100n : 0n);
  pairs.push([x, y, xOwes, x === 0 && y === N - 1 ? 1_000n : 0n]);
}
const GROSS = 8_700n;
const NET = 700n;

async function main() {
  await assertTestnet();
  const { send, patiently, fundGas } = await createRunner(record);
  await fundGas(eight, 7_500_000);
  const publicSdk = sdkFor(deployer);
  const sdks = eight.map(sdkFor);
  const until = Math.floor(Date.now() / 1000) + 86_400;
  await Promise.all(eight.map(async (company, i) => {
    // Only a net debtor needs cUSDC. The others deposit an encrypted zero.
    if (i === 0 && !LOCAL && BigInt(await publicClient.readContract({ address: token, abi: tokenAbi, functionName: "confidentialBalanceOf", args: [company.address] })) === 0n) {
      await send("A mints test USDC", company, onToken(ADDRESSES.usdcMock, "mint", [company.address, WRAP]));
      await send("A approves the wrapper", company, onToken(ADDRESSES.usdcMock, "approve", [token, WRAP]));
      await send("A wraps to cUSDC", company, onToken(token, "wrap", [company.address, WRAP]));
    }
    await send(`${NAME(i)} sets clearing as token operator`, company, onToken(token, "setOperator", [clearing, until]));
  }));

  const opened = await send("open cycle for 8 companies", deployer, call("openCycle", [eight.map((c) => c.address), 21_600, 21_600, 3600]));
  const { cycleId } = eventArgs(opened, "CycleOpened");
  record.cycleId = Number(cycleId);
  // One after the other, so the order of the companies on-chain is A to H.
  for (const [i, company] of eight.entries()) await send(`${NAME(i)} joins`, company, call("join", [cycleId]));

  const inputs = await Promise.all(sdks.map(async (sdk, who) => {
    const wanted = pairs.flatMap(([x, y, xOwes, yOwes], k) => (x === who ? [[k, [xOwes, yOwes]]] : y === who ? [[k, [yOwes, xOwes]]] : []));
    wanted.push(["deposit", [who === 0 ? NET : 0n]]);
    const { encryptedValues, inputProof } = await patiently(`encrypt inputs of ${NAME(who)}`, () => sdk.encrypt({
      values: wanted.flatMap(([, amounts]) => amounts.map((amount) => ({ type: "euint64", value: amount * USDC }))),
      contractAddress: clearing,
      userAddress: eight[who].address,
    }));
    let next = 0;
    return new Map(wanted.map(([name, amounts]) => [name, [...amounts.map(() => encryptedValues[next++]), inputProof]]));
  }));
  const ids = await Promise.all(pairs.map(async ([x, y], k) =>
    eventArgs(await send(`${NAME(x)} files its pair with ${NAME(y)}`, eight[x], call("submitPair", [cycleId, eight[y].address, ...inputs[x].get(k)])), "PairProposed").entryId));
  await Promise.all(pairs.map(([x, y], k) => send(`${NAME(y)} confirms its pair with ${NAME(x)}`, eight[y], call("confirmPair", [cycleId, ids[k], ...inputs[y].get(k)]))));
  for (let at = 0; at < ids.length; at += 14) {
    const some = ids.slice(at, at + 14);
    const handles = await Promise.all(some.map(async (id) => (await read("getEntry", [cycleId, id])).matched));
    const bits = await patiently(`KMS opens match bits ${at + 1} to ${at + some.length}`, () => publicSdk.decryption.decryptPublicValues(handles));
    const results = handles.map((handle) => Boolean(bits.clearValues[handle]));
    expect(results.every(Boolean), "every entry matches");
    await send(`open match bits ${at + 1} to ${at + some.length}`, deployer, call("resolveMatches", [cycleId, some, results, bits.decryptionProof]));
  }
  await Promise.all(eight.map((c, i) => send(`${NAME(i)} signals ready`, c, call("signalReady", [cycleId]))));
  await send("close submissions", deployer, call("closeSubmissions", [cycleId]));
  let batches = 0;
  while ((await read("getCycle", [cycleId])).phase === PHASE.Netting) {
    await send(`netting batch ${++batches} of ${BATCH} steps`, deployer, call("computeNetting", [cycleId, BATCH]));
  }
  await Promise.all(eight.map((c, i) => send(`${NAME(i)} deposits an encrypted amount`, c, call("deposit", [cycleId, ...inputs[i].get("deposit")]))));
  await send("compute the funding bit", deployer, call("requestSettlement", [cycleId]));
  const { funded } = await read("getCycle", [cycleId]);
  const bit = await patiently("KMS opens the funding bit", () => publicSdk.decryption.decryptPublicValues([funded]));
  expect(Boolean(bit.clearValues[funded]) === true, "A is funded");
  await send("open funding bit with KMS proof", deployer, call("finalizeFunding", [cycleId, true, bit.decryptionProof]));
  for (let from = 0; from < N; from += 5) await send(`settle companies ${from + 1} to ${Math.min(from + 5, N)}`, deployer, call("settle", [cycleId, from, from + 5]));
  const cycle = await read("getCycle", [cycleId]);
  expect(cycle.phase === PHASE.Settled, "the cycle is settled");
  const totals = [cycle.gross, cycle.cancelled, cycle.net];
  const clear = await patiently("KMS opens the three totals", () => publicSdk.decryption.decryptPublicValues(totals));
  const [gross, cancelled, net] = totals.map((handle) => BigInt(clear.clearValues[handle]));
  expect(gross === GROSS * USDC && net === NET * USDC && cancelled === (GROSS - NET) * USDC, `totals are ${gross} ${cancelled} ${net}`);
  await send("verify receipt totals with KMS proof", deployer, call("verifyReceipt", [cycleId, gross, cancelled, net, clear.decryptionProof]));
  const gas = (match) => record.transactions.filter((t) => match.test(t.label)).map((t) => t.gasUsed);
  record.measured = { netting: gas(/^netting/), fundingCheck: gas(/^compute the funding/), settlement: gas(/^settle/) };
  record.checks.scale = `8 companies, 28 pairs: ${GROSS} gross, ${GROSS - NET} cancelled, ${NET} net, netted in ${batches} batches`;
  for (const sdk of [...sdks, publicSdk]) sdk.terminate();
}

const { seconds } = await timed(() => main().catch((error) => { record.error = error.message; }));
record.totalSeconds = seconds;
record.totalGas = record.transactions.reduce((sum, t) => sum + t.gasUsed, 0);
writeFileSync(new URL(record.error ? "scale-run.failed.json" : "scale-run.json", folder), `${JSON.stringify(record, null, 2)}\n`);
console.log(JSON.stringify({ checks: record.checks, measured: record.measured, totalGas: record.totalGas, totalSeconds: seconds, error: record.error }, null, 2));
process.exit(record.error ? 1 : 0);
