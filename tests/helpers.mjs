// What every visit test needs: its own folder, its own browser and the local test pages.
import { after, before } from "node:test";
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

before(async () => { site = await serve(); await must("setup"); });
after(async () => { await ft("quit", "The tests are over"); site.server.close(); site.server.closeAllConnections(); rmSync(home, { recursive: true, force: true }); });
