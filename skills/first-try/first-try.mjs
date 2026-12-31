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
import { isLocal, linkRefusal, landingRefusal, addressRefusal, sameSite, tapRefusal, choiceRefusal, typeRefusal, keyRefusal, maySend, keyMaySend, withoutEcho, oneKey, unreadable, folderName } from "./rules.mjs";
import * as inPage from "./page.mjs";
import { buildReport } from "./report.mjs";
import { onScreen } from "./screen.mjs";

const PLAYWRIGHT = "0.1.27";
const HOME = process.env.FIRST_TRY_HOME ?? join(homedir(), "first-try");
const CURRENT = join(HOME, ".current");
const SESSION = `first-try-${createHash("sha256").update(HOME).digest("hex").slice(0, 8)}`;
const ABANDONED_MS = Number(process.env.FIRST_TRY_ABANDONED_MS) || 10 * 60_000;
const PATIENCE_MS = Number(process.env.FIRST_TRY_PATIENCE_MS) || 60_000;
const MAX_STUCK = 3;
const DEFAULT_GOAL = "Work out what this is for. Then try to do the main thing it offers.";

const HELP = `first-try, a first-time visit to one link, recorded

  setup                                   first use only: fetch the browser driver
  start <link> [--goal "..."] [--phone]   open the link and start recording
        [--no-forms]                      on localhost: send no form, just as on a live site
  look                                    what is on screen now, with refs like f1e12
  tap <ref>  or  tap <x>,<y>              tap something, or a spot in the picture
  type <ref> "text"                       type into a field, or choose from a list
  key <key> [seconds]                     press a key, like ArrowLeft or Space, or hold it
  scroll down|up|right|left [ref]         move one screen, or only the part of the page that ref is in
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
class Frozen extends Stop {}
/** The page went on to another one just as it was asked something. */
class Moved extends Stop {}
const LEAVING = "Leave site? Changes you made may not be saved.";
/** A box the browser itself draws over the page. The page waits until it is answered. */
class Box extends Error {
  constructor(kind, message) {
    const words = kind === "beforeunload" ? LEAVING : message.replace(/\s+/g, " ").trim();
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
// The driver would also take the person's own settings for Playwright, perhaps with a browser that is signed in somewhere.
process.env.PWTEST_CLI_GLOBAL_CONFIG = ROOT;
for (const name of Object.keys(process.env)) if (name.startsWith("PLAYWRIGHT_MCP_")) delete process.env[name];
// Without this the driver asks npm for its newest version once a day, and prints that before its own error.
process.env.NO_UPDATE_NOTIFIER = "1";
// A picture shows the page as it is, also if a font never arrives.
process.env.PW_TEST_SCREENSHOT_NO_FONTS_READY = "1";
// One fixed, short place to reach the browser. AI apps move the temporary folder, sometimes
// for each helper, and a socket path may not be longer than about 100 characters.
process.env.PWTEST_SOCKETS_DIR ||= join(homedir(), ".cache", "first-try", "s");

const CHANGING = /context was destroyed|frame (was|got) detached|not attached to the DOM/i;
const pw = (...args) => drive(PATIENCE_MS, ...args);
function drive(patience, ...args) {
  try {
    return execFileSync(process.execPath, [ENTRY, `-s=${SESSION}`, "--raw", ...args], { encoding: "utf8", cwd: HOME, timeout: patience, maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (e) {
    const all = `${e.stdout ?? ""}\n${e.stderr ?? ""}`;
    const box = all.match(/blocked by an open "(\w+)" dialog with message "([\s\S]*)"; run dialog-accept/);
    if (box) throw new Box(box[1], box[2]);
    if (/is not found at|executable doesn't exist/i.test(all)) throw new Stop("This needs Google Chrome, and it isn't there. Install it from https://www.google.com/chrome, or set FIRST_TRY_CHROME to the path of another Chromium browser. Then start again.");
    if (/sandboxing failed/i.test(all)) throw new Stop("Chrome's own sandbox can't start here. That happens as the root user and in some containers. Run this as a normal user.");
    if (all.includes(`'${SESSION}' is not open`)) throw new Stop('The browser is closed. Finish with quit "...", then start again.');
    if (CHANGING.test(all)) throw new Moved("The page was just changing. Use look.");
    if (/Timeout \d+ms exceeded/.test(all)) throw new Stop("The page didn't answer in time. Use look, or finish with quit.");
    if (/Element is not an <input>|cannot be filled/.test(all)) throw new Stop("Nothing can be written there. Use look to find the field.");
    if (/\bRef \S+ not found/.test(all)) throw new Stop("That is no longer on the page. Use look, and take its ref from there.");
    const said = all.split("\n").map((l) => l.trim()).filter((l) => l && !/^(#|at |Daemon pid)/.test(l));
    if (!said[0]) throw new Frozen("The browser didn't answer. The page may be frozen. If look doesn't answer either, finish with quit.");
    throw new Stop(said[0].replace(/^\[?\w*Error:\s*|\]\s*\{$/g, "").slice(0, 300));
  }
}

/** On a Mac, the system now and then refuses or holds up a Chrome that starts just as another one does. The next start works. */
const openBrowser = (...args) => {
  const failed = /browser has been closed|didn't answer/, open = () => drive(Math.min(30_000, PATIENCE_MS), "open", ...args);
  try { return open(); } catch (e) { if (!failed.test(e.message)) throw e; }
  try { return open(); } catch (e) { throw failed.test(e.message) ? new Stop(`Chrome ${/closed/.test(e.message) ? "closed" : "didn't answer"} as it was starting, twice. Wait a minute, then start again.`) : e; }
};

const load = () => {
  const dir = existsSync(CURRENT) && readFileSync(CURRENT, "utf8");
  if (!dir || !existsSync(join(dir, "visit.json"))) throw new Stop("No visit is running. Begin with: start <link>");
  return { dir, visit: JSON.parse(readFileSync(join(dir, "visit.json"), "utf8")) };
};
/** The visit that is going on. */
const going = () => {
  const s = load();
  if (s.visit.ending) throw new Stop("This visit is finished. Begin with: start <link>");
  return s;
};
const running = () => {
  let visit;
  try { ({ visit } = load()); } catch { return false; }
  return !visit.ending && Date.now() - visit.recordingFrom - 1000 * (visit.steps.at(-1)?.at ?? 0) < ABANDONED_MS;
};
const save = ({ dir, visit }) => writeFileSync(join(dir, "visit.json"), JSON.stringify(visit, null, 2));

const clock = (s) => Math.max(0, Math.round((Date.now() - s.visit.recordingFrom) / 100) / 10);

function step(s, what, detail = {}) {
  s.visit.steps.push({ at: clock(s), what, ...detail });
  save(s);
}

/** Saves the recording and closes the browser. Either may be gone already, and that is no reason to lose the report. */
function shut() {
  const dir = existsSync(CURRENT) && readFileSync(CURRENT, "utf8");
  // A visit that was deleted stays deleted.
  for (const last of dir && existsSync(dir) ? ["video-stop", "close"] : ["close"]) try { pw(last); } catch { /* it was over */ }
  rmSync(join(HOME, ".playwright-cli"), { recursive: true, force: true }); // copies of pages the driver keeps
}

/** The recording shows where the visitor points. */
const MARK = `await page.screencast.showActions(${JSON.stringify({ duration: 700, style: { title: "display:none", point: "width:22px;height:22px;border-radius:50%;background:rgba(226,61,40,.75)" } })});`;

/** What really has the focus, in whichever frame it is. */
const ACTIVE = "(() => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement; return e || document.body; })";
const FOCUS = `const focused = async () => {
  for (let frame = page.mainFrame(); ;) {
    const el = (await frame.evaluateHandle(${ACTIVE})).asElement(), inner = el && await el.contentFrame();
    if (!inner?.url()) return [frame, el];
    frame = inner;
  }
};
const about = (el) => el && el.evaluate(${inPage.describe});`;
/** Before the visitor does anything: what was found or allowed before is over, and so is a way back that a box held up. */
const FRESH = `const fresh = () => (page.maySend = page.returning = false, Promise.all(page.frames().filter((f) => f.url()).map((f) => f.evaluate(() => { window.__firstTry = window.__firstTryMay = null; }).catch(() => {}))));`;
/**
 * Moves the pointer to a spot, and the browser itself says what is there, in
 * whichever frame it is. If nothing answers, nothing is known and nothing is pressed.
 * `may` says that the press may send the form around it.
 */
const POINT = `${FRESH} const point = async ([x, y], move = () => page.mouse.move(x, y), may = false) => {
  const frames = page.frames().filter((f) => f.url()); // one that hasn't loaded never answers
  await fresh();
  await move();
  for (const f of frames) {
    const hit = await f.evaluate((may) => { if (window.__firstTry) { window.__firstTryMay = may; return (${inPage.describe})(window.__firstTry); } }, may).catch(() => null);
    if (hit) return hit;
  }
  return null;
};`;
/** Numbers don't count when two readings are compared: a clock runs by itself. */
const BARE = `const bare = (s) => s.replace(/\\d+/g, "");`;
/** The words a tap brought, up to four pieces. They may be gone before the next look. */
const WORDS = `const words = () => page.evaluate(() => {
  const all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), seen = [];
  for (let n; (n = all.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true })) seen.push(n.data.trim());
  return seen;
}).catch(() => []);`;
/**
 * What scrolls "down", "up", "right" or "left": the part around what was `named`, or what the page says itself. If that has
 * nothing left that way, or if a frame is in front, it is the largest frame on screen that goes on. On the way back that one
 * goes first. `way` moves it by that much. The last answer is what else on screen goes on by itself, and in which frame.
 */
const SCROLLS = `const scrolls = async (to, way = 0, named) => {
  const sideways = /right|left/.test(to), back = /up|left/.test(to);
  for (let el = named; el;) {
    const said = await el.evaluate((el, how) => (${inPage.scrolls})([...how, el]), [sideways, way]), f = await el.ownerFrame();
    if (said[0] + said[3] > 40 || !f.parentFrame()) return said;
    el = await f.frameElement();
  }
  const ask = (f, way = 0) => f.evaluate(${inPage.scrolls}, [sideways, way]);
  const own = await ask(page), [w, h] = await page.evaluate(${inPage.view}), others = [[page.mainFrame(), own[7].slice(1)]];
  let most = 0, frame, its, piece, behind = own[3];
  for (const f of page.frames().filter((f) => f.parentFrame() && f.url())) {
    // As much of it as shows through all the frames around it, if nothing lies over the middle of that.
    const holes = [];
    for (let g = f; g.parentFrame(); g = g.parentFrame()) { const el = await g.frameElement(); holes.push([el, await el.boundingBox()]); }
    if (holes.some(([, b]) => !b)) continue;
    const left = Math.max(0, ...holes.map(([, b]) => b.x)), top = Math.max(0, ...holes.map(([, b]) => b.y));
    const wide = Math.min(w, ...holes.map(([, b]) => b.x + b.width)) - left, high = Math.min(h, ...holes.map(([, b]) => b.y + b.height)) - top;
    if (wide < 40 || high < 40) continue;
    const x = Math.round(left + wide / 2), y = Math.round(top + high / 2);
    const free = holes.map(([el, b]) => el.evaluate((e, [x, y]) => { const r = e.getBoundingClientRect(); return e.getRootNode().elementFromPoint(r.x + x, r.y + y) === e; }, [x - b.x, y - b.y]));
    if ((await Promise.all(free)).includes(false)) continue;
    const said = await ask(f).catch(() => null);
    if (!said) continue;
    behind += said[3];
    others.push([f, said[7]]);
    if ((own[0] <= 40 || own[6] === 3) && wide * high > most && (back ? said[3] > 1 : said[0] > 40)) [most, frame, its, piece] = [wide * high, f, said, [Math.min(said[2], sideways ? wide : high), x, y]];
  }
  if (way) await ask(frame || page, way);
  if (!frame) return [own[0], own[1], own[2], behind, own[4], own[5], own[6] === 3 ? 0 : own[6], others];
  return [its[0], its[1], piece[0], behind, piece[1], piece[2], 1, others.map(([f, parts]) => [f, f === frame ? parts.slice(1) : parts])];
};`;
/** What the page answers, asked again if it was just changing. If a box opened first, nothing comes back, and asking again names the box. */
const ask = (...args) => {
  let said;
  for (let left = 2; said === undefined; left--) try { said = pw(...args); } catch (e) { if (!(e instanceof Moved && left)) throw e; }
  if (!said) pw("eval", "() => 1");
  if (!said) throw new Stop("The page didn't answer. Use look.");
  return JSON.parse(said);
};
/** A page that keeps opening itself anew is asked again at once: a new process for each try would come too late every time. */
const run = (body) => ask("run-code", `async page => {
  const once = async () => { ${body} }, end = Date.now() + 2000;
  for (;;) try { return await once(); } catch (e) { if (Date.now() > end || !${CHANGING}.test(e.message)) throw e; await page.waitForTimeout(50); }
}`);
/** Opens an address. The driver's own goto never comes back if the page tries to go on somewhere else while it opens. */
const loaded = `await page.waitForFunction(() => document.readyState === "complete", null, { timeout: 5000 }).catch(() => {});`;
const opening = (url) => `await page.goto(${JSON.stringify(url)}, { waitUntil: "commit", timeout: 30000 }); ${loaded}`;
/** How long the server let the browser wait for the page, in seconds. */
const TOOK = `() => Math.round(performance.getEntriesByType("navigation")[0]?.responseStart / 1000) || 0`;
const FIRST_WAIT = (took) => `The page took ${took} s to open the first time`;
/** Opens the link of the visit with `how`, or says plainly that it didn't open. */
const arrive = (how) => {
  try { return pw("run-code", `async page => { ${how} }`); } catch (e) {
    if (e instanceof Box) return undefined; // met by the first look
    if (e instanceof Frozen || /in time/.test(e.message)) throw new Stop("That page didn't answer in time. If its server was asleep, it may be awake now, so start again.");
    if (/_AUTH_/.test(e.message)) throw new Stop(`The browser asks for a name and a password before it shows that page. ${NO_KEY} Use a link that opens for everyone.`);
    throw new Stop(`That page didn't open. Is it running? (${e.message.match(/net::\w+/)?.[0] ?? e.message})`);
  }
};
/**
 * The addresses this tab has been to, and which of them it shows. `back` goes to one of them. A step back may move only a
 * frame, and then the page itself never opens anew. So it is there when the history says so. The answer to a form would open
 * only if the form were sent again. `guard` stops that, and then the way back says no. A page may first ask whether you really
 * want to leave, and then the command that went back is over before that is known.
 */
