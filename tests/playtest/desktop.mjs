// Desktop competitive playtest: real UI only. Run in the browser job image.
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { startStaticServer } from "./static-server.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "out/playtest/desktop");
const BUILD = process.env.FB_BUILD_DIR ?? "/tmp/football-build";
const MODE = process.env.PT_MODE ?? "full";
fs.mkdirSync(OUT, { recursive: true });
let n = 0;
const log = (...a) => console.log("[pt]", ...a);

async function pw() {
  for (const c of ["playwright-core", "/node_modules/playwright-core/index.mjs", "/node_modules/playwright-core/lib/index.js"]) {
    try { return await import(c); } catch {}
  }
  throw new Error("no playwright-core");
}
async function shot(page, tag = "") {
  const f = path.join(OUT, String(++n).padStart(2, "0") + ".png");
  await page.screenshot({ path: f }).catch((e) => log("shot fail", e.message));
  log("shot", path.basename(f), tag);
}
const sleep = (p, ms) => p.waitForTimeout(ms);

async function dump(page, tag) {
  const t = await page.evaluate(() => ({
    text: document.body.innerText.slice(0, 600),
    canv: document.querySelectorAll("canvas").length,
    btns: [...document.querySelectorAll("button,[role=button],a")].map((e) => e.innerText || e.ariaLabel).slice(0, 30),
  })).catch((e) => ({ err: e.message }));
  log("dump", tag, JSON.stringify(t));
}

const { chromium } = await pw();
if (process.env.PT_PREPACKAGED !== "1") {
  fs.rmSync(BUILD, { recursive: true, force: true });
  const r = await promisify(execFile)("starhermit", ["package", "--web", ".", "--out", BUILD], { cwd: ROOT, timeout: 600000, maxBuffer: 1 << 26 });
  log("package", (r.stdout || "").slice(-300));
}
const srv = await startStaticServer(BUILD, 0);
const base = srv.url ?? `http://127.0.0.1:${srv.port ?? srv.address?.().port}`;
log("serving", base);
let gc = null;
for (const p of [process.env.HOME + "/games/tools/gpu-chrome.mjs", "/home/albert/games/tools/gpu-chrome.mjs", "/tools/gpu-chrome.mjs"]) {
  try { gc = await import(p); break; } catch {}
}
let browser, closeAll = async () => {};
if (gc) {
  const r = await gc.launchChrome(chromium);
  browser = r.browser; closeAll = r.close; log("gpu", r.gpu);
} else {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--enable-unsafe-webgpu", "--use-webgpu-adapter=swiftshader", "--use-angle=vulkan", "--enable-features=Vulkan", "--autoplay-policy=no-user-gesture-required", ...(process.env.CHROME_EXTRA_ARGS ? JSON.parse(process.env.CHROME_EXTRA_ARGS) : [])] });
}
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on("console", (m) => { if (["error", "warning"].includes(m.type())) log("console", m.type(), m.text().slice(0, 200)); });
page.on("pageerror", (e) => log("pageerror", e.message.slice(0, 200)));
await page.goto(base + "/index.html", { waitUntil: "load" });
for (let i = 0; i < 10; i++) { await sleep(page, 15000); await shot(page, "load"); }
await dump(page, "menu");
if (MODE === "probe") {
  for (const k of ["ArrowDown", "ArrowDown", "Tab", "Enter"]) { await page.keyboard.press(k); await sleep(page, 2500); await shot(page, "key " + k); }
  await closeAll(); srv.server.close(); process.exit(0);
}
