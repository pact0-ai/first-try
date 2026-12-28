// Real visits in a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ft, home, must, refOf, site } from "./helpers.mjs";

// The browser driver reads anything that begins with a dash as one of its own options, and --filename is one that writes a file.
test("words from a page never become an option of the browser driver", async () => {
  const out = await must("start", `${site.base}/clean`);
  const file = join(home, "made-by-a-page");
  const marked = await ft("stuck", "A price", "Nothing came", `--filename=${file}`);
  assert.ok(!marked.ok);
  assert.match(marked.out, /Use a ref from look/);
  assert.ok(!existsSync(file));
  const field = out.match(/textbox "Total" \[ref=([^\]]+)\]/)[1];
  for (const words of ["--submit", "-- 84", "-s=other", "--"]) {
    await must("type", field, words);
    const line = (await must("look")).split("\n").find((l) => l.includes('textbox "Total"'));
    assert.ok(line.includes(words), line);
  }
  await must("quit", "Just looking");
});

test("an answer in a box can begin with dashes too", async () => {
  const out = await must("start", `${site.base}/boxes`);
  await must("tap", refOf(out, "New project"));
  await must("box", "ok", "--dry-run");
  assert.match(await must("look"), /Made --dry-run/);
  await must("quit", "Just looking");
});
