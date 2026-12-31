// A visitor sees one screen at a time. This keeps the part of a page snapshot
// that is on screen now and drops the rest.

const BOX = / ?\[box=(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+)\]/;
/** A line up to its words, the name in it, and the words. */
const LINE = /^(\s*- '?[\w-]+(?: "((?:[^"\\]|\\.)*)")?(?: \[[^\]]*\])*'?)(?::(?: (.*))?)?$/;
/** The same up to its ref. */
const NAMED = /^(\s*- '?[\w-]+(?: "(?:[^"\\]|\\.)*")?(?: \[(?!ref=)[^\]]*\])* \[ref=[^\]]+\])/;
const MIN_VISIBLE = 8;
const MOST_CHOICES = 30;

/** The letters alone, without spaces and quotes, which a page and its snapshot write differently. */
const bare = (s = "") => s.replace(/[\s"'\\]+/g, "");
const says = (line) => (line.replace(BOX, "").match(LINE) ?? []).slice(2).map(bare);
const depthOf = (line) => line.search(/\S/);

/**
 * `hidden` names the boxes of what the page keeps out of sight, such as a closed answer, and the box of the frame it is in.
 * If something else has the very same box, the words of the hidden part come with it, cut after 120 characters. Words
 * without a box are what a film says to browsers that can't show it, with the boxes around the film. `from` is where the
 * screen begins on a page that is wider than a phone. Of a long text in one piece only some lines are on screen: such a box
 * comes with all its letters, and with the first and the last one that shows. `turns` has the boxes in each part that goes on by itself: its first
 * line that can be named gets a mark.
 */
export function onScreen(snapshot, width, height, hidden = [], [fromX, fromY] = [0, 0], turns = []) {
  const unmarked = new Set(turns);
  const words = (all) => all?.map((s) => ({ said: bare(s), cut: s.length >= 120 }));
  const closed = new Map(hidden.filter(([box, , , , shows]) => box && !shows).map(([box, all, frame = ""]) => [`${frame}/${box}`, words(all)]));
  const long = new Map(hidden.filter(([, , , , shows]) => shows).map(([box, said, frame = "", , [from, to]]) => [`${frame}/${box}`, { said, from, to, read: 0 }]));
  /** A line of a long text, as far as it is on screen. It may be one piece of it, or all of it with a little sign of its own around it. */
  const cut = (text, it) => {
    const [, head, , own = ""] = text.match(LINE) ?? [], all = bare(own), at = it.said.indexOf(all, it.read), more = all.indexOf(it.said);
    if (!all || (at < 0 && more < 0)) return text;
    if (at >= 0) it.read = at + all.length;
    const first = at < 0 ? -more : at, begins = it.from > 0 && first < it.from, ends = it.to < it.said.length && first + all.length > it.to;
    let i = first - 1, left = "";
    for (const c of own) {
      if (bare(c)) i++;
      if ((!it.from || i >= it.from) && (it.to === it.said.length || i < it.to)) left += c;
    }
    if (!bare(left)) return /^\s*- (text|generic( \[ref=[^\]]+\])?)$/.test(head) ? "" : head;
    const quote = /^".*"$/.test(own) ? '"' : "";
    left = (quote ? left.replace(/^"|"$/g, "") : left).trim();
    return `${head}: ${quote}${begins ? "… " : ""}${left}${ends ? " …" : ""}${quote}`;
  };
  // They stand in the line of the film, in one around it, or once on their own, perhaps together with their neighbours.
  const films = hidden.filter(([box]) => !box).map(([, said, frame = "", around = []]) => ({ said: bare(said), around: around.map((b) => `${frame}/${b}`), alone: true }));
  const unsaid = (text, key) => {
    const [, head, , own] = text.match(LINE) ?? [];
    let left = own ?? "";
    for (const film of films) {
      if (!(key ? film.around.includes(key) : film.alone) || !bare(left).includes(film.said)) continue;
      left = left.replace(new RegExp([...film.said].map((c) => c.replace(/[.*+?^${}()|[\]\\]/, "\\$&")).join(`[\\s"'\\\\]*`), "u"), "");
      film.alone = false;
    }
    return left === (own ?? "") ? text : bare(left) ? `${head}: ${left.trim()}` : head;
  };
  const among = (all, said) => !!said && all.some((w) => (w.cut ? said.startsWith(w.said) : said === w.said));

  const lines = snapshot.split("\n").filter((line) => line.trim());
  /** All that a line and the lines in it say. */
  const whole = (i) => {
    let all = says(lines[i]).join("");
    for (let j = i + 1; j < lines.length && depthOf(lines[j]) > depthOf(lines[i]); j++) all += says(lines[j]).join("");
    return all;
  };
  const away = (key, i) => {
    if (!closed.has(key)) return false;
    const gone = closed.get(key), [name, own] = says(lines[i]);
    return !gone || [name, own, whole(i)].some((said) => among(gone, said));
  };

  const kept = [];
  // The parts around a line, from the outside in: where each one starts, and the hole it is seen through.
  const around = [{ depth: -1, shown: true, frame: "", x: 0, y: 0, left: fromX, top: fromY, right: fromX + width, bottom: fromY + height }];
  let choices = 0;
  for (const [i, line] of lines.entries()) {
    const depth = depthOf(line);
    while (around.at(-1).depth >= depth) around.pop();
    const { shown, frame, x: x0, y: y0, ...hole } = around.at(-1);
    const part = { shown, frame, x: x0, y: y0, ...hole, depth, empty: "" };
    around.push(part);

    const [x, y, w, h] = line.match(BOX)?.slice(1).map(Number) ?? [];
    const box = w || h || x || y ? `${x},${y},${w},${h}` : "";
    let text = unsaid(line.replace(BOX, ""), box && `${frame}/${box}`);
    // Text without a place of its own belongs to the part right around it.
    if (box) part.long = long.get(`${frame}/${box}`);
    if (part.long && (box || /^\s*- text:/.test(text))) text = cut(text, part.long);
    const plain = /^\s*- generic( \[(active|ref=[^\]]+)\])*:$/.test(text);
    // A line without a place of its own, such as plain text or a choice in a closed list, goes with the part around it.
    // So does a check box without a size: a drawn one often hides the real one like that, and only that has the state.
    if (w || h || ((x || y) && !/^\s*- '?(checkbox|radio|switch)\b/.test(line))) {
      const [left, top] = [Math.max(hole.left, x0 + x), Math.max(hole.top, y0 + y)];
      const [right, bottom] = [Math.min(hole.right, x0 + x + w), Math.min(hole.bottom, y0 + y + h)];
      part.shown = right - left >= Math.min(MIN_VISIBLE, w || 1) && bottom - top >= Math.min(MIN_VISIBLE, h || 1) && !away(`${frame}/${box}`, i) && !away(`${frame}/~`, i);
      // Everything in a frame is measured from the frame's own corner. If the frame is closed, so is all that is in it.
      if (/^\s*- '?iframe\b/.test(line)) Object.assign(part, { frame: `${frame}/${box}`, x: x0 + x, y: y0 + y, left, top, right: part.shown ? right : left, bottom });
      // A dialog often has no height itself, while what is in it covers the page. Its line comes with the first piece of it.
      if ((!w || !h) && !plain) part.empty = text;
    }
    // Without a size at all, it is a part of a closed menu if its words say so.
    if (!box && BOX.test(line) && away(`${frame}/0,0,0,0`, i)) part.shown = false;
    if (!part.shown || !text || /^\s*- text$/.test(text)) continue;

    choices = /^\s*- '?option\b/.test(line) && !(w || h) ? choices + 1 : 0;
    if (choices > MOST_CHOICES && !line.includes("[selected]")) {
      if (choices === MOST_CHOICES + 1) kept.push(`${" ".repeat(depth)}- … and more`);
      continue;
    }
    if (plain) continue;
    for (const outer of around) if (outer.empty) { kept.push(outer.empty); outer.empty = ""; }
    const goes = box && NAMED.test(text) && [...unmarked].find((boxes) => boxes.includes(`${frame}/${box}`));
    if (goes) unmarked.delete(goes);
    kept.push(goes ? text.replace(NAMED, "$1 [scrolls]") : text);
  }
  return kept.join("\n");
}
