// Gas-free health check of the Zama stack on BSC Testnet. Needs no key and no funds.
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { parseAbiItem } from "viem";
import { ADDRESSES, assertTestnet, publicClient, sdkFor, timed, tokenAbi } from "./stack.mjs";

const results = [];
async function check(name, work) {
  try {
    const { value, seconds } = await timed(work);
    results.push({ name, ok: true, seconds, detail: String(value) });
  } catch (error) {
    results.push({ name, ok: false, detail: `${error.name}: ${String(error.message).slice(0, 400)} ${error.cause?.message ?? ""}` });
  }
}

await assertTestnet();
const account = privateKeyToAccount(generatePrivateKey());
const sdk = sdkFor(account);

await Promise.all([
  check("bytecode at every address", async () => {
    const codes = await Promise.all(Object.values(ADDRESSES).map((address) => publicClient.getCode({ address })));
    const missing = Object.keys(ADDRESSES).filter((_, i) => !codes[i]);
    if (missing.length) throw new Error(`no code at ${missing}`);
    return `${codes.length} of ${codes.length}`;
  }),
  check("relayer encrypts, live InputVerifier accepts the proof", async () => {
    const { encryptedValues, inputProof } = await sdk.encrypt({
      values: [{ type: "euint64", value: 1n }],
      contractAddress: ADDRESSES.cUSDCMock,
      userAddress: account.address,
    });
    const call = (from) =>
      publicClient.simulateContract({
        account: from,
        address: ADDRESSES.cUSDCMock,
        abi: tokenAbi,
        functionName: "confidentialTransfer",
        args: [ADDRESSES.usdcMock, encryptedValues[0], inputProof],
      });
    await call(account.address);
    const stolen = await call(ADDRESSES.acl).then(() => "accepted", () => "refused");
    if (stolen !== "refused") throw new Error("a proof bound to another sender was accepted");
    return `proof accepted for its sender, ${stolen} for another`;
  }),
  check("KMS public decryption with signatures", async () => {
    const head = await publicClient.getBlockNumber();
    const logs = await publicClient.getLogs({
      address: ADDRESSES.acl,
      event: parseAbiItem("event AllowedForDecryption(address indexed caller, bytes32[] handlesList)"),
      fromBlock: head - 4000n,
      toBlock: head,
    });
    if (!logs.length) throw new Error("no recent publicly decryptable handle to test with");
    const result = await sdk.decryption.decryptPublicValues([logs.at(-1).args.handlesList[0]]);
    return `KMS proof of ${(result.decryptionProof.length - 2) / 2} bytes`;
  }),
]);
sdk.terminate();

for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"} ${r.name}${r.ok ? ` (${r.seconds}s)` : ""}: ${r.detail}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
