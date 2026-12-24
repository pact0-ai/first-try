import { test } from "node:test";
import assert from "node:assert/strict";
import { onScreen } from "../skills/first-try/screen.mjs";

const PAGE = `- generic [active] [ref=e1] [box=0,0,1280,3000]:
  - link "Skip to content" [ref=e2] [box=8,-100,158,37]:
    - /url: "#main"
  - heading "Top" [level=1] [ref=e3] [box=40,40,400,60]
  - link "Half visible" [ref=e4] [cursor=pointer] [box=40,780,100,44]:
    - /url: /half
  - generic [ref=e5] [box=0,900,1280,500]:
    - heading "Below" [ref=e6] [box=40,920,400,60]
    - text: far down
  - contentinfo [ref=e7] [box=0,700,1280,60]: Fixed footer`;

test("only what is on screen is shown, with its children", () => {
  const out = onScreen(PAGE, 1280, 800);
  for (const seen of ["Top", "Half visible", "/half", "Fixed footer"]) assert.ok(out.includes(seen), seen);
  for (const hidden of ["Skip to content", "#main", "Below", "far down", "box="]) assert.ok(!out.includes(hidden), hidden);
});

test("refs survive, because the visitor needs them to tap", () => assert.match(onScreen(PAGE, 1280, 800), /Half visible" \[ref=e4\]/));
