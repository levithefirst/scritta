import { marked } from "marked";
import { useMemo, useState } from "react";
import source from "../../../JUDGES.md?raw";
import { Summary } from "../components/Summary";
import { External, Tx } from "../components/ui";
import { addressUrl, CLEARING } from "../lib/chain";
import { RECEIPTS, savedPercent } from "../lib/receipts";
import { RunRecord } from "./Home";

const REPO = "https://github.com/levithefirst/scritta/blob/main/";
const VIDEO = "https://youtu.be/_-EvT781iE8";
const SOURCIFY = "https://repo.sourcify.dev/97/0x5925ea24eeea5132418286bf679dc37d17738656";
const SITE = "https://scritta.vercel.app";
const fromSite = (path: string) => (path.startsWith("docs/screenshots/") ? path.slice("docs".length) : path);
const whole = (units: string) => Number(units) / 1e6;
const LABEL = /^(Recorded|Live)( and live)?$/;

/** Renders JUDGES.md itself, so the page and the file can never disagree. */
function render() {
  const page = document.createElement("div");
  page.innerHTML = marked.parse(source, { async: false }); // our own file, bundled at build time
  page.querySelector("h1")?.remove(); // the page head has it
  page.querySelectorAll("a").forEach((link) => {
    const href = link.getAttribute("href") ?? "";
    if (href.startsWith(`${SITE}/`)) return void (link.href = href.slice(SITE.length)); // stay on this site
    if (href.startsWith("/") || href.startsWith("#")) return;
    if (fromSite(href) !== href) link.href = fromSite(href);
    else if (!/^https?:/.test(href)) link.href = REPO + href;
    link.target = "_blank";
    link.rel = "noreferrer";
  });
  page.querySelectorAll("img").forEach((image) => {
    image.src = fromSite(image.getAttribute("src") ?? "");
    image.loading = "lazy";
  });
  page.querySelectorAll("h2, h3").forEach((heading) => {
    heading.id = heading.textContent!.toLowerCase().replace(/[^a-z0-9 -]/g, "").replaceAll(" ", "-");
  });
  // On phones each row becomes a card (see .reflow). The roles keep it a table for screen readers.
  page.querySelectorAll("table").forEach((table) => {
    table.className = "reflow";
    table.setAttribute("role", "table");
    table.querySelectorAll("thead, tbody").forEach((group) => group.setAttribute("role", "rowgroup"));
    table.querySelectorAll("tr").forEach((row) => row.setAttribute("role", "row"));
    const names = [...table.querySelectorAll("th")].map((th) => (th.setAttribute("role", "columnheader"), th.textContent ?? ""));
    table.querySelectorAll("tbody tr").forEach((row) => row.querySelectorAll("td").forEach((cell, i) => {
      cell.setAttribute("role", "cell");
      cell.dataset.label = names[i];
      const content = document.createElement("div");
      if (LABEL.test(cell.textContent ?? "")) content.className = `origin origin-${/live/i.test(cell.textContent!) ? "live" : "recorded"}`;
      content.append(...cell.childNodes);
      cell.append(content);
    }));
  });
  const contents = [...page.querySelectorAll("h2")].map((h) => [h.id, h.textContent!] as const);
  return { html: page.innerHTML, contents };
}

export function Judges() {
  const { html, contents } = useMemo(render, []);
  const [wide] = useState(() => matchMedia("(min-width: 1080px)").matches);
  const demo = RECEIPTS[0]!;
  return (
    <article className="dossier">
      <header className="page-head">
        <h1>Scritta for judges</h1>
        <p className="lead">Check every claim in about 2 minutes. No wallet, no sign-up.</p>
      </header>
      <div className="frame desk-body dossier-facts">
        <dl className="lines">
          <div><dt>Video</dt><dd><External href={VIDEO}>Demo video (1:51)</External></dd></div>
          <div><dt>Contract</dt><dd><External href={addressUrl(CLEARING)}><code>{CLEARING}</code></External></dd></div>
          <div><dt>Source</dt><dd><External href={SOURCIFY}>Exact match on Sourcify</External></dd></div>
          <div><dt>Attack it</dt><dd><a href="/#fake-debt">Try a fake debt</a></dd></div>
          <div><dt>Lineage</dt><dd><a href="#pre-existing-work">Pre-existing work</a></dd></div>
          <div><dt>Network</dt><dd>BSC Testnet, chain 97</dd></div>
          <div><dt>Receipt</dt><dd><Tx hash={demo.receiptTx} /></dd></div>
          <div><dt>Settlement</dt><dd><Tx hash={demo.settlementTx} /></dd></div>
          <div><dt>Run record</dt><dd><RunRecord /></dd></div>
        </dl>
        <Summary title={`Demo cycle ${demo.cycleId}, on-chain totals`} gross={whole(demo.gross)} cancelled={whole(demo.cancelled)} net={whole(demo.net)} saved={Number(savedPercent(demo))} />
      </div>
      <div className="dossier-body">
        <nav aria-label="On this page">
          <details open={wide}>
            <summary>On this page</summary>
            <ol>{contents.map(([id, text]) => <li key={id}><a href={`#${id}`}>{text}</a></li>)}</ol>
          </details>
        </nav>
        <div className="document" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </article>
  );
}
