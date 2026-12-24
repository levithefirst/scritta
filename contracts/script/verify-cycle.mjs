// Independent proof check for one settled clearing cycle. Needs no key and no funds.
//
//   pnpm verify-cycle <id> [--contract 0x...]
//
// Reads everything from BSC Testnet, asks Zama's relayer to decrypt the public values again, and
// has the on-chain KMSVerifier check the fresh signatures. Prints VERIFY OK and exits 0, or prints
// VERIFY FAILED and exits 1.
import { existsSync, readFileSync } from "node:fs";
import { decodeAbiParameters, parseAbi, parseAbiItem, isAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { ADDRESSES, assertTestnet, EXPLORER, LOCAL, publicClient, sdkFor } from "./stack.mjs";

const clearingAbi = JSON.parse(readFileSync(new URL("../abi/ScrittaClearing.json", import.meta.url)));
const verified = parseAbiItem("event PublicDecryptionVerified(bytes32[] handlesList, bytes abiEncodedCleartexts)");
const hostAbi = parseAbi([
  "function isAllowedForDecryption(bytes32 handle) view returns (bool)",
  "function verifyDecryptionEIP712KMSSignatures(bytes32[] handlesList, bytes decryptedResult, bytes decryptionProof) returns (bool)",
]);
const local = { acl: "0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D", kmsVerifier: "0x901F8942346f7AB3a01F6D7613119Bca447Bb030" };
const { acl, kmsVerifier } = LOCAL ? local : ADDRESSES;
const CHAIN_ID = LOCAL ? 31337 : 97;
const STATUS = { Confirmed: 3 };
const SETTLED = 6;
const ZERO = `0x${"0".repeat(64)}`;
const usdc = (value) => (Number(value) / 1e6).toLocaleString("en-US");

let failures = 0;
function report(ok, name, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `: ${detail}` : ""}`);
  return ok;
}

function contractFromArgs() {
  const flag = process.argv.indexOf("--contract");
  if (flag > 0) return process.argv[flag + 1];
  const file = new URL("../../docs/live-gate.json", import.meta.url);
  return existsSync(file) ? JSON.parse(readFileSync(file)).clearing : undefined;
}

// Public RPC nodes limit the range of one log query, so the cycle's block range is read in pages.
async function verifiedValues(address, fromBlock, toBlock) {
  const pages = [];
  for (let from = fromBlock; from <= toBlock; from += 1000n) {
    pages.push([from, from + 999n < toBlock ? from + 999n : toBlock]);
  }
  const values = new Map();
  for (let i = 0; i < pages.length; i += 6) {
    const batch = await Promise.all(pages.slice(i, i + 6).map(([from, to]) => publicClient.getLogs({ address, event: verified, fromBlock: from, toBlock: to })));
    for (const { args } of batch.flat()) {
      const words = decodeAbiParameters(args.handlesList.map(() => ({ type: "uint256" })), args.abiEncodedCleartexts);
      args.handlesList.forEach((handle, k) => values.set(handle, words[k]));
    }
  }
  return values;
}

// A handle carries its chain id in bytes 22 to 29 and its type in byte 30 (0 is ebool, 5 is euint64).
const wellFormed = (handle, type) =>
  handle !== ZERO && BigInt(`0x${handle.slice(46, 62)}`) === BigInt(CHAIN_ID) && Number(`0x${handle.slice(62, 64)}`) === type;

async function main() {
  const id = process.argv.slice(2).find((arg) => /^\d+$/.test(arg));
  const address = contractFromArgs();
  if (!id) throw new Error("usage: pnpm verify-cycle <id> [--contract 0x...]");
  if (!address || !isAddress(address, { strict: false })) throw new Error("no contract address, pass --contract 0x...");
  await assertTestnet();
  report(true, "network", LOCAL ? "local rehearsal node, NOT a live proof" : "BSC Testnet, chain 97");
  if (!report(Boolean(await publicClient.getCode({ address })), "contract", LOCAL ? address : `${EXPLORER}/address/${address}`)) return;

  const read = (functionName, args) => publicClient.readContract({ address, abi: clearingAbi, functionName, args });
  const cycleId = BigInt(id);
  const cycle = await read("getCycle", [cycleId]);
  const sealed = cycle.phase === SETTLED && !cycle.revealTotals;
  if (!report(sealed || (cycle.phase === SETTLED && cycle.totalsVerified), `cycle ${id} is settled ${sealed ? "with sealed totals" : "with a verified receipt"}`, `phase ${cycle.phase}`)) return;

  const [entries, positions] = await Promise.all([
    Promise.all(Array.from({ length: Number(cycle.entryCount) }, (_, i) => read("getEntry", [cycleId, BigInt(i)]))),
    Promise.all(cycle.participants.map((account) => read("getPosition", [cycleId, account]))),
  ]);
  const totals = [cycle.gross, cycle.cancelled, cycle.net];
  const secret = [
    ...entries.flatMap((entry) => [entry.lowOwes, entry.highOwes]),
    ...positions.flatMap((p) => [p.payables, p.receivables, p.netPayable, p.netReceivable]),
  ];
  const confirmed = entries.filter((entry) => entry.status === STATUS.Confirmed);
  const answered = entries.filter((entry) => entry.matched !== ZERO);

  report([...secret, ...totals].every((handle) => wellFormed(handle, 5)) && [...answered.map((e) => e.matched), cycle.funded].every((handle) => wellFormed(handle, 0)),
    "stored handles are ciphertext handles of this chain", `${secret.length} private, ${totals.length} totals`);

  const isPublic = (handle) => publicClient.readContract({ address: acl, abi: hostAbi, functionName: "isAllowedForDecryption", args: [handle] });
  const open = (await Promise.all(secret.map(isPublic))).filter(Boolean).length;
  report(open === 0, "no pair amount and no company position is publicly decryptable", `${open} of ${secret.length} open`);

  const events = await verifiedValues(address, BigInt(cycle.openedBlock), BigInt(cycle.receiptBlock));
  report(confirmed.length > 0 && confirmed.length === Number(cycle.confirmedCount) && confirmed.every((e) => events.get(e.matched) === 1n),
    "every counted entry has a KMS-verified agreement of both sides", `${confirmed.length} of ${entries.length} entries counted`);
  report(answered.filter((e) => e.status !== STATUS.Confirmed).every((e) => events.get(e.matched) === 0n), "every mismatch was refused on a KMS-verified bit");
  report(events.get(cycle.funded) === 1n, "settlement ran on a KMS-verified funding bit");

  if (sealed) {
    const opened = (await Promise.all(totals.map(isPublic))).filter(Boolean).length;
    report(opened === 0 && totals.every((handle) => !events.has(handle)), "the three totals are sealed: not publicly decryptable and never opened");
    return;
  }

  const stored = [cycle.grossTotal, cycle.cancelledTotal, cycle.netTotal];
  report(totals.every((handle, i) => events.get(handle) === stored[i]), "PublicDecryptionVerified event matches the stored totals");

  const sdk = sdkFor(privateKeyToAccount(generatePrivateKey()));
  try {
    const fresh = await sdk.decryption.decryptPublicValues(totals);
    report(totals.every((handle, i) => BigInt(fresh.clearValues[handle]) === stored[i]), "Zama's relayer decrypts the same totals now");
    const { result } = await publicClient.simulateContract({
      account: address,
      address: kmsVerifier,
      abi: hostAbi,
      functionName: "verifyDecryptionEIP712KMSSignatures",
      args: [totals, fresh.abiEncodedClearValues, fresh.decryptionProof],
    });
    report(result === true, "the on-chain KMSVerifier accepts the fresh signatures");
  } finally {
    sdk.terminate();
  }

  const [gross, cancelled, net] = stored;
  report(gross > 0n && gross === cancelled + net, "gross equals cancelled plus net",
    `${usdc(gross)} = ${usdc(cancelled)} + ${usdc(net)} cUSDC, ${(Number(cancelled) * 100 / Number(gross)).toFixed(1)}% saved`);
}

try {
  await main();
} catch (error) {
  report(false, "run", error.shortMessage ?? error.message);
}
console.log(failures ? `VERIFY FAILED (${failures})` : LOCAL ? "VERIFY OK (local rehearsal)" : "VERIFY OK");
process.exit(failures ? 1 : 0);
