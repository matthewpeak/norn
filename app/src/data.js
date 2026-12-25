// Turns data.json into the shapes the views need. Nothing here is written for a particular
// person or record, so the file can be rebuilt with more people, records or chapters.
import { atHome, branchColors, lineNames } from "./settings.js"
import { weigh } from "./certain.js"
import { createViewpoint, identityOf } from "./viewpoint.js"

// Strongest first. "group" is the group in data.json that shows the same people.
export const EVIDENCE = {
  Confirmed: { group: "proven", color: "#50ebc2", day: "#00765d", means: "A record names this family link." },
  Probable: { group: "probable", color: "#65acff", day: "#1757c4", means: "The records fit, but none says so outright." },
  "Shared tree only": {
    group: "tree",
    color: "#a4acba",
    day: "#565a66",
    means: "This comes from a shared online tree that anyone can edit. No record has been found for it yet.",
  },
  Conflict: { group: "conflict", color: "#ff6789", day: "#bf1646", means: "The records disagree with this link, so it may be wrong." },
}
export const gen = (n) => Math.floor(Math.log2(n))
// Fan and the drawings number their places as the tree does. Whose line a person is on is p.branch.
export const branchOf = (n) => (n < 4 ? null : (n >> (gen(n) - 2)) - 4)
export const neutral = "#c3cbd9"
const list = (x) => (Array.isArray(x) ? x : [])
const nick = (s) => /“([^”]+)”/.exec(s)?.[1]
// A title is not a first name: "Captain Dr. Ada" is Ada. "Major" can be a first name, and
// after "Mrs." may come her husband's, so those two stay.
const TITLE = /^(?:(?:Ancient Planter|Captain|Capt|Colonel|Col|Reverend|Rev|Doctor|Dr|Mr|Sir)\.?\s+)+(?=\S)/
const givenWords = (g) => (g || "").replace(TITLE, "").replace(/\s*“[^”]*”/g, "").replace(/\s*\([^)]*\)?/g, "").trim().split(/\s+/).filter(Boolean)
// "Marsh Sr" and "Marsh, Sr" are both the Marshes.
const surname = (s) => (s || "").replace(/,?\s+(Sr|Jr|II|III|IV)\.?$/, "")
// The names the chapters use for each person: "[44|Tom Marsh]" gives 44 that name.
function namesInChapters(chapters) {
  const said = new Map()
  for (const c of chapters)
    for (const t of list(c.text))
      for (const [, n, words] of t.matchAll(/\[(\d+)\|([^\]]+)\]/g)) {
        if (!said.has(+n)) said.set(+n, new Set())
        said.get(+n).add(words)
      }
  return said
}
function names(p, n, said) {
  const given = p.g && p.g !== "Unknown" ? p.g : ""
  const name = [given, p.s].filter(Boolean).join(" ") || "Name not known"
  if (p.st === "Living") {
    const first = nick(given) || given.split(" ")[0]
    return { name: first || name, full: name, short: first || name, brief: first || name }
  }
  const plain = given.replace(/\s*“[^”]*”/g, "").replace(/\s*\([^)]*\)?/g, "").trim()
  const first = plain.replace(TITLE, "").split(/\s+/)[0] || ""
  // Someone the chapters call by a middle name or a nickname goes by it everywhere.
  const called = [...givenWords(given).slice(1), nick(given)].find((g) => g && said?.has(g + " " + surname(p.s)))
  const short = [called || first, p.s].filter(Boolean).join(" ") || name
  return { name, full: name, short, called: called || "", brief: [plain, p.s].filter(Boolean).join(" ") || name }
}
// The shortest name that tells each of these people from the others in view. Give it the people
// who are named together and it returns, for each number, the name to show, the years when the
// name alone is not enough, and both as one text. "Tom Marsh" next to "Tom Quentin Marsh"
// becomes "Tom Q. Marsh" and "Tom Marsh, 1801–1870".
export function tellApart(people) {
  const out = new Map(),
    alike = new Map()
  for (const p of people) {
    const key = p.short.toLowerCase()
    if (!alike.has(key)) alike.set(key, new Set())
    alike.get(key).add(p)
  }
  const initials = (p) => {
    const family = p.raw?.s || "",
      given = family && p.brief.endsWith(family) ? p.brief.slice(0, -family.length).trim().replace(TITLE, "").split(/\s+/) : []
    if (given.length < 2) return p.brief
    return [given[0], ...given.slice(1).map((m) => [...m][0].toUpperCase() + "."), family].join(" ")
  }
  for (const set of alike.values()) {
    const group = [...set]
    for (const p of group) {
      const only = (form) => group.every((q) => q === p || form(q) !== form(p))
      let name = p.short,
        dated = false
      if (group.length > 1) {
        // A name without its middle name would fit the others too, so that person needs the years.
        const plain = p.brief === p.short || !!p.called
        if (!plain && only(initials)) name = initials(p)
        else if (!plain && only((q) => q.brief)) name = p.brief
        else dated = true
        if (dated && !p.years) name = p.brief
      }
      const years = dated ? p.years || "" : ""
      out.set(p.n, { name, years, text: years ? name + ", " + years : name })
    }
  }
  return out
}
function years(p) {
  if (p.st === "Living") return "Living"
  if (!p.y0 && !p.y1) return ""
  if (p.y0 && p.y1) return p.y0 + "–" + p.y1
  return p.y0 ? "b. " + p.y0 : "d. " + p.y1
}
// ---------- counting
// Every count of people in the app comes from tally(), over one population: the ancestors who
// are not living, each counted once. When two lines lead back to one person, that person has a
// place in the tree on each line, and counts under the strongest link among them. Two places
// hold one person when the name, birth year and death year all match.
// When the tree is seen as someone else, only their ancestors count, by the links on their own lines.
function census(people, view) {
  const levels = Object.keys(EVIDENCE)
  const rank = (n) => (levels.indexOf(people.get(n).status) + 1 || 99)
  const same = new Map(),
    places = new Map()
  for (const p of people.values()) {
    if (p.status === "Living") continue
    const key = identityOf(p.n, p.raw)
    if (!same.has(key)) same.set(key, [])
    same.get(key).push(p.n)
  }
  for (const ns of same.values()) {
    ns.sort((a, b) => view.drawn(b) - view.drawn(a) || rank(a) - rank(b) || a - b)
    for (const n of ns) places.set(n, ns)
  }
  // Every place one person holds in the tree, the one they are counted under first.
  const placesOf = (n) => places.get(n) || [n]
  function tally(ids = people.keys()) {
    const once = new Set()
    for (const n of ids) if (places.has(n) && view.mine(n)) once.add(places.get(n)[0])
    const list = [...once].sort((a, b) => a - b)
    const status = Object.fromEntries(levels.map((k) => [k, list.filter((n) => people.get(n).status === k)]))
    return { people: list, total: list.length, status }
  }
  return { tally, placesOf }
}
const km = (a, b) => {
  const r = Math.PI / 180,
    s = Math.sin(((b[1] - a[1]) * r) / 2) ** 2,
    t = Math.sin(((b[0] - a[0]) * r) / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s + Math.cos(a[1] * r) * Math.cos(b[1] * r) * t)))
}

