// Real visits in a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ft, ftWith, lastVisit, must, site } from "./helpers.mjs";

test("a page that stops answering as the visit begins can still be left, and the next visit starts", async () => {
  const out = await ft("start", `${site.base}/once`);
  assert.ok(!out.ok);
  assert.match(await must("quit", "It stopped answering"), /Gave up/);
  await must("start", `${site.base}/clean`);
  await must("quit", "enough");
});

test("deleting an old visit doesn't stop the next one", async () => {
  await must("start", `${site.base}/clean`);
  await must("quit", "enough");
  rmSync(lastVisit().dir, { recursive: true });
  assert.match((await ft("review")).out, /^\s*No visit/);
  await must("start", `${site.base}/clean`);
  await must("quit", "enough");
});

test("deleting a visit that is still running closes its browser", async () => {
  const own = mkdtempSync(join(tmpdir(), "first-try-gone-"));
  const env = { FIRST_TRY_HOME: own, FIRST_TRY_ABANDONED_MS: "20000" };
  assert.ok((await ftWith(env, "start", `${site.base}/alive`)).ok);
  rmSync(join(own, readdirSync(own).find((d) => d.startsWith("127"))), { recursive: true });
  // The page calls home twice a second for as long as it is open.
  const beats = () => site.hits.filter((h) => h === "GET /beat").length;
  let [before, now] = [-1, beats()];
  for (let i = 0; i < 20 && now !== before; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    [before, now] = [now, beats()];
  }
  assert.ok(now > 0, "the page was open");
  assert.equal(now, before, "and it is closed now");
  rmSync(own, { recursive: true, force: true });
});
