// The family as the braid needs it: who is whose parent, and what is known of each person. Made from
// the app's model and whoever is looking, so nothing here works anything out from a number.
//   root                 where the tree starts
//   parents(id)          [father, mother], null for one nobody knows
//   person(id)           who someone is: see below
//   same(id)             every place this person has in the tree, the one they count under first
//   distance(id)         generations between them and whoever is looking, or null for no ancestor
//   words(gen, ids)      what a column of the picture is called
//   gap                  for someone who joins the tree far back: how many generations have no name
//   whose                "" when the generations are counted from whoever is looking, else a name
//   lastYear             the last year the app knows
import { generationWord } from "../viewpoint.js"

// How firmly the link to the child is known: 3 confirmed, 2 probable, 1 a shared tree only, 0 in conflict.
const SURE = { Confirmed: 3, Probable: 2, "Shared tree only": 1, Conflict: 0 }
const MONTHS = "JanFebMarAprMayJunJulAugSepOctNovDec"
const ROUGH = /\b(about|abt|circa|before|after|between|or|by)\b|\?/i

// { y, m, d, how }: how is "" for a plain date, else "about", "before" or "after". m and d are 0 when
// they are not given. A date with no year in the data is no date.
export function dateOf(text, year) {
  if (!Number.isFinite(year)) return null
  const s = String(text ?? ""),
    word = ROUGH.exec(s)?.[0].toLowerCase(),
    how = !word ? "" : word === "before" || word === "after" ? word : "about",
    month = s.includes(String(year)) && /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/.exec(s)?.[1],
    m = month ? MONTHS.indexOf(month) / 3 + 1 : 0
  return { y: year, m, d: m ? +(/\b\d{1,2}\b/.exec(s)?.[0] || 0) : 0, how }
}
export const said = (t) => (t.how ? t.how + " " : "") + t.y
function yearsOf(birth, death) {
  if (birth && death) return said(birth) + (birth.how || death.how ? " – " : "–") + said(death)
  return birth ? "b. " + said(birth) : death ? "d. " + said(death) : ""
}

export function makeKin(model, view = model.view, { lightAt = () => null, gap = "" } = {}) {
  const people = new Map(),
    known = new Map(),
    same = (id) => (id > 0 ? model.placesOf(id) : [id])
  const pair = (id) => view.parents(id).map((k) => (k != null && model.get(k) ? k : null))
  // Someone who stands in the tree twice may have parents at one place only. They are the same parents.
  function parents(id) {
    if (!known.has(id)) {
      let two = pair(id)
      for (const k of same(id)) if (!two.some((p) => p != null) && k !== id && view.drawn(k)) two = pair(k)
      known.set(id, two)
    }
    return known.get(id)
  }
  function person(id) {
    if (people.has(id)) return people.get(id)
    const p = model.get(id),
      living = p.status === "Living",
      birth = living ? null : dateOf(p.raw.b, p.born),
      death = living ? null : dateOf(p.raw.d, p.died)
    const who = {
      id,
      name: p.brief,
      short: p.short,
      years: living ? "" : yearsOf(birth, death),
      relation: p.relation,
      family: p.branch, // 0 to 3; null for the people at the start, who belong to more than one
      // The people an outsider named as their own are taken at their word.
      sure: living || view.anchor(id) ? 3 : (SURE[p.status] ?? 1),
      living,
      born: birth?.y ?? null,
      died: death?.y ?? null,
      bornAbout: !!birth?.how,
      diedAbout: !!death?.how,
      birth,
      death,
      lit: lightAt(id),
    }
    people.set(id, who)
    return who
  }
  const distance = (id) => (id === view.root ? 0 : view.whole ? view.depth(id) : view.distance(id)),
    whose = view.whole ? view.first : ""
  function words(gen, ids) {
    if (!gen) return whose || "You"
    const far = new Set(ids.map(distance)),
      word = far.size === 1 && !far.has(null) ? generationWord([...far][0], true) : generationWord(gen, true)
    return whose ? whose + "’s " + word.charAt(0).toLowerCase() + word.slice(1) : word
  }
  return { root: view.root, parents, person, same, distance, words, whose, gap, lastYear: model.maxYear }
}
