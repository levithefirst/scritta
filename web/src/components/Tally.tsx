const show = (amount: number) => amount.toLocaleString("en-US");

/** Owed, cancelled and left to settle, with a bar that is as long as what is still to pay. */
export function Tally({ gross, cancelled, net, live }: { gross: number; cancelled: number; net: number; live?: boolean }) {
  const rows: [string, number, string][] = [["Owed in total", gross, "owed"], ["Cancelled by netting", cancelled, "cancelled"], ["Left to settle", net, "left"]];
  return (
    <div className="tally">
      <div className="tally-bar" aria-hidden><i style={{ transform: `scaleX(${gross ? net / gross : 0})` }} /></div>
      <dl aria-live={live ? "polite" : undefined}>
        {rows.map(([label, value, kind]) => (
          <div key={kind} className={kind}><dt>{label}</dt><dd><span key={value} className="tick">{show(value)}</span></dd></div>
        ))}
      </dl>
    </div>
  );
}
