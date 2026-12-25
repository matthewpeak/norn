// Where the family is known to have been. Every place that somebody was born, married, died or was
// buried at, with each person once, from the first year that puts them there, and with the records
// about it. The Map shows them as light: from far away as regions, closer by as places, and from
// close by with the names of the people and their records.
//
//   gather(model, shown) -> { spots, regions, people }        shown: who is in view, or null for everybody
//   spot    { place, name, title, xy, approx, line, people: [{ n, year, what }], records }   people by year
//   region  { name, xy, line, people, spots }
import { atHome } from "./settings.js"

const yearIn = (words) => +(/\d{4}/.exec(words || "")?.[0] || 0)
export function gather(model, shown) {
  const spots = [],
    everyone = new Map(),
    regions = new Map(),
    here = new Map() // records by the place they are about
  for (const r of model.records) {
    if (r.kind === "Story" || r.kind === "Photo" || r.doubt) continue
    const { exact, place } = model.siteOf(r)
    if (!exact || exact === "state" || !place || (shown && !r.people.some((n) => shown.has(n) && model.holds(r.links.get(n))))) continue
    if (!here.has(place)) here.set(place, [])
    here.get(place).push(r)
  }
  const add = (people, n, year, what) => {
    const one = model.placesOf(n)[0]
    if (!people.has(one) || people.get(one).year > year) people.set(one, { year, what })
  }
  for (const place of model.places) {
    const people = new Map()
    for (const [n, what, when] of place.events) {
      const p = model.get(n)
      if (!p || p.status === "Living" || (shown && !shown.has(n)) || !model.view.mine(n)) continue
      add(people, n, yearIn(when) || (what === "Born" ? p.born : p.died) || p.died || p.born || model.maxYear, what.split(" ")[0].toLowerCase())
    }
    if (!people.size) continue
    const spot = { place, name: place.label, title: place.name, xy: place.xy, approx: place.approx, people: inOrder(people), records: (here.get(place) || []).sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999)) }
    spot.line = lineOf(spot.people, model)
    spots.push(spot)
    const name = place.name.split(", ").pop()
    if (!regions.has(name)) regions.set(name, { name, spots: [], all: new Map() })
    const region = regions.get(name)
    region.spots.push(spot)
    for (const { n, year, what } of spot.people) for (const all of [region.all, everyone]) add(all, n, year, what)
  }
  return {
    people: inOrder(everyone),
    spots: spots.sort((a, b) => b.people.length - a.people.length),
    regions: [...regions.values()].map(({ name, spots, all }) => {
      const people = inOrder(all),
        mid = [0, 0, 0],
        rad = Math.PI / 180
      for (const { xy, people } of spots) {
        const c = Math.cos(xy[1] * rad)
        mid[0] += people.length * c * Math.sin(xy[0] * rad)
        mid[1] += people.length * Math.sin(xy[1] * rad)
        mid[2] += people.length * c * Math.cos(xy[0] * rad)
      }
      return { name, spots, people, line: lineOf(people, model), home: atHome(spots[0].xy), xy: [Math.atan2(mid[0], mid[2]) / rad, Math.asin(mid[1] / Math.hypot(...mid)) / rad] }
    }).sort((a, b) => b.people.length - a.people.length),
  }
}
const inOrder = (people) => [...people].map(([n, how]) => ({ n, ...how })).sort((a, b) => a.year - b.year)
// The line most of them belong to gives the light its color.
function lineOf(people, model) {
  const count = [0, 0, 0, 0]
  for (const { n } of people) if (model.get(n).branch != null) count[model.get(n).branch]++
  return count.indexOf(Math.max(...count))
}
// How many of them were there by that year. They stand in order.
export function byThen(people, year) {
  let k = people.length
  while (k && people[k - 1].year > year) k--
  return k
}
