import { ArrowSquareOut, Check, CircleNotch, LinkSimple, WarningCircle } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { short, txUrl } from "../lib/chain";
import { explainContractError } from "../lib/errors";

/** The Scritta mark. CSS shows the version drawn for the current theme. */
export function Mark({ height }: { height: number }) {
  const size = { height, width: Math.round(height * 1.3) };
  return (
    <span className="mark" aria-hidden>
      <img src="/brand/mark-dark.png" alt="" className="only-dark" style={size} />
      <img src="/brand/mark-light.png" alt="" className="only-light" style={size} />
    </span>
  );
}

export function External({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="external">
      {children}
      <ArrowSquareOut size={14} aria-hidden />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export const Tx = ({ hash, children }: { hash: string; children?: ReactNode }) => (
  <External href={txUrl(hash)}>{children ?? <code>{short(hash)}</code>}</External>
);

export const receiptLink = (cycleId: bigint | number) => `${location.origin}/?cycle=${cycleId}#receipt`;

/** Copies the address that opens one cycle's receipt. If the browser refuses, it shows the address instead. */
export function CopyReceiptLink({ cycleId }: { cycleId: bigint | number }) {
  const [state, setState] = useState<"idle" | "copied" | "refused">("idle");
  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(timer);
  }, [state]);
  const link = receiptLink(cycleId);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setState("copied");
    } catch {
      setState("refused");
    }
  };
  return (
    <>
      <button type="button" className="button small" onClick={() => void copy()}>
        {state === "copied" ? <Check size={16} aria-hidden /> : <LinkSimple size={16} aria-hidden />} {state === "copied" ? "Link copied" : "Copy receipt link"}
      </button>
      <span role="status" className={state === "refused" ? "copy-by-hand" : "sr-only"}>{state === "copied" ? "Link copied" : state === "refused" ? `Copy this address: ${link}` : ""}</span>
    </>
  );
}

/** Says how a result came about. Live: read or computed now. Recorded: a past real transaction.
 *  Simulated: worked out in the page, without the chain. */
export const Origin = ({ kind }: { kind: "Live" | "Recorded" | "Simulated" }) => (
  <span className={`origin origin-${kind.toLowerCase()}`}>{kind}</span>
);

export type AsyncState<T> =
  | { status: "idle" }
  | { status: "pending"; since: number; note: string }
  | { status: "done"; value: T }
  | { status: "failed"; message: string };

/** Runs one job at a time and keeps its pending text, result or error. */
export function useAsync<T>() {
  const [state, setState] = useState<AsyncState<T>>({ status: "idle" });
  const last = useRef<{ note: string; work: (say: (note: string) => void) => Promise<T> } | undefined>(undefined);
  const run = useCallback(async (note: string, work: (say: (note: string) => void) => Promise<T>) => {
    last.current = { note, work };
    const since = Date.now();
    setState({ status: "pending", since, note });
    try {
      const value = await work((next) => setState({ status: "pending", since, note: next }));
      setState({ status: "done", value });
      return value;
    } catch (error) {
      setState({ status: "failed", message: explainContractError(error).message });
      return undefined;
    }
  }, []);
  const retry = useCallback(() => last.current && void run(last.current.note, last.current.work), [run]);
  return { state, run, retry };
}

const clock = (ms: number) => {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return seconds < 120 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
};

export function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <span className="elapsed" aria-hidden>{clock(now - since)}</span>;
}

/** Pending text with a clock, or the error with a retry button. Renders nothing otherwise. */
export function AsyncNote({ state, retry, clock: timed = true }: { state: AsyncState<unknown>; retry: () => void; clock?: boolean }) {
  return (
    <div role="status" className="async-slot">
      {state.status === "pending" && (
        <p className="note pending">
          <CircleNotch size={18} className="spin" aria-hidden />
          <span>{state.note}</span>
          {timed && <Elapsed since={state.since} />}
        </p>
      )}
      {state.status === "failed" && (
        <div className="note failed">
          <WarningCircle size={18} aria-hidden />
          <span>{state.message}</span>
          <button type="button" className="button small" onClick={retry}>Try again</button>
        </div>
      )}
    </div>
  );
}
