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
  kind: "file" | "confirm" | "match" | "pad" | "deposit" | "advance";
  cycle: string;
  account: Address;
  other?: Address;
  entry?: number;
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
