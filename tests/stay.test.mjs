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
