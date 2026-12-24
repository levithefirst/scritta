import { hexToBigInt, type Address, type Hex } from "viem";
import fake from "../../../docs/fake-debt.json";
import exits from "../../../docs/exit-proofs.json";
import gate from "../../../docs/live-gate.json";
import { CLEARING, publicClient, read, type Cycle, type Entry } from "./chain";
import { explainContractError } from "./errors";

export const NAMES = ["A", "B", "C", "D"] as const;
export const RUN = gate;
export const FAKE = fake;
export const DEMO_CYCLE = BigInt(gate.cycleId);
export const COMPANIES = NAMES.map((name) => gate.companies[name] as Address);

/** What the demo script entered: x, y, what x owes y, what y owes x. Published on purpose for the demo. */
export const PAIRS: readonly [number, number, number, number][] = [
  [0, 1, 20_000, 0], [1, 2, 25_000, 0], [2, 3, 15_000, 0], [3, 0, 20_000, 0], [0, 2, 10_000, 5_000], [1, 3, 15_000, 10_000],
];

export const tx = (label: string): Hex => {
  const found = gate.transactions.find((t) => t.label === label);
  if (!found) throw new Error(`no recorded transaction "${label}"`);
  return found.hash as Hex;
};

export const exitTx = (label: string): Hex => {
  const found = exits.transactions.find((t) => t.label === label);
  if (!found) throw new Error(`no recorded transaction "${label}"`);
  return found.hash as Hex;
};

export interface LiveDemo {
  cycle: Cycle;
  handles: Hex[][]; // per pair, the two stored ciphertext handles
}

export async function loadDemo(): Promise<LiveDemo> {
  const cycle = await read<Cycle>("getCycle", [DEMO_CYCLE]);
  const entries = await Promise.all(
    Array.from({ length: Number(cycle.entryCount) }, (_, i) => read<Entry>("getEntry", [DEMO_CYCLE, BigInt(i)])),
  );
  const handles = PAIRS.map(([x, y]) => {
    const pair = [COMPANIES[x]!.toLowerCase(), COMPANIES[y]!.toLowerCase()];
    const entry = entries.find((e) => e.status === 3 && pair.includes(e.low.toLowerCase()) && pair.includes(e.high.toLowerCase()));
    if (!entry) throw new Error("a confirmed entry is missing on-chain");
    return [entry.lowOwes, entry.highOwes];
  });
  return { cycle, handles };
}

/** Asks the live contract to accept A's claim. It never sends a transaction. */
export async function tryFakeDebt(): Promise<string> {
  try {
    await publicClient.call({ account: FAKE.claimant as Address, to: CLEARING, data: FAKE.data as Hex });
  } catch (error) {
    const refusal = explainContractError(error);
    if (refusal.name === "OnlyCounterpartyCanConfirm" || refusal.name === "DeadlinePassed") return refusal.name;
    throw error;
  }
  throw new Error("The contract did not refuse the claim. Please report this.");
}

export interface Inspection {
  transactions: number;
  found: number;
  sample: { hash: Hex; from: Address; handles: Hex[]; bytes: number };
}

/** Downloads the demo's transactions and searches calldata and events for every demo amount. */
export async function inspectAsCompetitor(): Promise<Inspection> {
  const receiptHash = tx("verify receipt totals with KMS proof");
  const mine = gate.transactions.filter((t) => t.hash !== receiptHash && !/gas for|test USDC|wrapper|wraps|operator|deploy/.test(t.label));
  const needles = [...new Set(PAIRS.flatMap(([, , a, b]) => [a, b]))]
    .filter((amount) => amount > 0)
    .map((amount) => (BigInt(amount) * 1_000_000n).toString(16));
  const sampleHash = tx("A files its pair with B");
  let found = 0;
  let sample: Inspection["sample"] | undefined;
  await Promise.all(
    mine.map(async ({ hash }) => {
      const [transaction, receipt] = await Promise.all([
        publicClient.getTransaction({ hash: hash as Hex }),
        publicClient.getTransactionReceipt({ hash: hash as Hex }),
      ]);
      const text = (transaction.input + receipt.logs.map((log) => log.topics.join("") + log.data).join("")).toLowerCase();
      found += needles.filter((needle) => text.includes(needle)).length;
      if (hash === sampleHash) {
        const word = (i: number): Hex => `0x${transaction.input.slice(10 + i * 64, 74 + i * 64)}`;
        sample = { hash: sampleHash, from: transaction.from, handles: [word(2), word(3)], bytes: (transaction.input.length - 2) / 2 };
      }
    }),
  );
  if (!sample || hexToBigInt(sample.handles[0]!) === 0n) throw new Error("The sample transaction could not be read.");
  return { transactions: mine.length, found, sample };
}

