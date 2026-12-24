// Real visits in a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ft, ftWith, must, site } from "./helpers.mjs";

test("one visit has at most three stuck moments, and a finished one is closed", async () => {
  await must("start", `${site.base}/shop`);
  for (const n of [1, 2, 3]) await must("stuck", "a", `b${n}`);
  assert.ok(!(await ft("stuck", "a", "b4")).ok);
  await must("quit", "enough");
  assert.ok(!(await ft("done", "again")).ok);
});

test("a second visit can't cut off one that is running", async () => {
  await must("start", `${site.base}/clean`);
  const second = await ft("start", `${site.base}/shop`);
  assert.ok(!second.ok);
  assert.match(second.out, /still running/);
  assert.match(await must("look"), /Split a bill/);
  await must("quit", "enough");
});

test("a visit that is abandoned closes its browser", async () => {
  const own = mkdtempSync(join(tmpdir(), "first-try-left-"));
  const env = { FIRST_TRY_HOME: own, FIRST_TRY_ABANDONED_MS: "12000" };
  assert.ok((await ftWith(env, "start", `${site.base}/clean`)).ok);
  assert.ok((await ftWith(env, "look")).ok, "open while it is used");
  await new Promise((r) => setTimeout(r, 24000));
  assert.ok(!(await ftWith(env, "look")).ok, "closed once it is left alone");
  rmSync(own, { recursive: true, force: true });
});

test("without Chrome it says what to do", async () => {
  const r = await ftWith({ PLAYWRIGHT_MCP_EXECUTABLE_PATH: "/nonexistent/chrome" }, "start", `${site.base}/clean`);
  assert.ok(!r.ok);
  assert.match(r.out, /needs Google Chrome/);
});

test("private links are refused before any browser opens", async () => {
  const before = site.hits.length;
  const r = await ft("start", `${site.base}/shop?token=abc123`);
  assert.ok(!r.ok);
  assert.ok(!r.out.includes("abc123"));
  assert.equal(site.hits.length, before);
});
