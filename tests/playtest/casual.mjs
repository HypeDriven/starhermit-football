// Casual 2-minute playtest: drives the real UI of the packaged web build.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startStaticServer } from "./static-server.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "out/playtest/casual");
const BUILD = "/tmp/football-build";
fs.mkdirSync(OUT, { recursive: true });
let n = 0;
const log = (...a) => console.log("[casual]", ...a);

async function loadPw() {
  for (const c of ["playwright-core", "/node_modules/playwright-core/index.mjs", "/node_modules/playwright-core/lib/index.js"]) {
    try { return await import(c); } catch {}
  }
  throw new Error("no playwright-core");
}
const pw = await loadPw();
const chromium = pw.chromium ?? pw.default?.chromium;

await fs.promises.rm(BUILD, { recursive: true, force: true });
await promisify(execFile)("starhermit", ["package", "--web", ".", "--out", BUILD], { cwd: ROOT, timeout: 600000, maxBuffer: 64 << 20 });
const { server, url } = await startStaticServer(BUILD, 0);

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH, headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--enable-blink-features=SpeakerSelection"],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => { if (["error", "warning"].includes(m.type())) errors.push(m.type() + ": " + m.text()); });
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));

const shot = async (tag = "") => { const f = String(++n).padStart(2, "0") + ".png"; await page.screenshot({ path: path.join(OUT, f) }); log("shot", f, tag); };
const btn = (re) => page.getByRole("button", { name: re }).first();
async function click(re, timeout = 20000) {
  const b = btn(re);
  try { await b.waitFor({ state: "visible", timeout }); await b.click({ delay: 80 }); log("clicked", re); return true; }
  catch (e) { log("MISSING button", re); await shot("missing " + re); return false; }
}

/** Play like a casual: run at ball-ish, tap pass, hold shoot, sweep the mouse. */
async function play(seconds, label) {
  const end = Date.now() + seconds * 1000;
  await page.mouse.click(720, 450); // click pitch for mouse camera
  let i = 0;
  while (Date.now() < end) {
    await page.keyboard.down("w");
    const k = i % 6;
    if (k === 1) await page.keyboard.down("d");
    if (k === 3) await page.keyboard.up("d");
    if (k === 4) await page.keyboard.down("a");
    if (k === 5) await page.keyboard.up("a");
    await page.mouse.move(720 + (i % 3) * 40, 450, { steps: 3 });
    if (i % 4 === 2) { await page.keyboard.down("Space"); await page.waitForTimeout(500); await page.keyboard.up("Space"); }
    if (i % 5 === 3) { await page.keyboard.down("k"); await page.waitForTimeout(100); await page.keyboard.up("k"); }
    await page.waitForTimeout(1200);
    if (i % 3 === 0) await shot(label);
    i++;
    if (await page.getByRole("button", { name: /BACK TO|MENU|RESTART|PLAY AGAIN|CONTINUE/i }).first().isVisible().catch(() => false)) { log("result screen"); break; }
  }
  for (const k of ["w", "a", "d"]) await page.keyboard.up(k);
}
async function toMenu() {
  await shot("pre-menu");
  for (const re of [/BACK TO (THE )?MENU/i, /^MENU$/i, /BACK TO THE CUP/i, /^BACK$/i]) {
    if (await btn(re).isVisible().catch(() => false)) { await btn(re).click(); return; }
  }
}

try {
  await page.goto(url, { waitUntil: "load" });
  log("loading engine");
  await btn(/PRACTICE vs AI/i).waitFor({ state: "visible", timeout: 150000 });
  await page.waitForTimeout(3000);
  await shot("main menu");

  // 1. Scenario challenges
  await click(/SCENARIO CHALLENGES/i);
  await page.waitForTimeout(800); await shot("scenarios");
  await click(/Finish level or ahead/i);
  await page.waitForTimeout(6000); await shot("scenario intro");
  await play(40, "scenario");
  await shot("scenario end");
  // leave: Esc Esc menu or result
  await page.keyboard.press("Escape"); await page.waitForTimeout(500);
  await page.keyboard.press("Escape"); await page.waitForTimeout(800); await shot("match menu");
  const leaveRe = /LEAVE|QUIT|MENU|EXIT/i;
  if (!(await click(leaveRe, 5000))) await shot("no leave");
  await page.waitForTimeout(1500); await shot("after leave");
  await click(/^(CONFIRM|YES|LEAVE|OK)/i, 2000).catch(() => {});

  // 2. Cup of sides
  if (await click(/CUP OF SIDES/i, 8000)) {
    await shot("cup");
    if (await click(/PLAY MATCH/i, 8000)) {
      await page.waitForTimeout(8000); await shot("cup intro");
      await play(45, "cup");
    }
  }
  await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  await page.keyboard.press("Escape"); await page.waitForTimeout(800); await shot("menu2");
  await click(/LEAVE|QUIT|MENU|EXIT/i, 4000);
  await page.waitForTimeout(1500);
  await click(/^(CONFIRM|YES|LEAVE|OK)/i, 2000).catch(() => {});

  // 3. Practice for the remaining time
  if (await click(/PRACTICE vs AI/i, 8000)) {
    await page.waitForTimeout(8000); await shot("practice intro");
    await play(35, "practice");
  }
  await shot("final");
} catch (e) {
  log("FAILED", e.message); await shot("failure").catch(() => {});
}
fs.writeFileSync(path.join(OUT, "console.txt"), errors.join("\n"));
log("console issues:", errors.length, errors.slice(0, 8));
await browser.close(); server.close();
