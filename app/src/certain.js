// How firmly each place, life event and crossing is known, and the words for it.
// The judgments and their support are in content/uncertain.json. Everyone else falls back to
// their evidence class, so a new person is never shown more firmly than the records allow.
import judged from "../content/uncertain.json"
import { el } from "./shared.js"
import { atHome } from "./settings.js"
import { holds } from "./links.js"

export const LINK = {
  Confirmed: { label: "Family link confirmed", means: "A record names this family link. It does not settle every date and place." },
  Probable: { label: "Family link probable", means: "The records fit, but none says so outright." },
  "Shared tree only": { label: "Shared tree only" },
  Conflict: { label: "Family link in doubt" },
}
const WORDS = {
  record: "Documented",
  likely: "Likely, not proven",
  split: "The records disagree",
  account: "By a family account",
  open: "Not confirmed by a record",
  named: "Named in a record",
  loose: "Not confirmed for this event",
  tree: "Shared tree only, not proven",
}
const FALLBACK = {
  open: "No record in this collection gives this place for the event.",
  tree: "It comes from a shared online tree. No record has been found for it yet.",
}
// The words above are for places that no record of the person names. What the records do say about a
// place comes from here. It changes the words only: nothing is shown as more certain for it.
let recordsNaming = () => null // set by weigh(), which has the records
const TELLS = { birth: /birth|baptism|christening/i, death: /death|burial|cemetery|grave|obituary/i, stay: /./ }
function inTheRecords(n, place, kind, year, state) {
  const all = recordsNaming(n, place)
  if (!all?.length) return { word: WORDS[state], text: FALLBACK[state] || "" }
  const quote = (r) => "“" + r.title + "”" + (r.year && !r.title.includes(r.year) ? " (" + r.year + ")" : ""),
    own = all.find((r) => r.year && r.year === year && TELLS[kind].test(r.kind + " " + r.title) && (kind === "stay" || r.people[0] === n)),
    near = all.reduce((a, r) => (Math.abs((r.year ?? 9999) - year) < Math.abs((a.year ?? 9999) - year) ? r : a))
  return {
    word: state === "tree" ? WORDS.tree : own ? WORDS.named : WORDS.loose,
    text: (state === "tree" ? "It comes from a shared online tree. " : "") + (own ? quote(own) + " names this place." : "Other records name this place, such as " + quote(near) + ". None has been matched to this event."),
  }
}
export const AREA = "The light marks the middle of the county or region."

// One person's birth or death place.
export function sureOf(p, kind) {
  const place = kind === "birth" ? p.raw.bp : p.raw.dp
  const note = judged.people[p.n]?.[kind]
  const mine = note && note.of === place ? note : null
  const named = !mine && judged.checked[p.n]?.[kind]?.of === place
  const state = !p.solid ? "tree" : mine ? mine.state : named ? "record" : "open",
    unsaid = !mine && !named ? inTheRecords(p.n, place, kind, kind === "birth" ? p.born : p.died, state) : null
  return {
    state,
    judged: !!mine,
    known: state === "record",
    label: mine?.label || "",
    word: unsaid ? unsaid.word : state === "account" && mine.by ? "By " + mine.by : WORDS[state],
    text: mine ? [mine.documented, mine.inferred].filter(Boolean).join(" ") : unsaid ? unsaid.text : FALLBACK[state] || "",
    silent: unsaid?.text === FALLBACK.open, // no record of theirs names the place at all
    event: mine?.event || "",
    when: mine?.when || "",
    year: mine?.year || "",
  }
}
export const crossingOf = (n) => judged.people[n]?.crossing || null

const stateName = (place) => (atHome(place.xy) ? place.name.split(", ").pop() : "")
// "Born in 1820", "Married in Oregon in 1861", "Died in Oregon after 1870"
function told(verb, date, place, skip) {
  const near = /^(about|before|after)\b/.exec(date || "")?.[1],
    year = /\d{4}/.exec(date || "")?.[0],
    where = skip ? "" : stateName(place)
  const when = /\d{4} or \d{4}/.test(date) ? "in " + date : year ? (near || "in") + " " + year : ""
  return [verb, where && "in " + where, when].filter(Boolean).join(" ")
}

