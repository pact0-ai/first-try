// What a visitor writes and chooses: a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ft, lastVisit, must, refOf, site } from "./helpers.mjs";

const steps = () => lastVisit().visit.steps.map((x) => x.what);

test("what the visitor wrote itself can be ticked off, whatever it says", async () => {
  const out = await must("start", `${site.base}/todo`);
  for (const thing of ["Buy milk", "Buy now"]) {
    await must("type", refOf(out, "What next?"), thing);
    await must("key", "Enter");
  }
  const list = await must("look");
  assert.match(await must("tap", refOf(list, "Buy milk")), /“Done with it”/);
  assert.match((await ft("tap", refOf(list, "Buy now"))).out, /buys/, "that says nothing but what a press does");
  await must("type", refOf(out, "Your note"), "Send the bill to Ada");
  for (const key of ["Enter", "Space", "x"]) await must("key", key);
  assert.match(await must("tap", refOf(out, "Your note")), /^Tapped “Your note”|^Tapped\./);
  await must("done", "It is on my list");
});

test("a dialog is closed by its own button, and a form that sends nothing is not called one that does", async () => {
  const out = await must("start", `${site.base}/welcome`);
  assert.match((await ft("tap", refOf(out, "Delete my shelf"))).out, /deletes/);
  await must("tap", refOf(out, "Got it"));
  assert.match(await must("tap", refOf(await must("look"), "Open a book")), /“A book opened”/);
  await must("done", "I got past the welcome");
});

