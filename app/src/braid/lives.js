// The same people by the calendar: where each life stands in Lifetimes, and what can truthfully be
// said of who was alive when. Only arithmetic, on the family that kin.js gives.
//
// WHAT COUNTS. A person takes part when both a birth and a death year are known, and each person once,
// however many places they have. Living people have no dates here and are never guessed. Someone is
// alive in every year from that of their birth to that of their death. An age is the one reached
// in that year, or on the day of death in the last one.
// WHAT IS SAID. Dates given as about, before or after say so. Lives overlap; whether two people ever
// met is not known and never hinted at. What rests on a link that only a shared tree gives says so,
// and nothing is made of a link the records dispute.
//
//   planLives(kin, { ids, frame })   -> { rows, axis, at(year), yearAt(x), left }
//   tellYear(kin, ids, year, base)   -> { alive: [{ id, age, about }], of, undated, living, unsure, words, scope }
//   tellBest(kin, ids, chosen, base) -> { year, words, about: [ids], ages: [{ id, age, about }] }: the one
//                                       thing most worth saying. ages are those on the day it speaks of,
//                                       so they can be one less than tellYear gives for the whole year.
//   tellPair(kin, a, b)              -> { years, words }
// base is that of the picture, from plan.js: whose parents and grandparents these people are.
import { said } from "./kin.js"
import { routeTo } from "./plan.js"

const STEPS = [5, 10, 20, 25, 50, 100, 200]
const parentsOf = (kin, id) => kin.parents(id).filter((p) => p != null)
const dated = (p) => !p.living && !!p.birth && !!p.death
const once = (kin, ids) => {
  const seen = new Set(),
    out = []
  for (const id of ids) {
    const one = kin.same(id)[0]
    if (!seen.has(one)) out.push(id)
    seen.add(one)
  }
  return out
}

// ---------- the rows ----------
// In the order of the tree: someone, then their father and his people, then their mother and hers.
// That keeps each family together and each child beside the parents. A little air parts two families.
//   left   who has no row, and why: "living", "birth" or "death" (that year is missing), "dates"
//          (both are), or "room": on a small screen the way back gives up its rows first
export function planLives(kin, { ids, frame }) {
  const wanted = new Set(ids),
    order = [],
    left = [],
    seen = new Set()
  const walk = (id) => {
    if (wanted.has(id) && !seen.has(id)) order.push(id)
    seen.add(id)
    for (const p of parentsOf(kin, id)) if (!seen.has(p)) walk(p)
  }
  // Only the parts of the tree that lead to someone wanted.
  const near = new Set(ids.flatMap((id) => routeTo(kin, id) || [])),
    all = kin.parents
  const only = { ...kin, parents: (id) => all(id).map((p) => (near.has(p) || wanted.has(p) ? p : null)) }
  kin = only
  walk(kin.root)
  for (const id of ids) if (!seen.has(id)) order.push(id)
  let rows = []
  for (const id of once(kin, order)) {
    const p = kin.person(id)
    if (dated(p)) rows.push({ id, y: 0, x0: 0, x1: 0, from: p.born, to: p.died, fromAbout: p.bornAbout, toAbout: p.diedAbout, living: false, family: p.family })
    else left.push({ id, why: p.living ? "living" : p.birth ? "death" : p.death ? "birth" : "dates" })
  }
  const top = frame.top,
    height = frame.h - frame.bottom - top,
    least = frame.least || 17,
    air = (list) => list.reduce((n, r, i) => n + (i && r.family !== list[i - 1].family ? 0.55 : 0), 0)
  // The people nearest the start go first: they are the furthest from what is being looked at.
  const { way } = shapeOf(kin, ids)
  for (const id of way) {
    if ((rows.length + air(rows)) * least <= height) break
    const at = rows.findIndex((r) => r.id === id)
    if (at >= 0) left.push({ id: rows.splice(at, 1)[0].id, why: "room" })
  }
  const pitch = Math.min(height / Math.max(1, rows.length + air(rows)), Math.max(40, frame.row * 1.45))
  let y = top + (height - pitch * (rows.length + air(rows))) / 2 + pitch / 2
  rows.forEach((r, i) => {
    if (i) y += pitch * (r.family !== rows[i - 1].family ? 1.55 : 1)
    r.y = y
  })

  // ---------- the calendar
  const first = rows.length ? Math.min(...rows.map((r) => r.from)) : kin.lastYear - 100,
    last = rows.length ? Math.max(...rows.map((r) => r.to)) : kin.lastYear,
    from = 10 * Math.floor((first - 2) / 10),
    to = Math.max(from + 20, Math.min(10 * Math.ceil((last + 1) / 10), Math.max(last, kin.lastYear ?? Infinity))),
    x0 = frame.left + frame.name + 14,
    x1 = frame.w - frame.right,
    at = (year) => x0 + ((x1 - x0) * (year - from)) / (to - from),
    yearAt = (x) => Math.round(Math.max(from, Math.min(to, from + ((x - x0) / (x1 - x0)) * (to - from))))
  for (const r of rows) Object.assign(r, { x0: at(r.from), x1: at(r.to) })
  const step = STEPS.find((s) => at(from + s) - at(from) >= 58) || 200,
    ticks = []
  for (let y = Math.ceil(from / step) * step; y <= to; y += step) ticks.push({ year: y, x: at(y) })
  return { rows, axis: { from, to, ticks }, at, yearAt, left, pitch }
}

