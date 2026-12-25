// Reads a loaded family and says, in plain words, what is wrong. Each answer is
//   { level: "error" | "look", where, says }
// An error stops the build. "look" is something that may well be right, but is worth a look.
import { existsSync } from "node:fs"
import { join } from "node:path"
import { CROSSING, EVENT_SURE, FORMAT, KINDS, SAYS, SURE } from "./format.mjs"
import { DEPTH, livingIn, sizeOf, yearOf } from "./load.mjs"
import { homeOf, makeData, plain, spotOf } from "./make.mjs"
import { matchesOf, sure } from "./match.mjs"

const DATE = /^(?:(?:about|before|after) )?(?:\d{1,2} )?(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* )?\d{4}(?: or (?:\d{1,2} )?(?:[A-Z][a-z]+ )?\d{4})?$/
const DAYS = { Jan: 31, Feb: 29, Mar: 31, Apr: 30, May: 31, Jun: 30, Jul: 31, Aug: 31, Sep: 30, Oct: 31, Nov: 30, Dec: 31 }
const quote = (s) => "“" + s + "”"
const distance = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}
const nearest = (word, all) => {
  let best = null,
    least = Math.max(2, word.length * 0.34)
  for (const w of all) {
    const k = distance(word.toLowerCase(), w.toLowerCase()) - (word[0] === w[0] ? 0.5 : 0)
    if (k <= least) [best, least] = [w, k - 0.01]
  }
  return best
}
const hint = (word, all) => {
  const w = nearest(String(word), all)
  return w ? " Did you mean " + quote(w) + "?" : ""
}
export const nameOf = (p, id) => [p?.given, p?.surname].filter(Boolean).join(" ") || id

