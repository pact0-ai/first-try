// What every visit test needs: its own folder, its own browser and the local test pages.
import { after, afterEach, before } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { serve } from "./pages/server.mjs";

const run = promisify(execFile);
const TOOL = fileURLToPath(new URL("../skills/first-try/first-try.mjs", import.meta.url));
export const home = mkdtempSync(join(tmpdir(), "first-try-"));
export let site;

export const ft = (...args) => ftWith({}, ...args);
export const ftWith = async (env, ...args) => {
  try {
    const { stdout } = await run(process.execPath, [TOOL, ...args], { env: { ...process.env, FIRST_TRY_HOME: home, FIRST_TRY_NO_OPEN: "1", ...env } });
    return { ok: true, out: stdout };
  } catch (e) {
    return { ok: false, out: `${e.stdout}${e.stderr}` };
  }
};
export const must = async (...args) => {
  const r = await ft(...args);
  assert.ok(r.ok, `${args[0]}: ${r.out}`);
  return r.out;
};
export const refOf = (out, name) => {
  const line = out.split("\n").find((l) => l.includes(`"${name}"`));
  assert.ok(line, `no "${name}" in:\n${out}`);
  return line.match(/\[ref=([^\]]+)\]/)[1];
};
export const lastVisit = () => {
  const dir = join(home, readdirSync(home).filter((d) => d.startsWith("127")).sort().at(-1));
  return { dir, visit: JSON.parse(readFileSync(join(dir, "visit.json"), "utf8")) };
};

/** The first lines of the last report. */
export const outcome = () => readFileSync(join(lastVisit().dir, "report.html"), "utf8").match(/<h1>[\s\S]*?<p class="soft">/)[0];

before(async () => { site = await serve(); await must("setup"); });
// A test that fails in the middle of a visit must not make the next one fail as well.
afterEach(async () => { await ft("quit", "The test is over"); });
after(() => { site.server.close(); site.server.closeAllConnections(); rmSync(home, { recursive: true, force: true }); });
