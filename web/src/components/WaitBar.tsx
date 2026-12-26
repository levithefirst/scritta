import { Elapsed } from "./ui";

/** Where a slow step is, how long it has taken, and who can see what in the meantime. */
export function WaitBar({ label, stages, at, since, tries = 1, you, others }: {
  label: string;
  stages: readonly string[];
  at: number;
  since?: number;
  tries?: number;
  you: string;
  others: string;
}) {
  return (
    <div className="wait">
      <div className="ledger-head"><span>{label}</span>{since !== undefined && <Elapsed since={since} />}</div>
      <ol className="phase-track stage-track" style={{ gridTemplateColumns: `repeat(${stages.length}, 1fr)` }}>
        {stages.map((name, i) => (
          <li key={name} className={i < at ? "done" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>{name}</li>
        ))}
      </ol>
      {tries > 1 && <p className="small-text" role="status">No answer yet. Asking Zama's network again by itself, try {tries}.</p>}
      <dl className="sees">
        <div><dt>What you can see</dt><dd>{you}</dd></div>
        <div><dt>What everyone else sees</dt><dd>{others}</dd></div>
      </dl>
    </div>
  );
}