// view: who is looking, from src/viewpoint.js. Without one, the person the tree starts with.
export function buildFamily(J, view = createViewpoint(J.people || {})) {
  J = view.retell(J)
  const people = new Map(),
    said = namesInChapters(list(J.chapters))
  for (const [key, p] of Object.entries(J.people || {})) {
    const n = +key,
      branch = view.branch(n)
    people.set(n, {
      n,
      raw: p,
      ...names(p, n, said.get(n)),
      relation: view.relation(n),
      years: years(p),
      born: p.y0 ?? null,
      died: p.y1 ?? null,
      status: p.st,
      branch,
      color: branch == null ? neutral : branchColors[branch],
      solid: n < 4 || p.st === "Confirmed" || p.st === "Probable",
      gen: view.drawn(n) ? view.depth(n) : gen(n),
      photo: p.photo?.f || null,
    })
  }
  const get = (n) => people.get(+n) || view.extra.get(n)
  // The four lines, by the name of whoever stands at the head of each. Null for a line with nobody.
  const families = view.heads.map((n, i) => (n || view.plain ? (view.plain && lineNames[i]) || surname(get(n)?.raw.s) || "Unknown" : null))
  const familyOf = (n) => (get(n)?.branch == null ? "" : families[get(n).branch])
  const { mine } = view
  const known = (ids) => list(ids).filter((n) => people.has(n))
  const { tally, placesOf } = census(people, view)
  const everyone = tally()

  // Records: the original index is kept because chapters, photos and links refer to it.
  const records = list(J.records).map((r, index) => {
    const ids = known(r.people)
    const lead = get(ids.find((n) => n > 3 && mine(n)) ?? ids.find((n) => n > 3) ?? ids[0])
    return {
      index,
      id: r.id || "r" + index,
      title: r.title || r.kind || "Record",
      kind: r.kind || "Other",
      year: Number.isFinite(r.year) ? r.year : null,
      place: r.place || "",
      images: list(r.images).length ? r.images : r.image ? [r.image] : [],
      says: r.says || "",
      why: r.why || "",
      transcript: r.transcript || "",
      caution: r.fit_note || "",
      citation: r.citation || "",
      people: ids,
      top: !!r.top,
      personId: lead?.n ?? null,
      name: lead?.brief || "",
      branch: lead?.branch ?? null,
      color: lead?.color || neutral,
      branches: [...new Set(ids.map((n) => get(n).branch))].filter((b) => b != null),
    }
  })
  const recordById = new Map(records.map((r) => [r.id, r]))
  const recordsOf = new Map()
  for (const r of records)
    for (const n of r.people) {
      if (!recordsOf.has(n)) recordsOf.set(n, [])
      recordsOf.get(n).push(r)
    }
  const stories = records
    .filter((r) => r.kind === "Story")
    .sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.index - b.index)

  const chapters = list(J.chapters).map((c, i) => {
    const said = [...new Set(list(c.text).flatMap((t) => [...t.matchAll(/\[(\d+)\|/g)].map((m) => +m[1])))].filter((n) => people.has(n)),
      focus = get(!c.focus || mine(c.focus) ? c.focus : (said.find(mine) ?? c.focus))
    return {
      i,
      key: c.key ?? c.title,
      title: c.title,
      when: c.when || "",
      year: +(/\b(1\d\d\d|20\d\d)\b/.exec(c.when || "")?.[1] || 0) || null,
      text: list(c.text),
      focus: focus?.n ?? null,
      branch: focus?.branch ?? null,
      color: focus?.color || neutral,
      record: recordById.get(c.rec) || null,
      bars: !!c.bars,
      people: said,
    }
  })
  const featured = new Set(chapters.flatMap((c) => c.people))

  // Lifetimes use real birth and death years only.
  const lives = []
  for (const p of people.values())
    if (p.n > 3 && p.born && p.died && p.died >= p.born && placesOf(p.n)[0] === p.n)
      lives.push({
        personId: p.n,
        name: p.brief,
        short: p.short,
        branch: p.branch,
        family: families[p.branch],
        color: p.color,
        born: p.born,
        died: p.died,
        known: !!p.photo || featured.has(p.n),
      })
  const thisYear = Math.max(new Date().getFullYear(), ...lives.map((l) => l.died))
  const minYear = Math.floor(Math.min(...lives.map((l) => l.born), thisYear - 100) / 10) * 10

  // An event belongs to the people its own words name, when it is certain who they are: each was
  // alive that year, and nobody else fits the same words as well.
  const exact = (words) => new RegExp("(?<!\\p{L})" + words + "(?!\\p{L})", "u")
  const safe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const nameKeys = [...people.values()]
    .filter((p) => p.n > 3 && p.raw.s && p.raw.g !== "Unknown" && (givenWords(p.raw.g).length || nick(p.raw.g)))
    .map((p) => {
      const given = givenWords(p.raw.g),
        family = surname(p.raw.s),
        mate = get(p.n ^ 1),
        partner = mate && mate.raw.g !== "Unknown" ? givenWords(mate.raw.g).filter((g) => g.length > 2) : [],
        firsts = [given[0], nick(p.raw.g), p.called].filter(Boolean),
        told = [...(said.get(p.n) || [])].filter((t) => t.includes(" ") && !given.join(" ").includes(t))
      const own = [p.brief, [...given, family].join(" "), ...firsts.map((f) => f + " " + family), ...told]
      // A wife is often written under her husband's name.
      const married = p.n % 2 && mate?.raw.s && surname(mate.raw.s) !== family ? firsts.map((f) => f + " " + surname(mate.raw.s)) : []
      const wed = +(/\d{4}/.exec((p.raw.m || mate?.raw.m)?.[0] || "")?.[0] || 0)
      return {
        p,
        wed,
        own: [...new Set(own)].map((k) => [exact(safe(k)), k.length]),
        married: married.map((k) => [exact(safe(k)), k.length]),
        // "Tom and Ada Marsh" names Tom Marsh first.
        pair: exact(safe(firsts.at(-1)) + " and \\p{Lu}\\p{L}+ " + safe(family)),
        size: (firsts.at(-1) + " " + family).length,
        // A middle name alone could be a stranger's. It counts only beside the partner's name.
        middle: given.slice(1).filter((g) => g.length > 2).map((g) => [exact(safe(g + " " + family)), (g + " " + family).length]),
        partner: partner.length ? exact("(?:" + partner.map(safe).join("|") + ")") : null,
      }
    })
  function whoIsIn(text, year) {
    const hits = []
    for (const k of nameKeys) {
      const { p } = k
      if ((p.born && p.born > year) || (p.died && p.died < year)) continue
      const find = (keys, how) =>
        keys
          .map(([re, size]) => ({ p, how, size, at: text.search(re) }))
          .filter((h) => h.at >= 0)
          .sort((a, b) => b.size - a.size)[0]
      const dated = p.born && p.died,
        withPartner = !!k.partner && k.partner.test(text)
      const hit =
        find(k.own, "own") ||
        find([[k.pair, k.size]], "own") ||
        (dated && (!k.wed || k.wed <= year) && find(k.married, "married")) ||
        (dated && withPartner && find(k.middle, "middle"))
      if (hit) hits.push({ ...hit, withPartner })
    }
    // One answer for each place in the words where a name stands, in the order they are named.
    const out = []
    for (const at of [...new Set(hits.map((h) => h.at))].sort((a, b) => a - b)) {
      let same = hits.filter((h) => h.at === at)
      const longest = Math.max(...same.map((h) => h.size))
      same = same.filter((h) => h.size === longest).filter((h, i, a) => a.findIndex((o) => placesOf(o.p.n)[0] === placesOf(h.p.n)[0]) === i)
      // Of two people with one name, the one whose partner is named too, or else the only one
      // with a record or a chapter. Never a guess between a father and son, Sr and Jr.
      if (same.length > 1 && same.some((h) => h.withPartner)) same = same.filter((h) => h.withPartner)
      if (same.length > 1 && same.every((h) => h.how === "own" && surname(h.p.raw.s) === h.p.raw.s)) same = same.filter(({ p }) => featured.has(p.n) || recordsOf.has(p.n))
      if (same.length === 1) out.push(same[0].p)
      // When the first name is not certain, neither is whose event this is.
      else if (!out.length) return []
    }
    return out
  }
  const life = new Map(lives.map((l) => [l.personId, l]))
  const asEvent = (id, year, headline, p, record, major, named) => ({
    ...(p ? life.get(p.n) : null),
    id,
    year,
    headline,
    major,
    record,
    personId: p?.n ?? null,
    people: record ? record.people : named.map((q) => q.n),
    name: p?.brief || headline,
    short: p?.short || headline,
    family: p ? familyOf(p.n) : "",
    branch: p?.branch ?? null,
    color: p?.color || neutral,
    born: p?.born ?? null,
    died: p?.died ?? null,
  })
  const events = list(J.events)
    .filter((e) => Number.isFinite(e?.[0]))
    .map(([year, text], i) => {
      const named = whoIsIn(text, year)
      return asEvent("e" + i, year, text, named.find((p) => mine(p.n)) || named[0], null, true, named)
    })
  for (const r of records)
    if (r.year && r.personId) {
      const there = r.people.map(get).filter((p) => p.born && p.died && p.born <= r.year && p.died >= r.year),
        alive = there.find((p) => mine(p.n)) || there[0]
      events.push(asEvent("s-" + r.id, r.year, r.title, alive || get(r.personId), r, false))
    }
  const told = (e) => (e.major ? 0 : e.record.kind === "Story" ? 1 : 2)
  events.sort((a, b) => a.year - b.year || told(a) - told(b))

  const places = list(J.places).map(([name, lat, lon, approx, ev], i) => ({
    i,
    name,
    xy: [lon, lat],
    approx: !!approx,
    label: name.split(/,\s*/).find((t) => !/^(of|near|probably|possibly|about)$/i.test(t)) || name,
    region: name.split(", ").slice(1).join(", "),
    events: list(ev).filter((e) => people.has(e[0])),
  }))
  const journeys = buildJourneys(J, { get, places, families, featured, placesOf, mine })
  weigh({ J, get, places, journeys, events, recordsOf, families, placesOf })
  for (const e of events) if (e.major) e.headline = view.tell(e.headline)

  // "people" counts each person once. "spots" holds all their places, for drawing.
  const groups = list(J.groups)
    .map((g) => {
      const status = Object.keys(EVIDENCE).find((k) => EVIDENCE[k].group === g.id) || ""
      const ids = status ? everyone.status[status] : tally(list(g.people)).people
      // Relatives outside the tree who served. Each is known by the person here they are related to.
      const kin = list(g.kin).filter((k) => mine(k.of))
      return { ...g, status, kin, people: ids, spots: ids.flatMap(placesOf).filter((n) => mine(n) && (!status || get(n).status === status)) }
    })
    .filter((g) => g.people.length || g.kin.length)
  return {
    J,
    view,
    people,
    get,
    families,
    familyOf,
    records,
    recordById,
    recordsOf,
    stories,
    chapters,
    featured,
    lives,
    events,
    places,
    journeys,
    groups,
    origins: list(J.origins),
    tally,
    placesOf,
    everyone,
    ancestors: everyone.total,
    generations: 1 + Math.max(...view.keys().map((n) => view.depth(n))),
    minYear,
    maxYear: thisYear,
  }
}

