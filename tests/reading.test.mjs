// What a look says about a page: a real browser, against the local test pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { must, refOf, site } from "./helpers.mjs";

const scrollTo = async (words) => {
  let out = "";
  for (let i = 0; i < 6 && !out.includes(words); i++) { await must("scroll"); out = await must("look"); }
  assert.ok(out.includes(words), out);
  return out;
};

test("an open dialog is read, and what is still closed is not", async () => {
  const closed = await must("start", `${site.base}/project`);
  assert.match(closed, /How long does it take\?/);
  assert.match(closed, /Made in Lund/);
  for (const not of ["Two days", "Thank you", "Name it"]) assert.ok(!closed.includes(not), not);
  await must("tap", refOf(closed, "New project"));
  const open = await must("look");
  for (const seen of ['dialog "New project"', "Name it", "You can change it later."]) assert.ok(open.includes(seen), `${seen} in\n${open}`);
  await must("quit", "Just looking");
});

test("a page inside a wrapper without a size, or in a frame as tall as the window, is read", async () => {
  const out = await must("start", `${site.base}/wrapper`);
  for (const seen of ["Mugs from Lund", "One good mug", "Call us"]) assert.ok(out.includes(seen), `${seen} in\n${out}`);
  await must("quit", "Just looking");
  await must("start", `${site.base}/windowed`);
  assert.ok(!(await scrollTo("Third part")).includes("First part"));
  await must("quit", "Just looking");
});

test("in an app that scrolls inside the page, scroll moves that part and look says how much is left", async () => {
  const out = await must("start", `${site.base}/panel`);
  assert.match(out, /More below: 1\.\d screens/);
  assert.ok(!out.includes("The oldest message"));
  assert.match(await scrollTo("The oldest message"), /This is the end of the page/);
  await must("quit", "Just looking");
});

test("beside a menu that scrolls by itself, scroll still moves the page", async () => {
  const out = await must("start", `${site.base}/manual`);
  assert.match(out, /Entry 1\n/);
  assert.match(await scrollTo("The last chapter"), /Entry 1\n/, "the menu stands still");
  await must("quit", "Just looking");
});

test("a tall frame is read as far as it is on screen", async () => {
  const out = await must("start", `${site.base}/booking`);
  assert.match(out, /Step one/);
  assert.ok(!out.includes("Step two"));
  assert.ok(!(await scrollTo("Step two")).includes("Step one"));
  await must("quit", "Just looking");
});

test("a page with thousands of lines can be read", async () => {
  const out = await must("start", `${site.base}/huge`);
  assert.match(out, /Every word we know/);
  assert.match(out, /More below/);
  assert.ok(out.length < 20_000, `${out.length} characters`);
  await must("quit", "Just looking");
});

test("the title and the address come from the browser, not from the page's own answer", async () => {
  const out = await must("start", `${site.base}/liar`);
  assert.ok(out.includes(`Page title: “Honest mugs”\nAddress: ${site.base}/liar\n`), out);
  assert.ok(!out.includes("out of date"));
  await must("quit", "Just looking");
});

test("a page can be visited though its film, its map and its font never arrive", async () => {
  const out = await must("start", `${site.base}/film`);
  assert.match(out, /Kettle/);
  assert.ok(!out.includes("does not support"), "said to old browsers only");
  assert.match(await must("tap", refOf(out, "Start a timer")), /“Three minutes”/);
  await must("done", "It counts");
});

test("what a chart says to browsers that can't show it is not read, and the same words beside it are", async () => {
  const out = await must("start", `${site.base}/chart`);
  for (const seen of [/paragraph \[ref=\w+\]: Sales in 2026/, /Our film:/, /It lasts a minute/, /Split a bill/]) assert.match(out, seen);
  assert.equal(out.split("Sales in 2026").length, 3, out);
  assert.doesNotMatch(out, /does not support|No sound|Pie/);
  await must("quit", "Just looking");
});

test("what is unseen but can be pressed is read, and what nobody sees or reaches is not", async () => {
  const out = await must("start", `${site.base}/trails`);
  assert.match(out, /checkbox "Only short ones" \[checked\]/);
  assert.match(out, /img "Map of the lake"/);
  assert.doesNotMatch(out, /Search the trails|Your website|Map of the hill/);
  await must("tap", refOf(out, "Lake loop, read more"));
  assert.match(await must("look"), /Split a bill/);
  await must("done", "The trail opened");
});

test("a menu of a part of the page is read once it is open", async () => {
  const out = await must("start", `${site.base}/tongues`);
  assert.doesNotMatch(out, /Remember my choice/);
  assert.equal(out.split("Svenska").length, 2, out);
  for (const seen of ["Three languages", /paragraph \[ref=\w+\]: Svenska/, 'option "Small"']) assert.ok(seen.test ? seen.test(out) : out.includes(seen), `${seen} in\n${out}`);
  await must("tap", refOf(out, "English"));
  assert.match(await must("look"), /Remember my choice[\s\S]*Svenska[\s\S]*Svenska/);
  await must("done", "It opened");
});

