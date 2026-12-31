// Real visits in a real browser: forms in a build on this computer. On a live site none is sent, see rules.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ft, lastVisit, must, refOf, site } from "./helpers.mjs";

const saved = () => site.hits.filter((h) => h.startsWith("saved "));

test("on this computer an ordinary form is filled in and sent, and the visit goes on from there", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/note`);
  await must("type", refOf(out, "Title"), "Buy milk");
  await must("type", refOf(out, "Text"), "Two bottles");
  await must("type", refOf(out, "Color"), "Blue");
  const sent = await must("tap", refOf(out, "Save note"));
  assert.match(sent, /The form was sent[\s\S]*Now on .+note-saved/);
  assert.deepEqual(saved(), ["saved title=Buy+milk&text=Two+bottles&color=Blue"]);
  assert.match(await must("look"), /Your note is saved/);
  assert.match(await must("back"), /Back/);
  const again = await must("look");
  assert.match(again, /New note/);
  await must("type", refOf(again, "Title"), "Buy bread");
  assert.match(await must("key", "Enter"), /The form was sent/);
  assert.equal(saved().length, 2, "Enter sends it too");
  await must("back");
  const third = await must("look");
  await must("type", refOf(third, "Tag"), "food");
  assert.match(await must("tap", refOf(third, "Send")), /The form was sent/, "a button that lets a script send it");
  assert.equal(saved().at(-1), "saved tag=food");
  await must("done", "My note is on the list");
  assert.equal(lastVisit().visit.steps.filter((s) => /^Sent the form/.test(s.what)).length, 3, "the report says so");
});

test("a form that asks for something personal, or for who gets it, isn't sent on this computer either", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/write`);
  await must("type", refOf(out, "Your message"), "Hello");
  assert.match((await ft("tap", refOf(out, "Send message"))).out, /asks for something personal/);
  assert.match((await ft("tap", refOf(out, "Send"))).out, /asks for something personal/);
  assert.match((await ft("tap", refOf(out, "Publish"))).out, /sends, buys, joins or deletes/, "words still count");
  await must("quit", "It wants my address");
  assert.ok(!site.hits.includes("POST /track"));
});

test("only the form the visitor sends goes out, once", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/along`);
  await must("type", refOf(out, "Stars"), "5");
  assert.match(await must("tap", refOf(out, "Save")), /The form was sent[\s\S]*The page tried to send another form\. This visit held it back/);
  assert.match(await must("look"), /Thanks for the stars/);
  await must("done", "Five stars");
  assert.deepEqual(saved(), ["saved stars=5"]);
  assert.ok(!site.hits.includes("POST /track"), "neither the other one nor the one on the next page");
});

test("a form that is sent a moment later, once the page has checked it, goes out too", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/patient`);
  await must("type", refOf(out, "Words"), "Hi");
  await must("tap", refOf(out, "Send"));
  await must("wait", "2");
  assert.match(await must("look"), /Your note is saved/);
  await must("done", "Said it");
  assert.deepEqual(saved(), ["saved words=Hi"]);
});

test("a form that the server passes on to another site stops there", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/passes-on`);
  await must("type", refOf(out, "Name of the plan"), "Small");
  assert.match(await must("tap", refOf(out, "Save")), /The form was sent to the site on this computer[\s\S]*leaves the site/);
  const there = await must("look");
  assert.match(there, /Pick a plan/);
  assert.equal(site.hits.filter((h) => h === "POST /forward").length, 1);
  await must("type", refOf(there, "Another name"), "Large");
  assert.match(await must("tap", refOf(there, "Save beside")), /The page tried to send a form\. This visit held it back/, "into a frame, nothing is sent at all");
  await must("quit", "It goes elsewhere");
  assert.equal(site.hits.filter((h) => h === "POST /forward").length, 1);
  assert.ok(!site.hits.includes("POST /track"), "what was filled in never reaches the other one");
});

test("a form that React handles is sent, also with words in it that sound personal", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/handled`);
  await must("type", refOf(out, "New task"), "Email Anna about the trip");
  await must("tap", refOf(out, "Add"));
  assert.match(await must("look"), /Added Email Anna about the trip/);
  await must("type", refOf(out, "New task"), "Renew my passport");
  assert.match(await must("key", "Enter"), /Pressed/);
  assert.match(await must("look"), /Added Renew my passport/);
  await must("type", refOf(out, "More about it"), "Write a short email to my landlord");
  assert.doesNotMatch(await must("tap", refOf(out, "Add")), /held/);
  await must("type", refOf(out, "More about it"), "My phone number has changed");
  assert.doesNotMatch(await must("tap", refOf(out, "Add")), /held/);
  await must("done", "Four times added");
  assert.deepEqual(saved().map((h) => new URLSearchParams(h.slice(6)).get("task")), ["Email Anna about the trip", ...Array(3).fill("Renew my passport")]);
});

