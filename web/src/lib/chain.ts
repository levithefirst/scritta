import { createPublicClient, fallback, http, parseAbi, type Abi, type Address, type Hex } from "viem";
import { bscTestnet } from "viem/chains";
import clearingAbi from "../../../contracts/abi/ScrittaClearing.json";
import gate from "../../../docs/live-gate.json";

// BSC Testnet is the only chain in this app. There is no mainnet configuration anywhere.
export const chain = bscTestnet;
/** This site's own way to the chain (web/api/rpc.ts). It tries several public nodes, and no other host has to be reachable. */
export const RPC_URL = `${location.origin}/api/rpc`;
export const PUBLIC_RPC_URL = "https://bsc-testnet-rpc.publicnode.com";
export const EXPLORER = "https://testnet.bscscan.com";
export const CLEARING = gate.clearing as Address;
export const CUSDC: Address = "0xbD875FBC6048461f703691793049Da082CeF9e78";
export const USDC: Address = "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC";
export const abi = clearingAbi as Abi;
export const tokenAbi = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function setOperator(address operator, uint48 until)",
  "function isOperator(address holder, address spender) view returns (bool)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
]);

/** Our own address first, then public nodes directly. Small batches, because phones and public nodes choke on large ones. */
export const transport = fallback(
  [
    http(RPC_URL, { batch: { batchSize: 10 }, timeout: 15_000 }),
    http(PUBLIC_RPC_URL, { batch: { batchSize: 10 }, timeout: 8_000 }),
    http("https://bsc-testnet-dataseed.bnbchain.org", { batch: { batchSize: 10 }, timeout: 8_000 }),
  ],
  { retryCount: 1 },
);

export const publicClient = createPublicClient({
  chain,
  pollingInterval: 1000,
  batch: { multicall: false },
  transport,
});

export const ZERO: Hex = `0x${"0".repeat(64)}`;
export const PHASES = ["None", "Open", "Netting", "Funding", "Funding check", "Settling", "Settled", "Refused", "Expired"];
export const ENTRY_STATUS = ["None", "Waiting for the other side", "Match check pending", "Confirmed", "Refused"];

export interface Cycle {
  operator: Address;
  phase: number;
  submitDeadline: number;
  fundDeadline: number;
  exitTime: number;
  receiptBlock: number;
  openedBlock: number;
  revealTotals: boolean;
  invitedCount: number;
  readyCount: number;
  participants: readonly Address[];
  entryCount: bigint;
  confirmedCount: bigint;
  funded: Hex;
  gross: Hex;
  cancelled: Hex;
  net: Hex;
  totalsVerified: boolean;
  grossTotal: bigint;
  cancelledTotal: bigint;
  netTotal: bigint;
  bond: bigint; // wei each company posts when it joins, 0 for none
  bondRelease: number;
  shortfallKnown: boolean;
  bondShare: bigint;
}

export interface Bond {
  bonded: boolean;
  short: boolean;
  covered: Hex;
}

export interface Entry {
  low: Address;
  high: Address;
  proposer: Address;
  status: number;
  lowOwes: Hex;
  highOwes: Hex;
  matched: Hex;
}

export interface Position {
  payables: Hex;
  receivables: Hex;
  netPayable: Hex;
  netReceivable: Hex;
  deposited: Hex;
  paid: boolean;
}

export async function read<T>(functionName: string, args: unknown[] = []): Promise<T> {
  return (await publicClient.readContract({ address: CLEARING, abi, functionName, args })) as T;
}

export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const addressUrl = (address: string) => `${EXPLORER}/address/${address}`;
export const short = (value: string, head = 6, tail = 4) => `${value.slice(0, head)}...${value.slice(-tail)}`;
export const usdc = (units: bigint) =>
  (Number(units) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Turns "1,250.50" into token units. Returns undefined when it is not a plain amount. */
export function parseUsdc(text: string): bigint | undefined {
  const clean = text.trim().replaceAll(",", "");
  if (clean === "") return 0n;
  const match = clean.match(/^(\d{1,10})(?:\.(\d{1,6}))?$/);
  if (!match) return undefined;
  return BigInt(match[1]!) * 1_000_000n + BigInt((match[2] ?? "").padEnd(6, "0") || "0");
}
