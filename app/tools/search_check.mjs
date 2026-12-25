// Checks the order of search results and the reasons they give. node tools/search_check.mjs ["words"]
// With words it prints what they find. Without, it looks up everyone by every name they have.
import { loadFamily } from "./model.mjs"
const { model, createSearch } = loadFamily(undefined, 'export { createSearch } from "SRC/search.js"'),
  look = createSearch(model),
  asked = process.argv[2]
if (asked) {
  const { people, places, near, records } = look(asked)
  for (const { p, why } of people) console.log("person ", p.brief, p.years, why && "(" + why + ")")
  for (const p of places) console.log("place  ", p.name)
  for (const { p, why } of near) console.log("near   ", p.brief, p.years, "(" + why + ")")
  for (const { r, why } of records) console.log("record ", r.title, why && "(" + why + ")")
  process.exit(0)
}
let bad = 0,
  checks = 0
const must = (ok, ...a) => (checks++, ok || (bad++, console.log("PROBLEM", ...a)))
const flat = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f“”‘’"'.,]/g, "").replace(/([aou])e/g, "$1").replace(/\s+/g, " ").trim()
for (const p of model.people.values()) {
  if (p.status === "Living" || !p.raw.s || p.raw.g === "Unknown") continue
  // The whole name leads to the people who have it, before anyone who has it with another name in it.
  const hits = look(p.brief).people,
    at = hits.findIndex((x) => x.p === p),
    longer = hits.findIndex((x) => flat(x.p.brief) !== flat(p.brief))
  must(at >= 0 && at < 12, p.n, p.brief, "is not found by the whole name")
  must(longer < 0 || at < longer, p.n, p.brief, "comes after", hits[longer]?.p.brief)
  // The short name finds them too, wherever it is not somebody else's whole name.
  must(look(p.short).people.some((x) => x.p === p), p.n, p.brief, "is not found as", p.short)
  if (p.years.includes("–")) must(look(p.short + " " + p.born).people.some((x) => x.p === p), p.n, p.brief, "is not found by name and year")
}
for (const place of model.places) {
  const { near } = look(place.name)
  for (const { p, why } of near) must(/^Matched location · ./.test(why), p.n, p.brief, "gives no reason for", place.name)
}
for (const r of model.records) {
  const hit = look(r.title).records.find((x) => x.r === r)
  must(hit, r.id, "is not found by its title")
  if (r.doubt) must(hit?.why, r.id, "is in doubt and does not say so")
}
console.log(bad ? bad + " faults" : "ok", checks, "checks")
process.exit(bad ? 1 : 0)
