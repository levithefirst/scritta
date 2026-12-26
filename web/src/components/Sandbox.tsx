import { useMemo, useState } from "react";
import { netBooks, PRESETS, type Books } from "../lib/netting";
import { Origin } from "./ui";

const LETTERS = ["A", "B", "C", "D"] as const;
const MAX_DIGITS = 9;
const show = (amount: number) => amount.toLocaleString("en-US");
const net = (position: number) =>
  position < 0 ? `pays ${show(-position)}` : position > 0 ? `receives ${show(position)}` : "pays 0";

/** A 4-company calculator. It runs in the page only: no wallet, no network, no contract. */
export function Sandbox() {
  const [preset, setPreset] = useState<number | undefined>(0);
  const [names, setNames] = useState<readonly string[]>(PRESETS[0]!.companies);
  const [owes, setOwes] = useState<Books>(PRESETS[0]!.owes);
  const result = useMemo(() => netBooks(owes), [owes]);

  const choose = (i: number) => {
    setPreset(i);
    setNames(PRESETS[i]!.companies);
    setOwes(PRESETS[i]!.owes);
  };
  const edit = (x: number, y: number, text: string) => {
    const amount = Number(text.replace(/\D/g, "").slice(0, MAX_DIGITS));
    setPreset(undefined);
    setOwes((all) => all.map((row, i) => (i === x ? row.map((old, k) => (k === y ? amount : old)) : row)));
  };

  return (
    <section className="block sandbox" id="try" aria-labelledby="try-title">
      <div className="sandbox-head">
        <h2 id="try-title">Try your own <span className="nowrap">4-company</span> loop</h2>
        <p className="simulated"><Origin kind="Simulated" /> <span>Runs in your browser. Nothing is sent, and nothing here is on-chain.</span></p>
      </div>
      <div className="row" role="group" aria-label="Example groups">
        {PRESETS.map(({ name }, i) => (
          <button type="button" key={name} className="button small choice" aria-pressed={preset === i} onClick={() => choose(i)}>{name}</button>
        ))}
        <button type="button" className="button small" onClick={() => { setPreset(undefined); setOwes(owes.map((row) => row.map(() => 0))); }}>Clear all</button>
      </div>
      <p className="muted story">{preset === undefined ? "Your own numbers. Change any amount and the result follows." : PRESETS[preset]!.story}</p>

      <div className="sandbox-body">
        <div className="panel">
          <table className="books">
            <caption>Each row owes each column, in cUSDC</caption>
            <thead><tr><td />{LETTERS.map((letter) => <th scope="col" key={letter}>{letter}</th>)}</tr></thead>
            <tbody>
              {LETTERS.map((from, x) => (
                <tr key={from}>
                  <th scope="row">{from}</th>
                  {LETTERS.map((to, y) => (
                    <td key={to}>
                      {x === y ? <span className="self" aria-hidden /> : (
                        <input inputMode="numeric" autoComplete="off" aria-label={`${from}, ${names[x]}, owes ${to}, ${names[y]}`}
                          value={show(owes[x]![y]!)} onFocus={(e) => e.target.select()} onChange={(e) => edit(x, y, e.target.value)} />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small-text">{LETTERS.map((letter, i) => `${letter}: ${names[i]}`).join(", ")}</p>
        </div>

        <div className="panel sandbox-result">
          <p className="big-number"><output aria-live="polite">{result.saved.toFixed(1)}%</output> <span>less money has to move</span></p>
          <div className="bar" aria-hidden>
            <i style={{ width: `${result.saved}%` }} />
          </div>
          <dl className="facts">
            <div><dt>Owed in total</dt><dd>{show(result.gross)}</dd></div>
            <div><dt>Cancelled by netting</dt><dd>{show(result.cancelled)}</dd></div>
            <div><dt>Left to settle</dt><dd><strong>{show(result.net)}</strong></dd></div>
          </dl>
          <h3>Net settlement per company</h3>
          <dl className="facts">
            {LETTERS.map((letter, i) => (
              <div key={letter}><dt>{letter}, {names[i]}</dt><dd className={result.positions[i]! > 0 ? "receives" : ""}>{net(result.positions[i]!)}</dd></div>
            ))}
          </dl>
          <p className="small-text">This page can read your numbers, because you typed them here. On BSC Testnet the contract does the same sums on encrypted numbers, and nobody reads them.</p>
        </div>
      </div>
    </section>
  );
}
