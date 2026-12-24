import { marked } from "marked";
import { useMemo } from "react";
import source from "../../../JUDGES.md?raw";
import { RunRecord } from "./Home";

const REPO = "https://github.com/levithefirst/scritta/blob/main/";
const fromSite = (path: string) => (path.startsWith("docs/screenshots/") ? path.slice("docs".length) : path);

/** Renders JUDGES.md itself, so the page and the file can never disagree. */
export function Judges() {
  const html = useMemo(() => {
    const page = document.createElement("div");
    page.innerHTML = marked.parse(source, { async: false }); // our own file, bundled at build time
    page.querySelectorAll("a").forEach((link) => {
      const href = link.getAttribute("href") ?? "";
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
        content.append(...cell.childNodes);
        cell.append(content);
      }));
    });
    return page.innerHTML;
  }, []);
  return (
    <article className="document">
      <p className="record"><RunRecord /></p>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </article>
  );
}
