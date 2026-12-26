import { NAMES, PAIRS } from "../lib/demo";
import { Mark } from "./ui";

/** split: both sides of the seam, competitor: only what outsiders see, companies: only what the group settles. */
export type View = "split" | "companies" | "competitor";
// 0: the debts, 1: both sides confirmed, 2: circular debt cancelled, 3: the net is settled
export type Stage = 0 | 1 | 2 | 3;

const [W, H] = [460, 344];
const AT = [[56, 70], [404, 70], [404, 274], [56, 274]] as const;
const HALF = 25; // half the side of a company plate
const HUB = { x: W / 2, y: H / 2, w: 116, h: 54 };
const NET = ["pays 5,000", "pays 10,000", "receives 15,000", "pays 0"];
// Where a label sits along its line, per pair. Ciphertext stays left of the seam and most amounts right of it.
const CODE_AT = [0.27, 0.5, 0.73, 0.5, 0.25, 0.75];
const AMOUNT_AT = [0.73, 0.5, 0.27, 0.5, 0.25, 0.25];
// The net travels along right angles through the middle, one route per company.
const ROUTES = [
  `M${AT[0][0] + HALF} ${AT[0][1]}H${HUB.x - 26}V${HUB.y - HUB.h / 2}`,
  `M${AT[1][0] - HALF} ${AT[1][1]}H${HUB.x + 26}V${HUB.y - HUB.h / 2}`,
  `M${HUB.x + 26} ${HUB.y + HUB.h / 2}V${AT[2][1]}H${AT[2][0] - HALF}`,
  `M${AT[3][0] + HALF} ${AT[3][1]}H${HUB.x - 26}V${HUB.y + HUB.h / 2}`,
];

function trim(from: readonly number[], to: readonly number[], shift: number) {
  const [dx, dy] = [to[0]! - from[0]!, to[1]! - from[1]!];
  const length = Math.hypot(dx, dy);
  const [ux, uy] = [dx / length, dy / length];
  const gap = dx && dy ? HALF * 1.32 : HALF + 3;
  const side = [-uy * shift, ux * shift];
  return [
    from[0]! + ux * gap + side[0]!, from[1]! + uy * gap + side[1]!,
    to[0]! - ux * gap + side[0]!, to[1]! - uy * gap + side[1]!,
  ] as const;
}

function Label({ x, y, text, code }: { x: number; y: number; text: string; code: boolean }) {
  const width = text.length * (code ? 8 : 8.7) + 12;
  return (
    <g>
      <rect x={x - width / 2} y={y - 11.5} width={width} height={23} className={code ? "code-box" : "amount-box"} />
      <text x={x} y={y + 5} textAnchor="middle" className={code ? "edge-code" : "edge-amount"}>{text}</text>
    </g>
  );
}

function Side({ inside, handles }: { inside: boolean; handles?: string[][] }) {
  const arrow = inside ? "url(#arrow)" : undefined;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={inside ? "side yours" : "side theirs"}>
      {inside && (
        <defs>
          {["arrow", "arrow-net"].map((id) => (
            <marker key={id} id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
              <path d="M0 0 10 5 0 10z" className={id} />
            </marker>
          ))}
        </defs>
      )}
      <g className="debts">
        {PAIRS.map(([x, y, xOwes, yOwes], i) => {
          const spread = xOwes && yOwes ? 8 : 0;
          const lines = inside
            ? [...(xOwes ? [{ from: AT[x]!, to: AT[y]!, shift: spread, label: xOwes.toLocaleString("en-US") }] : []),
               ...(yOwes ? [{ from: AT[y]!, to: AT[x]!, shift: spread, label: yOwes.toLocaleString("en-US") }] : [])]
            : [{ from: AT[x]!, to: AT[y]!, shift: 0, label: handles?.[i]?.[0] ? `${handles[i]![0]!.slice(0, 6)}...` : "0x......." }];
          return lines.map(({ from, to, shift, label }, k) => {
            const [x1, y1, x2, y2] = trim(from, to, shift);
            const t = (inside ? AMOUNT_AT : CODE_AT)[i]!;
            return (
              <g key={`${i}-${k}`}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} className="debt" markerEnd={arrow} />
                <Label x={x1 + (x2 - x1) * t} y={y1 + (y2 - y1) * t} text={label} code={!inside} />
              </g>
            );
          });
        })}
      </g>
      <g className="settlement">
        {ROUTES.map((d, i) => (inside && i === 3 ? null : (
          <path key={d} d={d} pathLength={1} className="net" markerEnd={inside ? "url(#arrow-net)" : undefined} />
        )))}
        <rect x={HUB.x - HUB.w / 2} y={HUB.y - HUB.h / 2} width={HUB.w} height={HUB.h} className="hub" />
        <text x={HUB.x} y={HUB.y - 5} textAnchor="middle" className="hub-title">{inside ? "net" : "net per company"}</text>
        <text x={HUB.x} y={HUB.y + 15} textAnchor="middle" className="hub-value">{inside ? "15,000" : "encrypted"}</text>
      </g>
      {AT.map(([x, y], i) => (
        <g key={NAMES[i]}>
          <rect x={x - HALF} y={y - HALF} width={HALF * 2} height={HALF * 2} className="node" />
          <text x={x} y={y + 8} textAnchor="middle" className="node-name">{NAMES[i]}</text>
          <text x={i === 1 || i === 2 ? x + HALF : x - HALF} y={i < 2 ? y - 36 : y + 48} textAnchor={i === 1 || i === 2 ? "end" : "start"} className="node-net">
            {inside ? NET[i] : "hidden"}
          </text>
        </g>
      ))}
    </svg>
  );
}

const SUMMARY: Record<View, (settled: boolean) => string> = {
  split: () => "Four companies, A to D, owe each other in a loop. On the left, outsiders see plain lines with encrypted codes. On the right, the group sees who owes whom and how much.",
  companies: (settled) => (settled
    ? "After netting A pays 5,000, B pays 10,000, C receives 15,000 and D pays nothing."
    : "Four companies, A to D, owe each other 8 amounts that add up to 120,000 cUSDC."),
  competitor: () => "A competitor sees four companies joined by plain lines with encrypted codes. No amount and no direction.",
};

/** Two drawings of the same loop on top of each other. A hairline seam decides how much of each one shows. */
export function Loop({ view, stage, handles }: { view: View; stage: Stage; handles?: string[][] }) {
  return (
    <div className={`loop stage-${stage} view-${view}`} role="img" aria-label={SUMMARY[view](stage >= 2)}>
      <Side inside={false} handles={handles} />
      <Side inside />
      <span className="seam" />
      <span className="hub-mark"><Mark height={34} /></span>
    </div>
  );
}
