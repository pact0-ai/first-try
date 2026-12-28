#!/usr/bin/env node
// First Try: a first-time visit to one link, recorded.
// Every command is one step. Nothing is uploaded.

import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync } from "node:fs";
import { lookup } from "node:dns/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { linkRefusal, landingRefusal, addressRefusal, sameSite, tapRefusal, typeRefusal, keyRefusal, unreadable, folderName } from "./rules.mjs";
import * as inPage from "./page.mjs";
import { buildReport } from "./report.mjs";
import { onScreen } from "./screen.mjs";

const PLAYWRIGHT = "0.1.27";
const HOME = process.env.FIRST_TRY_HOME ?? join(homedir(), "first-try");
const CURRENT = join(HOME, ".current");
const SESSION = `first-try-${createHash("sha256").update(HOME).digest("hex").slice(0, 8)}`;
const ABANDONED_MS = Number(process.env.FIRST_TRY_ABANDONED_MS) || 10 * 60_000;
const MAX_STUCK = 3;
const DEFAULT_GOAL = "Work out what this is for. Then try to do the main thing it offers.";

const HELP = `first-try, a first-time visit to one link, recorded

  setup                                   first use only: fetch the browser driver
  start <link> [--goal "..."] [--phone]   open the link and start recording
  look                                    what is on screen now, with refs like f1e12
  tap <ref>  or  tap <x>,<y>              tap something, or a spot in the picture
  type <ref> "text"                       type into a field
  key <key> [seconds]                     press a key, like ArrowLeft or Space, or hold it
  scroll down|up                          move one screen
  back                                    go back
  box ok ["text"]  or  box cancel         answer a box the browser opens, such as one asking for a name
  wait <seconds>                          wait, 10 at most
  think "..."                             say what you think right now
  stuck "expected" "what happened" [ref]  mark a moment you got stuck (3 at most)
  done "..."  or  quit "..."              finish: you got there, or you gave up
  review                                  after the visit: every step, moment and picture
  fix <number> "..."                      add a fix for a stuck moment to the report
  open                                    show the report in the person's own browser`;

class Stop extends Error {}
/** A box the browser itself draws over the page. The page waits until it is answered. */
class Box extends Error {
  constructor(kind, message) {
    const words = kind === "beforeunload" ? "Leave site? Changes you made may not be saved." : message.replace(/\s+/g, " ").trim();
    super(words);
    // The rules judge all of it. Only what is shown is cut.
    Object.assign(this, { kind, words, says: words.length > 300 ? `${words.slice(0, 300)}…` : words });
  }
}

const ROOT = join(process.env.FIRST_TRY_CACHE || join(homedir(), ".cache", "first-try"), PLAYWRIGHT);
const ENTRY = join(ROOT, "node_modules", "@playwright", "cli", "playwright-cli.js");
// The recorder lives here too, so nothing else that uses Playwright can remove it.
const BROWSERS = join(ROOT, "browsers");
const ready = () => existsSync(ENTRY) && existsSync(BROWSERS) && readdirSync(BROWSERS).some((d) => existsSync(join(BROWSERS, d, "INSTALLATION_COMPLETE")));
process.env.PLAYWRIGHT_BROWSERS_PATH = BROWSERS;
// One fixed, short place to reach the browser. AI apps move the temporary folder, sometimes
// for each helper, and a socket path may not be longer than about 100 characters.
process.env.PWTEST_SOCKETS_DIR ||= join(homedir(), ".cache", "first-try", "s");

