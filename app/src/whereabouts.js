// Where a record is about, as a point on the globe, and how exactly that is known.
// The place is always the one the record gives. Nothing is worked out from the people in it, and a
// place in a record is never a journey.
//
//   whereabouts(model)(record) -> {
//     name     the place in the record's own order, "Hill End, Marsh County, Ohio", or "" when it gives none
//     label    its first part, "Hill End"        around  the rest, "Marsh County, Ohio"
//     exact    "town", "area" or "state": what the light on the map can be said to stand for. "" for nowhere
//     xy       [longitude, latitude], or null    km      how far around it the place may lie
//     words    how exactly it is known, for a reader
//     place    the place in data.json with the same spot, whose page says who was there, or null }
import given from "../content/places.json"

const towns = given.towns || {},
  counties = given.counties || {},
  told = given.records || {}
const AREA = /\b(county|parish|shire|province|region)\b/i,
  PART = /\btownship\b/i
const km = { town: 3, area: 20, state: 170 }

export function whereabouts({ places }) {
  const byName = new Map(places.map((p) => [p.name, p])),
    ends = new Map() // "Hill End, Ohio": the first part and the state, for names that leave out the county
  for (const p of places) {
    const parts = p.name.split(", ")
    if (parts.length > 1) {
      const key = parts[0] + ", " + parts.at(-1)
      if (!ends.has(key) || (ends.get(key).approx && !p.approx)) ends.set(key, p)
    }
  }
  // The spot for a name, if one is known for exactly that name.
  function spot(parts) {
    const name = parts.join(", "),
      brief = parts.length > 1 ? parts[0] + ", " + parts.at(-1) : name,
      own = towns[name] || towns[brief]
    if (own) return { xy: [own[1], own[0]], exact: "town", place: byName.get(name) || ends.get(brief) || null }
    const exact = parts.length === 1 ? "state" : AREA.test(parts[0]) ? "area" : "town",
      same = byName.get(name),
      p = same && (exact !== "town" || !same.approx) ? same : exact === "town" ? ends.get(brief) : null
    // A town that data.json only puts at the middle of its county is looked for as that county instead.
    if (p && !(p.approx && exact === "town")) return { xy: p.xy, exact, place: p }
    const county = counties[name]
    return county ? { xy: [county[1], county[0]], exact: "area", place: null } : null
  }
  return function siteOf(record) {
    const raw = told[record.id]?.place || record.place || "",
      // "Ohio (the index gives …)", "Written from Marsh County, Ohio", "Marsh County Court, Ohio", "…; recorded in …"
      name = raw.replace(/\s*\([^)]*\)/g, "").replace(/;.*$/, "").replace(/^[A-Z][a-z]+ from /, "").replace(/ Court(?=,)/, "").trim()
    if (!name) return { name: "", label: "", around: "", exact: "", xy: null, km: 0, words: "No place is given for this record.", place: null }
    const parts = name.split(/,\s*/),
      out = { name, label: parts[0], around: parts.slice(1).join(", ") }
    for (let i = 0; i < parts.length; i++) {
      const at = spot(parts.slice(i))
      if (!at) continue
      const words = i
        ? "The record says “" + parts[0] + "”. The light marks " + (at.exact === "town" ? "" : "the middle of ") + parts[i] + ", around it."
        : { town: PART.test(parts[0]) ? "Known to the township." : "Known to the town.", area: "Known to the county. The light marks its middle.", state: "Known only to the state. The light marks its middle." }[at.exact]
      return { ...out, ...at, exact: i && at.exact === "town" ? "area" : at.exact, km: i && at.exact === "town" ? 9 : km[at.exact], words }
    }
    return { ...out, exact: "", xy: null, km: 0, words: "The record names this place. Where it lies is not known here.", place: null }
  }
}