const HISTORY = `const direct = async (method, what) => {
  const session = await page.context().newCDPSession(page);
  try { return await session.send(method, what); } finally { await session.detach().catch(() => {}); }
};
const history = () => direct("Page.getNavigationHistory");
const back = async (to) => {
  const { entries } = await history(), end = Date.now() + 30000;
  // In the moment the browser changes from one site to another, it can't say where it is.
  const there = () => history().then((h) => h.currentIndex === to, () => false);
  let failed = 0;
  const lost = (r) => { if (r.isNavigationRequest() && !r.frame().parentFrame()) failed ||= Date.now(); };
  page.on("requestfailed", lost);
  Object.assign(page, { returning: entries[to].id, spent: 0 });
  try {
    await direct("Page.navigateToHistoryEntry", { entryId: entries[to].id });
    // If the page doesn't open any more, the browser says so in its place, a moment later. If it was held back, nothing comes.
    while (page.returning && !page.spent && !(await there()) && !(failed && Date.now() > failed + 1000)) {
      if (Date.now() > end) throw new Error("Timeout 30000ms exceeded");
      await page.waitForTimeout(50);
    }
  } finally { page.off("requestfailed", lost); }
  page.returning = false;
  ${loaded}
  return !page.spent;
};`;
/**
 * Goes to an address. If the visit has just come from there, it goes back, as a person would, so that the way back from there
 * is still the same. A page that asks whether you really want to leave is told yes. If that page was the answer to a form, it
 * goes to the `first` one instead, and says so.
 */
