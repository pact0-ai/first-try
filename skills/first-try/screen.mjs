// A visitor sees one screen at a time. This keeps the part of a page snapshot
// that is on screen now and drops the rest.

const BOX = / ?\[box=(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+)\]/;
const MIN_VISIBLE = 8;

export function onScreen(snapshot, width, height) {
  const kept = [];
  let droppedAt = Infinity;
  for (const line of snapshot.split("\n")) {
    if (!line.trim()) continue;
    const depth = line.search(/\S/);
    if (depth > droppedAt) continue;
    droppedAt = Infinity;
    const box = line.match(BOX);
    if (box) {
      const [x, y, w, h] = box.slice(1).map(Number);
      const tall = Math.min(y + h, height) - Math.max(y, 0);
      const wide = Math.min(x + w, width) - Math.max(x, 0);
      if (tall < Math.min(MIN_VISIBLE, h || 1) || wide < Math.min(MIN_VISIBLE, w || 1)) {
        droppedAt = depth;
        continue;
      }
    }
    const text = line.replace(BOX, "");
    if (/^\s*- generic( \[(active|ref=[^\]]+|cursor=pointer)\])*:$/.test(text) && !text.includes("cursor=pointer")) continue;
    kept.push(text);
  }
  return kept.join("\n");
}
