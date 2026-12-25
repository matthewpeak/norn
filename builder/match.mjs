// How a record and each of its people belong together: as the family says, or else as the record's own
// words settle it. The words are read by the app's own rule, so what the checker says is what is shown.
import { existsSync, readFileSync } from "node:fs"

const rule = new URL("../app/src/links.js", import.meta.url)
let read = null
if (existsSync(rule)) {
  // The app keeps the judgments in a file that is only made by the build. The rule itself needs none.
  const code = readFileSync(rule, "utf8").replace(/^import (\w+) from .*$/m, "const $1 = {}") + "\n//# sourceURL=app/src/links.js"
  read = (await import("data:text/javascript," + encodeURIComponent(code))).readNames
}
const bare = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
const firsts = (p) => {
  const given = p.given || ""
  return [given.replace(/\s*“[^”]*”/g, "").split(" ")[0], /“([^”]+)”/.exec(given)?.[1]].filter(Boolean).map(bare)
}
// Everyone in the tree whom a record lists: id -> { is, why, from }. from is "family" when records.json
// says so, "words" when the record gives the name, "first" when it gives only a first name, as a census
// does under a dash, and "" when it gives none, which leaves them as context.
export function matchesOf(family, id) {
  const { records, people, numbers, at } = family,
    r = records[id],
    listed = (r.people || []).filter((k) => numbers.has(k)),
    shape = (k) => ({ n: numbers.get(k)[0], called: "", raw: { g: people[k].given, s: people[k].surname } }),
    said = read?.({ ...r, says: r.says || "", why: r.why || "", transcript: r.transcript || "", citation: r.citation || "", caution: r.caution || "" }, listed.map(shape), (n) => (at.has(n ^ 1) ? shape(at.get(n ^ 1)) : undefined)) || new Map(),
    text = bare([r.title, r.says, r.transcript].join("\n")),
    names = new Map(listed.map((k) => [k, firsts(people[k]).find((f) => new RegExp("(?<!\\p{L})" + f.replace(/[^\p{L}'’-]/gu, "") + "(?!\\p{L})", "u").test(text))]))
  return new Map(
    listed.map((k) => {
      const own = r.matches?.[k],
        words = said.get(numbers.get(k)[0]),
        first = names.get(k)
      if (own) return [k, { is: own.is, why: own.why || (own.is === "named" ? "It names " + (people[k].given || "this person") + "." : ""), from: "family" }]
      if (words) return [k, { is: words.state, why: words.why, from: "words" }]
      if (first && ![...names].some(([o, f]) => o !== k && f === first)) return [k, { is: "named", why: "It names “" + firsts(people[k])[0] + "”.", from: "first" }]
      return [k, { is: "context", why: "", from: "" }]
    }),
  )
}
export const sure = (m) => m?.is === "named" || m?.is === "probable"
