// Some AI apps run commands in a sandbox, where no browser can open. The tool says what to do.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ftWith, must, site } from "./helpers.mjs";

const SAY = /a browser can't open[\s\S]*outside the sandbox[\s\S]*Ask the person once[\s\S]*node \S*first-try\.mjs/;
const IN_CODEX = { CODEX_SANDBOX: "seatbelt", CODEX_SANDBOX_NETWORK_DISABLED: "1" };

test("in Codex's sandbox it asks to run outside, in the overview too, and starts nothing", async () => {
  const start = await ftWith(IN_CODEX, "start", `${site.base}/clean`);
  assert.ok(!start.ok);
  assert.match(start.out, SAY);
  assert.match((await ftWith(IN_CODEX)).out, SAY);
});

test("a step in the sandbox does not end a visit that runs outside it", async () => {
  await must("start", `${site.base}/clean`);
  assert.match((await ftWith(IN_CODEX, "look")).out, SAY);
  assert.match(await must("look"), /Split a bill/);
  await must("quit", "enough");
});

test("a command Codex runs outside its sandbox works: it still carries the network marker", async () => {
  const approved = { CODEX_SANDBOX_NETWORK_DISABLED: "1" };
  assert.doesNotMatch((await ftWith(approved)).out, /sandbox/);
  assert.ok((await ftWith(approved, "start", `${site.base}/clean`)).ok);
  assert.ok((await ftWith(approved, "quit", "enough")).ok);
});

test("a folder it may not write to is named, with the same advice and no system error", async () => {
  const locked = mkdtempSync(join(tmpdir(), "first-try-locked-"));
  chmodSync(locked, 0o555);
  const { ok, out } = await ftWith({ FIRST_TRY_HOME: join(locked, "visits") }, "start", `${site.base}/clean`);
  chmodSync(locked, 0o755);
  rmSync(locked, { recursive: true, force: true });
  assert.ok(!ok);
  assert.match(out, SAY);
  assert.match(out, /May not use \S*first-try-locked-/);
  assert.doesNotMatch(out, /node:fs|at Object/);
});
