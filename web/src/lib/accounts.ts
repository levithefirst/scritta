import { createWalletClient, custom, encodeFunctionData, getAddress, http, type Address, type EIP1193Provider, type Hex, type WalletClient } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { abi, chain, CLEARING, CUSDC, publicClient, RPC_URL, tokenAbi, USDC } from "./chain";

export interface Account {
  name: string;
  address: Address;
  wallet: WalletClient;
  ethereum?: EIP1193Provider;
  practice: boolean;
}

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

const STORE = "scritta-practice-keys";

/** Practice companies are throwaway keys made in this browser. They hold test money only. */
export function loadPractice(): Account[] {
  let keys: Hex[] = [];
  try {
    keys = JSON.parse(localStorage.getItem(STORE) ?? "[]");
  } catch {
    // an unreadable list counts as empty
  }
  return keys.map((key, i) => {
    const account = privateKeyToAccount(key);
    return {
      name: `Practice company ${i + 1}`,
      address: account.address,
      wallet: createWalletClient({ account, chain, transport: http(RPC_URL, { retryCount: 4 }) }),
      practice: true,
    };
  });
}

export function addPractice(count: number): Account[] {
  const keys: Hex[] = JSON.parse(localStorage.getItem(STORE) ?? "[]");
  for (let i = 0; i < count; i++) keys.push(generatePrivateKey());
  localStorage.setItem(STORE, JSON.stringify(keys));
  return loadPractice();
}

export async function connectWallet(): Promise<Account> {
  const ethereum = window.ethereum;
  if (!ethereum) throw new Error("No wallet found in this browser. Install one, or open this page in your wallet's own browser.");
  const [address] = (await ethereum.request({ method: "eth_requestAccounts" })) as Address[];
  if (!address) throw new Error("The wallet shared no account.");
  await useTestnet(ethereum);
  const wallet = createWalletClient({ account: getAddress(address), chain, transport: custom(ethereum) });
  return { name: "Your wallet", address: getAddress(address), wallet, ethereum, practice: false };
}

async function useTestnet(ethereum: EIP1193Provider) {
  const chainId = `0x${chain.id.toString(16)}` as const;
  if ((await ethereum.request({ method: "eth_chainId" })) === chainId) return;
  try {
    await ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (error) {
    if ((error as { code?: number }).code !== 4902) throw error;
    await ethereum.request({
      method: "wallet_addEthereumChain",
      params: [{ chainId, chainName: "BNB Smart Chain Testnet", nativeCurrency: chain.nativeCurrency, rpcUrls: [RPC_URL], blockExplorerUrls: ["https://testnet.bscscan.com"] }],
    });
  }
}

async function transact(from: Account, to: Address, data: Hex | undefined, value?: bigint) {
  if (from.ethereum) await useTestnet(from.ethereum);
  const request = { account: from.address, to, data, value };
  let gas: bigint;
  // Public nodes can lag a block behind each other, so the estimate gets a few tries.
  for (let attempt = 1; ; attempt++) {
    try {
      gas = ((await publicClient.estimateGas(request)) * 125n) / 100n;
      break;
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
  const hash = await from.wallet.sendTransaction({ account: from.wallet.account!, chain, to, data, value, gas });
  const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 2, timeout: 90_000 });
  if (receipt.status !== "success") throw new Error("The transaction failed on-chain. Nothing changed.");
  return receipt;
}

export const callClearing = (from: Account, functionName: string, args: unknown[], value?: bigint) =>
  transact(from, CLEARING, encodeFunctionData({ abi, functionName, args }), value);

export const sendGas = (from: Account, to: Address, value: bigint) => transact(from, to, undefined, value);

/** Mints test USDC, wraps it into confidential cUSDC and lets the clearing contract collect deposits. */
export async function getTestMoney(account: Account, amount: bigint, say: (note: string) => void) {
  const token = (to: Address, functionName: "mint" | "approve" | "wrap", args: [Address, bigint]) =>
    transact(account, to, encodeFunctionData({ abi: tokenAbi, functionName, args }));
  say("1 of 4: minting test USDC");
  await token(USDC, "mint", [account.address, amount]);
  say("2 of 4: approving the wrapper");
  await token(USDC, "approve", [CUSDC, amount]);
  say("3 of 4: wrapping it into confidential cUSDC");
  await token(CUSDC, "wrap", [account.address, amount]);
  say("4 of 4: allowing Scritta to collect deposits for 30 days");
  await allowDeposits(account);
}

export const allowDeposits = (account: Account) =>
  transact(account, CUSDC, encodeFunctionData({ abi: tokenAbi, functionName: "setOperator", args: [CLEARING, Math.floor(Date.now() / 1000) + 30 * 86_400] }));
