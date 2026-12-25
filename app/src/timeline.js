import { kindLabel } from "./covers.js"
import { LINKS } from "./links.js"
import { tones } from "./settings.js"
import { lifeLights } from "./lifelight.js"
import { bond, glyph, mark, prepare } from "./marks.js"
import { frameMoment, keyOf, makeMoment, momentOf, sizeOf } from "./moment.js"
import { shine } from "./pulse.js"
import { el, button, controls, bound, lineColor, seed, halo, setText, surface2d, coarse, reducedMotion, release } from "./shared.js"

// Each filament spans one life. A short taper at both ends makes changes in
// overlapping lifetimes easier to see, while counts always use the actual years.
export function makeLifetimes(lives, minYear, maxYear) {
  const valid = lives.filter(
    (l) =>
      Number.isFinite(l.born) &&
      Number.isFinite(l.died) &&
      l.born <= l.died &&
      l.born <= maxYear &&
      l.died >= minYear,
  )
  const groups = [0, 1, 2, 3].map((b) => valid.filter((d) => d.branch === b).sort((a, b) => a.born - b.born))
  const series = new Map(valid.map((d) => [d.personId, []]))
  const counts = []
  let peak = 0
  for (let year = minYear; year <= maxYear; year++) {
    let total = 0
    const rows = []
    for (const group of groups) {
      for (const d of group) {
        if (d.born > year || year > d.died) continue
        const u = Math.min(1, (year - d.born) / 13, (d.died - year) / 13)
        const value = Math.sin(Math.PI * 0.5 * u)
        rows.push({ d, offset: total + value / 2, weight: value })
        total += value
      }
    }
    peak = Math.max(peak, total)
    counts.push(rows.length)
    for (const { d, offset, weight } of rows)
      series.get(d.personId).push({ year, y: offset - total * 0.5, weight })
  }
  return { valid, series, peak: peak || 1, counts }
}

// ---------- the event collection ----------
// Everything that shows, names or opens an event reads one ordered list, the events the active
// group and line leave: the preview, Next, Previous, the cursor, the year control at the bottom
// of the app and their spoken values.
export const firstEventIn = (events, year) => events.find((e) => e.year === year) || null
const nearest = (events, year) =>
  events.reduce((best, e) => (!best || Math.abs(e.year - year) < Math.abs(best.year - year) ? e : best), null)

// Where the cursor stands: a year, and the event open in it, if any.
// places: where the selected person stands in the tree. year: the cutoff. left: where the cursor was left.
export function cursorAt(events, { places, year, eventId, left, playing, person }, { minYear, maxYear }) {
  const mine = events.filter((e) => e.about.some((n) => places.includes(n)))
  // While the years play, each one shows its event in passing.
  if (playing) return { year, event: firstEventIn(mine, year) || firstEventIn(events, year) }
  const open = events.find((e) => e.id === eventId && e.year <= year)
  if (open) return { year: open.year, event: open }
  const at = left && places.includes(left.id) && left.cutoff === year ? left.year : year < maxYear ? year : null
  if (at != null) return { year: at, event: firstEventIn(mine, at) }
  // No year has been chosen, so start at something the selected person took part in.
  // That moves only the cursor. The cutoff stays as it was.
  const middle = (minYear + maxYear) / 2
  const major = (list) => list.filter((e) => e.major)
  const start = nearest(major(mine), middle) || nearest(mine, middle)
  if (start) return { year: start.year, event: start }
  const known = person && (person.born || person.died)
  if (known) return { year: bound(known, minYear, maxYear), event: null }
  const central = nearest(major(events), middle) || nearest(events, middle)
  return { year: central?.year ?? minYear, event: person ? null : central }
}

// The events on either side of the cursor. In a year whose events are all closed, Next opens the first of them.
export function eventsAround(events, { year, event }) {
  const at = event ? events.indexOf(event) : -1
  const after = events.findIndex((e) => e.year >= year)
  const next = event ? at + 1 : after < 0 ? events.length : after
  const twins = events.filter((e) => e.year === year)
  return {
    previous: events[(event ? at : next) - 1] || null,
    next: events[next] || null,
    twins: twins.length,
    place: event ? twins.indexOf(event) + 1 : 0,
  }
}
const count = (n, one) => n + " " + one + (n === 1 ? "" : "s")
export function spokenCursor(events, cursor) {
  const { twins, place } = eventsAround(events, cursor)
  if (!cursor.event) return cursor.year + ", " + (twins ? count(twins, "event") : "no event")
  return cursor.year + ", " + saidIn(cursor.event) + (twins > 1 ? ", event " + place + " of " + twins : "")
}

// ---------- the years worth showing ----------
// From the first to the last thing known about the people in view, with a little room at both ends.
// Gives null when that is nearly all there is, and then the whole range stays.
const LEAST = 40 // years. Fewer would stretch one life over the whole width.
export function frameOf(years, { minYear, maxYear }) {
  if (!years.length) return null
  const first = Math.min(...years),
    last = Math.max(...years),
    room = Math.max(5, Math.round((last - first) * 0.04), Math.ceil((LEAST - last + first) / 2)),
    from = Math.max(minYear, first - room),
    to = Math.min(maxYear, last + room)
  return to - from > (maxYear - minYear) * 0.9 ? null : [from, to]
}
// The years written along the scale, and the marks between them: the finest steps that leave room.
const STEPS = [
  [1, 1],
  [5, 1],
  [10, 1],
  [10, 5],
  [25, 5],
  [50, 5],
  [50, 10],
  [100, 10],
  [100, 25],
]
export function scaleOf([from, to], width) {
  const each = width / (to - from),
    [step, small] = STEPS.find(([a, b]) => a * each >= (width < 560 ? 54 : 84) && b * each >= 4) || STEPS.at(-1),
    list = (n) => Array.from({ length: Math.floor(to / n) - Math.ceil(from / n) + 1 }, (_, i) => (Math.ceil(from / n) + i) * n)
  return { years: list(step), marks: list(small) }
}

// ---------- what an event rests on ----------
// Its own records first, then those of another year that also tell of it.
const papersOf = (e) => [...e.records, ...e.tells]
const RECORD = /^(Birth|Death|Marriage|Court|Land|Service|Probate|Naturali[sz]ation)$/
const paperName = (r) => (RECORD.test(r.kind) ? kindLabel(r).replace("isation", "ization") + " record" : { Story: "Short story", Photo: "Photograph", Pension: "Pension file" }[r.kind] || kindLabel(r))
// Who tells it belongs to what is said, and nobody who only may be meant is spoken of as family.
export const saidIn = (e) => e.headline + (e.by ? ", by " + e.by[0].toLowerCase() + e.by.slice(1) : "") + (e.doubt ? ". " + LINKS.possible.label : "")
const MONTHS = "January February March April May June July August September October November December".split(" ")
const inFull = (date) => date.replace(/\b([A-Z][a-z]{2})\b(?! \d{4}–)/g, (m) => MONTHS.find((n) => n.startsWith(m)) || m)


// ---------- what things are called ----------
// The year stands beside the headline in large figures, so the headline leaves it out.
// The record keeps its full title everywhere else.
export function withoutYear(title, year) {
  const said = title
    .replace(new RegExp("^" + year + "\\s+"), "")
    .replace(new RegExp("(,|\\bin)\\s+" + year + "$"), "")
    .replace(new RegExp("\\b((?:Jan|Febr)uary|March|April|May|June|July|August|(?:Septem|Octo|Novem|Decem)ber|spring|summer|autumn|fall|winter) " + year + "\\b"), "$1")
    .trim()
  return said ? said[0].toUpperCase() + said.slice(1) : title
}
// Gives every event its headline, and everyone in them a name that fits nobody else in them.
// Returns the names: person number to { short, full }.
export function nameEvents({ events, get, placesOf }, tellApart) {
  const one = (n) => placesOf(n)[0]
  const told = tellApart([...new Set(events.flatMap((e) => e.about).map(one))].map(get))
  const told1 = (n) => told.get(one(n))
  for (const e of events) {
    if (!e.major) {
      e.headline = withoutYear(e.headline, e.year)
      const pair = /^(?:Church )?[Mm]arriage(?:,| of) (.+) and (.+)$/.exec(e.headline)
      const toldAlready = events.some((m) => m.major && m.year === e.year && /\bmarr(y|ies)\b/.test(m.headline) && m.people.some((n) => e.people.includes(n)))
      if (pair && !toldAlready) e.headline = pair[1] + " marries " + pair[2]
    }
    for (const n of e.people) {
      const { short } = get(n),
        t = told1(n)
      if (!e.headline.includes(short) || e.people.some((k) => one(k) !== one(n) && get(k).short === short)) continue
      if (!t.years && !e.headline.includes(t.name)) e.headline = e.headline.replace(short, t.name)
    }
  }
  return (n) => {
    const { brief, short } = get(n),
      t = told1(n)
    return { short: t?.text || short, full: t?.years ? t.text : brief }
  }
}
// "about 1720", "before 1750": a year is given, but it is not exact.
export const isRough = ({ raw }) => [raw.b, raw.d].some((d) => /\b(about|abt|circa|before|after|between|or|by)\b|\?/i.test(d || ""))

