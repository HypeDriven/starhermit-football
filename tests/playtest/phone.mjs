// Phone first-time-player playtest: real touch via CDP on the packaged web build.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startStaticServer } from "./static-server.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "out/playtest/phone");
const BUILD = "/tmp/football-phone-build";
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
let n = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { chromium } = await import("playwright-core").catch(() => import("/node_modules/playwright-core/index.mjs"));
fs.rmSync(BUILD, { recursive: true, force: true });
await promisify(execFile)(process.env.STARHERMIT || "starhermit", ["package", "--web", ".", "--out", BUILD], { cwd: ROOT, timeout: 600000, maxBuffer: 1 << 26 });
const { url } = await startStaticServer(BUILD, 0);
const { launchChrome } = await import(new URL("../../../tools/gpu-chrome.mjs", import.meta.url));
const { browser, close } = await launchChrome(chromium);
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 300)));
page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text().slice(0, 200)); });
const cdp = await ctx.newCDPSession(page);
const shot = async (t = "") => { const f = path.join(OUT, String(++n).padStart(2, "0") + ".png"); const r = await Promise.race([cdp.send("Page.captureScreenshot", { format: "png", fromSurface: false }), sleep(40000).then(() => null)]); if (r?.data) fs.writeFileSync(f, Buffer.from(r.data, "base64")); console.log(r ? "" : "SHOT TIMEOUT", ("shot", n, t); };
const nodes = () => page.evaluate(() => [...document.querySelectorAll("#starhermit-access *")].map((e) => {
  const r = e.getBoundingClientRect(); return { l: e.getAttribute("aria-label") || e.textContent.trim().slice(0, 60), role: e.getAttribute("role"), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
}).filter((o) => o.w > 0 && o.h > 0 && o.l));
const dump = async (t) => { console.log("--- nodes", t); for (const o of await nodes()) console.log(JSON.stringify(o)); };
const tap = async (x, y) => { await page.touchscreen.tap(x, y); await sleep(500); };
const find = async (re) => (await nodes()).find((q) => re.test(q.l));
const tapLabel = async (re) => { const o = await find(re); if (!o) { console.log("NO NODE", re); return false; } await tap(o.x + o.w / 2, o.y + o.h / 2); return true; };
const T = (id, x, y) => ({ x, y, id });
const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts });
// Stick centre at lower left; buttons guessed right side unless found as nodes.
const SC = { x: 80, y: 720 };
let btns = { SHOOT: [320, 740], PASS: [250, 770], TACKLE: [330, 660] };
async function findBtns() {
  for (const k of Object.keys(btns)) { const o = await find(new RegExp("^" + k, "i")); if (o) btns[k] = [o.x + o.w / 2, o.y + o.h / 2]; }
  console.log("btns", JSON.stringify(btns));
}
async function run(dx, dy, ms, press) {
  const end = Date.now() + ms; let f1 = [T(1, SC.x, SC.y)];
  await touch("touchStart", f1);
  await sleep(60);
  const pts = [T(1, SC.x + dx, SC.y + dy)];
  await touch("touchMove", pts);
  if (press) {
    await sleep(ms / 2);
    const [bx, by] = btns[press[0]];
    const two = [...pts, T(2, bx, by)];
    await touch("touchStart", two); await sleep(press[1] ?? 100);
    await touch("touchEnd", pts);
  }
  while (Date.now() < end) await sleep(50);
  await touch("touchEnd", []);
}
const dirs = [[0, -60], [50, -40], [-50, -40], [0, -60], [60, 0], [-60, 0], [0, 60]];
async function play(seconds, label) {
  const end = Date.now() + seconds * 1000; let i = 0;
  while (Date.now() < end) {
    const press = i % 3 === 1 ? ["SHOOT", 700] : i % 3 === 2 ? ["PASS", 90] : i % 7 === 0 ? ["TACKLE", 90] : null;
    await run(...dirs[i % dirs.length], 1600, press);
    if (i % 3 === 0) await shot(label);
    if (i % 5 === 0) { const ns = await nodes(); console.log("nodes", ns.map((o) => o.l).slice(0, 14).join(" | ")); }
    i++;
  }
}
try {
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => document.getElementById("starhermit-status")?.hidden && [...document.querySelectorAll("#starhermit-access *")].some((e) => /practice/i.test(e.getAttribute("aria-label") || e.textContent)), null, { timeout: 400000 }).catch((e) => console.log("wait menu:", e.message.slice(0, 80)));
  await sleep(2500); await shot("menu"); await dump("menu");
  // new features first
  for (const re of [/match style/i, /smart assist/i]) { if (await tapLabel(re)) { await sleep(600); await shot("opt " + re); await dump("after " + re); } }
  if (!(await tapLabel(/^practice/i))) await tapLabel(/practice/i);
  await sleep(3000); await shot("after practice"); await dump("after practice");
  await sleep(9000); await shot("walkout"); await sleep(6000); await shot("coin/kickoff"); await dump("pre-play");
  await findBtns();
  await play(120, "match1"); await shot("end of 120s"); await dump("late");
  await play(120, "match1b"); await dump("late2"); await shot("final");
} catch (e) { console.log("ERR", e.message); await shot("err").catch(() => {}); }
await close(); process.exit(0);