test("a list may send its form at once, if the choice, the list and the form's button are harmless", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/state`);
  assert.match(await must("type", refOf(out, "State"), "Done"), /The form was sent[\s\S]*Chosen/);
  const act = async (list, choice) => must("type", refOf(await must("look"), list), choice);
  assert.match(await act("With this task", "Archive"), /The form was sent[\s\S]*Chosen/);
  for (const [list, choice] of [["With this task", "Delete"], ["Delete a task", "Fence"], ["Amount", "2"]]) assert.match(await act(list, choice), /The page tried to send a form\. This visit held it back/, `${list}: ${choice}`);
  await must("quit", "I may not delete it");
  assert.deepEqual(saved(), ["saved state=Done", "saved act=Archive"]);
});

test("a choice in an open list, or beside a circle, is judged like that too", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/open`);
  assert.match(await must("tap", refOf(out, "Archive")), /The form was sent/);
  // "Delete" says itself what it does. "Small" doesn't: there the form's button does, and that one buys.
  assert.match((await ft("tap", refOf(await must("look"), "Delete"))).out, /sends, buys, joins or deletes/);
  assert.match(await must("tap", refOf(await must("look"), "Small")), /The page tried to send a form\. This visit held it back/);
  await must("quit", "I may not delete it");
  assert.deepEqual(saved(), ["saved act=Archive"]);
});

test("a task on a list is ticked off, whatever it is called", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/week`);
  for (const [task, said] of [["Buy milk", "Milk is done"], ["Pay the rent", "Rent is done"]]) {
    await must("tap", refOf(out, task));
    assert.match(await must("look"), new RegExp(said));
  }
  // A switch is a setting, and does what it says.
  assert.match((await ft("tap", refOf(await must("look"), "Delete old photos"))).out, /sends, buys, joins or deletes/);
  assert.match(await must("tap", refOf(await must("look"), "Book flights")), /The form was sent/);
  await must("done", "Three things less");
  assert.deepEqual(saved(), ["saved done=flights"]);
});

test("who goes back, stays after all and presses Save has saved it", async () => {
  site.hits.length = 0;
  await must("tap", refOf(await must("start", `${site.base}/cities`), "Edit your note"));
  const out = await must("look");
  await must("type", refOf(out, "Title"), "Milk");
  await must("tap", refOf(out, "Edit your note"));
  assert.match(await must("back"), /Leave site\?/);
  await must("box", "cancel");
  assert.match(await must("tap", refOf(out, "Save")), /The form was sent/);
  await must("done", "Saved");
  assert.deepEqual(saved(), ["saved title=Milk"]);
});

test("that the page before answers a form is told also behind a box, and is no fault of the page", async () => {
  site.hits.length = 0;
  const ask = async (page) => { await must("type", refOf(page, "City"), "Lund"); await must("tap", refOf(page, "Show")); return must("look"); };
  const first = await ask(await must("start", `${site.base}/city`));
  // The notes ask before they are left. Where the way back led is known only after that.
  await must("tap", refOf(first, "My notes"));
  await must("tap", refOf(await must("look"), "Your draft"));
  assert.match(await must("back"), /Leave site\?/);
  assert.match(await must("box", "ok"), /The page before is the answer to a form[\s\S]*still on this page/);
  assert.ok(!lastVisit().visit.steps.some((s) => s.what === "Went back"), "it never left");
  assert.match(await must("look"), /Your draft/);
  assert.match(await must("back"), /Leave site\?/);
  assert.match(await must("box", "ok"), /Answered/);
  const second = await ask(await must("look"));
  // This page holds nothing but the way to another site, and the one before it can't come back.
  assert.match(await must("tap", refOf(second, "Forecast")), /nothing on that page but the way to the other site[\s\S]*where this visit began/);
  const third = await ask(await must("look"));
  await must("tap", refOf(third, "Cities"));
  assert.ok(!(await ft("tap", refOf(await must("look"), "Sign up"))).ok);
  assert.match(await must("back"), /The page before is the answer to a form/);
  assert.match(await must("quit", "It wants me to sign up"), /Stopped at the point where this tool never goes further/);
  assert.equal(site.hits.filter((h) => h === "POST /weather").length, 3);
});

test("a page that answers a form isn't opened again by sending the form again", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/city`);
  const ask = async (page) => { await must("type", refOf(page, "City"), "Lund"); assert.match(await must("tap", refOf(page, "Show")), /The form was sent[\s\S]*Now on .+weather/); return must("look"); };
  const answer = await ask(out);
  assert.match(answer, /Rain in Lund/);
  await must("tap", refOf(answer, "Tip calculator"));
  const said = await must("back");
  assert.match(said, /The page before is the answer to a form[\s\S]*still on this page/);
  assert.doesNotMatch(said, /tried to send|^Back/m);
  assert.match(await must("look"), /Split a bill/);
  assert.match(await must("back"), /^Back/m, "the second time it goes past that page");
  const again = await ask(await must("look"));
  // From there a link leads off the site. The page before can't come back, so the visit begins anew.
  assert.match(await must("tap", refOf(again, "Radar")), /leaves the site[\s\S]*where this visit began/);
  assert.match(await must("look"), /Which city/);
  await must("done", "It rains");
  assert.equal(site.hits.filter((h) => h === "POST /weather").length, 2);
  assert.ok(!lastVisit().visit.steps.some((s) => /tried to send/.test(s.what)));
});

