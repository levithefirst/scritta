import { ArrowsLeftRight, CheckCircle, LockSimple } from "@phosphor-icons/react";
import type { CSSProperties, Ref } from "react";
import { COMPANIES, NAMES, PAIRS, RUN } from "../lib/demo";
import { netBooks } from "../lib/netting";
import { Summary } from "./Summary";

/** outside: what a stranger reads on the public chain. group: what the companies settle. */
export type View = "outside" | "group";
// 0: the entries, 1: both sides confirmed, 2: netted into one position per company, 3: settled
export type Stage = 0 | 1 | 2 | 3;

const BOOKS = NAMES.map((_, x) => NAMES.map((_, y) =>
  PAIRS.reduce((sum, [a, b, aOwes, bOwes]) => sum + (a === x && b === y ? aOwes : a === y && b === x ? bOwes : 0), 0)));
const RESULT = netBooks(BOOKS);
const show = (amount: number) => amount.toLocaleString("en-US");
const total = (amounts: number[]) => amounts.reduce((sum, amount) => sum + amount, 0);

const Company = ({ i }: { i: number }) => <span><span className="long-name">Company </span>{NAMES[i]}</span>;

/** One amount of one entry: a sealed code for outsiders, the number for the two companies. */
const Amount = ({ handle, value }: { handle?: string; value: number }) => (
  <td>
    <span className="sealed"><LockSimple size={13} weight="bold" aria-hidden /><span className="sr-only">Encrypted </span><code>{handle ? `${handle.slice(0, 6)}...` : "0x....."}</code></span>
    <span className="clear">{show(value)}</span>
  </td>
);

export function ClearingDesk({ view, stage, handles, onView, onStage, done, ref }: {
  view: View;
  stage: Stage;
  handles?: string[][];
  onView: (view: View) => void;
  onStage: (stage: Stage) => void;
  done: boolean;
  ref?: Ref<HTMLElement>;
}) {
  const netted = view === "group" && stage >= 2;
  const { gross, cancelled, net, saved, positions } = RESULT;
  const before = view === "group" && stage < 2;
  // Outsiders see codes, so the column names say what they hide. Phones have no room for the word.
  const sealed = view === "outside" && <span className="long-name">, encrypted</span>;
  return (
    <figure className="bezel" ref={ref} aria-label="The clearing desk of the 4-company demo">
      <div className="frame desk">
        <div className="frame-bar">
          <div className="segments" role="group" aria-label="Who is looking">
            <button type="button" aria-pressed={view === "outside"} onClick={() => onView("outside")}>What competitors see on-chain</button>
            <button type="button" aria-pressed={view === "group"} onClick={() => onView("group")}>What actually settles</button>
          </div>
          <span className="chip"><i className="dot" />Cycle {RUN.cycleId} settled</span>
        </div>
        <div className="desk-body">
          <div className={`desk-main ${view} ${netted ? "netted" : ""}`}>
            <table className="ledger obligations" aria-label="The 6 bilateral pairs (8 obligations) of the demo">
              <thead><tr><th scope="col"><span className="long-name">Bilateral pair</span><span className="short-name">Pair</span></th><th scope="col">Payable{sealed}</th><th scope="col">Receivable{sealed}</th><th scope="col" className="state">Status</th></tr></thead>
              <tbody>
                {PAIRS.map(([x, y, xOwes, yOwes], i) => {
                  // The chain stores each pair in address order, so find which code belongs to which side.
                  const inOrder = COMPANIES[x]!.toLowerCase() < COMPANIES[y]!.toLowerCase();
                  const pair = handles?.[i];
                  return (
                    <tr key={`${x}${y}`} style={{ "--row": i } as CSSProperties}>
                      <th scope="row"><Company i={x} /><ArrowsLeftRight size={14} aria-label="and" /><Company i={y} /></th>
                      <Amount handle={pair?.[inOrder ? 0 : 1]} value={xOwes} />
                      <Amount handle={pair?.[inOrder ? 1 : 0]} value={yOwes} />
                      <td className="state">{before && stage === 0 ? "Filed" : "Confirmed"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <table className="ledger positions" aria-label="Net position of each company">
              <thead><tr><th scope="col">Net position</th><th scope="col" className="wide">Payable</th><th scope="col" className="wide">Receivable</th><th scope="col">Settles</th></tr></thead>
              <tbody>
                {NAMES.map((name, i) => {
                  const position = positions[i]!;
                  return (
                    <tr key={name} style={{ "--row": i } as CSSProperties}>
                      <th scope="row">Company {name}</th>
                      <td className="wide">{show(total(BOOKS[i]!))}</td>
                      <td className="wide">{show(total(BOOKS.map((row) => row[i]!)))}</td>
                      <td className={position > 0 ? "receives" : ""}>
                        <span className="verb">{position > 0 ? "receives" : "pays"}</span> {show(Math.abs(position))}
                        <CheckCircle size={18} weight="fill" className={stage === 3 ? "tickmark on" : "tickmark"} aria-hidden />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {before
            ? <Summary title="Before netting" label="Still to pay, cUSDC" gross={gross} cancelled={0} net={gross} saved={0} />
            : <Summary title="Totals of the cycle" gross={gross} cancelled={cancelled} net={net} saved={saved} />}
        </div>
        <figcaption>
          {view === "outside"
            ? <span>Real codes from the public chain. A stranger sees which pairs filed and the three totals, never an amount or who owes whom.</span>
            : <span>Opened up for this demo. In a real cycle each company sees only its own lines.</span>}
          {view === "group" && stage !== 1 && (
            <button type="button" className="link" onClick={() => onStage(netted ? 0 : 3)}>{netted ? "Show the 6 pairs" : "Show the net positions"}</button>
          )}
          {view === "group" && done && netted && <a href="#receipt">See the receipt</a>}
        </figcaption>
      </div>
    </figure>
  );
}
