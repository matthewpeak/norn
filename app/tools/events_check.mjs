// Checks that what happened once is told once. node tools/events_check.mjs [--merged]
// --merged prints every event that more than one headline or record tells of, to be read by a person.
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { loadFamily } from "./model.mjs"

const root = join(dirname(fileURLToPath(import.meta.url)), ".."),
  read = (f) => JSON.parse(readFileSync(join(root, "content", f), "utf8")),
  { J, model, KINDS } = loadFamily(undefined, 'export { KINDS } from "SRC/events.js"'),
  told = read("events.json"),
  accounts = read("accounts.json").events || []
let bad = 0,
  checks = 0
const must = (ok, ...a) => (checks++, ok || (bad++, console.log("PROBLEM", ...a)))
const keys = new Set([...J.records.map((r) => r.id), ...(J.events || []).map(([y, t]) => y + " " + t)]),
  yearOf = (k) => model.recordById.get(k)?.year ?? +k.slice(0, 4),
  one = (ns) => [...new Set(ns.map((n) => model.placesOf(n)[0]))].sort((a, b) => a - b).join()

// The file names only what is there, and says why.
for (const [kind, ids] of Object.entries(told.kinds || {})) {
  must(KINDS.includes(kind), "no such kind:", kind)
  for (const id of ids) must(keys.has(id), "kinds,", kind + ":", id, "is not in data.json")
}
for (const id of Object.keys(told.who || {})) must(keys.has(id), "who:", id, "is not in data.json")
for (const g of [...(told.same || []), ...(told.apart || [])]) {
  must(g.of.length > 1 && g.why, "a group without members or reason:", g.of.join(" | "))
  for (const id of g.of) must(keys.has(id), id, "is not in data.json")
  must(new Set(g.of.map(yearOf)).size === 1, "these are not of one year:", g.of.join(" | "))
}
for (const [id, list] of Object.entries(told.tells || {})) for (const k of [id, ...list]) must(keys.has(k), "tells:", k, "is not in data.json")

// Every headline and every dated record is in exactly one event.
const seen = new Map()
for (const e of model.events) for (const k of e.keys) must(!seen.has(k), k, "is in two events"), seen.set(k, e)
for (const [y, t] of J.events || []) must(seen.has(y + " " + t), "no event for the headline", y, t)
for (const r of model.records) if (r.year && r.people.length) must(model.eventOf(r)?.records.includes(r), "no event for", r.id)

// One birth, death or marriage of the same people in one year is one event. A likeness of
// surnames or years is not enough: what was put together shares its people or is judged.
const once = new Map(),
  judged = new Set((told.same || []).flatMap((g) => g.of)),
  apart = new Set((told.apart || []).flatMap((g) => g.of))
for (const e of model.events) {
  must(KINDS.includes(e.kind), e.id, "has no kind")
  must(e.headline && e.sure?.word, e.id, "has no words")
  must(e.who.every((n) => e.people.includes(n)), e.id, "happened to somebody it does not name")
  must(e.people.every((n) => e.about.includes(n)), e.id, "leaves out its own people")
  if (e.who.length && ["birth", "death", "marriage"].includes(e.kind)) {
    const key = [e.kind, e.year, one(e.who)].join("|")
    must(!once.has(key) || e.keys.some((k) => apart.has(k)), "told twice:", once.get(key)?.headline, "/", e.headline)
    once.set(key, e)
  }
  if (e.keys.length > 1) {
    must(e.keys.every((k) => judged.has(k)) || e.who.length, e.id, "was put together without people or a reason")
    must(e.records.every((r) => r.year === e.year), e.id, "holds records of different years")
    // Each paper names those it happened to, unless somebody has judged that it tells of the same thing.
    for (const r of e.records) must(judged.has(r.id) || (e.who.length && e.who.every((n) => model.holds(model.linkOf(r, n)))), r.id, "was put into", JSON.stringify(e.headline) + ", and does not name its people")
    if (process.argv.includes("--merged")) console.log(e.year, "|", e.when, "|", e.kind, "|", e.headline, "|", e.who.map((n) => model.get(n).brief).join(" and "), "\n    " + e.keys.join("\n    "))
  }
}
for (const g of told.apart || []) must(new Set(g.of.map((k) => seen.get(k))).size === g.of.length, "these are two events, and are one now:", g.of.join(" | "))
for (const g of told.same || []) must(new Set(g.of.map((k) => seen.get(k))).size === 1, "these are one event, and are two now:", g.of.join(" | "))

// Accounts that differ.
for (const x of accounts) {
  const at = x.people.join() + " " + x.topic
  must(x.summary && x.differs && x.why && x.accounts.length > 1, at, "is not complete")
  must(!x.event || keys.has(x.event), at, "names no headline:", x.event)
  must(x.people.every((n) => model.get(n)), at, "names somebody who is not in the tree")
  for (const a of x.accounts) {
    must(a.says && a.by, at, "has an account that nobody gives")
    must(!a.record || model.recordById.has(a.record), at, "names no record:", a.record)
  }
  if (x.oneSide) must(JSON.stringify(x.people.map((n) => J.people[n])).includes(JSON.stringify(x.oneSide).slice(1, -1)), at, "replaces a sentence that is gone:", x.oneSide)
  must(model.everyAccount(x.people[0]).length, at, "cannot be found by its person")
}
console.log(bad ? bad + " faults" : "ok", checks, "checks;", model.events.length, "events from", seen.size, "headlines and records")
process.exit(bad ? 1 : 0)
