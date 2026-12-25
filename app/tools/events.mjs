// Who does each Timeline event belong to? node tools/events.mjs [--alone] ["1846:Tom Marsh marries"] ...
// Prints every headline with the people it is attached to. Headlines given as year:words are tried
// against the same tree instead, which is the way to see that a likeness of names is not enough.
import { loadFamily } from "./model.mjs"
const args = process.argv.slice(2),
  tries = args.filter((a) => /^\d{4}:/.test(a)).map((a) => [+a.slice(0, 4), a.slice(5)]),
  { model } = loadFamily((J) => (tries.length ? { ...J, events: tries } : J))
for (const e of model.events.filter((e) => e.major)) {
  if (args.includes("--alone") && e.personId) continue
  console.log(e.year, "|", e.headline, "|", e.people.map((n) => n + " " + model.get(n).brief + " " + model.get(n).years).join("; ") || "nobody")
}
