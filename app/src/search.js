// Finds people, places and records for what somebody typed, the closest first, and says why
// whenever the reason cannot be read off the result itself.
//   createSearch(model)(words, shown) -> { people, places, near, records }
//   people   [{ p, why }]: the whole name, then another name they went by, then part of a name
//   places   places whose name fits
//   near     [{ p, why }]: people tied to such a place by birth or death, but not by name
//   records  [{ r, why }]: by title, then by the people they name
import { holds, LINKS } from "./links.js"

const flat = (s) => (s || "").toLowerCase().replace(/[“”‘’"'.,]/g, "").replace(/\s+/g, " ").trim()
// "ö" and "oe" are one letter written two ways, so both are looked up as "o".
const plain = (s) => flat((s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")).replace(/([aou])e/g, "$1")
const KINDS = new Set(["county", "township", "city", "parish", "fort", "new", "west", "north", "south"]) // these fit too many places
const WHOLE = 5000
const OTHER = 4000
const PART = 3000

export function createSearch(model) {
  const { view } = model
  const wives = (p) => {
    const mate = p.n % 2 && p.n > 1 ? model.get(p.n ^ 1) : null
    return mate?.raw.s && p.raw.s && mate.raw.s !== p.raw.s ? mate.raw.s : ""
  }
  const chapters = new Map() // what the story calls people
  for (const c of model.chapters) for (const t of c.text) for (const [, n, words] of t.matchAll(/\[(\d+)\|([^\]]+)\]/g)) if (words.includes(" ")) chapters.set(+n, [...(chapters.get(+n) || []), words])
  const people = [...model.people.values()].map((p) => {
    const family = p.raw.s || "",
      own = p.brief.endsWith(family) ? p.brief.slice(0, -family.length).trim() : p.brief,
      nicks = [...(p.raw.g || "").matchAll(/“([^”]+)”|\(([^)]*)\)/g)].map((m) => m[1] || m[2]),
      firsts = [...new Set([p.called, own.split(" ")[0], ...nicks].filter(Boolean))],
      married = wives(p)
    return {
      p,
      whole: plain(p.brief),
      written: flat(p.brief),
      // Other names, each with the words that explain it.
      others: [
        ...firsts.map((f) => [f + " " + family, ""]),
        ...(chapters.get(p.n) || []).map((w) => [w, ""]),
        ...(married ? [...firsts, own].map((f) => [f + " " + married, "Married name · "]) : []),
      ].map(([name, how]) => ({ name, how, key: plain(name) })),
      parts: plain([p.brief, p.name, p.short, ...nicks].join(" ")),
      married: plain(married),
      years: [p.born, p.died].filter(Boolean).map(String),
      places: [p.raw.bp, p.raw.dp].filter(Boolean).map((name) => ({ name, key: plain(name) })),
    }
  })
  const records = model.records.map((r) => ({ r, title: plain([r.title, r.year, r.kind].join(" ")), names: r.people.filter((n) => holds(r.links.get(n))).map((n) => ({ n, key: plain(model.get(n).brief + " " + model.get(n).short) })) }))
  const places = model.places.filter((p) => p.events.length).map((p) => ({ p, key: plain(p.name) }))

  return function look(typed, shown) {
    const q = plain(typed),
      words = q.split(" ").filter(Boolean),
      starts = (text, w) => (" " + text).includes(" " + w),
      all = (text) => words.every((w) => text.includes(w))
    if (!words.length) return { people: [], places: [], near: [], records: [] }
    const found = [],
      near = []
    for (const x of people) {
      const { p } = x,
        // A year narrows a name down. It is never the only thing that fits.
        dated = words.filter((w) => /^\d{3,4}$/.test(w) && x.years.some((y) => y.startsWith(w))),
        rest = words.filter((w) => !dated.includes(w)),
        name = rest.join(" "),
        other = name && x.others.find((o) => o.key === name)
      const worth = (p.photo ? 12 : 0) + (p.solid ? 20 : 0) + (shown?.has(p.n) ? 40 : 0) - (view.mine(p.n) ? 0 : 60) - p.gen
      let score = 0,
        why = ""
      if (name && x.whole === name) score = WHOLE + (x.written === flat(typed) ? 100 : 0)
      else if (other) {
        score = OTHER
        // "Tom Marsh" for Thomas Marsh needs a word. Tom Q. Marsh does not.
        if (other.how || !rest.every((w) => starts(x.whole, w))) why = other.how ? other.how + other.name : "Also called " + other.name
      } else if (rest.length ? rest.every((w) => starts(x.parts, w)) : dated.length === words.length) score = PART + 200
      else if (rest.every((w) => x.parts.includes(w))) score = PART
      else if (x.married && rest.every((w) => starts(x.parts + " " + x.married, w))) {
        score = PART - 100
        why = "Married name · " + model.get(p.n ^ 1).raw.s
      }
      if (score) found.push({ p, why, score: score + worth })
      else {
        // The place alone, or a name and the place that goes with it: "Tom Springfield".
        const at =
          x.places.find((o) => all(o.key) && words.every((w) => starts(o.key, w))) ||
          x.places.find((o) => rest.every((w) => starts(o.key, w) || starts(x.parts, w)) && rest.some((w) => starts(o.key, w) && !starts(x.parts, w) && !KINDS.has(w)))
        if (at) near.push({ p, at, why: "Matched location · " + at.name, score: (all(at.key) ? 100 : 0) + worth })
      }
    }
    const best = (a, b) => b.score - a.score
    const papers = records
      .map(({ r, title, names }) => {
        const rank = (r.doubt ? 0 : 2) + (r.images.length ? 1 : 0)
        if (all(title)) return { r, why: r.doubt ? LINKS.possible.label : "", score: 100 + rank }
        const who = names.find((x) => all(x.key))
        return who ? { r, why: "Names " + model.get(who.n).brief, score: rank } : null
      })
      .filter(Boolean)
      .sort(best)
    return {
      people: found.sort(best),
      places: places.filter((x) => all(x.key)).map((x) => x.p).sort((a, b) => b.events.length - a.events.length),
      // Where names fit too, only a place with these very words in it is worth adding.
      near: near.filter((x) => !found.length || words.every((w) => (" " + x.at.key + " ").includes(" " + w + " "))).sort(best),
      records: papers,
    }
  }
}
