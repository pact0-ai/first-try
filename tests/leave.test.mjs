// Real visits in a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { ft, ftWith, home, lastVisit, must, outcome, site } from "./helpers.mjs";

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

/** Kills the page's own process, as the system does with a page that takes too much memory. */
const crash = () => {
  const cache = process.env.FIRST_TRY_CACHE || join(homedir(), ".cache", "first-try"), root = join(cache, readdirSync(cache).filter((d) => /^\d/.test(d)).sort().at(-1));
  const session = `-s=first-try-${createHash("sha256").update(home).digest("hex").slice(0, 8)}`;
  const code = "async page => { const direct = await page.context().newCDPSession(page); direct.send('Page.crash').catch(() => {}); await new Promise((r) => setTimeout(r, 500)); }";
  return promisify(execFile)(process.execPath, [join(root, "node_modules/@playwright/cli/playwright-cli.js"), session, "--raw", "run-code", code], { cwd: home, env: { ...process.env, PWTEST_SOCKETS_DIR: join(homedir(), ".cache", "first-try", "s") } });
};

test("a page that crashes is told as that, and can be marked", async () => {
  await must("start", `${site.base}/shop`);
  await crash();
  const next = await ft("look");
  assert.ok(!next.ok);
  assert.match(next.out, /page is gone\. It crashed, closed itself or never opened\./);
  assert.ok(!next.out.includes("leaves the site"));
  assert.match(await must("stuck", "To order a cake", "The page went black"), /no picture/);
  await must("quit", "It crashed");
  assert.ok(!(await must("review")).includes("stuck-1.png"), "no picture is named that isn't there");
  assert.match(outcome(), /got stuck once[\s\S]*It gave up\. It crashed/);
  const { dir, visit } = lastVisit();
  assert.deepEqual(visit.steps.map((x) => x.what), ["Opened 127.0.0.1", "The page is gone. It crashed, closed itself or never opened.", "Got stuck: The page went black", "It crashed"]);
  assert.match(readFileSync(join(dir, "report.html"), "utf8"), /<video[^>]+src="data:video\/webm;base64,.{1000}/, "the recording up to then is there");
});
