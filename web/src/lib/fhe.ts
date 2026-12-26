// Loaded on demand (see preload.ts), because the SDK and its WebAssembly are large.
import { memoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet as fheBscTestnet } from "@zama-fhe/sdk/chains";
import { createConfig } from "@zama-fhe/sdk/viem";
import { web } from "@zama-fhe/sdk/web";
import { createWalletClient, http, type Address, type EIP1193Provider, type Hex, type WalletClient } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { chain, CLEARING, publicClient, RPC_URL } from "./chain";
import { PUBLIC_DECRYPT_BUDGET_MS, USER_DECRYPT_BUDGET_MS, withRetry } from "./retry";

type EncryptionKey = NonNullable<NonNullable<Parameters<typeof web>[0]>["fheEncryptionKey"]>;

function build(walletClient: WalletClient, ethereum?: EIP1193Provider, fheEncryptionKey?: EncryptionKey) {
  return new ZamaSDK(
    createConfig({
      chains: [{ ...fheBscTestnet, network: RPC_URL }],
      publicClient,
      walletClient,
      ...(ethereum && { ethereum }),
      storage: memoryStorage,
      permitStorage: memoryStorage,
      relayers: { [fheBscTestnet.id]: web(fheEncryptionKey ? { fheEncryptionKey } : {}) },
      telemetry: "off",
    } as Parameters<typeof createConfig>[0]),
  );
}

// Reads that need no identity use a key made for this page view. It never holds funds.
const anonymous = build(
  createWalletClient({ account: privateKeyToAccount(generatePrivateKey()), chain, transport: http(RPC_URL) }),
);

let keyBytes: Promise<EncryptionKey> | undefined;

/** Downloads Zama's public key and the 4.5 MB CRS once per page view. A failed download can be retried. */
export function loadEncryptionKey(): Promise<EncryptionKey> {
  keyBytes ??= (anonymous.relayer.fetchFheEncryptionKeyBytes() as Promise<EncryptionKey>).catch((error) => {
    keyBytes = undefined;
    throw error;
  });
  return keyBytes;
}

// A request that outlives its time budget keeps running, and "Try again" picks it up again.
const running = new Map<string, Promise<unknown>>();
function resume<T>(key: string, start: () => Promise<T>): Promise<T> {
  let job = running.get(key) as Promise<T> | undefined;
  if (!job) {
    job = start().finally(() => running.delete(key));
    job.catch(() => undefined);
    running.set(key, job);
  }
  return job;
}

const sdks = new Map<Address, Promise<ZamaSDK>>();
function sdkOf(walletClient: WalletClient, ethereum?: EIP1193Provider): Promise<ZamaSDK> {
  const address = walletClient.account!.address;
  let sdk = sdks.get(address);
  if (!sdk) {
    sdk = loadEncryptionKey().then((key) => build(walletClient, ethereum, key));
    sdk.catch(() => sdks.delete(address));
    sdks.set(address, sdk);
  }
  return sdk;
}

/** Encrypts amounts for the clearing contract on this device. One proof covers all of them. */
export async function encryptAmounts(wallet: WalletClient, ethereum: EIP1193Provider | undefined, amounts: bigint[]) {
  const sdk = await sdkOf(wallet, ethereum);
  const { encryptedValues, inputProof } = await sdk.encrypt({
    values: amounts.map((value) => ({ type: "euint64" as const, value })),
    contractAddress: CLEARING,
    userAddress: wallet.account!.address,
  });
  return { handles: encryptedValues as Hex[], proof: inputProof as Hex };
}

/** Decrypts values this account may read. The wallet signs a read permit, not a transaction. */
export async function decryptOwn(wallet: WalletClient, ethereum: EIP1193Provider | undefined, handles: Hex[], contractAddress: Address) {
  const sdk = await sdkOf(wallet, ethereum);
  const work = async () => {
    const values = await sdk.decryption.decryptValues(handles.map((encryptedValue) => ({ encryptedValue, contractAddress })));
    return handles.map((handle) => BigInt((values as Record<Hex, bigint>)[handle]!));
  };
  // Time spent in the wallet prompt must not count against the network's budget.
  await sdk.permits.grantPermit([contractAddress]);
  return withRetry(() => resume(`${wallet.account!.address}:${handles.join()}`, work), USER_DECRYPT_BUDGET_MS);
}

/** Asks Zama's network to open values the contract made public, with a proof the chain can check. */
export function decryptPublic(handles: Hex[], onRetry?: (attempt: number) => void) {
  const work = async () => {
    const opened = await anonymous.decryption.decryptPublicValues(handles);
    return {
      values: handles.map((handle) => (opened.clearValues as Record<Hex, bigint | boolean>)[handle]!),
      encoded: opened.abiEncodedClearValues as Hex,
      proof: opened.decryptionProof as Hex,
    };
  };
  return withRetry(() => resume(handles.join(), work), PUBLIC_DECRYPT_BUDGET_MS, onRetry);
}
