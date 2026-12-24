// Opens one standing cycle in which A claims that B owes A 50,000 cUSDC and B never confirmed.
// The web app uses it for "Try a fake debt": the browser asks the live contract to accept A's claim
// and the contract refuses. That is an eth_call, so visitors need no wallet and no key.
//
//   node script/open-fake-debt.mjs     needs the same .env.testnet as live-gate.mjs
//
// Writes docs/fake-debt.json: the call to repeat. It holds public transaction data only.
import { readFileSync, writeFileSync } from "node:fs";
import { concat, decodeErrorResult, encodeFunctionData, keccak256, parseEventLogs, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { assertTestnet, loadEnvFile, publicClient, sdkFor, walletFor } from "./stack.mjs";

const abi = JSON.parse(readFileSync(new URL("../abi/ScrittaClearing.json", import.meta.url)));
const { clearing } = JSON.parse(readFileSync(new URL("../../docs/live-gate.json", import.meta.url)));
const raw = { ...loadEnvFile(new URL("../../.env.testnet", import.meta.url).pathname), ...process.env }.DEPLOYER_PRIVATE_KEY;
if (!raw) throw new Error("DEPLOYER_PRIVATE_KEY is not set");
const key = raw.startsWith("0x") ? raw : `0x${raw}`;
const deployer = privateKeyToAccount(key);
const companies = ["A", "B", "C", "D"].map((name) => privateKeyToAccount(keccak256(concat([key, stringToHex(`scritta-company-${name}`)]))));
const [a, b] = companies;
const DAY = 86_400;

async function send(label, account, functionName, args) {
  const hash = await walletFor(account).writeContract({ address: clearing, abi, functionName, args });
  const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 2 });
  console.log(receipt.status, label, hash);
  if (receipt.status !== "success") throw new Error(`${label} failed`);
  return receipt;
}

await assertTestnet();
const opened = await send("open cycle for 30 days", deployer, "openCycle", [companies.map((c) => c.address), 30 * DAY, DAY, DAY]);
const { cycleId } = parseEventLogs({ abi, logs: opened.logs, eventName: "CycleOpened" })[0].args;
await Promise.all(companies.map((company) => send(`${company.address} joins`, company, "join", [cycleId])));

const sdk = sdkFor(a);
const { encryptedValues: [iOwe, theyOwe], inputProof } = await sdk.encrypt({
  values: [{ type: "euint64", value: 0n }, { type: "euint64", value: 50_000_000_000n }],
  contractAddress: clearing,
  userAddress: a.address,
});
sdk.terminate();
const filed = await send("A files a debt B never agreed to", a, "submitPair", [cycleId, b.address, iOwe, theyOwe, inputProof]);
const { entryId } = parseEventLogs({ abi, logs: filed.logs, eventName: "PairProposed" })[0].args;

const data = encodeFunctionData({ abi, functionName: "confirmPair", args: [cycleId, entryId, iOwe, theyOwe, inputProof] });
const refusal = await publicClient.call({ account: a.address, to: clearing, data }).then(
  () => { throw new Error("the contract accepted a fake debt"); },
  (error) => decodeErrorResult({ abi, data: error.walk((e) => typeof e.data === "string").data }),
);
if (refusal.errorName !== "OnlyCounterpartyCanConfirm") throw new Error(`unexpected refusal ${refusal.errorName}`);
const { submitDeadline } = await publicClient.readContract({ address: clearing, abi, functionName: "getCycle", args: [cycleId] });
writeFileSync(new URL("../../docs/fake-debt.json", import.meta.url), `${JSON.stringify({
  clearing, cycleId: Number(cycleId), entryId: Number(entryId), claimant: a.address, debtor: b.address,
  openUntil: new Date(Number(submitDeadline) * 1000).toISOString(), filedIn: filed.transactionHash, data,
}, null, 2)}\n`);
console.log(`refused as expected: ${refusal.errorName}`);
process.exit(0);
