import records from "../../../docs/receipts.json";
import { txUrl, usdc } from "./chain";

export type ReceiptRecord = (typeof records.receipts)[number];
export const RECEIPTS = records.receipts;

const amount = (units: string) => usdc(BigInt(units));
export const savedPercent = (r: ReceiptRecord) => ((Number(r.cancelled) * 100) / Number(r.gross)).toFixed(1);
export const settledOn = (r: ReceiptRecord) => `${new Date(r.settledAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`;
export const readable = (r: ReceiptRecord) => ({ gross: amount(r.gross), cancelled: amount(r.cancelled), net: amount(r.net) });

function save(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

export function downloadJson(r: ReceiptRecord) {
  const { gross, cancelled, net } = readable(r);
  const file = {
    kind: "Recorded",
    title: `Scritta clearing receipt, cycle ${r.cycleId}`,
    chain: "BSC Testnet, chain 97. Test tokens have no value.",
    totals: { unit: "cUSDC", owedInTotal: gross, cancelled, settled: net, savedPercent: savedPercent(r) },
    ...r,
    links: { receipt: txUrl(r.receiptTx), settlement: txUrl(r.settlementTx) },
    checkIt: `pnpm verify-cycle ${r.cycleId} --contract ${r.contract}`,
  };
  save(new Blob([`${JSON.stringify(file, null, 2)}\n`], { type: "application/json" }), `scritta-receipt-cycle-${r.cycleId}.json`);
}

/** Draws the card on a canvas, always in the light colours, so it prints well. */
export async function downloadPng(r: ReceiptRecord) {
  const [W, H, M] = [1200, 1330, 80];
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [W, H];
  const c = canvas.getContext("2d")!;
  const serif = '"Source Serif 4 Variable", Georgia, serif';
  const sans = '"Inter Variable", system-ui, sans-serif';
  const mark = new Image();
  mark.src = "/brand/mark-light.png";
  await Promise.all([mark.decode(), document.fonts.load(`600 40px ${serif}`), document.fonts.load(`500 30px ${sans}`)]);
  const text = (value: string, x: number, y: number, font: string, color = "#0f1419", align: CanvasTextAlign = "left") => {
    [c.font, c.fillStyle, c.textAlign] = [font, color, align];
    c.fillText(value, x, y);
  };
  const muted = "#5e6770";
  c.fillStyle = "#f6f3ec";
  c.fillRect(0, 0, W, H);
  c.fillStyle = "#ffffff";
  c.fillRect(40, 40, W - 80, H - 80);
  const rule = (x: number, y: number, w: number, h: number, color = "#d9d4c8") => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  // A hairline frame with a brass double rule on top.
  c.strokeStyle = "#d9d4c8";
  c.lineWidth = 2;
  c.strokeRect(41, 41, W - 82, H - 82);
  rule(40, 40, W - 80, 6, "#b8862e");
  rule(40, 50, W - 80, 2, "#b8862e");
  const height = 62;
  c.drawImage(mark, M, 92, (mark.width / mark.height) * height, height);
  text("Clearing receipt", M + (mark.width / mark.height) * height + 22, 142, `600 52px ${serif}`);
  text(`No. ${r.cycleId}`, W - M, 126, `600 34px ${serif}`, "#7d5a18", "right");
  text("Recorded", W - M, 160, `500 22px ${sans}`, muted, "right");
  text(`Cycle ${r.cycleId}, ${r.companies} companies, settled ${settledOn(r)}, BSC Testnet (chain 97)`, M, 212, `500 28px ${sans}`, muted);
  const { gross, cancelled, net } = readable(r);
  const rows: [string, string][] = [["Owed in total", gross], [`Cancelled (${savedPercent(r)}% saved)`, cancelled], ["Settled in cUSDC", net]];
  rows.forEach(([label, value], i) => {
    const y = 316 + i * 108;
    const last = i === 2;
    text(label, M, y, `500 32px ${sans}`);
    text(value, W - M, y, `600 ${last ? 72 : 46}px ${serif}`, last ? "#1a6d51" : "#0f1419", "right");
    // Accountants close a sum with a double line.
    if (last) [36, 43].forEach((below) => rule(M, y + below, W - 2 * M, 2, "#0f1419"));
    else rule(M, y + 36, W - 2 * M, 2);
  });
  const facts: [string, string][] = [
    ["KMS proof, checked on-chain", `${r.kmsSignatures} signatures, hash ${r.kmsProofHash}`],
    ["Receipt transaction", r.receiptTx],
    ["Settlement transaction", r.settlementTx],
    ["Contract", r.contract],
  ];
  facts.forEach(([label, value], i) => {
    const y = 692 + i * 100;
    rule(M, y + 58, W - 2 * M, 1);
    text(label, M, y, `600 24px ${sans}`, muted);
    // Long hashes shrink to the card instead of running over its edge.
    const mono = "ui-monospace, Menlo, Consolas, monospace";
    c.font = `24px ${mono}`;
    const fit = Math.min(1, (W - 2 * M) / c.measureText(value).width);
    text(value, M, y + 38, `${Math.floor(24 * fit)}px ${mono}`);
  });
  text("These three totals are the only sums of the cycle that were ever opened.", M, 1130, `500 25px ${sans}`);
  text("Who owed whom, and how much, stays encrypted. Test tokens have no value.", M, 1170, `500 25px ${sans}`);
  text("Open the transactions at testnet.bscscan.com. scritta.vercel.app", M, 1226, `500 25px ${sans}`, muted);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("This browser could not draw the picture. The JSON file has the same data.");
  save(blob, `scritta-receipt-cycle-${r.cycleId}.png`);
}
