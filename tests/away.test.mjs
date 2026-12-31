// Real visits in a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ft, must, outcome, refOf, site } from "./helpers.mjs";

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
  site.hits.length = 0;
  const seen = [(await ft("start", `${site.base}/restless`)).out];
  for (let i = 0; i < 4; i++) seen.push((await ft("look")).out);
  for (const out of seen) assert.ok(!out.includes("Split a bill"), out);
  await must("quit", "It kept jumping");
});

test("a tap is checked before it lands, not only after", async () => {
  site.hits.length = 0;
  await ft("start", `${site.base}/restless`); // may already say the page keeps jumping
  await new Promise((r) => setTimeout(r, 1500));
  assert.match((await ft("tap", "60,60")).out, /leaves the site|keeps sending/);
  assert.match((await ft("review")).out, /Finish the visit first/);
  await must("quit", "It kept jumping");
  assert.ok(!(await must("review")).includes("Tapped"), "nothing was tapped on the other site");
});

test("back still leads to the page before, also after the visit was sent off the site", async () => {
  const out = await must("start", `${site.base}/porch`);
  await must("tap", refOf(out, "Around town"));
  assert.match(await must("tap", refOf(await must("look"), "Our partners")), /leaves the site/);
  assert.match(await must("back"), /^Back\./);
  assert.match(await must("look"), /heading "Porch"/);
  assert.match(await must("back"), /Going back leaves the site/);
  await must("quit", "enough");
});

test("a page that leaves by itself is not the doing of the tap that opened the next one", async () => {
  const out = await must("start", `${site.base}/square`);
  const said = await must("tap", refOf(out, "Bird quiz"));
  assert.match(said, /by itself[\s\S]*Now on \S+\/birds/);
  assert.ok(!said.includes("back where you were"), said);
  assert.match(await must("look"), /Nightingale/);
  await must("quit", "The quiz has one question");
  assert.match(outcome(), /It gave up\. The quiz has one question/);
});

test("a page that sends its visitors on by script is where the visit stays", async () => {
  const out = await must("start", `${site.base}/square`);
  const said = await must("tap", refOf(out, "Our shop"));
  assert.match(said, /leaves the site[\s\S]*Now on \S+\/out/);
  assert.ok(!said.includes("back where you were"), said);
  await must("quit", "The shop is on another site");
  assert.match(outcome(), /It stopped on purpose\. The page led to another site\./);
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
