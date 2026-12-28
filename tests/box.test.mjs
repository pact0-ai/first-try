// Real visits in a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ft, lastVisit, must, refOf, site } from "./helpers.mjs";

const steps = () => lastVisit().visit.steps.map((x) => x.what);

test("a page that asks for a name in a box gets one, and the report says what the box said", async () => {
  const out = await must("start", `${site.base}/boxes`);
  const asked = await must("tap", refOf(out, "New project"));
  assert.match(asked, /Enter a name for the project:/);
  assert.match(asked, /box ok "/);
  assert.match(asked, /box cancel/);
  assert.match((await ft("look")).out, /Enter a name for the project:/, "the page waits until the box is answered");
  assert.ok(!(await ft("box", "ok")).ok, "a box that asks for text needs some");
  await must("box", "ok", "Two tasks");
  assert.match(await must("look"), /Made Two tasks/);
  await must("done", "I made a project");
  assert.ok(steps().some((x) => x.includes("Enter a name for the project:")), steps().join("\n"));
  assert.equal(steps().filter((x) => x.includes("Enter a name for the project:")).length, 1, "said once");
  assert.ok(steps().some((x) => x.includes("Two tasks")));
  assert.match(readFileSync(join(lastVisit().dir, "report.html"), "utf8"), /Enter a name for the project:/);
});

test("a yes or no box, and one that only says something", async () => {
  const out = await must("start", `${site.base}/boxes`);
  await must("tap", refOf(out, "Start over"));
  await must("box", "cancel");
  assert.match(await must("look"), /Kept/);
  await must("tap", refOf(out, "Start over"));
  await must("box", "ok");
  assert.match(await must("look"), /Empty now/);
  assert.match(await must("tap", refOf(out, "Save")), /Saved on this computer/);
  await must("box", "ok");
  assert.match(await must("look"), /After the note/);
  assert.match((await ft("box", "ok")).out, /No box is open/);
  await must("quit", "Just looking");
});

test("a box is judged like a button or a field", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/boxes`);
  await must("tap", refOf(out, "Bigger board"));
  assert.match((await ft("box", "ok")).out, /buys/);
  await must("box", "cancel");
  await must("tap", refOf(out, "News"));
  assert.match((await ft("box", "ok", "me@example.org")).out, /personal/);
  await must("box", "cancel");
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"));
  assert.ok(!JSON.stringify(lastVisit().visit).includes("me@example.org"), "what was held back is not written down");
});

test("a page that greets with a box can be visited, and a visit can be left while one is open", async () => {
  const out = await must("start", `${site.base}/greets`);
  assert.match(out, /Recording/);
  assert.match(out, /Welcome! We use cookies\./);
  await must("box", "ok");
  assert.match(await must("look"), /Open from 8 to 15/);
  await must("done", "I saw the hours");
  const again = await must("start", `${site.base}/boxes`);
  await must("tap", refOf(again, "New project"));
  assert.match(await must("quit", "I didn't want to name anything"), /Gave up/);
  await must("start", `${site.base}/clean`);
  await must("quit", "Just looking");
});
