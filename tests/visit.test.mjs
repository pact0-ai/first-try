// Real visits in a real browser, against the local test pages.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { serve } from "./pages/server.mjs";

const run = promisify(execFile);
const TOOL = fileURLToPath(new URL("../skills/first-try/first-try.mjs", import.meta.url));
const home = mkdtempSync(join(tmpdir(), "first-try-"));
let site;

const ft = (...args) => ftWith({}, ...args);
const ftWith = async (env, ...args) => {
  try {
    const { stdout } = await run(process.execPath, [TOOL, ...args], { env: { ...process.env, FIRST_TRY_HOME: home, FIRST_TRY_NO_OPEN: "1", ...env } });
    return { ok: true, out: stdout };
  } catch (e) {
    return { ok: false, out: `${e.stdout}${e.stderr}` };
  }
};
const must = async (...args) => {
  const r = await ft(...args);
  assert.ok(r.ok, `${args[0]}: ${r.out}`);
  return r.out;
};
const refOf = (out, name) => {
  const line = out.split("\n").find((l) => l.includes(`"${name}"`));
  assert.ok(line, `no "${name}" in:\n${out}`);
  return line.match(/\[ref=([^\]]+)\]/)[1];
};
const lastVisit = () => {
  const dir = join(home, readdirSync(home).filter((d) => d.startsWith("127")).sort().at(-1));
  return { dir, visit: JSON.parse(readFileSync(join(dir, "visit.json"), "utf8")) };
};

before(async () => { site = await serve(); await must("setup"); });
after(async () => { await ft("quit", "The tests are over"); site.server.close(); rmSync(home, { recursive: true, force: true }); });

test("a visit that gets stuck leaves one file with the recording and the moment", async () => {
  const first = await must("start", `${site.base}/shop`, "--goal", "Order a cake");
  const away = await must("tap", refOf(first, "Our supplier"));
  assert.match(away, /leaves the site/);
  const again = await must("look");
  assert.match(again, /Nord Bakery/, "back on the page after an off-site link");
  await must("tap", refOf(again, "Order a cake"));
  await must("tap", refOf(await must("look"), "Next"));
  assert.ok(!(await ft("fix", "1", "x")).ok, "a fix needs a stuck moment");
  await must("stuck", "Pick lemon", "Next does nothing <b>at all</b> for $& or $14</script>", refOf(await must("look"), "Next"));
  await must("quit", "I would call another bakery");
  const review = await must("review");
  for (const part of ["Order a cake", "expected: Pick lemon", "stuck-1.png", "report.html"]) assert.ok(review.includes(part), part);
  await must("fix", "1", "Make each cake a button");
  assert.match(await must("open"), /report\.html/);
  const { dir, visit } = lastVisit();
  const video = readFileSync(join(dir, "visit.webm"));
  assert.equal(video.readUInt32BE(0), 0x1a45dfa3, "a real webm file");
  assert.ok(video.length > 20_000, `${video.length} bytes`);
  const html = readFileSync(join(dir, "report.html"), "utf8");
  assert.ok(html.includes(video.toString("base64").slice(0, 500)), "the recording is inside the report");
  assert.match(html, /got stuck once/);
  assert.match(html, /Make each cake a button/);
  assert.ok(!html.includes("<b>at all</b>"), "text from a visit is never markup");
  assert.equal(html.split("</script>").length, 2, "and it can't end the script");
  const captions = JSON.parse(html.match(/const steps=(\[.*?\]),v=document/)[1]);
  assert.ok(captions.some(([, text]) => text.endsWith("for $& or $14</script>")), "captions keep the exact words");
  assert.ok(!(await ft("tap")).ok);
  assert.equal(visit.ending.gotThere, false);
  assert.ok(visit.stuck[0].at > 2, "the moment is timed from the start of the recording");
});

test("a visit can end well, with nothing invented", async () => {
  const out = await must("start", `${site.base}/clean`);
  const field = out.match(/textbox "Total" \[ref=([^\]]+)\]/)[1];
  await must("type", field, "84");
  await must("tap", refOf(out, "Split"));
  assert.match(await must("look"), /Each person pays 42\.00/);
  await must("done", "Each person pays 42.00");
  const { dir } = lastVisit();
  const html = readFileSync(join(dir, "report.html"), "utf8");
  assert.match(html, /didn.t get stuck|didn&#39;t get stuck/);
  assert.ok(!html.includes("Where it got stuck"));
});

