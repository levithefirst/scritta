import { ArrowRight, Check, LockSimple, Prohibit } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loop, type Stage, type View } from "../components/Loop";
import { AsyncNote, Mark, External, Origin, Tx, useAsync } from "../components/ui";
import { read, short, usdc } from "../lib/chain";
import { FAKE, inspectAsCompetitor, loadDemo, RUN, tryFakeDebt, tx, type Inspection, type LiveDemo } from "../lib/demo";
import { fhe } from "../lib/preload";

const STEPS: { title: string; see: string; links: [string, string][] }[] = [
  {
    title: "Four companies enter what they owe",
    see: "8 hidden obligations in 6 entries, 120,000 owed in total.",
    links: [["A files its pair with B", "an entry on BscScan"]],
  },
  {
    title: "The other side confirms each entry",
    see: "All 6 entries match. Zama's key network signed each result.",
    links: [["B confirms its pair with A", "a confirmation"], ["open 6 match bits with KMS proof", "the signed result"]],
  },
  {
    title: "The contract cancels circular debt while everything is encrypted",
    see: "105,000 cancelled, 87.5% saved.",
    links: [["netting batch of 100", "the netting transaction"]],
  },
  {
    title: "Only the net moves, in confidential cUSDC",
    see: "15,000 settled instead of 120,000.",
    links: [["settle all in cUSDC", "the settlement"], ["verify receipt totals with KMS proof", "the receipt"]],
  },
];
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const bringIntoView = (element: Element | null) =>
  element?.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "nearest" });
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function RunRecord() {
  const [counts, setCounts] = useState<[bigint, bigint]>();
  useEffect(() => {
    Promise.all([read<bigint>("settledCycles"), read<bigint>("refusedEntries")]).then(setCounts, () => undefined);
  }, []);
  if (!counts) return <span>Reading the run record from BSC Testnet</span>;
  const [runs, refused] = counts;
  return <span>{String(runs)} clearing {runs === 1n ? "run" : "runs"}, {String(refused)} fake or wrong debts refused</span>;
}

function Receipt({ live }: { live?: LiveDemo }) {
  const verify = useAsync<bigint[]>();
  const cycle = live?.cycle;
  if (!cycle) return null;
  const share = new URL("https://x.com/intent/tweet");
  share.searchParams.set("text", `4 companies owed each other ${usdc(cycle.grossTotal)} cUSDC in a loop.\n\nScritta cancelled ${usdc(cycle.cancelledTotal)} of it on encrypted books and settled ${usdc(cycle.netTotal)}. Nobody outside saw who owed whom.\n\nBuilt with @zama on @BNBCHAIN testnet. #ZamaDeveloperProgram`);
  share.searchParams.set("url", `${location.origin}/`);
  const check = () => verify.run("Asking Zama's network to decrypt the three totals again. This can take up to 160 seconds.", async () => {
    const { decryptPublic } = await fhe();
    const { values } = await decryptPublic([cycle.gross, cycle.cancelled, cycle.net]);
    const stored = [cycle.grossTotal, cycle.cancelledTotal, cycle.netTotal];
    if (values.some((value, i) => BigInt(value) !== stored[i])) throw new Error("Zama's answer differs from the stored receipt.");
    return stored;
  });
  return (
    <section className="receipt" aria-labelledby="receipt-title">
      <div className="receipt-head">
        <div className="receipt-title"><Mark height={34} /><h3 id="receipt-title">Clearing receipt</h3></div>
        <Origin kind="Live" />
      </div>
      <dl>
        <div><dt>Owed in total</dt><dd>{usdc(cycle.grossTotal)}</dd></div>
        <div><dt>Cancelled</dt><dd>{usdc(cycle.cancelledTotal)}</dd></div>
        <div className="total"><dt>Settled in cUSDC</dt><dd>{usdc(cycle.netTotal)}</dd></div>
      </dl>
      <p className="muted small-text">Read from cycle {RUN.cycleId} on BSC Testnet just now. These three totals are the only amounts the contract ever publishes.</p>
      <div className="row">
        <button type="button" className="button" onClick={check} disabled={verify.state.status === "pending"}>Ask Zama to check the totals</button>
        <External href={share.href}>Share to X</External>
      </div>
      <AsyncNote state={verify.state} retry={verify.retry} />
      {verify.state.status === "done" && (
        <p className="note good"><Check size={18} aria-hidden /><span>Zama's network decrypted the same three totals and signed them.</span></p>
      )}
    </section>
  );
}

