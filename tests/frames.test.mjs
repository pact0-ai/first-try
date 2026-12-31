// Real visits in a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { ft, must, refOf, site } from "./helpers.mjs";

test("a form inside a frame is not sent either", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/embedded`, "--no-forms");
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

test("a block taller than the screen, or with a hidden frame in its middle, is judged too", async () => {
  site.hits.length = 0;
  let out = await must("start", `${site.base}/tall`);
  assert.match((await ft("tap", refOf(out, "Tall story"))).out, /buys/);
  await must("quit", "Just looking");
  out = await must("start", `${site.base}/around`);
  assert.match((await ft("tap", refOf(out, "Quiet corner"))).out, /buys/, "seen inside the frame");
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("the spot that was judged is the spot that is pressed", async () => {
  site.hits.length = 0;
  let out = await must("start", `${site.base}/deep`);
  assert.ok(!(await ft("tap", refOf(out, "Long shelf"))).ok, "a long block in a small frame");
  await must("quit", "Just looking");
  out = await must("start", `${site.base}/wrapped`);
  assert.match(await must("tap", refOf(out, "Read the whole long story of our mugs and the town")), /#more/, "a link over two lines is pressed where it shows");
  await must("quit", "Just looking");
  await must("start", `${site.base}/swap`);
  assert.ok(!(await ft("tap", "200,100")).ok, "a button that appears under the pointer");
  await must("quit", "Just looking");
  await must("start", `${site.base}/parts`);
  assert.match((await ft("tap", "100,50")).out, /buys/, "a button built from parts");
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"), site.hits.join("\n"));
});

test("a frame from another site is judged like the rest of the page", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/elsewhere`);
  assert.match((await ft("tap", "200,110")).out, /buys/, "by its spot");
  assert.match((await ft("tap", refOf(out, "Buy now"))).out, /buys/, "by its ref");
  await must("tap", "200,210");
  await must("tap", refOf(await must("look"), "Wave"));
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"));
  assert.equal(site.hits.filter((h) => h === "GET /waved").length, 2, "ordinary buttons still work");
});
