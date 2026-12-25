// Every traveler of every journey as the Map tells it, as JSON, for tools/journeys_check.py.
import { loadFamily } from "./model.mjs"
const { model } = loadFamily()
const out = []
for (const j of model.journeys)
  for (const n of j.people) {
    const v = j.as(n),
      lead = j.as(j.personId),
      end = (e, year) => ({ title: e.title, what: e.what, word: e.sure.word, text: e.sure.text, place: e.place.name, year, at: [e.xy[1], e.xy[0]] })
    out.push({ j: j.id, n, party: j.party.length, from: end(v.from, v.first), to: end(v.to, v.year), route: v.route.title, other: v.from.what !== lead.from.what || v.to.what !== lead.to.what })
  }
console.log(JSON.stringify(out))
