import { test } from "node:test";
import assert from "node:assert/strict";
import { onScreen } from "../skills/first-try/screen.mjs";

const PAGE = `- generic [active] [ref=e1] [box=0,0,1280,3000]:
  - link "Skip to content" [ref=e2] [box=8,-100,158,37]:
    - /url: "#main"
  - heading "Top" [level=1] [ref=e3] [box=40,40,400,60]
  - link "Half visible" [ref=e4] [cursor=pointer] [box=40,780,100,44]:
    - /url: /half
  - generic [ref=e5] [box=0,900,1280,500]:
    - heading "Below" [ref=e6] [box=40,920,400,60]
    - text: far down
  - contentinfo [ref=e7] [box=0,700,1280,60]: Fixed footer`;

test("only what is on screen is shown, with its children", () => {
  const out = onScreen(PAGE, 1280, 800);
  for (const seen of ["Top", "Half visible", "/half", "Fixed footer"]) assert.ok(out.includes(seen), seen);
  for (const hidden of ["Skip to content", "#main", "Below", "far down", "box="]) assert.ok(!out.includes(hidden), hidden);
});

test("refs survive, because the visitor needs them to tap", () => assert.match(onScreen(PAGE, 1280, 800), /Half visible" \[ref=e4\]/));

const lines = (page, hidden) => onScreen(page, 1280, 800, hidden);

test("a dialog, a note or a menu is shown even if the part around it has no height or has scrolled away", () => {
  const out = lines(`- banner [ref=e1] [box=0,-1400,1280,60]:
  - navigation [ref=e2] [box=0,0,1280,56]:
    - link "Prices" [ref=e3] [box=900,10,80,36]
- dialog "New project" [ref=e4] [box=0,2400,1280,0]:
  - heading "Name it" [level=2] [ref=e5] [box=440,200,400,40]
  - paragraph [ref=e6] [box=440,250,400,24]: You can change it later.
- dialog "Leave?" [ref=e7] [box=0,2400,1280,0]:
  - heading "Leave the page?" [level=2] [ref=e8] [box=440,900,400,40]`);
  for (const seen of ['link "Prices" [ref=e3]', 'dialog "New project" [ref=e4]', "Name it", "You can change it later."]) assert.ok(out.includes(seen), `${seen} in\n${out}`);
  for (const not of ["banner", "Leave"]) assert.ok(!out.includes(not), not);
});

test("a page whose own frame is only as tall as the window can still be read after scrolling", () => {
  const out = lines(`- generic [active] [ref=e1] [box=0,-1280,1280,800]:
  - main [ref=e2] [box=0,-1280,1280,2400]:
    - heading "Prices" [level=2] [ref=e3] [box=40,100,400,60]
  - generic [ref=e4] [box=0,0,0,0]:
    - contentinfo [ref=e5] [box=0,700,1280,60]: Call us`);
  for (const seen of ["Prices", "Call us"]) assert.ok(out.includes(seen), `${seen} in\n${out}`);
});

test("what the page itself cuts off is not read, though it has a size of its own", () => {
  const page = `- button "How long does it take?" [ref=e1] [box=40,100,600,48]
- paragraph [ref=e2] [box=40,148,600,72]:
  - text: Two days.
  - link "More" [ref=e3] [box=140,170,60,20]
- button "Where are you?" [ref=e4] [box=40,148,600,48]
- paragraph [ref=e5] [box=40,212,600,27]: In a small town.
- paragraph [ref=e6] [box=40,212,600,27]: Call us any time.`;
  // The last answer is closed too, and the line after it has the very same box. Then its words tell them apart.
  const out = lines(page, [["40,148,600,72"], ["140,170,60,20"], ["40,212,600,27", ["In a small town."]]]);
  for (const seen of ["How long does it take?", "Where are you?", "Call us any time."]) assert.ok(out.includes(seen), seen);
  for (const not of ["Two days", "More", "small town"]) assert.ok(!out.includes(not), not);
});

test("a frame is read where it stands on the page, and only as far as it shows", () => {
  const frame = (at, inside) => `- iframe "Booking" [ref=e1] [box=${at}]:\n${inside}`;
  const inside = `  - heading "Step 1" [ref=f1e1] [box=0,10,300,40]
  - heading "Step 2" [ref=f1e2] [box=0,1500,300,40]
  - iframe "Card" [ref=f1e3] [box=0,1600,300,100]:
    - heading "Card fee" [ref=f2e1] [box=0,20,300,40]
    - heading "Small print" [ref=f2e2] [box=0,200,300,40]`;
  const top = lines(frame("100,0,600,3000", inside));
  assert.ok(top.includes("Step 1") && !top.includes("Step 2"), top);
  const down = lines(frame("100,-1400,600,3000", inside));
  assert.ok(!down.includes("Step 1"), "scrolled past");
  for (const seen of ["Step 2", "Card fee"]) assert.ok(down.includes(seen), `${seen} in\n${down}`);
  assert.ok(!down.includes("Small print"), "below the edge of the frame inside");
  assert.ok(!lines(frame("100,900,600,3000", inside)).includes("Step 1"), "a frame below the screen");
});

test("the choices of a closed list are shown with it, but not a whole atlas", () => {
  const list = (y, names) => `- combobox "Country" [ref=e1] [box=40,${y},200,40]:\n${names.map((n) => `  - option "${n}" [box=0,0,0,0]`).join("\n")}\n- button "Next" [ref=e2] [box=40,300,80,40]`;
  const out = lines(list(100, ["Sweden", "Norway"]));
  for (const seen of ["Sweden", "Norway", "Next"]) assert.ok(out.includes(seen), `${seen} in\n${out}`);
  assert.ok(!lines(list(900, ["Sweden", "Norway"])).includes("Sweden"), "a list below the screen");
  const names = Array.from({ length: 200 }, (_, i) => `Country ${i}`);
  const long = lines(list(100, names).replace('"Country 150"', '"Country 150" [selected]'));
  assert.ok(long.split("\n").length < 40, long);
  for (const seen of ["Country 0", "Country 150", "more", "Next"]) assert.ok(long.includes(seen), seen);
});

test("of two parts in the same place, only the one out of sight is dropped", () => {
  const page = ["- paragraph [ref=e1] [box=10,10,50,20]: $9", "- paragraph [ref=e2] [box=10,10,50,20]: $90", '- paragraph [ref=e3] [box=90,10,50,20]: "9"', '- paragraph [ref=e4] [box=90,10,50,20]: "90"', '- button "Buy" [ref=e5] [box=10,90,50,20]', '- button "Buy two" [ref=e6] [box=10,90,50,20]'].join("\n");
  assert.equal(lines(page, [["10,10,50,20", ["$9"]], ["90,10,50,20", ["9"]], ["10,90,50,20", ["Buy"]]]), '- paragraph [ref=e2]: $90\n- paragraph [ref=e4]: "90"\n- button "Buy two" [ref=e6]');
});

test("a part that has faded out is dropped whole, also when it is built from pieces", () => {
  const quote = (n, a, b, c) => `- paragraph [ref=e${n}] [box=10,10,400,20]:
  - text: ${a}
  - strong [box=90,10,40,20]: ${b}
  - text: ${c}`;
  const page = [quote(1, "We could not", "open it", "on Mondays."), quote(2, "It saved us", "two days", "a week.")].join("\n");
  const out = lines(page, [["10,10,400,20", ["We could not open it on Mondays."]], ["90,10,40,20", ["open it"]]]);
  for (const seen of ["It saved us", "two days", "a week."]) assert.ok(out.includes(seen), `${seen} in\n${out}`);
  for (const not of ["We could not", "open it", "on Mondays."]) assert.ok(!out.includes(not), `${not} in\n${out}`);
});

test("a part that has shrunk to nothing is not read, but a drawn check box keeps its state", () => {
  const out = lines(`- heading "Lunch club" [level=1] [ref=e1] [box=40,40,400,60]
- strong [box=640,400,0,0]: You are in!
- button "Close" [box=640,400,0,0]: ×
- checkbox "Olives" [checked] [ref=e2] [box=40,300,0,0]`);
  for (const seen of ["Lunch club", 'checkbox "Olives" [checked]']) assert.ok(out.includes(seen), `${seen} in\n${out}`);
  for (const not of ["You are in", "Close"]) assert.ok(!out.includes(not), not);
});

test("a closed frame is not read, and each frame has closed parts of its own", () => {
  const frame = (n, at) => `- iframe [ref=e${n}] [box=${at}]:
  - button "What is in it?" [ref=f${n}e1] [box=0,0,300,40]
  - paragraph [ref=f${n}e2] [box=0,40,300,20]: Flour and salt ${n}.`;
  const out = lines([frame(1, "40,100,300,200"), frame(2, "40,400,300,200"), frame(3, "900,500,300,200")].join("\n"), [["0,40,300,20", undefined, "/40,400,300,200"], ["900,500,300,200"]]);
  assert.ok(out.includes("Flour and salt 1."), out);
  assert.ok(out.includes("[ref=f2e1]") && !out.includes("Flour and salt 2."), "closed in the second frame only");
  assert.ok(!out.includes("f3e"), "the third frame is closed itself");
});

test("what a film or a chart says to browsers that can't show it is not read, and the same words beside it are", () => {
  const out = lines(`- generic [ref=e1] [box=40,40,400,300]: Your browser does not support the video tag.
- text: "No soundPie: 3 of 4"
- paragraph [ref=e2] [box=40,400,400,24]: "Pie: 3 of 4"
- text: "Pie: 3 of 4"
- text: No sound today`, [["", "Your browser does not support the video tag.", "", ["40,40,300,150", "40,40,400,300"]], ["", "Pie: 3 of 4", "", ["40,350,50,50", "0,0,900,900"]], ["", "No sound", "", []]]);
  assert.equal(out, `- generic [ref=e1]\n- paragraph [ref=e2]: "Pie: 3 of 4"\n- text: "Pie: 3 of 4"\n- text: No sound today`);
});

test("something unseen that moves is known by its words, since its place has changed", () => {
  const page = `- heading "Meteor" [ref=e1] [box=0,0,1280,40]
- paragraph [ref=e2] [box=312,-491,656,1118]: Loading the stars
- paragraph [ref=e3] [box=0,60,1280,40]: Press space`;
  assert.equal(lines(page, [["12,-74,1256,284"], ["~", ["Loading the stars"], ""]]), `- heading "Meteor" [ref=e1]
- paragraph [ref=e3]: Press space`);
});

test("of a long text only the lines on screen are read, also between links and in quotes", () => {
  const page = `- generic [ref=e1] [box=0,-500,1280,3000]:
  - text: Gone. First seen, "second" seen.
  - link "More" [ref=e2] [box=0,300,50,20]
  - text: Third seen. Fourth later.
  - text: Fifth later.
- paragraph [ref=e3] [box=0,700,1280,300]: "One: two, three"
- paragraph [ref=e4] [box=0,790,1280,300]: Not yet
- paragraph [ref=e5] [box=0,10,1280,20]: Short`;
  const said = "Gone.Firstseen,secondseen.MoreThirdseen.Fourthlater.Fifthlater.";
  const out = lines(page, [["0,-500,1280,3000", said, "", undefined, [5, said.indexOf("Fourth")]], ["0,700,1280,300", "One:two,three", "", undefined, [0, 8]], ["0,790,1280,300", "Notyet", "", undefined, [0, 0]]]);
  assert.equal(out, `  - text: … First seen, "second" seen.
  - link "More" [ref=e2]
  - text: Third seen. …
- paragraph [ref=e3]: "One: two, …"
- paragraph [ref=e4]
- paragraph [ref=e5]: Short`);
});

test("on a phone, a page that is wider than the screen is read as far as the screen shows", () => {
  const page = `- columnheader "Boat" [ref=e1] [box=16,700,100,40]
- columnheader "Price" [ref=e2] [box=500,700,100,40]
- row "Day 1" [ref=e3] [box=16,100,600,40]`;
  const out = onScreen(page, 360, 732, [], [0, 300]);
  assert.ok(out.includes("Boat") && !out.includes("Price") && !out.includes("Day 1"), out);
});
