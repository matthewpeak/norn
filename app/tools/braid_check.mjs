// Is the braid true, and is it well composed? node tools/braid_check.mjs [--quick]
// 1. The pictures of src/braid/plan.js: the opening, everyone in the tree chosen in turn, and
//    everyone's line alone, at six sizes, and again as other relatives see the tree.
// 2. The years, ages, counts and sentences of src/braid/lives.js, worked out a second time here
//    from the plain numbers and dates of data.json.
import { loadBraid } from "./braid_model.mjs"
const began = Date.now(),
  quick = process.argv.includes("--quick"),
  { J, m, see } = loadBraid(),
  raw = J.people,
  SIZES = [[1440, 900], [2966, 1526], [834, 1194], [1194, 834], [390, 844], [852, 393]]
const wrong = new Map()
let tried = 0
const ok = (true_, what, where) => {
  tried++
  if (true_) return
  if (!wrong.has(what)) wrong.set(what, [])
  wrong.get(what).push(where)
}
const near = (a, b, by = 0.6) => Math.abs(a - b) <= by

// ---------- what data.json itself says, without the app's model ----------
const gen = (n) => 31 - Math.clz32(n),
  identity = (n) => (raw[n].y0 ? [raw[n].g, raw[n].s, raw[n].y0, raw[n].y1].join("|") : String(n)),
  places = new Map()
for (const n of Object.keys(raw).map(Number)) if (raw[n].st !== "Living") places.set(identity(n), [...(places.get(identity(n)) || []), n])
const spots = new Map(Object.keys(raw).map((n) => [+n, (raw[n].st !== "Living" && places.get(identity(n))) || [+n]])),
  placesOf = (n) => spots.get(n) || [n],
  isParent = (child, parent) => placesOf(child).some((c) => placesOf(parent).some((p) => p >> 1 === c)),
  SURE = { Living: 3, Confirmed: 3, Probable: 2, "Shared tree only": 1, Conflict: 0 }
const knownParents = (n) => {
  const own = [2 * n, 2 * n + 1].filter((k) => raw[k])
  return own.length ? own : placesOf(n).flatMap((k) => [2 * k, 2 * k + 1]).filter((k) => raw[k])
}

// ---------- 1. the pictures ----------
const sample = (p, n = 40) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n,
      k = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3]
    return [0, 1].map((a) => p.reduce((s, q, j) => s + q[a] * k[j], 0))
  })
