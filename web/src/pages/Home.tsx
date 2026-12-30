import { Check, LockSimple, Prohibit } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { ClearingDesk, type Stage, type View } from "../components/ClearingDesk";
import { AsyncNote, CopyReceiptLink, External, Origin, receiptLink, Tx, useAsync } from "../components/ui";
import { read, short, usdc, type Cycle } from "../lib/chain";
import { ReceiptCards } from "../components/ReceiptCards";
import { ReflowTable } from "../components/ReflowTable";
import { Sandbox } from "../components/Sandbox";
import { WaitBar } from "../components/WaitBar";
import { DEMO_CYCLE, exitTx, FAKE, inspectAsCompetitor, loadDemo, RUN, tryFakeDebt, tx, type Inspection, type LiveDemo } from "../lib/demo";
import { fhe } from "../lib/preload";

const STEPS: { title: string; see: string; links: [string, string][] }[] = [
  {
    title: "Each company enters what it owes",
    see: "Amounts are locked in the browser before they leave it. The demo has 6 pairs (8 obligations) with 120,000 owed in total.",
    links: [["A files its pair with B", "An entry"]],
  },
  {
    title: "The other side confirms",
    see: "A debt counts only when both sides state the same number. All 6 pairs (8 obligations) matched.",
    links: [["B confirms its pair with A", "A confirmation"], ["open 6 match bits with KMS proof", "The signed result"]],
  },
  {
    title: "The circle cancels",
    see: "The contract nets the entries while they stay encrypted. 105,000 never has to move.",
    links: [["netting batch of 100", "The netting"]],
  },
  {
    title: "Only the difference is paid",
    see: "15,000 settles instead of 120,000, and the three totals are signed and published.",
    links: [["settle all in cUSDC", "The settlement"], ["verify receipt totals with KMS proof", "The receipt"]],
  },
];
const CHECK_STAGES = ["Load", "KMS proof", "Compare"] as const;
const GRANT = "A grants an auditor view of its own net";
const LIMIT = "B asks for a proof that its net was at most 12,000";
const COMPARE = [
  ["Who sees your amounts", "Everyone", "The operator of the clearinghouse", "Only the two sides of each debt"],
  ["Who does the netting", "Anyone, on open books", "The operator, on books it can read", "The contract, on encrypted books"],
  ["If someone invents a debt", "Anyone can check it, and read it", "You trust the operator to catch it", "It counts only if the other side confirms"],
  ["If the operator stops", "The contract keeps running", "You wait for the operator", "You take your deposit back yourself"],
  ["Showing an auditor", "Everyone sees everything", "The operator writes a report", <>You prove a limit with one public bit, and your net stays closed. <Tx hash={tx(LIMIT)}>A live proof</Tx> Only if they need the exact number, you open your own net. <Tx hash={tx(GRANT)}>A live grant</Tx></>],
];
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const bringIntoView = (element: Element | null) =>
  element?.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "nearest" });
const BEAT = 950; // ms per step of the demo, so the receipt is there in about 3 seconds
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

/** The cycle in a shared link such as /?cycle=6#receipt. The demo's own cycle needs no second read. */
function linkedCycle(): bigint | undefined {
  const id = new URLSearchParams(location.search).get("cycle") ?? "";
  return /^[1-9]\d{0,17}$/.test(id) && BigInt(id) !== DEMO_CYCLE ? BigInt(id) : undefined;
}

async function loadReceipt(id: bigint): Promise<Cycle> {
  const cycle = await read<Cycle>("getCycle", [id]);
  if (!cycle.totalsVerified) throw new Error(`Cycle ${id} has no public receipt. It may not exist, not be settled yet, or keep its totals sealed.`);
  return cycle;
}

