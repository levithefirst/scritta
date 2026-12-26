import { DownloadSimple } from "@phosphor-icons/react";
import { useState } from "react";
import { downloadJson, downloadPng, readable, RECEIPTS, savedPercent, settledOn, type ReceiptRecord } from "../lib/receipts";
import { ReflowTable } from "./ReflowTable";
import { Origin, Tx } from "./ui";

function Downloads({ receipt: r }: { receipt: ReceiptRecord }) {
  const [problem, setProblem] = useState("");
  const png = () => downloadPng(r).then(() => setProblem(""), (error: Error) => setProblem(error.message));
  return (
    <div className="downloads">
      <button type="button" className="button small" onClick={png}><DownloadSimple size={16} aria-hidden /> <span className="sr-only">Download </span>PNG<span className="sr-only"> of cycle {r.cycleId}</span></button>
      <button type="button" className="button small" onClick={() => downloadJson(r)}><DownloadSimple size={16} aria-hidden /> <span className="sr-only">Download </span>JSON<span className="sr-only"> of cycle {r.cycleId}</span></button>
      {problem && <p className="note failed" role="alert">{problem}</p>}
    </div>
  );
}

const HEAD = ["Receipt", "Owed", "Cancelled", "Settled", "Proof on BscScan", "Download"];
const rows = RECEIPTS.map((r) => {
  const { gross, cancelled, net } = readable(r);
  return [
    <><strong>Cycle {r.cycleId}</strong><span className="sub">{r.companies} companies, {settledOn(r)}</span></>,
    gross,
    <>{cancelled}<span className="sub">{savedPercent(r)}% saved</span></>,
    <strong className="settled">{net}</strong>,
    <><Tx hash={r.receiptTx}>receipt</Tx>, <Tx hash={r.settlementTx}>settlement</Tx><span className="sub">{r.kmsSignatures} KMS signatures, checked on-chain</span></>,
    <Downloads receipt={r} />,
  ];
});

export function ReceiptCards() {
  return (
    <section className="band" id="receipts">
      <div className="editorial">
        <h2>Receipts you can keep</h2>
        <p className="lead">Three real cycles, each with its three public totals and the proof to check them. No receipt says who owed whom, because nobody outside knows.</p>
      </div>
      <div className="receipts-table">
        <ReflowTable label="Clearing receipts" head={HEAD} rows={rows} />
        <p className="table-note"><Origin kind="Recorded" /> Amounts in cUSDC, a test token without value.</p>
      </div>
    </section>
  );
}
