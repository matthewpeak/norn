// What happened, once each, however many records tell of it.
//   { id, keys, year, when, kind, headline, people, who, about, records, tells, place, sure, by, doubt, major, record }
// kind     birth, death, marriage, move, service, property, record or story
// people   everyone the event's records name, or very likely name, those it happened to first
// who      whose birth, death or marriage it is
// about    everyone it has to do with at all, for finding and filtering. Not to be lit up as a family.
// records  what tells of it, the leading one first. record is that one.
// keys     the headline and records it was made of, as content/events.json names them
// tells    records of another year that also tell of it
// sure     { state, word }: documented, probable, reported, possible, tree or open
// by       who tells it, when it rests on somebody's account
// doubt    nobody in the family is known to be the one it speaks of
// The judgments and what shows them are in content/events.json.
import judged from "../content/events.json"
import told from "../content/accounts.json"
import { LINKS, holds } from "./links.js"
import { crossingOf, sureOf } from "./certain.js"

export const KINDS = ["birth", "death", "marriage", "move", "service", "property", "record", "story"]
const BY_RECORD = { Birth: "birth", Death: "death", Marriage: "marriage", Deed: "property", Land: "property", Will: "property", Probate: "property", Service: "service", "Draft card": "service", Story: "story" }
const BY_WORDS = [
  ["birth", /\bis (born|baptized)\b/],
  ["marriage", /\bmarr(y|ies)\b/],
  ["death", /\bdies\b/],
]
const ONCE = new Set(["birth", "death", "marriage"]) // these happen once in a year to the same people
const kindOf = new Map(Object.entries(judged.kinds || {}).flatMap(([kind, ids]) => ids.map((id) => [id, kind])))
const yearIn = (d) => +(/\d{4}/.exec(d || "")?.[0] || 0)
const SURE = { documented: "Documented", probable: "Probable", possible: LINKS.possible.label }

