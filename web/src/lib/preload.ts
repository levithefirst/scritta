import { useSyncExternalStore } from "react";

export type KeyState = "waiting" | "loading" | "ready" | "failed";
let state: KeyState = "waiting";
const listeners = new Set<() => void>();
function set(next: KeyState) {
  state = next;
  listeners.forEach((listener) => listener());
}

export const fhe = () => import("./fhe");

/** Starts the encryption download without blocking the first paint. Safe to call again after a failure. */
export async function preloadEncryption() {
  if (state === "loading" || state === "ready") return;
  set("loading");
  try {
    await (await fhe()).loadEncryptionKey();
    set("ready");
  } catch {
    set("failed");
  }
}

/** Waits for an idle moment after the page has loaded, so the 4.5 MB key never delays the page. */
export function preloadWhenIdle() {
  const start = () => void preloadEncryption();
  // Safari has no requestIdleCallback. A short pause after the load does the same job.
  const soon = () => ("requestIdleCallback" in window ? requestIdleCallback(start, { timeout: 2000 }) : setTimeout(start, 300));
  if (document.readyState === "complete") soon();
  else addEventListener("load", soon, { once: true });
}

export function useKeyState(): KeyState {
  return useSyncExternalStore((listener) => (listeners.add(listener), () => listeners.delete(listener)), () => state);
}