// ---------- dates ----------
// Whole years from one date to another. about: a month or a day is missing, or one of the dates is rough.
function between(a, b) {
  const open = !a.m || !b.m || (a.m === b.m && (!a.d || !b.d)),
    short = !open && (b.m < a.m || (b.m === a.m && b.d < a.d))
  return { n: b.y - a.y - (short ? 1 : 0), about: open || !!(a.how || b.how) }
}
const count = ({ n, about }) => (about ? "about " : "") + n
const yearsLong = ({ n, about }) => (n < 1 ? (about ? "about a year" : "less than a year") : count({ n, about }) + (n === 1 ? " year" : " years"))
const inYear = (t) => (t.how === "" ? "in " : "") + said(t)
// "Before 1860" leaves 1860 out, unless it names a day in it.
const gone = (p, year) => year > p.died || (year === p.died && p.death.how === "before" && !p.death.m)
const lives = (p, year) => p.born <= year && !gone(p, year)
// Whether a rough date could change the answer for that year.
function unsure(p, year) {
  const { birth: b, death: d } = p,
    close = (t, lo, hi) => year >= t.y - lo && year <= t.y + hi
  return (
    (b.how === "about" && close(b, 5, 5)) ||
    (b.how === "before" && close(b, 15, 0)) ||
    (b.how === "after" && close(b, 0, 15)) ||
    (d.how === "about" && close(d, 5, 5)) ||
    (d.how === "before" && close(d, 25, 0)) ||
    (d.how === "after" && year > d.y && close(d, 0, 25) && year < b.y + 95)
  )
}

// ---------- who the people on screen are to one another ----------
//   base   the person whose parents and grandparents they are: the start of the tree, or whoever was unfolded
//   way    the people between the start and the base
//   line   true when it is one line of people and nothing else
function shapeOf(kin, ids, given) {
  const wanted = new Set(ids),
    way = []
  let base = kin.root
  if (!wanted.has(base)) base = ids.reduce((a, b) => ((routeTo(kin, b)?.length ?? 99) < (routeTo(kin, a)?.length ?? 99) ? b : a), ids[0])
  const line = ids.length > 1 && ids.every((id) => parentsOf(kin, id).filter((p) => wanted.has(p)).length < 2)
  if (!line && wanted.has(given)) return { base: given, way: routeTo(kin, given).filter((k) => k !== given && wanted.has(k)), line }
  for (;;) {
    const known = parentsOf(kin, base),
      shown = known.filter((p) => wanted.has(p))
    if (shown.length !== 1 || (known.length === 1 && !line)) break
    way.push(base)
    base = shown[0]
  }
  return { base, way, line }
}
const list = (items) => (items.length > 1 ? items.slice(0, -1).join(", ") + " and " + items.at(-1) : items[0] || "")
const start = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const small = (s) => s.charAt(0).toLowerCase() + s.slice(1)

