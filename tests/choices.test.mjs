// Real visits in a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ft, must, refOf, site } from "./helpers.mjs";

test("on this computer, a form that only asks you to choose goes on to the next page", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/choose`);
  for (const [name, why] of [["Go on", "it has a field to type in"], ["Continue", "it posts"], ["Start", "it asks nothing"]]) assert.match((await ft("tap", refOf(out, name))).out, /sends a form/, why);
  await must("tap", refOf(out, "Lemon"));
  assert.match(await must("tap", refOf(out, "Next")), /Now on .+clean/);
  await must("done", "The next page opened");
  assert.ok(site.hits.includes("GET /clean?cake=lemon"));
  assert.ok(!site.hits.includes("POST /sent"));
});

test("a form from another site, shown inside a page on this computer, is not sent", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/borrowed`);
  await must("tap", refOf(out, "Lemon"));
  assert.match((await ft("tap", refOf(out, "Next"))).out, /sends a form/);
  await must("quit", "Not its own form");
  assert.ok(!site.hits.includes("GET /clean?cake=lemon"));
});
