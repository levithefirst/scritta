import type { ReactNode } from "react";

/** A normal table on wide screens. On phones every row becomes a card, so nothing is cut off. */
export function ReflowTable({ label, head, rows }: { label: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <table role="table" className="reflow" aria-label={label}>
      <thead role="rowgroup"><tr role="row">{head.map((name) => <th role="columnheader" key={name}>{name}</th>)}</tr></thead>
      <tbody role="rowgroup">
        {rows.map((row, i) => <tr role="row" key={i}>{row.map((cell, k) => <td role="cell" key={k} data-label={head[k]}><div>{cell}</div></td>)}</tr>)}
      </tbody>
    </table>
  );
}