test("no form is ever sent, not even by the page's own script", async () => {
  const out = await must("start", `${site.base}/form`);
  assert.ok(!(await ft("tap", refOf(out, "Go"))).ok, "the submit button is refused");
  assert.ok(!(await ft("type", refOf(out, "Email"), "a@b.c")).ok, "an email field is refused");
  await must("type", refOf(out, "Nickname"), "robin");
  assert.ok(!(await ft("key", "Enter")).ok, "Enter in a form is refused");
  await ft("tap", refOf(out, "Continue"));
  assert.match(await must("look"), /Join the club/, "still on the page");
  assert.match(await must("quit", "Joining needs a form"), /never goes further/, "the tool's own rule is not the page's fault");
  assert.deepEqual(site.hits.filter((h) => !h.startsWith("GET ")), []);
});

test("one visit has at most three stuck moments, and a finished one is closed", async () => {
  await must("start", `${site.base}/shop`);
  for (const n of [1, 2, 3]) await must("stuck", "a", `b${n}`);
  assert.ok(!(await ft("stuck", "a", "b4")).ok);
  await must("quit", "enough");
  assert.ok(!(await ft("done", "again")).ok);
});

test("a second visit can't cut off one that is running", async () => {
  await must("start", `${site.base}/clean`);
  const second = await ft("start", `${site.base}/shop`);
  assert.ok(!second.ok);
  assert.match(second.out, /still running/);
  assert.match(await must("look"), /Split a bill/);
  await must("quit", "enough");
});

test("the visitor sees one screen at a time", async () => {
  const first = await must("start", `${site.base}/long`);
  assert.match(first, /Short intro/);
  assert.ok(!first.includes("Opening hours"), "below the fold is not shown");
  assert.match(first, /More below/);
  for (let i = 0; i < 3; i++) await must("scroll", "down");
  const last = await must("look");
  assert.match(last, /Opening hours/);
  assert.match(last, /end of the page/);
  await must("done", "Found the hours");
});

test("a game can be tapped in the picture and played with keys", async () => {
  const out = await must("start", `${site.base}/game`);
  assert.match(out, /Picture \(1280 by 800\): .+now\.png/);
  await must("tap", "600,150");
  assert.match(await must("look"), /Sailing/);
  await must("key", "ArrowRight", "0.5");
  assert.match(await must("look"), /Moved 1/);
  await must("done", "The boat moved");
});

test("a link that opens a new tab is followed, and one that leaves the site is not", async () => {
  await must("start", `${site.base}/tabs`);
  assert.match(await must("tap", refOf(await must("look"), "Another site")), /leaves the site/);
  assert.match(await must("look"), /Open the calculator/, "still on the page");
  await must("tap", refOf(await must("look"), "Open the calculator"));
  assert.match(await must("look"), /Split a bill/);
  await must("done", "The calculator opened");
});

test("a page that won't let the visit come back ends it, and nothing else is read", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/flip`);
  const r = await ft("tap", refOf(out, "Our partners"));
  assert.ok(!r.ok);
  assert.match(r.out, /keeps sending/);
  const next = await ft("look");
  assert.ok(!next.ok && !next.out.includes("Split a bill"));
  assert.ok(!(await ft("stuck", "a", "b")).ok, "no picture of the other site");
  assert.match(await must("quit", "It sent me away"), /Gave up/);
});

test("a page that jumps away by itself is never read off the site", async () => {
  const seen = [(await ft("start", `${site.base}/restless`)).out];
  for (let i = 0; i < 4; i++) seen.push((await ft("look")).out);
  for (const out of seen) assert.ok(!out.includes("Split a bill"), out);
  await must("quit", "It kept jumping");
});

test("a form inside a frame is not sent either", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/embedded`);
  await must("tap", out.match(/textbox "Nickname" \[ref=([^\]]+)\]/)[1]);
  assert.ok(!(await ft("key", "Enter")).ok, "Enter inside the frame");
  await must("tap", refOf(await must("look"), "Continue"));
  await must("quit", "It needs a form");
  assert.deepEqual(site.hits.filter((h) => !h.startsWith("GET ")), []);
});