// The least distance between two ribbons, or anything over "care" when their boxes are that far apart.
const boxed = (A) => (A.box ??= [Math.min(...A.map((p) => p[0])), Math.min(...A.map((p) => p[1])), Math.max(...A.map((p) => p[0])), Math.max(...A.map((p) => p[1]))])
function apart(A, B, care = 60) {
  const a = boxed(A),
    b = boxed(B),
    dx = Math.max(a[0] - b[2], b[0] - a[2], 0),
    dy = Math.max(a[1] - b[3], b[1] - a[3], 0)
  if (dx > care || dy > care) return Math.max(dx, dy)
  let least = Infinity
  for (const p of A)
    for (const q of B) {
      const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2
      if (d < least) least = d
    }
  return Math.sqrt(least)
}
const meet = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.5 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.5
// Whether a name fits its room when it may break between words, at the size of type a view would use.
function fits(name, room, type) {
  const wide = (room.x1 - room.x0) / (type * 0.56)
  let lines = 1,
    at = 0
  for (const w of name.split(" ")) {
    if (w.length > wide) return false
    if (at && at + 1 + w.length > wide) [lines, at] = [lines + 1, w.length]
    else at += (at ? 1 : 0) + w.length
  }
  return lines * type * 1.2 <= room.y1 - room.y0 + 0.5
}
function look(kin, plan, frame, asked, trace, numbered) {
  const where = [asked, frame.w + "x" + frame.h, trace ? "trace" : ""].join(" ").trim(),
    is = (t, what) => ok(t, what, where),
    down = frame.way === "down",
    [U, V] = down ? ["y", "x"] : ["x", "y"],
    by = new Map(plan.people.map((p) => [p.id, p])),
    parent = new Map(plan.edges.map((e) => [e.to, e.from])),
    kids = new Map(plan.people.map((p) => [p.id, plan.edges.filter((e) => e.from === p.id).map((e) => by.get(e.to))]))
  // ---------- the family
  is(by.size === plan.people.length && plan.edges.length === by.size - 1, "one tree, everyone once")
  for (const e of plan.edges) {
    is(by.has(e.from) && by.has(e.to) && e.key === e.to, "an edge joins two people of the picture")
    is(numbered ? isParent(e.from, e.to) : kin.parents(e.from).includes(e.to), "every edge is a real parent and child")
    is(e.lanes.length > 0 && e.lanes.every((l) => by.has(l.line) && l.family >= 0 && l.family <= 3 && l.shade >= -1 && l.shade <= 1), "every line is someone's")
    if (numbered) is(e.lanes.every((l) => l.sure === SURE[raw[e.to].st]), "the evidence is the link's own")
    if (numbered) is(e.lanes.every((l) => l.line < 4 || l.family === (l.line >> (gen(l.line) - 2)) - 4), "a line has its family's color")
    // The lines of an edge are exactly the outermost people beyond it.
    const beyond = (id) => (kids.get(id).length ? kids.get(id).flatMap((k) => beyond(k.id)) : [id])
    is(JSON.stringify(e.lanes.map((l) => l.line).sort()) === JSON.stringify(beyond(e.to).sort()), "an edge has the lines that go through it")
    is(new Set(e.lanes.map((l) => l.family + "/" + l.shade)).size === e.lanes.length, "lines of one edge can be told apart")
  }
  const route = []
  for (let n = numbered ? asked : 0; n; n >>= 1) route.unshift(n)
  if (numbered) {
    is(JSON.stringify(plan.route) === JSON.stringify(route), "the route has every generation")
    is(plan.people.every((p) => raw[p.id]), "nobody is invented")
    is(plan.people.every((p) => (p.twin != null) === placesOf(p.id).length > 1 && (p.twin == null || placesOf(p.id).includes(p.twin))), "twins are marked")
    is(plan.people.every((p) => p.ends === !knownParents(p.id).length), "ends only where no parent is known")
    is(trace || plan.people.every((p) => p.more === (!kids.get(p.id).length && !!knownParents(p.id).length)), "more only where more is known")
  }
  is(plan.route.every((id, i) => by.get(id)?.onRoute && by.get(id).gen === i), "the route is in the picture")
  is(plan.people.every((p) => p.chosen === (p.id === plan.focus && plan.focus !== kin.root)), "the chosen one is marked")
  if (!trace) {
    // Everyone known beyond the base, as far as the picture goes, and what the chosen one brings.
    const far = Math.max(...plan.people.map((p) => p.gen)) - by.get(plan.base).gen
    let row = [plan.base]
    for (let i = 0; i < far; i++) {
      row = row.flatMap((id) => kin.parents(id).filter((k) => k != null))
      is(row.every((id) => by.has(id)), "nobody known is left out")
    }
    const two = kin.parents(plan.focus).filter((k) => k != null)
    if (plan.route.length > 1) is([...two, ...two.flatMap((k) => kin.parents(k).filter((g) => g != null))].every((id) => by.has(id)), "the chosen one has their parents and grandparents")
    if (plan.route.length === 1) is(far === frame.gens || row.every((id) => !kin.parents(id).some((k) => k != null)), "the first picture has all its generations")
  }
  // ---------- the frame
  const inside = (x, y, by = 0) => x >= frame.left - by && x <= frame.w - frame.right + by && y >= frame.top - by && y <= frame.h - frame.bottom + by
  is(plan.people.every((p) => inside(p.x, p.y)), "everyone is in the frame")
  is(plan.people.every((p) => p.quiet || (inside(p.room.x0, p.room.y0, 1) && inside(p.room.x1, p.room.y1, 1))), "every name is in the frame")
  const lines = plan.edges.map((e) => sample(e.path))
  is(lines.every((l) => l.every(([x, y]) => inside(x, y, 1))), "every ribbon is in the frame")
  // ---------- the composition
  const branch = plan.people.filter((p) => !plan.edges.some((e) => e.thin && e.from === p.id)),
    outer = branch.filter((p) => !kids.get(p.id).length).sort((a, b) => a[V] - b[V])
  if (!trace) {
    const gaps = outer.slice(1).map((p, i) => p[V] - outer[i][V]),
      cell = down ? (frame.w - frame.left - frame.right) / outer.length : (frame.h - frame.top - frame.bottom) / outer.length
    is(gaps.every((g) => near(g, cell)), "the outermost rows are even and fill the picture")
    is(branch.every((p) => !kids.get(p.id).length || near(p[V], kids.get(p.id).reduce((s, k) => s + k[V], 0) / kids.get(p.id).length)), "a child stands midway between the parents")
    const at = [...new Map(branch.map((p) => [p.gen, p[U]])).entries()].sort((a, b) => a[0] - b[0])
    is(branch.every((p) => near(p[U], at.find(([g]) => g === p.gen)[1])) && at.slice(2).every((a, i) => near(a[1] - at[i + 1][1], at[1][1] - at[0][1])), "generations stand at equal distances")
  }
  for (const p of plan.people) if (kids.get(p.id).length === 2) is(JSON.stringify(kids.get(p.id).sort((a, b) => a[V] - b[V]).map((k) => k.id)) === JSON.stringify(kin.parents(p.id)), "the father comes before the mother")
  plan.edges.forEach((e, i) => {
    const [a, b, c, d] = e.path,
      v = down ? 0 : 1
    if (!e.thin) is(near(a[v], b[v]) && near(c[v], d[v]), "ribbons leave and arrive level")
    is(near(a[0], by.get(e.from).x) && near(a[1], by.get(e.from).y) && near(d[0], by.get(e.to).x) && near(d[1], by.get(e.to).y), "ribbons begin and end at their people")
    if (!e.thin) is(lines[i].slice(1).every((q, k) => q[1 - v] > lines[i][k][1 - v]), "ribbons never turn back")
    // ---------- nothing crosses
    const wide = m.girth(e.lanes.length, frame, e.thin)
    plan.edges.forEach((f, k) => {
      if (k <= i) return
      const both = wide + m.girth(f.lanes.length, frame, f.thin)
      if (e.from === f.from) {
        // Two parents of one child: together at the child, then always on their own sides.
        const side = Math.sign(by.get(f.to)[V] - by.get(e.to)[V])
        is(lines[i].every((q, j) => !j || (lines[k][j][v] - q[v]) * side > 0), "two parents' ribbons part once and never meet again")
        is(apart(lines[i].slice(-14), lines[k].slice(-14)) > both, "two parents' ribbons end apart")
      } else if (e.to === f.from || f.to === e.from) {
        const [first, then] = e.to === f.from ? [lines[i], lines[k]] : [lines[k], lines[i]]
        const least = Math.min(0.5, apart([first[0]], [first[40]]) / 50, apart([then[0]], [then[40]]) / 50)
        is(apart(first.slice(0, -4), then.slice(1)) > least && apart(first, then.slice(4)) > least, "a ribbon meets the next only at the person between them")
      } else is(apart(lines[i], lines[k]) > (trace || (e.thin && f.thin) ? 1 : both), "ribbons of different people never touch")
    })
  })
  // ---------- names
  const named = plan.people.filter((p) => !p.quiet)
  named.forEach((p, i) => {
    for (const q of named.slice(i + 1)) is(!meet(p.room, q.room), "no two names overlap")
    // 11 px is the least a name may be set in, and only for a long word on a phone.
    is((Math.min(frame.w, frame.h) < 500 ? [13, 12, 11] : [15, 13]).some((type) => fits(kin.person(p.id).short, p.room, type)), "the name fits its room")
    plan.edges.forEach((e, k) => {
      const g = e.thin ? 1 : m.girth(e.lanes.length, frame) * 0.7
      is(!lines[k].some(([x, y]) => x > p.room.x0 - g && x < p.room.x1 + g && y > p.room.y0 - g && y < p.room.y1 + g), "no ribbon runs through a name")
    })
    for (const q of plan.people) if (q !== p) is(!(q.x > p.room.x0 && q.x < p.room.x1 && q.y > p.room.y0 && q.y < p.room.y1), "no point lies under a name")
  })
  is(named.some((p) => p.id === plan.focus) && named.some((p) => p.id === kin.root) && branch.every((p) => !p.quiet), "the start, the chosen one and their family are named")
}
const clocked = (what) => process.argv.includes("--time") && console.log(((Date.now() - began) / 1000).toFixed(1) + "s", what)
const first = see("1"),
  numbers = Object.keys(raw).map(Number)