function buildJourneys(J, { get, places, families, featured, placesOf, mine }) {
  // A stop is known only when a named place sits at the same point and lists that person.
  const spots = new Map()
  for (const p of places) {
    const key = p.xy[1] + "," + p.xy[0]
    if (!spots.has(key)) spots.set(key, [])
    spots.get(key).push(p)
  }
  const placeAt = (n, [, lat, lon]) => {
    const all = spots.get(lat + "," + lon)
    return all?.find((p) => p.events.some((e) => e[0] === n)) || all?.[0] || null
  }
  const crossed = new Map(list(J.origins).filter((o) => o.crossed && !/^unknown/i.test(o.crossed)).map((o) => [o.n, o]))
  const trips = []
  for (const [key, stops] of Object.entries(J.routes || {})) {
    const p = get(key)
    if (!p) continue
    for (let i = 1; i < stops.length; i++) {
      const from = placeAt(p.n, stops[i - 1]),
        to = placeAt(p.n, stops[i])
      if (!from || !to || from === to) continue
      // "Italy" to "Tuscany, Italy" is a more exact address, not a move.
      if (from.name.endsWith(", " + to.name) || to.name.endsWith(", " + from.name)) continue
      const distance = km(from.xy, to.xy)
      if (distance < 25) continue
      const ocean =
        atHome(from.xy) !== atHome(to.xy) && (Math.abs(from.xy[0] - to.xy[0]) > 40 || distance > 4500)
      trips.push({ p, from, to, distance, ocean, first: stops[i - 1][0], year: stops[i][0] })
    }
  }
  trips.sort((a, b) => mine(b.p.n) - mine(a.p.n) || Number(b.p.solid) - Number(a.p.solid) || a.year - b.year)
  const merged = []
  const near = (a, b, reach) => a === b || a.name === b.name || (!a.approx && !b.approx && km(a.xy, b.xy) < reach)
  const kin = (a, b) => (a ^ 1) === b || a >> 1 === b || b >> 1 === a || a >> 1 === b >> 1
  for (const t of trips) {
    const home = merged.find((m) => {
      if (m.ocean !== t.ocean || Math.abs(m.year - t.year) > 30) return false
      if (m.from.name === t.from.name && m.to.name === t.to.name) return true
      return m.trips.some((x) => kin(x.p.n, t.p.n)) && near(m.from, t.from, 45) && near(m.to, t.to, 45)
    })
    if (home) {
      if (!home.trips.some((x) => x.p === t.p)) home.trips.push(t)
      home.year = Math.min(home.year, t.year)
      home.first = Math.max(home.first, t.first)
      if (home.first > home.year) home.first = home.trips[0].first
    } else merged.push({ ...t, trips: [t] })
  }
  const site = (p) => ({ label: p.label, title: p.name, xy: p.xy, approx: p.approx, place: p })
  return merged
    .map((m, i) => {
      const ids = m.trips.map((t) => t.p.n),
        lead = m.trips[0].p,
        // One number for each person, though two lines may lead back to one of them.
        party = ids.filter((n, k) => ids.findIndex((o) => placesOf(o)[0] === placesOf(n)[0]) === k)
      const note = ids.map((n) => crossed.get(n)).find((o) => m.ocean && o && atHome(m.to.xy))
      return {
        id: "j" + lead.n + "-" + m.year + "-" + i,
        personId: lead.n,
        people: ids,
        party,
        // Each traveler's own places and years. weigh() in certain.js turns them into what j.as(n) gives.
        trips: m.trips.map((t) => ({ n: t.p.n, from: site(t.from), to: site(t.to), first: t.first, year: t.year })),
        name: lead.brief,
        short: lead.short,
        branch: lead.branch,
        family: lead.branch == null ? "" : families[lead.branch],
        color: lead.color,
        first: m.first,
        year: m.year,
        from: site(m.from),
        to: site(m.to),
        ocean: m.ocean,
        kind: m.ocean ? "ocean" : atHome(m.from.xy) && atHome(m.to.xy) ? "land" : "europe",
        distance: m.distance,
        solid: m.trips.some((t) => t.p.solid),
        crossed: note?.crossed || "",
        doubt: note?.doubt || "",
        weight:
          (m.ocean ? 6 : 0) +
          (m.trips.some((t) => t.p.solid) ? 5 : 0) +
          (ids.some((n) => featured.has(n)) ? 4 : 0) +
          Math.min(4, party.length) +
          Math.min(3, m.distance / 700),
        // The curves only join two places. Different bows keep crossings from piling up.
        bend: m.ocean ? [1.05, 0.34, 0.74, -0.3, 1.3, 0.55, 0.12, 0.9][i % 8] : 0.45 + ((i * 0.37) % 0.6),
        slant: ((i * 0.61) % 0.32) - 0.16,
        phase: (i * 0.223) % 1,
      }
    })
    .sort((a, b) => a.year - b.year)
}