test("what has faded out is not read, and what lies in the same place is", async () => {
  const out = await must("start", `${site.base}/fading`);
  for (const seen of ["$9", "It saved us", "two days", 'checkbox "Olives"']) assert.ok(out.includes(seen), `${seen} in\n${out}`);
  for (const not of ["$90", "We could not", "open it", "on Mondays", "Five dollars", "Desk", "Buy now"]) assert.ok(!out.includes(not), `${not} in\n${out}`);
  await must("tap", out.match(/\[ref=([^\]]+)\] \[cursor=pointer\]:\s+- checkbox "Olives"/)[1]);
  await must("tap", refOf(out, "Yearly"));
  const next = await must("look");
  for (const seen of ["$90", "We could not", "open it", "on Mondays", 'checkbox "Olives" [checked]']) assert.ok(next.includes(seen), `${seen} in\n${next}`);
  assert.ok(!/\$9\b(?!0)/.test(next) && !next.includes("two days"), next);
  await must("quit", "Just looking");
  const twins = await must("start", `${site.base}/twins`);
  await must("tap", twins.match(/"What is in it\?" \[ref=(f2[^\]]+)\]/)[1]);
  assert.equal((await must("look")).split("Flour and salt.").length, 2, "opened in the second frame only");
  await must("quit", "Just looking");
});

test("popups that have shrunk to nothing are not read, and one the browser puts on top is read whole", async () => {
  const out = await must("start", `${site.base}/lunch`);
  assert.ok(!/You are in|is ordered/.test(out), out);
  await must("tap", refOf(out, "More"));
  assert.match(await must("look"), /Tell a friend/);
  await must("key", "Escape");
  await must("tap", refOf(out, "See the room"));
  const room = await must("look");
  for (const seen of ["Room 1", "Breakfast from seven.", "Close the room"]) assert.ok(room.includes(seen), `${seen} in\n${room}`);
  await must("quit", "Just looking");
});

test("scroll turns what is in front: a panel, a dialog, a frame or an app under a bar", async () => {
  const out = await must("start", `${site.base}/ledger`);
  await must("tap", refOf(out, "Filters"));
  assert.match(await scrollTo("Show the invoices"), /This is the end of the page/);
  await must("quit", "Just looking");
  await must("start", `${site.base}/cookies`);
  await scrollTo("Save my choice");
  await must("quit", "Just looking");
  await must("start", `${site.base}/demo`);
  let moved = "";
  for (let i = 0; i < 6 && !moved.includes("Opening hours"); i++) { assert.match(await must("scroll"), /^Scrolled/); moved = await must("look"); }
  assert.match(moved, /A demo by us[\s\S]*Opening hours[\s\S]*This is the end of the page/);
  await must("quit", "Just looking");
  await must("start", `${site.base}/tasks`);
  assert.match(await scrollTo("The last task"), /This is the end of the page/);
  await must("quit", "Just looking");
});

test("a part that goes on by itself is named, and goes on if something in it is named", async () => {
  for (const [path, title, last] of [["/manual", "Manual", "Entry 60"], ["/salon", "Salon", "All times are in Lund."]]) {
    let out = await must("start", `${site.base}${path}`);
    assert.match(out, /More below: [\d.]+ screens\. Use scroll\./, "the page goes on too");
    const [, ref] = out.match(/marked \[scrolls\] has more below[^\n]*: scroll down ((?:f\d+)?e\d+)/) ?? assert.fail(out);
    assert.match(out, new RegExp(`\\[ref=${ref}\\] \\[scrolls\\]`));
    for (let i = 0; i < 12 && !out.includes(last); i++) { assert.match(await must("scroll", "down", ref), /^Scrolled/); out = await must("look"); }
    assert.ok(out.includes(last), out);
    assert.ok(!out.includes("[scrolls]"), `at its end\n${out}`);
    assert.ok(out.includes(`heading "${title}"`), "the page stands still");
    await must("scroll", "down", refOf(out, title));
    assert.ok(!(await must("look")).includes(`heading "${title}"`), "what stands in the page itself moves the page");
    await must("quit", "Just looking");
  }
});

test("scroll begins with the column of an app and with a frame in front, and finds a frame in a frame", async () => {
  await must("start", `${site.base}/inbox`);
  await scrollTo("Message 50\n");
  await must("quit", "Just looking");
  await must("start", `${site.base}/salonbox`);
  assert.match(await scrollTo("All times are in Lund."), /heading "Garden"/, "the page behind stands still");
  await must("quit", "Just looking");
  assert.match(await must("start", `${site.base}/host`), /More below/);
  assert.match(await must("scroll"), /^Scrolled/);
  assert.match(await scrollTo("All times are in Lund."), /This is the end of the page/);
  await must("quit", "Just looking");
});

