const show = (amount: number) => amount.toLocaleString("en-US");

/** From everything owed, to what cancels, to the sum that is left. Used by the start page, the calculator and the dossier. */
export function Summary({ gross, cancelled, net, saved, title, label = "Net settled, cUSDC", live }: {
  gross: number; cancelled: number; net: number; saved: number; title: string; label?: string; live?: boolean;
}) {
  return (
    <div className="summary">
      <p className="summary-title">{title}</p>
      <dl aria-live={live ? "polite" : undefined}>
        <div><dt>Gross obligations</dt><dd><span key={gross} className="tick">{show(gross)}</span></dd></div>
        <div><dt>Cancelled by netting</dt><dd><span key={cancelled} className="tick">{show(cancelled)}</span></dd></div>
        <div className="left"><dt>{label}</dt><dd><span key={net} className="tick">{show(net)}</span></dd></div>
      </dl>
      <div className="summary-bar" aria-hidden><i style={{ transform: `scaleX(${gross ? net / gross : 0})` }} /></div>
      <p className="summary-saved"><output><span key={saved} className="tick">{saved.toFixed(1)}%</span></output> less capital moved</p>
    </div>
  );
}
