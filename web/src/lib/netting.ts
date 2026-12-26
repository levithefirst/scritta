// The same sums as the contract's netting, on plain numbers in the browser. Nothing is sent anywhere.

/** owes[x][y] is what company x owes company y, in whole cUSDC. */
export type Books = number[][];

export interface Netting {
  gross: number;
  net: number;
  cancelled: number;
  saved: number; // percent, 0 when nobody owes anything
  positions: number[]; // above 0 receives, below 0 pays
}

export const MAX_AMOUNT = 999_999_999;

/** Reads one typed amount. An entry that is not a whole number is undefined, never a different number. */
export function parseAmount(text: string): number | undefined {
  const typed = text.trim();
  if (typed === "") return 0;
  return /^(\d+|\d{1,3}(,\d{3})+)$/.test(typed) ? Number(typed.replaceAll(",", "")) : undefined;
}

export function netBooks(owes: Books): Netting {
  const positions = owes.map((row, x) =>
    owes.reduce((sum, other) => sum + other[x]!, 0) - row.reduce((sum, amount) => sum + amount, 0));
  const gross = owes.flat().reduce((sum, amount) => sum + amount, 0);
  const net = positions.reduce((sum, position) => sum + Math.max(0, -position), 0);
  const cancelled = gross - net;
  return { gross, net, cancelled, saved: gross ? (cancelled * 100) / gross : 0, positions };
}

export interface Preset {
  name: string;
  story: string;
  companies: [string, string, string, string];
  owes: Books;
}

export const PRESETS: Preset[] = [
  {
    name: "Agency loop",
    story: "An agency, its studio, a developer and a media buyer work on each other's projects and all wait to be paid.",
    companies: ["Agency", "Studio", "Developer", "Media buyer"],
    owes: [[0, 18_000, 6_000, 0], [0, 0, 14_000, 3_000], [2_000, 0, 0, 12_000], [15_000, 0, 1_000, 0]],
  },
  {
    name: "DAO treasury ring",
    story: "Four DAOs swapped grants, services and liquidity, and each treasury owes the next one.",
    companies: ["Grants DAO", "Dev DAO", "Data DAO", "Liquidity DAO"],
    owes: [[0, 60_000, 0, 25_000], [10_000, 0, 55_000, 0], [0, 5_000, 0, 50_000], [40_000, 0, 0, 0]],
  },
  {
    name: "Market-maker netting",
    story: "Four trading desks end the day with trades open against each other in both directions.",
    companies: ["Desk A", "Desk B", "Desk C", "Desk D"],
    owes: [[0, 420_000, 310_000, 150_000], [390_000, 0, 280_000, 265_000], [335_000, 240_000, 0, 200_000], [95_000, 250_000, 190_000, 0]],
  },
];
