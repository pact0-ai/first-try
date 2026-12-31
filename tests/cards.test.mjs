// Real visits in a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ft, must, refOf, site } from "./helpers.mjs";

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

test("in an app that React draws, a card is judged by itself and not by the whole page", async () => {
  await must("start", `${site.base}/react`);
  assert.match(await must("tap", "100,150"), /^Tapped/);
  assert.match(await must("look"), /It is a fox/);
  await must("tap", "100,350");
  assert.match(await must("look"), /You drew a dot/);
  await must("done", "It works");
});

test("a dialog that React draws, and one tab of several, are judged by themselves too", async () => {
  await must("start", `${site.base}/portal`);
  await must("tap", refOf(await must("look"), "New ladder"));
  await must("tap", "50,150");
  assert.match(await must("look"), /An easy one/);
  await must("tap", refOf(await must("look"), "Dates"));
  assert.match(await must("look"), /Tuesdays at six/);
  assert.match((await ft("tap", refOf(await must("look"), "Log in"))).out, /buys/);
  await must("done", "It works");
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