test("what a press may send ends with the next thing the visitor does", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/eager`);
  await must("tap", refOf(out, "Check"));
  await must("type", refOf(out, "Words"), "Hi");
  assert.match(await must("look"), /The page tried to send a form\. This visit held it back[\s\S]*Say something/);
  await must("quit", "It sends while I type");
  assert.deepEqual(saved(), []);
});

test("a button without a form around it is judged with the fields beside it", async () => {
  const out = await must("start", `${site.base}/loose`);
  assert.match((await ft("tap", refOf(out, "Send"))).out, /sends, buys, joins or deletes/);
  assert.match((await ft("tap", refOf(out, "Send feedback"))).out, /sends, buys, joins or deletes/, "also when they stand in a form and the button beside it");
  for (const name of ["Send form", "Send prompt"]) assert.match((await ft("tap", refOf(out, name))).out, /sends, buys, joins or deletes/, "outside a dialog, or in one without fields, every field on the page counts");
  assert.match(await must("tap", refOf(out, "Submit")), /Kept/);
  await must("done", "One kept, one not sent");
});

test("a form from another site, shown inside a page on this computer, isn't sent", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/borrowed-note`);
  await must("type", refOf(out, "Title"), "Buy milk");
  assert.match((await ft("tap", refOf(out, "Save note"))).out, /another site/);
  assert.match((await ft("key", "Enter")).out, /another site/);
  await must("quit", "Not its own form");
  assert.deepEqual(saved(), []);
});

test("with --no-forms nothing is sent on this computer either", async () => {
  site.hits.length = 0;
  const slip = await ft("start", `${site.base}/note`, "--no-form");
  assert.ok(!slip.ok, "a slip in the option must not send forms after all");
  assert.match(slip.out, /--no-forms/);
  const out = await must("start", `${site.base}/note`, "--no-forms");
  await must("type", refOf(out, "Title"), "Buy milk");
  assert.match((await ft("tap", refOf(out, "Save note"))).out, /That sends a form/);
  assert.match((await ft("key", "Enter")).out, /Enter would send a form/);
  assert.match((await ft("tap", refOf(out, "Send"))).out, /sends, buys, joins or deletes/, "a button that lets a script send it");
  await must("quit", "I may not save anything");
  assert.deepEqual(saved(), []);
});
