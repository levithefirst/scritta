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

export function useKeyState(): KeyState {
  return useSyncExternalStore((listener) => (listeners.add(listener), () => listeners.delete(listener)), () => state);
}
