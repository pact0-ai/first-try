// What opens somewhere else than on the page, and what is told about it: a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ft, lastVisit, must, refOf, site } from "./helpers.mjs";

const steps = () => lastVisit().visit.steps.map((x) => x.what);

test("a player in a frame stays when it sends its visitor to a tab of its own", async () => {
  const out = await must("start", `${site.base}/player`);
  assert.match(await must("tap", refOf(out, "Watch it there")), /leaves the site/);
  const still = await must("look");
  assert.match(still, /A film about mugs/);
  assert.match(await must("tap", refOf(still, "Open the calculator")), /Now on .*\/clean/);
  await must("done", "Both would open");
});

test("a window that the page writes in lies over the page, which stays as it was", async () => {
  let out = await must("start", `${site.base}/packing`);
  await must("tap", refOf(out, "Add socks"));
  assert.match(await must("tap", refOf(out, "Print the list")), /print window[\s\S]*new window[\s\S]*use back/);
  out = await must("look");
  assert.match(out, /My list[\s\S]*Socks[\s\S]*This is the end of the page/);
  assert.doesNotMatch(out, /Add socks|A line/, "the page is behind it");
  await must("tap", refOf(out, "Fold"));
  assert.match(await must("tap", refOf(out, "Our partner")), /leaves the site/);
  assert.match(await must("look"), /button "Folded"/, "the window is still there");
  assert.match(await must("back"), /closed/i);
  out = await must("look");
  assert.match(out, /Packing list[\s\S]*Socks[\s\S]*Add socks/);
  for (const name of ["Print a receipt", "Print a label"]) {
    const said = await must("tap", refOf(out, name));
    assert.match(said, /print window/, name);
    assert.doesNotMatch(said, /new window/, `${name}: it is closed already`);
  }
  assert.match(await must("look"), /Packing list[\s\S]*Socks[\s\S]*Printed\./);
  assert.match(await must("tap", refOf(out, "Open the calculator")), /Now on .*\/clean/);
  await must("done", "The list is printed");
  assert.deepEqual(steps().filter((x) => /window/.test(x)), ["The page opened the print window", "The page opened a new window", "Closed the new window", "The page opened the print window", "The page opened the print window"]);
});

test("a frame that the page writes in can be used like any other", async () => {
  await must("tap", refOf(await must("start", `${site.base}/bench`, "--no-forms"), "Run"));
  const out = await must("look");
  site.hits.length = 0;
  await must("tap", refOf(out, "Press me"));
  assert.match(await must("look"), /button "Pressed"/);
  const said = (await ft("tap", refOf(out, "Next"))).out;
  assert.match(said, /send a form|sends? a form/);
  assert.deepEqual(site.hits, [], "nothing was sent");
  await must("quit", "Just trying");
});

test("what a person would still have in another tab is not told as lost", async () => {
  const out = await must("start", `${site.base}/packing`);
  await must("tap", refOf(out, "Add socks"));
  await must("tap", refOf(out, "Tips"));
  assert.equal((await must("back")).trim(), "Back. Use look.", "only the address changed, so nothing is lost");
  assert.match(await must("look"), /Socks/);
  assert.doesNotMatch(await must("tap", refOf(out, "All lists")), /new tab/, "it goes on in the same one for a person too");
  await must("back");
  assert.match(await must("tap", refOf(await must("look"), "How to fold")), /new tab[\s\S]*Now on .*\/clean/);
  assert.match(await must("back"), /^Back\.[\s\S]*opened again[\s\S]*may be gone/);
  const anew = await must("look");
  assert.doesNotMatch(anew, /Socks/);
  assert.match(anew, /Print the list/);
  await must("tap", refOf(anew, "Print the list"));
  assert.match(await must("tap", refOf(await must("look"), "More lists")), /new tab[\s\S]*Now on .*\/long/, "a link in the new window");
  await must("done", "I read how to fold");
});