for (const [w, h] of SIZES) {
  const frame = m.frameFor(w, h)
  for (const n of quick ? numbers.filter((n) => n < 128 || n % 7 === 0) : numbers) {
    look(first.kin, m.planBraid(first.kin, { focus: n, frame }), frame, n, false, true)
    look(first.kin, m.planTrace(first.kin, { id: n, frame }), frame, n, true, true)
  }
}
clocked("pictures")
// As other people see it: the tree starts elsewhere, so only the family itself can be the measure.
const others = ["2", "3", "2.3-1", "4.5-2", "6.7-2", "4-2", "8.9-3", "54.55-3", "52.53-3_54.55-3", "434.435-2", "890.891-2"]
for (const who of others) {
  const s = see(who),
    all = s.view.keys().filter((n) => s.model.get(n))
  for (const [w, h] of [SIZES[0], SIZES[4], SIZES[5]]) {
    const frame = m.frameFor(w, h)
    for (const n of all.filter((n, i) => i < 24 || i % (quick ? 40 : 6) === 0)) {
      const plan = m.planBraid(s.kin, { focus: n, frame })
      look(s.kin, plan, frame, n, false, false)
      ok(JSON.stringify(plan.route) === JSON.stringify(s.view.path(n).reverse()), "the route is the one the app gives", who + " " + n)
      look(s.kin, m.planTrace(s.kin, { id: n, frame }), frame, n, true, false)
    }
  }
}