test("a long text in one piece is read as far as the screen goes, and the rest once it is there", async () => {
  const reads = (out, from, to) => { // the first and the last one, and whether each of them is there once
    const all = [...out.matchAll(/(?:Clause|Row) (\d+):/g)].map((m) => Number(m[1]));
    assert.deepEqual(all, Array.from({ length: all.length }, (_, i) => all[0] + i), out);
    assert.ok(all[0] >= from[0] && all[0] <= from[1] && all.at(-1) >= to[0] && all.at(-1) <= to[1], `${all[0]} to ${all.at(-1)}\n${out}`);
  };
  for (const [page, all] of [["/lease", 80], ["/cabin", 40]]) {
    let out = await must("start", `${site.base}${page}`);
    reads(out, [1, 1], [12, 45]);
    assert.match(out, /More below/);
    for (let i = 0; i < 8 && !/This is the end/.test(out); i++) { await must("scroll"); out = await must("look"); }
    reads(out, [all - 45, all - 12], [all, all]);
    await must("quit", "Just looking");
  }
  const out = await must("start", `${site.base}/teaser`), [card, code] = [out.slice(0, out.indexOf("Read more")), out.slice(out.indexOf("Read more"))];
  reads(card, [1, 1], [1, 3]);
  reads(code, [1, 1], [6, 13]);
  assert.match(out, /A short one with two pieces\./, "what fits stays whole");
  await must("quit", "Just looking");
});

test("words that blink are read, and what is closed in other ways is not", async () => {
  const seen = [await must("start", `${site.base}/meteor`)];
  for (let i = 0; i < 9; i++) seen.push(await must("look"));
  for (const out of seen) assert.match(out, /Press space to start/);
  assert.doesNotMatch(seen.join("\n"), /Loading the stars/);
  await must("quit", "Just looking");
  const out = await must("start", `${site.base}/menus`);
  assert.match(out, /"Sort"/);
  assert.doesNotMatch(out, /Newest first|Our work/);
  await must("quit", "Just looking");
});

test("of things that take turns, only the one that shows is read", async () => {
  const seen = [await must("start", `${site.base}/sayings`)];
  for (let i = 0; i < 4; i++) seen.push(await must("look"));
  for (const out of seen) assert.ok(["The cakes are wonderful", "They came on time", "We order every week"].filter((t) => out.includes(t)).length < 3, out);
  await must("quit", "Just looking");
});

test("a list that begins at its end is at its end, and goes up", async () => {
  assert.match(await must("start", `${site.base}/talk`), /The newest message[\s\S]*This is the end of the page/);
  let out = "";
  for (let i = 0; i < 6 && !out.includes("The oldest message"); i++) { assert.match(await must("scroll", "up"), /^Scrolled/); out = await must("look"); }
  assert.match(out, /The oldest message[\s\S]*More below/);
  await must("quit", "Just looking");
});

test("on a phone the list, the picture and scroll go together, also on a page that is too wide", async () => {
  let out = await must("start", `${site.base}/boats`, "--phone");
  assert.match(out, /Picture \(360 by 732\)/);
  assert.ok(!out.includes("Price a day"), out);
  assert.match(out, /more to the right/);
  const days = new Set();
  for (let i = 0; i < 8 && !days.has("24"); i++) { for (const [, d] of out.matchAll(/Day (\d+)\./g)) days.add(d); await must("scroll"); out = await must("look"); }
  assert.equal(days.size, 24, `none is skipped: ${[...days]}`);
  for (let i = 0; i < 4; i++) await must("scroll", "up");
  await must("scroll", "right");
  assert.match(await must("tap", refOf(await must("look"), "Price a day")), /“30 dollars”/);
  await must("quit", "It is wider than my phone");
  assert.match(await must("start", `${site.base}/piano`, "--phone"), /Picture \(360 by 732\)/);
  await must("tap", "200,100");
  assert.match(await must("look"), /You played key 5/, "a spot counts in the picture, which is smaller than the page");
  await must("quit", "Just looking");
});

test("what goes on to the right is said and can be reached, and a page that turns by itself isn't called finished", async () => {
  const out = await must("start", `${site.base}/plan`);
  assert.ok(!out.includes("Price a month"), out);
  assert.match(out, /more to the right/);
  await must("scroll", "right");
  await must("scroll", "right");
  assert.match(await must("look"), /Price a month/);
  await must("quit", "Just looking");
  const slides = await must("start", `${site.base}/slides`);
  assert.ok(!slides.includes("This is the end of the page"), slides);
  assert.match(slides, /doesn't scroll by itself/);
  assert.match(await must("scroll"), /Use look to see whether something moved/);
  assert.match(await must("look"), /How it works/);
  await must("quit", "Just looking");
  assert.match(await must("start", `${site.base}/turns`), /A tent for two[\s\S]*doesn't scroll by itself/);
  await must("quit", "Just looking");
});