export function tellYear(kin, ids, year, base) {
  const people = once(kin, ids),
    who = people.map(kin.person),
    known = who.filter(dated),
    here = known.filter((p) => lives(p, year)),
    living = who.filter((p) => p.living).length,
    undated = who.length - living - known.length,
    vague = known.filter((p) => unsure(p, year))
  const alive = here.map((p) => {
    const at = year === p.died ? between(p.birth, p.death) : { n: year - p.born, about: !!p.birth.how }
    return { id: p.id, age: Math.max(0, at.n), about: at.about }
  })
  let words = saying(kin, ids, people, known, here, year, base)
  if (vague.length && known.length) words += " The years of " + (vague.length === 1 ? vague[0].short : vague.length + " people here") + " are approximate."
  return { alive, of: known.length, undated, living, unsure: vague.map((p) => p.id), words, scope: scopeOf(known.length, undated, living) }
}
function scopeOf(n, undated, living) {
  const people = (k) => k + (k === 1 ? " person" : " people")
  return [
    n ? "Counts the " + people(n) + " here whose birth and death years are known." : "Nobody here has both a birth and a death year.",
    undated && n ? undated + (undated === 1 ? " more is" : " more are") + " left out for want of dates." : "",
    living ? people(living) + (living === 1 ? " is" : " are") + " living and not counted." : "",
  ]
    .filter(Boolean)
    .join(" ")
}

