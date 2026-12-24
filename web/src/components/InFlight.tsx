import { Elapsed } from "./ui";
import { STAGES, type Saved } from "../lib/progress";

const WHAT: Record<Saved["kind"], string> = {
  file: "Filing an entry", confirm: "Confirming an entry", match: "Checking a match", pad: "Filing encrypted zeros",
  deposit: "Depositing", advance: "Moving the cycle on",
};

/** The stage bar of the running step. After a reload it offers to continue where the step stopped. */
export function InFlight({ step, running, blocked, onContinue, onForget }: {
  step: Saved;
  running: boolean;
  blocked: string;
  onContinue: () => void;
  onForget: () => void;
}) {
  return (
    <section className="panel in-flight" aria-label="Step in progress">
      <div className="ledger-head"><span>{WHAT[step.kind]}, cycle {step.cycle}</span><Elapsed since={step.since} /></div>
      <ol className="phase-track stage-track">
        {STAGES.map((name, i) => (
          <li key={name} className={i < step.stage ? "done" : i === step.stage ? "now" : ""} aria-current={i === step.stage ? "step" : undefined}>{name}</li>
        ))}
      </ol>
      {!running && (
        <>
          <p className="small-text">{blocked || "This step is not finished. What was done is saved, so you can continue from here."}</p>
          <div className="row">
            <button type="button" className="button primary" disabled={Boolean(blocked)} onClick={onContinue}>Continue</button>
            <button type="button" className="button" onClick={onForget}>Forget this step</button>
          </div>
        </>
      )}
    </section>
  );
}
