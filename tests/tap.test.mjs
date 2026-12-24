// Real visits in a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { ft, must, refOf, site } from "./helpers.mjs";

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

test("a sealed part, or a button with two labels, is judged by every word on it", async () => {
  site.hits.length = 0;
  await must("start", `${site.base}/sealed`);
  assert.match((await ft("tap", "100,50")).out, /buys/, "sealed");
  assert.match((await ft("tap", "100,150")).out, /buys/, "two labels");
  assert.match((await ft("tap", "100,250")).out, /can't see into/, "sealed by the server");
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("a button with a picture instead of words is judged by what the picture says", async () => {
  site.hits.length = 0;
  await must("start", `${site.base}/pictures`);
  for (const spot of ["150,50", "150,150", "150,250"]) assert.match((await ft("tap", spot)).out, /buys/, spot);
  await must("quit", "Just looking");
  await must("start", `${site.base}/nested`);
  for (const spot of ["150,50", "150,150"]) assert.match((await ft("tap", spot)).out, /buys/, `${spot}, parts inside parts`);
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("a whole card that works as a button is judged by all its words", async () => {
  site.hits.length = 0;
  await must("start", `${site.base}/cards`);
  for (const spot of ["200,120", "200,270", "200,350", "200,450"]) assert.match((await ft("tap", spot)).out, /buys/, spot);
  await must("quit", "Just looking");
  await must("start", `${site.base}/plans`);
  for (const spot of ["50,20", "50,200", "50,300", "50,400"]) assert.match((await ft("tap", spot)).out, /buys/, `plans ${spot}`);
  await must("quit", "Just looking");
  const out = await must("start", `${site.base}/last`);
  assert.match((await ft("tap", "50,50")).out, /can't see into/, "a sealed part inside a card");
  for (const spot of ["50,130", "50,250"]) assert.match((await ft("tap", spot)).out, /buys/, `last ${spot}`);
  assert.match((await ft("type", refOf(out, "Contact"), "me")).out, /personal/, "a mail field known only by its name in the code");
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("a tap on the background is not judged by the words around it", async () => {
  await must("start", `${site.base}/store`);
  await must("tap", "20,700");
  await must("quit", "Just looking");
  await must("start", `${site.base}/app`);
  await must("tap", "900,600");
  assert.match((await ft("tap", "20,220")).out, /buys/, "the edge of a box that works as a button");
  await must("quit", "Just looking");
});
