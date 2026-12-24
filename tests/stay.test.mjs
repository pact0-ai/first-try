// Real visits in a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ft, lastVisit, must, refOf, site } from "./helpers.mjs";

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