const go = (url, first = url) => {
  const said = pw("run-code", `async page => { ${HISTORY}
    const { currentIndex, entries } = await history();
    if (entries[currentIndex - 1]?.url !== ${JSON.stringify(url)}) { ${opening(url)} return ""; }
    if (await back(currentIndex - 1)) return "";
    page.spent = 0;
    ${opening(first)}
    return "first";
  }`);
  try { pw("eval", "() => 1"); } catch (e) {
    if (!(e instanceof Box)) throw e;
    if (e.kind === "beforeunload") pw("dialog-accept");
  }
  return said === '"first"';
};
// The driver reads anything that begins with a dash as one of its own options, so such words were lost and the visit
// still said "Typed." A ref has to look like one, and typed words go after "--", where the driver takes them as they are.
const known = (ref) => {
  if (!/^(f\d+)?e\d+$/.test(ref)) throw new Stop("Use a ref from look, such as f1e12.");
  return ref;
};
const describe = (ref) => {
  const el = ask("eval", String(inPage.describe), known(ref));
  if (["body", "html"].includes(el.tag)) throw new Stop("That is the whole page. Pick something on it, or a spot such as 200,300.");
  return el;
};
/** The middle of what a ref shows on screen. */
const MIDDLE = `const middle = async (el) => {
  await el.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
  const box = await el.boundingBox();
  const part = await el.evaluate(${inPage.firstPiece});
  if (!box || !part) return null;
  const [w, h] = await page.evaluate(${inPage.view});
  const mid = (from, size, end) => Math.round((Math.max(0, from) + Math.min(end, from + size)) / 2);
  return [mid(box.x + part[0], part[2], w), mid(box.y + part[1], part[3], h)];
};`;
const quote = (s, most = 60) => (s ? `“${s.replace(/\s+/g, " ").replace(/[“”]/g, '"').slice(0, most)}”` : "something without a name");

/** The site the form rules go by. Without one no form is sent, so --no-forms leaves it out. */
const build = (s) => (s.visit.noForms ? undefined : s.visit.landed);
/** Where a press on this may send the form around it, or false. That is only in a build on this computer. */
const sends = (s, el) => maySend(el, build(s)) && new URL(s.visit.landed).host;

function refuse(s, why, what) {
  step(s, `Held back: ${what}`, { held: why });
  throw new Stop(why);
}

/**
 * The page may load what it likes. It may not post a form or leave the site, once that is known: then the browser stays
 * where it is. That, a file the page asks for, one it wants to save and what opens outside the page are noted for the
 * next step, which says so.
 */
const guard = (host, forms) => `
  await page.context().addInitScript(${inPage.prepare});
  page.removeAllListeners("filechooser");
  const tried = page.tried = {};
  page.on("filechooser", () => { tried.file = true; });
  page.on("download", (d) => {
    // A file that isn't there fails at once. One that is begins to arrive.
    page.saving = Promise.race([d.failure(), page.waitForTimeout(1000)]).catch(() => null).then((lost) => {
      tried[lost ? "lost" : "save"] = d.suggestedFilename();
      return d.cancel().catch(() => {});
    });
  });
  page.on("console", (m) => {
    if (m.text() === "first-try: send") tried.send = true;
    if (m.text() === "first-try: print") tried.print = true;
    if (m.text() === "first-try: window") tried.window = true;
    if (m.text() === "first-try: shut") delete tried.window;
    if (m.text() === "first-try: share ") tried.share = true;
    if (m.text() === "first-try: mouse") tried.mouse = true;
    if (m.text() === "first-try: large") tried.large = true;
    const asks = m.text().match(/^first-try: asks (where|camera|microphone|screen|notices|clipboard|device|card)$/)?.[1];
    if (asks) tried.asks = asks;
    if (m.text() === "first-try: tab") tried.tab = true;
    if (m.text() === "first-try: file ") tried.file = true;
    if (m.text().startsWith("first-try: save ")) tried.save = m.text().slice(16) || "without a name";
    const app = m.text().match(/^first-try: app ([a-z][a-z0-9+.-]{0,29})$/)?.[1];
    if (app) tried.app = app;
  });
  page.on("crash", () => page.screencast.stop().catch(() => {})); // or the recording is lost with the page
  page.on("requestfailed", (r) => { if (r.isNavigationRequest() && /_AUTH_/.test(r.failure()?.errorText) && r.frame() === page.mainFrame()) tried.locked = true; });
  const root = ${JSON.stringify(host.replace(/^www\./, ""))}, mine = (url) => { const h = new URL(url).hostname; return !root || h === root || h.endsWith("." + root); };
  page.on("popup", (tab) => tab.close().catch(() => {}));
  // The one form that the last press may send, on this computer. Where the server passes it on, the driver doesn't ask, only the
  // browser does. Another site doesn't get it.
  let went;
  const sent = (r) => {
    if (!page.maySend || new URL(r.url()).host !== page.maySend) return false;
    if (r.frame() !== page.mainFrame()) return false;
    went = page.maySend;
    page.maySend = false;
    return (tried.sent = true);
  };
  ${forms ? `const net = await page.context().newCDPSession(page);
  net.on("Fetch.requestPaused", ({ requestId, redirectedRequestId, request }) => {
    const on = redirectedRequestId && request.method !== "GET" && new URL(request.url).host !== went;
    if (on) tried.leave = page.url();
    net.send(...(on ? ["Fetch.failRequest", { requestId, errorReason: "Aborted" }] : ["Fetch.continueRequest", { requestId }])).catch(() => {});
  });
  await net.send("Fetch.enable", { patterns: [{ resourceType: "Document" }] });` : ""}
  await page.context().route("**/*", async route => {
    const r = route.request();
    if (r.serviceWorker()) {
      // A script that makes a page work offline stands between it and the server, and asks for the page itself. Only a page
      // is asked for with this header. A form gets an empty answer, and the browser stays where it is.
      if (r.method() === "GET" || !r.headers()["upgrade-insecure-requests"]) return route.fallback();
      tried.send = true;
      return route.fulfill({ status: 204 });
    }
    if (!r.isNavigationRequest()) return route.fallback();
    let from;
    try { from = r.frame().page(); } catch { /* a new tab that isn't there yet */ }
    const inside = from === page && r.frame().parentFrame() && await r.frame().frameElement().catch(() => null);
    if (from !== page || (inside && await inside.getAttribute("id") === "first-try-window")) {
      // Something opened a tab of its own, such as a link in a player, or goes on in an empty window that the page opened.
      // A page of this site goes on in this one.
      if (r.method() !== "GET") tried.send = true;
      else if (!mine(r.url())) tried.leave = page.url();
      else {
        tried.tab = true;
        page.follows = page.goto(r.url(), { waitUntil: "commit", timeout: 30000 }).catch(() => {});
      }
      return route.abort("aborted").catch(() => {});
    }
    if (r.method() !== "GET") {
      if (page.returning && !r.frame().parentFrame()) {
        page.spent = page.returning;
        return route.abort("aborted");
      }
      if (sent(r)) return route.fallback();
      // Trackers send forms in frames nobody sees. Those are stopped too, but the visitor has nothing to do with them.
      const box = inside && await inside.boundingBox().catch(() => null);
      if (!r.frame().parentFrame() || (box && box.width > 8 && box.height > 8)) tried.send = true;
      return route.abort("aborted");
    }
    if (r.frame().parentFrame()) return route.fallback();
    if (mine(r.url())) return route.fallback();
    tried.leave = page.url(); // where it left from
    return route.abort("aborted");
  });`;