function Receipt({ id, cycle, load, onDemo }: { id: bigint; cycle?: Cycle; load: Pick<ReturnType<typeof useAsync<unknown>>, "state" | "retry">; onDemo?: () => void }) {
  const verify = useAsync<bigint[]>();
  const [at, setAt] = useState(0);
  const [tries, setTries] = useState(1);
  if (!cycle) {
    return (
      <div className="card receipt" id="receipt">
        <h3>Clearing receipt</h3>
        {load.state.status === "failed"
          ? <AsyncNote state={load.state} retry={load.retry} />
          : <p className="small-text" role="status">Reading cycle {String(id)} from BSC Testnet</p>}
        {onDemo && load.state.status === "failed" && <div><button type="button" className="button small" onClick={onDemo}>Show the demo receipt</button></div>}
      </div>
    );
  }
  const share = new URL("https://x.com/intent/tweet");
  share.searchParams.set("text", `${cycle.participants.length} companies owed each other ${usdc(cycle.grossTotal)} cUSDC in a loop.\n\nScritta cancelled ${usdc(cycle.cancelledTotal)} of it on encrypted books and settled ${usdc(cycle.netTotal)}. Nobody outside saw who owed whom.\n\nBuilt with @zama on @BNBCHAIN testnet. #ZamaDeveloperProgram`);
  share.searchParams.set("url", receiptLink(id));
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
    <section className="card receipt" id="receipt" aria-labelledby="receipt-title">
      <div className="card-head"><h3 id="receipt-title">Clearing receipt</h3><Origin kind="Live" /></div>
      <p className="figure"><span>{usdc(cycle.netTotal)}</span> <small>cUSDC settled</small></p>
      <dl className="lines">
        <div><dt>Owed in total</dt><dd>{usdc(cycle.grossTotal)}</dd></div>
        <div><dt>Cancelled by netting</dt><dd>{usdc(cycle.cancelledTotal)}</dd></div>
      </dl>
      <button type="button" className="button primary" onClick={check} disabled={verify.state.status === "pending"}>Ask Zama to check the totals</button>
      <p className="small-text">Zama's key network decrypts the three totals again and signs the answer. That signature is the KMS proof.</p>
      {verify.state.status === "pending" && (
        <WaitBar label="Checking the totals" stages={CHECK_STAGES} at={at} since={verify.state.since} tries={tries}
          you="The three totals above." others="The same three totals. Who owed whom stays encrypted." />
      )}
      <AsyncNote state={verify.state} retry={verify.retry} clock={false} />
      {verify.state.status === "done" && (
        <p className="note good"><Check size={18} aria-hidden /><span>Zama's network decrypted the same three totals and signed them.</span></p>
      )}
      <div className="card-foot"><span>Cycle {String(id)}, read just now</span><External href={share.href}>Share to X</External><CopyReceiptLink cycleId={id} /></div>
    </section>
  );
}