export function checkFamily(family) {
  const { folder, settings, people, records, places, chapters, events, accounts, groups, viewpoint, at, numbers } = family,
    out = [],
    error = (where, says) => out.push({ level: "error", where, says }),
    look = (where, says) => out.push({ level: "look", where, says }),
    ids = Object.keys(people),
    recordIds = Object.keys(records),
    placeNames = Object.keys(places),
    who = (id) => nameOf(people[id], id),
    missing = new Map()

  // ---------- each field on its own
  function value(kind, v, where, name) {
    const wrong = (need) => error(where, quote(name) + " should be " + need + ", but it is " + JSON.stringify(v)?.slice(0, 60) + ".")
    if (kind === "text") {
      if (typeof v !== "string") wrong("text in quotation marks")
      else if (!v.trim()) look(where, quote(name) + " is empty. Leave it out, or fill it in.")
    } else if (kind === "number") typeof v === "number" && Number.isFinite(v) ? 0 : wrong("a number without quotation marks")
    else if (kind === "yes") typeof v === "boolean" ? 0 : wrong("true or false, without quotation marks")
    else if (kind === "color") /^#[0-9a-f]{6}$/i.test(v) ? 0 : wrong("a color like #65acff")
    else if (kind === "person") ids.includes(v) ? 0 : error(where, quote(name) + " names " + quote(v) + ", and nobody in people.json has that id." + hint(v, ids))
    else if (kind === "record") recordIds.includes(v) ? 0 : error(where, quote(name) + " names the record " + quote(v) + ", which is not in records.json." + hint(v, recordIds))
    else if (kind === "place") {
      if (typeof v !== "string") wrong("a place name")
      else if (!spotOf(places, v)) missing.set(v, [...(missing.get(v) || []), where])
    } else if (kind === "picture") {
      if (typeof v !== "string") wrong("a file name")
      else if (!existsSync(join(folder, "pictures", v))) error(where, "The picture " + quote(v) + " is not in " + join(folder, "pictures") + "/.")
      else if (!/\.(jpe?g|png|webp|gif)$/i.test(v)) error(where, "The picture " + quote(v) + " should be a JPEG, PNG, WebP or GIF file. Browsers do not show other kinds, and a PDF has to be turned into pictures first.")
    } else if (kind === "date") {
      if (typeof v !== "string") return wrong('text such as "12 Mar 1842"')
      if (!DATE.test(v)) return error(where, "The date " + quote(v) + " cannot be read. Write it like 12 Mar 1842, Mar 1842, 1842, about 1842, before 1842 or 1842 or 1843.")
      const m = /(\d{1,2}) ([A-Z][a-z]{2})[a-z]* \d{4}/.exec(v)
      if (m && +m[1] > DAYS[m[2]]) error(where, "There is no " + m[1] + " " + m[2] + ".")
      if (yearOf(v) > new Date().getFullYear()) error(where, "The date " + quote(v) + " is in the future.")
    } else if (kind.one) {
      const all = Array.isArray(kind.one) ? kind.one : Object.keys(kind.one)
      if (!all.includes(v)) error(where, quote(name) + " is " + quote(v) + ". It can be " + all.slice(0, -1).join(", ") + " or " + all.at(-1) + "." + hint(v, all))
    } else if (kind.list) {
      if (!Array.isArray(v)) return wrong("a list in square brackets")
      v.forEach((x, i) => value(kind.list, x, typeof kind.list === "object" && !kind.list.one && !kind.list.list ? where + ", " + name + " " + (i + 1) : where, name))
    } else if (v === null || typeof v !== "object" || Array.isArray(v)) wrong("a group of fields in { }")
    else if (kind.keyed) for (const [k, x] of Object.entries(v)) value(kind.keyed, k, where, name), value(kind.of, x, where + ", " + name + " " + quote(k), name)
    else fields(kind, v, where)
  }
  function fields(table, o, where) {
    for (const [k, v] of Object.entries(o)) {
      if (k === "about" || k === "weddings") continue
      if (!table[k]) error(where, "There is no field " + quote(k) + " here." + hint(k, Object.keys(table)))
      else value(table[k][0], v, where, k)
    }
    for (const [k, [, , must]] of Object.entries(table)) if (must && (o[k] === undefined || o[k] === "")) error(where, quote(k) + " is missing.")
  }
  fields(FORMAT["settings.json"].fields, settings, "settings.json")
  if (settings.root && !people[settings.root]) return out
  for (const id of ids) fields(FORMAT["people.json"].fields, people[id], who(id) + " (" + id + ")")
  for (const id of recordIds) fields(FORMAT["records.json"].fields, records[id], "Record " + quote(id))
  chapters.forEach((c, i) => fields(FORMAT["story.json"].fields.chapters[0].list, c, "Chapter " + quote(c.title || i + 1)))
  events.forEach((e, i) => fields(FORMAT["events.json"].fields, e, "Event " + (i + 1)))
  accounts.forEach((x, i) => fields(FORMAT["accounts.json"].fields, x, "accounts.json, " + quote(x.summary || i + 1)))
  groups.forEach((g, i) => fields(FORMAT["groups.json"].fields, g, "Group " + quote(g.name || i + 1)))
  viewpoint.forEach((v, i) => {
    const where = "viewpoint.json, " + (i + 1)
    fields(FORMAT["viewpoint.json"].fields, v, where)
    for (const [, id] of String(v.as || "").matchAll(/\{([^}]+)\}/g)) if (!["first", "shared"].includes(id) && !people[id]) error(where, "has {" + id + "}, and nobody in people.json has that id." + hint(id, ids))
    if (v.says && !JSON.stringify([people, records, chapters, groups, events]).includes(JSON.stringify(v.says).slice(1, -1))) error(where, "changes " + quote(v.says) + ", which is not written anywhere. Copy it exactly.")
  })
  for (const [file, k] of family.twice) error(file, quote(k) + " is there twice. The later one hides the earlier.")
  // What follows takes the shape of every field for granted.
  if (out.some((f) => f.level === "error")) return out
  if (settings.lines && settings.lines.length !== 4) error("settings.json", "“lines” needs four entries, one for each grandparent. Use {} for a line that keeps its own name and color.")
  if (settings.home?.box && settings.home.box.length !== 4) error("settings.json", "The box of “home” needs four numbers: west, south, east, north.")
  for (const [name, v] of Object.entries(places)) {
    const [lat, lon] = Array.isArray(v) ? v : v?.at || []
    if (typeof lat !== "number" || typeof lon !== "number") error("places.json", quote(name) + " needs [latitude, longitude].")
    else if (Math.abs(lat) > 90 || Math.abs(lon) > 180) error("places.json", quote(name) + " has a position that is not on the globe. Latitude comes first.")
  }
  for (const [v, where] of missing)
    look("places.json", quote(v) + " has no position, so it is not on the map (" + where[0] + (where.length > 1 ? " and " + (where.length - 1) + " more" : "") + ")." + hint(v, placeNames))

  // ---------- the tree
  for (const loop of family.loops) error("people.json", "Someone is their own ancestor: " + loop.map(who).join(", whose parent is ") + ".")
  for (const id of family.tooFar) look(who(id), "is further back than " + DEPTH + " generations, which is as far as the tree is drawn.")
  const alone = ids.filter((id) => !numbers.has(id))
  if (alone.length) look("people.json", alone.length + (alone.length === 1 ? " person is not an ancestor" : " people are not ancestors") + " of the root and will not be shown: " + alone.slice(0, 6).map(who).join(", ") + (alone.length > 6 ? " and others" : "") + ". Brothers and sisters belong in “siblings”.")
  for (const n of [2, 3]) if (!at.has(n)) error("people.json", "The root needs both parents, even if one is only {}: the four lines start from them.")
  for (const n of [4, 5, 6, 7]) if (at.has(n >> 1) && !at.has(n)) error("people.json", "The tree is drawn as four grandparent lines, and " + who(at.get(n >> 1)) + " has no " + (n % 2 ? "mother" : "father") + ". Add a person, even one with no name.")
  const living = livingIn(family)
  const matches = new Map(recordIds.map((id) => [id, matchesOf(family, id)])),
    names = (id, n) => sure(matches.get(id).get(n))
  const named = new Map() // child id + parent id: records naming both
  for (const [rid, r] of Object.entries(records)) for (const a of r.people) for (const b of [people[a]?.father, people[a]?.mother]) if (b && names(rid, a) && names(rid, b)) named.set(a + " " + b, rid)
  const marked = new Set(Object.values(records).flatMap((r) => (r.marks || []).filter((m) => m.link).map((m) => m.link.child + " " + m.link.parent)))
  for (const [n, id] of at) {
    const p = people[id],
      child = at.get(n >> 1),
      c = people[child],
      label = who(id) + " (" + id + ")",
      y0 = yearOf(p.born?.date),
      y1 = yearOf(p.died?.date)
    if (p.father && p.father === p.mother) error(label, "has the same person as father and mother.")
    if (living(id)) {
      if (!p.living) look(label, "has no death and may still be alive, so only a first name is shown. If they have died, add “died” or \"dead\": true. If they are alive, add \"living\": true.")
      if (p.living && (p.died || p.buried)) error(label, "is marked living and also has a death.")
      if (n > 1 && !p.given && p.living) look(label, "is living and has no first name.")
      continue
    }
    if (y0 && y1 && y1 < y0) error(label, "died in " + y1 + ", before being born in " + y0 + ".")
    if (y0 && y1 && y1 - y0 > 105) look(label, "would have lived " + (y1 - y0) + " years.")
    const by = yearOf(c?.born?.date)
    if (y0 && by && !living(child)) {
      const age = by - y0
      const say = p.sure === "conflict" ? null : age < 13 || age > (n % 2 ? 52 : 80) ? (p.sure === "confirmed" ? error : look) : null
      say?.(label, "would have been " + age + " when " + who(child) + " was born. Check both dates, or mark the link “conflict”.")
      if (y1 && y1 + (n % 2 ? 0 : 1) < by && p.sure !== "conflict") error(label, "died in " + y1 + ", before " + who(child) + " was born in " + by + ". Check both dates, or mark the link “conflict”.")
    }
    const wed = yearOf(p.married?.date)
    if (wed && ((y0 && wed - y0 < 13) || (y1 && wed > y1))) error(label, "was married in " + wed + ", which does not fit a life of " + (y0 || "?") + " to " + (y1 || "?") + ".")
    const unnamed = recordIds.find((k) => records[k].people.includes(id) && records[k].people.includes(child))
    if (p.sure === "confirmed" && c && !living(child) && !named.has(child + " " + id) && !marked.has(child + " " + id) && !p.tie)
      error(label, "is marked confirmed as a parent of " + who(child) + ", but no record " + (unnamed ? "names" : "lists") + " them both. " + (unnamed ? "The record " + quote(unnamed) + " lists both, but its words do not give both names: write them into “says” or “transcript”, or settle it in its “matches”." : "Add the record that names the link, or mark it “probable”."))
    if (p.crossing?.record && !names(p.crossing.record, id)) error(label, "crossed by the record " + quote(p.crossing.record) + ", which does not name them.")
    if (p.tie && !c) look(label, "has a “tie”, and no child in the tree to be tied to.")
    if (p.tie?.record && c && !(names(p.tie.record, id) && names(p.tie.record, child))) error(label, "is tied to " + who(child) + " by the record " + quote(p.tie.record) + ", which does not name them both.")
    if (p.tie && ["tree", undefined].includes(p.sure)) look(label, "has a “tie” that says what shows the link, but is only marked “tree”. If a record names it, mark it “confirmed”.")
    if (p.tie && living(child)) look(label, "has a “tie” to " + who(child) + ", who is living, so it is not shown.")
    if (p.sure === "conflict" && !p.note) look(label, "is marked “conflict” with no “note” to say what disagrees.")
    if (p.wrong && p.sure !== "conflict") error(label, "has “wrong”, which needs \"sure\": \"conflict\" as well.")
    if (p.photo && records[p.photo]) {
      if (records[p.photo].kind !== "Photo") error(label, "has the photo " + quote(p.photo) + ", which is not a record of kind Photo.")
      else if (!records[p.photo].people?.includes(id)) error(label, "has the photo " + quote(p.photo) + ", which does not list them among its people.")
      else if (!records[p.photo].pictures?.length) error(label, "has the photo " + quote(p.photo) + ", which has no picture.")
    }
    for (const k of ["born", "died"]) {
      const e = p[k]
      if (e?.sure && e.sure !== "open" && !e.place) error(label, "“sure” under “" + k + "” is about the place, and there is none.")
      if (e?.sure && !["record", "open"].includes(e.sure) && !e.known && !e.guess) look(label, "does not say why the " + (k === "born" ? "birth" : "death") + " place is only “" + e.sure + "”. Add “known” or “guess”.")
      if (e?.event && (!e.sure || e.sure === "open")) look(label, "has a birth date that is of something else, “" + e.event + "”. That shows only when the place and its “sure” are given.")
      if (e?.when && !e.event) look(label, "has “when” under “born” without “event”, which says what that date is of.")
      if (e?.sure === "account" && !e.by) look(label, "has a " + (k === "born" ? "birth" : "death") + " place by an account, but “by” does not say whose.")
    }
  }

  // ---------- pieces of pictures, and words from them
  function box(where, b, name = "box") {
    if (b === undefined) return
    if (b.length !== 4 || b.some((v) => !(v >= 0 && v <= 1)) || b[0] >= b[2] || b[1] >= b[3]) error(where, quote(name) + " should be [left, top, right, bottom], as fractions of the picture from 0 to 1, but it is " + JSON.stringify(b) + ".")
  }
  function once(where, w, r) {
    if (!w) return
    const times = (r.transcript || "").split(w).length - 1
    if (times !== 1) error(where, "quotes " + quote(w) + ", which is in the transcript " + (times ? times + " times. Quote more of the line, so it fits one place." : "nowhere. Copy it exactly."))
  }
  const even = (s) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
  function cut(where, c) {
    if (!c) return
    const r = records[c.record]
    if (!(r.pictures || [])[c.page || 0]) error(where, "cuts from picture " + (c.page || 0) + " of the record " + quote(c.record) + ", which has " + (r.pictures?.length || 0) + ". Counting starts at 0.")
    box(where, c.box)
    box(where, c.tight, "tight")
  }

  // ---------- the living, wherever they are mentioned
  const alive = ids.filter((id) => numbers.has(id) && living(id)),
    mentions = alive.filter((id) => people[id].given && people[id].surname).map((id) => [id, new RegExp("(?<!\\p{L})" + people[id].given.replace(/\s*“[^”]*”/g, "").split(" ")[0].replace(/[^\p{L}-]/gu, "") + "\\s+(?:\\S+\\s+){0,2}" + people[id].surname.replace(/[^\p{L} '-]/gu, "") + "(?!\\p{L})", "u")])
  const scan = (where, o) => {
    if (!mentions.length) return
    const text = JSON.stringify(o)
    for (const [id, rx] of mentions) if (rx.test(text)) look(where, "names " + who(id) + ", who is living. The text is shown as written, so take the name out unless they agree.")
  }
  for (const id of recordIds) {
    const r = records[id],
      where = "Record " + quote(id)
    for (const n of r.people || []) if (people[n] && numbers.has(n) && living(n)) error(where, "lists " + who(n) + ", who is living. Take them off “people”.")
    if (Array.isArray(r.people) && !r.people.length) error(where, "names nobody. Records are found through their people.")
    if (r.people?.length && r.people.every((n) => people[n] && !numbers.has(n))) look(where, "names only people who are not in the tree, so it cannot be opened from anyone.")
    const y = r.year
    for (const n of r.people || []) {
      const p = people[n]
      if (y && p && yearOf(p.born?.date) > y && !["Story", "Photo"].includes(r.kind)) error(where, "is from " + y + ", before " + who(n) + " was born in " + yearOf(p.born.date) + ".")
    }
    if (y && ["Census", "Marriage", "Draft card"].includes(r.kind)) for (const n of r.people || []) if (yearOf(people[n]?.died?.date) && yearOf(people[n].died.date) < y && !(r.kind === "Marriage" && r.people.some((k) => people[k]?.father === n || people[k]?.mother === n))) look(where, "is from " + y + ", but " + who(n) + " died in " + yearOf(people[n].died.date) + ".")
    // How it belongs to each of them.
    const mine = matches.get(id),
      lost = [...mine].filter(([, m]) => !m.from).map(([n]) => n)
    for (const n of Object.keys(r.matches || {})) if (!r.people.includes(n)) error(where, "says in “matches” how it belongs to " + who(n) + ", who is not among its “people”.")
    for (const [n, m] of Object.entries(r.matches || {})) if (["probable", "possible"].includes(m.is) && !m.why) error(where, "is only a “" + m.is + "” match for " + who(n) + ", and “why” is missing. It is shown beside the name.")
    if (r.doubt) for (const [n, m] of mine) if (sure(m)) error(where, "is in “doubt”, but " + (m.from === "family" ? "its “matches” say" : "its words say") + " that it is about " + who(n) + ". Mark them “possible” in “matches”, or take out “doubt”.")
    if (lost.length && !r.doubt) look(where, "lists " + lost.map(who).join(", ") + ", but its words do not give the name, so it is shown as not naming " + (lost.length > 1 ? "them" : "this person") + ". If it does, write the name into “says” or “transcript”, or settle it in “matches”.")
    if (r.event?.kind && !r.year) look(where, "tells of an event but has no year, so it is not on the timeline.")
    for (const n of r.event?.who || []) if (numbers.has(n) && !living(n) && !names(id, n)) error(where, "says that its event is about " + who(n) + ", whom it does not name.")
    if (r.event?.with?.includes(id)) error(where, "is listed as another record of its own event.")
    if (r.line) {
      if (!(r.pictures || [])[r.line.page || 0]) error(where, "has its “line” on picture " + (r.line.page || 0) + ", and the record has " + (r.pictures?.length || 0) + ". Counting starts at 0.")
      box(where + ", line", r.line.box)
      once(where + ", line", r.line.words, r)
      if (!r.line.says && !r.line.parent) look(where, "has a “line” that says nothing. Add “says”, or “parent” when it proves a family link.")
      if (r.line.parent && !r.people.some((k) => people[k].father === r.line.parent || people[k].mother === r.line.parent)) error(where, "has a “line” that proves " + who(r.line.parent) + " to be a parent, but it lists none of their children.")
    }
    for (const g of r.signatures || []) {
      const spot = where + ", signature of " + who(g.person),
        file = (r.pictures || [])[g.page || 0],
        size = file && sizeOf(join(folder, "pictures", file)),
        [l, t, w, h] = g.box
      if (!file) error(spot, "is on picture " + (g.page || 0) + ", and the record has " + (r.pictures?.length || 0) + ". Counting starts at 0.")
      else if (g.box.length !== 4 || w <= 1 || h <= 1) error(spot, "needs a box of four numbers in pixels: left, top, width, height.")
      else if (size && (l < 0 || t < 0 || l + w > size[0] || t + h > size[1])) error(spot, "has a box that leaves the picture, which is " + size.join(" by ") + " pixels.")
      if (!r.people.includes(g.person)) error(spot, "is on a record that does not list them.")
      for (const p of g.strokes || []) {
        const points = p.trim().split(/\s+/).map((q) => q.split(",").map(Number))
        if (points.length < 2 || points.flat().some((v) => !Number.isFinite(v)) || points.some((q) => q.length !== 2)) error(spot, "has the stroke " + quote(p.slice(0, 40)) + ". Write at least two points like “12,80 40,22”.")
        else if (points.some(([x, y]) => x < -8 || y < -8 || x > w + 8 || y > h + 8)) error(spot, "has a stroke that leaves its box. Points are counted from the corner of the box, not of the picture.")
      }
    }
    if (r.kind === "Photo" && !r.pictures?.length) error(where, "is a photo without a picture.")
    if (!r.citation) look(where, "has no “citation”, so nobody else can find it.")
    if (r.highlight && !r.pictures?.length) look(where, "is a highlight without a picture. Highlights shows only records with one.")
    scan(where, r)
    for (const m of r.marks || []) {
      const spot = where + ", mark " + quote(m.id)
      if (!(r.pictures || [])[m.page || 0]) error(spot, "is on picture " + (m.page || 0) + ", and the record has " + (r.pictures?.length || 0) + ". Counting starts at 0.")
      for (const v of [...(m.outline || []).flat(), ...(m.frame || [])]) if (!(v >= 0 && v <= 1)) error(spot, "has the corner " + v + ". Corners are fractions of the picture, from 0 to 1.")
      if ((m.outline || []).length < 3) error(spot, "needs an outline of at least three corners.")
      for (const w of [...(m.words || []), ...(m.link?.quote ? [m.link.quote] : [])]) once(spot, w, r)
      if (m.link && people[m.link.child] && people[m.link.child].father !== m.link.parent && people[m.link.child].mother !== m.link.parent) error(spot, "links " + who(m.link.child) + " to " + who(m.link.parent) + ", who is not their parent in people.json.")
      for (const n of m.link ? [m.link.child, m.link.parent] : []) if (people[n] && !r.people?.includes(n)) error(spot, "is about " + who(n) + ", whom the record does not list.")
    }
  }
  for (const id of ids) if (numbers.has(id) && !living(id)) scan(who(id) + " (" + id + ")", people[id])

  // ---------- the story and the rest
  const titles = new Set()
  chapters.forEach((c, i) => {
    const where = "Chapter " + quote(c.title || i + 1)
    if (titles.has(c.title)) error(where, "is there twice. Chapters are told apart by their titles.")
    titles.add(c.title)
    if (c.focus && people[c.focus] && !numbers.has(c.focus)) error(where, "is about " + who(c.focus) + ", who is not in the tree.")
    if (c.caption && !c.record) error(where, "has a caption without a record.")
    const said = c.paragraphs.flat().map((s) => plain(s.say)),
      whole = c.paragraphs.map((p) => p.map((s) => plain(s.say)).join(" ")),
      sentence = (what, s) => said.includes(s) || error(where, what + " " + quote(s) + ", which is not a sentence of this chapter. Copy it exactly, without the brackets around names.")
    said.forEach((s, i) => said.indexOf(s) !== i && error(where, "says " + quote(s) + " twice. What stands behind a sentence is kept by its words, so each has to be its own."))
    if (c.page && !(records[c.record]?.pictures || [])[c.page]) error(where, "shows picture " + c.page + " of its record, which has " + (records[c.record]?.pictures?.length || 0) + ". Counting starts at 0.")
    if (c.cover) {
      const v = c.cover
      if (v.opening) sentence("opens in the contents with", v.opening)
      if (v.wide && (v.wide < 3 || v.wide > 12)) error(where, "has a cover " + v.wide + " columns wide. It can take 3 to 12.")
      cut(where + ", cover", v.cut)
      cut(where + ", cover, second piece", v.pair)
      if (v.pair && !v.cut) error(where, "has a second piece on its cover and no first one.")
      if (v.words && !even([...whole, ...(v.record ? [records[v.record].transcript, records[v.record].says] : [])].join("\n")).includes(even(v.words))) error(where, "has the words " + quote(v.words) + " on its cover, and they are neither in the chapter nor in the record it names.")
    }
    for (const d of c.details || []) {
      const spot = where + ", detail after " + quote(d.after.slice(0, 40) + (d.after.length > 40 ? "…" : ""))
      sentence("has a detail after", d.after)
      if (!d.cut && !d.words && !d.text && !d.note) error(spot, "shows nothing. Give it a “cut”, “words” or “text”.")
      cut(spot, d.cut)
      if (d.words && !d.record) error(spot, "quotes words without the “record” they are from.")
      else if (d.words && !even(records[d.record].transcript || "").includes(even(d.words))) error(spot, "quotes " + quote(d.words) + ", which is not in the transcript of that record. Copy it exactly.")
      if (d.text && !d.is) error(spot, "has a sentence without “is”, which says what stands behind it.")
      if (d.text && ["record", "likely", "account"].includes(d.is) && !d.see?.length && !d.by) error(spot, "is marked “" + d.is + "” but shows nothing for it. Add “see” or “by”.")
      for (const e of d.see || []) if (e.length !== 2 || !records[e[0]]) error(spot, "“see” should be a list of pairs, [[record id, words], …], each with a record that exists.")
    }
    for (const x of [...(c.names?.back || []), ...(c.names?.front || [])]) if (!(x.at >= 0 && x.at <= 1)) error(where, "puts the name " + quote(x.name) + " at " + x.at + ". Places are fractions of the picture's width, from 0 to 1.")
    if (c.caption?.includes("{later}") && !(records[c.record]?.year > yearOf(c.when))) error(where, "uses {later}, but the record is not later than the first year of “when”.")
    for (const s of (c.paragraphs || []).flat()) {
      if (typeof s?.say !== "string") continue
      const short = where + ", " + quote(s.say.slice(0, 40) + (s.say.length > 40 ? "…" : ""))
      for (const [, id, words] of s.say.matchAll(/\[([^\]|]*)\|([^\]]*)\]/g)) {
        if (!people[id]) error(short, "names " + quote(id) + ", and nobody in people.json has that id." + hint(id, ids))
        else if (!numbers.has(id)) look(short, "names " + words + ", who is not in the tree, so the name cannot be opened.")
      }
      if (/\[[^\]|]*\](?!\()/.test(s.say.replace(/\[[^\]|]*\|[^\]]*\]/g, ""))) look(short, "has square brackets without a |. A person is written [id|the words to show].")
      for (const e of s.see || []) if (!Array.isArray(e) || e.length !== 2) error(short, "“see” should be a list of pairs: [[record id, words], …].")
        else if (!records[e[0]]) error(short, "points to the record " + quote(e[0]) + ", which is not in records.json." + hint(e[0], recordIds))
      if (["record", "likely", "account"].includes(s.is) && !s.see?.length && !s.by) error(short, "is marked “" + s.is + "” but shows nothing for it. Add “see” or “by”, or mark it “note” or “open”.")
    }
    scan(where, c)
  })
  // ---------- events, and what the sources say of them
  const headlines = new Set()
  for (const e of events) {
    const where = "Event " + quote(e.year + ", " + e.text)
    if (headlines.has(e.year + e.text)) error(where, "is there twice.")
    headlines.add(e.year + e.text)
    for (const n of e.who || []) {
      if (!numbers.has(n)) look(where, "is about " + who(n) + ", who is not in the tree.")
      else if (living(n)) error(where, "is about " + who(n) + ", who is living. Take them off “who”.")
      else if (yearOf(people[n].born?.date) > e.year || (yearOf(people[n].died?.date) || 9999) < e.year) error(where, "is about " + who(n) + ", who lived from " + (yearOf(people[n].born?.date) || "?") + " to " + (yearOf(people[n].died?.date) || "?") + ".")
    }
    for (const id of e.records || []) if (!records[id].year) look(where, "names the record " + quote(id) + ", which has no year. It is shown as also telling of it.")
    scan(where, e)
  }
  for (const x of accounts) {
    const where = "accounts.json, " + quote(x.summary)
    if (x.accounts.length < 2) error(where, "gives only one account. Two are needed to differ.")
    if (x.event && !events.some((e) => e.text === x.event)) error(where, "is about the event " + quote(x.event) + ", which is not in events.json. Copy the headline exactly." + hint(x.event, events.map((e) => e.text)))
    for (const n of x.people) if (numbers.has(n) && living(n)) error(where, "is about " + who(n) + ", who is living.")
    if (!x.people.some((n) => numbers.has(n))) look(where, "is about nobody in the tree, so it is not shown.")
    if (x.oneSide && !x.people.some((n) => [people[n].story, people[n].note, ...(people[n].facts || [])].some((t) => t?.includes(x.oneSide)))) error(where, "has “oneSide” " + quote(x.oneSide) + ", which is not in the story, note or facts of these people. Copy it exactly.")
    scan(where, x)
  }
  for (const id of ids)
    for (const [s, own] of [...(people[id].service || []).map((s) => [s, true]), ...(people[id].relativesServed || []).map((s) => [s, false])]) {
      const spot = who(id) + " (" + id + "), " + (own ? "" : s.name + "'s ") + "service in " + quote(s.war)
      if (!/\d{4}/.test(s.when)) error(spot, "“when” needs a year.")
      if (s.sure === "confirmed" && !s.record) error(spot, "is marked confirmed, but no record is named. Add the record, or mark it “probable”.")
      if (own && s.record && !records[s.record].people.includes(id)) error(spot, "names the record " + quote(s.record) + ", which does not list " + who(id) + ".")
    }
  for (const g of groups) {
    const rules = ["place", "bornIn", "diedIn", "bornFrom", "bornBefore"].filter((k) => k in g)
    if (!g.people === !rules.length) error("Group " + quote(g.name), "needs either people or rules, and not both.")
    if (g.apart && !ids.some((id) => numbers.has(id) && people[id].service)) look("Group " + quote(g.name), "stands beside the veterans, and nobody in the tree has “service”, so it is not shown.")
    scan("Group " + quote(g.name), g)
    for (const n of g.people || []) if (people[n] && !numbers.has(n)) look("Group " + quote(g.name), "lists " + who(n) + ", who is not in the tree.")
  }
  if (!alive.length && settings.root) look("people.json", "Nobody is living. The root and their parents usually are.")
  const home = homeOf(settings)
  if (placeNames.length && ![...at.keys()].some((n) => { const s = spotOf(places, people[at.get(n)].died?.place || people[at.get(n)].born?.place); return s && home(s) })) look("settings.json", "No place lies in the home country, so the map has no journeys inside it. Set “home” if the later generations live outside the Americas.")
  // The builder makes groups too, so only a whole build knows them all.
  if (!out.some((f) => f.level === "error") && (settings.offer || settings.sections)) {
    const made = makeData(family).data.groups,
      sections = [...new Set(made.map((g) => g.section))]
    if (settings.offer && !made.some((g) => g.id === settings.offer)) error("settings.json", "“offer” names the group " + quote(settings.offer) + ", which there is not." + hint(settings.offer, made.map((g) => g.id)) + " There are " + made.map((g) => g.id).join(", ") + ".")
    for (const x of settings.sections || []) if (!sections.includes(x.name)) look("settings.json", "has a note for the heading " + quote(x.name) + ", and no group stands under it." + hint(x.name, sections))
  }
  return out
}