clocked("as others see them")

// ---------- 2. the lives ----------
const DAY = 864e5,
  MON = "JanFebMarAprMayJunJulAugSepOctNovDec",
  rough = (t) => /about|before|after/.test(t || "")
// The first and the last day a written date can mean, as day numbers: a day, a month or a year.
function daysOf(text, year) {
  const [, d1, mon, d2] = /(\d{1,2})? ?\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w* ?(\d{1,2})?\b/.exec(String(text || "").replace(String(year), "")) || [],
    day = +(d1 || d2 || 0),
    m = mon ? MON.indexOf(mon) / 3 : 0,
    at = (y, m, d) => {
      const t = new Date(0)
      t.setUTCFullYear(y, m, d)
      return Math.round(t / DAY)
    }
  return day ? [at(year, m, day), at(year, m, day)] : mon ? [at(year, m, 1), at(year, m + 1, 0)] : [at(year, 0, 1), at(year, 11, 31)]
}
// Whole years from one day to another, by walking the anniversaries.
function anniversaries(from, to) {
  const a = new Date(from * DAY)
  let n = -1
  for (const d = new Date(a); d <= to * DAY; n++) d.setUTCFullYear(a.getUTCFullYear() + n + 2)
  return n
}
const dead = (n) => raw[n].st !== "Living",
  full = (n) => dead(n) && !!raw[n].y0 && !!raw[n].y1,
  there = (n, y) => raw[n].y0 <= y && (y < raw[n].y1 || (y === raw[n].y1 && !/^before \d{4}$/.test(raw[n].d || "")))
// [least, most]: what the age can be, from what is written down.
function span(aText, aYear, bText, bYear) {
  const a = daysOf(aText, aYear),
    b = daysOf(bText, bYear)
  // Without the month, or without the day in the month of the birthday, "about" is always fair.
  const wide = a[1] - a[0] > 31 || b[1] - b[0] > 31,
    blind = wide || (a[1] - a[0] + b[1] - b[0] > 0 && new Date(a[0] * DAY).getUTCMonth() === new Date(b[1] * DAY).getUTCMonth())
  return [anniversaries(a[1], b[0]), anniversaries(a[0], b[1]), blind]
}
const shortOf = (n) => first.kin.person(n).short,
  uniq = (ids) => ids.filter((n, i) => ids.findIndex((k) => placesOf(k)[0] === placesOf(n)[0]) === i)
