// Writes docs/receipts.json, the data behind the downloadable receipt cards of the website.
//
//   node script/receipts.mjs <cycleId>=<verifyReceipt tx>,<settle tx> ...
//
// Everything comes from BSC Testnet: the totals from the contract, the rest from the two transactions.
import { readFileSync, writeFileSync } from "node:fs";
import { decodeFunctionData, keccak256 } from "viem";
import { abi } from "./runner.mjs";
import { assertTestnet, publicClient } from "./stack.mjs";

const HOW = {
  1: "The 4-company demo, sent by a script.",
  7: "Eight companies and all 28 pairs, sent by a script.",
  default: "Played through the workspace page by our browser test.",
};
const docs = new URL("../../docs/", import.meta.url);
const { clearing } = JSON.parse(readFileSync(new URL("live-gate.json", docs)));

async function receiptOf(id, receiptTx, settlementTx) {
  const cycle = await publicClient.readContract({ address: clearing, abi, functionName: "getCycle", args: [BigInt(id)] });
  if (!cycle.totalsVerified) throw new Error(`cycle ${id} has no verified receipt`);
  const [verify, settle] = await Promise.all([receiptTx, settlementTx].map((hash) => publicClient.getTransaction({ hash })));
  const statuses = await Promise.all([receiptTx, settlementTx].map((hash) => publicClient.getTransactionReceipt({ hash })));
  const calls = [verify, settle].map((t) => decodeFunctionData({ abi, data: t.input }));
  const right = calls[0].functionName === "verifyReceipt" && calls[1].functionName === "settle"
    && calls.every((c) => c.args[0] === BigInt(id)) && [verify, settle].every((t) => t.to.toLowerCase() === clearing.toLowerCase())
    && statuses.every((s) => s.status === "success");
  if (!right) throw new Error(`these are not the receipt and settlement of cycle ${id}`);
  const proof = calls[0].args[4];
  const { timestamp } = await publicClient.getBlock({ blockNumber: settle.blockNumber });
  return {
    cycleId: Number(id),
    contract: clearing,
    chainId: 97,
    companies: cycle.participants.length,
    how: HOW[id] ?? HOW.default,
    settledAt: new Date(Number(timestamp) * 1000).toISOString(),
    gross: String(cycle.grossTotal),
    cancelled: String(cycle.cancelledTotal),
    net: String(cycle.netTotal),
    kmsSignatures: Number(`0x${proof.slice(2, 4)}`), // the first byte of a KMS proof counts its signatures
    kmsProofHash: keccak256(proof),
    receiptTx,
    settlementTx,
  };
}

await assertTestnet();
const receipts = [];
for (const argument of process.argv.slice(2)) {
  const [id, hashes] = argument.split("=");
  receipts.push(await receiptOf(id, ...hashes.split(",")));
}
writeFileSync(new URL("receipts.json", docs), `${JSON.stringify({ receipts }, null, 2)}\n`);
console.table(receipts.map(({ cycleId, gross, cancelled, net, kmsSignatures, settledAt }) => ({ cycleId, gross, cancelled, net, kmsSignatures, settledAt })));
