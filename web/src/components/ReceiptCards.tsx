import { DownloadSimple } from "@phosphor-icons/react";
import { useState } from "react";
import { short } from "../lib/chain";
import { downloadJson, downloadPng, readable, RECEIPTS, savedPercent, settledOn, type ReceiptRecord } from "../lib/receipts";
import { Mark, Origin, Tx } from "./ui";

function Card({ receipt: r }: { receipt: ReceiptRecord }) {
  const [problem, setProblem] = useState("");
  const { gross, cancelled, net } = readable(r);
  const png = () => downloadPng(r).then(() => setProblem(""), (error: Error) => setProblem(error.message));
  return (
    <article className="receipt" aria-labelledby={`card-${r.cycleId}`}>
      <div className="receipt-head">
        <div className="receipt-title"><Mark height={30} /><h3 id={`card-${r.cycleId}`}>Cycle {r.cycleId}</h3></div>
        <Origin kind="Recorded" />
      </div>
      <p className="muted small-text">{r.how} Settled {settledOn(r)}.</p>
      <dl>
        <div><dt>Owed in total</dt><dd>{gross}</dd></div>
        <div><dt>Cancelled, {savedPercent(r)}% saved</dt><dd>{cancelled}</dd></div>
        <div className="total"><dt>Settled in cUSDC</dt><dd>{net}</dd></div>
      </dl>
      <p className="small-text">KMS proof: {r.kmsSignatures} signatures, checked on-chain, hash <code>{short(r.kmsProofHash, 10, 6)}</code></p>
      <p className="links"><Tx hash={r.receiptTx}>Receipt on BscScan</Tx><Tx hash={r.settlementTx}>Settlement on BscScan</Tx></p>
      <div className="row">
        <button type="button" className="button small" onClick={png}><DownloadSimple size={18} aria-hidden /> Download PNG<span className="sr-only"> of cycle {r.cycleId}</span></button>
        <button type="button" className="button small" onClick={() => downloadJson(r)}><DownloadSimple size={18} aria-hidden /> Download JSON<span className="sr-only"> of cycle {r.cycleId}</span></button>
      </div>
      {problem && <p className="note failed" role="alert">{problem}</p>}
    </article>
  );
}

export function ReceiptCards() {
  return (
    <section className="block" id="receipts">
      <h2>Clearing receipts you can keep</h2>
      <p>
        Two real cycles from BSC Testnet. Each card has the three public totals, the reference of the KMS proof and the
        links to check it all. No card says who owed whom, because nobody outside knows.
      </p>
      <div className="cards">{RECEIPTS.map((receipt) => <Card key={receipt.cycleId} receipt={receipt} />)}</div>
    </section>
  );
}