/**
 * Where the visit is and, for a look, what is there to read. The address and the title come from the browser:
 * a page can answer what it likes when it is asked itself. If a page didn't open, the browser shows one of its own instead,
 * and its history knows the address. `took` is how long the server let the visit wait for the page, in seconds.
 */
const where = (reading = false) => run(`${HISTORY}
  const read = async () => {
    // A frame that hasn't loaded, such as a map further down, never answers. The driver waits for each until its time is up.
    const frames = page.frames().filter((f) => f.url()), all = { mode: "ai", boxes: true };
    const text = await (frames.length < page.frames().length ? page.ariaSnapshot({ ...all, timeout: 3000 }).catch(() => page.ariaSnapshot(all)) : page.ariaSnapshot(all));
    const at = async (f) => (f.parentFrame() ? await at(f.parentFrame()) + "/" + await (await f.frameElement()).evaluate((el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => Math.round(v) || 0).join(); }) : "");
    const hidden = (await Promise.all(frames.map(async (f) => { try { const place = await at(f); return (await f.evaluate(${inPage.unseen})).map(([box, words, around, shows]) => [box, words, place, around, shows]); } catch { return []; } }))).flat();
    ${SCROLLS}
    const below = await scrolls("down"), right = (await scrolls("right")).slice(0, 7);
    const turns = (await Promise.all(below.pop().map(async ([f, parts]) => { const place = parts.length && await at(f); return parts.map((boxes) => boxes.map((box) => place + "/" + box)); }))).flat();
    return { text, hidden, turns, view: (await page.evaluate(${inPage.view})).map(Number), below, right };
  };
  await page.follows;
  const reading = ${reading} && await read();
  const took = await page.evaluate(${TOOK});
  let url = page.url();
  const failed = url.startsWith("chrome-error:");
  if (failed) {
    const { currentIndex, entries } = await history();
    url = entries[currentIndex].url;
  }
  await page.saving;
  const tried = { ...page.tried };
  for (const what in tried) delete page.tried[what];
  return { ...reading, tried, took, failed, title: await page.title(), url, nothing: await page.evaluate(() => !document.body) };`);

const BACK = "Went back", SPENT = "Could not go back to the answer to a form", UNBOX = "Cancelled the box", OKAYED = "Pressed OK in the box", LOOKED = /^(Scrolled|Tried to scroll|Waited) /;
const opened = (says) => `The browser opened a box: “${says}”`;
/** A way back, also behind the browser's own question whether to leave. */
const WENT = [BACK, SPENT, opened(LEAVING), OKAYED];
/** A step that does nothing to the page. */
const idle = (x) => x.thought || x.stuck || x.byItself || LOOKED.test(x.what);

const NO_FAULT = "This is not a problem with the page.";
const AWAY = `That leaves the site, so you are back where you were. ${NO_FAULT}`;
const REOPENED = "What you did on it may be gone.";
const STAYS = "This visit stays on the site it was given.";
const NO_FORM = "This visit held it back.";
const NO_FILE = "This visit never hands one over.";
const NO_APP = "This visit never leaves the browser.";
const SAYS_NO = "This visit always says no.";
const NO_KEY = "This visit never signs in.";
const ASKS = { where: "whether this page may know where they are", camera: "whether this page may use the camera", microphone: "whether this page may use the microphone", screen: "what to show this page of their screen", notices: "whether this page may send notifications", clipboard: "whether this page may see what they copied last", device: "which device this page may use", card: "how they want to pay" };

const inside = async (host) => addressRefusal(host, (await lookup(host.replace(/^\[|\]$/g, ""), { all: true }).catch(() => [])).map((a) => a.address));

/** Whether the visit has any business being at this address. What a page makes itself, such as a preview, has the page's own. */
const ours = async (s, address) => {
  const url = address.startsWith("blob:") ? new URL(address).origin : address;
  return /^https?:/.test(url) && sameSite(s.visit.landed, url) && !(await inside(new URL(url).hostname));
};

/** Where a box is open. Only the list of tabs still answers then, and it leaves the title empty. */
const boxAt = () => pw("tab-list").match(/^- \d+: \(current\) \[\]\((.*)\)$/m)?.[1] ?? "";

/** The page now, or undefined if the visit has no business being there. A box is met on the site only. Any other is put away unread. */
async function here(s, reading) {
  try {
    const place = where(reading);
    if (await ours(s, place.url)) return place;
    s.empty = place.url === "about:blank";
    return undefined;
  } catch (e) {
    if (!(e instanceof Box) || (await ours(s, boxAt()))) throw e;
    pw("dialog-dismiss");
    return undefined;
  }
}

const LEFT = "This page keeps sending visitors to another site, so there is nothing left to look at. Finish with quit.";
const GONE = "The page is gone. It crashed, closed itself or never opened.";

function leave(s) {
  s.visit.left = true;
  save(s);
  go("about:blank");
  throw new Stop(LEFT);
}

/**
 * Writes down and says what the page tried and this visit doesn't do. `led` says that the visitor's own step led there.
 * If the visit ends soon after, that is the tool's rule and not the page's fault.
 */
function tell(s, { tried, url }, led) {
  const note = (what, held, own = led) => step(s, what, { held, byItself: !own });
  if (tried.sent) {
    step(s, "Sent the form");
    console.log("The form was sent to the site on this computer.");
  }
  if (tried.leave) {
    // Perhaps the page before wanted to leave just as the visitor opened this one. This one may also send its visitors on.
    const moved = led && url !== s.visit.last, own = led && (!moved || tried.leave === url);
    note(own ? "The page led to another site" : "The page tried to go to another site by itself", STAYS, own);
    console.log(!own ? `The page tried to go to another site by itself. ${STAYS} ${NO_FAULT}` : moved ? `That leaves the site. ${STAYS} ${NO_FAULT}` : AWAY);
  }
  if (tried.send) {
    const what = `The page tried to send ${tried.sent ? "another" : "a"} form`;
    note(what, NO_FORM);
    console.log(`${what}. ${NO_FORM} ${NO_FAULT}`);
  }
  if (tried.file) {
    note("The page asked for a file from this computer", NO_FILE);
    console.log(`The page asks for a file from this computer. ${NO_FILE}`);
  }
  if (tried.app) {
    const app = { mailto: "the mail app", tel: "the phone", sms: "the messages" }[tried.app] ?? `another app (${tried.app})`;
    note(`The page opened ${app}`, NO_APP);
    console.log(`For a person, ${app} would open now. ${NO_APP} ${NO_FAULT}`);
  }
  if (tried.print) {
    step(s, "The page opened the print window");
    console.log(`For a person, the print window would open now. This visit can't show it. ${NO_FAULT}`);
  }
  if (tried.share) {
    step(s, "The page opened the window for sharing");
    console.log(`For a person, the window for sharing would open now. This visit can't show it. ${NO_FAULT}`);
  }
  if (tried.asks && (led || !s.visit.asked?.includes(tried.asks))) {
    s.visit.asked = [...(s.visit.asked ?? []), tried.asks];
    note(`The browser would ask a person ${ASKS[tried.asks]}`, SAYS_NO);
    console.log(`For a person, the browser would ask ${ASKS[tried.asks]}. ${SAYS_NO} ${NO_FAULT}`);
  }
  if (tried.locked) {
    note("The browser would ask a person for a name and a password", NO_KEY);
    console.log(`For a person, the browser would ask for a name and a password now. ${NO_KEY} ${NO_FAULT} To go on, use back.`);
  }
  if (tried.mouse) console.log("The page took the mouse, as many games do, so every tap goes to it. To get the mouse back, use key Escape, as a person would.");
  if (tried.large) console.log("The page fills the whole screen now. To leave that, use key Escape, as a person would.");
  if (tried.window) {
    step(s, "The page opened a new window");
    console.log("The page opened a new window, and it is in front now. To close it, use back.");
  }
  if (tried.tab && led && url !== s.visit.last) console.log("For a person, this opens in a new tab, and the page before stays open.");
  if (tried.save) {
    step(s, `The page offered the file ${quote(tried.save)}`);
    console.log(`The browser would now save the file ${quote(tried.save)}. Nothing was saved.`);
  }
  if (tried.lost) {
    step(s, `The page offered the file ${quote(tried.lost)}, and the download failed`);
    console.log(`The download of ${quote(tried.lost)} failed, as it would for a person.`);
  }
}