// Works out which life event stands behind each end of a journey, and what is known of the trip.
// People who share a journey each have their own events, dates and certainty, so all of it is
// worked out for every traveler:
//   j.as(n)    { n, from, to, first, year, route, solid, family, branch, color } for that person,
//              or for the lead traveler when the journey is not theirs
//   j.tell(n)  makes the journey itself carry that person's side, for the view that draws it
export function weigh({ J, get, places, journeys, events, recordsOf, families, placesOf }) {
  const byName = new Map(places.map((p) => [p.name, p]))
  // A record that only may be about someone names no place for them, and tells of no event of theirs.
  const own = (n) => placesOf(n).flatMap((k) => (recordsOf.get(k) || []).filter((r) => holds(r.links.get(k))))
  // A person's records that name a place, whatever they say about it.
  const spelled = (name) => {
    const word = name.split(/,\s*/).find((t) => !/^(of|near|probably|possibly|about)$/i.test(t)) || name
    return new RegExp("(?<!\\p{L})" + word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?!\\p{L})", "iu")
  }
  recordsNaming = (n, place) => {
    if (!place) return null
    const word = spelled(place)
    return own(n).filter((r) => [r.place, r.title, r.says, r.transcript].some((t) => t && word.test(t)))
  }
  const origins = new Map((J.origins || []).map((o) => [o.n, o]))
  function eventAt(n, year, spot) {
    const p = get(n),
      child = get(n >> 1),
      mate = get(n ^ 1)
    const wed = p.raw.m || (n % 2 ? mate?.raw.m : null)
    const here = (name) => {
      const q = byName.get(name)
      return q && q.xy[0] === spot.xy[0] && q.xy[1] === spot.xy[1] ? q : null
    }
    const yearIn = (d) => +(/\d{4}/.exec(d || "")?.[0] || 0)
    let q
    if (p.born === year && (q = here(p.raw.bp))) {
      const s = sureOf(p, "birth")
      return { place: q, sure: s, what: told(s.event || "Born", s.year || p.raw.b, q, s.state === "split") }
    }
    if (wed && yearIn(wed[0]) === year && (q = here(wed[1]))) {
      const known = own(n).some((r) => (r.kind === "Marriage" && r.year === year) || (/marri/i.test(r.says) && r.says.includes(String(year))))
      const state = known ? "record" : p.solid ? "open" : "tree"
      const said = known ? { word: WORDS.record, text: "A record of the marriage supports this." } : inTheRecords(n, wed[1], "stay", year, state)
      return { place: q, sure: { state, known, label: "", ...said }, what: told("Married", wed[0], q) }
    }
    if (child?.born === year && (q = here(child.raw.bp))) {
      const s = sureOf(child, "birth"),
        who = (n >> 1) % 2 ? "Daughter" : "Son"
      return { place: q, sure: s, what: told(who + " " + child.short.split(" ")[0] + " " + (s.event || "born").toLowerCase(), s.year || child.raw.b, q, s.state === "split") }
    }
    if (p.died === year && (q = here(p.raw.dp))) {
      const s = sureOf(p, "death")
      return { place: q, sure: s, what: told("Died", p.raw.d, q) }
    }
    return null
  }
  function endOf(n, site, year) {
    const { solid } = get(n),
      found = eventAt(n, year, site),
      state = solid ? "open" : "tree",
      trip = crossingOf(n),
      // No birth, wedding or death stands behind this stop. The account of the crossing may, or a record of that year.
      sure = found?.sure || {
        state,
        known: false,
        label: "",
        ...(trip && spelled(site.title).test(trip.text) ? { state: solid && trip.by ? "account" : state, word: trip.by ? "By " + trip.by : "By the account of the crossing", text: trip.text } : inTheRecords(n, site.title, "stay", year, state)),
      },
      place = found?.place || site.place
    return {
      ...site,
      place,
      approx: place.approx,
      short: place.label,
      label: sure.label || place.label,
      title: sure.label || place.name,
      what: found?.what || "By " + year,
      sure,
      mark: markOf(sure, place.approx),
    }
  }
  function routeOf(n, j) {
    const trip = crossingOf(n),
      west = j.ocean && atHome(j.to.xy),
      dated = (k) => origins.get(k)?.crossed && !/^unknown/i.test(origins.get(k).crossed),
      // The shared tree may date only a companion's crossing. Then it says whose.
      by = dated(n) ? n : j.people.find(dated)
    if (trip && (west || (trip.state === "doubtful" && !j.ocean))) {
      const alone = trip.state === "documented" && j.party.some((k) => placesOf(k)[0] !== placesOf(n)[0] && crossingOf(k)?.state !== "documented")
      return {
        state: trip.state,
        title: { documented: "Crossing documented", reported: "Crossing reported", probable: "Crossing probable", doubtful: "Move in doubt" }[trip.state] || "Inferred from life events",
        text: trip.text + (alone ? " The others in this party are not named in it." : ""),
        by: trip.by || "",
        line: LINES[trip.state] || "broken",
        record: LINES[trip.state] ? trip.record || "" : "",
        when: trip.when || "",
        year: trip.year || 0,
        via: LINES[trip.state] ? trip.via || [] : [],
        told: trip.told || [0],
      }
    }
    return {
      state: "inferred",
      line: "broken",
      record: "",
      when: "",
      year: 0,
      via: [],
      told: [],
      title: "Inferred from life events",
      text: west && by ? "The shared tree gives the crossing " + (by === n ? "" : "of " + get(by).brief + " ") + "as " + origins.get(by).crossed + ". That has not been proved." : "No record found dates the " + (j.ocean ? "crossing" : "move") + ".",
      by: "",
    }
  }
  // The way in stretches, each as sure as it is known. An account of a voyage tells of the voyage: how
  // the traveler came to the first port, and went on from the last, is still inferred.
  function legsOf(j, { from, to, route }) {
    const stops = [from, ...route.via.map(({ place, at, when }) => ({ title: place, label: place.split(", ")[0], xy: [at[1], at[0]], approx: false, port: true, when, mark: route.line === "whole" ? "known" : "said", what: when, sure: { word: route.title + (route.by ? ", by " + route.by : ""), text: route.text } })), to]
    return stops.slice(1).map((end, i) => {
      const told = !route.via.length || route.told.includes(i),
        sea = !route.via.length || Math.abs(stops[i].xy[0] - end.xy[0]) > 30
      return { from: stops[i], to: end, line: told ? route.line : "broken", bend: sea ? j.bend : 0.3, slant: sea ? j.slant : 0 }
    })
  }
  for (const j of journeys) {
    const sides = new Map()
    for (const { n, from, to, first, year } of j.trips) {
      const { solid, branch, color } = get(n)
      sides.set(n, { n, from: endOf(n, from, first), to: endOf(n, to, year), first, year, route: routeOf(n, j), solid, family: branch == null ? "" : families[branch], branch, color })
    }
    delete j.trips
    // Someone with several places in the tree may have traveled under another of their numbers.
    j.as = (n) => sides.get(n) || sides.get(placesOf(n).find((k) => sides.has(k))) || sides.get(j.personId)
    // The year of the journey as a whole and its firmness stay: they place it among the others.
    j.tell = (n) => {
      const { from, to, route, family, branch, color } = j.as(n)
      Object.assign(j, { from, to, route, family, branch, color, legs: (j.as(n).legs ??= legsOf(j, j.as(n))) })
    }
    j.tell(j.personId)
  }
  for (const e of events) {
    const said = e.major && judged.events.find((x) => x.year === e.year && x.text === e.headline)
    if (said) e.headline = said.headline
  }
}