export function gatherEvents({ J, records, get, mine, placesOf, whoIsIn, life, familyOf, neutral }) {
  const one = (n) => placesOf(n)[0],
    recordById = new Map(records.map((r) => [r.id, r])),
    wed = (n) => get(n).raw.m || get(n ^ 1)?.raw.m
  // Whose birth, death or marriage a record is about. Without a clear answer, nobody's.
  function whose(kind, r) {
    const told = judged.who?.[r.id]
    if (told) return told.filter((n) => holds(r.links.get(n)))
    const named = r.people.filter((n) => holds(r.links.get(n)))
    if (kind === "death" && r.kind === "Death") return named.filter((n) => get(n).died === r.year).slice(0, 1)
    if (kind === "marriage" && r.kind === "Marriage") {
      const husband = named.find((n) => n % 2 === 0 && named.includes(n + 1) && yearIn(wed(n)?.[0]) === r.year)
      if (husband) return [husband, husband + 1]
    }
    return []
  }
  const found = []
  ;(Array.isArray(J.events) ? J.events : []).forEach((e, i) => {
    if (!Number.isFinite(e?.[0])) return
    const [year, text] = e,
      key = year + " " + text,
      named = whoIsIn(text, year).map((p) => p.n),
      kind = kindOf.get(key) || BY_WORDS.find(([, words]) => words.test(text))?.[0] || "story"
    found.push({ key, id: "e" + i, year, text, kind, named, who: judged.who?.[key]?.filter((n) => get(n)) || (kind === "marriage" ? named.slice(0, 2) : ONCE.has(kind) ? named.slice(0, 1) : []), records: [] })
  })
  for (const r of records) {
    if (!r.year || !r.people.length) continue
    const kind = kindOf.get(r.id) || BY_RECORD[r.kind] || "record"
    found.push({ key: r.id, id: "s-" + r.id, year: r.year, text: "", kind, named: [], who: ONCE.has(kind) ? whose(kind, r) : [], records: [r] })
  }
  // Two tellings of one event come together. The headline leads.
  const same = new Map() // a key to the group it belongs to
  for (const g of judged.same || []) for (const k of g.of) same.set(k, g)
  const apart = new Set((judged.apart || []).flatMap((g) => g.of.slice(0, 1)))
  const events = [],
    home = new Map()
  for (const f of found) {
    const keys = [same.get(f.key), !apart.has(f.key) && f.who.length && ONCE.has(f.kind) && [f.kind, f.year, ...f.who.map(one).sort((a, b) => a - b)].join("|")].filter(Boolean)
    const e = keys.map((k) => home.get(k)).find((x) => x && x.year === f.year) || { ...f, keys: [], named: [], records: [], fresh: true }
    if (e.fresh) {
      delete e.fresh
      events.push(e)
    }
    for (const k of keys) if (!home.has(k)) home.set(k, e)
    e.keys.push(f.key)
    e.named.push(...f.named)
    e.records.push(...f.records)
    if (!e.who.length) e.who = f.who
  }
  const order = (kind) => (r) => (r.doubt ? -9 : 0) + (BY_RECORD[r.kind] === kind && r.kind !== "Story" ? 4 : 0) + (r.images.length ? 3 : 0) + (r.top ? 1 : 0)
  const eventOf = new Map()
  const out = events.map((e) => {
    const lead = order(e.kind)
    e.records.sort((a, b) => lead(b) - lead(a) || a.index - b.index)
    const tells = [...new Set(e.keys.flatMap((k) => judged.tells?.[k] || []))].map((id) => recordById.get(id)).filter((r) => r && !e.records.includes(r)),
      record = e.records[0] || null,
      major = !!e.text,
      once = (list) => [...new Set(list)],
      people = once([...e.who, ...e.named, ...e.records.flatMap((r) => r.people.filter((n) => holds(r.links.get(n))))]),
      about = once([...people, ...e.records.flatMap((r) => r.people)]),
      doubt = !e.named.length && !people.length && e.records.some((r) => r.doubt),
      lives = (n) => get(n).born && get(n).died && get(n).born <= e.year && get(n).died >= e.year,
      best = (list) => list.find((n) => mine(n) && lives(n)) ?? list.find(lives) ?? list.find((n) => n > 3 && mine(n)) ?? list.find((n) => n > 3) ?? list[0]
    // It is told about those it happened to, then those it names, then the one whose world it is.
    const n = doubt ? null : major && !e.records.length ? (e.named.find((k) => mine(k)) ?? e.named[0]) : (best(e.who) ?? best(people) ?? record?.personId),
      p = n == null ? null : get(n)
    const event = {
      ...(p ? life.get(p.n) : null),
      id: e.id,
      keys: e.keys,
      year: e.year,
      when: dateOf(e),
      kind: e.kind,
      headline: e.text || said(e) || record.title,
      people,
      who: e.who,
      about,
      records: e.records,
      record,
      tells,
      place: placeOf(e, record),
      doubt,
      major,
      personId: p?.n ?? null,
      name: p?.brief || "",
      short: p?.short || "",
      family: p ? familyOf(p.n) : "",
      branch: p?.branch ?? null,
      color: p?.color || neutral,
      born: p?.born ?? null,
      died: p?.died ?? null,
    }
    event.name ||= event.headline
    event.short ||= event.headline
    event.sure = sureness(event)
    // "By a descendant's account" is also given alone, for a line that says who tells it.
    const by = event.sure.state === "reported" && event.sure.word.replace(/^By /, "")
    event.by = by ? by[0].toUpperCase() + by.slice(1) : ""
    for (const r of e.records) eventOf.set(r, event)
    return event
  })
  // Two records of one event have two titles. It gets its own words, or else those that tell it as a story.
  function said({ kind, who, records }) {
    if (records.length < 2) return ""
    const [a, b] = [...who].sort((x, y) => x - y).map((n) => get(n).short)
    if (kind === "death" && a) return a + " dies"
    if (kind === "marriage" && b) return a + " marries " + b
    return records.find((r) => r.kind === "Story")?.title || ""
  }
  function dateOf({ kind, who, year }) {
    const p = who.length && get(who[0]),
      d = p && { birth: p.raw.b, death: p.raw.d, marriage: wed(p.n)?.[0] }[kind]
    return yearIn(d) === year ? d : String(year)
  }
  function placeOf({ kind, who, records, year }, record) {
    const known = (record?.place && record) || records.find((r) => r.place)
    if (known) return known.place
    const p = who.length && get(who[0])
    if (!p) return ""
    if (kind === "marriage") return yearIn(wed(p.n)?.[0]) === year ? wed(p.n)[1] || "" : ""
    return (kind === "birth" ? p.born === year && p.raw.bp : p.died === year && p.raw.dp) || ""
  }
  function sureness({ kind, year, who, people, records, tells, doubt, major }) {
    const as = (state, word = SURE[state]) => ({ state, word })
    if (doubt) return as("possible")
    // Someone's crossing is as sure as the account of it, not as the record that repeats it.
    if (kind === "move" && major) {
      const trip = people.map(crossingOf).find((t) => t?.text.includes(year))
      if (trip) return trip.state === "reported" ? as("reported", trip.by ? "By " + trip.by : "Reported") : as(trip.state === "documented" ? "documented" : "probable")
    }
    const all = [...records, ...tells],
      ask = who.length ? who : people,
      states = all.flatMap((r) => ask.map((n) => r.links.get(n)?.state))
    if (states.includes("named")) return as("documented")
    if (states.includes("probable")) return as("probable")
    if (all.length) return as(/^likely the same person/i.test(all[0].caution) ? "probable" : "documented")
    const life = who.length && (kind === "birth" || kind === "death") ? sureOf(get(who[0]), kind) : null
    if (life) return as(life.known ? "documented" : life.state, life.known ? SURE.documented : life.word)
    return as("open", "Not confirmed by a record")
  }
  const rank = (e) => (e.major ? 0 : e.record.kind === "Story" ? 1 : 2)
  out.sort((a, b) => a.year - b.year || rank(a) - rank(b))
  return { events: out, eventOf: (record) => eventOf.get(record) || null }
}

