// What every live script shares: the keys, sending one transaction, and patient decryption.
import { readFileSync } from "node:fs";
import { concat, decodeErrorResult, encodeFunctionData, keccak256, parseEventLogs, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { loadEnvFile, LOCAL, publicClient, tokenAbi, walletFor } from "./stack.mjs";

const here = new URL(".", import.meta.url);
export const env = { ...loadEnvFile(new URL("../../.env.testnet", here).pathname), ...process.env };
export const abi = JSON.parse(readFileSync(new URL("../abi/ScrittaClearing.json", here)));
export const USDC = 1_000_000n;
export const NAMES = ["A", "B", "C", "D"];
export const PHASE = { Netting: 2, Funding: 3, Settled: 6, Refused: 7, Expired: 8 };

const raw = LOCAL
  ? "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" // public anvil test key
  : env.DEPLOYER_PRIVATE_KEY;
if (!raw) throw new Error("DEPLOYER_PRIVATE_KEY is not set. See README, live scenario.");
const key = raw.startsWith("0x") ? raw : `0x${raw}`;
const derived = (name) => privateKeyToAccount(keccak256(concat([key, stringToHex(`scritta-${name}`)])));
export const deployer = privateKeyToAccount(key);
export const companies = NAMES.map((name) => derived(`company-${name}`));
export const BOND = 100_000_000_000_000n; // 0.0001 tBNB, the same for every company of a cycle
/** Eight companies for the scale run: A to D, and four more. */
export const eight = [...companies, ...["E", "F", "G", "H"].map((name) => derived(`company-${name}`))];
export const auditor = derived("auditor"); // only reads, so it never needs gas

export const expect = (condition, message) => {
  if (!condition) throw new Error(`check failed: ${message}`);
};
export const onToken = (to, functionName, args) => ({ to, data: encodeFunctionData({ abi: tokenAbi, functionName, args }) });
export const eventArgs = (receipt, eventName) => parseEventLogs({ abi, logs: receipt.logs, eventName })[0]?.args;

export function explain(error) {
  const data = error.walk?.((e) => typeof e.data === "string")?.data ?? error.data;
  try {
    const { errorName, args } = decodeErrorResult({ abi, data });
    return `${errorName}(${args?.join(", ") ?? ""})`;
  } catch {
    return error.shortMessage ?? error.message;
  }
}

/** Sends and records transactions. Results go into record.transactions and record.latency. */
export async function createRunner(record) {
  const gasPrice = await publicClient.getGasPrice();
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

  // The coprocessor needs a moment to publish a new ciphertext, and Zama's testnet has slow spells,
  // so decryption is retried for up to half an hour.
  async function patiently(label, work) {
    const started = performance.now();
    for (let attempt = 1; ; ++attempt) {
      try {
        const value = await work();
        record.latency[label] = Number(((performance.now() - started) / 1000).toFixed(2));
        return value;
      } catch (error) {
        if (attempt === 60 || performance.now() - started > 1_800_000 || LOCAL) throw new Error(`${label}: ${error.message} ${error.cause?.message ?? ""}`);
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
    }
  }

  /** Tops every company up from the deployer, so a run never stops halfway for lack of gas. */
  const fundGas = (group = companies, budget = 12_000_000) => Promise.all(group.map(async (company, i) => {
    const missing = gasPrice * BigInt(env.COMPANY_GAS_BUDGET ?? budget) + 2n * BOND - (await publicClient.getBalance({ address: company.address }));
    if (missing > 0n) await send(`gas for ${"ABCDEFGH"[i]}`, deployer, { to: company.address, value: missing });
  }));

  return { gasPrice, send, patiently, fundGas };
}
