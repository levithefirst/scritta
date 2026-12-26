import { ArrowRight, Check, LockSimple, Prohibit } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loop, type Stage, type View } from "../components/Loop";
import { AsyncNote, Mark, External, Origin, Tx, useAsync } from "../components/ui";
import { read, short, usdc } from "../lib/chain";
import { ReceiptCards } from "../components/ReceiptCards";
import { ReflowTable } from "../components/ReflowTable";
import { Sandbox } from "../components/Sandbox";
import { WaitBar } from "../components/WaitBar";
import { exitTx, FAKE, inspectAsCompetitor, loadDemo, RUN, tryFakeDebt, tx, type Inspection, type LiveDemo } from "../lib/demo";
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
const CHECK_STAGES = ["Load", "KMS proof", "Compare"] as const;
const GRANT = "A grants an auditor view of its own net";
const COMPARE = [
  ["Who sees your amounts", "Everyone", "The operator of the clearinghouse", "Only the two sides of each debt"],
  ["Who does the netting", "Anyone, on open books", "The operator, on books it can read", "The contract, on encrypted books"],
  ["If someone invents a debt", "Anyone can check it, and read it", "You trust the operator to catch it", "It counts only if the other side confirms"],
  ["If the operator stops", "The contract keeps running", "You wait for the operator", "You take your deposit back yourself"],
  ["Showing an auditor", "Everyone sees everything", "The operator writes a report", <>You open your own net, and only that. <Tx hash={tx(GRANT)}>A live grant</Tx></>],
];
const PRIMITIVES = [
  ["FHE.eq", "checks that both sides entered the same numbers"],
  ["FHE.add", "adds up what each company owes and is owed"],
  ["FHE.lt", "finds out which of the two is larger"],
  ["FHE.sub", "takes one from the other to get the net"],
  ["FHE.select", "keeps the right result without saying which"],
  ["FHE.le", "checks that every deposit covers its debt"],
  ["ERC-7984 cUSDC", "moves the net with the amount encrypted"],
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
  const [at, setAt] = useState(0);
  const [tries, setTries] = useState(1);
  const cycle = live?.cycle;
  if (!cycle) return null;
  const share = new URL("https://x.com/intent/tweet");
  share.searchParams.set("text", `4 companies owed each other ${usdc(cycle.grossTotal)} cUSDC in a loop.\n\nScritta cancelled ${usdc(cycle.cancelledTotal)} of it on encrypted books and settled ${usdc(cycle.netTotal)}. Nobody outside saw who owed whom.\n\nBuilt with @zama on @BNBCHAIN testnet. #ZamaDeveloperProgram`);
  share.searchParams.set("url", `${location.origin}/`);
  const check = () => verify.run("Asking Zama's network. This usually takes a few seconds and can take up to 160.", async () => {
    setAt(0);
    setTries(1);
    const { decryptPublic } = await fhe();
    setAt(1);
    const { values } = await decryptPublic([cycle.gross, cycle.cancelled, cycle.net], setTries);
    setAt(2);
    const stored = [cycle.grossTotal, cycle.cancelledTotal, cycle.netTotal];
    if (values.some((value, i) => BigInt(value) !== stored[i])) throw new Error("Zama's answer differs from the stored receipt.");
    return stored;
  });
  return (
    <section className="receipt" aria-labelledby="receipt-title">
      <div className="receipt-head">
        <div className="receipt-title"><Mark height={34} /><h2 id="receipt-title">Clearing receipt</h2></div>
        <Origin kind="Live" />
      </div>
      <dl>
        <div><dt>Owed in total</dt><dd>{usdc(cycle.grossTotal)}</dd></div>
        <div><dt>Cancelled</dt><dd>{usdc(cycle.cancelledTotal)}</dd></div>
        <div className="total"><dt>Settled in cUSDC</dt><dd>{usdc(cycle.netTotal)}</dd></div>
      </dl>
      <p className="muted small-text">Read from cycle {RUN.cycleId} on BSC Testnet just now. These three totals are the only sums of the cycle that are ever opened.</p>
      <div className="row">
        <button type="button" className="button" onClick={check} disabled={verify.state.status === "pending"}>Ask Zama to check the totals</button>
        <External href={share.href}>Share to X</External>
      </div>
      <p className="small-text">
        <strong>Ask Zama to check the totals</strong> makes Zama's key network decrypt these three totals again, now, and
        compares them with the receipt. A <strong>KMS proof</strong> is the signed answer of that network, which the
        contract checked before it stored a total.
      </p>
      {verify.state.status === "pending" && (
        <WaitBar label="Checking the totals" stages={CHECK_STAGES} at={at} since={verify.state.since} tries={tries}
          you="The three totals above." others="The same three totals. Who owed whom stays encrypted." />
      )}
      <AsyncNote state={verify.state} retry={verify.retry} clock={false} />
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
          <p className="quote">"Public Settlement, Private Books"</p>
          <h1>Settle what you owe each other without showing who owed whom.</h1>
          <p className="lead">
            Scritta lets a group of businesses cancel out the debts they owe each other in a loop, and move only the
            small leftover, while every amount stays hidden.
          </p>
          <div className="row">
            <button type="button" className="button primary" onClick={() => void play()} disabled={playing}>Run the 4-company demo</button>
            <button type="button" className="button" onClick={inspect}>See what a competitor sees on BscScan</button>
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
                  <h2>{step.title} <Origin kind="Recorded" /></h2>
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

      <Sandbox />

      <ReceiptCards />

      <section className="block">
        <h2>Why clear debts together</h2>
        <p>
          In this demo the group needs 15,000 in cash instead of 120,000, which is 87.5% less. That is one example, not a
          forecast. Netting between many parties is an old idea with real results: CLS, which settles currency trades for
          large banks, says its netting <External href="https://www.cls-group.com/products/settlement/clssettlement/">cuts funding needs by over 96%</External>.
          For small firms, a study of real data from the Sardex network in Sardinia found <External href="https://www.mdpi.com/1911-8074/13/12/295">about
          25% less net debt from clearing alone, and 50% with mutual credit</External>. Both need an operator who can see the books. Scritta does not.
        </p>
        <p>
          Open books have a price. In March 2025 one trader's $521 million Bitcoin position on Hyperliquid was visible to
          everyone, with its size and the exact price that would wipe it out. <External href="https://decrypt.co/310220/crypto-traders-hunting-521-million-bitcoin-whale">Other
          traders teamed up in public to push the price there</External> (Decrypt, 17 March 2025). A company that settles its debts on a public chain shows its
          partners, its amounts and its weak moments in the same way.
        </p>
        <ReflowTable label="Public chain, trusted clearinghouse and Scritta compared" head={["Question", "Public chain", "Trusted clearinghouse", "Scritta"]} rows={COMPARE} />
      </section>

      <section className="split" id="competitor">
        <div>
          <h2>A competitor opens BscScan and sees no amounts</h2>
          <p>
            Your browser downloads the demo's transactions and searches them for every amount in the demo. Both
            directions of a pair are always filed, and an encrypted zero looks like any other number, so even who owes
            whom stays hidden.
          </p>
          <button type="button" className="button" onClick={inspect} disabled={inspection.state.status === "pending"}>See what a competitor sees on BscScan</button>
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
          <p className="small-text">
            <strong>Live:</strong> the button makes a read-only check. It costs nothing and leaves no transaction. <strong>Recorded:</strong> A
            also tried it with a real transaction, which <Tx hash={tx("A tries to confirm its own claim")}>reverted on BscScan</Tx>.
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
              <p className="links"><Tx hash={FAKE.filedIn}>The claim on BscScan</Tx></p>
            </>
          ) : (
            <p className="empty"><LockSimple size={28} aria-hidden /><span>The contract's answer will appear here.</span></p>
          )}
        </div>
      </section>

      <section className="split" id="exit">
        <div>
          <h2>What if we disappear?</h2>
          <p>
            Your deposit does not depend on us. When the deadlines pass, any company takes its own deposit back with one
            transaction. It needs no operator, no website and no answer from Zama's network.
          </p>
          <p>
            Cycles can also ask every company for the same small bond. It comes back when the cycle settles or expires. If
            someone deposits too little, only that company loses its bond, and the others share it.
          </p>
          <p>We tested it: the operator opened a cycle and then did nothing more. Company B left with its money.</p>
        </div>
        <div className="ledger">
          <div className="ledger-head"><span>Real transactions, both ways out</span><Origin kind="Recorded" /></div>
          <h3>The operator vanished</h3>
          <p className="links">
            <Tx hash={exitTx("expired: B deposits, nobody else does")}>B deposits</Tx>
            <Tx hash={exitTx("CycleExpired: B leaves with its deposit, without the operator")}>CycleExpired, B gets it back</Tx>
          </p>
          <h3>Someone deposited too little</h3>
          <p className="links">
            <Tx hash={exitTx("CycleRefused: the underfunded cycle is refused")}>CycleRefused</Tx>
            <Tx hash={exitTx("refund: B takes its deposit back")}>B is refunded</Tx>
          </p>
          <p className="muted small-text">Without a bond, the contract says that the cycle was short, never who was short or by how much.</p>
          <h3>The same, in a cycle with a bond</h3>
          <p className="links">
            <Tx hash={exitTx("BondForfeited: only A was short, with KMS proof")}>One bit per company is opened</Tx>
            <Tx hash={exitTx("bonded: B takes its bond and its share back")}>B gets its bond and a share of A's</Tx>
          </p>
        </div>
      </section>

      <section className="block" id="how">
        <h2>How it's built</h2>
        <p>The contract computes on encrypted numbers with Zama's FHEVM. These are the operations it uses.</p>
        <ul className="primitives">{PRIMITIVES.map(([name, does]) => <li key={name}><code>{name}</code><span>{does}</span></li>)}</ul>
        <p>
          A <strong>KMS proof</strong> is a signed answer: Zama's key network decrypts one value that the contract made
          public, and the contract checks the signatures before it believes the answer.
        </p>
      </section>

      <section className="closing">
        <h2>Clear your own group</h2>
        <p>
          Open a cycle with 4 to 20 companies and test money. No partners at hand? The app can create practice companies
          in your browser, so you can play every side.
        </p>
        <a className="button primary" href="/app">Open the workspace <ArrowRight size={18} aria-hidden /></a>
      </section>
    </>
  );
}
