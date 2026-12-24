import { marked } from "marked";
import { useMemo } from "react";
import source from "../../../JUDGES.md?raw";
import { RunRecord } from "./Home";

const REPO = "https://github.com/levithefirst/scritta/blob/main/";

/** Renders JUDGES.md itself, so the page and the file can never disagree. */
export function Judges() {
  const html = useMemo(() => {
    const page = document.createElement("div");
    page.innerHTML = marked.parse(source, { async: false }); // our own file, bundled at build time
    page.querySelectorAll("a").forEach((link) => {
      const href = link.getAttribute("href") ?? "";
      if (href.startsWith("/") || href.startsWith("#")) return;
      if (href.startsWith("docs/screenshots/")) link.href = href.slice("docs".length);
      else if (!/^https?:/.test(href)) link.href = REPO + href;
      link.target = "_blank";
      link.rel = "noreferrer";
    });
    page.querySelectorAll("h2, h3").forEach((heading) => {
      heading.id = heading.textContent!.toLowerCase().replace(/[^a-z0-9 -]/g, "").replaceAll(" ", "-");
    });
    page.querySelectorAll("table").forEach((table) => {
      const scroller = document.createElement("div");
      scroller.className = "table-scroll";
      scroller.tabIndex = 0;
      scroller.setAttribute("role", "region");
      scroller.setAttribute("aria-label", "Table, scrolls sideways");
      table.replaceWith(scroller);
      scroller.append(table);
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
