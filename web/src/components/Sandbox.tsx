import { useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { MAX_AMOUNT, netBooks, parseAmount, PRESETS, type Books } from "../lib/netting";
import { Tally } from "./Tally";
import { Origin } from "./ui";

const LETTERS = ["A", "B", "C", "D"] as const;
const show = (amount: number) => amount.toLocaleString("en-US");
const net = (position: number) =>
  position < 0 ? `pays ${show(-position)}` : position > 0 ? `receives ${show(position)}` : "pays 0";
/** Why an entry cannot be used, or undefined when it can. */
const problemWith = (text: string) => {
  const amount = parseAmount(text);
  if (amount === undefined) return "Use whole numbers 0 or higher.";
  return amount > MAX_AMOUNT ? `Use ${show(MAX_AMOUNT)} or less.` : undefined;
};

/** A 4-company calculator. It runs in the page only: no wallet, no network, no contract. */
export function Sandbox() {
  const [preset, setPreset] = useState<number | undefined>(0);
  const [names, setNames] = useState<readonly string[]>(PRESETS[0]!.companies);
  const [owes, setOwes] = useState<Books>(PRESETS[0]!.owes);
  // What someone typed, kept exactly as typed: the cell in use, and every cell that still needs a fix.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const problems = [...new Set(Object.values(typed).map(problemWith).filter(Boolean))];
  const result = useMemo(() => netBooks(owes), [owes]);

  const choose = (i: number) => {
    setPreset(i);
    setNames(PRESETS[i]!.companies);
    setOwes(PRESETS[i]!.owes);
    setTyped({});
  };
  const edit = (x: number, y: number, text: string) => {
    setTyped((all) => ({ ...all, [`${x}${y}`]: text }));
    setPreset(undefined);
    if (problemWith(text)) return;
    const amount = parseAmount(text)!;
    setOwes((all) => all.map((row, i) => (i === x ? row.map((old, k) => (k === y ? amount : old)) : row)));
  };
  // A cell in use shows plain digits, so commas never move the cursor. A bad entry stays as it is.
  const enter = (x: number, y: number, input: HTMLInputElement) => {
    flushSync(() => setTyped((all) => ({ [`${x}${y}`]: String(owes[x]![y]), ...all })));
    input.select();
  };
  const leave = (x: number, y: number) =>
    setTyped((all) => Object.fromEntries(Object.entries(all).filter(([cell, text]) => cell !== `${x}${y}` || problemWith(text))));

  return (
    <section className="block sandbox" id="try" aria-labelledby="try-title">
      <div className="sandbox-head">
        <h2 id="try-title">Try your own <span className="nowrap">4-company</span> loop</h2>
        <p className="simulated"><Origin kind="Simulated" /> <span>Runs in your browser. Nothing is sent, and nothing here is on-chain.</span></p>
      </div>
      <div className="pills" role="group" aria-label="Example groups">
        {PRESETS.map(({ name }, i) => (
          <button type="button" key={name} className="pill" aria-pressed={preset === i} onClick={() => choose(i)}>{name}</button>
        ))}
        <button type="button" className="pill plain" onClick={() => { setPreset(undefined); setOwes(owes.map((row) => row.map(() => 0))); setTyped({}); }}>Clear all</button>
      </div>
      <p className="muted story">{preset === undefined ? "Your own numbers. Change any amount and the result follows." : PRESETS[preset]!.story}</p>

      <div className="sandbox-body">
        <div className="cell">
          <table className="books">
            <caption>Each row owes each column, in cUSDC. Select any amount to change it.</caption>
            <thead><tr><td />{LETTERS.map((letter) => <th scope="col" key={letter}>{letter}</th>)}<th scope="col" className="sum">Owes in total</th></tr></thead>
            <tbody>
              {LETTERS.map((from, x) => (
                <tr key={from}>
                  <th scope="row">{from} <span className="who">{names[x]}</span></th>
                  {LETTERS.map((to, y) => {
                    const text = typed[`${x}${y}`];
                    const bad = text !== undefined && problemWith(text) !== undefined;
                    return (
                      <td key={to}>
                        {x === y ? <span className="self" aria-hidden /> : (
                          <input inputMode="numeric" autoComplete="off" aria-label={`${from}, ${names[x]}, owes ${to}, ${names[y]}`}
                            aria-invalid={bad || undefined} aria-describedby={bad ? "try-problem" : undefined}
                            className={(text ?? show(owes[x]![y]!)).length > 7 ? "long" : undefined}
                            value={text ?? show(owes[x]![y]!)} onFocus={(e) => enter(x, y, e.currentTarget)}
                            onChange={(e) => edit(x, y, e.target.value)} onBlur={() => leave(x, y)} />
                        )}
                      </td>
                    );
                  })}
                  <td className="sum">{show(owes[x]!.reduce((sum, amount) => sum + amount, 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {problems.length > 0 && (
            <p id="try-problem" className="note failed" role="alert">{problems.join(" ")} Until then, the result uses the last amount that worked.</p>
          )}
          <p className="muted small-text legend">{LETTERS.map((letter, i) => `${letter}: ${names[i]}`).join(", ")}</p>
        </div>

        <div className="cell sandbox-result">
          <p className="saved"><output aria-live="polite"><span key={result.saved} className="tick">{result.saved.toFixed(1)}%</span></output> <span>less money has to move</span></p>
          <Tally gross={result.gross} cancelled={result.cancelled} net={result.net} />
          <h3>Net settlement per company</h3>
          <dl className="facts positions">
            {LETTERS.map((letter, i) => (
              <div key={letter}><dt>{letter}, {names[i]}</dt><dd className={result.positions[i]! > 0 ? "receives" : ""}><span key={result.positions[i]} className="tick">{net(result.positions[i]!)}</span></dd></div>
            ))}
          </dl>
          <p className="small-text">This page can read your numbers, because you typed them here. On BSC Testnet the contract does the same sums on encrypted numbers, and nobody reads them.</p>
        </div>
      </div>
    </section>
  );
}