// Name widths, each measured once and at one size, from which every other size follows. Setting a font on
// a canvas that is in the page makes the browser work out the page's styles again. This one never is.
function textRuler(face) {
  const pen = document.createElement("canvas").getContext("2d"),
    known = new Map(),
    forget = () => {
      pen.font = "520 100px " + face
      known.clear()
    }
  forget()
  document.fonts?.addEventListener("loadingdone", forget)
  return {
    known: (text) => known.has(text),
    width(text, size) {
      if (!known.has(text)) known.set(text, pen.measureText(text).width)
      return (known.get(text) * size) / 100
    },
    destroy: () => document.fonts?.removeEventListener("loadingdone", forget),
  }
}

export function mountTimeline(host, model, { onSelect, onYear, onRecord, onPerson, onLine, onJoin, onFrame, hold, putBack }) {
  const { families, minYear, maxYear, called, get, placesOf } = model,
    WHOLE = [minYear, maxYear],
    one = (n) => placesOf(n)[0]
  let valid = [],
    series = new Map(),
    peak = 1,
    counts = [],
    events = [],
    source
  // What happened stands largest. Then who, when and where, what it rests on, and the way to the rest.
  const head = el(host, "div", "vx-thead"),
    numeral = el(head, "div", "vx-year"),
    place = el(head, "div", "vx-place"),
    name = button(head, "vx-name", "Open event", () => (absent ? onPerson(s.person.n) : papersOf(focused)[0] ? onRecord(papersOf(focused)[0]) : openMore(!open))),
    who = el(head, "div", "tl-who"),
    facts = el(head, "div", "tl-facts"),
    sort = glyph(facts),
    rests = el(facts, "span", "tl-rests"),
    more = button(facts, "tl-more", "Details", () => openMore(!open), "Details"),
    steps = el(head, "div", "vx-steps")
  const { prev, next } = controls(steps, "event", step)
  const ahead = el(steps, "div", "vx-ahead")
  const names = textRuler(getComputedStyle(host).fontFamily)
  // What stands beside each life, and how wide it is, worked out once.
  const labels = new Map()
  function labelOf(id, thin) {
    const key = thin ? -id : id
    let it = labels.get(key)
    if (!it) labels.set(key, (it = parted(called(id)[thin ? "short" : "full"])))
    return it
  }
  // Measuring a name takes the browser a moment, so it is done a few at a time while nothing else is.
  let measuring = 0
  function measureNames() {
    clearTimeout(measuring)
    const words = valid.flatMap((l) => {
      const { text, years } = labelOf(l.personId, w < 580)
      return [text, years, get(l.personId).years]
    })
    const some = () => {
      const since = performance.now()
      while (words.length && performance.now() - since < 1.5) names.width(words.pop() || "", 100)
      if (words.length) measuring = setTimeout(some, 40)
    }
    measuring = setTimeout(some, 300)
  }
  const area = el(host, "div", "vx-graph")
  const display = el(area, "canvas", "vx-threads")
  const lights = lifeLights(host, el(area, "canvas", "vx-lights"))
  const overlay = el(area, "canvas", "vx-active")
  const scale = el(area, "div", "tl-scale")
  scale.setAttribute("aria-hidden", "true")
  const tagLayer = el(area, "div", "vx-tags")
  const ruler = el(area, "input", "vx-ruler")
  ruler.type = "range"
  ruler.setAttribute("aria-label", "Inspect timeline year")
  const sheet = el(area, "section", "tl-details")
  sheet.hidden = true
  sheet.tabIndex = -1
  const note = el(host, "div", "vx-key")
  const colorKey = el(note, "div", "vx-keys")
  families.forEach((family, branch) => {
    if (!family) return el(colorKey, "span", "vx-line").setAttribute("hidden", "")
    const dot = button(colorKey, "vx-line", "Show only the " + family + " line", () => onLine(branch), family)
    dot.style.setProperty("--vx", tones[branch].base)
  })
  const range = button(note, "tl-range", "", () => {
    // The cursor may have left the group's years for the full range. Then it has to come back to them.
    const away = !wide && span === WHOLE
    wide = !wide && !away
    if (away) return onJoin()
    update(s)
    onFrame()
  })
  range.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg><span></span>'
  function load(lives) {
    ;({ valid, series, peak, counts } = makeLifetimes(lives, minYear, maxYear))
    // A handful of lives should read as strands, not as one wide block.
    peak = Math.max(peak, 15)
  }
  let w,
    h,
    g,
    ctx2,
    s,
    focused,
    around = eventsAround([], { year: 0, event: null }),
    absent = "", // why the selected person has no strand here
    tags = new Map(), // the name labels on screen, by person
    spare = [],
    pinned = new Map(), // where each name was last put, so that it stays there
    stood = new Map(), // the same for the people in the open event, whose names go along with the cursor
    tried = new Map(), // the year in which there was no room for somebody's name
    offset,
    dist,
    mid,
    amp,
    low, // the graph has little height, as on a phone on its side
    calm, // how much of the glow it can carry, 0 to 1
    stale = true, // the strands need painting again
    fitted = false, // the size of the graph is known and has not changed
    glows = new Map(), // the chosen lives
    fading = [], // and those just let go
    marks = [], // where the events stand on the lives they touch
    ridge = null, // how high and low the strands reach in each year
    byPerson = new Map(),
    lit = null, // the strand of the selected life, as drawn
    held = false, // a passage is bringing that strand in, so it is left out until it lands
    placed = [], // the names in the picture as it stands
    ground = null, // a soft piece of the page, laid under a name that stands on the strands
    open = false, // the details are open
    told = "", // what the header says now
    toldMore = "",
    room = 0, // the width that the names in the header have
    script = 14 // and their size
  // The frame: the years the strands are drawn for. A group or a line gets the years that matter to
  // it, until the visitor asks for the full range or the year leaves the frame. The picture is always
  // laid out for the frame, and while it moves there each part is only shifted along.
  let span = WHOLE,
    seen = WHOLE, // the years on screen, which differ from the frame only while it moves
    wide = false, // the full range was asked for
    filter = "",
    glide = null, // the move under way: { old, fresh, from, start, mix }
    raf = 0
  const GLIDE = 640
  // The year under the cursor is written here and then stamped on the graph. Writing straight onto a
  // canvas that is in the page makes the browser work out the page's styles again, for every year.
  const slip = document.createElement("canvas")
  let pen,
    written = ""
  const NONE = []
  const selected = () => valid.find((d) => d.personId === one(s.id))
  const px = (y) => offset + (y - span[0]) * dist
  const py = (pt) => mid + pt.y * amp
  // From the picture to the screen, while the frame moves. At rest this changes nothing.
  let k = 1,
    b = 0
  const on = (x) => k * x + b
  function settleOn(years) {
    seen = years
    const d = (w - offset * 2) / (seen[1] - seen[0])
    k = d / dist
    b = offset * (1 - k) + (span[0] - seen[0]) * d
  }
  // The empty parts. By day the drawing is inverted by a filter, which turns this one into the page itself.
  const dark = () => (s.light ? "#080705" : "#06070a")
  // Paints the strands: straight onto the page, or on a sheet of their own that is brought in slowly.
  function paint(apart) {
    const light = s.light,
      target = apart || display
    display.style.filter = light ? "invert(1) hue-rotate(180deg) saturate(1.37)" : ""
    g = surface2d(target, w, h)
    if (apart) surface2d(display, w, h)
    ctx2 = surface2d(overlay, w, h)
    pen = surface2d(slip, 44, 19)
    pen.font = "600 12px Helvetica Neue,Arial"
    pen.textAlign = "center"
    written = ""
    glows.clear()
    fading.length = 0
    ground = null
    pinned.clear()
    tried.clear()
    if (!apart) {
      g.fillStyle = dark()
      g.fillRect(0, 0, w, h)
    }
    const paths = []
    valid.forEach((l, i) => {
      const points = series.get(l.personId)
      const path = new Path2D()
      for (let n = 0; n < points.length; n++) {
        const pt = points[n],
          u = (pt.year - l.born) / Math.max(1, l.died - l.born)
        const ripples = (Math.sin(u * 6 + i) * 3 + Math.cos(u * 11 + i * 17) * 2.6) * Math.min(1, w / 940) * calm
        const x = px(pt.year),
          y = py(pt) + ripples * pt.weight
        pt.py = y
        if (!n) path.moveTo(x, y)
        else path.lineTo(x, y)
      }
      paths.push({ l, path, points })
    })
    g.globalCompositeOperation = "lighter"
    // Fewer strands each carry more light, so a small group glows as much as the whole family.
    const gain = bound(Math.sqrt(420 / Math.max(1, valid.length)), 0.9, 2.6)
    // The two widest passes are only a soft haze, so they are drawn at half size, a quarter of the work.
    const haze = document.createElement("canvas"),
      soft = haze.getContext("2d"),
      sharp = g
    haze.width = Math.ceil(target.width / 2)
    haze.height = Math.ceil(target.height / 2)
    soft.scale(haze.width / w, haze.height / h)
    soft.globalCompositeOperation = "lighter"
    for (const [n, a] of [
      // Strands squeezed into less height would add up to white, so their light narrows with it.
      [44, 0.0036 * gain],
      [17, 0.009 * gain],
      [6, 0.021 * gain],
      [1, 0.18 * gain * calm ** 0.6],
    ]) {
      const g = n > 10 ? soft : sharp
      if (n === 6) {
        sharp.globalAlpha = 1
        sharp.drawImage(haze, 0, 0, w, h)
      }
      for (let i = 0; i < paths.length; i++) {
        const { l, path } = paths[i]
        const bright = seed(i + 333)
        g.globalAlpha = bound(a * (0.45 + bright ** 2 * 2.3) * s.glow, 0, 1)
        g.lineWidth = n === 1 ? 0.5 + bright ** 2 * 1.07 : n * calm
        g.strokeStyle = tones[l.branch].thread
        g.stroke(path)
      }
    }
    release(haze)
    for (let i = 0; i < paths.length; i++) {
      const { points, l } = paths[i]
      const choose = Math.floor(seed(i + 172) * points.length)
      const pt = points[choose]
      if (!pt) continue
      const x = px(pt.year),
        y = pt.py
      halo(g, x, y, 11.6 * seed(i * 2) * (0.5 + 0.5 * calm), l.color, 0.3)
    }
    g.globalAlpha = 1
    g.globalCompositeOperation = "source-over"
    byPerson = new Map(paths.map((p) => [p.l.personId, p]))
    ridge = { top: new Float32Array(maxYear - minYear + 1).fill(h), foot: new Float32Array(maxYear - minYear + 1) }
    for (const { points } of paths)
      for (const { year, py } of points) {
        const i = year - minYear
        if (py < ridge.top[i]) ridge.top[i] = py
        if (py > ridge.foot[i]) ridge.foot[i] = py
      }
    area.style.setProperty("--rest", valid.length < 60 ? 0.74 : 0.46)
    setMarks()
    homes = findHomes()
    measureNames()
    lights.load(paths, { w, h }, (year) => on(px(year)), light)
    display.setAttribute("aria-label", valid.length + " " + s.noun + " lifetimes from " + span[0] + " to " + span[1])
  }

  // ---------- moving the frame ----------
  // The picture that is leaving is kept as it stands and stretched with the years, while the new one
  // comes in over it on the same years. So one can turn into the other at any moment, and back.
  function keepPicture() {
    const old = document.createElement("canvas")
    old.width = display.width
    old.height = display.height
    old.getContext("2d").drawImage(display, 0, 0)
    return { sheet: old, w, seen, offset }
  }
  function setOut(old, fresh) {
    if (glide) dropGlide()
    glide = { old, fresh, from: old.seen, start: performance.now(), mix: 0, same: old.lives === valid }
    settleOn(old.seen)
    move(glide.start)
  }
  function dropGlide() {
    cancelAnimationFrame(raf)
    release(glide.old.sheet, glide.fresh)
    glide = null
    k = 1
    b = 0
    seen = span
    tagLayer.style.removeProperty("--come")
  }
  function move(now) {
    const { old, fresh, from, start } = glide,
      u = bound((now - start) / GLIDE, 0, 1),
      e = 1 - (1 - u * u * (3 - 2 * u)) ** 1.9
    settleOn(u < 1 ? [0, 1].map((i) => from[i] + (span[i] - from[i]) * e) : span)
    glide.mix = bound(e * 1.25, 0, 1)
    const d = display.getContext("2d"),
      years = (old.w - old.offset * 2) / (old.seen[1] - old.seen[0]),
      each = (w - offset * 2) / (seen[1] - seen[0]),
      pull = each / years
    d.globalAlpha = 1
    d.fillStyle = dark()
    d.fillRect(0, 0, w, h)
    d.globalAlpha = 1 - glide.mix
    if (glide.mix < 1) d.drawImage(old.sheet, offset - old.offset * pull + (old.seen[0] - seen[0]) * each, 0, old.w * pull, h)
    d.globalCompositeOperation = "lighter"
    d.globalAlpha = glide.mix
    d.drawImage(fresh, b, 0, w * k, h)
    d.globalCompositeOperation = "source-over"
    d.globalAlpha = 1
    // The names stand too close together at first, so they come once there is room.
    tagLayer.style.setProperty("--come", (glide.come = bound((e - 0.62) / 0.38, 0, 1)).toFixed(3))
    if (u === 1) dropGlide()
    sketch()
    if (glide) raf = requestAnimationFrame(move)
  }

  function goTo(event) {
    if (!event) return
    leap = true
    onSelect(event)
    leap = false
  }
  function step(n) {
    goTo(n > 0 ? around.next : around.previous)
  }
  // The arrow keys move between events. On the ruler they move by one year and the page keys move between events.
  function key(e) {
    const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (n) step(n)
    return !!n
  }
  ruler.onfocus = ruler.onblur = () => area.classList.toggle("tl-ruled", ruler.matches(":focus-visible"))
  ruler.onkeydown = (e) => {
    const n = { PageDown: -1, PageUp: 1 }[e.key]
    if (!n) return
    e.preventDefault()
    step(n)
  }

  // ---------- what the header says ----------
  // Everyone in an event, each once: those it happened to, those its records name, and then anyone it
  // only may concern. link says how sure it is that they are the one meant.
  function peopleIn(e) {
    const once = new Map()
    for (const n of e.about) {
      if (once.has(one(n))) continue
      const links = e.records.map((r) => model.linkOf(r, n)).filter(Boolean),
        link = links.sort((a, b) => LINKS[a.state].rank - LINKS[b.state].rank)[0]
      once.set(one(n), { n, beside: !!s.members && !placesOf(n).some((k) => s.members.has(k)), state: e.people.includes(n) && link?.state !== "probable" ? "named" : link?.state || "named" })
    }
    // With a group or a line chosen its own people come first, and nobody else has a light.
    return [...once.values()].sort((a, b) => a.beside - b.beside)
  }
  const sure = ({ state }) => state === "named" || state === "probable"
  function person(list) {
    const it = { n: 0 }
    it.node = button(list, "tl-person", "", () => onPerson(it.n))
    it.name = el(it.node, "span", "")
    it.more = el(it.node, "small", "")
    return it
  }
  function dress(it, { n, state, beside }, brief) {
    const said = called(n),
      { text, years } = parted(brief ? said.short : said.full),
      dates = years || get(n).years,
      known = sure({ state })
    it.n = n
    it.node.classList.toggle("tl-unsure", !known)
    it.node.classList.toggle("tl-beside", beside)
    it.node.setAttribute("aria-label", "About " + said.full + (known ? "" : ". " + LINKS[state].label))
    it.node.style.setProperty("--vx", lineColor(get(n), s.light))
    setText(it.name, (state === "probable" ? "probably " : "") + text)
    setText(it.more, state === "context" && it.node.parentNode === who ? "not named here" : dates && (!brief || years) ? dates : "")
    shows(it.more, !!it.more.textContent)
  }
  // The header changes with every event, up to sixteen times a second while the years play. So its
  // parts are made once, and an event only changes their words and which of them are there.
  const cast = [],
    others = button(who, "tl-others", "", () => openMore(true)),
    part = {
      doubt: el(rests, "strong", "", LINKS.possible.label),
      when: el(rests, "span", "tl-when"),
      where: el(rests, "span", "tl-where"),
      by: el(rests, "span", ""),
      differs: button(rests, "tl-differs", "", () => openMore(true)),
      paper: button(rests, "tl-paper", "", () => onRecord(papersOf(focused)[0])),
      word: el(rests, "span", ""),
      papers: button(rests, "tl-papers", "", () => openMore(true)),
    }
  // Setting hidden to what it is already would still have the browser look at the styles again.
  const shows = (node, yes) => node.hidden === yes && (node.hidden = !yes)
  function say(node, words, label) {
    shows(node, !!words)
    if (words) setText(node, words)
    if (words && label) node.setAttribute("aria-label", label)
  }
  function tell() {
    const e = focused,
      brief = low || w < 720,
      word = [e ? e.id : absent ? s.person.n + absent : s.cursor.year + around.twins, brief, room, s.light, e && one(s.id)].join("|")
    if (word === told) return
    told = word
    const held = document.activeElement
    const papers = e ? papersOf(e) : NONE,
      title = e ? e.headline : absent ? called(s.person.n).short : around.twins ? count(around.twins, "event") : "Nothing recorded this year"
    setText(name, title)
    name.classList.toggle("tl-long", title.length > 44)
    name.classList.toggle("tl-longest", title.length > 66)
    name.classList.toggle("tl-opens", !!papers.length || !!absent)
    name.setAttribute("aria-label", e ? "Open " + saidIn(e) : absent ? "About " + title : title)
    if (name.disabled !== (!e && !absent)) name.disabled = !e && !absent
    sort.show(e?.kind, e?.doubt)
    host.classList.toggle("tl-empty", name.disabled)
    let shown = 0,
      rest = 0
    if (e) {
      const all = peopleIn(e),
        known = all.filter(sure),
        maybe = all.filter((p) => p.state === "possible")
      let wide = 0
      for (const p of known.length ? known : maybe.length ? maybe : all) {
        const t = called(p.n)[brief ? "short" : "full"],
          more = [p.state === "probable" && "probably ", p.state === "context" ? " not named here" : !brief && get(p.n).years].filter(Boolean),
          size = [t, ...more].reduce((sum, words) => sum + names.width(words, script), 38)
        if (rest || (wide && wide + size > room - 46)) rest++
        else {
          wide += size
          if (!cast[shown]) {
            cast.push(person(who))
            who.append(others)
          }
          dress(cast[shown++], p, brief)
        }
      }
      facts.style.setProperty("--kind", e.doubt ? "var(--muted)" : lineColor(get(e.personId), s.light))
    }
    cast.forEach((it, i) => shows(it.node, i < shown))
    say(others, rest ? "+" + rest : "", rest + " more people")
    // When to the day, where, and what it rests on.
    const accounts = e && model.accountsOf(e)
    say(part.doubt, e?.doubt ? LINKS.possible.label : "")
    say(part.when, e && e.when !== String(e.year) ? (brief ? e.when : inFull(e.when)) : "")
    say(part.where, e?.place)
    say(part.by, brief ? e?.by?.replace(/^(?:an?|the) (.)/i, (_, c) => c.toUpperCase()) : e?.by)
    say(part.differs, accounts ? accounts.differs.replace(brief ? /\.$| (on|about) .*/ : /\.$/, "") : "", accounts && accounts.differs + " See what each one says")
    say(part.paper, papers.length ? paperName(papers[0]) : "", papers.length && "Open " + papers[0].title)
    say(part.word, e ? (papers.length || e.by ? "" : e.sure.word) : absent)
    say(part.papers, papers.length > 1 ? "+" + count(papers.length - 1, "record") : "", "All " + papers.length + " records")
    facts.classList.toggle("tl-bare", !e && !absent)
    if (held?.closest("[hidden]") && head.contains(held)) name.focus({ preventScroll: true })
  }
  // Everything else about the event and its year: everyone in it, every record, and the numbers.
  function tellMore() {
    if (!open) return
    const yr = s.cursor.year,
      e = focused,
      word = [e?.id, yr, s.filter, s.light].join("|")
    if (word === toldMore) return
    toldMore = word
    const held = sheet.contains(document.activeElement) && document.activeElement !== sheet
    sheet.replaceChildren()
    const part = (title) => {
      const box = el(sheet, "div", "tl-part")
      el(box, "h3", "", title)
      return box
    }
    if (e) {
      const all = peopleIn(e)
      for (const [title, list] of [
        ["Who", all.filter(sure)],
        [LINKS.possible.label, all.filter((p) => p.state === "possible")],
        [e.records.length > 1 ? "Not named in these records" : LINKS.context.label, all.filter((p) => p.state === "context")],
      ])
        if (list.length) {
          const box = part(title)
          for (const p of list) dress(person(box), p)
        }
      const box = part("What it rests on"),
        accounts = model.accountsOf(e)
      const paper = (r, words, small) => {
        const b = button(box, "tl-doc", "Open " + r.title, () => onRecord(r))
        el(b, "span", "", words)
        el(b, "small", "", small)
      }
      if (accounts) {
        el(box, "p", "", accounts.summary + ". " + accounts.differs)
        for (const a of accounts.accounts)
          if (a.record) paper(a.record, a.says, a.by)
          else {
            const p = el(box, "p", "tl-says", a.says)
            el(p, "small", "", a.by)
          }
      } else el(box, "p", "", e.sure.word)
      const shown = new Set(accounts?.accounts.map((a) => a.record))
      for (const r of papersOf(e)) if (!shown.has(r)) paper(r, r.title, [paperName(r), r.year, r.place].filter(Boolean).join(" · "))
    }
    const box = part("The family in " + yr),
      alive = counts[yr - minYear]
    // People without both dates are not counted, so with them left out the number is a least one.
    el(box, "p", "", alive ? (s.undated ? "At least " : "") + alive + " " + (alive === 1 ? s.noun : s.nouns) + " alive" : "No recorded lives this year")
    const lines = el(box, "div", "tl-lines")
    s.alive[yr - minYear].forEach((n, i) => {
      if (!n || !families[i]) return
      const line = el(lines, "span", "tl-alive")
      line.style.setProperty("--vx", s.light ? tones[i].day : tones[i].base)
      line.append(families[i] + " ")
      el(line, "b", "", String(n))
    })
    if (s.livesNote) el(box, "p", "tl-small", s.livesNote)
    if (held) sheet.focus({ preventScroll: true })
  }
  function openMore(yes) {
    const had = sheet.contains(document.activeElement)
    open = yes
    sheet.hidden = !yes
    more.setAttribute("aria-expanded", String(yes))
    setText(more, yes ? "Close" : "Details")
    more.setAttribute("aria-label", yes ? "Close the details" : "Details")
    toldMore = ""
    tellMore()
    host.classList.toggle("tl-opened", yes)
    if (yes) {
      sheet.scrollTop = 0
      sheet.focus({ preventScroll: true })
    } else if (had) more.focus({ preventScroll: true })
    if (!host.hidden) glance()
  }
  more.setAttribute("aria-expanded", "false")
  function describe(yr) {
    const { previous, next: following, twins, place: nth } = around
    setText(numeral, String(yr))
    setText(place, twins > 1 ? (nth ? nth + " of " + twins : twins + " events") : "")
    if (twins > 1) place.setAttribute("aria-label", (nth ? "Event " + nth + " of " + twins : twins + " events") + " in " + yr)
    tell()
    tellMore()
    const last = events.at(-1)
    const shown = following || (last !== focused && last)
    const lead = shown ? (following ? "Next " : "Last ") : last ? "Last event" : "No events"
    if (ahead.textContent !== lead + (shown ? "event in " + shown.year : "")) {
      ahead.replaceChildren(lead)
      if (shown) {
        // The word "event" gives way on a phone.
        el(ahead, "span", "", "event ")
        ahead.append("in " + shown.year)
      }
    }
    for (const [b, word, event] of [
      [prev, "Previous", previous],
      [next, "Next", following],
    ]) {
      b.setAttribute("aria-label", event ? word + " event, " + event.year + ": " + event.headline : "No " + word.toLowerCase() + " event")
      // Not the disabled property, which would drop keyboard focus at each end.
      b.setAttribute("aria-disabled", String(!event))
    }
    if (Number(ruler.value) !== yr) ruler.value = yr
    ruler.setAttribute("aria-valuetext", spokenCursor(events, s.cursor))
  }
  // Why the selected person is not on the graph this year, in a few words, or "".
  function whyAbsent(yr) {
    const p = s.person
    if (!s.touched || !p || p.n < 4) return ""
    if (s.members && !s.places.some((n) => s.members.has(n))) return ""
    if (!p.born && !p.died) return "No birth or death year known, so no strand"
    if (!p.died) return "Born in " + p.born + ", no death year known, so no strand"
    if (!p.born) return "Died in " + p.died + ", no birth year known, so no strand"
    return p.born > yr ? "Born in " + p.born : ""
  }

  // ---------- over the strands ----------
  // The lives of the people in the event. drawn: they come in from birth to death, else at once.
  // Whoever was in the event before stays lit.
  function lightLives(cast, drawn) {
    const now = performance.now()
    for (const [id, it] of glows) {
      if (cast.some((l) => l.personId === id)) continue
      glows.delete(id)
      if (drawn) fading.push(Object.assign(it, { since: now }))
    }
    for (const l of cast) if (!glows.has(l.personId)) glows.set(l.personId, { ...byPerson.get(l.personId), tone: lineColor(l, s.light), since: drawn ? now : 0 })
  }
  // One lit life: soft light in a few wide strokes, and the thread itself. It is stroked straight onto
  // the graph. A blurred sheet for each life would have to be made anew for every event. The part
  // still to come is fainter, like the strands around it. reach: how far along it is drawn.
  const LIGHT = [
    [19, 0.035],
    [12.5, 0.085],
    [8, 0.15],
    [5, 0.2],
    [3, 1],
  ]
  function lightLife(c, { path, points, tone }, cutX, weight, reach) {
    const from = on(px(points[0].year)) - 12,
      end = from + (on(px(points.at(-1).year)) + 12 - from) * reach
    let line = path
    if (glide) {
      line = new Path2D()
      line.addPath(path, { a: k, b: 0, c: 0, d: 1, e: b, f: 0 })
    }
    c.lineJoin = "round"
    for (const [x0, x1, a] of [
      [from, Math.min(end, cutX), weight],
      [Math.max(from, cutX), end, weight * 0.42],
    ]) {
      if (x1 <= x0) continue
      c.save()
      c.beginPath()
      c.rect(x0, 0, x1 - x0, h - 28)
      c.clip()
      c.strokeStyle = tone
      for (const [width, light] of LIGHT) {
        c.globalAlpha = a * light
        c.lineWidth = width
        c.stroke(line)
      }
      c.globalAlpha = a
      c.lineWidth = 1.45
      if (!s.light) c.strokeStyle = "#fff"
      c.stroke(line)
      c.restore()
    }
  }

  // ---------- the events on the lives ----------
  // The family's own events always. The others where there is room for them, which is when the frame
  // is close, and near the cursor.
  let close = 0, // how much of the small ones shows everywhere, 0 to 1
    homes = null
  // Half of the way to white, so that a mark reads on threads of its own color.
  const pale = (tone) => (s.light ? tone : "#" + [1, 3, 5].map((i) => Math.round(parseInt(tone.slice(i, i + 2), 16) * 0.5 + 127).toString(16)).join(""))
  function setMarks() {
    const paper = s.light ? "#f9f8f5" : "#06070a"
    close = s.events.length ? bound((dist * (w < 580 ? 1.5 : 1) - 3.4) / 2, 0, 1) * bound(130 / s.events.length, 0, 1) : 0
    marks = []
    for (const e of s.events) {
      const ids = e.doubt ? e.about : e.who.length ? e.who : e.major ? e.people.slice(0, 4) : e.people.includes(e.personId) ? [e.personId] : e.people.slice(0, 1),
        spots = []
      for (const n of new Set(ids.map(one))) {
        const life = byPerson.get(n),
          at = life && life.points[e.year - life.points[0]?.year]
        if (at) spots.push({ y: at.py, tone: lineColor(life.l, s.light) })
        if (e.doubt && spots.length) break
      }
      if (!spots.length) continue
      const wed = e.kind === "marriage" && spots.length > 1
      for (const { y, tone } of wed ? spots.slice(0, 1) : spots)
        marks.push({ e, x: px(e.year), y, y1: wed ? spots[1].y : y, wed, tone, look: { kind: wed ? "story" : e.kind, color: e.doubt ? (s.light ? "#565a66" : "#c3cbd9") : pale(tone), paper: paper + "d9", hollow: e.doubt }, size: (e.major ? 0.94 : 0.62) * (low || w < 580 ? 0.86 : 1) })
    }
    const inks = s.light ? new Set(valid.map((l) => lineColor(l, true))) : ["#ffffff"]
    prepare([...marks.map((m) => m.look), ...[...inks].map((color) => ({ color, paper: "#0000" }))])
  }
  const reach = 0.036 // how much of the width counts as near
  function drawMarks(c, x, cutX, quiet) {
    for (const m of marks) {
      // The open event stands at the cursor in white. One that may be about somebody keeps its outline.
      const open = m.e === focused
      if (open && !m.e.doubt) continue
      const at = on(m.x)
      if (at < 4 || at > w - 4) continue
      const near = Math.max(0, 1 - Math.abs(at - x) / (reach * w)),
        weight = open ? 1 : (m.e.major ? 0.95 : Math.max(close * 0.7, near * 0.9)) * (at > cutX + 1 ? 0.34 : 1) * (quiet ? (m.e.major ? 0.62 : 0.5) + 0.2 * near : 1)
      if (weight < 0.06) continue
      if (m.wed) bond(c, at, m.y, m.y1, m.tone, weight * 0.8)
      mark(c, m.look, at, m.y, open ? 1.35 : m.size, weight)
      if (m.wed) mark(c, m.look, at, m.y1, m.size, weight)
    }
  }
  // The event under a finger or a pointer, if there is one.
  function markAt(x, y) {
    let best = null,
      least = coarse.matches ? 17 : 10
    for (const m of marks) {
      if (!m.e.major && Math.max(close, 1 - Math.abs(on(m.x) - on(px(s.cursor.year))) / (reach * w)) < 0.2) continue
      const far = Math.hypot(on(m.x) - x, Math.max(0, Math.min(m.y, m.y1) - y, y - Math.max(m.y, m.y1))) - (m.e.major ? 2 : 0)
      if (far < least) {
        least = far
        best = m.e
      }
    }
    return best
  }

  // ---------- the moment ----------
  // For an event that has something to see, it opens in the quiet part of the picture. There are two
  // such places, one on each side, and they stay where they are from one event to the next.
  let seated = null, // the event that has settled
    waiting = 0, // the timer until one does
    opening = 0,
    side = 1,
    shown = null, // { e, box, x, y, w, h }
    leap = false // the event was stepped to, so the cursor glides there
  function findHomes() {
    const wide = low ? Math.min(290, w * 0.33) : w < 580 ? w * 0.6 : Math.min(620, w * (w < 900 ? 0.48 : 0.37)),
      head = low ? 36 : 14,
      tall = low ? h - 27 - head - 12 : Math.min(330, h * (w < 580 ? 0.29 : 0.44)),
      find = (x) => {
        const from = Math.floor(span[0] + (x - offset) / dist),
          to = Math.ceil(span[0] + (x + wide - offset) / dist),
          cover = (y) => {
            let sum = 0
            for (let i = Math.max(0, from - minYear); i <= Math.min(maxYear, to) - minYear; i++) sum += Math.max(0, Math.min(y + tall, ridge.foot[i]) - Math.max(y, ridge.top[i]))
            return sum
          },
          foot = h - 27 - tall - (low ? 10 : 24)
        return { x, y: !low && cover(head) < cover(foot) ? head : foot, w: wide, h: tall, up: !low && cover(head) < cover(foot) }
      }
    return { "-1": find(offset + 4), 1: find(w - offset - wide - 4) }
  }
  // Where it stands for this event. It changes sides only when the cursor comes to it.
  function placeMoment(m, at) {
    const gap = 22,
      near = w < 900,
      free = (d) => (d > 0 ? w - offset - 4 - Math.max(homes[1].x, at + gap) : Math.min(homes[-1].x + homes[-1].w, at - gap) - homes[-1].x),
      need = (d) => sizeOf(m, homes[d], near).w * 0.98
    if (free(side) < need(side) && free(-side) > free(side)) side = -side
    const home = homes[side],
      size = sizeOf(m, { w: Math.max(90, Math.min(home.w, free(side))), h: home.h }, near)
    return { ...size, x: side > 0 ? w - offset - 4 - size.w : home.x, y: home.up ? home.y : home.y + home.h - size.h }
  }
  const howOf = (e, m) => ({ w: sizeOf(m, homes[side], w < 900).w, near: w < 900, light: s.light, tone: lineColor(byPerson.get(one(e.personId))?.l || get(e.personId), s.light) })
  function openMoment(e, spot) {
    const m = e && spot && momentOf(model, e),
      how = m && howOf(e, m),
      key = m ? keyOf(m, how) : ""
    // Two events in a row may show the same. Then it simply stays.
    if (m && shown?.key === key) {
      shown.e = e
      if (shown.box && (shown.w !== spot.w || shown.x !== spot.x)) lay(shown.box, Object.assign(shown, spot))
      return
    }
    const old = shown?.box
    shown = null
    if (old) {
      old.classList.remove("in")
      setTimeout(() => old.remove(), s.motion ? 240 : 0)
    }
    if (!m) return
    const it = (shown = { e, key, ...spot })
    makeMoment(m, how).then((made) => {
      if (shown !== it || !made) return
      it.box = frameMoment(area, model, m, made.node, { onRecord, onPerson })
      // A picture whose shape was not known until now keeps its corner.
      lay(it.box, Object.assign(it, placeMoment(m, on(px(it.e.year)))))
      requestAnimationFrame(() => it.box.classList.add("in"))
    })
  }
  // While nothing moves, what the events on either side have to show is made ready.
  let nearby = 0
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 60))
  function lookAhead() {
    clearTimeout(nearby)
    if (!s.touched || s.playing) return
    nearby = setTimeout(() => {
      for (const e of [around.next, around.previous]) {
        const m = e && momentOf(model, e)
        if (m) idle(() => w && !host.hidden && makeMoment(m, howOf(e, m)))
      }
    }, 900)
  }
  const lay = (box, { x, y, w, h }) => Object.assign(box.style, { left: Math.round(x) + "px", top: Math.round(y) + "px", width: w + "px", height: h + "px" })
  // An event settles at once when it was stepped to, and after a moment when a hand sweeps over it.
  function settle(e) {
    if (seated === e) return
    clearTimeout(waiting)
    if (leap || !e) seated = e
    else {
      seated = null
      waiting = setTimeout(() => {
        if (host.hidden || s.playing || drag?.moved || focused !== e) return
        seated = e
        glance()
      }, 190)
    }
  }
  // ---------- going to the next event ----------
  const TRAVEL = 640
  let trip = null, // { start, x, cut }: where the cursor and the edge of what is shown set out
    tripRaf = 0
  const eased = (u) => 1 - (1 - bound(u, 0, 1)) ** 3
  function travel(now) {
    tripRaf = 0
    if (!w || host.hidden) return void (trip = null)
    sketch(now)
    if (trip && now - trip.start < TRAVEL) tripRaf = requestAnimationFrame(travel)
    else trip = null
  }

  // The scale: true calendar years, as fine as there is room for. The figures are words on the page.
  const figures = new Map()
  let scaled = {}
  function drawScale(c, x) {
    const each = (w - offset * 2) / (seen[1] - seen[0]),
      at = (y) => offset + (y - seen[0]) * each,
      { years, marks } = seen === scaled.seen && w === scaled.w ? scaled : (scaled = { seen, w, ...scaleOf(seen, w) }),
      flag = bound(x, 21, w - 21),
      foot = h - 27
    c.fillStyle = s.light ? "#24273114" : "#91aaf41d"
    for (const y of years) c.fillRect(at(y) - 0.5, 3, 1, foot - 3)
    c.fillStyle = s.light ? "#24273150" : "#d3ddff57"
    c.fillRect(offset, foot - 0.35, w - offset * 2, 0.7)
    c.fillStyle = s.light ? "#24273166" : "#bfcee668"
    for (const y of marks) c.fillRect(at(y) - 0.5, foot - 4, 1, 4)
    for (const y of years) c.fillRect(at(y) - 0.5, foot - 10, 1, 10)
    for (const y of years) if (!figures.has(y)) figures.set(y, { node: el(scale, "span", "", String(y)), at: null, off: null })
    // A figure that the cursor's own year would touch gives way whole. One that is not wanted at this
    // step goes along with its year while it fades.
    for (const [y, f] of figures) {
      const x = Math.round(at(y)),
        wanted = years.includes(y),
        off = !wanted || Math.abs(x - flag) < 42 || x < 14 || x > w - 14
      if (f.at !== x) f.node.style.transform = "translate(" + (f.at = x) + "px) translate(-50%)"
      if (f.off !== off) f.node.classList.toggle("off", (f.off = off))
      if (!wanted && !glide) {
        f.node.remove()
        figures.delete(y)
      }
    }
  }
  // A thin line with a dark edge, to stay clear of the bright strands it crosses, and its year on the scale.
  function drawCursor(c, yr, where) {
    const fine = overlay.width / w,
      x = Math.round(where * fine) / fine,
      ink = s.light ? "#151929" : "#f4f8ff",
      paper = s.light ? "#f9f8f5" : "#06070a"
    c.fillStyle = paper + "a6"
    c.fillRect(x - 2.5, 10, 5, h - 38)
    c.fillStyle = ink
    c.fillRect(x - 0.5, 7, 1, h - 34)
    c.beginPath()
    c.moveTo(x, 11)
    c.lineTo(x - 5, 2)
    c.lineTo(x + 5, 2)
    c.fill()
    const at = bound(x, 21, w - 21)
    c.beginPath()
    c.roundRect(at - 20, h - 21, 40, 19, 5)
    c.fill()
    if (written !== yr + paper) {
      written = yr + paper
      pen.clearRect(0, 0, 44, 19)
      pen.fillStyle = paper
      pen.fillText(yr, 22, 14)
    }
    c.drawImage(slip, Math.round((at - 22) * fine) / fine, Math.round((h - 21) * fine) / fine, 44, 19)
  }
  // Names are plain words. Each stands on a softly darkened piece of the page, so that it reads over
  // the silk, and a hairline leads from it to the point of light it belongs to.
  function softGround() {
    const wide = 160,
      tall = 64,
      blur = 13,
      sheet = document.createElement("canvas"),
      c = surface2d(sheet, wide, tall),
      fine = sheet.width / wide
    c.shadowColor = s.light ? "#f9f8f5" : "#06070a"
    c.shadowBlur = blur * fine
    c.shadowOffsetX = wide * 2 * fine
    c.fillRect(blur * 1.3 - wide * 2, blur * 1.3, wide - blur * 2.6, tall - blur * 2.6)
    return { sheet, blur }
  }
  // Writes to the page only what differs from the last frame. A label belongs to one person while it is shown.
  function showTag({ item, y, text, years, color, chosen }, x) {
    const id = item.personId
    let tag = tags.get(id)
    if (!tag) {
      tag = spare.pop()
      if (!tag) {
        tag = {}
        tag.node = button(tagLayer, "vx-tag", "", () => onPerson(tag.item.personId))
        tag.name = el(tag.node, "span", "")
        tag.when = el(tag.node, "small", "")
      }
      tags.set(id, tag)
      tag.node.hidden = false
      tag.node.setAttribute("aria-label", "Open " + item.name + " from timeline")
    }
    const { node } = tag,
      at = "translate(" + Math.round(x) + "px," + Math.round(y) + "px) translate(-50%,-50%)"
    if (tag.at !== at) node.style.transform = tag.at = at
    if (tag.color !== color) node.style.setProperty("--vx", (tag.color = color))
    if (tag.chosen !== chosen) node.setAttribute("aria-pressed", String((tag.chosen = chosen)))
    if (tag.text !== text + years) {
      tag.text = text + years
      tag.name.textContent = text
      tag.when.textContent = years
    }
    tag.item = item
  }
  function dropTags(shown, softly) {
    for (const [id, tag] of tags) {
      if (shown.some((t) => t.item.personId === id)) continue
      tags.delete(id)
      const gone = () => {
        tag.node.classList.remove("tl-gone")
        tag.node.hidden = true
        spare.push(tag)
      }
      if (!softly) gone()
      else {
        tag.node.classList.add("tl-gone")
        setTimeout(gone, 200)
      }
    }
  }
  const sizeOfNames = (chosen) => (low ? (chosen ? 14 : 12) : w < 580 ? (chosen ? 15 : 12) : bound(w * 0.0114, 12, 16) * (chosen ? 1.24 : 1))
  // Which names are shown, and where. The people in the open event come first. A name already on
  // screen keeps its place, so names do not jump about while the years move. New ones fill the rest.
  function placeNames(cast, yr, taken) {
    const thin = w < 580,
      limit = Math.min(s.labelCount, Math.max(4, Math.round(w / (thin ? 60 : 109)))),
      // Under a finger each name answers over 44 px, so there they stand further apart.
      gap = coarse.matches ? 38 : thin ? 27 : 33,
      shown = []
    // Where the lives in the event meet the cursor. No name may cover these points.
    const points = cast.map((l) => {
      const pts = series.get(l.personId)
      return { x: px(yr), y: pts[yr - pts[0].year]?.py ?? 0 }
    })
    const clear = (p) =>
      !(taken && Math.abs(p.x - taken.x - taken.w / 2) < (p.wid + taken.w) / 2 + 8 && p.y > taken.y - 16 && p.y < taken.y + taken.h + 16) &&
      !shown.some((t) => Math.abs(t.x - p.x) < (t.wid + p.wid) / 2 + 8 && Math.abs(t.y - p.y) < gap) &&
      !points.some((q) => Math.abs(q.x - p.x) < p.wid / 2 + 4 && Math.abs(q.y - p.y) < (thin ? 19 : 24))
    function spot(item, year, chosen) {
      const pts = series.get(item.personId)
      if (!pts?.length || pts[0].year > s.year) return null
      const row = pts[bound(year, pts[0].year, Math.min(pts.at(-1).year, s.year)) - pts[0].year]
      if (!row) return null
      const A = px(row.year),
        B = row.py,
        { text, years } = labelOf(item.personId, thin),
        size = sizeOfNames(chosen),
        wid = Math.min(w * 0.78, names.width(text, size) * (chosen ? 1.04 : 1) + (years ? names.width(years, size * 0.86) + 6 : 0) + 10),
        dir = item.branch < 2 ? -1 : 1,
        before = chosen && stood.get(item.personId)
      let best = null
      const weigh = (p, score) => {
        if ((chosen || score <= 154) && (!best || score < best.score) && clear(p)) best = Object.assign(p, { score })
      }
      // Someone in the open event has the name beside the cursor, next to the light on it.
      if (chosen)
        for (const side of [1, -1])
          for (const dy of low ? [0, 90, 180, 270] : thin ? [20, -20, 40, -40, 62, -62, 90, -90] : [23, -23, 46, -46, 72, -72, 104, -104]) {
            const x = A + side * (wid / 2 + 9 + (low ? dy : 0))
            if (x < wid / 2 - 5 || x > w - wid / 2 + 5) continue
            const same = before && before.side === side && before.dy === dy
            weigh({ x, y: low ? 19 : bound(B + dir * dy, 19, h - 55), wid, size, side, dy }, Math.abs(dy) + (dy < 0 ? 9 : 0) + (side < 0 ? 25 : 0) - (same ? 40 : 0))
          }
      // Anyone else's stands over or under theirs, and no nearer to the strand than it can be read.
      else
        for (const off of [0, 1, -1, 2, -2])
          for (const dy of low ? [0] : [34, 60, 90, 121, -34, -63, -93]) {
            const p = { x: bound(A + off * wid * 0.45, wid / 2 + 4, w - wid / 2 - 4), y: low ? 19 : bound(B + dir * dy, 19, h - 55), wid, size }
            if (!low && Math.abs(B - p.y) < 19) continue
            weigh(p, Math.abs(A - p.x) * 1.1 + Math.abs(B - p.y) + (dy < 0 ? 39 : 0) + (Math.abs(p.y - mid) < h * 0.26 ? 28 : 0))
          }
      if (!best) return null
      return { ...best, item, text, years, A, B, year: row.year, color: lineColor(item, s.light), chosen }
    }
    for (const item of cast) {
      // A family event leaves the name standing where it happened. Others only pass by.
      const stays = focused?.major && spot(item, yr, false),
        t = spot(item, yr, true)
      if (stays) pinned.set(item.personId, Object.assign(stays, { marked: true }))
      if (t) shown.push(t)
    }
    stood = new Map(shown.map((t) => [t.item.personId, t]))
    const chosen = new Set(cast.map((l) => l.personId))
    // Nobody is named in the picture as the one an unproven event may be about.
    const mute = focused?.doubt ? focused.about.map(one) : NONE
    for (const [id, t] of pinned) {
      if (t.year > s.year || mute.includes(id)) pinned.delete(id)
      else if (!chosen.has(id) && shown.length < limit && clear(t)) shown.push(t)
    }
    // When there are too many, the one standing closest to another in time gives way.
    while (pinned.size > limit) {
      const row = [...pinned].filter(([id]) => !chosen.has(id)).sort((a, b) => a[1].year - b[1].year)
      if (row.length < 2) break
      let least = 1
      for (let i = 1; i < row.length; i++) if (row[i][1].year - row[i - 1][1].year < row[least][1].year - row[least - 1][1].year) least = i
      pinned.delete(row[least][0])
    }
    if (shown.length < limit && pinned.size < limit) {
      // Sample across the visible period before filling in additional names.
      const order = events.filter((e) => e.year <= s.year && e.personId && series.has(e.personId) && e.major)
      const more = [
        ...[0, 0.95, 0.18, 0.7, 0.42, 0.56, 0.33, 0.64, 0.5, 0.24, 1].map((f) => order[Math.round(f * (order.length - 1))]),
        ...order,
        ...valid.filter((l) => l.known),
        ...(valid.length < 60 ? valid : []),
      ]
      // While the years play only a few are tried in each, and one that found no room waits a while.
      let tries = s.playing ? 12 : Infinity
      // Each stands in its own year. Only when there are hardly any, and no event is open that they
      // would seem to be part of, may others crowd up to the cursor.
      for (const early of focused ? [false] : [false, true])
        for (const item of more) {
          if (shown.length >= (early ? 4 : limit) || pinned.size >= limit) break
          if (!item || chosen.has(item.personId) || pinned.has(item.personId) || mute.includes(item.personId) || item.born > s.year) continue
          const year = item.year ?? item.born + Math.round((item.died - item.born) * 0.36)
          if (year > s.year !== early || (s.playing && Math.abs(yr - tried.get(item.personId)) < 12)) continue
          if (!tries--) break
          const t = spot(item, year, false)
          if (!t) {
            tried.set(item.personId, yr)
            continue
          }
          pinned.set(item.personId, t)
          shown.push(t)
        }
    }
    return shown
  }
  function glance() {
    if (!w || !h) return
    const chosen = selected()
    const yr = s.cursor.year
    focused = s.cursor.event
    around = eventsAround(events, s.cursor)
    absent = focused ? "" : whyAbsent(yr)
    // Everyone in the event who was alive, the selected person first. Someone who only may be the one
    // meant is named, but nobody is lit up as family for it.
    const life = (n) => byPerson.get(one(n))?.l
    const inEvent = focused ? [...new Set(focused.people.map(one))].sort((a, b) => (b === one(s.id)) - (a === one(s.id))) : NONE
    const cast = focused
      ? inEvent.map(life).filter((l) => l && l.born <= yr && l.died >= yr).slice(0, 6)
      : chosen && chosen.born <= yr
        ? [chosen]
        : []
    const lead = cast[0] || null,
      moves = leap && s.motion && !reducedMotion.matches && !glide
    lit = lead && { id: lead.personId, points: byPerson.get(lead.personId).points }
    // The rest of the family steps back once somebody chose this event.
    settle(s.touched && !s.playing ? focused : null)
    const told = !!seated,
      moment = told && !open && momentOf(model, seated),
      spot = moment ? placeMoment(moment, px(yr)) : null
    clearTimeout(opening)
    if (moves && stands) {
      trip = { start: performance.now(), x: stands.x, cut: stands.cut }
      tripRaf ||= requestAnimationFrame(travel)
    } else if (!moves) trip = null
    const words = () => {
      const tone = lineColor(lead || (absent && s.person), s.light)
      if (head.tone !== tone) head.style.setProperty("--vx", (head.tone = tone))
      describe(yr)
    }
    const people = () => {
      lightLives(cast, moves)
      placed = placeNames(cast, yr, spot)
    }
    const picture = () => {
      area.classList.toggle("tl-told", told)
      tagLayer.classList.toggle("tl-trip", moves)
      if (!trip) sketch(performance.now())
      dropTags(placed, moves)
      lights.update({ motion: s.motion, names: placed, id: held ? null : lit?.id })
    }
    // Everything at once would take longer than a frame has. So while the years play, and while the
    // cursor is on its way, each part of it gets a frame of its own.
    if (s.playing && s.motion) {
      // The year itself never waits, so that it always agrees with the player.
      setText(numeral, String(yr))
      inTurn({ people, picture, words })
      if (shown) openMoment(null)
    } else if (moves) {
      words()
      inTurn({ people, picture })
      // What there is to see opens once the cursor is on its way.
      if (!shown || shown.e !== seated) opening = setTimeout(() => seated === focused && !host.hidden && openMoment(seated, spot), 130)
      if (shown && (!moment || shown.key !== keyOf(moment, howOf(seated, moment)))) openMoment(null)
    } else {
      inTurn()
      words()
      people()
      picture()
      openMoment(seated, spot)
    }
    lookAhead()
  }
  // Does each of these in one of the next frames. When a year comes before all are done, those still
  // waiting go first, with what they say brought up to date. So a slow device leaves none of them out.
  let acts = null,
    order = [],
    turnRaf = 0
  function inTurn(list) {
    acts = list
    if (!list) return void (order = [])
    for (const what in list) if (!order.includes(what)) order.push(what)
    turnRaf ||= requestAnimationFrame(nextTurn)
  }
  function nextTurn() {
    turnRaf = 0
    if (!order.length || !w || host.hidden) return
    acts[order.shift()]?.()
    if (order.length) turnRaf = requestAnimationFrame(nextTurn)
  }
  // Everything that lies over the strands, for the years on screen now.
  let stands = null // where the cursor and the edge stood last
  function sketch(now = performance.now()) {
    const c = ctx2,
      yr = s.cursor.year,
      night = !s.light,
      come = glide ? glide.come : 1,
      went = trip ? eased((now - trip.start) / (TRAVEL * 0.72)) : 1,
      along = (to, from) => (trip ? from + (to - from) * went : to),
      edge = s.year < maxYear ? on(px(s.year)) : w + 40,
      x = along(on(px(yr)), trip?.x),
      cutX = along(edge, trip?.cut),
      arrive = trip ? bound((now - trip.start) / TRAVEL - 0.35, 0, 0.5) * 2 : 1
    stands = { x, cut: cutX }
    c.clearRect(0, 0, w, h)
    drawScale(c, x)
    if (cutX < w) {
      // A few lives alone are quiet enough, so what is to come of them stays easier to see.
      c.fillStyle = (night ? "#06070a" : "#f9f8f5") + (valid.length < 60 ? "a6" : night ? "cc" : "c4")
      c.fillRect(cutX, 0, w - cutX, h - 37)
    }
    if (!held) {
      const weight = glide && !glide.same ? glide.mix : 1
      for (let i = fading.length - 1; i >= 0; i--) {
        const left = 1 - (now - fading[i].since) / 260
        if (left > 0 && trip) lightLife(c, fading[i], cutX, weight * left, 1)
        else fading.splice(i, 1)
      }
      for (const it of glows.values()) {
        const u = it.since && trip ? eased((now - it.since) / TRAVEL) : 1
        lightLife(c, it, cutX, weight, u)
        // The light that draws it, at the year it has come to.
        if (u < 1) {
          const p = it.points[Math.min(it.points.length - 1, Math.floor(u * it.points.length))]
          shine(c, on(px(p.year)), p.py, 15, it.tone, 0.9)
          shine(c, on(px(p.year)), p.py, 4.5, night ? "#ffffff" : it.tone, 0.9)
        }
      }
      c.globalAlpha = 1
    }
    drawMarks(c, x, cutX, !!seated)
    drawCursor(c, yr, x)
    // The two who marry are joined at the cursor.
    if (focused?.kind === "marriage" && focused.who.length > 1) {
      const [a, z] = focused.who.map((n) => byPerson.get(one(n))?.points).map((p) => p?.[yr - p[0].year]?.py)
      if (a != null && z != null) bond(c, on(px(yr)), a, z, night ? "#ffffff" : lineColor(byPerson.get(one(focused.who[0])).l, true), arrive)
    }
    ground ??= softGround()
    c.lineWidth = 1
    for (const t of placed) {
      const A = on(t.A),
        x = A + t.x - t.A,
        weight = t.chosen ? arrive : come,
        half = t.wid / 2,
        tall = t.size * 1.2,
        edge = t.y + Math.sign(t.B - t.y) * (t.size * 0.62 + 3)
      if (weight > 0) {
        // What an event is told about has its own mark, so only a life by itself gets a plain light.
        const kind = t.chosen && focused && (!focused.who.length || focused.who.some((n) => one(n) === t.item.personId)) ? focused.kind : ""
        c.globalAlpha = weight * (night ? 0.8 : 0.86)
        c.drawImage(ground.sheet, x - half - ground.blur, t.y - tall / 2 - ground.blur, t.wid + ground.blur * 2, tall + ground.blur * 2)
        // A line only where the name stands away from its light. It is upright wherever the two allow it.
        if (!t.side || Math.abs(t.B - t.y) > 30) {
          c.globalAlpha = weight * (t.chosen ? 0.8 : 0.55)
          c.strokeStyle = t.color
          c.beginPath()
          c.moveTo(A, t.B)
          c.lineTo(bound(A, x - half + 5, x + half - 5), edge)
          c.stroke()
        }
        shine(c, A, t.B, t.chosen ? 26 : 10, t.color, (t.chosen ? 0.9 : 0.6) * weight)
        c.globalAlpha = weight
        if (kind) mark(c, { kind: kind === "marriage" ? "story" : kind, color: night ? "#ffffff" : t.color, paper: "#0000" }, A, t.B, 1.3, weight)
        else if (!t.item.kind && !t.marked) {
          c.fillStyle = night ? "#fff" : t.color
          c.beginPath()
          c.arc(A, t.B, t.chosen ? 4 : 2.1, 0, Math.PI * 2)
          c.fill()
        }
        c.globalAlpha = 1
      }
      showTag(t, x)
    }
  }
  // The full range, or the years that matter to the people in view while the cursor is among them.
  const framed = () => (s.reach && !wide && s.cursor.year >= s.reach[0] && s.cursor.year <= s.reach[1] ? s.reach : WHOLE)
  function update(state, still) {
    s = { noun: "ancestor", nouns: "ancestors", glow: 1, labelCount: 15, light: false, branch: null, ...state }
    if (host.hidden) {
      lights.update({ motion: false, names: NONE, id: null })
      if (glide) stale = (dropGlide(), true)
      if (open) openMore(false)
      clearTimeout(waiting)
      clearTimeout(opening)
      clearTimeout(nearby)
      inTurn()
      seated = trip = stands = null
      openMoment(null)
      return void (fitted = false)
    }
    // Only a picture that is already on screen can turn into another.
    let from = !still && !stale && fitted && w ? { lives: valid } : null
    const other = source !== s.lives
    if (other) {
      source = s.lives
      fitted = false
      load(s.lives)
      const lines = s.group && new Set(s.group.spots.map(s.lineOf))
      colorKey.querySelectorAll(".vx-line").forEach((d, i) => (d.hidden = !families[i] || (!!lines && !lines.has(i))))
      host.classList.toggle("vx-none", !valid.length)
    }
    if (filter !== s.filter) {
      filter = s.filter
      wide = false
    }
    // Reading a size makes the browser settle the page's layout, so it is read only when it may have
    // changed, and after the words around the graph are in place.
    const W = fitted ? w : area.clientWidth,
      H = fitted ? h : area.clientHeight
    if (!W || !H) return
    if (!fitted) {
      room = who.clientWidth
      script = parseFloat(getComputedStyle(who).fontSize)
    }
    fitted = true
    events = s.events
    if (area._branch !== s.branch) {
      area._branch = s.branch
      colorKey.querySelectorAll(".vx-line").forEach((d, i) => d.setAttribute("aria-pressed", String(i === s.branch)))
      colorKey.classList.toggle("tl-one", s.branch != null)
    }
    const goal = framed(),
      moves = goal[0] !== span[0] || goal[1] !== span[1]
    if (stale || other || moves || w !== W || h !== H || s.light !== area._day || s.glow !== area._glow) {
      if (!(other || moves) || !s.motion || reducedMotion.matches || s.light !== area._day) from = null
      if (from) Object.assign(from, keepPicture())
      if (glide) dropGlide()
      if (from) stands = trip = null
      w = W
      h = H
      area._day = s.light
      area._glow = s.glow
      offset = w < 560 ? 14 : 24
      span = seen = goal
      k = 1
      b = 0
      dist = (w - offset * 2) / (span[1] - span[0])
      low = h < 262
      tagLayer.style.setProperty("--size", sizeOfNames(false) + "px")
      tagLayer.style.setProperty("--big", sizeOfNames(true) + "px")
      calm = bound(h / 340, 0.2, 1)
      // With little height the names stand in one row above the strands.
      mid = low ? 32 + (h - 67) * 0.5 : (h - 35) * 0.51
      amp = (low ? (h - 67) * 0.86 : (h - 36) * 0.748) / peak
      ruler.min = span[0]
      ruler.max = span[1]
      tellRange()
      const fresh = from && document.createElement("canvas")
      paint(fresh)
      stale = false
      if (from) {
        glance()
        return setOut(from, fresh)
      }
    }
    glance()
  }
  function tellRange() {
    // With little height there is no line under the graph, so it stands with the other facts.
    const home = low ? facts : note
    if (range.parentNode !== home) home.append(range)
    range.hidden = !s.reach
    if (!s.reach) return
    const whole = span === WHOLE,
      what = s.group ? "group" : "line"
    setText(range.lastChild, whole ? "Fit to " + what : "Full range")
    range.querySelector("path").setAttribute("d", whole ? "M3 12h6m-3-3 3 3-3 3M21 12h-6m3-3-3 3 3 3" : "M9 12H3m3-3-3 3 3 3M15 12h6m-3-3 3 3-3 3")
    range.setAttribute("aria-label", whole ? "Fit the timeline to this " + what + ", " + s.reach.join(" to ") : "Show the full range, " + WHOLE.join(" to "))
  }
  ruler.oninput = () => {
    onYear(+ruler.value)
  }
  // One finger moves the cursor. A second is ignored, and a touch the system takes back, for its own
  // swipe or a call, leaves the year as it was.
  let drag = null
  function seek(e) {
    const each = (w - offset * 2) / (seen[1] - seen[0])
    onYear(bound(Math.round(seen[0] + (e.clientX - drag.left - offset) / each), span[0], span[1]))
  }
  overlay.onpointerdown = (e) => {
    if (!e.isPrimary || drag) return
    drag = { id: e.pointerId, from: hold(), moved: e.pointerType !== "touch", left: area.getBoundingClientRect().left }
    overlay.setPointerCapture(e.pointerId)
    if (drag.moved) press(e)
  }
  // A press on a mark opens that event, a press anywhere else goes to the year there.
  function press(e) {
    const box = area.getBoundingClientRect(),
      event = markAt(e.clientX - box.left, e.clientY - box.top)
    if (event) {
      goTo(event)
      if (drag) drag.opened = { x: e.clientX }
    } else seek(e)
  }
  overlay.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return
    // A hand that trembles on a mark does not leave its event again.
    if (drag.opened && Math.abs(e.clientX - drag.opened.x) < 6) return
    drag.opened = null
    drag.moved = true
    seek(e)
  }
  overlay.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return
    if (!drag.moved) press(e)
    const { opened } = drag
    drag = null
    if (!opened) glance()
  }
  overlay.onpointercancel = (e) => {
    if (drag?.id !== e.pointerId) return
    const { from, moved } = drag
    drag = null
    if (moved) putBack(from)
  }
  // A line wrap in the event header can resize the graph without resizing its parent.
  const resize = new ResizeObserver(() => {
    if (!s || host.hidden || (w === area.clientWidth && h === area.clientHeight)) return
    fitted = false
    update(s)
  })
  resize.observe(area)
  // What a passage follows from here, or to here. See src/passage.js.
  function carry(coming) {
    if (!s || !w || !area.clientWidth) return null
    if (coming) {
      held = true
      glance()
    }
    const box = area.getBoundingClientRect()
    return {
      id: lit?.id ?? null,
      line: lit?.points.length > 2 ? lit.points.map((p) => [box.left + on(px(p.year)), box.top + p.py]) : null,
      name: tags.get(lit?.id)?.node || null,
      land() {
        held = false
        glance()
      },
    }
  }
  return {
    update,
    carry,
    key,
    // The years the graph shows, which the player marks on its own strip.
    frame: () => span,
    // Where the visitor stands in it, for coming back.
    where: () => ({ wide, open }),
    place(spot) {
      wide = !!spot.wide
      update(s, true)
      if (!host.hidden && !!spot.open !== open) openMore(!!spot.open)
    },
    escape() {
      if (!open) return false
      openMore(false)
      return true
    },
    // Out of sight, on a device with little memory: the drawings are given back and made again on return.
    rest() {
      if (!host.hidden || !w) return
      w = h = 0
      stale = true
      fitted = false
      ground = null
      release(display, overlay)
      lights.rest()
    },
    destroy() {
      cancelAnimationFrame(raf)
      cancelAnimationFrame(tripRaf)
      clearTimeout(waiting)
      clearTimeout(opening)
      clearTimeout(nearby)
      clearTimeout(measuring)
      cancelAnimationFrame(turnRaf)
      lights.destroy()
      resize.disconnect()
      names.destroy()
      host.replaceChildren()
    },
  }
}
// "Tom Marsh, 1801–1870" as a name and its quieter years.
function parted(said) {
  const [, text, years] = /^(.*), ((?:[bd]\. )?\d{4}(?:–\d{4})?)$/.exec(said) || [null, said, ""]
  return { text, years }
}
