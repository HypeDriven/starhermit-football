// Tiny static file server for e2e/playtest runs. Dev-only: never shipped
// (tests/ and tools/ are in .starhermitignore).
//
//   node tests/static-server.mjs <root> [port]     — serve <root> on 127.0.0.1
//   import { createStaticServer } from "./static-server.mjs"  — programmatic
//
// Security: only ever binds 127.0.0.1, resolves paths inside <root>, and
// refuses tests/, tools/, dotfiles and anything hidden.
import http from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".webm": "video/webm",
  ".mp4": "video/mp4",
  ".wasm": "application/wasm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".zip": "application/zip",
};

/** Path segments that must never be served. */
const REFUSED = new Set(["tests", "tools", "node_modules", ".build", "out"]);

export function isRefused(urlPath) {
  const clean = decodeURIComponent(urlPath).replace(/\\/g, "/");
  const segs = clean.split("/").filter(Boolean);
  if (segs.some((s) => s.startsWith("."))) return true; // dotfiles / dot-dirs
  if (segs.some((s) => REFUSED.has(s))) return true;
  return false;
}

/**
 * Create the server. `root` is the directory to serve (e.g. `.build/web`).
 * Returns the http.Server (not yet listening).
 */
export function createStaticServer(root) {
  const base = path.resolve(root);
  const server = http.createServer((req, res) => {
    let urlPath;
    try {
      urlPath = new URL(req.url, "http://127.0.0.1").pathname;
    } catch {
      res.writeHead(400).end("bad request");
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405).end("method not allowed");
      return;
    }
    if (isRefused(urlPath)) {
      res.writeHead(404).end("not found");
      return;
    }
    let file = path.resolve(base, "." + (urlPath === "/" ? "/index.html" : urlPath));
    if (!file.startsWith(base + path.sep) && file !== base) {
      res.writeHead(403).end("forbidden");
      return;
    }
    if (!existsSync(file) || !statSync(file).isFile()) {
      // SPA-ish fallback: unknown extensionless paths get index.html
      const idx = path.join(base, "index.html");
      if (urlPath !== "/" && !path.extname(urlPath) && existsSync(idx)) file = idx;
      else {
        res.writeHead(404).end("not found");
        return;
      }
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      "content-type": MIME[ext] ?? "application/octet-stream",
      "cache-control": "no-store",
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    createReadStream(file).on("error", () => res.destroy()).pipe(res);
  });
  return server;
}

/** Start serving `root` on 127.0.0.1 (port 0 = ephemeral). Resolves { server, port, url }. */
export function startStaticServer(root, port = 0) {
  return new Promise((resolve, reject) => {
    const server = createStaticServer(root);
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address();
      const p = typeof addr === "object" && addr ? addr.port : port;
      resolve({ server, port: p, url: `http://127.0.0.1:${p}` });
    });
  });
}

// CLI: node tests/static-server.mjs <root> [port]
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = process.argv[2] ?? ".build/web";
  const port = Number(process.argv[3] ?? 8080);
  const { url } = await startStaticServer(root, port);
  console.log(`serving ${path.resolve(root)} at ${url} (Ctrl-C to stop)`);
}