export function Home() {
  const [view, setView] = useState<View>("companies");
  const [stage, setStage] = useState<Stage>(0);
  const [shown, setShown] = useState(0); // how many demo steps are visible
  const demo = useAsync<LiveDemo>();
  const fake = useAsync<string>();
  const inspection = useAsync<Inspection>();
  const [live, setLive] = useState<LiveDemo>();
  const [playing, setPlaying] = useState(false);
  const figure = useRef<HTMLElement>(null);

  useEffect(() => void loadDemo().then(setLive, () => undefined), []);

  const play = useCallback(async () => {
    setPlaying(true);
    bringIntoView(figure.current);
    setView("companies");
    setStage(0);
    setShown(1);
    const loaded = demo.run("Reading the cycle from BSC Testnet", loadDemo);
    const beat = reduced() ? 0 : 1900;
    await pause(beat);
    setStage(1);
    setShown(2);
    await pause(beat);
    setStage(2);
    setShown(3);
    await pause(beat);
    setStage(3);
    setShown(4);
    const result = await loaded;
    if (result) setLive(result);
    setShown(5);
    setPlaying(false);
  }, [demo.run]);

  const inspect = () => {
    bringIntoView(document.getElementById("competitor"));
    setView("competitor");
    void inspection.run("Downloading the demo's transactions and searching them for amounts", inspectAsCompetitor);
  };

  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <h1>Settle what you owe each other without showing who owed whom.</h1>
          <p className="lead">
            Scritta lets a group of businesses cancel out the debts they owe each other in a loop, and move only the
            small leftover, while every amount stays hidden.
          </p>
          <div className="row">
            <button type="button" className="button primary" onClick={() => void play()} disabled={playing}>Run the 4-company demo</button>
            <button type="button" className="button" onClick={inspect}>Inspect as competitor</button>
          </div>
          <p className="muted small-text">No wallet needed. The demo replays a real run on BSC Testnet.</p>
        </div>

        <figure className="stage" ref={figure}>
          <div className="switch" role="group" aria-label="Who is looking">
            <button type="button" aria-pressed={view === "companies"} onClick={() => setView("companies")}>What the companies know</button>
            <button type="button" aria-pressed={view === "competitor"} onClick={() => setView("competitor")}>What everyone else sees</button>
          </div>
          <Loop view={view} stage={stage} handles={live?.handles} />
          <figcaption>
            {view === "companies"
              ? stage < 2 ? "8 obligations, 120,000 cUSDC. Each company sees only its own lines." : "The loop cancels. 15,000 cUSDC is left to pay."
              : "Ciphertext handles from BSC Testnet. No amount, no direction."}
          </figcaption>
        </figure>
      </section>

      {shown > 0 && (
        <section className="run" aria-label="Demo run">
          <ol className="steps">
            {STEPS.slice(0, Math.min(shown, 4)).map((step, i) => (
              <li key={step.title}>
                <span className="step-number" aria-hidden>{i + 1}</span>
                <div>
                  <h3>{step.title} <Origin kind="Recorded" /></h3>
                  <p>{step.see}</p>
                  <p className="links">{step.links.map(([label, text]) => <Tx key={label} hash={tx(label)}>{text}</Tx>)}</p>
                </div>
              </li>
            ))}
          </ol>
          <div>
            <AsyncNote state={demo.state} retry={demo.retry} />
            {shown > 4 && <Receipt live={live} />}
          </div>
        </section>
      )}

      <section className="split" id="competitor">
        <div>
          <h2>A competitor opens BscScan and sees no amounts</h2>
          <p>
            Your browser downloads the demo's transactions and searches them for every amount in the demo. Both
            directions of a pair are always filed, and an encrypted zero looks like any other number, so even who owes
            whom stays hidden.
          </p>
          <button type="button" className="button" onClick={inspect} disabled={inspection.state.status === "pending"}>Inspect as competitor</button>
          <AsyncNote state={inspection.state} retry={inspection.retry} />
        </div>
        <div className="ledger" aria-live="polite">
          {inspection.state.status === "done" ? (
            <>
              <div className="ledger-head"><span>{inspection.state.value.transactions} transactions searched</span><Origin kind="Live" /></div>
              <p className="big-number">{inspection.state.value.found} <span>obligation amounts visible</span></p>
              <dl className="raw">
                <div><dt>Sent by</dt><dd><code>{short(inspection.state.value.sample.from, 10, 6)}</code></dd></div>
                <div><dt>I owe</dt><dd><code>{short(inspection.state.value.sample.handles[0]!, 12, 6)}</code></dd></div>
                <div><dt>They owe</dt><dd><code>{short(inspection.state.value.sample.handles[1]!, 12, 6)}</code></dd></div>
              </dl>
              <p className="links"><Tx hash={inspection.state.value.sample.hash}>Open this entry on BscScan</Tx></p>
              <p className="muted small-text">What is public: which companies joined, which pairs filed, and whether both sides agreed.</p>
            </>
          ) : (
            <p className="empty"><LockSimple size={28} aria-hidden /><span>The search result will appear here.</span></p>
          )}
        </div>
      </section>

      <section className="split" id="fake-debt">
        <div>
          <h2>Nobody can invent a debt</h2>
          <p>
            In an open cycle on BSC Testnet, company A claims that company B owes it 50,000. B never agreed. Press the
            button and your browser asks the live contract to accept A's claim.
          </p>
          <button type="button" className="button" disabled={fake.state.status === "pending"} onClick={() => void fake.run("Asking the contract on BSC Testnet", tryFakeDebt)}>Try a fake debt</button>
          <AsyncNote state={fake.state} retry={fake.retry} />
        </div>
        <div className="ledger" aria-live="polite">
          {fake.state.status === "done" ? (
            <>
              <div className="ledger-head"><span>Cycle {FAKE.cycleId}, entry {FAKE.entryId}</span><Origin kind="Live" /></div>
              <p className="refused"><Prohibit size={30} aria-hidden /> Refused</p>
              <p>{fake.state.value === "DeadlinePassed"
                ? "The contract answered DeadlinePassed. The claim was never confirmed, so it counts for nothing."
                : "The contract answered OnlyCounterpartyCanConfirm. Only B can confirm a debt of B."}</p>
              <p className="links">
                <Tx hash={FAKE.filedIn}>The claim</Tx>
                <Tx hash={tx("A tries to confirm its own claim")}>A recorded refusal on BscScan</Tx>
              </p>
              <p className="muted small-text">This was a read-only call to the contract, so it cost nothing and left no transaction.</p>
            </>
          ) : (
            <p className="empty"><LockSimple size={28} aria-hidden /><span>The contract's answer will appear here.</span></p>
          )}
        </div>
      </section>

      <section className="closing">
        <h2>Clear your own group</h2>
        <p>
          Open a cycle with 3 to 20 companies and test money. No partners at hand? The app can create practice companies
          in your browser, so you can play every side.
        </p>
        <a className="button primary" href="/app">Open the workspace <ArrowRight size={18} aria-hidden /></a>
      </section>
    </>
  );
}