function saying(kin, ids, people, known, here, year, from) {
  if (!known.length) return "No birth and death years are known for anyone here."
  const unborn = known.filter((p) => p.born > year)
  if (!here.length) return unborn.length === known.length ? "Nobody here had been born yet." : unborn.length ? "Nobody here was alive." : known.length === 1 ? known[0].short + " had died." : "Everyone here whose years are known had died."
  if (known.length === 1) return known[0].short + " was alive."
  const { base, way, line } = shapeOf(kin, ids, from),
    on = new Set(here.map((p) => p.id))
  if (line) {
    const names = here.map((p) => p.short),
      all = known.length + " people on this line whose years are known"
    if (here.length === known.length) return known.length === 2 ? list(names) + " were both alive." : "All " + all + " were alive."
    if (here.length === 1) return "Of the " + all + ", only " + names[0] + " was alive."
    return here.length < 4 ? "Of the " + all + ", " + here.length + " were alive: " + list(names) + "." : here.length + " of the " + all + " were alive."
  }

  // ---------- generation by generation, counted from the base
  const wanted = new Set(people),
    rows = []
  for (let far = 0, row = [base], total = 1; row.length && far < 12; far++, total *= 2) {
    const shown = row.filter((id) => wanted.has(id)).map(kin.person),
      dead = shown.filter((p) => !p.living),
      full = dead.filter(dated)
    if (full.length)
      rows.push({
        far,
        all: full,
        on: full.filter((p) => on.has(p.id)),
        some: dead.length > full.length, // not everyone's years are known
        // Nobody may take a count of the known ones for a count of all there were.
        short: shown.length < row.length ? "shown" : row.length < total ? "known" : "",
      })
    row = [...new Set(row.flatMap((id) => parentsOf(kin, id)))]
  }
  const own = base === kin.root && !kin.whose
  const noun = (g, many) => {
    const word = small(own ? kin.words(g.far, g.all.map((p) => p.id)) : g.far === 1 ? "Parents" : g.far === 2 ? "Grandparents" : g.far === 3 ? "Great-grandparents" : kin.words(g.far, [])).replace(/^2nd great-/, "great-great-")
    return (g.short === "known" ? "known " : "") + (many ? word : word.replace(/s$/, "")) + (g.short === "shown" ? " shown here" : "") + (g.some ? " with known years" : "")
  }
  const all = (g) => (g.all.length === 1 ? g.all[0].short : g.all.length === 2 ? "both " + noun(g, true) : "all " + g.all.length + (/^\d/.test(noun(g, true)) ? " of the " : " ") + noun(g, true))
  const part = (g) => (g.on.length === g.all.length ? all(g) : g.all.length === 2 ? g.on[0].short : g.on.length + " of " + (/^\d/.test(noun(g, true)) ? g.all.length + " among the " : (g.short || g.some ? "the " : "") + g.all.length + " ") + noun(g, true))
  const alive = rows.filter((g) => g.on.length),
    died = rows.filter((g) => g.all.every((p) => gone(p, year))),
    before = rows.filter((g) => g.all.every((p) => p.born > year)).at(-1),
    rest = way.map(kin.person).filter((p) => on.has(p.id)),
    backs = way.map(kin.person).filter(dated)
  const named = alive.map(part)
  if (rest.length) named.push(...(rest.length < 3 ? rest.map((p) => p.short) : [(rest.length === backs.length ? "all " : rest.length + " of ") + backs.length + " people on the way back to " + kin.person(kin.root).short]))
  const many = alive.reduce((n, g) => n + g.on.length, 0) + rest.length > 1
  // "were alive", "had been born" and "had died", each with the people it is true of.
  const lead = named.length && before?.far === 0 ? "Before " + before.all[0].short + " was born, " : "",
    past = died.length ? list(died.map(all)) : "",
    next = before?.far > 0 ? (before.all.length === 1 ? before.all[0].short + " had not" : (before.all.length === 2 ? "Neither " + noun(before) : "None of the " + noun(before, true)) + " had") : ""
  // Whose parents and grandparents they are, unless that person is named already.
  const base1 = kin.person(base).short,
    whose = own || [lead, past, next, ...named].join("|").includes(base1) ? "" : " of " + base1,
    alone = rest.length ? "" : whose
  return [
    named.length ? start(lead + list(named)) + alone + (many ? " were alive." : " was alive.") : "",
    next && next.replace(/ had( not)?$/, (named.length && alone ? "" : whose) + "$&") + " been born yet.",
    past && start(past) + (named.length || next ? "" : whose) + " had died.",
  ]
    .filter(Boolean)
    .join(" ")
}

