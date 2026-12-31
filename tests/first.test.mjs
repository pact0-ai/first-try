// How a visit begins: a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { ft, ftWith, lastVisit, must, site } from "./helpers.mjs";

test("the recording shows what the page does the first time", async () => {
  assert.match(await must("start", `${site.base}/first`), /How to play/);
  assert.match(await must("look"), /How to play/, "and it stays on that first visit");
  await must("quit", "Just looking");
});

test("the visit has a browser of its own, whatever the person has set for theirs", async () => {
  const theirs = mkdtempSync(join(tmpdir(), "first-try-")), cache = join(homedir(), ".cache", "first-try");
  mkdirSync(join(theirs, ".playwright"));
  writeFileSync(join(theirs, ".playwright", "cli.config.json"), JSON.stringify({ browser: { contextOptions: { userAgent: "My own browser" } } }));
  const sockets = { FIRST_TRY_CACHE: process.env.FIRST_TRY_CACHE ?? cache, PWTEST_SOCKETS_DIR: process.env.PWTEST_SOCKETS_DIR ?? join(cache, "s") };
  for (const env of [{ HOME: theirs, USERPROFILE: theirs, ...sockets }, { PLAYWRIGHT_MCP_USER_AGENT: "My own browser" }]) {
    const { ok, out } = await ftWith(env, "start", `${site.base}/whoami`);
    await ftWith(env, "quit", "Just looking");
    assert.ok(ok, out);
    assert.match(out, /Who am I[\s\S]*Chrome/);
    assert.doesNotMatch(out, /My own browser/, Object.keys(env)[0]);
  }
  rmSync(theirs, { recursive: true, force: true });
});

test("a link that leads to another address is visited there", async () => {
  assert.match(await must("start", `${site.base}/away`), /Address: http:\/\/localhost:\d+\/clean[\s\S]*Split a bill/);
  await must("quit", "Just looking");
});

test("a form that sends itself as the page opens doesn't get out", async () => {
  site.hits.length = 0;
  assert.match(await must("start", `${site.base}/selfsend`), /Selfsend/);
  await must("quit", "Just looking");
  assert.deepEqual(site.hits.filter((h) => !h.startsWith("GET ")), []);
});

test("a page that doesn't open says so, and leaves the last visit alone", async () => {
  await must("start", `${site.base}/clean`);
  await must("quit", "Just looking");
  const last = lastVisit();
  assert.match((await ft("start", "http://127.0.0.1:1/shop")).out, /^That page didn't open\. Is it running\? \(net::\w+\)$/m);
  assert.equal(lastVisit().dir, last.dir, "no empty folder is left");
  for (const step of [["look"], ["think", "Hm"], ["scroll"], ["back"]]) assert.match((await ft(...step)).out, /^This visit is finished\. Begin with: start <link>$/m, step[0]);
  assert.deepEqual(lastVisit().visit, last.visit);
});