/** Did the way back end at the answer to a form, which `guard` held back? Then it goes past that page from now on, and the visitor is told. */
async function passed(s) {
  const [id] = run("const id = page.spent; page.spent = 0; return [id];");
  if (!id) return false;
  s.visit.spent = [...(s.visit.spent ?? []), id];
  // It never left. Between the way back and this, a box may have asked whether to leave.
  const left = s.visit.steps.findLastIndex((x) => x.what === BACK);
  if (left >= 0) s.visit.steps.splice(left, 1);
  step(s, SPENT);
  if (await stay(s, true, true)) console.log(`The page before is the answer to a form. It opens again only if the form is sent again, so you are still on this page. ${NO_FAULT} For the page before that one, use back once more.`);
  return true;
}

/**
 * After every step: still on the site? A server can send the visit elsewhere all the same, and so can the way back.
 * Then it returns once, and that is checked too. Answers with the address, or says that the step led away.
 */
async function stay(s, led = false, returning = false) {
  const place = await here(s);
  if (place) {
    const { url, took } = place, { last, failed } = s.visit;
    tell(s, place, led);
    if (led && took >= 5 && url !== last) {
      step(s, `The page took ${took} s to open`);
      console.log(`The page took ${took} s to open.`);
    }
    if (place.nothing && place.tried.leave === url && last && url !== last) {
      const anew = go(last, s.visit.landed);
      console.log(`There is nothing on that page but the way to the other site, so ${anew ? "the page where this visit began" : "the page before"} was opened again. ${REOPENED}`);
      return undefined;
    }
    s.visit.failed = place.failed || undefined;
    if (place.failed && place.tried.locked) return void save(s);
    if (place.failed && (led || !failed)) {
      step(s, led ? "The page it led to didn’t open" : "The page went to one that didn’t open");
      console.log("That page didn't open. Use look to see what the browser shows, and back to go on.");
      return undefined;
    }
    if (!place.failed && !url.startsWith("blob:")) s.visit.last = url; // what a page made itself is gone with the page
    save(s);
    return place.tried.leave && (!led || url === last) ? undefined : url;
  }
  if (s.empty && !returning) {
    if (s.visit.left) throw new Stop(LEFT);
    if (!s.visit.gone) step(s, GONE);
    s.visit.gone = true;
    save(s);
    throw new Frozen(`${GONE} Finish with quit.`);
  }
  step(s, returning ? "Going back left the site" : led ? "The page led to another site" : "The page went to another site by itself, so the visit went back");
  const anew = go(s.visit.last ?? s.visit.landed, s.visit.landed);
  if (!(await here(s))) leave(s);
  if (led && !returning) {
    s.visit.steps.at(-1).held = STAYS;
    save(s);
  }
  const before = anew ? "the page where this visit began" : returning ? "the last page" : led ? "the page before" : "it";
  console.log(`${returning ? "Going back leaves the site from here" : led ? "That leaves the site" : "The page went to another site by itself"}, so ${before} was opened again. ${REOPENED} ${returning ? "Use look." : NO_FAULT}`);
  return undefined;
}

/** Takes a picture and, for a look, a reading, and keeps them only if the visit was on the site before and after. */
async function read(s, picture, reading) {
  for (let i = 0; i < 2; i++) {
    await stay(s);
    pw("screenshot", `--filename=${picture}`);
    const place = await here(s, reading);
    if (place) {
      tell(s, place);
      return place;
    }
    rmSync(picture, { force: true });
  }
  leave(s);
}