// ---------- accounts that differ
// { topic, summary, differs, accounts: [{ says, by, record }] }: "Reached the city in May 1820",
// "Sources differ on the day.", and what each source says. From content/accounts.json.
export function tellAccounts({ placesOf, recordById, eventOf }) {
  const all = (told.events || []).map((x) => ({
    people: x.people,
    event: x.event || "",
    topic: x.topic,
    oneSide: x.oneSide || "",
    summary: x.summary,
    differs: x.differs,
    accounts: x.accounts.map((a) => ({ says: a.says, by: a.by, record: recordById.get(a.record) || null })),
  }))
  // Every such event in one life, moves first.
  const ofPerson = (n) => {
    const places = placesOf(n)
    return all.filter((x) => x.people.some((k) => places.includes(k)))
  }
  // An event is told in different ways when its headline is listed, or when one of the sources is
  // a record of it and the kind and the people agree.
  const ofEvent = (e) =>
    all.find((x) => x.event && e.keys.includes(x.event)) ||
    all.find((x) => !x.event && x.topic === e.kind && (ONCE.has(e.kind) ? e.who : e.people).some((n) => ofPerson(n).includes(x)) && x.accounts.some((a) => a.record && eventOf(a.record) === e)) ||
    null
  return {
    accountsOf: (it, topic) => (it?.records ? ofEvent(it) : ofPerson(+(it?.n ?? it)).find((x) => !topic || x.topic === topic) || null),
    everyAccount: (n) => ofPerson(+(n?.n ?? n)),
  }
}
