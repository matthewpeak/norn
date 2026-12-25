// The line of a document that matters most: where it stands on the scan, and one sentence about it.
// The places and their support are in content/lines.json, so another record needs an entry and no code.
import marked from "../content/lines.json"
import story from "../content/story.json"
import { tieOf } from "./ties.js"

// The pieces that were cut for the chapters serve here too. A photograph is always shown whole.
const cuts = new Map()
for (const { cover, details } of Object.values(story.chapters || {}))
  for (const cut of [cover?.cut, cover?.pair, ...(details || []).map((d) => d.cut)]) if (cut && !cuts.has(cut.rec)) cuts.set(cut.rec, { ...cut, box: cut.tight || cut.box })

// { page, size, box, ... } or null, when there is none or its page is no longer there.
export function lineOf(record) {
  const line = marked.records?.[record.id] || (record.kind === "Photo" ? null : cuts.get(record.id))
  return line && !record.doubt && record.images[line.page || 0] ? { ...line, page: line.page || 0 } : null
}
// What the line says for the family: the sentence of the link it proves, else its own. "" for none.
export function tellOf(record, model) {
  const line = lineOf(record),
    tie = line?.of && tieOf(line.of, model)
  return (tie?.record === record && tie.says) || line?.says || ""
}
// The part of the page that a card shows: the line, with the writing above and below it. wide is the
// shape of the room it has. Gives that part, the piece of the line seen in it, and where in it, as fractions.
function windowOn({ size: [W, H], box: [l, t, r, b] }, wide) {
  let w = Math.min(W, Math.max((r - l) * W * 1.1, (((b - t) * H) / 0.56) * wide)),
    h = w / wide
  if (h > H) h = H
  const x = Math.min(W - w, Math.max(0, ((l + r) / 2) * W - w / 2)),
    y = Math.min(H - h, Math.max(0, ((t + b) / 2) * H - h * 0.48))
  const part = [x / W, y / H, (x + w) / W, (y + h) / H],
    seen = [Math.max(l, part[0]), Math.max(t, part[1]), Math.min(r, part[2]), Math.min(b, part[3])]
  return { wide: w / h, part, seen, band: [(seen[0] * W - x) / w, (seen[1] * H - y) / h, (seen[2] * W - x) / w, (seen[3] * H - y) / h] }
}
export const onCard = (line) => windowOn(line, 1.22)