// ---------- the one thing most worth saying ----------
export function tellBest(kin, ids, chosen, base) {
  const people = once(kin, ids).map(kin.person),
    known = people.filter(dated),
    wanted = new Set(ids),
    found = []
  const say = (worth, year, words, about, ages = []) => found.push({ worth, year, words, about, ages: ages.map(([p, at]) => ({ id: p.id, age: at.n, about: at.about })) })
  const sure = (p) => p.sure >= 2,
    // The link of each of these people to their child: 2 or more is sound, 1 is a shared tree's word.
    least = (all) => Math.min(...all.map((p) => p.sure)),
    source = (all, words) => (least(all) < 2 ? "Going by a shared tree, " : "") + words,
    fair = (t) => t.how === "" || t.how === "about"
  if (!known.length) return { year: null, words: "No birth and death years are known for anyone here.", about: [], ages: [] }
  const it = chosen != null && chosen !== kin.root ? kin.person(chosen) : null
  if (it && dated(it)) {
    const links = [] // [child, parent] where the chosen one is either
    const child = routeTo(kin, chosen)?.at(-2)
    for (const p of parentsOf(kin, chosen)) if (wanted.has(p) && dated(kin.person(p)) && kin.person(p).sure) links.push([it, kin.person(p)])
    if (child != null && wanted.has(child) && it.sure && kin.person(child).birth) links.push([kin.person(child), it])
    const ages = []
    for (const [c, p] of links) {
      if (!fair(c.birth) || !fair(p.birth)) continue
      const old = between(p.birth, c.birth)
      // Dates that make an unlikely parent are more likely wrong than remarkable.
      if (old.n < 16 || old.n > 65) continue
      ages.push([c, p, old])
      if (!p.death || !fair(p.death)) continue
      const left = between(c.birth, p.death)
      if (left.n >= 0 && left.n < 18 && p.died > c.born)
        say(96 - left.n - (c === it ? 0 : 4) - (sure(p) ? 0 : 30), p.died, source([p], p.short) + " died " + inYear(p.death) + ", when " + c.short + " was " + (left.n < 1 ? "less than a year old" : count(left)) + ".", [p.id, c.id], [[c, left]])
    }
    const mine = ages.filter((a) => a[0] === it),
      theirs = ages.filter((a) => a[0] !== it)
    for (const set of [mine, theirs])
      if (set.length) {
        const n = set.map((a) => a[2].n),
          rare = Math.max(...n) >= 45 || Math.min(...n) <= 17,
          on = set.map((a) => a[1])
        say((rare ? 78 : 56) - (set === mine ? 0 : 6) - (least(on) < 2 ? 8 : 0), set[0][0].born, source(on, list(set.map(([, p, old]) => p.short + " was " + count(old)))) + " when " + set[0][0].short + " was born.", [set[0][0].id, ...set.map((a) => a[1].id)], set.map((a) => [a[1], a[2]]))
      }
    const olds = parentsOf(kin, chosen).filter((p) => sure(kin.person(p))).flatMap((p) => parentsOf(kin, p)).filter((g) => wanted.has(g)).map(kin.person)
    if (olds.length === 4 && olds.every((g) => dated(g) && sure(g) && fair(g.birth) && fair(g.death)) && fair(it.birth)) {
      const there = olds.filter((g) => !gone(g, it.born)),
        close = olds.some((g) => g.died === it.born)
      if (!close && there.length === 4) say(74, it.born, "All 4 grandparents were alive when " + it.short + " was born.", [it.id, ...olds.map((g) => g.id)])
      if (!close && !there.length) say(66, it.born, "All 4 grandparents had died before " + it.short + " was born.", [it.id, ...olds.map((g) => g.id)])
    }
    for (const g of olds) {
      if (!dated(g) || !sure(g) || !fair(g.death) || !fair(it.birth) || g.died > it.died) continue
      const at = between(it.birth, g.death)
      if (at.n >= 16) say(50 + Math.min(12, at.n / 4), g.died, g.short + " died " + inYear(g.death) + ", when " + it.short + " was " + count(at) + ".", [g.id, it.id], [[it, at]])
    }
    const span = between(it.birth, it.death)
    if (fair(it.birth) && fair(it.death) && span.n >= 90 && span.n < 111) say(60 + (span.n - 90), it.died, it.short + " lived to the age of " + count(span) + ".", [it.id], [[it, span]])
  }
  found.push(together(kin, ids, known, it && dated(it) ? it : null, base))
  const best = found.reduce((a, b) => (b.worth > a.worth ? b : a))
  return { year: best.year, words: best.words, about: best.about, ages: best.ages || [] }
}
// The years when the most of them were alive at once, within the life of the chosen one.
function together(kin, ids, known, it, base) {
  if (known.length === 1) return { worth: 20, year: known[0].born, words: known[0].short + " was born " + inYear(known[0].birth) + " and died " + inYear(known[0].death) + ".", about: [known[0].id] }
  const from = it ? it.born : Math.min(...known.map((p) => p.born)),
    to = it ? it.died : Math.max(...known.map((p) => p.died))
  let most = 0,
    runs = []
  for (let y = from, last = 0; y <= to; y++) {
    const n = known.filter((p) => lives(p, y)).length
    if (n > most) {
      most = n
      runs = []
    }
    if (n === most) last === n && runs.length ? (runs.at(-1)[1] = y) : runs.push([y, y])
    last = n
  }
  const [a, b] = runs.reduce((p, q) => (q[1] - q[0] > p[1] - p[0] ? q : p)),
    // A round year inside, so the cursor stands on a year that is easy to say.
    year = [10, 5].map((s) => Math.ceil(a / s) * s).find((y) => y <= b) ?? Math.floor((a + b) / 2),
    here = known.filter((p) => lives(p, year)),
    rough = known.some((p) => (p.birth.how && Math.abs(p.born - a) < 6) || (p.death.how && Math.abs(p.died - b) < 6)),
    when = (a === b ? (rough ? "around " : "in ") : "from " + (rough ? "about " : "")) + a + (a === b ? "" : " to " + (rough ? "about " : "") + b),
    about = here.map((p) => p.id)
  if (most === 1 && it) return { worth: 20, year: it.born, words: it.short + " was born " + inYear(it.birth) + " and died " + inYear(it.death) + ".", about: [it.id] }
  if (most === 1) return { worth: 20, year, words: "No two of the " + known.length + " people here whose years are known were alive at the same time.", about: [] }
  if (most === known.length) return { worth: 52, year, words: saying(kin, ids, once(kin, ids), known, here, year, base).replace(/ were (both )?alive\.$/, " were $1alive " + when + "."), about }
  return { worth: 44, year, words: most + " of the " + known.length + " people here whose years are known were alive " + when + ", the most at any one time" + (it ? " while " + it.short + " lived" : "") + ".", about }
}

