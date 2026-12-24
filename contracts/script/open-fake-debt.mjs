// Opens one standing cycle in which A claims that B owes A 50,000 cUSDC and B never confirmed.
// The web app uses it for "Try a fake debt": the browser asks the live contract to accept A's claim
// and the contract refuses. That is an eth_call, so visitors need no wallet and no key.
//
//   node script/open-fake-debt.mjs     needs the same .env.testnet as live-gate.mjs
//
// Writes docs/fake-debt.json: the call to repeat. It holds public transaction data only.
import { readFileSync, writeFileSync } from "node:fs";
import { encodeFunctionData } from "viem";
import { abi, companies, createRunner, deployer, eventArgs, explain } from "./runner.mjs";
import { assertTestnet, publicClient, sdkFor } from "./stack.mjs";

const { clearing } = JSON.parse(readFileSync(new URL("../../docs/live-gate.json", import.meta.url)));
const [a, b] = companies;
const DAY = 86_400;

await assertTestnet();
const runner = await createRunner({ transactions: [], latency: {} });
const call = (functionName, args) => ({ to: clearing, data: encodeFunctionData({ abi, functionName, args }) });
const send = (label, account, functionName, args) => runner.send(label, account, call(functionName, args));
const opened = await send("open cycle for 30 days", deployer, "openCycle", [companies.map((c) => c.address), 30 * DAY, DAY, DAY]);
const { cycleId } = eventArgs(opened, "CycleOpened");
await Promise.all(companies.map((company) => send(`${company.address} joins`, company, "join", [cycleId])));

const sdk = sdkFor(a);
const { encryptedValues: [iOwe, theyOwe], inputProof } = await sdk.encrypt({
  values: [{ type: "euint64", value: 0n }, { type: "euint64", value: 50_000_000_000n }],
  contractAddress: clearing,
  userAddress: a.address,
});
sdk.terminate();
const filed = await send("A files a debt B never agreed to", a, "submitPair", [cycleId, b.address, iOwe, theyOwe, inputProof]);
const { entryId } = eventArgs(filed, "PairProposed");

const { data } = call("confirmPair", [cycleId, entryId, iOwe, theyOwe, inputProof]);
const refusal = await publicClient.call({ account: a.address, to: clearing, data }).then(
  () => { throw new Error("the contract accepted a fake debt"); },
  explain,
);
if (!refusal.startsWith("OnlyCounterpartyCanConfirm")) throw new Error(`unexpected refusal ${refusal}`);
const { submitDeadline } = await publicClient.readContract({ address: clearing, abi, functionName: "getCycle", args: [cycleId] });
writeFileSync(new URL("../../docs/fake-debt.json", import.meta.url), `${JSON.stringify({
  clearing, cycleId: Number(cycleId), entryId: Number(entryId), claimant: a.address, debtor: b.address,
  openUntil: new Date(Number(submitDeadline) * 1000).toISOString(), filedIn: filed.transactionHash, data,
}, null, 2)}\n`);
console.log(`refused as expected: ${refusal}`);
process.exit(0);
