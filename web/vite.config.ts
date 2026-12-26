import react from "@vitejs/plugin-react";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import host from "./vercel.json" with { type: "json" };

// The preview server sends exactly the headers of the live host, so the content security policy and
// the two headers that allow threaded encryption are tested locally. The dev server gets only those
// two, because its hot reload needs inline scripts.
const headers = Object.fromEntries(host.headers[0]!.headers.map(({ key, value }) => [key, value]));
const threads = Object.fromEntries(Object.entries(headers).filter(([key]) => key.startsWith("Cross-Origin")));

// The host serves 404.html with a real 404 status for every address that is not a page. The app itself
// draws the "Page not found" text, so the file is a copy of index.html. The preview does the same.
const PAGES = /^\/(app|judges)?$/;
const notFound: Plugin = {
  name: "not-found",
  writeBundle({ dir }) {
    copyFileSync(`${dir}/index.html`, `${dir}/404.html`);
  },
  configurePreviewServer(server) {
    server.middlewares.use((request, response, next) => {
      const path = new URL(request.url ?? "/", "http://localhost").pathname;
      if (PAGES.test(path) || existsSync(`dist${path}`)) return next();
      response.writeHead(404, { ...headers, "Content-Type": "text/html; charset=utf-8" });
      response.end(readFileSync("dist/404.html"));
    });
  },
};

export default defineConfig({
  plugins: [react(), notFound],
  server: { headers: threads, fs: { allow: [".."] } },
  preview: { headers },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@zama-fhe/sdk"] },
  build: { target: "es2022" },
});