// ---------- how it looks
// One rule for lines and for the marks at their ends, the same as in the tree.
//   whole   a record documents it           thin    someone's account or a good fit says so
//   broken  worked out from life events     unlit   in conflict, or in doubt
// How exactly a place is known is a separate matter: a soft patch of light stands for an area.
const LINES = { documented: "whole", reported: "thin", probable: "thin", doubtful: "unlit" }
const markOf = (sure, area) => (sure.known ? (area ? "area" : "known") : sure.state === "account" ? "said" : sure.state === "split" ? "unlit" : "likely")

// What the hover, focus and touch explanation says about one end of a journey.
export function explain(end) {
  const s = end.sure
  const pin = end.approx ? AREA : s.known ? "" : s.label ? "The light stands at " + end.short + "." : ""
  return { title: end.label, word: s.word, lines: [s.text, pin].filter(Boolean) }
}
export function mark(host, kind, approx) {
  const m = el(host, "i", "mk mk-" + kind + (approx && kind !== "known" ? " mk-wide" : ""))
  m.setAttribute("aria-hidden", "true")
  return m
}
// The research notes refer to people by number. Readers know them by name.
export function plain(s, get) {
  const name = (n) => get(n)?.brief || n
  return s
    .replace(/\s\((\d+)(?:(?:,| to) \d+)*(?:, marked CHECK)?\)/g, (all, n) => (+n > 1500 && +n < 2030 && !/,| to /.test(all) ? all : ""))
    .replace(/\((\d+), born/g, "(born")
    .replace(/\b(through|for|as) (\d{3,5})(?: and (\d{3,5}))?\b/g, (all, w, a, b) => (get(a) ? w + " " + name(a) + (b ? " and " + name(b) : "") : all))
    .replace(/marked CHECK/g, "marked doubtful")
}
