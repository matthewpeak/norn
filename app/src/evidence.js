// What a scan proves, and where on the scan it says so. The regions, the words and their support
// are in content/evidence.json, so another record needs an entry there and no code.
import marked from "../content/evidence.json"
import lines from "../content/lines.json"

// The passages marked on a record. A passage whose words are no longer in the transcript, word
// for word, keeps its place on the scan and loses only its emphasis in the text.
export function passagesOf(record, tell) {
  const entry = record && (marked.records[record.id] || theLine(record, tell))
  if (!entry) return []
  return entry.passages
    .filter((p) => p.page < record.images.length)
    .map((p) => ({
      ...p,
      aspect: entry.size[0] / entry.size[1],
      runs: p.words.map((w) => [record.transcript.indexOf(w), w.length]).filter(([at]) => at >= 0),
    }))
}
// The transcript cut where a passage starts or ends: [text, passage or null].
export function cutUp(text, passages) {
  const runs = passages.flatMap((p) => p.runs.map(([at, size]) => ({ at, to: at + size, p }))).sort((a, b) => a.at - b.at)
  const out = []
  let from = 0
  for (const r of runs) {
    if (r.at < from) continue
    if (r.at > from) out.push([text.slice(from, r.at), null])
    out.push([text.slice(r.at, r.to), r.p])
    from = r.to
  }
  if (from < text.length) out.push([text.slice(from), null])
  return out
}
// A record with one marked line and nothing more has that line for its passage: content/lines.json.
function theLine(record, tell) {
  const line = lines.records?.[record.id],
    shows = line?.words && tell?.(record)
  if (!shows) return null
  const [l, t, r, b] = line.box
  return { size: line.size, passages: [{ id: "line", page: line.page || 0, name: shows, outline: [[l, t], [r, t], [r, b], [l, b]], words: [line.words], shows, text: "" }] }
}
// The marked record that ties a person to their child or one of their parents, nearest first:
// { child, parent, says, quote, record, passage }.
export function tiesOf(n, model) {
  const out = []
  for (const [id, entry] of Object.entries(marked.records)) {
    const record = model.recordById.get(id)
    if (!record) continue
    for (const p of entry.passages) {
      const k = p.link
      if (k && k.parent >> 1 === k.child && (k.child === n || k.parent === n) && model.get(k.child) && model.get(k.parent)) out.push({ ...k, record, passage: p.id })
    }
  }
  return out.sort((a, b) => a.child - b.child)
}