export function Home() {
  const [view, setView] = useState<View>("outside");
  const [stage, setStage] = useState<Stage>(0);
  const [shown, setShown] = useState(0); // how many demo steps have run, 5 with the receipt
  const demo = useAsync<LiveDemo>();
  const fake = useAsync<string>();
  const inspection = useAsync<Inspection>();
  const [live, setLive] = useState<LiveDemo>();
  const linked = useAsync<Cycle>();
  const [linkedId, setLinkedId] = useState(linkedCycle);
  const [playing, setPlaying] = useState(false);
  const figure = useRef<HTMLElement>(null);
  const netting = useRef<number>(undefined);

  useEffect(() => document.getElementById(location.hash.slice(1))?.scrollIntoView(), []);
  useEffect(() => void demo.run("Reading the cycle from BSC Testnet", loadDemo), [demo.run]);
  useEffect(() => void (linkedId && linked.run(`Reading cycle ${linkedId} from BSC Testnet`, () => loadReceipt(linkedId))), [linkedId, linked.run]);
  // Every way of loading ends here, "Try again" included. An old result stays on the page while a new one loads.
  useEffect(() => { if (demo.state.status === "done") setLive(demo.state.value); }, [demo.state]);

  // The demo always tells the story of its own cycle, so a receipt from a shared link makes way for it.
  const showDemoReceipt = () => {
    if (!linkedId) return;
    setLinkedId(undefined);
    history.replaceState(null, "", location.pathname);
  };
  const play = async () => {
    showDemoReceipt();
    clearTimeout(netting.current);
    setPlaying(true);
    bringIntoView(figure.current);
    setView("group");
    const loaded = demo.run("Reading the cycle from BSC Testnet", loadDemo);
    for (const at of [0, 1, 2, 3] as const) {
      setStage(at);
      setShown(at + 1);
      if (at < 3) await pause(reduced() ? 0 : BEAT);
    }
    await loaded;
    setShown(5);
    setPlaying(false);
  };
  // Opening the group's side shows the entries for a moment, then nets them.
  const look = (next: View) => {
    setView(next);
    if (next === "outside" || playing) return;
    setStage(reduced() ? 3 : 0);
    clearTimeout(netting.current);
    netting.current = window.setTimeout(() => setStage(3), BEAT);
  };

  const inspect = () => {
    bringIntoView(document.getElementById("competitor"));
    void inspection.run("Downloading the demo's transactions and searching them for amounts", inspectAsCompetitor);
  };

  return (
    <>
      <section className="hero">
        <p className="eyebrow">Public Settlement, Private Books</p>
        <h1>Settle circular debts without exposing who owed whom.</h1>
        <p className="lead">When companies owe each other in a circle, most of it cancels out. Pay only the rest, and keep it private.</p>
        <div className="actions">
          <button type="button" className="button primary" onClick={() => void play()} disabled={playing}>Run the 4-company demo</button>
          <a className="button" href="#competitor">See what a competitor sees on BscScan</a>
        </div>
        <p className="small-text">No wallet needed. Replays live cycle {RUN.cycleId} on public testnet.</p>
        <ClearingDesk ref={figure} view={view} stage={stage} handles={live?.handles} done={shown > 4}
          onView={look} onStage={(next) => { clearTimeout(netting.current); setStage(next); }} />
      </section>

      <section className="band how" id="how-it-clears">
        <div>
          <h2>How multilateral clearing works</h2>
          <ol className="steps">
            {STEPS.map((step, i) => (
              <li key={step.title} className={shown > i ? "lit" : ""}>
                <span className="step-number" aria-hidden>0{i + 1}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.see}</p>
                  <p className="pill-links">{step.links.map(([label, text]) => <Tx key={label} hash={tx(label)}>{text}</Tx>)}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="table-note"><Origin kind="Recorded" /> Every link opens the real transaction on BscScan.</p>
        </div>
        <div className="sticky">{linkedId
          ? <Receipt key="linked" id={linkedId} cycle={linked.state.status === "done" ? linked.state.value : undefined} load={linked} onDemo={showDemoReceipt} />
          : <Receipt key="demo" id={DEMO_CYCLE} cycle={live?.cycle} load={demo} />}</div>
      </section>

      <Sandbox />

      <section className="band" id="proof">
        <div className="editorial">
          <h2>Check it yourself</h2>
          <p className="lead">Three promises, each tested against the live contract. The first two run in your browser now.</p>
        </div>
      <div className="proof" id="competitor">
        <div>
          <h3>A competitor opens BscScan and sees no amounts</h3>
          <p>
            Your browser downloads the demo's transactions and searches them for every amount in the demo. Both
            directions of a pair are always filed, and an encrypted zero looks like any other number, so even who owes
            whom stays hidden.
          </p>
          <button type="button" className="button" onClick={inspect} disabled={inspection.state.status === "pending"}>See what a competitor sees on BscScan</button>
          <AsyncNote state={inspection.state} retry={inspection.retry} />
        </div>
        <div className="card" aria-live="polite">
          {inspection.state.status === "done" ? (
            <>
              <div className="card-head"><span>{inspection.state.value.transactions} onchain transactions scanned</span><Origin kind="Live" /></div>
              <p className="big-number">{inspection.state.value.found} <span>obligation amounts visible</span></p>
              <dl className="raw">
                <div><dt>Sent by</dt><dd><code>{short(inspection.state.value.sample.from, 10, 6)}</code></dd></div>
                <div><dt>I owe</dt><dd><code>{short(inspection.state.value.sample.handles[0]!, 12, 6)}</code></dd></div>
                <div><dt>They owe</dt><dd><code>{short(inspection.state.value.sample.handles[1]!, 12, 6)}</code></dd></div>
              </dl>
              <p className="pill-links"><Tx hash={inspection.state.value.sample.hash}>Open this entry on BscScan</Tx></p>
              <p className="muted small-text">These are the transactions that clear debts in cycle {RUN.cycleId}. Left out: the receipt, which publishes the three totals on purpose, and {RUN.transactions.length - inspection.state.value.transactions - 1} setup and operator transactions. The <External href="https://github.com/levithefirst/scritta/blob/main/docs/day1-gate.md">Day-1 gate</External> scanned those too: 0 amounts in {RUN.transactions.length - 1} of {RUN.transactions.length}.</p>
              <p className="muted small-text">What is public: which companies joined, which pairs filed, and whether both sides agreed.</p>
            </>
          ) : (
            <p className="empty"><LockSimple size={28} aria-hidden /><span>The search result will appear here.</span></p>
          )}
        </div>
      </div>

      <div className="proof" id="fake-debt">
        <div>
          <h3>Nobody can invent a debt</h3>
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
        <div className="card" aria-live="polite">
          {fake.state.status === "done" ? (
            <>
              <div className="card-head"><span>Cycle {FAKE.cycleId}, entry {FAKE.entryId}</span><Origin kind="Live" /></div>
              <p className="refused"><Prohibit size={30} aria-hidden /> Refused</p>
              <p>{fake.state.value === "DeadlinePassed"
                ? "The contract answered DeadlinePassed. The claim was never confirmed, so it counts for nothing."
                : "The contract answered OnlyCounterpartyCanConfirm. Only B can confirm a debt of B."}</p>
              <p className="pill-links"><Tx hash={FAKE.filedIn}>The claim on BscScan</Tx></p>
            </>
          ) : (
            <p className="empty"><LockSimple size={28} aria-hidden /><span>The contract's answer will appear here.</span></p>
          )}
        </div>
      </div>

      <div className="proof" id="exit">
        <div>
          <h3>What if we disappear?</h3>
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
        <div className="card">
          <div className="card-head"><span>Real transactions, both ways out</span><Origin kind="Recorded" /></div>
          <h4>The operator vanished</h4>
          <p className="pill-links">
            <Tx hash={exitTx("expired: B deposits, nobody else does")}>B deposits</Tx>
            <Tx hash={exitTx("CycleExpired: B leaves with its deposit, without the operator")}>CycleExpired, B gets it back</Tx>
          </p>
          <h4>Someone deposited too little</h4>
          <p className="pill-links">
            <Tx hash={exitTx("CycleRefused: the underfunded cycle is refused")}>CycleRefused</Tx>
            <Tx hash={exitTx("refund: B takes its deposit back")}>B is refunded</Tx>
          </p>
          <p className="muted small-text">Without a bond, the contract says that the cycle was short, never who was short or by how much.</p>
          <h4>The same, in a cycle with a bond</h4>
          <p className="pill-links">
            <Tx hash={exitTx("BondForfeited: only A was short, with KMS proof")}>One bit per company is opened</Tx>
            <Tx hash={exitTx("bonded: B takes its bond and its share back")}>B gets its bond and a share of A's</Tx>
          </p>
        </div>
      </div>
      </section>

      <section className="band tint">
        <div className="editorial">
          <h2>Why clear debts together</h2>
          <div className="prose">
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
          </div>
        </div>
        <ReflowTable label="Public chain, trusted clearinghouse and Scritta compared" head={["Question", "Public chain", "Trusted clearinghouse", "Scritta"]} rows={COMPARE} />
      </section>

      <ReceiptCards />

      <section className="band closer">
        <h2>Clear your group's debts. Keep every book closed.</h2>
        <p className="lead">Open a cycle with 4 to 20 companies and test money. Alone today? Play every side with practice companies.</p>
        <div className="actions">
          <a className="button primary" href="/app">Open the workspace</a>
          <a className="quiet" href="/judges">Read the judge brief</a>
        </div>
      </section>
    </>
  );
}