test("a tap on the picture is judged by what is really there, inside a frame too", async () => {
  site.hits.length = 0;
  await must("start", `${site.base}/framed`);
  const r = await ft("tap", "150,250");
  assert.ok(!r.ok, r.out);
  assert.match(r.out, /buys/);
  await must("quit", "It wants money");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("tapping the whole page can't press what is in its middle", async () => {
  site.hits.length = 0;
  await must("start", `${site.base}/middle`);
  for (const ref of ["f1e1", "body", "text=Buy now"]) assert.ok(!(await ft("tap", ref)).ok, ref);
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("a tap is judged by what it will hit, not by the block around it", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/block`);
  const block = await ft("tap", refOf(out, "Our story"));
  assert.ok(!block.ok, "a block with a Buy button in its middle");
  assert.match(block.out, /buys/);
  const frame = out.match(/iframe[^\n]*\[ref=([^\]]+)\]/);
  assert.ok(frame, out);
  assert.ok(!(await ft("tap", frame[1])).ok, "a frame as a whole");
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("a block taller than the screen, or with a hidden frame in its middle, is judged too", async () => {
  site.hits.length = 0;
  let out = await must("start", `${site.base}/tall`);
  assert.match((await ft("tap", refOf(out, "Tall story"))).out, /buys/);
  await must("quit", "Just looking");
  out = await must("start", `${site.base}/around`);
  assert.match((await ft("tap", refOf(out, "Quiet corner"))).out, /whole frame/);
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("a tap on the background is not judged by the words around it", async () => {
  await must("start", `${site.base}/store`);
  await must("tap", "20,700");
  await must("quit", "Just looking");
});

test("a tap is checked before it lands, not only after", async () => {
  await ft("start", `${site.base}/restless`); // may already say the page keeps jumping
  await new Promise((r) => setTimeout(r, 1500));
  assert.match((await ft("tap", "60,60")).out, /leaves the site|keeps sending/);
  assert.match((await ft("review")).out, /Finish the visit first/);
  await must("quit", "It kept jumping");
  assert.ok(!(await must("review")).includes("Tapped"), "nothing was tapped on the other site");
});

test("a link the server sends off the site brings the visit back", async () => {
  const out = await must("start", `${site.base}/bounce`);
  assert.match(await must("tap", refOf(out, "Our partners")), /leaves the site/);
  const back = await must("look");
  assert.match(back, /Bounce/);
  assert.ok(!back.includes("Split a bill"), "nothing from the other site is read");
  assert.ok(!(await ft("tap", refOf(back, "Buy now"))).ok, "a link that is really a button");
  assert.ok(!(await ft("key", "Enter")).ok, "Enter on a focused Pay button");
  assert.ok(!(await ft("key", "Space")).ok, "Space on a focused Pay button");
  await must("quit", "enough");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("a visit that is abandoned closes its browser", async () => {
  const own = mkdtempSync(join(tmpdir(), "first-try-left-"));
  const env = { FIRST_TRY_HOME: own, FIRST_TRY_ABANDONED_MS: "3000" };
  assert.ok((await ftWith(env, "start", `${site.base}/clean`)).ok);
  assert.ok((await ftWith(env, "look")).ok, "open while it is used");
  await new Promise((r) => setTimeout(r, 9000));
  assert.ok(!(await ftWith(env, "look")).ok, "closed once it is left alone");
  rmSync(own, { recursive: true, force: true });
});

test("without Chrome it says what to do", async () => {
  const r = await ftWith({ PLAYWRIGHT_MCP_EXECUTABLE_PATH: "/nonexistent/chrome" }, "start", `${site.base}/clean`);
  assert.ok(!r.ok);
  assert.match(r.out, /needs Google Chrome/);
});

test("private links are refused before any browser opens", async () => {
  const before = site.hits.length;
  const r = await ft("start", `${site.base}/shop?token=abc123`);
  assert.ok(!r.ok);
  assert.ok(!r.out.includes("abc123"));
  assert.equal(site.hits.length, before);
});
