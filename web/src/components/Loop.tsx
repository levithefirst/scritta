import { short } from "../lib/chain";
import { NAMES, PAIRS } from "../lib/demo";

export type View = "companies" | "competitor";
// 0: the debts, 1: both sides confirmed, 2: circular debt cancelled, 3: the net is settled
export type Stage = 0 | 1 | 2 | 3;

const AT = [[70, 62], [390, 62], [390, 338], [70, 338]] as const;
const MIDDLE = [230, 200] as const;
const NET = ["pays 5,000", "pays 10,000", "receives 15,000", "pays 0"];
// Label position along each line, so the two diagonals do not cover each other.
const LABEL_AT = [0.5, 0.5, 0.5, 0.5, 0.27, 0.27];

function trim(from: readonly number[], to: readonly number[], gap: number, shift = 0) {
  const [dx, dy] = [to[0]! - from[0]!, to[1]! - from[1]!];
  const length = Math.hypot(dx, dy);
  const [ux, uy] = [dx / length, dy / length];
  const side = [-uy * shift, ux * shift];
  return [
    from[0]! + ux * gap + side[0]!, from[1]! + uy * gap + side[1]!,
    to[0]! - ux * gap + side[0]!, to[1]! - uy * gap + side[1]!,
  ] as const;
}

function Label({ x, y, text, code }: { x: number; y: number; text: string; code?: boolean }) {
  const width = text.length * (code ? 8.5 : 8.7) + 12;
  return (
    <g>
      <rect x={x - width / 2} y={y - 12} width={width} height={24} rx={3} className="edge-label-box" />
      <text x={x} y={y + 5} textAnchor="middle" className={code ? "edge-code" : "edge-amount"}>{text}</text>
    </g>
  );
}

export function Loop({ view, stage, handles }: { view: View; stage: Stage; handles?: string[][] }) {
  const inside = view === "companies";
  const summary = inside
    ? stage < 2
      ? "Four companies, A to D, owe each other 8 amounts that add up to 120,000 cUSDC."
      : "After netting A pays 5,000, B pays 10,000, C receives 15,000 and D pays nothing."
    : "A competitor sees four companies joined by plain lines with encrypted handles. No amount and no direction.";
  return (
    <svg viewBox="0 0 460 400" className={`loop stage-${stage} view-${view}`} role="img" aria-label={summary}>
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 10 5 0 10z" className="arrow-head" />
        </marker>
        <marker id="arrow-net" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0 10 5 0 10z" className="arrow-head-net" />
        </marker>
      </defs>

      <g className="debts">
        {PAIRS.map(([x, y, xOwes, yOwes], i) => {
          const spread = xOwes && yOwes ? 9 : 0;
          const lines = !inside
            ? [{ from: AT[x]!, to: AT[y]!, shift: 0, label: handles?.[i]?.[0] ? short(handles[i]![0]!, 6, 0) : "0x......", arrow: false }]
            : [
                ...(xOwes ? [{ from: AT[x]!, to: AT[y]!, shift: spread, label: xOwes.toLocaleString("en-US"), arrow: true }] : []),
                ...(yOwes ? [{ from: AT[y]!, to: AT[x]!, shift: spread, label: yOwes.toLocaleString("en-US"), arrow: true }] : []),
              ];
          return lines.map(({ from, to, shift, label, arrow }, k) => {
            const [x1, y1, x2, y2] = trim(from, to, 33, shift);
            const t = LABEL_AT[i]!;
            return (
              <g key={`${view}-${i}-${k}`}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} pathLength={1} className="debt" markerEnd={arrow ? "url(#arrow)" : undefined} />
                <Label x={x1 + (x2 - x1) * t} y={y1 + (y2 - y1) * t} text={label} code={!inside} />
              </g>
            );
          });
        })}
      </g>

      <g className="settlement">
        {AT.map((at, i) => {
          const receives = i === 2;
          const [x1, y1, x2, y2] = receives && inside ? trim(MIDDLE, at, 34) : trim(at, MIDDLE, 34);
          if (inside && i === 3) return null;
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className="net" markerEnd={inside ? "url(#arrow-net)" : undefined} />;
        })}
        <rect x={MIDDLE[0] - 48} y={MIDDLE[1] - 21} width={96} height={42} rx={4} className="hub" />
        <text x={MIDDLE[0]} y={MIDDLE[1] - 2} textAnchor="middle" className="hub-title">net</text>
        <text x={MIDDLE[0]} y={MIDDLE[1] + 13} textAnchor="middle" className="hub-value">{inside ? "15,000" : "encrypted"}</text>
      </g>

      {AT.map(([x, y], i) => (
        <g key={i} className="company">
          <circle cx={x} cy={y} r={27} className="node" />
          <text x={x} y={y + 7} textAnchor="middle" className="node-name">{NAMES[i]}</text>
          <text x={x} y={i < 2 ? y - 37 : y + 47} textAnchor="middle" className="node-net">
            {inside ? NET[i] : "deposit hidden"}
          </text>
        </g>
      ))}
    </svg>
  );
}
