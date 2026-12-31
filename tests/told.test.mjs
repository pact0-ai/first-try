// What the tool says and writes down is what happened. A real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ft, ftWith, lastVisit, must, outcome, refOf, site } from "./helpers.mjs";

const steps = () => lastVisit().visit.steps.map((x) => x.what);

test("a link that is broken is told as that, and shows what the browser shows", async () => {
  let out = await must("start", `${site.base}/broken`);
  for (const name of ["Read the guide", "Open the forum", "See the status"]) {
    const said = await must("tap", refOf(out, name));
    assert.match(said, /That page didn't open/, name);
    assert.ok(!said.includes("leaves the site"), said);
    assert.match(await must("look"), /127\.0\.0\.1[\s\S]*(ERR_|HTTP ERROR)/, name);
    await must("back");
    out = await must("look");
  }
  await must("quit", "The guide link is broken");
  assert.match(outcome(), /It gave up\. The guide link is broken/);
  assert.equal(steps().filter((x) => x === "The page it led to didn’t open").length, 3, steps().join("\n"));
});

test("going back to a page that no longer answers is told as that", async () => {
  const out = await must("start", `${site.base}/spent`);
  await must("tap", refOf(out, "Tip calculator"));
  assert.match(await must("back"), /That page didn't open/);
  await must("quit", "The first page is gone");
});

test("going back works on a page with frames too, and out of one whose frame keeps moving on", async () => {
  await must("tap", refOf(await must("start", `${site.base}/handbook`), "Money"));
  assert.match(await must("look"), /Split a bill/);
  assert.match(await must("back"), /^Back\. Use look\./);
  assert.match(await must("look"), /Which bird sings/);
  await must("quit", "Just looking");
  await must("tap", refOf(await must("start", `${site.base}/lobby`), "Book a table"));
  await must("wait", "2");
  await must("back");
  await must("wait", "2");
  await must("back");
  assert.match(await must("look"), /heading "Lobby"/);
  await must("quit", "Just looking");
});

test("the wait for the first page is told, and a page that never answers is told as that", async () => {
  assert.match(await must("start", `${site.base}/asleep`), /The page took 6 s to open the first time\./);
  await must("done", "It is awake");
  assert.ok(steps().includes("The page took 6 s to open the first time"), steps().join("\n"));
  const { ok, out } = await ftWith({ FIRST_TRY_PATIENCE_MS: "12000" }, "start", `${site.base}/never`);
  assert.ok(!ok && /didn't answer[\s\S]*start again/.test(out) && !/look|quit/.test(out), out);
});

test("what the browser would ask a person about is told, and what the visit reopens is not called untouched", async () => {
  const out = await must("start", `${site.base}/nearby`);
  assert.match(await must("tap", refOf(out, "Near me")), /would ask[^\n]* where they are[\s\S]*not a problem with the page/);
  assert.match(await must("look"), /You did not let us see where you are/);
  assert.match(await must("tap", refOf(out, "Take a photo")), /would ask[^\n]* camera[\s\S]*not a problem with the page/);
  await must("quit", "Just looking");
  const away = await must("tap", refOf(await must("start", `${site.base}/bounce`), "Our partners"));
  assert.match(away, /leaves the site[\s\S]*opened again[\s\S]*may be gone/);
  assert.doesNotMatch(away, /back where you were/);
  await must("quit", "Just looking");
});

test("a question nobody can see is answered with no, and the page goes on", async () => {
  await must("start", `${site.base}/picker`);
  for (const [name, about, heard] of [["Show my screen", "their screen", "NotAllowedError"], ["Find my lamp", "which device", "NotFoundError"], ["Find my printer", "which device", "NotFoundError"], ["Quick way", "how they want to pay", "AbortError"]]) {
    assert.match(await must("tap", refOf(await must("look"), name)), new RegExp(`would ask[^\\n]* ${about}[\\s\\S]*not a problem with the page`), name);
    assert.match(await must("look"), new RegExp(`No: ${heard}`), name);
    await must("tap", refOf(await must("look"), "Hello"));
    assert.match(await must("look"), /Still here/, name);
  }
  await must("quit", "Just looking");
});

test("Escape gives back the mouse and the screen that a game took", async () => {
  site.hits.length = 0;
  await must("start", `${site.base}/maze`);
  for (const [name, taken] of [["Start", /took the mouse[^\n]*key Escape/], ["Large", /fills the whole screen[^\n]*key Escape/]]) {
    assert.match(await must("tap", refOf(await must("look"), name)), taken, name);
    await must("tap", "100,455");
    assert.match(await must("look"), /You hit a wall/, name);
    await must("key", "Escape");
    await must("tap", "100,455");
    assert.match(await must("look"), /The menu is open/, name);
  }
  assert.ok(!site.hits.includes("GET /escape"), "the browser keeps that key to itself");
  await must("key", "Escape");
  assert.ok(site.hits.includes("GET /escape"), "and only then");
  await must("quit", "Just looking");
});

test("a page behind a name and a password is not called broken", async () => {
  const first = await ft("start", `${site.base}/members`);
  assert.ok(!first.ok && /asks for a name and a password[\s\S]*never signs in/.test(first.out), first.out);
  const told = await must("tap", refOf(await must("start", `${site.base}/club`), "Members"));
  assert.match(told, /would ask for a name and a password[\s\S]*never signs in[\s\S]*not a problem with the page/);
  assert.doesNotMatch(told, /didn't open/);
  await must("back");
  assert.match(await must("look"), /heading "Club"/);
  await must("quit", "Just looking");
});

test("a page that only sends its visitors on is left again, and the pages of a document can be turned", async () => {
  assert.match(await must("tap", refOf(await must("start", `${site.base}/links`), "Our shop")), /leaves the site[\s\S]*opened again/);
  assert.match(await must("look"), /heading "Links"/);
  await must("quit", "Just looking");
  assert.match(await must("start", `${site.base}/menu.pdf`), /More below: /);
  for (let i = 0; i < 6; i++) await must("scroll");
  assert.match(await must("look"), /This is the end of the page/);
  assert.ok(steps().includes("Scrolled down"), steps().join("\n"));
  await must("quit", "Just looking");
});

test("a file that isn't there is not offered, and a page that takes long is told with its seconds", async () => {
  const out = await must("start", `${site.base}/broken`);
  assert.match(await must("tap", refOf(out, "Download the app")), /download of “missing\.zip” failed/);
  assert.match(await must("tap", refOf(out, "Open the report")), /took 6 s to open/);
  await must("done", "I read the report");
  const { steps: all } = lastVisit().visit;
  const tap = all.find((x) => x.what === "Tapped “Open the report”"), open = all.find((x) => x.what === "The page took 6 s to open");
  assert.ok(open && open.at - tap.at >= 6, "the tap is written down when it happened, not when the page came");
  assert.ok(steps().includes("The page offered the file “missing.zip”, and the download failed"), steps().join("\n"));
});

test("scroll goes on past a map that takes the wheel, and says when nothing moved", async () => {
  await must("start", `${site.base}/atlas`);
  assert.match(await must("scroll", "up"), /stayed where it is/);
  assert.match(await must("scroll", "down"), /^Scrolled/);
  assert.match(await must("look"), /Opening hours/);
  await must("quit", "Just looking");
  assert.deepEqual(steps().slice(1, 3), ["Tried to scroll up", "Scrolled down"]);
});