function pw(...args) {
  try {
    return execFileSync(process.execPath, [ENTRY, `-s=${SESSION}`, "--raw", ...args], { encoding: "utf8", cwd: HOME, timeout: 60_000, stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (e) {
    const all = `${e.stdout ?? ""}\n${e.stderr ?? ""}`;
    const box = all.match(/blocked by an open "(\w+)" dialog with message "([\s\S]*)"; run dialog-accept/);
    if (box) throw new Box(box[1], box[2]);
    if (/is not found at|executable doesn't exist/i.test(all)) throw new Stop("This needs Google Chrome, and it isn't on this computer. Install it from https://www.google.com/chrome and start again.");
    const said = all.split("\n").map((l) => l.trim()).filter((l) => l && !/^(#|at |Daemon pid)/.test(l));
    throw new Stop((said[0] ?? "The browser didn't answer.").replace(/^\[?\w*Error:\s*|\]\s*\{$/g, "").slice(0, 300));
  }
}

/** On a Mac, the system now and then refuses a Chrome that starts just as another one does. The next start works. */
const openBrowser = (...args) => {
  const closed = /browser has been closed/;
  try { return pw("open", ...args); } catch (e) { if (!closed.test(e.message)) throw e; }
  try { return pw("open", ...args); } catch (e) { throw closed.test(e.message) ? new Stop("Chrome closed as it was starting, twice. Wait a minute, then start again.") : e; }
};

const load = () => {
  const dir = existsSync(CURRENT) && readFileSync(CURRENT, "utf8");
  if (!dir || !existsSync(join(dir, "visit.json"))) throw new Stop("No visit is running. Begin with: start <link>");
  return { dir, visit: JSON.parse(readFileSync(join(dir, "visit.json"), "utf8")) };
};
const running = () => {
  let visit;
  try { ({ visit } = load()); } catch { return false; }
  return !visit.ending && Date.now() - visit.recordingFrom - 1000 * (visit.steps.at(-1)?.at ?? 0) < ABANDONED_MS;
};
const save = ({ dir, visit }) => writeFileSync(join(dir, "visit.json"), JSON.stringify(visit, null, 2));

function step(s, what, detail = {}) {
  s.visit.steps.push({ at: Math.max(0, Math.round((Date.now() - s.visit.recordingFrom) / 100) / 10), what, ...detail });
  save(s);
}

/** What really has the focus, in whichever frame it is. */
const FOCUS = `async page => {
  for (let frame = page.mainFrame(); ;) {
    const el = (await frame.evaluateHandle(() => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement; return e || document.body; })).asElement();
    const inner = el && await el.contentFrame();
    if (!inner) return el && await el.evaluate(${inPage.describe});
    frame = inner;
  }
}`;
/**
 * Moves the pointer to a spot, and the browser itself says what is there, in
 * whichever frame it is. If nothing answers, nothing is known and nothing is pressed.
 */
const POINT = `const point = async ([x, y], again) => {
  for (const f of page.frames()) await f.evaluate(() => { window.__firstTry = null; }).catch(() => {});
  if (again) { // the pointer is there already, so ask without the slow cursor of the recording
    const direct = await page.context().newCDPSession(page);
    await direct.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await direct.detach();
  } else await page.mouse.move(x, y);
  for (const f of page.frames()) {
    const hit = await f.evaluate(() => window.__firstTry && (${inPage.describe})(window.__firstTry)).catch(() => null);
    if (hit) return hit;
  }
  return null;
};`;
/** The words a tap brought, up to four pieces. They may be gone before the next look. Numbers don't count: a clock runs by itself. */
const WORDS = `const bare = (s) => s.replace(/\\d+/g, ""), words = () => page.evaluate(() => {
  const all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), seen = [];
  for (let n; (n = all.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true })) seen.push(n.data.trim());
  return seen;
}).catch(() => []);`;
/** What the page answers. If a box opened before it could, nothing comes back, and asking again names the box. */
const ask = (...args) => {
  const said = pw(...args);
  if (!said) pw("eval", "() => 1");
  if (!said) throw new Stop("The page didn't answer. Use look.");
  return JSON.parse(said);
};
const run = (body) => ask("run-code", `async page => { ${body} }`);
/** Goes to an address. A page that asks whether you really want to leave is told yes. */
const go = (url) => {
  pw("goto", url);
  try { pw("eval", "() => 1"); } catch (e) {
    if (!(e instanceof Box)) throw e;
    if (e.kind === "beforeunload") pw("dialog-accept");
  }
};
// The driver reads anything that begins with a dash as one of its own options, so such words were lost and the visit
// still said "Typed." A ref has to look like one, and typed words go after "--", where the driver takes them as they are.
const known = (ref) => {
  if (!/^(f\d+)?e\d+$/.test(ref)) throw new Stop("Use a ref from look, such as f1e12.");
  return ref;
};
const describe = (ref) => {
  const el = ask("eval", String(inPage.describe), known(ref));
  if (["body", "html"].includes(el.tag)) throw new Stop("That is the whole page. Pick something on it, or a spot such as 640,400.");
  return el;
};
/** The middle of what a ref shows on screen. */
const MIDDLE = `const middle = async (el) => {
  await el.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
  const box = await el.boundingBox();
  const part = await el.evaluate(${inPage.firstPiece});
  if (!box || !part) return null;
  const [w, h] = await page.evaluate(() => [innerWidth, innerHeight]);
  const mid = (from, size, end) => Math.round((Math.max(0, from) + Math.min(end, from + size)) / 2);
  return [mid(box.x + part[0], part[2], w), mid(box.y + part[1], part[3], h)];
};`;
const quote = (s) => (s ? `“${s.replace(/\s+/g, " ").slice(0, 60)}”` : "something without a name");

function refuse(s, why, what) {
  step(s, `Held back: ${what}`, { held: why });
  throw new Stop(why);
}

/**
 * The page may load what it likes. It may not leave the site or post a form.
 */
const guard = (host) => `async page => {
  await page.context().addInitScript(${inPage.prepare});
  const root = ${JSON.stringify(host.replace(/^www\./, ""))};
  await page.context().route("**/*", route => {
    const r = route.request();
    if (!r.isNavigationRequest()) return route.fallback();
    if (r.method() !== "GET") return route.abort("blockedbyclient");
    if (r.frame().parentFrame()) return route.fallback();
    const h = new URL(r.url()).hostname;
    if (!(h === root || h.endsWith("." + root))) return route.abort("blockedbyclient");
    return route.fallback();
  });
}`;

const where = () => {
  const [url, title, w, h, y, full] = ask("eval", "() => [location.href, document.title, innerWidth, innerHeight, Math.round(scrollY), document.documentElement.scrollHeight]");
  return { url, title, w, h, below: Math.max(0, full - y - h) };
};

/** Before the recording begins, boxes are put away: the visitor meets them in the recording. */
const unmet = (act) => {
  for (let i = 0; i < 5; i++) {
    try { return act(); } catch (e) { if (!(e instanceof Box)) throw e; pw("dialog-dismiss"); }
  }
  pw("close");
  throw new Stop("This page keeps opening boxes, so it can't be visited.");
};

const AWAY = "That leaves the site, so you are back where you were. This is not a problem with the page.";

const inside = async (host) => addressRefusal(host, (await lookup(host.replace(/^\[|\]$/g, ""), { all: true }).catch(() => [])).map((a) => a.address));

/** Whether the visit has any business being at this address. */
const ours = async (s, url) => /^https?:/.test(url) && sameSite(s.visit.landed, url) && !(await inside(new URL(url).hostname));

/** Where a box is open. Only the list of tabs still answers then, and it leaves the title empty. */
const boxAt = () => pw("tab-list").match(/^- \d+: \(current\) \[\]\((.*)\)$/m)?.[1] ?? "";

/** The page now, or undefined if the visit has no business being there. A box is met on the site only. Any other is put away unread. */
async function here(s) {
  try {
    const place = where();
    return (await ours(s, place.url)) ? place : undefined;
  } catch (e) {
    if (!(e instanceof Box) || (await ours(s, boxAt()))) throw e;
    pw("dialog-dismiss");
    return undefined;
  }
}

function leave() {
  go("about:blank");
  throw new Stop("This page keeps sending visitors to another site, so there is nothing left to look at. Finish with quit.");
}

/** After every step: still on the site? If not, go back once, and check that too. */
async function stay(s) {
  const place = await here(s);
  if (place) {
    s.visit.last = place.url;
    save(s);
    return place.url;
  }
  step(s, "That led off the site, so the visit stayed here");
  go(s.visit.last ?? s.visit.landed);
  if (!(await here(s))) leave();
  return undefined;
}

/** Takes a picture and a reading, and keeps them only if the visit was on the site before and after. */
async function read(s, picture, take) {
  for (let i = 0; i < 2; i++) {
    if (!(await stay(s))) console.log(AWAY);
    pw("screenshot", `--filename=${picture}`);
    const got = take?.();
    const place = await here(s);
    if (place) return { ...place, got };
    rmSync(picture, { force: true });
  }
  leave();
}

const commands = {
  setup() {
    if (ready()) return console.log("Ready.");
    const windows = process.platform === "win32";
    mkdirSync(ROOT, { recursive: true });
    console.log("Fetching Playwright from npm and its video recorder from playwright.dev, into ~/.cache.");
    try {
      execFileSync(windows ? "npm.cmd" : "npm", ["install", "--prefix", ROOT, "--ignore-scripts", "--no-audit", "--no-fund", `@playwright/cli@${PLAYWRIGHT}`], { stdio: "ignore", shell: windows });
      execFileSync(process.execPath, [ENTRY, "install-browser", "ffmpeg"], { stdio: "ignore" });
    } catch {
      throw new Stop("The download didn't finish. Check the connection and run setup again.");
    }
    console.log("Ready.");
  },
  async start(args) {
    if (!ready()) throw new Stop("First use: this needs Playwright, a free browser driver, and its video recorder (about 22 MB together). Ask the person you work for, then run: setup");
    const phone = args.includes("--phone");
    const g = args.indexOf("--goal");
    const goal = (g >= 0 && args[g + 1]) || DEFAULT_GOAL;
    const link = args.find((a, i) => !a.startsWith("--") && (g < 0 || i !== g + 1));
    if (!link) throw new Stop("Which link? start https://example.com");
    const why = linkRefusal(link);
    if (why) throw new Stop(why);
    const name = new URL(link).hostname;
    const refused = await inside(name);
    if (refused) throw new Stop(refused);
    if (running()) throw new Stop("Another visit is still running. Finish it first with done or quit, or wait ten minutes.");
    mkdirSync(HOME, { recursive: true });
    try { pw("close"); } catch { /* nothing was open */ }
    const host = new URL(link).hostname;
    const dir = join(HOME, folderName(link, new Date()));
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    openBrowser(...(phone ? ["--mobile"] : []));
    if (!phone) pw("resize", "1280", "800");
    // A site may send its visitors on, for example to www. That address counts as the site.
    pw("goto", link);
    const landed = unmet(where);
    const moved = landingRefusal(link, landed.url) ?? (await inside(new URL(landed.url).hostname));
    if (moved) { pw("close"); throw new Stop(moved); }
    go("about:blank");
    unmet(() => pw("run-code", guard(new URL(landed.url).hostname)));
    pw("video-start", join(dir, "visit.webm"), "--cursor", "--fps=10", ...(phone ? [] : ["--size=960x600"]));
    pw("video-show-actions", "--duration=700", "--title-style=display:none", "--point-style=width:22px;height:22px;border-radius:50%;background:rgba(226,61,40,.75)");
    const s = { dir, visit: { link, landed: landed.url, title: landed.title, goal, phone, startedAt: new Date().toISOString(), recordingFrom: Date.now(), steps: [], stuck: [], ending: null } };
    // Saved before the page opens: if it fails now, the visit can still be left and its browser closed.
    step(s, `Opened ${host}`);
    writeFileSync(CURRENT, dir);
    spawn(process.execPath, [fileURLToPath(import.meta.url), "tidy", dir], { detached: true, stdio: "ignore" }).unref();
    pw("goto", link);
    console.log(`Recording. Goal: ${goal}\nSay your first impression with: think "..."\n`);
    await commands.look();
  },
  /** Runs beside a visit and closes the hidden browser if the visit is left alone. */
  async tidy([dir]) {
    for (;;) {
      await sleep(Math.min(30_000, ABANDONED_MS / 2));
      if (!existsSync(CURRENT) || readFileSync(CURRENT, "utf8") !== dir) return;
      if (running()) continue;
      const over = existsSync(join(dir, "visit.json")) && load().visit.ending;
      return over ? undefined : void pw("close");
    }
  },
  async look() {
    const s = load();
    const picture = join(s.dir, "now.png");
    const { url, title, w, h, below, got } = await read(s, picture, () => pw("snapshot", "--boxes"));
    console.log(`${title || "(no title)"}  ${url}\n\n${onScreen(got, w, h) || "(nothing readable, open the picture)"}\n\n${below > 40 ? `More below: ${(below / h).toFixed(1)} screens. Use scroll.` : "This is the end of the page."}\nPicture (${w} by ${h}): ${picture}`);
  },
  async tap([ref]) {
    const s = load();
    if (!ref) throw new Stop("Tap what? Use a ref from look, such as f1e12, or a spot such as 640,400.");
    const before = await stay(s);
    if (!before) return console.log(AWAY);
    const spot = String(ref).match(/^(\d+),(\d+)$/);
    const el = spot ? null : describe(ref);
    let [at, hit, mine] = spot
      ? run(`${POINT} const at = [${spot[1]}, ${spot[2]}]; return [at, await point(at), true];`)
      : run(`${POINT} ${MIDDLE} const el = page.locator("aria-ref=${ref}"), at = await middle(el); return at ? [at, await point(at), await el.evaluate(${inPage.partOf})] : [];`);
    let brief = [];
    for (let tries = 0, pressed = false; !pressed; tries++) {
      if (!hit) throw new Stop("Nothing answers there. Scroll to it, or pick another spot such as 640,400.");
      if (tries === 3) throw new Stop("What is there keeps changing, so nothing was tapped. Use look.");
      if (unreadable(hit)) throw new Stop("This visit can't see into that part of the page, so it won't tap it.");
      const why = (el && tapRefusal(el, s.visit.landed)) ?? tapRefusal(hit, s.visit.landed);
      if (why) refuse(s, why, `did not tap ${quote((el ?? hit).name)}`);
      if (!mine) throw new Stop("Something else is on top of that. Use look, and tap a spot in the picture instead, such as 640,400.");
      // The same spot is asked again right before the press. If something else is there now, that is judged first.
      const said = pw("run-code", `async page => { ${POINT} ${WORDS} const had = new Set((await words()).map(bare)); const now = await point(${JSON.stringify(at)}, true); if (JSON.stringify(now) !== ${JSON.stringify(JSON.stringify(hit))}) return [false, now]; await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(300); return [true, now, (await words()).filter((s) => !had.has(bare(s))).slice(0, 4)]; }`);
      [pressed, hit, brief = []] = said ? JSON.parse(said) : [true]; // nothing comes back when the press opened a box
    }
    step(s, spot ? `Tapped the picture at ${ref}` : `Tapped ${quote(el.name)}`);
    const after = await stay(s);
    if (!after) return console.log(AWAY);
    const told = brief.length && brief.length < 4 ? ` Right after it, the page said ${brief.map(quote).join(" and ")}.` : "";
    console.log(after === before ? `Tapped.${told} Same address. Use look to see what changed.` : `Tapped. Now on ${after}. Use look.`);
  },
  async type([ref, text]) {
    const s = load();
    if (!ref || text === undefined) throw new Stop('Both parts are needed: type <ref> "text"');
    if (!(await stay(s))) return console.log(AWAY);
    const el = describe(ref);
    const why = typeRefusal(el);
    if (why) refuse(s, why, `did not fill in ${quote(el.name)}`);
    step(s, `Typed “${String(text).slice(0, 80)}” into ${quote(el.name)}`);
    pw("fill", "--", ref, String(text));
    console.log("Typed.");
  },
  async key([key = "", seconds]) {
    const s = load();
    if (!(await stay(s))) return console.log(AWAY);
    const focus = ask("run-code", FOCUS) ?? { tag: "iframe" };
    const why = keyRefusal(key, focus);
    if (why) refuse(s, why, `did not press ${key}`);
    const hold = Math.min(5, Math.max(0, Number(seconds) || 0));
    step(s, hold ? `Held ${key} for ${hold} s` : `Pressed ${key}`);
    pw("run-code", `async page => { await page.keyboard.press(${JSON.stringify(key === "Space" ? " " : key)}, { delay: ${hold * 1000 || 60} }); }`);
    console.log((await stay(s)) ? "Pressed." : AWAY);
  },
  scroll([dir = "down"]) {
    const s = load();
    step(s, `Scrolled ${dir === "up" ? "up" : "down"}`);
    pw("run-code", `async page => { const h = page.viewportSize().height; await page.mouse.wheel(0, ${dir === "up" ? "-" : ""}h * 0.8); await page.waitForTimeout(300); }`);
    console.log("Scrolled. Use look.");
  },
  async back() {
    const s = load();
    step(s, "Went back");
    pw("go-back");
    console.log((await stay(s)) ? "Back. Use look." : AWAY);
  },
  async box([answer, text]) {
    const s = load();
    const box = await boxOn(s);
    if (!box) throw new Stop("No box is open. Use look.");
    if (!["ok", "cancel"].includes(answer)) throw new Stop(answerWith(box));
    const typed = answer === "ok" && box.kind === "prompt";
    if (typed && text === undefined) throw new Stop(answerWith(box));
    const it = { name: box.words };
    const why = answer === "ok" && box.kind !== "alert" && ((typed && typeRefusal(it)) || tapRefusal(it));
    if (why) refuse(s, why, `did not answer the box ${quote(box.says)}`);
    delete s.visit.box;
    step(s, typed ? `Typed “${String(text).slice(0, 80)}” into the box` : answer === "ok" ? "Pressed OK in the box" : "Cancelled the box");
    pw(answer === "ok" ? "dialog-accept" : "dialog-dismiss", ...(typed ? ["--", String(text)] : []));
    console.log((await stay(s)) ? "Answered. Use look to see what changed." : AWAY);
  },
  wait([seconds = "2"]) {
    const s = load();
    const n = Math.min(10, Math.max(0.5, Number(seconds) || 2));
    step(s, `Waited ${n} s`);
    pw("run-code", `async page => { await page.waitForTimeout(${n * 1000}); }`);
    console.log("Waited.");
  },
  think([text]) {
    const s = load();
    if (!text) throw new Stop('Say it in one sentence: think "..."');
    step(s, text, { thought: true });
    console.log("Noted.");
  },
  async stuck([expected, happened, ref]) {
    const s = load();
    if (!expected || !happened) throw new Stop('Both parts are needed: stuck "what I expected" "what happened"');
    if (s.visit.stuck.length >= MAX_STUCK) throw new Stop("Three is the most. Keep the ones that cost you the most, then finish.");
    const n = s.visit.stuck.length + 1;
    if (ref) pw("eval", "el => { el.scrollIntoView({ block: 'center' }); }", known(ref));
    await read(s, join(s.dir, `stuck-${n}.png`));
    step(s, `Got stuck: ${happened}`, { stuck: n });
    s.visit.stuck.push({ n, at: s.visit.steps.at(-1).at, page: where().url, expected, happened, fix: "" });
    save(s);
    console.log(`Marked at ${s.visit.stuck.at(-1).at} s. Carry on if you can, or finish.`);
  },
  done: (a) => finish(true, a),
  quit: (a) => finish(false, a),
  review() {
    const { dir, visit: v } = load();
    if (!v.ending) throw new Stop("Finish the visit first.");
    const ended = v.ending.gotThere ? "Got there" : v.ending.held ? "Stopped by this tool's own rule, not by the page" : "Gave up";
    console.log(`${v.link}\nGoal: ${v.goal}\n${ended}: ${v.ending.why}\n`);
    for (const m of v.stuck) console.log(`Stuck ${m.n} at ${m.at} s on ${m.page}\n  expected: ${m.expected}\n  happened: ${m.happened}\n  picture:  ${join(dir, `stuck-${m.n}.png`)}\n`);
    for (const x of v.steps) console.log(`${String(x.at).padStart(6)} s  ${x.thought ? "thought: " : ""}${x.what}`);
    console.log(`\nReport: ${join(dir, "report.html")}`);
  },
  open() {
    const { dir, visit } = load();
    if (!visit.ending) throw new Stop("Finish the visit first.");
    const file = join(dir, "report.html");
    const [app, ...rest] = { darwin: ["open"], win32: ["cmd", "/c", "start", ""] }[process.platform] ?? ["xdg-open"];
    try {
      if (!process.env.FIRST_TRY_NO_OPEN) execFileSync(app, [...rest, file], { stdio: "ignore", timeout: 10_000 });
      console.log(`Opened ${file}`);
    } catch {
      console.log(`Couldn't open it here. The report is ${file}`);
    }
  },
  fix([n, text]) {
    const s = load();
    const m = s.visit.stuck.find((x) => x.n === Number(n));
    if (!m) throw new Stop(`There is no stuck moment ${n}.`);
    if (!s.visit.ending) throw new Stop("Finish the visit first.");
    m.fix = String(text ?? "").trim();
    save(s);
    console.log(buildReport(s.dir, s.visit));
  },
};

const answerWith = (box) => `Answer it with: ${box.kind === "prompt" ? 'box ok "text", or box cancel' : box.kind === "alert" ? "box ok" : "box ok, or box cancel"}`;

/** The site's own box that is open now, or undefined. */
async function boxOn(s) {
  try { if (!(await stay(s))) console.log(AWAY); } catch (e) { if (e instanceof Box) return e; throw e; }
  return undefined;
}

/** Says what the box says, and writes it down once: the recording can't show it. */
async function meet() {
  const s = load();
  const box = await boxOn(s);
  if (!box) return console.log("Use look.");
  const known = s.visit.box === box.says;
  if (!known) {
    s.visit.box = box.says;
    step(s, `The browser opened a box: “${box.says}”`);
  }
  console.log(`A box is open over the page${known ? " and waits for an answer" : ""}: “${box.says}”\n${answerWith(box)}`);
  if (known) process.exitCode = 1;
}

async function finish(gotThere, [why]) {
  const s = load();
  if (s.visit.ending) throw new Stop("This visit is already finished.");
  if (!why) throw new Stop('Say why in one sentence: done "..." or quit "..."');
  step(s, why, { thought: true });
  await sleep(900); // the last thing seen stays in the recording for a moment
  pw("video-stop");
  pw("close");
  // Stopped by this tool's own rule, not by the page.
  const held = !gotThere && s.visit.steps.slice(-4).some((x) => x.held && !x.held.startsWith("http"));
  s.visit.ending = { gotThere, why, held };
  save(s);
  console.log(`${gotThere ? "Got there." : held ? "Stopped at the point where this tool never goes further." : "Gave up."} ${s.visit.stuck.length} stuck moment(s).\nReport: ${buildReport(s.dir, s.visit)}`);
}

const OUTSIDE = `Run this and every later command outside the sandbox. Ask the person once, for all commands that begin with: node ${fileURLToPath(import.meta.url)}`;
// Codex takes this marker away when the person lets a command run outside. Its network marker stays, so that one says nothing.
const SANDBOXED = process.env.CODEX_SANDBOX && `Codex is running this in its sandbox, where a browser can't open. ${OUTSIDE}`;

const [name, ...args] = process.argv.slice(2);
if (!name || !Object.hasOwn(commands, name)) {
  if (SANDBOXED) console.log(`${SANDBOXED}\n`);
  console.log(`${ready() ? "Ready to use." : "Not set up yet. Ask first, then run: setup"}\n\n${HELP}`);
  process.exit(name && !["help", "--help", "-h"].includes(name) ? 2 : 0);
}
try {
  if (SANDBOXED) throw new Stop(SANDBOXED);
  try { await commands[name](args); } catch (e) { if (!(e instanceof Box)) throw e; await meet(); }
} catch (e) {
  const blocked = ["EPERM", "EACCES"].includes(e.code);
  if (!blocked && !(e instanceof Stop)) throw e;
  console.error(blocked ? `May not use ${e.path}. If your app runs commands in a sandbox, a browser can't open there. ${OUTSIDE}` : e.message);
  process.exit(1);
}
