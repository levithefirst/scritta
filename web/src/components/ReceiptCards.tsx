import { DownloadSimple, SealCheck } from "@phosphor-icons/react";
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
        <div className="receipt-title"><Mark height={30} /><h3 id={`card-${r.cycleId}`}>Clearing receipt <span className="folio">No. {r.cycleId}</span></h3></div>
        <Origin kind="Recorded" />
      </div>
      <p className="muted small-text">{r.how}</p>
      <dl className="slip">
        <div><dt>Owed in total</dt><dd>{gross}</dd></div>
        <div><dt>Cancelled, {savedPercent(r)}% saved</dt><dd>{cancelled}</dd></div>
        <div className="total"><dt>Settled in cUSDC</dt><dd>{net}</dd></div>
      </dl>
      <dl className="particulars">
        <div><dt>Settled</dt><dd>{settledOn(r)}, {r.companies} companies</dd></div>
        <div><dt>Network</dt><dd>BSC Testnet, chain 97</dd></div>
        <div><dt>Receipt</dt><dd><Tx hash={r.receiptTx} /></dd></div>
        <div><dt>Settlement</dt><dd><Tx hash={r.settlementTx} /></dd></div>
        <div><dt>KMS proof</dt><dd><code>{short(r.kmsProofHash, 10, 6)}</code></dd></div>
      </dl>
      <p className="seal"><SealCheck size={26} weight="light" aria-hidden /><span>{r.kmsSignatures} signatures of Zama's key network, checked on-chain</span></p>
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
      <div className="editorial">
      <h2>Clearing receipts you can keep</h2>
      <p className="prose">
        Two real cycles from BSC Testnet. Each card has the three public totals, the reference of the KMS proof and the
        links to check it all. No card says who owed whom, because nobody outside knows.
      </p>
      </div>
      <div className="cards">{RECEIPTS.map((receipt) => <Card key={receipt.cycleId} receipt={receipt} />)}</div>
    </section>
  );
}
