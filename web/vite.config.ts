import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import host from "./vercel.json" with { type: "json" };

// The preview server sends exactly the headers of the live host, so the content security policy and
// the two headers that allow threaded encryption are tested locally. The dev server gets only those
// two, because its hot reload needs inline scripts.
const headers = Object.fromEntries(host.headers[0]!.headers.map(({ key, value }) => [key, value]));
const threads = Object.fromEntries(Object.entries(headers).filter(([key]) => key.startsWith("Cross-Origin")));

export default defineConfig({
  plugins: [react()],
  server: { headers: threads, fs: { allow: [".."] } },
  preview: { headers },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@zama-fhe/sdk"] },
  build: { target: "es2022" },
});
