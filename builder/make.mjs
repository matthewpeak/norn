// Turns a checked family into what the app reads: data.json and the files in app/content.
// What each of those files means is in the head of the module in app/src that reads it.
import { join } from "node:path"
import { livingIn, sizeOf, yearOf } from "./load.mjs"
import { matchesOf } from "./match.mjs"

const STATUS = { confirmed: "Confirmed", probable: "Probable", tree: "Shared tree only", conflict: "Conflict" }
const GROUP = { confirmed: ["proven", "Proven by records"], probable: ["probable", "Probable"], tree: ["tree", "Shared tree only"], conflict: ["conflict", "Dates or names conflict"] }
export const spotOf = (places, name) => {
  const v = name && places[name],
    at = Array.isArray(v) ? v : v?.at
  return at ? { lat: at[0], lon: at[1], area: !Array.isArray(v) && !!v.area } : null
}
export function homeOf(settings) {
  const [west, south, east, north] = settings.home?.box || [-180, -60, -30, 85]
  return (s) => s.lon >= west && s.lat >= south && s.lon < east && s.lat <= north
}
export const countryOf = (place) => (place || "").split(", ").pop()
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "" && v !== null && !(Array.isArray(v) && !v.length)))
const slug = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")

// [petroc|Petroc] as it is read: Petroc.
export const plain = (s) => s.replace(/\[[^\]|]*\|([^\]]*)\]/g, "$1")
const slim = (v) => +v.toFixed(4)
const around = (outline) => {
  const xs = outline.map((c) => c[0]),
    ys = outline.map((c) => c[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(slim)
}

export function makeData(family) {
  const { settings, people, records, places, chapters, events, accounts, groups, viewpoint, at, numbers } = family,
    living = livingIn(family),
    home = homeOf(settings),
    numberOf = (id) => numbers.get(id)?.[0],
    get = (n) => people[at.get(n)],
    known = (n) => at.has(n) && !living(at.get(n)),
    first = (p) => /“([^”]+)”/.exec(p.given || "")?.[1] || (p.given || "").split(" ")[0]

  // One wedding for a couple, whichever of them it is written on.
  const wedding = (n) => {
    const mate = n > 1 ? at.get(n ^ 1) : null
    for (const id of [at.get(n), mate]) {
      const p = id && people[id]
      if (p?.married) return p.married
      const other = id === mate ? at.get(n) : mate
      const w = p?.weddings?.find((w) => w.with === other)
      if (w) return w
    }
    return null
  }
  // ---------- records
  const sizes = new Map(),
    sizeOn = (id, page = 0) => {
      const file = records[id]?.pictures?.[page]
      if (!file) return null
      if (!sizes.has(file)) sizes.set(file, sizeOf(join(family.folder, "pictures", file)) || [1, 1])
      return sizes.get(file)
    }
  const recordIds = Object.keys(records).filter((id) => records[id].people.some((k) => numbers.has(k)))
  const outRecords = recordIds.map((id) => {
    const r = records[id],
      // Everyone it names, at every place they hold in the tree.
      ids = [...new Set(r.people.flatMap((k) => numbers.get(k) || []))]
    return clean({
      id,
      title: r.title,
      year: r.year ?? undefined,
      kind: r.kind,
      place: r.place,
      image: r.pictures?.[0] || undefined,
      images: r.pictures,
      people: ids,
      says: r.says,
      why: r.why,
      transcript: r.transcript,
      fit_note: r.caution,
      citation: r.citation,
      top: !!r.highlight,
    })
  })
  // ---------- people
  const outPeople = {}
  for (const [n, id] of at) {
    const p = people[id]
    if (living(id)) {
      outPeople[n] = clean({ g: first(p), s: p.surname, st: "Living" })
      continue
    }
    const wed = wedding(n)
    outPeople[n] = clean({
      g: p.given || "Unknown",
      s: p.surname,
      st: STATUS[p.sure || "tree"],
      src: p.sources,
      b: p.born?.date,
      bp: p.born?.place,
      d: p.died?.date,
      dp: p.died?.place,
      bu: p.buried,
      m: wed && !(n > 1 && at.has(n ^ 1) && living(at.get(n ^ 1))) ? [wed.date || "", wed.place || ""] : undefined,
      y0: yearOf(p.born?.date),
      y1: yearOf(p.died?.date),
      n: p.note,
      sib: p.siblings?.join("; "),
      story: p.story,
      link: p.parentsWhy,
      facts: p.facts,
      bad: p.wrong ? 1 : undefined,
      photo: p.photo && recordIds.includes(p.photo) ? { f: records[p.photo].pictures[0], r: recordIds.indexOf(p.photo) } : undefined,
    })
  }
  // ---------- places and routes
  const spots = new Map(),
    routes = {}
  const spot = (name, n, what, when) => {
    const s = spotOf(places, name)
    if (!s) return
    if (!spots.has(name)) spots.set(name, [name, s.lat, s.lon, s.area, []])
    spots.get(name)[4].push([n, what, when || ""])
  }
  for (const n of at.keys()) {
    if (!known(n)) continue
    const p = get(n),
      mate = n > 1 && known(n ^ 1) ? get(n ^ 1) : null,
      wed = mate || !(n > 1 && at.has(n ^ 1)) ? wedding(n) : null,
      name = (q) => [first(q), q.surname].filter(Boolean).join(" ")
    spot(p.born?.place, n, "Born", p.born?.date)
    if (wed) spot(wed.place, n, "Married" + (mate ? " " + name(mate) : ""), wed.date)
    spot(p.died?.place, n, "Died", p.died?.date)
    spot(p.buried, n, "Buried", "")
    const stops = [],
      stop = (date, place) => {
        const s = spotOf(places, place),
          y = yearOf(date)
        if (s && y) stops.push([y, s.lat, s.lon, stops.length])
      }
    stop(p.born?.date, p.born?.place)
    if (wed) stop(wed.date, wed.place)
    if (n > 1 && known(n >> 1)) stop(get(n >> 1).born?.date, get(n >> 1).born?.place)
    stop(p.died?.date, p.died?.place)
    // Birth comes first and death last; the order of the rest follows the years.
    stops.sort((a, b) => a[0] - b[0] || a[3] - b[3])
    const path = stops.filter((s, i) => !i || s[1] !== stops[i - 1][1] || s[2] !== stops[i - 1][2]).map((s) => s.slice(0, 3))
    if (path.length > 1) routes[n] = path
  }
  // ---------- who crossed
  const birthSpot = (p) => spotOf(places, p.born?.place),
    crossed = []
  for (const n of at.keys()) {
    if (!known(n)) continue
    const p = get(n),
      from = birthSpot(p),
      later = [p.died?.place, wedding(n)?.place, n > 1 && known(n >> 1) ? get(n >> 1).born?.place : null].map((x) => spotOf(places, x)).filter(Boolean)
    if (p.crossing || (from && !home(from) && later.some(home))) crossed.push(n)
  }
  const lineName = (n) => {
    while (n > 7) n >>= 1
    return settings.lines?.[n - 4]?.name || get(n)?.surname || ""
  }
  const origins = crossed.map((n) => {
    const p = get(n),
      c = p.crossing || {}
    return { line: lineName(n), n, name: [p.given, p.surname].filter(Boolean).join(" "), from: p.born?.place || "", country: countryOf(p.born?.place), crossed: c.when || "", settled: c.settled || "", ev: c.state === "documented" ? "record" : "tree", source: "", doubt: c.doubt || "", self: true }
  })
  // ---------- groups
  const once = (ids) => [...new Set(ids.map((n) => numberOf(at.get(n))))].sort((a, b) => a - b),
    all = [...at.keys()].filter(known),
    outGroups = []
  function group(section, id, name, why, ids, extra) {
    ids = once(ids)
    if (!ids.length && !extra?.kin?.length) return
    const born = ids.map((n) => yearOf(get(n).born?.date)).filter(Boolean),
      from = Math.min(...born),
      to = Math.max(...born)
    outGroups.push(clean({ section, id, name, when: born.length ? "born " + (from === to ? from : from + " to " + to) : "", people: ids, why, ...extra }))
  }
  const has = (s, part) => !!s && s.toLowerCase().includes(part.toLowerCase()),
    birth = (n) => yearOf(get(n).born?.date),
    death = (n) => yearOf(get(n).died?.date)
  const reach = (g) =>
    g.people
      ? g.people.map(numberOf).filter((n) => n && known(n))
      : all.filter((n) => {
          const p = get(n)
          return (
            (!g.place || [p.born?.place, p.died?.place, p.buried, wedding(n)?.place].some((s) => has(s, g.place))) &&
            (!g.bornIn || has(p.born?.place, g.bornIn)) &&
            (!g.diedIn || has(p.died?.place, g.diedIn)) &&
            (!g.bornFrom || birth(n) >= g.bornFrom) &&
            (!g.bornBefore || (birth(n) && birth(n) < g.bornBefore))
          )
        })
  const asides = groups.filter((g) => g.apart)
  for (const g of groups) if (!g.apart) group(g.section, g.id, g.name, g.why, reach(g))
  const FROM = "Where they came from",
    held = (n) => !get(n).wrong,
    abroad = new Map()
  group(FROM, "crossed", "The ones who crossed", "Born abroad, settled " + (settings.home?.inside || "In America").replace(/^In /, "in "), crossed.filter(held))
  for (const n of all) {
    const s = birthSpot(get(n)),
      c = countryOf(get(n).born?.place)
    if (s && !home(s) && held(n)) abroad.set(c, [...(abroad.get(c) || []), n])
  }
  for (const [c, ids] of [...abroad].sort((a, b) => b[1].length - a[1].length)) group(FROM, "from-" + slug(c), c, "Born in " + c, ids)
  for (const e of settings.eras || []) {
    const until = e.until || e.year,
      age = e.age ?? 18
    group("What they lived through", e.id || slug(e.name), e.name, (age === 18 ? "Of age by " : "At least " + age + " in ") + e.year + (until === e.year ? "" : ", and lived to see " + until), all.filter((n) => birth(n) && death(n) && birth(n) <= e.year - age && death(n) >= until))
  }
  // Everyone who served, and inside that a group for each war, in the order of the wars.
  const wars = new Map()
  for (const n of all) {
    if (numberOf(at.get(n)) !== n) continue
    for (const { war, ...s } of get(n).service || []) wars.set(war, [...(wars.get(war) || []), { n, war: "war-" + slug(war), ...s, as: s.as || "Served" }])
    for (const { war, ...s } of get(n).relativesServed || []) wars.set(war, [...(wars.get(war) || []), { n, ...s, as: s.as || "Served" }])
  }
  if (wars.size) {
    const LIVED = "What they lived through",
      years = (list) => list.flatMap((s) => (s.when.match(/\d{4}/g) || []).map(Number)),
      span = (list) => { const y = years(list); return y.length ? (Math.min(...y) === Math.max(...y) ? "" + y[0] : Math.min(...y) + " to " + Math.max(...y)) : "" },
      sorted = [...wars].sort((a, b) => Math.min(...years(a[1])) - Math.min(...years(b[1]))),
      whole = sorted.flatMap(([, list]) => list.filter((s) => !s.name)),
      ids = (list) => list.map((s) => s.n)
    const kinIn = (war, list) => list.filter((s) => s.name).map(({ n, ...s }) => ({ ...s, of: n, side: s.side || war, war: "war-" + slug(war) }))
    group(LIVED, "veterans", "Veterans", "Each of them served, going by a record or by what someone told", ids(whole), { short: "All veterans", when: "By war, " + span(whole.length ? whole : sorted.flatMap(([, list]) => list)), served: whole, kin: whole.length ? undefined : sorted.flatMap(([war, list]) => kinIn(war, list)) })
    for (const [war, list] of sorted) {
      const own = list.filter((s) => !s.name)
      group(LIVED, "war-" + slug(war), war + " veterans", "", ids(own), { parent: "veterans", short: war, when: span(list), served: own, kin: kinIn(war, list) })
    }
    for (const g of asides) group(LIVED, g.id, g.name, g.why, reach(g), { parent: "veterans", apart: true })
  }
  const work = new Map()
  for (const n of all) if (get(n).work) work.set(get(n).work.toLowerCase(), [...(work.get(get(n).work.toLowerCase()) || []), n])
  for (const [w, ids] of [...work].sort((a, b) => b[1].length - a[1].length)) {
    const name = w[0].toUpperCase() + w.slice(1)
    if (once(ids).length >= Math.max(3, once(all).length / 100)) group("How they made a living", "work-" + slug(w), /[^s]s$/.test(w) ? name : /(?:man)$/.test(w) ? name.slice(0, -3) + "men" : /[^aeiou]y$/.test(w) ? name.slice(0, -1) + "ies" : /[^f]fe$/.test(w) ? name.slice(0, -2) + "ves" : name + "s", "Known to have worked as a " + w, ids)
  }
  const solid = (n) => ["confirmed", "probable"].includes(get(n).sure)
  group("Long lives", "long", "Lived past 85", "Going by their dates of birth and death", all.filter((n) => solid(n) && birth(n) && death(n) - birth(n) > 85))
  group("Worth meeting", "faces", "People with pictures", "A picture of them survives", all.filter((n) => outPeople[n].photo))
  const told = new Set(outRecords.filter((r) => r.kind === "Story").flatMap((r) => r.people))
  group("Worth meeting", "stories", "People with a story", "A letter, a newspaper or someone's memory tells it", all.filter((n) => told.has(n) || outPeople[n].story))
  for (const [k, [id, name]] of Object.entries(GROUP)) group("How sure we are", id, name, name, all.filter((n) => (get(n).sure || "tree") === k))
  // ---------- how a record belongs to each of its people
  const matches = { records: {} }
  for (const id of recordIds) {
    const entry = {}
    for (const [k, m] of matchesOf(family, id)) if (m.from === "family" || m.from === "first") for (const n of numbers.get(k)) entry[n] = [m.is, m.why]
    if (records[id].doubt) entry.doubt = records[id].doubt
    if (Object.keys(entry).length) matches.records[id] = entry
  }
  // ---------- the line that matters most
  const lines = { records: {} }
  for (const id of recordIds) {
    const r = records[id],
      first = r.marks?.find((m) => m.outline?.length > 2),
      l = r.line || (first && { page: first.page, box: around(first.outline), words: first.words?.[0], says: first.link?.says || first.shows, link: first.link })
    if (!l || !sizeOn(id, l.page)) continue
    lines.records[id] = clean({ size: sizeOn(id, l.page), page: l.page || undefined, box: l.box, words: l.words, says: l.says, of: l.link ? linkOf(l.link).parent : l.parent && (numbers.get(l.parent) || []).find((n) => r.people.includes(at.get(n >> 1))), why: l.why || "" })
  }
  // ---------- the story
  const numbered = (s) => s.replace(/\[([^\]|]*)\|([^\]]*)\]/g, (_, id, words) => (numbers.has(id) ? "[" + numberOf(id) + "|" + words + "]" : words)),
    used = new Set(recordIds),
    cutOf = (c) => c && used.has(c.record) && sizeOn(c.record, c.page) && clean({ rec: c.record, page: c.page || undefined, size: sizeOn(c.record, c.page), box: c.box, tight: c.tight, reads: c.reads || "", why: c.why || "Chosen by the family." })
  // Without a cover of its own, a chapter shows the line of its record, with the writing around it.
  function usual(c) {
    const l = c.record && lines.records[c.record]
    if (!l) return undefined
    const [x0, y0, x1, y1] = l.box,
      [w, h] = l.size,
      wide = Math.min(1, Math.max((x1 - x0) * 1.12, 0.5)),
      tall = Math.min(1, Math.max((y1 - y0) * 1.5, (wide * w) / h / 1.9)),
      left = Math.min(1 - wide, Math.max(0, (x0 + x1 - wide) / 2)),
      top = Math.min(1 - tall, Math.max(0, (y0 + y1 - tall) / 2))
    return { wide: 4, cut: { rec: c.record, page: l.page || 0, size: l.size, box: [left, top, left + wide, top + tall].map(slim), reads: l.words || "", why: "The line that the record's card shows." } }
  }
  const story = { chapters: {} }
  const outChapters = chapters.map((c) => {
    const v = c.cover
    story.chapters[c.title] = clean({
      picture: c.record && (c.caption || c.page) ? { rec: c.record, own: c.record, caption: c.caption || "", why: "", ...(c.page ? { page: c.page } : {}) } : undefined,
      claims: Object.fromEntries(c.paragraphs.flat().map((s) => [plain(s.say), { ...clean({ is: s.is, by: s.by, see: s.see }), why: s.why || "" }])),
      cover: v ? clean({ wide: v.wide || 4, opening: v.opening, cut: cutOf(v.cut), pair: cutOf(v.pair), words: v.words, by: v.by, rec: v.record, why: v.words ? "" : undefined }) : usual(c),
      details: c.details
        ?.filter((d) => ![d.record, d.cut?.record].some((id) => id && !used.has(id)))
        .map((d) => ({ ...clean({ after: d.after, text: d.text, is: d.is, by: d.by, see: d.see, cut: cutOf(d.cut), note: d.note, words: d.words, rec: d.record, small: d.small || undefined }), why: d.why || "" })),
      names: c.names && { why: "", back: (c.names.back || []).map((x) => [x.name, x.at]), front: (c.names.front || []).map((x) => [x.name, x.at]) },
    })
    return clean({ title: c.title, when: c.when || "", focus: numberOf(c.focus) || 0, text: c.paragraphs.map((p) => p.map((s) => numbered(s.say)).join(" ")), rec: c.record, bars: c.evidence ? 1 : undefined })
  })
  // ---------- signatures
  const hands = { title: settings.signatures?.title || "Signed by their own hands", says: settings.signatures?.says || "Each name was written by the person themselves. Choose one to see the paper it is on.", hands: [] }
  for (const id of recordIds)
    for (const s of records[id].signatures || []) {
      const n = numberOf(s.person),
        [, , w, h] = s.box
      if (!n || !known(n)) continue
      // Without strokes one broad sweep uncovers the name from left to right.
      const strokes = s.strokes?.length ? s.strokes.map((p) => ({ p, w: s.pen || 10 })) : [{ p: "0," + Math.round(h / 2) + " " + w + "," + Math.round(h / 2), w: h * 1.1 }]
      hands.hands.push({ n, rec: id, page: s.page || 0, size: sizeOn(id, s.page), box: s.box, trade: s.trade || "", place: s.place || "", why: s.why || "", strokes })
    }
  // ---------- what happened
  const judged = { kinds: {}, who: {}, same: [], apart: [], tells: {} },
    keyOf = (e) => e.year + " " + e.text,
    numbersOf = (ids) => (ids || []).map(numberOf).filter((n) => n && known(n))
  // The records of an event: those of its own year are one with it, and the others also tell of it.
  function gather(key, year, also, why) {
    const here = also.filter((id) => used.has(id) && records[id].year === year),
      later = also.filter((id) => used.has(id) && records[id].year !== year)
    if (here.length) {
      const met = judged.same.find((g) => here.some((id) => g.of.includes(id)))
      if (met) met.of = [...new Set([...met.of, key, ...here])]
      else judged.same.push({ of: [key, ...here], why: why || "" })
    }
    if (later.length) judged.tells[key] = later
  }
  function judge(key, year, e, also) {
    if (e.kind) (judged.kinds[e.kind] ||= []).push(key)
    if (numbersOf(e.who).length) judged.who[key] = numbersOf(e.who)
    if (e.apart) judged.apart.push({ of: [key], why: e.why || "" })
    gather(key, year, also || [], e.why)
  }
  for (const e of events) judge(keyOf(e), e.year, e, e.records)
  // A baptism or a burial stands for the birth or the death of the first person it names, when the years agree.
  const plainly = ({ kind, year, people: [first] }) => {
    const what = { Birth: ["birth", "born"], Baptism: ["birth", "born"], Burial: ["death", "died"] }[kind]
    return what && yearOf(people[first]?.[what[1]]?.date) === year ? { kind: what[0], who: [first] } : null
  }
  for (const id of recordIds) {
    const e = { ...plainly(records[id]), ...records[id].event }
    if (records[id].year && Object.keys(e).length) judge(id, records[id].year, e, e.with)
  }
  const differing = {
    events: accounts
      .filter((x) => numbersOf(x.people).length)
      .map((x) => ({
        ...clean({ people: numbersOf(x.people), topic: x.topic, event: x.event && events.filter((e) => e.text === x.event).map(keyOf)[0], oneSide: x.oneSide, summary: x.summary, differs: x.differs }),
        accounts: x.accounts.map((a) => clean({ says: a.says, by: a.by, record: used.has(a.record) ? a.record : undefined })),
        why: x.why || "",
      })),
  }
  // ---------- what ties a parent to a child
  const proofs = { people: {} }
  for (const [n, id] of at) if (n > 1 && people[id].tie && known(n) && known(n >> 1)) proofs.people[n] = { ...clean({ record: people[id].tie.record, says: people[id].tie.says }), why: people[id].tie.why || "" }
  // ---------- where the records are about
  const whereabouts = { towns: {}, counties: {}, records: {} }
  for (const id of recordIds) {
    const parts = (records[id].place || "").split(", ")
    for (let i = 0; i < parts.length; i++) {
      const name = parts.slice(i).join(", "),
        s = spotOf(places, name)
      if (s) whereabouts[s.area ? "counties" : "towns"][name] = [s.lat, s.lon]
    }
  }
  // ---------- how sure
  const uncertain = { people: {}, checked: {}, events: [] }
  for (const n of all) {
    const p = get(n)
    for (const [k, name] of [["born", "birth"], ["died", "death"]]) {
      const e = p[k]
      if (!e?.place || !e.sure || e.sure === "open") continue
      if (e.sure === "record") (uncertain.checked[n] ||= {})[name] = { of: e.place, by: e.why || "" }
      else (uncertain.people[n] ||= {})[name] = clean({ of: e.place, state: e.sure, label: e.label, documented: e.known, inferred: e.guess, by: e.by, event: e.event, when: e.when, year: e.when, why: e.why })
    }
    if (p.crossing) (uncertain.people[n] ||= {}).crossing = clean({ state: p.crossing.state, text: p.crossing.text, by: p.crossing.by, record: used.has(p.crossing.record) ? p.crossing.record : undefined, when: p.crossing.when, why: p.crossing.why })
  }
  // ---------- evidence regions
  const evidence = { records: {} }
  for (const id of recordIds) {
    const r = records[id]
    if (!r.marks?.length) continue
    evidence.records[id] = {
      size: sizeOn(id),
      passages: r.marks.map((m) => ({ ...clean({ ...m, link: m.link && linkOf(m.link) }), page: m.page || 0, words: m.words || [] })),
    }
  }
  function linkOf(k) {
    const child = numberOf(k.child)
    return { child, parent: people[k.child].father === k.parent ? 2 * child : 2 * child + 1, says: k.says, quote: k.quote }
  }
  const everyone = once(all)
  const data = {
    people: Object.fromEntries(Object.entries(outPeople).map(([n, p]) => [n, { src: [], ...p }])),
    places: [...spots.values()],
    documented: everyone.filter(solid).length,
    count: everyone.length,
    origins,
    groups: [...new Set(outGroups.map((g) => g.section))].flatMap((name) => outGroups.filter((g) => g.section === name)), // the groups under one heading stand together
    records: outRecords.map((r) => ({ image: "", top: false, year: null, ...r })),
    routes,
    events: events.map((e) => [e.year, e.text]).sort((a, b) => a[0] - b[0]),
    chapters: outChapters,
  }
  for (const id of recordIds) for (let i = 0; i < (records[id].pictures?.length || 0); i++) sizeOn(id, i)
  story.sizes = Object.fromEntries([...sizes].filter(([, [w]]) => w > 1))
  const { root, rootIs, eras, livingYears, about, sections = [], signatures, ...own } = settings
  const content = {
    settings: { ...own, name: own.name || people[root].surname || "Family" },
    story,
    uncertain,
    evidence,
    accounts: differing,
    events: judged,
    hands,
    lines,
    matches,
    places: whereabouts,
    proofs,
    viewpoint: {
      first: rootIs ? { is: rootIs } : {},
      sentences: viewpoint.map((v) => clean({ says: plain(v.says), as: v.as.replace(/\{([^}]+)\}/g, (all, id) => (numbers.has(id) ? "{" + numberOf(id) + "}" : all)), keep: v.keep?.map(numberOf).filter(Boolean) })),
    },
    scopes: { [FROM]: { note: "People marked wrong in the tree do not appear here." }, ...Object.fromEntries(sections.map((x) => [x.name, { note: x.note, why: "" }])) },
  }
  return { data, content, pictures: [...new Set(outRecords.flatMap((r) => r.images || []))] }
}
