import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// These two headers let the browser use several threads for encryption. Any host must send them too
// (see vercel.json and public/_headers). Without them encryption still works, only slower.
const headers = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
  plugins: [react()],
  server: { headers, fs: { allow: [".."] } },
  preview: { headers },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@zama-fhe/sdk"] },
  build: { target: "es2022" },
});
