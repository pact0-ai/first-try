// Real visits in a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ft, lastVisit, must, outcome, refOf, site } from "./helpers.mjs";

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

test("a button that does nothing is the page's fault, also right after a link that left the site", async () => {
  const out = await must("start", `${site.base}/knots`);
  await must("tap", refOf(out, "Rope from our supplier"));
  await must("tap", refOf(await must("look"), "Next step"));
  await must("stuck", "Step 2", "Next step does nothing");
  assert.match(await must("quit", "I can only read step 1"), /^Gave up/);
  assert.match(outcome(), /It gave up\. I can only read step 1/);
});

test("no form is ever sent, not even by the page's own script", async () => {
  const out = await must("start", `${site.base}/form`);
  assert.ok(!(await ft("tap", refOf(out, "Go"))).ok, "the submit button is refused");
  assert.ok(!(await ft("type", refOf(out, "Email"), "a@b.c")).ok, "an email field is refused");
  await must("type", refOf(out, "Nickname"), "robin");
  assert.ok(!(await ft("key", "Enter")).ok, "Enter in a form is refused");
  // One is stopped at the network, the other in the page already.
  for (const name of ["Carry on", "Continue"]) {
    assert.match(await must("tap", refOf(out, name)), /tried to send a form/, name);
    assert.match(await must("look"), /Join the club/, "still on the page");
  }
  assert.match(await must("quit", "Joining needs a form"), /never goes further/, "the tool's own rule is not the page's fault");
  assert.match(outcome(), /It stopped on purpose\. The page tried to send a form\. This visit held it back\. Joining needs a form/);
  assert.deepEqual(site.hits.filter((h) => !h.startsWith("GET ")), []);
});

test("the report says which rule stopped the visit, and blames no rule when the visitor just left", async () => {
  const out = await must("start", `${site.base}/form`, "--no-forms");
  assert.ok(!(await ft("tap", refOf(out, "Go"))).ok);
  await must("quit", "I don't join clubs");
  assert.match(outcome(), /It stopped on purpose\. It didn’t tap “Go”\. That sends a form\. I don&#39;t join clubs/);
  await must("start", `${site.base}/shop`);
  assert.match((await ft("key", "Meta+k")).out, /Only single keys/);
  await must("quit", "I can't find the search");
  assert.match(outcome(), /It gave up\. I can&#39;t find the search/, "a key it doesn't know is no rule");
});

test("who looks around after being put back gives up because of the page, who only gets rid of a box does not", async () => {
  await must("start", `${site.base}/tabs`);
  await must("tap", refOf(await must("look"), "Another site"));
  await must("scroll");
  await must("stuck", "Find out what it costs", "There is no price anywhere");
  await must("quit", "I can't find the price");
  assert.match(outcome(), /It gave up\. I can&#39;t find the price/);
  await must("start", `${site.base}/contact`);
  await must("tap", refOf(await must("look"), "Our tabs"));
  await must("tap", refOf(await must("look"), "Another site"));
  await must("back");
  await must("quit", "It never says when you are open");
  assert.match(outcome(), /It gave up\. It never says when you are open/);
  await must("start", `${site.base}/contact`);
  await must("tap", refOf(await must("look"), "Write to us"));
  await must("scroll");
  await must("quit", "Nothing says what it costs");
  assert.match(outcome(), /It gave up\. Nothing says what it costs/);
  await must("start", `${site.base}/fineprint`);
  await must("tap", refOf(await must("look"), "Bigger board"));
  assert.ok(!(await ft("box", "ok")).ok);
  await must("box", "cancel");
  await must("quit", "I can't go on without it");
  assert.match(outcome(), /It stopped on purpose/);
});

test("a link that opens a new tab is followed, and one that leaves the site is not", async () => {
  await must("start", `${site.base}/tabs`);
  assert.match(await must("tap", refOf(await must("look"), "Another site")), /leaves the site/);
  const still = await must("look");
  assert.match(still, /Open the calculator/, "still on the page");
  assert.ok(!still.includes("leaves the site"), "said once");
  await must("quit", "It sent me to another site");
  assert.match(outcome(), /It stopped on purpose\. The page led to another site\. This visit stays on the site it was given\./);
  await must("start", `${site.base}/tabs`);
  await must("tap", refOf(await must("look"), "Open the calculator"));
  assert.match(await must("look"), /Split a bill/);
  await must("done", "The calculator opened");
});

test("going back out of the site is told as that, and the last thing done decides why a visit ended", async () => {
  const out = await must("start", `${site.base}/notes`);
  assert.ok(!(await ft("tap", refOf(out, "Subscribe"))).ok);
  await must("think", "I would need to join for that");
  await must("tap", refOf(out, "Shopping"));
  const back = await must("back");
  assert.match(back, /Going back leaves the site/);
  assert.ok(!back.includes("not a problem"), "in an app, Back that leaves it may well be one");
  assert.match(await must("look"), /Milk and bread/, "still on the page, with the note open");
  await must("stuck", "Back closes the note", "Back threw me out");
  await must("quit", "Back threw me out of the app");
  assert.match(outcome(), /It gave up\. Back threw me out of the app/, "not the button it was kept from earlier");
  assert.match(await must("review"), /Going back would leave the site/);
});
