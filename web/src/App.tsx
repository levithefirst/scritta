import { CircleNotch, Moon, Sun } from "@phosphor-icons/react";
import { lazy, Suspense, useEffect, useState } from "react";
import { External, Mark } from "./components/ui";
import { addressUrl, CLEARING } from "./lib/chain";
import { preloadEncryption, preloadWhenIdle, useKeyState } from "./lib/preload";
import { Home, RunRecord } from "./pages/Home";

const Judges = lazy(() => import("./pages/Judges").then((m) => ({ default: m.Judges })));
const Workspace = lazy(() => import("./pages/Workspace").then((m) => ({ default: m.Workspace })));
const TITLES: Record<string, string> = { "/": "Scritta", "/app": "Workspace, Scritta", "/judges": "For judges, Scritta" };

function ThemeButton() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  const toggle = () => {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("scritta-theme", next);
    setDark(!dark);
  };
  return (
    <button type="button" className="icon-button" onClick={toggle} aria-label={dark ? "Use light colours" : "Use dark colours"}>
      {dark ? <Sun size={20} aria-hidden /> : <Moon size={20} aria-hidden />}
    </button>
  );
}

function KeyStatus() {
  const state = useKeyState();
  if (state === "failed") {
    return <span>Encryption key did not load. <button type="button" className="link" onClick={() => void preloadEncryption()}>Try again</button></span>;
  }
  return <span>{state === "ready" ? "Encryption key ready" : "Loading Zama's encryption key in the background (4.5 MB)"}</span>;
}

export function App() {
  const path = location.pathname.replace(/\/+$/, "") || "/";
  useEffect(() => {
    document.title = TITLES[path] ?? "Page not found, Scritta";
    preloadWhenIdle();
  }, [path]);

  return (
    <>
      <a href="#main" className="skip">Skip to content</a>
      <header className="site-header"><div className="bar">
        <a href="/" className="wordmark" aria-label="Scritta, home"><Mark height={30} />Scritta</a>
        <nav aria-label="Main">
          <a href="/app" aria-current={path === "/app" ? "page" : undefined}>Workspace</a>
          <a href="/judges" aria-current={path === "/judges" ? "page" : undefined}>Judges</a>
        </nav>
        <span className="network"><span>BSC Testnet</span> <span>chain 97</span></span>
        <ThemeButton />
      </div></header>
      <main id="main">
        <Suspense fallback={<p className="note pending"><CircleNotch size={18} className="spin" aria-hidden /> Loading</p>}>
          {path === "/" ? <Home /> : path === "/app" ? <Workspace /> : path === "/judges" ? <Judges /> : (
            <section className="closing"><h1>Page not found</h1><a className="button" href="/">Go to the start page</a></section>
          )}
        </Suspense>
      </main>
      <footer className="site-footer"><div className="bar">
        <p className="quote">"Public Settlement, Private Books"</p>
        <p><RunRecord /></p>
        <p><External href={addressUrl(CLEARING)}>Contract on BscScan</External></p>
        <p><KeyStatus /></p>
        <p className="muted">BSC Testnet only, chain 97. Test tokens have no value.</p>
      </div></footer>
    </>
  );
}