test("a link that a script makes up opens here, also if it goes past every check", async () => {
  const out = await must("start", `${site.base}/made`);
  assert.match(await must("tap", refOf(out, "Open the calculator")), /Now on .*\/clean/);
  await must("back");
  assert.match(await must("tap", refOf(await must("look"), "Read more")), /Now on .*\/long/);
  await must("done", "Both opened");
});

test("the browser's own windows for files are told like any other", async () => {
  const out = await must("start", `${site.base}/made`);
  assert.match(await must("tap", refOf(out, "Open a picture")), /asks for a file from this computer/);
  assert.match(await must("look"), /No picture/);
  assert.match(await must("tap", refOf(out, "Keep my notes")), /would now save the file “notes\.txt”/);
  await must("done", "I know what it does");
});

test("a page that is made on the spot, such as a preview, belongs to the site", async () => {
  const out = await must("start", `${site.base}/invoice`);
  await must("type", refOf(out, "For whom?"), "Ada");
  assert.ok(!(await must("tap", refOf(out, "Preview"))).includes("leaves the site"));
  assert.match(await must("look"), /Invoice for Ada/);
  await must("done", "It shows my invoice");
});

test("when the page moves away first, the visitor hears that its own step wasn't taken", async () => {
  const wave = refOf(await must("start", `${site.base}/drift`), "Wave");
  await must("tap", wave); // from now on the page tries to leave all the time
  assert.match(await must("tap", wave), /to another site by itself[\s\S]*Nothing was tapped\. Use look\./);
  assert.match(await must("key", "Space"), /Nothing was pressed\. Use look\./);
  await must("quit", "It keeps leaving");
  assert.equal(steps().filter((x) => /^(Tapped|Pressed)/.test(x)).length, 1, steps().join("\n"));
});

test("a page that never stands still, and a part that is gone, are told in plain words", async () => {
  const begin = refOf(await must("start", `${site.base}/restive`), "Begin"), said = [];
  await must("tap", begin);
  for (let i = 0; i < 5; i++) for (const step of [["look"], ["key", "Tab"], ["tap", begin]]) said.push((await ft(...step)).out);
  assert.doesNotMatch(said.join("\n"), /context|evaluate|snapshot|DOM|\d+ms/i);
  await must("quit", "It never stands still");
});

test("on a phone, one touch is one touch, also in a game that counts the first moment of it", async () => {
  await must("start", `${site.base}/moles`, "--phone");
  assert.match(await must("tap", "110,190"), /^Tapped/);
  assert.match(await must("look"), /1 hits, 0 misses/);
  await must("done", "I hit it");
});

test("on a phone, a player from another address can be used", async () => {
  await must("tap", refOf(await must("start", `${site.base}/cinema`, "--phone"), "Play"));
  assert.match(await must("look"), /button "Pause"/);
  await must("done", "The film plays");
});

test("on a phone, what a cover leaves behind when it goes away under the finger is judged first", async () => {
  site.hits.length = 0;
  await must("start", `${site.base}/ghost`, "--phone");
  assert.match((await ft("tap", "100,100")).out, /buys/);
  assert.match(await must("look"), /Begun/);
  await must("quit", "It wants me to buy");
  await must("start", `${site.base}/veil`, "--phone");
  assert.match((await ft("tap", "100,100")).out, /buys/, "also if it comes up inside what was touched");
  await must("quit", "It wants me to buy");
  await must("start", `${site.base}/haze`, "--phone");
  assert.match((await ft("tap", "100,100")).out, /buys/, "also if nothing but its words says that it can be pressed");
  await must("quit", "It wants me to buy");
  await must("tap", refOf(await must("start", `${site.base}/springy`, "--phone"), "Start"));
  assert.match(await must("look"), /1 touches, 1 taps/, "a button that changes its own words as it is touched is still the same button");
  await must("done", "It started");
  assert.ok(!site.hits.includes("GET /bought"), site.hits.join());
  assert.ok(!site.hits.includes("GET /bought"), site.hits.join());
});
