import { STAGES, whoSees, type Saved } from "../lib/progress";
import { WaitBar } from "./WaitBar";

const WHAT: Record<Saved["kind"], string> = {
  file: "Filing an entry", confirm: "Confirming an entry", match: "Checking a match", pad: "Filing encrypted zeros",
  deposit: "Depositing", advance: "Moving the cycle on", prove: "Proving a limit",
};

/** The stage bar of the running step. After a reload it offers to continue where the step stopped. */
export function InFlight({ step, running, tries, blocked, onContinue, onForget }: {
  step: Saved;
  running: boolean;
  tries: number;
  blocked: string;
  onContinue: () => void;
  onForget: () => void;
}) {
  return (
    <section className="panel in-flight" aria-label="Step in progress">
      <WaitBar label={`${WHAT[step.kind]}, cycle ${step.cycle}`} stages={STAGES} at={step.stage} since={step.since} tries={running ? tries : 1} {...whoSees(step.kind, step.stage)} />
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