// When a person without dates should light up as the years play. This is a guess from their
// child's or their own death year. It drives the drawing only and is never shown as a date.
export function lightingYears(model) {
  const known = {}
  const by = (n) => {
    if (known[n]) return known[n]
    const p = model.people.get(n)
    if (p?.born) return (known[n] = p.born)
    if (n < 4) return (known[n] = model.maxYear - (n === 1 ? 10 : 20))
    const child = n < 8 ? model.maxYear - 73 : by(n >> 1)
    if (p?.died && p.died - 60 < child - 17) return (known[n] = p.died - 60)
    return (known[n] = child - 29)
  }
  return by
}

// Everyone in a group, plus the people who link them to the start of the tree.
export function groupScope(group, view) {
  if (!group) return null
  const members = new Set(group.spots),
    path = new Set([1, 2, 3].map(view.inSlot).filter((n) => n != null))
  for (const n of members) for (const k of view.path(n) || []) path.add(k)
  return { members, path }
}
// The people with an event at a place, each counted once, within the group in view.
export const peopleAt = (model, place, members) =>
  model.tally(place.events.map((e) => e[0]).filter((n) => !members || members.has(n)))
// The people between someone and the start of the tree, themselves first. Someone who is not in the
// tree as it is drawn now still has their line to the person it was made for.
export const pathToRoot = (n, view) => view.path(n) || Array.from({ length: gen(n) + 1 }, (_, i) => n >> i)
// Only the links on this line matter. How the people an outsider named are tied to the rest of
// the tree, further down, is no part of it.
const linksBelow = (n, view) => pathToRoot(n, view).filter((k) => k > 0 && !view.anchor(k))
export function brokenLink(model, n) {
  return linksBelow(n, model.view).find((k) => k > 3 && k !== n && model.get(k)?.raw.bad) || 0
}
export function provenTo(model, n) {
  let last = 0
  for (const k of linksBelow(n, model.view).reverse()) {
    const p = model.get(k)
    if (!p || !p.solid) break
    if (p.status !== "Living") last = k
  }
  return last
}
