import type { Address, Hex } from "viem";

// Remembers the step that is under way, so a slow answer from Zama's network or a closed tab never
// loses it. Only public data is stored: ciphertext handles and proofs, never an amount.

export const STAGES = ["Encrypt", "Confirm", "KMS proof", "Settle"] as const;
export type Stage = 0 | 1 | 2 | 3;

export interface Sealed {
  handles: Hex[];
  proof: Hex;
}

export interface Step {
  kind: "file" | "confirm" | "match" | "pad" | "deposit" | "advance" | "prove";
  cycle: string;
  account: Address;
  other?: Address;
  entry?: number;
  cap?: string; // the public limit of a threshold proof, in token units
}

/** What the acting company can see at each stage, and what the rest of the world sees. */
export function whoSees(kind: Step["kind"], stage: Stage): { you: string; others: string } {
  if (kind === "advance") {
    return [
      { you: "The state of the cycle.", others: "The state of the cycle. No amounts." },
      { you: "The state of the cycle, and your own net once netting is done.", others: "That a step ran. The books stay encrypted." },
      { you: "The answer to the one question the contract asked.", others: "The same answer, for example 'all deposits are enough', or the three group totals. Never the amount of one company or pair." },
      { you: "Your own payout, once you decrypt your balance.", others: "One encrypted transfer to every company. They look alike." },
    ][stage]!;
  }
  if (kind === "prove") {
    return {
      you: "Your exact net, as before.",
      others: stage < 2 ? "The limit you chose, and that a proof was asked for." : "One bit: at most your limit, yes or no. Never your net.",
    };
  }
  if (stage === 0) return { you: "Your numbers, in this tab only.", others: "Nothing yet." };
  if (stage === 2) return { you: "Whether both sides entered the same numbers.", others: "The same one bit: match or no match. Not which number differed." };
  if (kind === "deposit") return { you: "Your own deposit.", others: "That you deposited, as every company does. Not how much." };
  if (kind === "pad") return { you: "That these entries are zero.", others: "That these pairs filed. An encrypted zero looks like any amount." };
  return { you: "Your two numbers.", others: "That this pair filed an entry. No amount, no direction." };
}

export interface Saved extends Step {
  stage: Stage;
  since: number;
  sealed?: Sealed;
}

const STEP = "scritta-step";
const PROOFS = "scritta-kms-proofs";

function load<T>(key: string): T | undefined {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? undefined;
  } catch {
    return undefined;
  }
}

export const loadStep = () => load<Saved>(STEP);
export function saveStep(step: Saved | undefined) {
  if (step) localStorage.setItem(STEP, JSON.stringify(step));
  else localStorage.removeItem(STEP);
}

interface Proof {
  values: string[];
  proof: Hex;
}

/** Opens public values and hands them to `use`. A signed answer survives a reload until it was used. */
export async function withProof<T>(
  handles: Hex[],
  open: () => Promise<{ values: (bigint | boolean)[]; proof: Hex }>,
  use: (values: bigint[], proof: Hex) => Promise<T>,
): Promise<T> {
  const key = handles.join();
  const store = (change: (all: Record<string, Proof>) => void) => {
    const all = load<Record<string, Proof>>(PROOFS) ?? {};
    change(all);
    localStorage.setItem(PROOFS, JSON.stringify(all));
  };
  let known = load<Record<string, Proof>>(PROOFS)?.[key];
  if (!known) {
    const { values, proof } = await open();
    known = { values: values.map((value) => String(BigInt(value))), proof };
    store((all) => { all[key] = known!; });
  }
  try {
    return await use(known.values.map(BigInt), known.proof);
  } finally {
    store((all) => { delete all[key]; });
  }
}
