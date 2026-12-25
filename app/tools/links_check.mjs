// Checks who each record is about, and that nothing stands on a record that is not proven to be
// about them. node tools/links_check.mjs [--list]     --list prints every pair with its state.
// 1. Every person on every record has a state, and a judged pair says why.
// 2. A possible or context link supports no event, place, journey, wedding or family tie. The proof
//    of that is a second family without those pairs: nothing it says may be different.
// 3. content/proofs.json: each sentence has its record, the record holds up, its words are there.
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { loadFamily } from "./model.mjs"

const root = join(dirname(fileURLToPath(import.meta.url)), ".."),
  read = (f) => JSON.parse(readFileSync(join(root, "content", f), "utf8")),
  parts = 'export { sureOf } from "SRC/certain.js"\nexport { tieOf } from "SRC/ties.js"\nexport { readNames } from "SRC/links.js"',
  { J, model, readNames, sureOf, tieOf } = loadFamily(undefined, parts),
  { records: judged = {} } = read("matches.json"),
  { people: proofs = {} } = read("proofs.json"),
  STATES = ["named", "probable", "possible", "context"]
let bad = 0,
  checks = 0
const say = (...a) => (bad++, console.log("PROBLEM", ...a)),
  must = (ok, ...a) => (checks++, ok || say(...a))

// 1
const count = Object.fromEntries(STATES.map((s) => [s, 0]))
for (const [id, entry] of Object.entries(judged)) {
  const r = model.recordById.get(id)
  if (!r) { say(id, "is not in data.json"); continue }
  for (const [n, v] of Object.entries(entry)) {
    if (n === "doubt") { must(v.length > 20, id, "gives no reason for its doubt"); continue }
    must(r.people.includes(+n), id, "judges", n, "who is not on it")
    must(STATES.includes(v[0]), id, n, "has no such state:", v[0])
    must(v[0] === "context" || v[1]?.length > 5, id, n, "gives no support")
  }
}
for (const r of model.records) {
  const told = readNames({ ...r, caution: r.caution }, r.people.map(model.get), (n) => model.get(n ^ 1))
  for (const n of r.people) {
    const l = r.links.get(n)
    must(l && STATES.includes(l.state) && l.why, r.id, n, "has no state")
    if (!l) continue
    count[l.state]++
    // The words settle it, or somebody has read the record. A new record fails here until someone does.
    must(judged[r.id]?.[n] || told.get(n), r.id, "does not say outright whether it is", model.get(n).brief + ". Judge it in content/matches.json")
    if (process.argv.includes("--list")) console.log(l.state.padEnd(9), r.id, "|", n, model.get(n).brief, "|", l.why)
  }
}

// 2. The same family, with every unproven pair taken out of the data.
const proven = (id, n) => model.holds(model.recordById.get(id)?.links.get(n)),
  bare = loadFamily((K) => ({ ...K, records: K.records.map((r) => ({ ...r, people: r.people.filter((n) => proven(r.id, n)) })) }), parts)
const words = (s) => s && [s.state, s.known, s.word, s.text].join("|")
for (const p of model.people.values())
  for (const kind of ["birth", "death"])
    must(words(sureOf(p, kind)) === words(bare.sureOf(bare.model.get(p.n), kind)), p.n, p.brief + ": the", kind, "place leans on an unproven record")
const trips = (m) => new Map(m.journeys.map((j) => [j.id, j.people.map((n) => [n, words(j.as(n).from.sure), words(j.as(n).to.sure), j.as(n).route.title].join())]))
const now = trips(model),
  then = trips(bare.model)
must(now.size === then.size, "journeys appear or go with unproven records:", now.size, then.size)
for (const [id, said] of now) must(JSON.stringify(said) === JSON.stringify(then.get(id)), "journey", id, "leans on an unproven record")
for (const e of model.events) {
  for (const n of [...e.people, ...e.who]) {
    const from = e.records.filter((r) => r.people.includes(n))
    must(!from.length || e.major || from.some((r) => model.holds(r.links.get(n))), "event", e.id, "counts", n, "on an unproven record")
  }
  // Nobody is known to be the one it speaks of: then it is in doubt, whatever the event says of itself.
  const nobody = !e.major && e.records.length && e.records.every((r) => ![...r.links.values()].some(model.holds)),
    maybe = e.records.some((r) => r.doubt || [...r.links.values()].some((l) => l.state === "possible"))
  if (nobody && maybe) must(e.doubt, "event", e.id, "stands as proven, and nobody in it is")
  if (!e.doubt) continue
  must(!e.people.length && e.personId == null && e.branch == null && e.born == null, "event", e.id, "is in doubt and still belongs to someone")
  must(e.sure.state === "possible", "event", e.id, "is in doubt and reads as", e.sure.word)
}
for (const r of model.records) if (r.doubt) must(r.color === "#c3cbd9", r.id, "is in doubt and wears a family's color")

// 3
const plain = (s) => (s || "").replace(/\s+/g, " ")
for (const [n, x] of Object.entries(proofs)) {
  const p = model.get(n)
  if (!p) { say("proof for", n, "who is not in the tree"); continue }
  must(["Confirmed", "Probable"].includes(p.status), n, p.brief, "has a proof, but the link is", p.status)
  const r = x.record && model.recordById.get(x.record)
  must(!x.record || r, n, "rests on a record that is gone:", x.record)
  must(x.says?.endsWith("."), n, "has no sentence")
  const quote = /: “([\s\S]+)”$/.exec(x.why)?.[1],
    raw = J.records.find((q) => q.id === x.record)
  must(quote, n, "gives no words of support")
  if (quote && x.why.startsWith(x.record + ":")) must(plain(["title", "says", "transcript", "citation", "why", "fit_note"].map((k) => raw?.[k] || "").join(" ")).includes(quote), n, "quotes words that are not in", x.record + ":", quote)
  if (quote && x.why.startsWith("data.json")) must(plain(JSON.stringify(J.people[n])).includes(quote), n, "quotes words that are not in data.json:", quote)
  // A confirmed link needs a record that names this person, unless a brother's or a daughter's says it.
  if (p.status === "Confirmed" && r && r.people.includes(+n)) must(model.holds(r.links.get(+n)), n, p.brief, "is proved by a record that may not be about them:", r.id)
}
let shown = 0
for (const p of model.people.values()) {
  if (p.n < 4 || p.status === "Living") continue
  const t = tieOf(p.n, model)
  must(t?.says, p.n, p.brief, "says nothing of what the link rests on")
  if (t?.record) shown++
  if (t?.record) must(!t.record.doubt, p.n, p.brief, "rests on a record in doubt")
}
console.log(bad ? bad + " faults" : "ok", checks, "checks;", Object.entries(count).map(([k, v]) => v + " " + k).join(", ") + ";", shown, "people open on the record of their link")
process.exit(bad ? 1 : 0)
