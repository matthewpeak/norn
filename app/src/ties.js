// What one family link rests on: a sentence, and the record that shows it where there is one.
//   tieOf(n, model) -> { says, record, tie, rest }
// The link is the one between a person and their child on the line below. record is null when the
// support is not in the collection. tie is set when the words are marked on the scan, for a reader
// that opens there: see src/evidence.js. rest: the status, when nothing more can be said than that.
// The sentences are in content/proofs.json.
import proofs from "../content/proofs.json"
import { tiesOf } from "./evidence.js"

const REST = {
  Probable: "The records fit, but none found says so outright.",
  "Shared tree only": "This link comes from a shared online tree. No record has been found for it yet.",
  Conflict: "The records disagree with this link, so it may be wrong.",
}
// The same of two parents at once, so that it is not said twice.
export const BOTH = {
  Probable: "The records fit both links, but none found says so outright.",
  "Shared tree only": "Both links come from a shared online tree. No record has been found for either yet.",
  Conflict: "The records disagree with both links, so they may be wrong.",
}
export function tieOf(n, model) {
  const p = model.get(n),
    child = model.get(n >> 1),
    marked = tiesOf(n, model).find((t) => t.parent === n) || null,
    said = proofs.people?.[n],
    record = said?.record ? model.recordById.get(said.record) || null : null
  if (!p || n < 2 || p.status === "Living") return null
  if (marked) return { says: said && record === marked.record ? said.says : marked.says, record: marked.record, tie: marked }
  // A sentence whose record has gone from the collection has lost its support.
  if (said && (record || !said.record)) return { says: said.says, record, tie: null }
  if (child?.status === "Living") return { says: "The next person on this line is living, so no record of the link is shown.", record: null, tie: null }
  if (REST[p.status]) return { says: REST[p.status], record: null, tie: null, rest: p.status }
  // Nobody has written a sentence yet. A paper that names them both says that much.
  const both = child && (model.recordsOf.get(n) || []).filter((r) => r.kind !== "Story" && [n, child.n].every((k) => r.links.get(k)?.state === "named")).sort((a, b) => b.images.length - a.images.length)[0]
  return both ? { says: "One record names both " + p.short + " and " + child.short + ".", record: both, tie: null } : { says: "A record names this family link.", record: null, tie: null }
}