const says = (words, n, about, rough, [lo, hi, blind], what, where) => {
  ok(n >= lo && n <= hi, what, where + ": " + words)
  ok(!!about === (rough || lo !== hi) || (about && blind), "about is said exactly when a day is missing", where + ": " + words)
}
const BANNED = /\b(met|knew|meet|meeting|together|saw|seen|maybe|perhaps|possibly|undefined|null|NaN)\b|  |\.\.|,\./
function year(kin, plan, ids, y, where) {
  const t = m.tellYear(kin, ids, y, plan.base),
    all = uniq(ids),
    known = all.filter(full),
    on = known.filter((n) => there(n, y))
  ok(t.of === known.length && t.living === all.filter((n) => !dead(n)).length && t.undated === all.length - t.of - t.living, "who counts", where)
  ok(JSON.stringify(t.alive.map((a) => a.id).sort()) === JSON.stringify([...on].sort()), "who was alive", where)
  for (const a of t.alive) {
    const p = raw[a.id],
      last = y === p.y1
    if (!last) ok(a.age === y - p.y0 && a.about === rough(p.b), "ages", where + " " + a.id)
    else {
      const [lo, hi] = span(p.b, p.y0, p.d, p.y1)
      ok(a.age >= Math.max(0, lo) && a.age <= Math.max(0, hi) && (lo === hi || a.about), "ages in the last year", where + " " + a.id)
    }
  }
  ok(!BANNED.test(t.words + t.scope) && /^[A-Z0-9].*\.$/.test(t.words), "plain sentences", where + ": " + t.words)
  if (!known.length) return
  // Count each generation again, from the base that the picture has, and look for exactly that in the words.
  const [now] = t.words.split(/ The years of /),
    parts = now.match(/[^.]*(?:\b(?:Sr|Jr)\.[^.]*)*\./g).map((s) => s.trim()),
    alive = parts.find((s) => / (were|was)( both)? alive\.$| were alive: /.test(s)) || "",
    died = parts.find((s) => s.endsWith(" had died.")) || ""
  if (!on.length) return ok(/^(Nobody here|Everyone here|.+ had died\.)/.test(now), "nobody alive", where + ": " + now)
  if (plan.trace || ids.every((n) => knownParents(n).filter((k) => ids.includes(k)).length < 2)) {
    const say = /^All (\d+) people/.exec(alive) || /^(?:Of the )(\d+) people/.exec(alive) || /^\d+ of the (\d+) people/.exec(alive)
    if (known.length > 2) ok(+say?.[1] === known.length, "the line's total", where + ": " + alive)
    const k = /^All (\d+)/.exec(alive)?.[1] ?? /^(\d+) of the/.exec(alive)?.[1] ?? /known, (\d+) were/.exec(alive)?.[1] ?? (/only/.test(alive) ? 1 : on.length)
    return ok(+k === on.length, "how many on the line", where + ": " + alive)
  }
  let row = [plan.base],
    beyond = []
  for (let far = 0; row.some((n) => all.includes(n)); far++, row = row.flatMap(knownParents)) {
    const mine = row.filter((n) => all.includes(n))
    beyond.push(...mine)
    const D = mine.filter(full),
      A = D.filter((n) => there(n, y)),
      word = ["", "parents", "grandparents", "great-grandparents", "great-great-grandparents"][far]
    if (!D.length || !mine.length) continue
    const phrase = far && word ? new RegExp("(?<![\\w-])(?:[Bb]oth|[Aa]ll (\\d+)|(\\d+) of (?:the )?(\\d+))(?: known)? " + word) : null,
      hit = phrase?.exec(alive),
      gone = phrase?.exec(died)
    if (D.length === 1 || (D.length === 2 && A.length === 1)) ok(A.every((n) => alive.includes(shortOf(n))), "someone alone is named", where + ": " + now)
    else if (!A.length) ok(!hit, "nobody of this generation was alive", where + ": " + now)
    else if (A.length === D.length) ok(hit && !hit[2] && (D.length === 2 || +hit[1] === D.length), "all of a generation", where + ": " + now)
    else ok(hit && +hit[2] === A.length && +hit[3] === D.length, "some of a generation", where + ": " + now)
    if (D.length > 1 && D.every((n) => y > raw[n].y1)) ok(gone && (D.length === 2 || +gone[1] === D.length), "all of a generation had died", where + ": " + now)
    if (D.length > 2) ok(/known years/.test(now) || !(hit || gone) || mine.filter(dead).length === D.length, "missing dates are owned to", where + ": " + now)
  }
  const back = all.filter((n) => !beyond.includes(n) && full(n)),
    way = back.filter((n) => there(n, y)),
    said = /(?:(\d+) of|all) (\d+) people on the way back/i.exec(alive)
  if (way.length > 2) ok(+(said?.[1] ?? said?.[2]) === way.length && +said?.[2] === back.length, "the way back", where + ": " + now)
  else ok(way.every((n) => alive.includes(shortOf(n))), "the way back is named", where + ": " + now)
}
// The sentence is taken apart and every number in it is worked out again.
function best(kin, plan, ids, chosen, where) {
  const t = m.tellBest(kin, ids, chosen, plan.base),
    all = uniq(ids),
    find = (short, near) => all.filter((n) => shortOf(n) === short && (near == null || isParent(near, n) || isParent(n, near))),
    bad = (what) => ok(false, what, where + ": " + t.words)
  ok(!BANNED.test(t.words) && /^[A-Z0-9].*\.$/.test(t.words), "plain sentences", where + ": " + t.words)
  if (t.year == null) return ok(!all.some(full), "a year whenever there is one", where)
  ok(t.about.every((n) => all.some((k) => placesOf(k).includes(n))), "about people on screen", where)
  ok(t.ages.every((a) => (a.age < 1 ? /less than a year old|about 0/ : new RegExp("\\b" + (a.about ? "about " : "(?<!about )") + a.age + "\\b")).test(t.words) && t.about.includes(a.id)), "the ages beside the sentence are those in it", where + ": " + t.words)
  const tree = /^Going by a shared tree, /.exec(t.words)?.[0] || "",
    words = t.words.slice(tree.length)
  let x
  if ((x = /^(.+) when (.+) was born\.$/.exec(words)) && / was (about )?\d/.test(x[1])) {
    const child = all.find((n) => shortOf(n) === x[2] && t.about[0] === n)
    if (!child) return bad("the child in the sentence")
    ok(t.year === raw[child].y0, "the year of the sentence", where)
    for (const [, who, about, n] of x[1].matchAll(/(.+?) was (about )?(\d+)(?: and |, |$)/g)) {
      const p = find(who, child).find((k) => isParent(child, k))
      if (!p) return bad("the parent in the sentence")
      says(t.words, +n, about, rough(raw[p].b) || rough(raw[child].b), span(raw[p].b, raw[p].y0, raw[child].b, raw[child].y0), "a parent's age", where)
      ok(raw[p].st !== "Conflict" && (!!tree || raw[p].st !== "Shared tree only"), "what a shared tree says is owned to", where + ": " + t.words)
    }
  } else if ((x = /^(.+) died (?:in|about) (?:about )?(\d{4}), when (.+) was (?:(about )?(\d+)|less than a year old)\.$/.exec(words))) {
    const [a, b] = t.about
    if (shortOf(a) !== x[1] || shortOf(b) !== x[3]) return bad("the people in the sentence")
    ok(raw[a].y1 === +x[2] && t.year === +x[2], "the year of a death", where + ": " + t.words)
    says(t.words, +(x[5] || 0), x[4], rough(raw[a].d) || rough(raw[b].b), span(raw[b].b, raw[b].y0, raw[a].d, raw[a].y1), "an age at a death", where)
    ok(!!tree || [a, b].every((n) => raw[n].st !== "Shared tree only" || n === b), "what a shared tree says is owned to", where + ": " + t.words)
  } else if ((x = /^(.+) lived to the age of (about )?(\d+)\.$/.exec(words))) {
    const p = raw[t.about[0]]
    says(t.words, +x[3], x[2], rough(p.b) || rough(p.d), span(p.b, p.y0, p.d, p.y1), "the length of a life", where)
  } else if ((x = /^All 4 grandparents (were alive when|had died before) (.+) was born\.$/.exec(words))) {
    const [c, ...olds] = t.about
    ok(shortOf(c) === x[2] && olds.length === 4 && olds.every((g) => knownParents(c).some((p) => isParent(p, g))), "four grandparents", where)
    ok(olds.every((g) => (x[1] === "were alive when" ? raw[g].y1 > raw[c].y0 : raw[g].y1 < raw[c].y0)), "alive at a birth", where)
  } else if (/ was born .* and died .*\.$/.test(words) || /^No two of the/.test(words)) {
    if (/^No two/.test(words)) for (let y = 1500; y <= 2030; y++) ok(all.filter((n) => full(n) && there(n, y)).length < 2, "no two at one time", where + ": " + words)
  } else if ((x = /^(.*?)alive (?:(?:in|around) (\d{4})|from (?:about )?(\d{4}) to (?:about )?(\d{4}))(.*)$/.exec(words))) {
    const from = +(x[2] || x[3]),
      to = +(x[2] || x[4]),
      at = (y) => all.filter((n) => full(n) && there(n, y)).length,
      most = at(from),
      span1 = / while .+ lived/.test(x[5]) || (chosen != null && full(chosen)) ? [raw[chosen].y0, raw[chosen].y1] : [1500, 2030]
    for (let y = from; y <= to; y++) ok(at(y) === most, "the same number in all those years", where + ": " + t.words)
    for (let y = span1[0]; y <= span1[1]; y++) ok(at(y) <= most, "never more at one time", where + ": " + t.words)
    for (const y of [from - 1, to + 1]) if (y >= span1[0] && y <= span1[1]) ok(at(y) < most, "those years and no fewer", where + ": " + t.words)
    ok(t.year >= from && t.year <= to, "the cursor stands in those years", where)
    const n = /^(\d+) of the (\d+) people here/.exec(x[1])
    if (n) ok(+n[1] === most && +n[2] === all.filter(full).length, "how many of how many", where + ": " + t.words)
    else ok(most === all.filter(full).length, "everyone at once", where + ": " + t.words)
  } else bad("a sentence nobody can check")
}
function pair(kin, a, b) {
  const t = m.tellPair(kin, a, b),
    where = a + " and " + b
  ok(!BANNED.test(t.words), "plain sentences", where + ": " + t.words)
  if (placesOf(a).includes(b)) return ok(t.words === "", "nothing about one person twice", where)
  if (!full(a) || !full(b)) return ok(t.years === null, "nothing about people without dates", where)
  const over = /overlapped for (?:(about )?(\d+) years?|less than a year|about a year), from (?:(?:about|before|after) )?(\d+) to (?:(?:about|before|after) )?(\d+)\./.exec(t.words),
    [A, B] = [raw[a], raw[b]],
    from = Math.max(A.y0, B.y0),
    to = Math.min(A.y1, B.y1)
  if (from < to) {
    const late = A.y0 > B.y0 || (A.y0 === B.y0 && daysOf(A.b, A.y0)[0] > daysOf(B.b, B.y0)[0]) ? A : B,
      ends = A.y1 < B.y1 || (A.y1 === B.y1 && daysOf(A.d, A.y1)[1] < daysOf(B.d, B.y1)[1]) ? A : B
    ok(over && +over[3] === from && +over[4] === to, "the years two lives share", where + ": " + t.words)
    if (over?.[2]) says(t.words, +over[2], over[1], rough(late.b) || rough(ends.d), A.y0 === B.y0 || A.y1 === B.y1 ? [to - from - 1, to - from].map((n) => (over[1] ? n : +over[2])) : span(late.b, from, ends.d, to), "how many years", where)
  } else ok(!over && / died /.test(t.words) && t.years === 0, "lives that never overlap", where + ": " + t.words)
  if (isParent(a, b) || isParent(b, a)) {
    const [up, down] = isParent(a, b) ? [b, a] : [a, b],
      x = new RegExp(shortOf(up).replace(/[.*+?()[\]]/g, "\\$&") + " was (about )?(\\d+) when").exec(t.words)
    if (x) says(t.words, +x[2], x[1], rough(raw[up].b) || rough(raw[down].b), span(raw[up].b, raw[up].y0, raw[down].b, raw[down].y0), "a parent's age", where)
    else ok(/do not fit/.test(t.words) || /before|after/.test(raw[up].b + raw[down].b), "dates that do not fit are owned to", where + ": " + t.words)
  }
}
const tall = m.frameFor(1440, 900),
  { kin } = first