test("a field says which form it takes, and nothing is written down that didn't go in", async () => {
  const out = await must("start", `${site.base}/fields`);
  const day = refOf(out, "Which day?");
  for (const [name, words, why] of [["Which day?", "02/01/2027", /2027-01-02/], ["What time?", "2:30 pm", /14:30/], ["How many?", "a dozen", /only a number/], ["Shop", "Malmö", /can't be changed/], ["Colour", "Red", /switched off/], ["Icing", "Blue", /switched off/], ["Size", "Large", /switched off/]]) {
    const r = await ft("type", refOf(out, name), words);
    assert.ok(!r.ok && why.test(r.out), `${name}: ${r.out}`);
  }
  await must("type", day, "2027-01-02");
  await must("type", refOf(out, "How many?"), "12");
  assert.match(await must("look"), /For 2027-01-02/);
  await must("quit", "Just looking");
  assert.deepEqual(steps().filter((x) => /Typed|Chose/.test(x)), ["Typed “2027-01-02” into “Which day?”", "Typed “12” into “How many?”"]);
});

test("a field that searches doesn't make every button of its form a search", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/people`, "--no-forms");
  for (const name of ["Invite", "Add friend", "Apply", "Check in", "Get updates"]) assert.match((await ft("tap", refOf(out, name))).out, /sends a form/, name);
  for (const name of ["Search people by name", "Find a friend by nickname"]) {
    await must("type", refOf(out, name), "Robin");
    assert.match((await ft("key", "Enter")).out, /would send a form/, name);
  }
  for (const [name, button, words] of [["Search recipes", "🔍", "soup"], ["Find a stop", "Show stops", "Lund"], ["Search for a city", "Get weather", "Oslo"], ["Find a room in…", "Check availability", "Rome"]]) {
    await must("type", refOf(out, name), words);
    await must("tap", refOf(out, button));
    assert.match(await must("look"), new RegExp(`Found ${words}`));
  }
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("a yes is judged by what the page asked, in a dialog, on a button and in a line", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/tidy`);
  await must("tap", refOf(out, "x"));
  assert.match((await ft("tap", refOf(await must("look"), "Really delete?"))).out, /deletes something/);
  await must("tap", refOf(out, "Tidy up"));
  const asked = await must("look");
  assert.match((await ft("tap", refOf(asked, "Yes, I'm sure"))).out, /deletes something/);
  await must("tap", refOf(asked, "Cancel"));
  await must("tap", refOf(await must("look"), "Clear"));
  assert.match((await ft("tap", refOf(await must("look"), "OK"))).out, /deletes something/, "with its buttons in a row of their own");
  await must("tap", refOf(await must("look"), "Yes"));
  assert.match(await must("look"), /Off you go/);
  await must("quit", "Just looking");
  await must("start", `${site.base}/sure`);
  for (const [name, why] of [["Yes", "in pieces"], ["OK", "over long small print"], ["Go ahead", "behind an icon written as a word"], ["Do it", "in a label"], ["Sure", "in the middle of small print"], ["Yes, right now", "a choice that acts"]]) {
    let all = await must("look");
    for (let i = 0; i < 6 && !all.includes(`"${name}"`); i++) { await must("scroll"); all = await must("look"); }
    assert.match((await ft("tap", refOf(all, name))).out, /deletes something/, why);
  }
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("a dialog's yes is judged by what it asks, and a step or a welcome is not taken for a deed", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/files`);
  await must("tap", refOf(out, "OK"));
  for (const name of ["x plans", "x notes"]) {
    await must("tap", refOf(out, name));
    const asked = await must("look");
    assert.match((await ft("tap", refOf(asked, "Continue"))).out, /deletes something/, name);
    await must("tap", refOf(asked, "Cancel"));
  }
  await must("tap", refOf(out, "Next"));
  await must("tap", refOf(await must("look"), "Continue"));
  assert.match(await must("look"), /Which day\?/);
  await must("tap", refOf(out, "Scores"));
  const offer = await must("look");
  assert.match((await ft("tap", refOf(offer, "Yes, please"))).out, /joins/);
  await must("tap", refOf(offer, "Continue as guest"));
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("an editor that is a frame of its own can be written in, and a command is judged however it got there", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/writer`), [, ref] = out.match(/\[ref=(f\d+e\d+)\][^\n]*Dear reader/) ?? assert.fail(out);
  assert.match(await must("type", ref, "Dear Robin"), /^Typed/);
  assert.match(await must("look"), /Dear Robin/);
  await must("quit", "Just looking");
  await must("type", refOf(await must("start", `${site.base}/palette`), "Command"), "delete project");
  assert.match((await ft("tap", refOf(await must("look"), "Delete project"))).out, /deletes something/);
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("a list that filters on every key does so for the visitor", async () => {
  const out = await must("start", `${site.base}/fields`);
  await must("type", refOf(out, "Find a cake"), "lem");
  const found = await must("look");
  assert.ok(found.includes("Lemon") && !found.includes("Apple"), found);
  await must("done", "Lemon it is");
});

test("in a list that shows its choices openly, one is chosen by a tap or by its own ref", async () => {
  const out = await must("start", `${site.base}/colours`);
  assert.match(await must("tap", refOf(out, "Green")), /“You chose Green”/);
  assert.match((await ft("tap", refOf(out, "Buy them all"))).out, /buys/);
  assert.match(await must("type", refOf(out, "Red"), "Red"), /^Chosen/);
  assert.match(await must("look"), /You chose Red/);
  await must("done", "Red it is");
});

test("a button is a button, also in the middle of what can be written in, and so is one that sends after all", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/editor`, "--no-forms");
  const at = (words) => out.match(new RegExp(`\\[ref=([^\\]]+)\\](?: \\[cursor=pointer\\])?: ${words}`))[1];
  for (const ref of [refOf(out, "Buy now"), at("Buy it here"), at("Send it today")]) assert.match((await ft("tap", ref)).out, /buys/);
  assert.match(await must("tap", out.match(/\[ref=([^\]]+)\]: Buy milk/)[1]), /^Tapped/, "what is written there presses nothing");
  assert.match((await ft("type", at("Start here"), "robin")).out, /something personal/, "judged by what it is a part of");
  for (const name of ["Editor", "Keep it"]) assert.match((await ft("type", refOf(out, name), "robin")).out, /Nothing can be written there/, name);
  for (const field of ["Nickname", "Keep it"]) {
    await must("tap", refOf(out, field));
    assert.match((await ft("key", "Enter")).out, /would send a form/, field);
  }
  await must("quit", "Just looking");
  assert.deepEqual(site.hits.filter((h) => !h.startsWith("GET ") || h.includes("bought")), []);
});

test("a key that is held stops when the focus moves on, and a blank is the space key", async () => {
  for (const how of ["", "?1"]) { // after a while, or with the first press
    await must("start", `${site.base}/slip${how}`);
    await must("key", "a", "2");
    const out = await must("look");
    assert.ok(!/aa/.test(out), out);
    await must("quit", "Just looking");
  }
  await must("start", `${site.base}/slip`);
  await must("tap", "5,5");
  await must("key", " ", "1");
  await must("quit", "Just looking");
  assert.ok(steps().includes("Held Space for 1 s"), steps().join("\n"));
});
