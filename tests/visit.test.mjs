// Real visits in a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { lastVisit, must, refOf, site } from "./helpers.mjs";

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