function rows(frame, ids, where) {
  const L = m.planLives(kin, { ids, frame }),
    is = (t, what) => ok(t, what, where + " " + frame.w + "x" + frame.h),
    y0 = frame.top,
    y1 = frame.h - frame.bottom
  is(L.rows.length + L.left.length === uniq(ids).length, "everyone has a row or a reason")
  is(L.rows.every((r) => full(r.id) && r.from === raw[r.id].y0 && r.to === raw[r.id].y1 && r.fromAbout === rough(raw[r.id].b) && r.toAbout === rough(raw[r.id].d)), "rows run from birth to death")
  is(L.left.every((l) => (l.why === "living") === !dead(l.id) && (l.why === "room" || !full(l.id))), "left out for a true reason")
  is(L.rows.every((r) => near(L.at(r.from), r.x0) && near(L.at(r.to), r.x1) && r.x0 >= frame.left + frame.name && r.x1 <= frame.w - frame.right + 0.5 && r.y > y0 && r.y < y1), "rows are in the frame")
  is(L.rows.slice(1).every((r, i) => r.y - L.rows[i].y >= Math.min(17, (y1 - y0) / 14) - 0.01), "rows never touch")
  is(new Set(L.rows.map((r) => r.family)).size === L.rows.filter((r, i) => !i || r.family !== L.rows[i - 1].family).length, "families stay in one piece")
  for (let y = L.axis.from; y <= L.axis.to; y += 7) is(L.yearAt(L.at(y)) === y, "the calendar reads both ways")
  is(L.axis.ticks.length > 1 && L.axis.ticks.length < 40 && L.rows.every((r) => r.from >= L.axis.from && r.to <= L.axis.to), "the calendar holds everyone")
}
let told = 0
for (const n of quick ? numbers.filter((n) => n < 64) : numbers) {
  for (const trace of [false, true]) {
    const plan = trace ? { ...m.planTrace(kin, { id: n, frame: tall }), trace: true } : m.planBraid(kin, { focus: n, frame: tall }),
      ids = plan.people.map((p) => p.id),
      where = n + (trace ? " trace" : "")
    const known = ids.filter(full),
      from = Math.min(...known.map((k) => raw[k].y0), 2020) - 4,
      to = Math.max(...known.map((k) => raw[k].y1), 1500) + 4
    // Every year in which something changes, and steps between them.
    const years = new Set(known.flatMap((k) => [raw[k].y0 - 1, raw[k].y0, raw[k].y1, raw[k].y1 + 1]))
    for (let y = from; y <= to; y += n < 32 ? 1 : 9) years.add(y)
    for (const y of years) year(kin, plan, ids, y, where + " in " + y)
    told += years.size
    best(kin, plan, ids, n, where)
    for (const size of [SIZES[0], SIZES[4], SIZES[5]]) rows(m.frameFor(...size), ids, where)
  }
  if (n > 1) pair(kin, n >> 1, n)
  pair(kin, n, numbers[(numbers.indexOf(n) * 7 + 3) % numbers.length])
}
clocked("lives")
// ---------- the whole family from far away: src/braid/whole.js ----------
for (const [w, h] of SIZES) {
  const down = h > w,
    frame = { w, h, way: down ? "down" : "across", left: down ? 14 : 100, right: down ? 14 : 130, top: down ? 40 : 10, bottom: down ? 48 : 10 },
    p = m.planAll(kin, { frame }),
    is = (t, what) => ok(t, what, "all " + w + "x" + h),
    ends = numbers.filter((n) => !raw[2 * n] && !raw[2 * n + 1]),
    [U, V] = down ? [1, 0] : [0, 1]
  is(p.threads.length === ends.length && ends.every((n) => p.threads.some((t) => t.leaf === n)), "one thread for each person whose parents are not known")
  for (const t of p.threads) {
    let n = t.leaf
    for (const { cord } of t.on) {
      is(p.cords[cord].id === n, "a thread runs from child to child")
      n >>= 1
    }
    is(n === 0, "every thread ends in the start of the tree")
    is(t.leaf < 4 || t.family === (t.leaf >> (gen(t.leaf) - 2)) - 4, "a thread has its family's color")
  }
  is(p.cords.every((c) => c.n === p.threads.filter((t) => t.on.some((o) => p.cords[o.cord] === c)).length), "a cord counts the threads in it")
  is([...p.places.values()].every((q) => q.x >= frame.left - 1 && q.x <= w - frame.right + 1 && q.y >= frame.top - 1 && q.y <= h - frame.bottom + 1), "everyone is in the frame")
  // Within a generation nobody changes places, and threads keep their distance.
  const rows = {}
  for (const n of numbers) (rows[gen(n)] ??= []).push(p.cords.find((c) => c.id === n).from[V])
  for (const g of Object.values(rows)) is(g.slice(1).every((v, i) => v - g[i] > p.cell * 0.95), "nobody crosses anybody")
  is(p.cords.every((c) => c.child == null || c.from[U] > c.to[U]), "every cord runs toward the start")
}
clocked("the whole family")
// ---------- what the commission asks of the first picture ----------
{
  const plan = m.planBraid(kin, { frame: tall }),
    ids = plan.people.map((p) => p.id),
    four = [4, 5, 6, 7],
    eight = [8, 9, 10, 11, 12, 13, 14, 15],
    whole = [...four, ...eight].every((n) => raw[n] && there(n, 1930))
  if (whole) ok(m.tellYear(kin, ids, 1930).words === "All 4 grandparents and all 8 great-grandparents were alive.", "the example year", m.tellYear(kin, ids, 1930).words)
  if (whole) ok(m.tellBest(kin, ids, null, plan.base).year === 1930, "the example year comes by itself", JSON.stringify(m.tellBest(kin, ids, null)))
}
// The same places at the size where everything is drawn a second time: nothing depends on the order of the calls.
ok(JSON.stringify(m.planBraid(see("1").kin, { focus: 5, frame: tall })) === JSON.stringify(m.planBraid(kin, { focus: 5, frame: tall })), "the same picture every time", "")

for (const [what, at] of wrong) console.log("WRONG", what, "|", at.length, "times |", at.slice(0, 4).join(" | "))
console.log(wrong.size ? wrong.size + " kinds of fault" : "All right:", tried, "comparisons,", numbers.length, "people,", told, "sentences of years")
process.exit(wrong.size ? 1 : 0)