const commands = {
  setup() {
    if (ready()) return console.log("Ready.");
    const windows = process.platform === "win32";
    mkdirSync(ROOT, { recursive: true });
    console.log("Fetching Playwright from npm and its video recorder from playwright.dev, into ~/.cache.");
    try {
      execFileSync(windows ? "npm.cmd" : "npm", ["install", "--prefix", windows ? `"${ROOT}"` : ROOT, "--ignore-scripts", "--no-audit", "--no-fund", `@playwright/cli@${PLAYWRIGHT}`], { stdio: "ignore", shell: windows });
      execFileSync(process.execPath, [ENTRY, "install-browser", "ffmpeg"], { stdio: "ignore" });
    } catch {
      throw new Stop("The download didn't finish. Check the connection and run setup again.");
    }
    console.log("Ready.");
  },
  async start(args) {
    if (!ready()) throw new Stop("First use: this needs Playwright, a free browser driver, and its video recorder (about 22 MB together). Ask the person you work for, then run: setup");
    const phone = args.includes("--phone"), noForms = args.includes("--no-forms");
    const g = args.indexOf("--goal");
    const odd = args.find((a, i) => a.startsWith("--") && !["--phone", "--no-forms", "--goal"].includes(a) && (g < 0 || i !== g + 1));
    if (odd) throw new Stop(`start doesn't know ${odd}. It takes --goal "...", --phone and --no-forms.`);
    const goal = (g >= 0 && args[g + 1]) || DEFAULT_GOAL;
    const link = args.find((a, i) => !a.startsWith("--") && (g < 0 || i !== g + 1));
    if (!link) throw new Stop("Which link? start https://example.com");
    const why = linkRefusal(link);
    if (why) throw new Stop(why);
    const name = new URL(link).hostname;
    const refused = await inside(name);
    if (refused) throw new Stop(refused);
    if (running()) throw new Stop(`Another visit, to ${new URL(load().visit.landed).hostname}, is still running. If it is yours, finish it with quit. If not, leave it alone and wait until it is done.`);
    mkdirSync(HOME, { recursive: true });
    shut(); // a browser that was left open
    const dir = join(HOME, folderName(link, new Date()));
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    let landed;
    try {
      // On the sharp screen of a phone, Chrome draws a frame from another address at a third of its size if it has a process of
      // its own, and no finger reaches what is in it.
      const settings = join(dir, "browser.json");
      const executablePath = process.env.FIRST_TRY_CHROME || undefined; // left out of the file if it isn't set
      writeFileSync(settings, JSON.stringify({ browser: { launchOptions: { executablePath, args: phone ? ["--disable-site-isolation-trials"] : [] } } }));
      openBrowser(`--config=${settings}`, ...(phone ? ["--mobile"] : []));
      rmSync(settings);
      // First only to see where the link leads. A site may send its visitors on, for example to www. That address counts as the site.
      // This happens in a corner of the browser that is thrown away, so the recording shows what the page does the first time.
      landed = JSON.parse(arrive(`const corner = await page.context().browser().newContext(page.context()._options);
        try {
          const page = await corner.newPage();
          let boxes = 0;
          const endless = new Promise((enough) => page.on("dialog", (box) => (++boxes > 5 ? enough() : box.dismiss().catch(() => {}))));
          const look = async () => {
            ${guard("")} ${opening(link)}
            await page.waitForTimeout(500); // some pages send their visitors on by script
            ${loaded}
            return { url: page.url(), title: await page.title(), took: await page.evaluate(${TOOK}) };
          };
          return (await Promise.race([endless, look()])) ?? null;
        } finally { await corner.close(); }`));
      if (!landed) throw new Stop("This page keeps opening boxes, so it can't be visited.");
      const moved = landingRefusal(link, landed.url) ?? (await inside(new URL(landed.url).hostname));
      if (moved) throw new Stop(moved);
      pw("run-code", `async page => { ${phone ? "" : "await page.setViewportSize({ width: 1280, height: 800 });"} ${guard(new URL(landed.url).hostname, !noForms && isLocal(new URL(landed.url).hostname))} }`);
      pw("video-start", join(dir, "visit.webm"), "--cursor", "--fps=10", ...(phone ? [] : ["--size=960x600"]));
      const s = { dir, visit: { link, landed: landed.url, title: landed.title, goal, phone, noForms, startedAt: new Date().toISOString(), recordingFrom: Date.now(), steps: [], stuck: [], ending: null } };
      // Saved before the page opens: if it fails now, the visit can still be left and its browser closed.
      if (landed.took >= 5) step(s, FIRST_WAIT(landed.took));
      step(s, `Opened ${name}`);
      writeFileSync(CURRENT, dir);
    } catch (e) {
      shut();
      rmSync(dir, { recursive: true, force: true });
      throw e;
    }
    spawn(process.execPath, [fileURLToPath(import.meta.url), "tidy", dir], { detached: true, stdio: "ignore" }).unref();
    arrive(`${MARK} ${opening(sameSite(landed.url, link) ? link : landed.url)}`);
    console.log(`Recording. Goal: ${goal}\n${landed.took >= 5 ? `${FIRST_WAIT(landed.took)}. The recording begins after that.\n` : ""}Say your first impression with: think "..."\n`);
    await commands.look();
  },
  /** Runs beside a visit and closes the hidden browser if the visit is left alone. */
  async tidy([dir]) {
    for (;;) {
      await sleep(Math.min(30_000, ABANDONED_MS / 2));
      if (!existsSync(CURRENT) || readFileSync(CURRENT, "utf8") !== dir) return;
      if (running()) continue;
      const over = existsSync(join(dir, "visit.json")) && load().visit.ending;
      return over ? undefined : shut();
    }
  },
  async look() {
    const s = going();
    const picture = join(s.dir, "now.png");
    const { url, title, text, hidden, turns, view: [w, h, left, top, scale], below, right } = await read(s, picture, true);
    const [rest, screens, , , , , kind] = below;
    const more = rest > 40 ? `More below: ${screens.toFixed(1)} screens. Use scroll.` : kind === 2 ? "The page doesn't scroll by itself now. If it looks as if there is more, try scroll." : "This is the end of the page.";
    const wider = right[0] > 40 ? `\n${right[6] === 1 ? "There is" : "The page is wider than the screen, so there is"} more to the right. Use scroll right.` : "";
    const list = onScreen(text, w, h, hidden, [left, top], turns), parts = [...list.matchAll(/\[ref=((?:f\d+)?e\d+)\] \[scrolls\]/g)].map(([, ref]) => `scroll down ${ref}`);
    const inside = parts.length ? `\n${parts.length > 1 ? "The parts marked [scrolls] have" : "The part marked [scrolls] has"} more below: ${parts.join(" or ")}.` : "";
    console.log(`Page title: ${title ? quote(title, 200) : "none"}\nAddress: ${url}\n\n${list || "(nothing readable, open the picture)"}\n\n${more}${inside}${wider}\nPicture (${Math.round(w * scale)} by ${Math.round(h * scale)}): ${picture}`);
  },
  async tap([ref]) {
    const s = going();
    if (!ref) throw new Stop("Tap what? Use a ref from look, such as f1e12, or a spot such as 200,300.");
    const before = await stay(s), judged = (el) => withoutEcho(el, s.visit.typed);
    if (!before) return console.log("Nothing was tapped. Use look.");
    const spot = String(ref).match(/^(\d+),(\d+)$/);
    const el = spot ? null : describe(ref);
    let [at, hit, mine] = spot
      ? run(`${POINT} const [, , , , scale] = await page.evaluate(${inPage.view}), at = [${spot[1]} / scale, ${spot[2]} / scale]; return [at, await point(at), true];`)
      : run(`${POINT} ${MIDDLE} const el = page.locator("aria-ref=${ref}"), at = await middle(el); return at ? [at, await point(at), await el.evaluate(${inPage.partOf})] : [];`);
    const done = spot ? `Tapped the picture at ${ref}` : `Tapped ${quote(el.choice || el.name)}`;
    let brief = [], when, stray;
    for (let tries = 0, pressed = false; !pressed; tries++) {
      if (!hit) throw new Stop("Nothing answers there. Scroll to it, or pick another spot in the picture.");
      if (tries === 3) throw new Stop("What is there keeps changing, so nothing was tapped. Use look.");
      if (unreadable(hit)) throw new Stop("This visit can't see into that part of the page, so it won't tap it.");
      if (hit.tag === "select" && !hit.open) throw new Stop(chooseWith(spot ? "<ref>" : ref));
      const why = hit.tag === "select" ? choiceRefusal(hit, hit.choice, build(s)) : (el && tapRefusal(judged(el), build(s))) ?? tapRefusal(judged(hit), build(s));
      if (why) refuse(s, why, `did not tap ${quote((el ?? hit).choice || (el ?? hit).name)}`);
      if (!mine) throw new Stop("Something else is on top of that. Use look, and tap a spot in the picture instead, such as 200,300.");
      // The same spot is asked again right before the press. If something else is there now, that is judged first. Question and
      // press go straight to the browser: the driver would hold each half of the press back until the recording's marks are drawn.
      when = clock(s);
      let said;
      try { said = pw("run-code", `async page => { ${POINT} ${BARE} ${WORDS}
        const at = ${JSON.stringify(at)}, had = new Set((await words()).map(bare));
        const direct = await page.context().newCDPSession(page);
        const mouse = (type, more) => direct.send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], ...more });
        const finger = (type, ...touchPoints) => direct.send("Input.dispatchTouchEvent", { type, touchPoints });
        const may = ${JSON.stringify(sends(s, judged(hit)))}, now = await point(at, () => mouse("mouseMoved"), !!may), same = bare(JSON.stringify(now)) === bare(${JSON.stringify(JSON.stringify(hit))});
        page.maySend = same && may;
        let stray;
        if (same) {
          // As long as a person's: a game may look only once per picture whether something is pressed.
          ${s.visit.phone ? `// A cover may go away under the finger, and then the press goes on to what was behind it. There it is held back.
          const frames = page.frames().filter((f) => f.url());
          await Promise.all(frames.map((f) => f.evaluate(() => {
            const describe = ${inPage.describe}, says = (el) => el && JSON.stringify(describe(el)).replace(/\\d+/g, ""), it = window.__firstTry, judged = says(it);
            window.__firstTryStray = false;
            window.__firstTryCheck = (e) => {
              if (!e.isTrusted) return;
              const hit = e.composedPath()[0], button = (n) => n?.closest("a[href],button,input,select,textarea,summary,label,[role=button],[role=link]");
              if (e.type === "mousedown") window.__firstTryStray = hit !== it && !(button(it) && button(it) === button(hit)) && says(hit) !== judged;
              if (window.__firstTryStray) { e.preventDefault(); e.stopImmediatePropagation(); }
            };
          }).catch(() => {})));
          await finger("touchStart", { x: at[0], y: at[1] });
          await page.waitForTimeout(60);
          await finger("touchEnd");` : `await mouse("mousePressed", { button: "left", buttons: 1, clickCount: 1 });
          await page.waitForTimeout(60);
          await mouse("mouseReleased", { button: "left", clickCount: 1 });`}
          await page.waitForTimeout(300);
          ${s.visit.phone ? `if ((await Promise.all(frames.map((f) => f.evaluate(() => { delete window.__firstTryCheck; return window.__firstTryStray; }).catch(() => false)))).some(Boolean)) stray = await point(at);` : ""}
        }
        await direct.detach();
        return [same, now, same ? (await words()).filter((s) => !had.has(bare(s))).slice(0, 4) : [], stray];
      }`); } catch (e) {
        if (e instanceof Frozen) step(s, `${done}, and the page stopped answering`, { at: when });
        throw e;
      }
      [pressed, hit, brief = [], stray] = said ? JSON.parse(said) : [true]; // nothing comes back when the press opened a box
    }
    step(s, done, { at: when });
    if (stray) {
      const why = tapRefusal(judged(stray), build(s));
      if (why) refuse(s, why, `did not tap ${quote(stray.name)}`);
      if (stray.presses) console.log(`What you touched went away under the finger. A person's touch would go on to ${quote(stray.name)} behind it. Here it stopped.`);
    }
    const after = await stay(s, true);
    if (!after) return;
    const told = brief.length && brief.length < 4 ? ` Right after it, the page said ${brief.map((s) => quote(s)).join(" and ")}.` : "";
    console.log(after === before ? `Tapped.${told} Same address. Use look to see what changed.` : `Tapped. Now on ${after}. Use look.`);
  },
  async type([ref, text]) {
    const s = going();
    if (!ref || text === undefined) throw new Stop('Both parts are needed: type <ref> "text"');
    if (!(await stay(s))) return console.log("Nothing was typed. Use look.");
    const el = describe(ref), list = el.tag === "select";
    // A choice can be named by what it says or by the value behind it. What it says counts. The ref may be the choice itself.
    const choice = list && ask("eval", `(el) => { const o = [...el.closest("select").options].find((o) => [o.value, o.label].includes(${JSON.stringify(text)})); return o ? [o.index, o.label, o.matches(":disabled")] : null; }`, ref);
    if (list && !choice) throw new Stop("That isn't one of its choices. Use look to see them.");
    const words = list ? choice[1] : text;
    const judged = withoutEcho(el, s.visit.typed), why = typeRefusal(judged) ?? (list ? choiceRefusal(judged, words, build(s)) : undefined);
    if (why) refuse(s, why, list ? `did not choose ${quote(words)}` : `did not fill in ${quote(el.name)}`);
    if (el.off || choice?.[2]) throw new Stop("That is switched off right now.");
    if (el.fixed) throw new Stop("That can't be changed. It is only there to read.");
    // Such a field takes nothing at all, without a word, if it is written in another way.
    if (Object.hasOwn(TAKES, el.type) && !ask("eval", `(el) => { const test = document.createElement("input"); test.type = el.type; test.value = ${JSON.stringify(text)}; return [test.value !== ""]; }`, ref)[0]) throw new Stop(`That field takes ${TAKES[el.type]}. Nothing was typed.`);
    // Written down once it is done. A box that opens over it opens because the words went in.
    const done = () => {
      if (!list) s.visit.typed = [...(s.visit.typed ?? []), text];
      step(s, `${list ? "Chose" : "Typed"} “${words.slice(0, 80)}” ${list ? "in" : "into"} ${quote(el.name)}`);
    };
    // The words go in at once. Then one key that writes nothing, for a page that listens to keys. A list may send its form at once.
    const may = list && sends(s, { ...judged, choice: words });
    try {
      ask("run-code", `async page => { ${FRESH} await fresh(); const el = page.locator("aria-ref=${ref}"); ${list ? `const list = (await el.evaluateHandle((e, may) => { const list = e.closest("select"); window.__firstTryMay = may ? list.form : null; return list; }, ${!!may})).asElement(); page.maySend = ${JSON.stringify(may)}; await list.selectOption({ index: ${choice[0]} });` : `await el.fill(${JSON.stringify(text)}, { timeout: 5000 }); await page.keyboard.press("Shift");`} return [true]; }`);
    } catch (e) {
      if (e instanceof Box) done();
      throw e;
    }
    done();
    if (list && !(await stay(s, true))) return; // some lists open another page at once
    console.log(list ? "Chosen. Use look." : "Typed.");
  },
  async key([key = "", seconds]) {
    const s = going();
    if (!oneKey(key)) throw new Stop(keyRefusal(key, {}));
    if (key === " ") key = "Space";
    if (!(await stay(s))) return console.log("Nothing was pressed. Use look.");
    const hold = Math.min(5, Math.max(0, Number(seconds) || 0)), it = JSON.stringify(key === "Space" ? " " : key);
    // A key that is held repeats, as on a keyboard, until the focus moves on to something that wasn't judged. One that presses
    // what has the focus doesn't repeat.
    const press = hold && !/^(Enter|NumpadEnter|Space)$/.test(key)
      ? `const end = Date.now() + ${hold * 1000}; await page.keyboard.down(${it}); await page.waitForTimeout(${Math.min(500, hold * 1000)});
          const stays = async () => had.evaluate((had, now) => now === had || /^(BODY|HTML|CANVAS)$/.test(now.tagName), (await focused())[1]).catch(() => false);
          while (Date.now() < end && (await stays())) { await page.keyboard.down(${it}); await page.waitForTimeout(33); }
          await page.keyboard.up(${it});`
      : `await page.keyboard.press(${it}, { delay: ${hold * 1000 || 60} });`;
    let focus = run(`${FOCUS} return about((await focused())[1]);`), at;
    for (let tries = 0, pressed = false; !pressed; tries++) {
      if (tries === 3) throw new Stop("What has the focus keeps changing, so nothing was pressed. Use look.");
      if (focus?.tag === "select" && !/^(Tab|Escape|Shift)$/.test(key)) throw new Stop(chooseWith("<ref>"));
      const why = keyRefusal(key, withoutEcho(focus ?? { tag: "iframe" }, s.visit.typed), build(s));
      if (why) refuse(s, why, `did not press ${key}`);
      at = clock(s);
      // Asked again right before the press, as for a tap, and without the recording's marks, which would hold the key back.
      const said = pw("run-code", `async page => { ${BARE} ${FOCUS} ${FRESH}
        await page.screencast.hideActions();
        const may = ${JSON.stringify(keyMaySend(key, withoutEcho(focus ?? { tag: "iframe" }, s.visit.typed), build(s)) && new URL(s.visit.landed).host)};
        await fresh();
        const [, had] = await focused();
        await had?.evaluate((_, may) => { window.__firstTryMay = may; }, !!may);
        const now = await about(had), same = bare(JSON.stringify(now)) === bare(${JSON.stringify(JSON.stringify(focus))});
        page.maySend = same && may;
        if (same) { ${press} }
        ${MARK}
        return [same, now];
      }`);
      [pressed, focus] = said ? JSON.parse(said) : [true]; // nothing comes back when the key opened a box
    }
    step(s, hold ? `Held ${key} for ${hold} s` : `Pressed ${key}`, { at });
    if (await stay(s, true)) console.log("Pressed.");
  },
  scroll(words) {
    const s = going(), to = words.find((w) => /^(up|left|right)$/.test(w)) ?? "down", back = /up|left/.test(to), ref = words.find((w) => /\d/.test(w));
    const el = ref && describe(ref), at = clock(s);
    // In an app the page often stands still and a part of it scrolls. The wheel turns whatever is under the pointer. A map may
    // take the wheel for itself. A person would move the pointer off it, so then the page is moved on.
    const [moved, kind] = run(`${SCROLLS} ${FRESH} await fresh();
      const named = ${el ? `await page.locator("aria-ref=${ref}").elementHandle()` : "undefined"};
      const [left, , tall, behind, x, y, kind] = await scrolls("${to}", 0, named), way = ${back ? "-" : ""}0.8 * tall;
      const moved = async () => (await scrolls("${to}", 0, named))[3] !== behind;
      if (!named) { await page.mouse.move(x, y); await page.mouse.wheel(${/up|down/.test(to) ? "0, way" : "way, 0"}); await page.waitForTimeout(300); }
      if (${back ? "behind" : "left"} > 1 && !(await moved())) { await scrolls("${to}", way, named); await page.waitForTimeout(300); }
      return [await moved(), kind];`);
    step(s, `${moved ? "Scrolled" : "Tried to scroll"} ${to}${el?.name ? ` at ${quote(el.name)}` : ""}`, { at });
    console.log(moved ? "Scrolled. Use look." : `The wheel was turned${kind === 2 ? ". Use look to see whether something moved." : ", but the page stayed where it is. Use look."}`);
  },
  async back() {
    const s = going();
    if (!(await stay(s))) return console.log("The visit didn't go back. Use look.");
    // Off the site it doesn't go at all, so nothing the visitor did on the page is lost. If the page went on by itself after
    // the last time, as a frame may, a browser leaves all that out the second time.
    const again = s.visit.steps.findLast((x) => !idle(x))?.what === BACK ? s.visit.from : Infinity;
    const [before, shut, from, to] = run(`${HISTORY} const { currentIndex, entries } = await history(), { url } = entries[currentIndex], spent = ${JSON.stringify(s.visit.spent ?? [])};
      const shut = await page.evaluate(() => { const tab = document.querySelector("#first-try-window"); tab?.remove(); return !!tab; });
      const to = entries.findLastIndex((e, i) => i < currentIndex && !spent.includes(e.id) && !(currentIndex >= ${again} && e.url === url));
      return [entries[to]?.url ?? "", shut, currentIndex, to];`);
    if (shut) {
      step(s, "Closed the new window");
      return console.log("The new window is closed, and the page is as it was. Use look.");
    }
    if (!(await ours(s, before))) {
      step(s, "Going back would leave the site");
      return console.log("Going back leaves the site from here, so you are still on this page.");
    }
    s.visit.from = from;
    step(s, BACK);
    const same = pw("run-code", `async page => { ${HISTORY} const born = () => page.evaluate(() => performance.timeOrigin).catch(() => 0), was = await born();
      if (!(await back(${to}))) return "spent";
      return was > 0 && was === await born(); }`);
    if (same === '"spent"') return void (await passed(s));
    if (await stay(s, true, true)) console.log(same === "true" ? "Back. Use look." : `Back. The page was opened again. ${REOPENED} A person often still has it. Use look.`);
  },
  async box([answer, text]) {
    const s = going();
    const box = await boxOn(s);
    if (!box) throw new Stop("No box is open. Use look.");
    if (!["ok", "cancel"].includes(answer)) throw new Stop(answerWith(box));
    const typed = answer === "ok" && box.kind === "prompt";
    if (typed && text === undefined) throw new Stop(answerWith(box));
    const it = { name: box.words };
    const why = answer === "ok" && box.kind !== "alert" && ((typed && typeRefusal(it)) || tapRefusal(it));
    if (why) refuse(s, why, `did not answer the box ${quote(box.says)}`);
    delete s.visit.box;
    step(s, typed ? `Typed “${String(text).slice(0, 80)}” into the box` : answer === "ok" ? OKAYED : UNBOX);
    pw(answer === "ok" ? "dialog-accept" : "dialog-dismiss", ...(typed ? ["--", String(text)] : []));
    // The way back may have waited for this box.
    if (box.kind === "beforeunload" && answer === "ok" && (await passed(s))) return;
    if (await stay(s, true)) console.log("Answered. Use look to see what changed.");
  },
  wait([seconds = "2"]) {
    const s = going();
    const asked = Number(seconds) || 2, n = Math.min(10, Math.max(0.5, asked));
    step(s, `Waited ${n} s`);
    pw("run-code", `async page => { await page.waitForTimeout(${n * 1000}); }`);
    console.log(asked > n ? `Waited ${n} s, the most at once. Wait again if you need to.` : `Waited ${n} s.`);
  },
  think([text]) {
    const s = going();
    if (!text) throw new Stop('Say it in one sentence: think "..."');
    step(s, text, { thought: true });
    console.log("Noted.");
  },
  async stuck([expected, happened, ref]) {
    const s = going();
    if (!expected || !happened) throw new Stop('Both parts are needed: stuck "what I expected" "what happened"');
    if (s.visit.stuck.length >= MAX_STUCK) throw new Stop("Three is the most. Go on without another one, or finish.");
    const n = s.visit.stuck.length + 1;
    // A page that doesn't answer is the worst place to be stuck in. It is marked too, only without a picture.
    let url = s.visit.last ?? s.visit.landed, picture = "";
    try {
      if (ref) pw("eval", "el => { el.scrollIntoView({ block: 'center' }); }", known(ref));
      ({ url } = await read(s, join(s.dir, `stuck-${n}.png`)));
    } catch (e) {
      if (!(e instanceof Frozen)) throw e;
      picture = " There is no picture, because the page didn't answer.";
    }
    step(s, `Got stuck: ${happened}`, { stuck: n });
    s.visit.stuck.push({ n, at: s.visit.steps.at(-1).at, page: url, expected, happened, fix: "" });
    save(s);
    console.log(`Marked at ${s.visit.stuck.at(-1).at} s.${picture} Carry on if you can, or finish.`);
  },
  done: (a) => finish(true, a),
  quit: (a) => finish(false, a),
  review() {
    const { dir, visit: v } = load();
    if (!v.ending) throw new Stop("Finish the visit first.");
    const ended = v.ending.gotThere ? "Got there" : v.ending.held ? "Stopped by this tool's own rule, not by the page" : "Gave up";
    console.log(`${v.link}\nGoal: ${v.goal}\n${ended}: ${v.ending.why}\n`);
    for (const m of v.stuck) {
      const picture = join(dir, `stuck-${m.n}.png`);
      console.log(`Stuck ${m.n} at ${m.at} s on ${m.page}\n  expected: ${m.expected}\n  happened: ${m.happened}\n  picture:  ${existsSync(picture) ? picture : "none, the page didn't answer"}\n`);
    }
    for (const x of v.steps) console.log(`${String(x.at).padStart(6)} s  ${x.thought ? "thought: " : ""}${x.what}${x.held ? ` (${x.held})` : ""}`);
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

/** How some fields want it written. A person sees that in the field itself. */
const TAKES = { date: "a day as 2027-01-02", time: "a time as 14:30", "datetime-local": "a day and a time as 2027-01-02T14:30", month: "a month as 2027-01", week: "a week as 2027-W01", number: "only a number", range: "only a number", color: "a colour as #ff8800" };
const chooseWith = (ref) => `That is a list to choose from. Choose with: type ${ref} "one of its choices"`;
const answerWith = (box) => `Answer it with: ${box.kind === "prompt" ? 'box ok "text", or box cancel' : box.kind === "alert" ? "box ok" : "box ok, or box cancel"}`;

/** The site's own box that is open now, or undefined. */
async function boxOn(s) {
  try { await stay(s); } catch (e) { if (e instanceof Box) return e; throw e; }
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
    step(s, opened(box.says));
  }
  console.log(`A box is open over the page${known ? " and waits for an answer" : ""}: “${box.says}”\n${answerWith(box)}`);
  if (known) process.exitCode = 1;
}

async function finish(gotThere, [why]) {
  const s = going();
  if (!why) throw new Stop('Say why in one sentence: done "..." or quit "..."');
  step(s, why, { thought: true });
  await sleep(900); // the last thing seen stays in the recording for a moment
  shut();
  // Stopped by this tool's own rule, not by the page, if the visitor did nothing on the page after it. The report says which one.
  const { steps } = s.visit, last = steps.findLastIndex((x) => x.held && !x.byItself);
  // After a way off the page the visitor is still on it. One that looks around or goes back there gives up because of the page.
  const goesOn = [STAYS, NO_APP, SAYS_NO].includes(steps[last]?.held);
  const rule = !gotThere && steps.slice(last + 1).every((x) => x.what === UNBOX || (goesOn ? idle(x) && !LOOKED.test(x.what) : idle(x) || WENT.includes(x.what))) && steps[last];
  const held = rule && `${rule.what.replace("Held back: did not", "It didn’t")}. ${rule.held.split(/\. |\.$/)[0]}.`;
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
