// Shared playtest harness: packages the game, serves it, opens Chrome, waits for the menu.
//   const h = await open("phone", { width: 390, height: 844, hasTouch: true, isMobile: true });
//   await h.shot("tag"); await h.page.mouse.click(x, y); await h.tap(x, y); await h.done();
// PT_GL=webgpu uses SwiftShader WebGPU; the default hides WebGPU so the WebGL 2 path runs.
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { startStaticServer } from "./static-server.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export async function open(name, viewport) {
  const { chromium } = await import("playwright-core").catch(() => import("/node_modules/playwright-core/index.mjs"));
  const out = path.join(ROOT, "out/playtest", name);
  fs.mkdirSync(out, { recursive: true });
  const build = "/tmp/football-build";
  await promisify(execFile)("starhermit", ["package", "--web", ".", "--out", build], { cwd: ROOT, timeout: 600000, maxBuffer: 1 << 26 });
  const srv = await startStaticServer(build, 0);
  const base = srv.url ?? `http://127.0.0.1:${srv.port ?? srv.server.address().port}`;
  const extra = process.env.CHROME_EXTRA_ARGS ? JSON.parse(process.env.CHROME_EXTRA_ARGS) : [];
  const gpu = process.env.PT_GL === "webgpu"
    ? ["--enable-unsafe-webgpu", "--use-webgpu-adapter=swiftshader", "--use-angle=vulkan", "--enable-features=Vulkan"]
    : ["--use-angle=swiftshader", "--disable-features=WebGPUService", "--disable-webgpu"];
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required", ...gpu, ...extra] });
  const { width, height, ...rest } = viewport;
  const ctx = await browser.newContext({ viewport: { width, height }, ...rest });
  await ctx.addInitScript((hide) => { if (hide) Object.defineProperty(Navigator.prototype, "gpu", { get: () => undefined }); }, process.env.PT_GL !== "webgpu");
  const page = await ctx.newPage();
  const t0 = Date.now();
  const log = (...a) => console.log("[pt]", ((Date.now() - t0) / 1000).toFixed(0) + "s", ...a);
  let errors = 0;
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && errors++ < 40) log("console", m.type(), m.text().slice(0, 250)); });
  page.on("pageerror", (e) => log("pageerror", e.message.slice(0, 250)));
  let n = 0;
  const shot = async (tag = "") => {
    const f = String(++n).padStart(2, "0") + ".png";
    await page.screenshot({ path: path.join(out, f), timeout: 90000 }).catch((e) => log("shot fail", e.message.slice(0, 100)));
    log("shot", f, tag);
  };
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  const tap = async (x, y, hold = 150) => { await touch("touchStart", [{ x, y }]); await page.waitForTimeout(hold); await touch("touchEnd", []); };
  await page.goto(base + "/index.html", { waitUntil: "load" });
  return { page, shot, tap, touch, log, wait: (ms) => page.waitForTimeout(ms),
    done: async () => { await browser.close(); srv.server.close(); process.exit(0); } };
}
