// The report is one file, and people send it on. Here it is only written, so this needs no browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildReport } from "../skills/first-try/report.mjs";

test("a report says what made it, and is true for someone it was sent to", () => {
  const dir = mkdtempSync(join(tmpdir(), "first-try-report-"));
  try {
    const visit = { link: "https://shop.example/", goal: "Order a cake", startedAt: "2026-12-31T04:00:00.000Z", stuck: [], steps: [{ at: 0, what: "Opened shop.example" }], ending: { gotThere: true, why: "It is ordered" } };
    const html = readFileSync(buildReport(dir, visit), "utf8");
    assert.match(html, /<a href="https:\/\/github\.com\/pact0-ai\/first-try">First Try<\/a>/);
    assert.doesNotMatch(html, /An AI on your own computer|only on your computer/, "the reader may not be the one who ran it");
    assert.match(html, /It isn't a person, and it can be wrong/);
    // Nothing is fetched when it is opened: a link is the only address in it.
    assert.deepEqual(html.match(/(?:src|href)="http[^"]*"/g), ['href="https://github.com/pact0-ai/first-try"']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
