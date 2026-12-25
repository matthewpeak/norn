// How a record and a person belong together. record.people says only that the two have something
// to do with each other. Here each pair gets one of four states, and the words that support it:
//   named     the record names this person, and it is known to be them
//   probable  very likely them
//   possible  someone of that name
//   context   about their world, without naming them
// Only the first two hold anything up: a family tie, an event, a place or a journey.
// The record's own words settle the plain cases. Everything they leave open was read by a person and
// is in content/matches.json. A new record that nobody has judged yet stands at the weaker state.
import judged from "../content/matches.json"

export const LINKS = {
  named: { label: "Named in this record", rank: 0 },
  probable: { label: "Probable match", rank: 1 },
  possible: { label: "Possible match · Identity unverified", rank: 2 },
  context: { label: "Not named in this record", rank: 3 },
}
export const UNSAID = "The record does not name this person."
export const holds = (link) => link?.state === "named" || link?.state === "probable"

const bare = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss")
const TITLE = /^(?:(?:Ancient Planter|Captain|Capt|Colonel|Col|Reverend|Rev|Doctor|Dr|Mr|Sir|Major)\.?\s+)+(?=\S)/
const family = (s) => bare(s).replace(/,?\s+(Sr|Jr|II|III|IV)\.?$/, "")
function apart(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let was = d[0]
    d[0] = i
    for (let j = 1; j <= b.length; j++) {
      const up = d[j]
      d[j] = Math.min(up + 1, d[j - 1] + 1, was + (a[i - 1] !== b[j - 1]))
      was = up
    }
  }
  return d[b.length]
}
// Clerks spell a surname as they hear it. The first letter and nearly all of the rest must agree.
function sounds(a, b) {
  a = a.toLowerCase()
  b = b.toLowerCase()
  return a === b || (a[0] === b[0] && Math.min(a.length, b.length) > 3 && apart(a, b) <= (b.length < 6 ? 1 : 2))
}
// [given name, how strong]: a first name or a nickname, else a middle name.
function givens(p) {
  const g = p.raw.g && p.raw.g !== "Unknown" ? bare(p.raw.g) : ""
  const plain = g.replace(TITLE, "").replace(/\s*“[^”]*”/g, "").replace(/\s*\([^)]*\)?/g, "").trim().split(/\s+/).filter(Boolean)
  const other = [...g.matchAll(/“([^”]+)”|\(([^)]*)\)/g)].flatMap((m) => (m[1] || m[2]).split(/\s+/)).filter((w) => /^\p{Lu}/u.test(w))
  return [...[plain[0], ...other, bare(p.called)].filter(Boolean).map((w) => [w, 2]), ...plain.slice(1).filter((w) => w.length > 2).map((w) => [w, 1])]
}
const wordsOf = (text) =>
  [...bare(text).matchAll(/[\p{L}'’-]+\.?/gu)].map((m) => {
    const w = m[0].replace(/\.$/, "")
    return { w: w.replace(/['’](s$)?/g, (all, own, at) => (own || at === w.length - 1 ? "" : all)), ends: text[m.index + m[0].length] === "\n" || (m[0].endsWith(".") && w.length > 4), at: m.index, to: m.index + w.length }
  })
// A given name with the surname close behind it: "Tom Marsh", "Tom Q. Marsh", "Tom and Ada Marsh".
function find(words, text, given, surnames) {
  let best = null
  for (let i = 0; i < words.length; i++)
    for (const [g, weight] of given) {
      const { w } = words[i]
      if (w !== g && !(g.length > 4 && w[0] === g[0] && apart(w, g) < 2)) continue
      for (let k = i + 1; k < words.length && k < i + 5 && !words[k - 1].ends; k++) {
        const next = words[k].w,
          proper = /^\p{Lu}/u.test(next)
        if (proper && surnames.some((s) => sounds(next, s))) {
          if (!best || weight > best.weight || (weight === best.weight && k - i < best.reach)) best = { weight, reach: k - i, at: words[i].at, text: text.slice(words[i].at, words[k].to) }
          break
        }
        if (!proper && next !== "and") break
      }
    }
  return best
}
// What the record's own words say of each of these people, or null where they leave it open.
export function readNames(record, people, mateOf) {
  const text = bare([record.title, record.says, record.transcript, record.citation, record.why].join("\n")),
    words = wordsOf(text),
    hits = new Map()
  for (const p of people) {
    const own = family(p.raw.s),
      mate = p.n % 2 ? family(mateOf(p.n)?.raw.s) : ""
    if (own) hits.set(p.n, find(words, text, givens(p), [own, mate].filter(Boolean)))
  }
  const likely = /^likely the same person/i.test(record.caution)
  return new Map(
    people.map(({ n }) => {
      const hit = hits.get(n)
      // One name that fits two of these people equally well names neither.
      if (!hit || [...hits].some(([k, h]) => k !== n && h && h.at === hit.at && h.weight >= hit.weight)) return [n, null]
      return [n, likely ? { state: "probable", why: record.caution.replace(/^[^:]*:\s*/, "") } : { state: "named", why: "It names “" + hit.text.replace(/\s+/g, " ").replace(/['’]s?$/, "") + "”." }]
    }),
  )
}
export function linkRecord(record, people, mateOf) {
  const entry = judged.records?.[record.id] || {},
    read = readNames(record, people, mateOf),
    links = new Map(people.map(({ n }) => [n, entry[n] ? { state: entry[n][0], why: entry[n][1] || UNSAID } : read.get(n) || { state: "context", why: UNSAID }])),
    all = [...links.values()]
  return { links, doubt: !!entry.doubt || (!all.some(holds) && all.some((l) => l.state === "possible")), doubtWhy: entry.doubt || "" }
}
