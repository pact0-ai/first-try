// Real visits in a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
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
  assert.match(second.out, /to 127\.0\.0\.1, is still running/);
  assert.match(second.out, /If not, leave it alone/, "it may be somebody else's");
  assert.match(await must("look"), /Split a bill/);
  await must("quit", "enough");
});

test("a visit that is abandoned closes its browser, and still leaves a report with its recording", async () => {
  const own = mkdtempSync(join(tmpdir(), "first-try-left-"));
  const env = { FIRST_TRY_HOME: own, FIRST_TRY_ABANDONED_MS: "12000" };
  assert.ok((await ftWith(env, "start", `${site.base}/clean`)).ok);
  assert.ok((await ftWith(env, "look")).ok, "open while it is used");
  await new Promise((r) => setTimeout(r, 24000));
  assert.match((await ftWith(env, "look")).out, /^The browser is closed\. Finish with quit/m, "closed once it is left alone");
  assert.match((await ftWith(env, "quit", "I was away")).out, /Gave up/);
  const dir = join(own, readdirSync(own).find((d) => d.startsWith("127")));
  assert.match(readFileSync(join(dir, "report.html"), "utf8"), /<video[^>]+src="data:video\/webm;base64,.{1000}/);
  rmSync(own, { recursive: true, force: true });
});

test("if the video recorder is gone, it says so and setup brings it back", async () => {
  const own = mkdtempSync(join(tmpdir(), "first-try-cache-"));
  const env = { FIRST_TRY_CACHE: own, FIRST_TRY_HOME: join(own, "visits") };
  assert.match((await ftWith(env, "start", `${site.base}/clean`)).out, /First use/);
  assert.ok((await ftWith(env, "setup")).ok);
  assert.match((await ftWith(env)).out, /Ready to use/);
  rmSync(join(own, readdirSync(own).find((d) => /^\d/.test(d)), "browsers"), { recursive: true });
  assert.match((await ftWith(env)).out, /Not set up yet/);
  assert.ok((await ftWith(env, "setup")).ok);
  assert.ok((await ftWith(env, "start", `${site.base}/clean`)).ok, "and it records again");
  await ftWith(env, "quit", "Done looking");
  rmSync(own, { recursive: true, force: true });
});

test("without Chrome it says what to do", async () => {
  const r = await ftWith({ FIRST_TRY_CHROME: "/nonexistent/chrome" }, "start", `${site.base}/clean`);
  assert.ok(!r.ok);
  assert.match(r.out, /needs Google Chrome[\s\S]*FIRST_TRY_CHROME/);
});

// On a Mac, the system now and then refuses a Chrome that starts just as another one does.
test("a Chrome that closes as it starts is started once more", { skip: process.platform !== "darwin" }, async () => {
  const own = mkdtempSync(join(tmpdir(), "first-try-twice-"));
  const env = { FIRST_TRY_HOME: join(own, "visits"), FIRST_TRY_CHROME: join(own, "chrome") };
  const closes = (times) => {
    rmSync(join(own, "starts"), { force: true });
    writeFileSync(join(own, "chrome"), `#!/bin/sh\necho >> "${own}/starts"\n[ $(wc -l < "${own}/starts") -le ${times} ] && exit 1\nexec "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "$@"\n`, { mode: 0o755 });
    return ftWith(env, "start", `${site.base}/clean`);
  };
  assert.match((await closes(1)).out, /^Recording\./);
  assert.ok((await ftWith(env, "quit", "enough")).ok);
  const twice = await closes(2);
  assert.ok(!twice.ok);
  assert.equal(twice.out.trim(), "Chrome closed as it was starting, twice. Wait a minute, then start again.");
  rmSync(own, { recursive: true, force: true });
});

test("a Chrome that hangs as it starts is started once more", { skip: process.platform !== "darwin" }, async () => {
  const own = mkdtempSync(join(tmpdir(), "first-try-hang-"));
  const env = { FIRST_TRY_HOME: join(own, "visits"), FIRST_TRY_CHROME: join(own, "chrome"), FIRST_TRY_PATIENCE_MS: "12000" };
  writeFileSync(join(own, "chrome"), `#!/bin/sh\necho $$ >> "${own}/starts"\n[ $(wc -l < "${own}/starts") -le 1 ] && exec sleep 300\nexec "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "$@"\n`, { mode: 0o755 });
  const r = await ftWith(env, "start", `${site.base}/clean`);
  assert.match(r.out, /^Recording\./);
  assert.ok((await ftWith(env, "quit", "enough")).ok);
  const first = Number(readFileSync(join(own, "starts"), "utf8").split("\n")[0]);
  assert.throws(() => process.kill(first, 0), "the one that hung is gone");
  rmSync(own, { recursive: true, force: true });
});

test("a Chrome that may not use its own sandbox says what to do", { skip: process.platform === "win32" }, async () => {
  const own = mkdtempSync(join(tmpdir(), "first-try-root-"));
  writeFileSync(join(own, "chrome"), "#!/bin/sh\necho 'No usable sandbox!' >&2\nexit 1\n", { mode: 0o755 });
  const r = await ftWith({ FIRST_TRY_HOME: join(own, "visits"), FIRST_TRY_CHROME: join(own, "chrome") }, "start", `${site.base}/clean`);
  assert.match(r.out, /own sandbox can't start here.+Run this as a normal user\./);
  assert.deepEqual(readdirSync(join(own, "visits")), [], "and no empty folder is left");
  rmSync(own, { recursive: true, force: true });
});

test("private links are refused before any browser opens", async () => {
  const before = site.hits.length;
  const r = await ft("start", `${site.base}/shop?token=abc123`);
  assert.ok(!r.ok);
  assert.ok(!r.out.includes("abc123"));
  assert.equal(site.hits.length, before);
});