// ---------- two people ----------
export function tellPair(kin, a, b) {
  const none = (words) => ({ years: null, words }),
    p = kin.person(a),
    q = kin.person(b)
  if (kin.same(a)[0] === kin.same(b)[0]) return none("")
  for (const x of [p, q]) if (x.living) return none(x.short + " is living, so no years are shown.")
  for (const x of [p, q]) if (!dated(x)) return none("The birth and death years of " + x.short + " are not both known.")
  const [older, younger] = p.born <= q.born ? [p, q] : [q, p],
    parent = parentsOf(kin, a).some((k) => kin.same(k)[0] === kin.same(b)[0]) ? [q, p] : parentsOf(kin, b).some((k) => kin.same(k)[0] === kin.same(a)[0]) ? [p, q] : null,
    out = []
  if (parent) {
    const [up, down] = parent,
      old = between(up.birth, down.birth)
    if (old.n < 13 || old.n > 75 || up.died < down.born - 1) out.push("These dates do not fit a parent and child, so at least one of them must be wrong.")
    else if (up.birth.how !== "before" && up.birth.how !== "after" && down.birth.how !== "before" && down.birth.how !== "after") out.push(up.short + " was " + count(old) + " when " + down.short + " was born.")
  }
  const end = older.death.y < younger.death.y || (older.death.y === younger.death.y && (older.death.m || 13) <= (younger.death.m || 13)) ? older : younger
  if (older.died < younger.born) {
    const gap = between(older.death, younger.birth)
    out.unshift(older.short + " died " + (gap.n < 1 && !gap.about ? "less than a year" : yearsLong(gap)) + " before " + younger.short + " was born.")
    return { years: 0, words: out.join(" ") }
  }
  if (older.died === younger.born) {
    out.unshift(older.short + " died " + inYear(older.death) + ", the year " + younger.short + " was born.")
    return { years: 0, words: out.join(" ") }
  }
  const both = between(younger.birth, end.death)
  out.push("Their lives overlapped for " + yearsLong(both) + ", from " + said(younger.birth) + " to " + said(end.death) + ".")
  return { years: Math.max(0, both.n), words: out.join(" ") }
}
