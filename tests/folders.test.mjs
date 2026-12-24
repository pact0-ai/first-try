// AI apps give each helper its own temporary folder, sometimes deep inside the project.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ftWith, must, site } from "./helpers.mjs";

const deep = (name) => {
  const top = mkdtempSync(join(tmpdir(), "first-try-deep-"));
  const dir = join(top, "a-project-with-a-rather-long-name", "and-a-long-folder-inside-it", name);
  mkdirSync(dir, { recursive: true });
  return { top, dir };
};

test("a visit begins under a long temporary folder and goes on from another one", async () => {
  const [one, two] = [deep("one"), deep("two")];
  const begun = await ftWith({ TMPDIR: one.dir }, "start", `${site.base}/clean`);
  assert.ok(begun.ok, begun.out);
  const seen = await ftWith({ TMPDIR: two.dir }, "look");
  assert.ok(seen.ok, seen.out);
  await must("quit", "enough");
  for (const { top } of [one, two]) rmSync(top, { recursive: true });
});

test("a browser that can't start says why", async () => {
  const { top, dir } = deep("sockets");
  const out = await ftWith({ PWTEST_SOCKETS_DIR: dir }, "start", `${site.base}/clean`);
  assert.ok(!out.ok);
  assert.match(out.out, /^Socket directory path is too long .+ shorter location\.$/m);
  rmSync(top, { recursive: true });
});
