// What a visitor can do, and what the tool says about it: a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ft, ftWith, home, lastVisit, must, outcome, refOf, site } from "./helpers.mjs";

const steps = () => lastVisit().visit.steps.map((x) => x.what);

test("a tap and a key press what was judged, though the page changes right after", async () => {
  site.hits.length = 0;
  await must("start", `${site.base}/late`);
  await must("tap", "200,100");
  assert.match((await ft("tap", "200,100")).out, /buys/, "Buy now covers it by then");
  await must("quit", "Just looking");
  assert.ok(site.hits.includes("GET /more"));
  await must("start", `${site.base}/steal`);
  await must("tap", "20,700");
  assert.match((await ft("key", "Space")).out, /buys/, "the focus went to Buy now");
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("a button with a running clock on it can be tapped", async () => {
  const out = await must("start", `${site.base}/countdown`);
  await must("tap", out.match(/button "Start[^\n]*\[ref=([^\]]+)\]/)[1]);
  assert.match(await must("look"), /Started/);
  await must("done", "It started");
});

test("a page that asks for a file gets none, and the visit goes on", async () => {
  const out = await must("start", `${site.base}/upload`);
  assert.match(await must("tap", refOf(out, "Choose a photo")), /asks for a file from this computer\. This visit never hands one over\./);
  assert.match(await must("look"), /Photos up to 20 MB/);
  await must("stuck", "To see it first", "It wants my photo at once");
  assert.match(await must("quit", "I have no photo here"), /never goes further/);
  assert.match(outcome(), /It stopped on purpose\. The page asked for a file from this computer\. This visit never hands one over\. I have no photo here/);
});

test("a file the page would save is named and not kept", async () => {
  const out = await must("start", `${site.base}/export`);
  assert.match(await must("tap", refOf(out, "Export")), /would now save the file “board\.txt”\. Nothing was saved\./);
  assert.match(await must("tap", refOf(await must("look"), "Download for Mac")), /would now save the file “App\.dmg”\. Nothing was saved\./);
  await must("done", "I got my file");
  assert.ok(steps().includes("The page offered the file “board.txt”"), steps().join("\n"));
  assert.ok(!readdirSync(home, { recursive: true }).some((f) => /board|App/.test(f)));
  assert.ok(!existsSync(join(home, ".playwright-cli")), "nor the driver's own copies of the pages");
});

test("a form that a tracker sends out of sight is stopped without a word", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/tracked`);
  assert.match(await must("tap", refOf(out, "Blue")), /^Tapped\. .*Same address/);
  assert.ok(!(await must("look")).includes("send a form"));
  await must("quit", "I don't like the colours");
  assert.match(outcome(), /It gave up\. I don&#39;t like the colours/);
  assert.ok(!site.hits.some((h) => h.startsWith("POST")), site.hits.join());
});

test("a page that freezes still leaves a report", async () => {
  const quick = (...args) => ftWith({ FIRST_TRY_PATIENCE_MS: "6000" }, ...args);
  const out = await must("start", `${site.base}/freeze`);
  assert.ok(!(await quick("tap", refOf(out, "Sort a million rows"))).ok);
  const end = await quick("quit", "It froze");
  assert.match(end.out, /Gave up/, end.out);
  assert.match(outcome(), /It gave up\. It froze/);
  await must("start", `${site.base}/clean`);
  await must("quit", "Just looking");
});

test("a form's button is known when it is built from parts, or has a type of its own", async () => {
  const out = await must("start", `${site.base}/parted`, "--no-forms");
  for (const name of ["Continue", "Go"]) assert.match((await ft("tap", refOf(out, name))).out, /sends a form/, name);
  await must("quit", "It needs a form");
});

test("a link that does something is judged by its words, one that leads somewhere is followed", async () => {
  site.hits.length = 0;
  const out = await must("start", `${site.base}/acts`);
  for (const name of ["Delete", "Buy it", "Purchase", "Pay"]) assert.match((await ft("tap", refOf(out, name))).out, /buys/, name);
  assert.match((await ft("type", refOf(out, "Plan"), "Pay now")).out, /buys/, "a list in a form that acts by itself");
  assert.match(await must("tap", refOf(out, "Order a cake")), /Now on .+\/clean/);
  await must("quit", "Just looking");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("links in a drawing, and on a page that opens all its links in a new tab, are followed", async () => {
  const out = await must("start", `${site.base}/map`);
  assert.match(await must("tap", refOf(out, "Lund")), /Now on .+\/clean/);
  await must("back");
  assert.match(await must("tap", refOf(await must("look"), "Opening hours")), /Now on .+\/long/);
  await must("done", "Both opened");
});

test("a press is judged by what it does, not by words around or behind it", async () => {
  const out = await must("start", `${site.base}/words`);
  assert.match(await must("tap", refOf(out, "How it works")), /^Tapped/, "the answer behind it speaks of paying, and nobody sees it yet");
  assert.match(await must("look"), /Opened/);
  const at = async (words) => (await must("look")).split("\n").find((l) => l.includes(words)).match(/\[ref=([^\]]+)\]/)[1];
  assert.match(await must("tap", await at("Pay on delivery")), /^Tapped/, "a choice in a form");
  assert.match(await must("look"), /radio "Pay on delivery" \[checked\]/);
  assert.match((await ft("tap", refOf(out, "Order"))).out, /list to choose from/);
  assert.match((await ft("tap", refOf(out, "Buy now"))).out, /buys/, "it says No commitment, and Buy now to a screen reader");
  assert.match(await must("tap", "930,630"), /^Tapped/, "a label that opens a menu by ticking a box nobody sees");
  assert.match(await must("look"), /Prices for groups/);
  assert.match(await must("tap", (await must("look")).match(/Three lines\s+- button \[ref=([^\]]+)\]/)[1]), /^Tapped/, "a part of its own whose words are only shown on wide screens");
  assert.match(await must("look"), /Wide menu/);
  assert.match((await ft("tap", refOf(out, "Join now"))).out, /joins/, "a link that goes nowhere is a button");
  assert.match(await must("tap", refOf(out, "Sign up free")), /Now on .*\/cakes/, "a link to a page is followed, also when it calls itself a button");
  await must("quit", "Just looking");
});

test("a list shows its choices, and one of them can be chosen", async () => {
  const out = await must("start", `${site.base}/sizes`);
  site.hits.length = 0;
  for (const seen of ["Small", "Large", "The calculator"]) assert.ok(out.includes(seen), `${seen} in\n${out}`);
  const [size, where] = ["Size", "Go to"].map((name) => refOf(out, name));
  assert.match((await ft("tap", size)).out, new RegExp(`list to choose from\\. Choose with: type ${size} "`));
  assert.match((await ft("type", size, "Huge")).out, /isn't one of its choices/);
  assert.match((await ft("type", refOf(out, "With it"), "del")).out, /buys/, "named by its value, judged by what it says");
  assert.match(await must("type", size, "lg"), /^Chosen/);
  await must("tap", "640,700");
  for (let i = 0; i < 2; i++) await must("key", "Tab");
  assert.match((await ft("key", "ArrowDown")).out, /That is a list to choose from/, "an arrow would choose without asking");
  assert.match(await must("look"), /You chose Large/);
  await must("type", where, "The calculator");
  assert.match(await must("look"), /Split a bill/);
  await must("done", "I got to the calculator");
  assert.ok(steps().includes("Chose “Large” in “Size”"), steps().join("\n"));
  assert.ok(!steps().some((x) => x.includes("Huge")), "only what happened is written down");
  assert.ok(!site.hits.includes("GET /bought"));
});

test("on a phone a tap is a finger, so a button that listens for touches works too", async () => {
  const out = await must("start", `${site.base}/frog`, "--phone");
  await must("tap", refOf(out, "Jump"));
  assert.match(await must("look"), /Hopped/);
  await must("tap", refOf(out, "Rules"));
  assert.match(await must("look"), /Pressed/);
  await must("done", "It hops");
});

test("a search box is used whatever its field is called, and what it finds opens here", async () => {
  site.hits.length = 0;
  const strict = await must("start", `${site.base}/finder`, "--no-forms");
  for (const name of ["Ask us", "Search and save it"]) assert.match((await ft("tap", refOf(strict, name))).out, /sends a form/, name);
  await must("quit", "It may only search");
  const out = await must("start", `${site.base}/finder`);
  for (const field of ["Search orders", "Search bills"]) {
    await must("tap", refOf(out, field));
    assert.match((await ft("key", "Enter")).out, /buys/, `${field}: Enter presses the first button of a form, seen or not`);
  }
  await must("type", refOf(out, "Search mugs"), "blue");
  assert.match(await must("tap", refOf(out, "Go")), /Now on .*\/cakes\?keyword=blue/, "what its code calls it is no word for a visitor");
  await must("back");
  const again = await must("look");
  await must("type", refOf(again, "Search everything"), "red");
  assert.match(await must("key", "Enter"), /Pressed/);
  assert.match(await must("look"), /\/cakes\?q=red/);
  assert.ok(!site.hits.some((h) => h.includes("/bought")));
  await must("done", "Found it");
});

test("a link into a frame on the page opens there", async () => {
  await must("tap", refOf(await must("start", `${site.base}/named`), "Open the calculator"));
  const out = await must("look");
  for (const seen of ["Handbook", "Split a bill"]) assert.ok(out.includes(seen), `${seen} in\n${out}`);
  await must("done", "It opened in the handbook");
});

test("a link inside a small app is followed like any other", async () => {
  const out = await must("start", `${site.base}/routes`);
  for (const name of ["Buy now", "Order now"]) assert.match((await ft("tap", refOf(out, name))).out, /buys/, `${name} leads nowhere, so it is a button`);
  await must("tap", refOf(out, "Book a table"));
  const booking = await must("look");
  assert.match(booking, /Choose a time/);
  assert.match((await ft("tap", refOf(booking, "Book a table"))).out, /buys/, "it leads to the page the visit is on");
  await must("done", "It asks for a time");
});

test("a button that opens another app or the print window is not a dead button", async () => {
  const out = await must("start", `${site.base}/contact`);
  assert.match(await must("tap", refOf(out, "Print")), /print window[\s\S]*not a problem with the page/);
  assert.match(await must("tap", refOf(out, "Install it")), /another app \(vscode\)/);
  assert.match(await must("tap", refOf(out, "Write to us")), /the mail app[\s\S]*not a problem with the page/);
  await must("quit", "I would write to them now");
  assert.match(outcome(), /It stopped on purpose\. The page opened the mail app\. This visit never leaves the browser\. I would write to them now/);
});

test("a button of a part that gets its words from outside works, and is judged as the button it is", async () => {
  const out = await must("start", `${site.base}/pieces`);
  await must("tap", refOf(out, "Can I pay by invoice?"));
  assert.match(await must("look"), /within 30 days/);
  const no = await ft("tap", "100,630");
  assert.ok(!no.ok, no.out);
  assert.match(no.out, /sends, buys, joins or deletes/, "“Place the order”, not the “Next” that the page put on it");
  assert.ok(!site.hits.includes("GET /bought"));
  await must("quit", "Just looking");
});

test("a question with its answer folded away inside opens", async () => {
  const out = await must("start", `${site.base}/folded`, "--no-forms");
  await must("tap", refOf(out, "Can I pay by invoice?"));
  assert.match(await must("look"), /Choose invoice, then buy now/);
  for (const card of ["Need a mug?", "What you get", "Why a mug"]) assert.match((await ft("tap", refOf(out, card))).out, /buys/, `${card}: what stands there in plain sight counts`);
  assert.match((await ft("tap", refOf(out, "Send"))).out, /sends a form/, "a hidden button doesn't make it a search");
  await must("done", "I read the answer");
});

test("words are judged as the eye puts them together", async () => {
  const out = await must("start", `${site.base}/lines`, "--no-forms");
  for (const [name, why] of [["Go", "two lines, one thing to do"], ["Why now", "a letter with a look of its own"], ["Why clip", "shown outside its box"], ["Why from us", "placed freely, in a part inside a part"], ["Basket", "an icon that is written as a word"], ["Why so cheap", "the same, on a line of its own"], ["Send", "a button that isn't the search"]])
    assert.match((await ft("tap", refOf(out, name))).out, /buys/, why);
  assert.match((await ft("tap", refOf(out, "Submit"))).out, /sends a form/, "the button beside a search is not the search");
  await must("quit", "Just looking");
});

test("a message never sends a phone visitor off its screen, and the fourth stuck moment says what is possible", async () => {
  await must("start", `${site.base}/folded`, "--phone");
  const off = (await ft("tap", "640,400")).out;
  assert.match(off, /Nothing answers there/);
  assert.doesNotMatch(off, /640,400/);
  for (const n of ["one", "two", "three"]) await must("stuck", `I expected ${n}`, "Nothing came");
  assert.match((await ft("stuck", "I expected four", "Nothing came")).out, /Three is the most\. Go on without another one, or finish/);
  await must("quit", "Enough");
});

test("a game notices a short tap, and a key that is held goes on", async () => {
  await must("start", `${site.base}/arcade`);
  await must("tap", "150,150");
  await must("key", "ArrowRight", "2");
  const out = await must("look");
  assert.ok(Number(out.match(/Size (\d+)/)[1]) >= 2, out);
  assert.ok(Number(out.match(/(\d+) steps/)[1]) >= 10, out);
  await must("done", "It grows");
});

test("a game that needs a script between it and the server gets one", async () => {
  await must("start", `${site.base}/arena`);
  let out = await must("look");
  for (let i = 0; i < 5 && !/Ready|missing/.test(out); i++) { await must("wait", "1"); out = await must("look"); }
  assert.match(out, /Ready\. Press Play/);
  await must("done", "The game is ready");
});

for (const [how, address] of [["hands on", "/offline"], ["makes anew", "/offline?1"]]) test(`a page that also works offline can't send a form past the check, not even one its script ${how}`, async () => {
  let out = await must("start", site.base + address);
  for (let i = 0; i < 5 && !out.includes("Ready"); i++) { await must("wait", "1"); out = await must("look"); }
  assert.match(out, /Ready/, "its script is in charge");
  assert.match(await must("tap", refOf(out, "Continue")), /tried to send a form/);
  assert.match(await must("look"), /Notes for the train/, "still on the page");
  // The visitor's own form too: nobody could follow where such a script sends it.
  assert.match(await must("tap", refOf(out, "Save")), /tried to send a form/);
  await must("quit", "It wants to send something");
  assert.deepEqual(site.hits.filter((h) => !h.startsWith("GET ")), []);
});
