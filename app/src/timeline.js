import { tones } from "./settings.js"
import { lifeLights } from "./lifelight.js"
import {
  el,
  button,
  controls,
  openContext,
  bound,
  lineColor,
  seed,
  halo,
  setText,
  surface2d,
  coarse,
  release,
} from "./shared.js"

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
  const mine = events.filter((e) => e.people.some((n) => places.includes(n)))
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
  return cursor.year + ", " + cursor.event.headline + (twins > 1 ? ", event " + place + " of " + twins : "")
}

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
  const told = tellApart([...new Set(events.flatMap((e) => e.people).map(one))].map(get))
  const told1 = (n) => told.get(one(n))
  for (const e of events) {
    if (e.record) {
      e.headline = withoutYear(e.headline, e.year)
      const pair = /^(?:Church )?[Mm]arriage(?:,| of) (.+) and (.+)$/.exec(e.headline)
      const toldAlready = events.some((m) => m.major && m.year === e.year && /\bmarr(y|ies)\b/.test(m.headline) && m.people.some((n) => e.people.includes(n)))
      if (pair && !toldAlready) e.headline = pair[1] + " marries " + pair[2]
    }
    for (const n of e.people) {
      const { short } = get(n),
        t = told1(n)
      if (!e.headline.includes(short) || e.people.some((k) => one(k) !== one(n) && get(k).short === short)) continue
      // "a Tom Marsh" is not surely this one, so nobody's years are put beside it.
      if (t.years) e.called = new RegExp("\\ban? " + short).test(e.headline) ? "" : t.text
      else if (!e.headline.includes(t.name)) e.headline = e.headline.replace(short, t.name)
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

// Name widths, each measured once. Setting a font on a canvas that is in the page makes the browser
// work out the page's styles again, which cost most of every frame. This canvas is never in the page.
function textRuler() {
  const pen = document.createElement("canvas").getContext("2d"),
    known = new Map()
  let font = ""
  const forget = () => known.clear()
  document.fonts?.addEventListener("loadingdone", forget)
  return {
    width(text, size) {
      const wanted = size + "px Helvetica Neue,Arial"
      if (wanted !== font) {
        pen.font = font = wanted
        forget()
      }
      if (!known.has(text)) known.set(text, pen.measureText(text).width)
      return known.get(text)
    },
    destroy: () => document.fonts?.removeEventListener("loadingdone", forget),
  }
}

export function mountTimeline(host, { families, colors, minYear, maxYear, called, onSelect, onYear, onOpen, onLine, hold, putBack }) {
  let valid = [],
    series = new Map(),
    peak = 1,
    counts = [],
    events = [],
    source
  const head = el(host, "div", "vx-thead")
  const numeral = el(head, "div", "vx-year")
  const ctx = openContext(head, "Open event", () => (focused ? onOpen(focused, true) : absent && onOpen({ personId: s.person.n })))
  const steps = el(head, "div", "vx-steps")
  const { prev, next } = controls(steps, "event", step)
  const ahead = el(steps, "div", "vx-ahead")
  const names = textRuler()
  const area = el(host, "div", "vx-graph")
  const display = el(area, "canvas", "vx-threads")
  const lights = lifeLights(host, el(area, "canvas", "vx-lights"))
  const overlay = el(area, "canvas", "vx-active")
  const tagLayer = el(area, "div", "vx-tags")
  const ruler = el(area, "input", "vx-ruler")
  ruler.type = "range"
  ruler.min = minYear
  ruler.max = maxYear
  ruler.setAttribute("aria-label", "Inspect timeline year")
  const note = el(host, "div", "vx-key")
  const hint = el(note, "span", "vx-hint")
  const colorKey = el(note, "div", "vx-keys")
  families.forEach((name, branch) => {
    if (!name) return el(colorKey, "span", "vx-line").setAttribute("hidden", "")
    const dot = button(colorKey, "vx-line", "Show only the " + name + " line", () => onLine(branch), name)
    dot.style.setProperty("--vx", colors[branch])
  })
  function load(lives) {
    ;({ valid, series, peak, counts } = makeLifetimes(lives, minYear, maxYear))
    // A handful of lives should read as strands, not as one wide block.
    peak = Math.max(peak, 22)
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
    offset,
    dist,
    mid,
    amp,
    low, // the graph has little height, as on a phone on its side
    calm, // how much of the glow it can carry, 0 to 1
    stale = true, // the strands need painting again
    fitted = false, // the size of the graph is known and has not changed
    glow = null, // the chosen strand, drawn once and stamped while it stays chosen
    byPerson = new Map(),
    lit = null, // the strand of the selected life, as drawn
    held = false // a passage is bringing that strand in, so it is left out until it lands
  // The year under the cursor is written here and then stamped on the graph. Writing straight onto a
  // canvas that is in the page makes the browser work out the page's styles again, for every year.
  const slip = document.createElement("canvas")
  let pen,
    written = ""
  const NONE = []
  const selected = () => valid.find((d) => d.personId === s.id)
  const px = (y) => offset + (y - minYear) * dist
  const py = (pt) => mid + pt.y * amp
  function paint() {
    const light = s.light
    display.style.filter = light ? "invert(1) hue-rotate(180deg) saturate(1.37)" : ""
    g = surface2d(display, w, h)
    ctx2 = surface2d(overlay, w, h)
    pen = surface2d(slip, 44, 19)
    pen.font = "600 12px Helvetica Neue,Arial"
    pen.textAlign = "center"
    written = ""
    glow = null
    pinned.clear()
    g.fillStyle = "#06070a"
    g.fillRect(0, 0, w, h)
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
    haze.width = Math.ceil(display.width / 2)
    haze.height = Math.ceil(display.height / 2)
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
    for (let i = 0; i < paths.length; i++) {
      const { points, l } = paths[i]
      const choose = Math.floor(seed(i + 172) * points.length)
      const pt = points[choose]
      if (!pt) continue
      const x = px(pt.year),
        y = pt.py
      const radius = seed(i * 2) * 1.45 * (0.5 + 0.5 * calm)
      halo(g, x, y, 8 * radius, l.color, 0.33)
      g.globalAlpha = 0.83
      g.fillStyle = "#fff"
      g.beginPath()
      g.arc(x, y, radius * 0.82, 0, Math.PI * 2)
      g.fill()
    }
    g.globalAlpha = 1
    g.globalCompositeOperation = "source-over"
    g.strokeStyle = "#d3ddff57"
    g.lineWidth = 0.7
    g.beginPath()
    g.moveTo(offset, h - 27)
    g.lineTo(w - offset, h - 27)
    g.stroke()
    for (let yr = minYear; yr <= maxYear; yr += 5) {
      const x = px(yr),
        mark = yr % 50 === 0
      if (mark) {
        g.strokeStyle = "#91aaf41d"
        g.beginPath()
        g.moveTo(x, 3)
        g.lineTo(x, h - 27)
        g.stroke()
      }
      g.strokeStyle = "#bfcee668"
      g.beginPath()
      g.moveTo(x, h - 27)
      g.lineTo(x, h - (mark ? 37 : 31))
      g.stroke()
      if (mark && (w > 570 || yr % 100 === 0)) {
        g.textAlign = "center"
        g.font = "12px Menlo,monospace"
        g.fillStyle = "#a2afc3"
        g.fillText(yr, x, h - 7)
      }
    }
    byPerson = new Map(paths.map((p) => [p.l.personId, p]))
    lights.load(paths, { w, h }, px, light)
    display.setAttribute(
      "aria-label",
      valid.length + " " + s.noun + " lifetimes from " + minYear + " to " + maxYear,
    )
  }
  function step(n) {
    const event = n > 0 ? around.next : around.previous
    if (event) onSelect(event)
  }
  // The arrow keys move between events. On the ruler they move by one year and the page keys move between events.
  function key(e) {
    const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (n) step(n)
    return !!n
  }
  ruler.onkeydown = (e) => {
    const n = { PageDown: -1, PageUp: 1 }[e.key]
    if (!n) return
    e.preventDefault()
    step(n)
  }
  function describe(yr) {
    const alive = counts[yr - minYear]
    // People without both dates are not counted, so with them left out the number is a least one.
    const living = alive
      ? (s.undated ? "At least " : "") + alive + (s.branch == null ? "" : " " + families[s.branch]) + " " + (alive === 1 ? s.noun : s.nouns) + " alive"
      : "No recorded lives this year"
    const { previous, next: following, twins, place } = around
    setText(numeral, String(yr))
    setText(ctx.eyebrow, focused?.family ? focused.family + " line" : focused ? "The family" : absent && s.person.branch != null ? families[s.person.branch] + " line" : "Family timeline")
    const person = absent ? called(s.person.n).short : ""
    setText(ctx.name, focused?.headline || person || living)
    ctx.name.setAttribute("aria-label", focused ? "Open " + (focused.record?.title || focused.headline) : person ? "About " + person : living)
    ctx.name.disabled = focused ? !(focused.record || focused.personId) : !person
    setText(
      ctx.sub,
      focused
        ? (focused.called ? focused.called + " · " : "") + living + (twins > 1 ? " · event\u00a0" + place + "\u00a0of\u00a0" + twins : "")
        : (person ? absent + " · " : "") + (twins ? count(twins, "event") : "No event") + " this year",
    )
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
    if (s.members && !s.places.some((n) => s.members.has(n))) return s.branch == null ? "Not in this group" : "Not on the " + families[s.branch] + " line shown"
    if (!p.born && !p.died) return "No birth or death year known, so no strand"
    if (!p.died) return "Born in " + p.born + ", no death year known, so no strand"
    if (!p.born) return "Died in " + p.died + ", no birth year known, so no strand"
    return p.born > yr ? "Born in " + p.born : ""
  }
  // The lives in the open event, glowing together, on a sheet just large enough. The blur is the costly part.
  function drawGlow(cast) {
    const all = cast.flatMap((l) => byPerson.get(l.personId).points),
      ys = all.map((p) => p.py),
      years = all.map((p) => p.year),
      edge = 24,
      x = px(Math.min(...years)) - edge,
      y = Math.min(...ys) - edge,
      size = { w: px(Math.max(...years)) + edge - x, h: Math.max(...ys) + edge - y },
      sheet = document.createElement("canvas"),
      c = surface2d(sheet, size.w, size.h)
    c.translate(-x, -y)
    for (const l of cast) {
      const { path } = byPerson.get(l.personId),
        tone = lineColor(l, s.light)
      c.shadowColor = c.strokeStyle = tone
      c.shadowBlur = 14
      c.lineWidth = 3
      c.stroke(path)
      c.strokeStyle = s.light ? tone : "#fff"
      c.lineWidth = 1.45
      c.stroke(path)
    }
    return { sheet, x, y, ...size, k: sheet.width / size.w }
  }
  // The part still to come is fainter, like the strands around it.
  function stampGlow(c) {
    const cut = s.year < maxYear ? bound(px(s.year) - glow.x, 0, glow.w) : glow.w,
      { sheet, x, y, h, k } = glow
    if (cut > 0) c.drawImage(sheet, 0, 0, cut * k, sheet.height, x, y, cut, h)
    if (cut < glow.w) {
      c.globalAlpha = 0.34
      c.drawImage(sheet, cut * k, 0, sheet.width - cut * k, sheet.height, x + cut, y, glow.w - cut, h)
      c.globalAlpha = 1
    }
  }
  // A thin line with a dark edge, to stay clear of the bright strands it crosses, and its year on the scale.
  function drawCursor(c, yr) {
    const k = overlay.width / w,
      x = Math.round(px(yr) * k) / k,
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
    // A year of the scale that it would touch gives way whole.
    c.fillStyle = paper
    for (let mark = Math.floor(yr / 50) * 50; mark <= yr + 50; mark += 50)
      if (Math.abs(px(mark) - at) < 42) c.fillRect(px(mark) - 19, h - 22, 38, 22)
    c.fillStyle = ink
    c.beginPath()
    c.roundRect(at - 20, h - 21, 40, 19, 5)
    c.fill()
    if (written !== yr + paper) {
      written = yr + paper
      pen.clearRect(0, 0, 44, 19)
      pen.fillStyle = paper
      pen.fillText(yr, 22, 14)
    }
    c.drawImage(slip, Math.round((at - 22) * k) / k, Math.round((h - 21) * k) / k, 44, 19)
  }
  // Writes to the page only what differs from the last frame. A label belongs to one person while it is shown.
  function showTag({ item, x, y, text, color, chosen }) {
    const id = item.personId
    let tag = tags.get(id)
    if (!tag) {
      tag = spare.pop()
      if (!tag) {
        tag = {}
        tag.node = button(tagLayer, "vx-tag", "", () => onOpen(tag.item, false))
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
    if (tag.text !== text) node.textContent = tag.text = text
    tag.item = item
  }
  function dropTags(shown) {
    for (const [id, tag] of tags) {
      if (shown.some((t) => t.item.personId === id)) continue
      tag.node.hidden = true
      tags.delete(id)
      spare.push(tag)
    }
  }
  // Which names are shown, and where. The people in the open event come first. A name already on
  // screen keeps its place, so names do not jump about while the years move. New ones fill the rest.
  function placeNames(cast, yr) {
    const thin = w < 580,
      limit = Math.min(s.labelCount, Math.max(4, Math.round(w / (thin ? 60 : 109)))),
      size = thin || low ? 12 : bound(w * 0.0128, 12, 16),
      // Under a finger each name answers over 44 px, so there they stand further apart.
      gap = coarse.matches ? 38 : thin ? 29 : 37,
      shown = []
    // Where the lives in the event meet the cursor. No name may cover these points.
    const points = cast.map((l) => {
      const pts = series.get(l.personId)
      return { x: px(yr), y: pts[yr - pts[0].year]?.py ?? 0 }
    })
    const clear = (p) =>
      !shown.some((t) => Math.abs(t.x - p.x) < (t.wid + p.wid) / 2 + 6 && Math.abs(t.y - p.y) < gap) &&
      !points.some((q) => Math.abs(q.x - p.x) < p.wid / 2 + 10 && Math.abs(q.y - p.y) < (thin ? 21 : 26))
    function spot(item, year, chosen) {
      const pts = series.get(item.personId)
      if (!pts?.length || pts[0].year > s.year) return null
      const row = pts[bound(year, pts[0].year, Math.min(pts.at(-1).year, s.year)) - pts[0].year]
      if (!row) return null
      const A = px(row.year),
        B = row.py,
        names2 = called(item.personId),
        text = thin ? names2.short : names2.full,
        wid = Math.min(w * 0.78, names.width(text, size) * 1.08 + 22),
        dir = item.branch < 2 ? -1 : 1,
        before = chosen && pinned.get(item.personId)
      let best = null
      for (const off of [0, 1, -1, 2, -2]) {
        for (const dy of low ? [0] : [38, 66, 96, 127, -38, -69, -99]) {
          const p = { x: bound(A + off * wid * 0.45, wid / 2 + 4, w - wid / 2 - 4), y: low ? 14 : bound(B + dir * dy, 19, h - 55), wid, off, dy }
          if ((!low && Math.abs(B - p.y) < 19) || !clear(p)) continue
          p.score =
            Math.abs(A - p.x) * 1.1 +
            Math.abs(B - p.y) +
            (dy < 0 ? 39 : 0) +
            (Math.abs(p.y - mid) < h * 0.26 ? 28 : 0) -
            (before && before.off === off && before.dy === dy ? 45 : 0)
          if (!best || p.score < best.score) best = p
        }
      }
      if (!best || (!chosen && best.score > 154)) return null
      return { ...best, item, text, A, B, year: row.year, color: lineColor(item, s.light), chosen }
    }
    for (const item of cast) {
      const t = spot(item, yr, true)
      if (!t) continue
      shown.push(t)
      // A family event leaves the name standing where it happened. Others only pass by.
      if (focused?.major || pinned.has(item.personId)) t.keep = focused?.major ? t : { ...pinned.get(item.personId), off: t.off, dy: t.dy }
    }
    const chosen = new Set(cast.map((l) => l.personId))
    for (const [id, t] of pinned) {
      if (t.year > s.year) pinned.delete(id)
      else if (!chosen.has(id) && shown.length < limit && clear(t)) shown.push(t)
    }
    for (const t of shown) if (t.keep) pinned.set(t.item.personId, { ...t.keep, item: t.item, chosen: false, keep: null })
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
      // Each stands in its own year. Only when there are hardly any may others crowd up to the cursor.
      for (const early of [false, true])
        for (const item of more) {
          if (shown.length >= (early ? 4 : limit) || pinned.size >= limit) break
          if (!item || chosen.has(item.personId) || pinned.has(item.personId) || item.born > s.year) continue
          const year = item.year ?? item.born + Math.round((item.died - item.born) * 0.36)
          if (year > s.year !== early) continue
          const t = spot(item, year, false)
          if (!t) continue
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
    // Everyone in the event who was alive, the selected person first.
    const life = (n) => byPerson.get(n)?.l
    const inEvent = focused ? [...new Set([s.id, focused.personId, ...focused.people])].filter((n) => n === focused.personId || focused.people.includes(n)) : []
    const cast = focused
      ? inEvent.map(life).filter((l) => l && l.born <= yr && l.died >= yr).slice(0, 6)
      : chosen && chosen.born <= yr
        ? [chosen]
        : []
    const who = cast[0] || null
    head.style.setProperty("--vx", lineColor(who || focused || (absent && s.person), s.light))
    describe(yr)
    const c = ctx2
    c.clearRect(0, 0, w, h)
    const night = !s.light
    if (s.year < maxYear) {
      c.fillStyle = night ? "#06070acc" : "#f9f8f5c4"
      c.fillRect(px(s.year), 0, w - px(s.year), h - 37)
    }
    lit = who && { id: who.personId, points: byPerson.get(who.personId).points }
    if (who) {
      const key = cast.map((l) => l.personId).join() + s.light
      if (glow?.key !== key) glow = { key, ...drawGlow(cast) }
      if (!held) stampGlow(c)
    }
    drawCursor(c, yr)
    const shown = placeNames(cast, yr)
    c.lineWidth = 1
    for (const t of shown) {
      c.strokeStyle = t.color
      c.beginPath()
      c.moveTo(t.A, t.B)
      c.lineTo(t.x, t.y)
      c.stroke()
      halo(c, t.A, t.B, t.chosen ? 23 : 10, t.color, 0.9)
      c.fillStyle = night ? "#fff" : t.color
      c.beginPath()
      c.arc(t.A, t.B, t.chosen ? 4 : 2.1, 0, Math.PI * 2)
      c.fill()
      if (t.chosen) {
        c.strokeStyle = night ? "#fff" : t.color
        c.beginPath()
        c.arc(t.A, t.B, 8, 0, Math.PI * 2)
        c.stroke()
      }
      showTag(t)
    }
    dropTags(shown)
    lights.update({ motion: s.motion, names: shown, id: held ? null : lit?.id })
  }
  function update(state) {
    s = { noun: "ancestor", nouns: "ancestors", glow: 1, labelCount: 15, light: false, branch: null, ...state }
    if (host.hidden) {
      lights.update({ motion: false, names: NONE, id: null })
      return void (fitted = false)
    }
    if (source !== s.lives) {
      source = s.lives
      stale = true
      fitted = false
      load(s.lives)
      setText(hint, s.livesNote || "")
      const lines = s.group && new Set(s.group.spots.map(s.lineOf))
      colorKey.querySelectorAll(".vx-line").forEach((d, i) => (d.hidden = !families[i] || (!!lines && !lines.has(i))))
      host.classList.toggle("vx-none", !valid.length)
    }
    // Reading a size makes the browser settle the page's layout, so it is read only when it may have
    // changed, and after the words around the graph are in place.
    const W = fitted ? w : area.clientWidth,
      H = fitted ? h : area.clientHeight
    if (!W || !H) return
    fitted = true
    events = s.events
    if (area._branch !== s.branch) {
      area._branch = s.branch
      colorKey.querySelectorAll(".vx-line").forEach((d, i) => d.setAttribute("aria-pressed", String(i === s.branch)))
    }
    if (stale || w !== W || h !== H || s.light !== area._day || s.glow !== area._glow) {
      w = W
      h = H
      area._day = s.light
      area._glow = s.glow
      offset = w < 560 ? 14 : 24
      dist = (w - offset * 2) / (maxYear - minYear)
      low = h < 262
      calm = bound(h / 340, 0.2, 1)
      // With little height the names stand in one row above the strands.
      mid = low ? 28 + (h - 63) * 0.5 : (h - 35) * 0.51
      amp = (low ? (h - 63) * 0.86 : (h - 36) * 0.748) / peak
      paint()
      stale = false
    }
    glance()
  }
  ruler.oninput = () => {
    onYear(+ruler.value)
  }
  // One finger moves the cursor. A second is ignored, and a touch the system takes back, for its own
  // swipe or a call, leaves the year as it was.
  let drag = null
  function seek(e) {
    const yr = bound(
      Math.round(minYear + (e.clientX - drag.left - offset) / dist),
      minYear,
      maxYear,
    )
    onYear(yr)
  }
  overlay.onpointerdown = (e) => {
    if (!e.isPrimary || drag) return
    drag = { id: e.pointerId, from: hold(), moved: e.pointerType !== "touch", left: area.getBoundingClientRect().left }
    overlay.setPointerCapture(e.pointerId)
    if (drag.moved) seek(e)
  }
  overlay.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return
    drag.moved = true
    seek(e)
  }
  overlay.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return
    if (!drag.moved) seek(e)
    drag = null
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
      line: lit?.points.length > 2 ? lit.points.map((p) => [box.left + px(p.year), box.top + p.py]) : null,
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
    // Out of sight, on a device with little memory: the drawings are given back and made again on return.
    rest() {
      if (!host.hidden || !w) return
      w = h = 0
      stale = true
      fitted = false
      glow = null
      release(display, overlay)
      lights.rest()
    },
    destroy() {
      lights.destroy()
      resize.disconnect()
      names.destroy()
      host.replaceChildren()
    },
  }
}
