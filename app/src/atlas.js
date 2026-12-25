import { button, controls, el, halo, openContext, bound, wrap, lineColor, surface2d, release, setText, reducedMotion, dashOf } from "./shared.js"
import { zoomPad } from "./gestures.js"
import { clock, shine } from "./pulse.js"
import { globeSurface, worldMask, borderArcs, areaLabels } from "./globe.js"
import { globeStart, home } from "./settings.js"
import { AREA, explain, mark } from "./certain.js"

const deg = Math.PI / 180
const SCOPES = [
  ["ocean", "Crossings"],
  ["land", home.inside],
  ["all", "All"],
]
const KEY = [
  ["known", "Documented"],
  ["area", "Area only"],
  ["likely", "Not proven"],
]
const MEANS = [
  ["known", "Documented place", "A record names it."],
  ["area", "Documented area", "A record names only the county or region. " + AREA],
  ["likely", "Not proven", "Likely, disputed, or from the shared tree alone."],
  ["line", "Solid line", "A record documents the crossing."],
  ["dash", "Broken line", "Drawn between two life events. No record documents the crossing or move."],
]
// The shapes of the land, worked out in short steps while nothing else is going on.
// take() finishes whatever is left at once.
export function readyLand(world, states) {
  const work = steps(world, states)
  let done = null
  const step = () => {
    const { value, done: end } = work.next()
    if (end) done = value
  }
  const wait = window.requestIdleCallback || ((go) => setTimeout(() => go({ timeRemaining: () => 0 }), 40))
  const some = (left) => {
    const from = performance.now()
    do if (!done) step()
    while (!done && left.timeRemaining() > 4 && performance.now() - from < 6)
    if (!done) wait(some)
  }
  wait(some)
  return {
    take() {
      while (!done) step()
      // The map image is let go once the graphics chip has it. After the system takes the chip's
      // copy away, as iPhones do to apps in the background, it is drawn again.
      if (done.mask.width < 2) {
        const again = worldMask(world)
        let r
        do r = again.next()
        while (!r.done)
        done = { ...done, mask: r.value }
      }
      return done
    },
  }
}
function* steps(world, states) {
  const inland = states ? yield* borderArcs(states, "states") : []
  const lines = [
    { arcs: yield* borderArcs(world, "countries"), width: 0.9, alpha: 0.4, from: 2.8, over: 0.5 },
    { arcs: inland.filter((a) => a.shared), width: 0.9, alpha: 0.62, from: 1.35, over: 1.6 },
    { arcs: inland.filter((a) => !a.shared), width: 0.8, alpha: 0.45, from: 1.35, over: 1.6 },
  ].filter((l) => l.arcs.length)
  const areas = states ? areaLabels(states, "states") : []
  yield
  return { lines, areas, mask: yield* worldMask(world) }
}
// Geographic endpoints are projected through the same camera as the land mask.
// Three layers: the globe with its borders and a still layer of names and routes, both redrawn only
// when something changes, and a live layer for the lights. Those travel the routes and breathe in
// the places for as long as the map is on screen, unless motion is turned off.
//
// calm    0 shows every journey alike, 1 leaves the chosen one lit and lets the rest recede
// wide    the visitor asked for the whole globe, so the chosen journey steps back among the others
// placed  where each label sits beside its mark. It is worked out for the view a camera move will
//         end in, before the move starts, so labels keep their place while the globe turns.
export function mountAtlas(host, { THREE, land, onSelect, onOpen, onPlace, onScope, onFull, onBrowse, recordOf, onRecord, onLost }) {
  const globe = el(host, "canvas", "vx-globe")
  globe.setAttribute("role", "img")
  globe.setAttribute("aria-label", "Globe of family journeys. Drag to turn it, pinch or scroll to zoom.")
  const still = el(host, "canvas", "vx-sky")
  const overlay = el(host, "canvas", "vx-sky")
  still.setAttribute("aria-hidden", "true")
  overlay.setAttribute("aria-hidden", "true")
  const labels = el(host, "div", "vx-pins")
  const scopes = el(host, "div", "vx-scope")
  scopes.setAttribute("role", "group")
  scopes.setAttribute("aria-label", "Which journeys to show")
  const scopeButtons = SCOPES.map(([key, text]) => {
    const b = button(scopes, "", text, () => onScope(key), text)
    b.dataset.scope = key
    el(b, "small", "")
    return b
  })
  const info = openContext(host, "Open traveler", () => (active || own) && onOpen(active || waiting, lead()))
  info.sub.remove()
  const ends = el(info.box, "div", "vx-ends")
  const endRows = ["from", "to"].map((side) => {
    const b = button(ends, "vx-end", "", () => told() && toggleTip(b, told()[side]))
    b._end = () => told()?.[side]
    return b
  })
  const party = el(info.box, "div", "vx-party")
  const fine = el(info.box, "div", "vx-fine")
  const way = button(info.box, "vx-jump vx-way", "", null, "")
  way.hidden = true
  const see = button(ends, "vx-jump vx-way vx-see", "", () => onRecord(recordOf(active)), "")
  const arrows = controls(host, "journey", step)
  const place = el(arrows.group, "span", "vx-place-count")
  arrows.group.insertBefore(place, arrows.next)
  const zoom = el(host, "div", "vx-buttons vx-magnify")
  button(zoom, "vx-minus", "Zoom out on map", () => scale(0.62), "−")
  button(zoom, "vx-plus", "Zoom in on map", () => scale(1.62), "+")
  button(zoom, "vx-center", "Show the whole globe", reset, "◎")
  el(host, "small", "vx-credit", "Natural Earth · World Atlas 2.0.2 · US Atlas")
  // What the marks mean, and a place to say why one of them is uncertain.
  const legend = button(host, "vx-legend", "What the marks on the map mean", () => toggleTip(legend, "key"))
  for (const [kind, word] of KEY) mark(legend, kind).after(word)
  const tip = el(host, "div", "vx-tip")
  tip.id = "vx-tip"
  tip.setAttribute("role", "tooltip")
  tip.hidden = true
  const pins = new Map()
  const { lines, areas, mask } = land.take()
  let onscreen = true,
    journeys = [],
    lastFocus,
    scene,
    g,
    b2,
    w,
    h,
    x,
    y,
    r = 1,
    s,
    subset = [],
    drawn = [],
    active,
    waiting = null, // the selected person's journey, when the year hides it
    own = false, // the frame is about the selected person, with or without a journey
    raf = 0,
    last = 0,
    glowing = 0, // how far the lights have come up, 0 to 1
    runFrom = 0, // where in its round the runner was when the chosen route was complete
    beacons = [], // the marks that breathe
    dirty = true,
    moving = null,
    chosen = false,
    wide = false,
    calm = 0,
    bloom = 1,
    framed = false, // the camera still stands where the last journey put it
    planned = false,
    planAt = 0,
    wheelAt = -1e4,
    revealAt = -1e4,
    related = new Set(),
    inDrawn = new Set(),
    fading = false,
    fresh = true, // nothing has been drawn yet, so nothing fades in
    bare = false, // a passage is bringing the chosen route in, so it is left out until it lands
    stale = false, // the view moved since names and lines were chosen
    risen = 1, // how far the route on show has taken over from the one before it
    ebbing = null, // that one
    drawnTo = -1 // how much of the chosen route the still layer shows
  let placed = []
  const strokes = [0, 0, 0, 0]
  const strength = new Map() // how far each journey on the globe has faded in
  const REVEAL = 950
  const fingers = new Map()
  let grab = null,
    coast = null // the turn that runs on after a flick, in radians a millisecond
  const defaultCam = { lon: globeStart.lon * deg, lat: globeStart.lat * deg, zoom: 1 }
  const cam = { ...defaultCam }
  const time = clock()
  const allowedMotion = () => s?.motion && !reducedMotion.matches
  const small = () => w < 580
  const base = () => Math.min(w * 0.474, h * 0.854)
  // At arm's length the globe sits low in the frame. Close up, its middle is the frame's middle.
  const drop = (z) => (small() || h > w ? base() * 0.2 : base() * 0.475) * (1 - bound((z - 1) / 1.6, 0, 1))
  const middle = () => (small() ? h * 0.41 : h * 0.5)
  let sinLat = 0,
    cosLat = 1,
    sinLon = 0,
    cosLon = 1
  function aim() {
    sinLat = Math.sin(cam.lat)
    cosLat = Math.cos(cam.lat)
    sinLon = Math.sin(cam.lon)
    cosLon = Math.cos(cam.lon)
  }
  const vector = (xy) => {
    const c = Math.cos(xy[1] * deg)
    return [c * Math.sin(xy[0] * deg), Math.sin(xy[1] * deg), c * Math.cos(xy[0] * deg)]
  }
  // Leaves the answer in px, py and pz, because this runs for every point of every frame.
  let px = 0,
    py = 0,
    pz = 0
  function look(v) {
    const q = v[0] * sinLon + v[2] * cosLon
    px = x + r * (v[0] * cosLon - v[2] * sinLon)
    py = y - r * (v[1] * cosLat - q * sinLat)
    pz = v[1] * sinLat + q * cosLat
  }
  const project = (loc) => look((loc.v ??= vector(loc.xy)))
  // Runs something as if the camera stood at another view.
  function within(view, run) {
    const was = { ...cam }
    Object.assign(cam, view)
    stand()
    const out = run()
    Object.assign(cam, was)
    stand()
    return out
  }
  function stand() {
    aim()
    r = base() * cam.zoom
    x = w * 0.505
    y = middle() + drop(cam.zoom)
  }
  function reset() {
    wide = true
    framed = false
    fly(s.scope === "land" && !(cam.zoom > 1.01 && Math.abs(cam.zoom - homeView().zoom) < 0.02) ? homeView() : defaultCam)
  }
  // Moves inside the home country are short, so that view starts close to it.
  const homeView = () => {
    const zoom = bound((Math.min(w, h * 1.25) * 0.9) / (home.view.span * base()), 1, 6)
    return { lon: home.view.lon * deg, lat: home.view.lat * deg - Math.asin(bound((small() ? 0.02 * h : 0.05 * h) / (base() * zoom), 0, 0.5)), zoom }
  }
  function overview() {
    framed = false
    fly(homeView())
  }
  function scale(k) {
    framed = false
    fly({ ...cam, zoom: bound(cam.zoom * k, 0.72, 34) }, 420)
  }
  const facing = (c) => [Math.cos(c.lat) * Math.sin(c.lon), Math.sin(c.lat), Math.cos(c.lat) * Math.cos(c.lon)]
  // The camera follows the great circle, which is the short way round. When two close views lie far
  // apart it draws back in the middle, so the globe never rushes past.
  function fly(end, ms) {
    if (fingers.size || !w) return
    coast = null
    const a = facing(cam),
      b = facing(end),
      far = Math.acos(bound(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1))
    const screens = (far * base() * Math.min(cam.zoom, end.zoom)) / Math.min(w, h)
    const back = Math.max(0, Math.min(Math.log(Math.max(1, screens / 0.9)), Math.log(Math.sqrt(cam.zoom * end.zoom))))
    ms ??= bound(480 + 430 * screens + 170 * Math.abs(Math.log2(end.zoom / cam.zoom)), 480, 1500)
    moving = { start: performance.now(), ms, from: { ...cam }, end: { lon: end.lon, lat: end.lat, zoom: end.zoom }, a, b, far, back, soon: !!moving }
    if (!allowedMotion() || !ms) arrive()
    changed()
    if (tipFor && !endRows.includes(tipFor)) closeTip()
    queue()
  }
  function arrive() {
    if (moving) Object.assign(cam, moving.end)
    moving = null
    dirty = true
  }
  function travel(now) {
    const t = bound((now - moving.start) / moving.ms, 0, 1)
    if (t === 1) return arrive()
    // A move that takes over from another starts at speed.
    const k = moving.soon ? 1 - (1 - t) ** 3 : t * t * (3 - 2 * t),
      { a, b, far, from, end, back } = moving
    if (far > 1e-4) {
      const p = Math.sin((1 - k) * far) / Math.sin(far),
        q = Math.sin(k * far) / Math.sin(far)
      cam.lat = Math.asin(bound(a[1] * p + b[1] * q, -1, 1))
      cam.lon = Math.atan2(a[0] * p + b[0] * q, a[2] * p + b[2] * q)
    }
    cam.zoom = from.zoom * (end.zoom / from.zoom) ** k * Math.exp(-back * 4 * k * (1 - k))
    dirty = true
  }
  // The clear parts of the frame: above the words, and beside them where there is room.
  function clearings(slim) {
    const right = w - (small() ? 14 : 74)
    const above = [small() ? 14 : 24, foot.top, right, Math.max(foot.top + 130, foot.y - 14)]
    // A phone held sideways has room only beside the words. The globe itself stands in the middle, and
    // turning it moves a place only so far to the side before it reaches the edge.
    if (h < 320 && foot.y < h - 20) {
      const left = foot.right + 6
      return [
        [left, foot.top, Math.max(left + 200, Math.min(right, 2 * (w * 0.505 + base() * 0.24) - left)), h - 40],
        [left * 0.6, foot.top, right, h - 40],
        ...(slim ? [[24, foot.top, right, h - 40]] : []), // the last resort
      ]
    }
    return small() || foot.right > w * 0.55 ? [above] : [above, [foot.right + 10, 24, right, h - (h < 320 ? 54 : 104)]]
  }
  // How much of the frame a journey takes, with room for the names of its two ends.
  const reach = [0, 0, 0, 0]
  function extent(j, slim) {
    const q = shape(j)
    if (!q || q.deep < 0.1) return null
    const [L, R] = q.X < q.E ? [j.from, j.to] : [j.to, j.from]
    const room = (loc) => (small() || slim ? 20 : h < 320 ? 56 : Math.min(250, loc.label.length * 8 + 62))
    const top = Math.min(q.Y, q.F, (q.Y + q.F + 2 * q.cy) / 4),
      air = slim ? 16 : small() ? 50 : 34
    reach[0] = Math.min(q.X, q.E) - room(L)
    reach[1] = top - air
    reach[2] = Math.max(q.X, q.E) + room(R)
    reach[3] = Math.max(q.Y, q.F) + air
    return q
  }
  const fitsIn = (c) => reach[0] >= c[0] - 1 && reach[1] >= c[1] - 1 && reach[2] <= c[2] + 1 && reach[3] <= c[3] + 1
  // The closest view that holds both ends, the curve and the two names inside a clear part.
  function frameFor(j, slim) {
    const a = (j.from.v ??= vector(j.from.xy)),
      b = (j.to.v ??= vector(j.to.xy)),
      m = [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
      size = Math.hypot(...m) || 1,
      lat = Math.asin(m[1] / size),
      lon = Math.atan2(m[0], m[2])
    const most = small() ? w * 0.66 : Math.min(w * 0.5, h * 0.95)
    let best = null
    for (const c of clearings(slim)) {
      const at = (zoom) => {
        const view = { lon, lat, zoom }
        let X = (c[0] + c[2]) / 2,
          Y = (c[1] + c[3]) / 2,
          ok = false
        for (let i = 0; i < (h < 320 ? 12 : 4); i++) {
          // Turn the globe so the middle of the journey stands at X, Y.
          const R = base() * zoom,
            dx = bound((X - w * 0.505) / R, -0.75, 0.75),
            dy = bound((middle() + drop(zoom) - Y) / R, -0.75, 0.75)
          const side = Math.asin(bound(dx / Math.cos(lat), -0.9, 0.9)),
            q = Math.cos(lat) * Math.cos(side),
            up = Math.sin(lat)
          view.lon = lon - side
          view.lat = bound(Math.atan2(up, q) - Math.asin(bound(dy / Math.hypot(up, q), -0.95, 0.95)), -1.45, 1.45)
          const shown = within(view, () => {
            const e = extent(j, slim)
            ok = !!e && fitsIn(c) && e.length <= most
            return !!e
          })
          if (!shown) return null
          X += (c[0] + c[2] - reach[0] - reach[2]) / 2
          Y += (c[1] + c[3] - reach[1] - reach[3]) / 2
        }
        return { view, ok }
      }
      let lo = Math.log(0.72),
        hi = Math.log(24),
        got = null,
        held = false // it all fits at some zoom
      for (let i = 0; i < 11; i++) {
        const mid = i ? (lo + hi) / 2 : lo,
          tried = at(Math.exp(mid))
        if (tried?.ok) {
          held = true
          got = tried.view
          lo = mid
        } else if (!i) {
          got = tried?.view
          break
        } else hi = mid
      }
      if (got && (!best || got.zoom > best.zoom * 1.12)) best = got
      if (h < 320 && held) return got // beside the words is best; the wider room is for what does not fit there
    }
    // Better a little less room around the names than a globe pushed far away.
    // On a phone held sideways the words stand beside it, and there the names need their room.
    if (!slim && (!best || best.zoom < (h < 320 ? 0.74 : 1))) {
      const tight = frameFor(j, true)
      if (!best || tight.zoom >= best.zoom) best = tight
    }
    return best || { lon, lat, zoom: 1 }
  }
  function focus(j, ms) {
    if (!w) return
    const view = frameFor(j)
    framed = true
    // A journey that already stands clear and large enough needs no camera move.
    if (ms !== 0) {
      const now = moving?.end || cam
      const good = now.zoom > view.zoom * 0.62 && now.zoom < view.zoom * 1.25 && within(now, () => !!extent(j) && clearings().some(fitsIn))
      if (good) {
        changed()
        return queue()
      }
    }
    fly(view, ms)
  }
  function pick(j) {
    const again = j === active && chosen
    wide = false
    if (again) {
      begin(performance.now())
      focus(j)
    }
    onSelect(j)
  }
  // Something other than a turning globe changed: labels and lines have to be chosen anew.
  function changed() {
    dirty = true
    planned = false
  }
  // The chosen route draws itself from its first place to its last, and lights follow it for a while.
  function begin(now) {
    revealAt = now + (moving ? moving.ms * 0.4 : 80)
  }
  function step(dir) {
    if (!subset.length) return
    const at = subset.indexOf(active)
    pick(subset[at < 0 ? (dir > 0 ? 0 : subset.length - 1) : wrap(at + dir, subset.length)])
  }
  // One explanation shows at a time: on hover, on keyboard focus, or until the next touch.
  let tipFor = null,
    held = false
  function openTip(anchor, about, at) {
    if (!about) return
    tip.replaceChildren()
    if (about === "key")
      for (const [kind, name, means] of MEANS) {
        const row = el(tip, "p", "vx-tip-row")
        mark(row, kind)
        const t = el(row, "span", "")
        el(t, "strong", "", name)
        t.append(" " + means)
      }
    if (about === "key") el(tip, "p", "", "The curves only join two places. They do not show the way anyone traveled.")
    else {
      const e = explain(about)
      const head = el(tip, "strong", "", e.title)
      head.style.setProperty("--vx", lineColor(told(), s.light))
      el(tip, "small", "", [about.what, e.word].filter(Boolean).join("  ·  "))
      for (const line of e.lines) el(tip, "p", "", line)
      // Where the words about the trip have no room of their own, they come with its last place.
      const trip = told()
      if (trip && about === trip.to && !fine.offsetParent && !e.lines.includes(trip.route.text)) el(tip, "p", "", trip.route.text)
    }
    tip.hidden = false
    if (tipFor !== anchor) tipFor?.removeAttribute?.("aria-describedby")
    tipFor = anchor
    anchor.setAttribute?.("aria-describedby", tip.id)
    const box = host.getBoundingClientRect(),
      a = at ? { left: box.left + at[0] - 8, right: box.left + at[0] + 8, top: box.top + at[1] - 8, bottom: box.top + at[1] + 8 } : anchor.getBoundingClientRect(),
      tw = tip.offsetWidth,
      th = tip.offsetHeight
    const above = a.top - box.top - th - 9,
      below = a.bottom - box.top + 9
    let top = above > 6 ? above : below + th < h - 6 ? below : bound(above, 6, Math.max(6, h - th - 6)),
      left = bound(a.left - box.left, 8, Math.max(8, w - tw - 8))
    if (small() && about !== "key") [left, top] = clearing(a, box, left, top, tw, th)
    tip.style.transform = "translate(" + Math.round(left) + "px," + Math.round(top) + "px)"
  }
  // On a phone an explanation is as wide as the map. It goes where it hides least of what it is
  // about: what was pressed, the two ends of the journey, and the words above and below.
  function clearing(a, box, left, top, tw, th) {
    const q = active && shape(active),
      keep = [[a, 40]]
    if (q) for (const [u, v] of [[q.X, q.Y], [q.E, q.F]]) keep.push([{ left: box.left + u - 15, right: box.left + u + 15, top: box.top + v - 15, bottom: box.top + v + 15 }, 40])
    for (const n of labels.querySelectorAll(".vx-chosen")) keep.push([n.getBoundingClientRect(), 9])
    for (const n of [info.eyebrow, info.name, ...endRows]) keep.push([n.getBoundingClientRect(), 14])
    keep.push([info.box.getBoundingClientRect(), 1], [legend.getBoundingClientRect(), 3])
    let best = null
    for (const x of [left, 8, w - tw - 8])
      for (let y = 6; y <= Math.max(6, h - th - 6); y += 6) {
        const l = box.left + x,
          t = box.top + y
        let cost = Math.abs(y - top) * 0.004
        for (const [r, weight] of keep) {
          const wide = Math.min(l + tw, r.right) - Math.max(l, r.left),
            tall = Math.min(t + th, r.bottom) - Math.max(t, r.top)
          // Any overlap counts, and the more of a thing is hidden the worse.
          if (wide > 0 && tall > 0) cost += weight * (0.4 + (0.6 * wide * tall) / ((r.right - r.left) * (r.bottom - r.top)))
        }
        if (!best || cost < best[2]) best = [x, y, cost]
      }
    return best
  }
  function closeTip() {
    if (!tipFor) return
    tipFor.removeAttribute?.("aria-describedby")
    if (tipFor.getAttribute?.("aria-expanded")) tipFor.setAttribute("aria-expanded", "false")
    tipFor = null
    held = false
    tip.hidden = true
  }
  function toggleTip(anchor, about) {
    if (held && tipFor === anchor) return closeTip()
    closeTip()
    openTip(anchor, about)
    held = true
    anchor.setAttribute("aria-expanded", "true")
  }
  function tells(node, about) {
    node.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && !held && openTip(node, about()))
    node.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && !held && closeTip())
    node.addEventListener("focus", () => node.matches(":focus-visible") && !held && openTip(node, about()))
    node.addEventListener("blur", closeTip)
  }
  endRows.forEach((b) => (b.setAttribute("aria-expanded", "false"), tells(b, b._end)))
  legend.setAttribute("aria-expanded", "false")
  legend.addEventListener("blur", closeTip)
  const away = (e) => held && !tipFor?.contains?.(e.target) && closeTip()
  document.addEventListener("pointerdown", away, true)
  host.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !tipFor) return
    e.stopPropagation()
    closeTip()
  })
  // Each traveler has events and certainty of their own, so the journey on show takes the side of
  // the person it is about, and goes back to the lead traveler's when another is on show.
  let turned = null
  function takeSides() {
    const j = told()
    if (turned && turned !== j) turned.tell(turned.personId)
    turned = j || null
    j?.tell(lead())
  }
  // j.party names each person once, even someone two lines lead back to.
  const others = (j) => j.party.filter((n) => n !== lead() && !s.places?.includes(n))
  const gap = () => (small() ? " line  /  " : " line    /    ")
  // The journey the words are about: the one shown, or the selected person's own while it waits.
  const told = () => active || waiting
  // A journey shared by several people is told from the selected one's side.
  const lead = () => {
    const j = told()
    return !j || j === s.journey || j.people.includes(s.id) ? s.id : j.personId
  }
  // The line, how the trip is known and by whose account. A phone on its side leaves out the first.
  function sayHow(j) {
    info.eyebrow.replaceChildren()
    const words = el(info.eyebrow, "span", "vx-how")
    if (j.family) el(words, "span", "vx-of", j.family + gap())
    words.append(j.route.title)
    if (j.route.by) el(words, "span", "vx-by", ", by " + j.route.by)
  }
  // No journey is shown as chosen. Say why, and offer the way on.
  function standIn() {
    const j = waiting,
      name = s.nameOf(s.id),
      next = journeys.find(fits)
    info.name.disabled = !own
    info.box.style.setProperty("--vx", j ? lineColor(j, s.light) : "var(--muted)")
    if (j) sayHow(j)
    else setText(info.eyebrow, own ? "Selected person" : "Journeys")
    setText(info.name, own ? name : subset.length ? "All journeys" : "No journeys here yet")
    info.name.setAttribute("aria-label", own ? "Open " + name : info.name.textContent)
    party.textContent = j
      ? ""
      : own
        ? s.members && !s.places.some((n) => s.members.has(n))
          ? s.outside || "Not among the people shown now."
          : "No journey is mapped for this person."
        : subset.length
          ? "Choose one on the globe, or step through them."
          : next
            ? "First journey by " + next.year
            : ""
    setText(fine, j ? "Dated by an event in " + j.as(s.id).year + ", so it is hidden while the year is " + s.year + "." : "")
    if (j) offer("Show full journey", () => onFull(j))
    else if (own) offer("Browse all journeys", () => onBrowse(true))
    else if (s.browsing) offer("Back to " + name, () => onBrowse(false))
    else offer()
    arrows.group.hidden = subset.length < 1
    setText(place, String(subset.length))
  }
  function offer(text, go) {
    way.hidden = !text
    way.onclick = go || null
    setText(way, text || "")
    way.setAttribute("aria-label", text || "")
  }
  function updateInfo() {
    const proof = active && !s.playing && recordOf(active)
    see.hidden = !proof
    if (proof) {
      setText(see, "See the " + proof.year + " record")
      see.setAttribute("aria-label", see.textContent + ": " + proof.title)
    }
    endRows.forEach((row, i) => {
      const end = told()?.[i ? "to" : "from"]
      row.hidden = !end
      row.replaceChildren()
      if (!end) return
      mark(row, end.mark, end.approx)
      const t = el(row, "span", "")
      el(t, "strong", "", end.title)
      el(t, "small", "", end.what)
      row.setAttribute("aria-label", end.title + ". " + end.what + ". " + end.sure.word + ". Why?")
    })
    party.replaceChildren()
    if (!active) return standIn()
    if (s.full && s.later && !s.playing) offer("Back to " + s.year, () => onFull(null))
    else offer()
    info.name.disabled = false
    info.box.style.setProperty("--vx", lineColor(active, s.light))
    sayHow(active)
    const who = active === s.journey || lead() !== active.personId ? s.nameOf(lead()) : active.name
    setText(info.name, who)
    info.name.setAttribute("aria-label", "Open " + who)
    const more = others(active)
    if (more.length) {
      el(party, "span", "", "With")
      for (const n of more.slice(0, 3)) button(party, "", "Open " + s.nameOf(n), () => onOpen(active, n), s.nameOf(n))
      if (more.length > 3) el(party, "span", "", "and " + (more.length - 3) + " more")
    }
    const vague = [active.from, active.to].filter((l) => l.approx).map((l) => l.short)
    const bits = [active.route.text]
    if (s.full && s.later && !s.playing) bits.unshift("Shown in full. The year is still " + s.year + ".")
    if (vague.length)
      bits.push(
        (vague.length > 1 ? "Pins for " + vague.join(" and ") + " mark" : "The pin for " + vague[0] + " marks") +
          " the middle of the county or region.",
      )
    if (!active.as(lead()).solid) bits.push("From the shared tree only.")
    setText(fine, bits.join(" "))
    arrows.group.hidden = subset.length < 2
    setText(place, subset.indexOf(active) + 1 + " / " + subset.length)
  }
  // The curve is schematic: it joins two known places and is not a surveyed route.
  // Each journey keeps one shape object, written over at every call.
  function shape(j) {
    project(j.from)
    const X = px,
      Y = py,
      Z = pz
    project(j.to)
    const deep = Math.min(Z, pz)
    if (deep < 0.02) return null
    const q = (j.q ??= { X: 0, Y: 0, E: 0, F: 0, cx: 0, cy: 0, length: 0, deep: 0, inside: false, a: 0, b: 1, before: 0 }),
      dx = X - px,
      dy = Y - py
    q.X = X
    q.Y = Y
    q.E = px
    q.F = py
    q.deep = deep
    q.length = Math.sqrt(dx * dx + dy * dy)
    q.cx = (X + px) / 2 + (j.slant ?? 0) * q.length
    q.cy = (Y + py) / 2 - Math.min(0.42 * q.length, h * 0.36) * (j.bend ?? 0.75)
    q.inside = Math.max(X, px) > -40 && Math.min(X, px) < w + 40 && Math.max(Y, py) > -40 && Math.min(Y, py, q.cy) < h + 40
    return q
  }
  // A point along the curve, left in px and py.
  function along(q, t, off = 0) {
    const u = 1 - t,
      m = u * t * 2
    px = u * u * q.X + m * q.cx + t * t * q.E
    py = u * u * q.Y + m * (q.cy + off) + t * t * q.F
  }
  // Close up, most of a long journey runs outside the frame. Only the stretch that can be seen is
  // worth drawing: a broken line would otherwise be cut into thousands of dashes nobody sees.
  // Leaves the two ends of that stretch in q.a and q.b. a is 1 when all of it is out of sight.
  function trim(q) {
    q.a = 0
    q.b = 1
    if (q.length < 1.3 * Math.max(w, h)) return
    const n = 64
    let first = -1,
      last = -1
    for (let i = 0; i <= n; i++) {
      along(q, i / n)
      const x0 = px,
        y0 = py
      along(q, Math.min(1, (i + 1) / n))
      if (Math.max(x0, px) > -60 && Math.min(x0, px) < w + 60 && Math.max(y0, py) > -60 && Math.min(y0, py) < h + 60) {
        if (first < 0) first = i
        last = i + 1
      }
    }
    q.a = first < 0 ? 1 : first / n
    q.b = Math.min(1, last / n)
    // How far along the line the stretch begins, so its dashes fall where they always did.
    q.before = 0
    if (q.a > 0 && q.a < 1) {
      const ax = q.cx - q.X,
        ay = q.cy - q.Y,
        bx = q.E - q.cx - ax,
        by = q.F - q.cy - ay,
        speed = (t) => 2 * Math.hypot(ax + bx * t, ay + by * t),
        m = 2 * Math.ceil(q.a * 32)
      for (let i = 0; i <= m; i++) q.before += speed((q.a * i) / m) * (i === 0 || i === m ? 1 : i % 2 ? 4 : 2)
      q.before *= q.a / m / 3
    }
  }
  // to < 1 draws only the first part of the curve. dash is a pattern, for a broken line.
  function curve(c, q, k, width, opacity, color, to = 1, dash) {
    const a = q.a,
      b = Math.min(to, q.b)
    if (a >= b) return
    along(q, a, k)
    const x0 = px,
      y0 = py
    along(q, b, k)
    c.beginPath()
    c.moveTo(x0, y0)
    const u = (1 - a) * (1 - b),
      v = a * (1 - b) + b * (1 - a),
      e = a * b
    c.quadraticCurveTo(u * q.X + v * q.cx + e * q.E, u * q.Y + v * (q.cy + k) + e * q.F, px, py)
    if (dash) {
      c.setLineDash(dash)
      c.lineDashOffset = a > 0 ? q.before % (dash[0] + dash[1]) : 0
    }
    c.lineWidth = width
    c.globalAlpha = opacity
    c.strokeStyle = color
    c.stroke()
    if (dash) {
      c.setLineDash(SOLID)
      c.lineDashOffset = 0
    }
  }
  const SOLID = []
  const documented = (j) => j.route.state === "documented"
  // Filled: a record names the place. Filled in a broken ring: a record names the area.
  // Hollow: not proven. A hollow mark in a broken ring is an unproven area.
  function spot(c, u, v, kind, wide, tone, k, a = 1) {
    const paper = s.light ? "#f7f9fc" : "#0a1220"
    c.save()
    c.globalCompositeOperation = "source-over"
    c.globalAlpha = a
    c.setLineDash(SOLID)
    if (kind === "area" || wide) {
      c.beginPath()
      c.arc(u, v, 11.5 * k, 0, Math.PI * 2)
      c.globalAlpha = 0.16 * a
      c.fillStyle = tone
      c.fill()
      c.globalAlpha = 0.95 * a
      c.setLineDash([3.1 * k, 2.4 * k])
      c.lineWidth = Math.max(1, 1.3 * k)
      c.strokeStyle = tone
      c.stroke()
      c.setLineDash(SOLID)
      c.globalAlpha = a
    }
    c.beginPath()
    c.arc(u, v, (kind === "known" ? 5.4 : kind === "area" ? 3.4 : 5.6) * k, 0, Math.PI * 2)
    c.fillStyle = kind === "likely" ? paper : s.light ? tone : "#fff"
    c.fill()
    c.lineWidth = Math.max(1.2, (kind === "likely" ? 2.5 : 2) * k)
    c.strokeStyle = tone
    c.stroke()
    c.restore()
  }
  const lit = new Map()
  const firmness = { known: 3, area: 2, likely: 1 }
  function light(u, v, end, j, power) {
    const key = Math.round(u / 7) * 8192 + Math.round(v / 7),
      had = lit.get(key)
    if (!had || firmness[end.mark] > firmness[had.end.mark]) lit.set(key, { u, v, end, j, power: Math.max(power, had?.power || 0) })
  }
  // calm, eased at both ends
  const settle = () => calm * calm * (3 - 2 * calm)
  function marks(c) {
    const near = active && shape(active),
      k = settle(),
      glow = bloom * (1 - k)
    beacons.length = 0
    for (const { u, v, end, j, power } of lit.values()) {
      if (near && Math.min(Math.hypot(u - near.X, v - near.Y), Math.hypot(u - near.E, v - near.F)) < 9 + 12 * k) continue
      const tone = lineColor(j, s.light)
      if (glow > 0.03) halo(c, u, v, 11, tone, 0.6 * power * glow)
      beacons.push({ u, v, tone, power: power * (1 - k), phase: u * 0.021 + v * 0.013 })
      spot(c, u, v, end.mark, false, tone, (j.solid ? 0.62 : 0.5) * (1 - 0.2 * k), 1 - k * (related.has(j) ? 0.35 : 0.68))
    }
  }
  function quiet(c, j, shown) {
    const q = shape(j)
    if (!q || !q.inside || q.length < 9) return
    trim(q)
    const k = settle(),
      glow = bloom * (1 - k)
    const tone = lineColor(j, s.light),
      power =
        shown *
        Math.min(1, q.deep * 9) *
        (chosen && cam.zoom > 2.4 ? 0.5 + 0.35 * k : 1) *
        (j.solid ? 0.8 : 0.34) *
        (s.light ? 1 : 0.95) *
        (1 - k * (related.has(j) ? 0.4 : 0.78))
    if (glow > 0.03) {
      curve(c, q, 0, 15, 0.05 * power * glow, tone)
      curve(c, q, 0, 6, 0.13 * power * glow, tone)
      const fan = Math.min(1, q.length / 120)
      for (let i = -4; i < 5; i += 2) if (i) curve(c, q, i * fan, 0.5, 0.3 * power * glow, tone)
    }
    curve(c, q, 0, (j.solid ? 1.4 : 0.9) * (1 - 0.25 * k), 0.8 * power, tone, 1, documented(j) ? null : FAINT)
    light(q.X, q.Y, j.from, j, shown)
    light(q.E, q.F, j.to, j, shown)
  }
  const FAINT = [7, 4],
    BROKEN = [11, 7]
  // Fades a light in after it sets off and out before it arrives, so its round has no seam.
  const onItsWay = (t) => Math.min(1, t * 9, (1 - t) * 9)
  function spark(j, power) {
    const q = shape(j)
    if (!q || !q.inside || q.length < 46) return
    const t = time.turns(0.105, 0.17 + (j.phase ?? 0)),
      tone = lineColor(j, s.light)
    power *= onItsWay(t)
    along(q, t)
    const u = px,
      v = py
    g.beginPath()
    g.moveTo(u, v)
    for (let k = 1; k <= 7 && t - k * 0.016 > 0; k++) {
      along(q, t - k * 0.016)
      g.lineTo(px, py)
    }
    g.lineWidth = 1.7
    g.globalAlpha = 0.62 * power
    g.strokeStyle = s.light ? tone : "#e4ffff"
    g.stroke()
    shine(g, u, v, 11, tone, 0.95 * power)
  }
  // The places breathe, each in its own time.
  function breathe(power) {
    for (let i = 0; i < beacons.length; i++) {
      const b = beacons[i],
        a = (0.5 + 0.5 * Math.sin(time.t * 0.9 + b.phase)) * b.power * power
      if (a > 0.02) shine(g, b.u, b.v, 15, b.tone, 0.5 * a)
    }
  }
  const routePower = (q) => (s.light ? 0.88 : 1) * Math.min(1, q.deep * 9) * (s.playing || !chosen ? 1 : 0.62 + 0.38 * settle())
  // The chosen route, on the still layer. shown: how much of it is drawn so far.
  function route(c, j, shown, much = 1) {
    const q = shape(j)
    if (!q) return
    trim(q)
    const tone = lineColor(j, s.light),
      power = routePower(q) * much,
      sure = documented(j)
    c.save()
    if (!s.light) c.globalCompositeOperation = "screen"
    if (shown > 0) {
      curve(c, q, 0, 30, 0.027 * power, tone, shown)
      curve(c, q, 0, 16, 0.05 * power, tone, shown)
      curve(c, q, 0, 7, 0.14 * power, tone, shown)
      if (sure) curve(c, q, 0, 3, 0.26 * power, tone, shown)
      // A broken line has to read as broken, so its sheath stays thin.
      for (let k = -6; k <= 6; k++) curve(c, q, k * 1.5, 0.47, (0.45 - 0.047 * Math.abs(k)) * power * (sure ? 1 : 0.42), tone, shown)
      const dash = sure ? null : BROKEN
      curve(c, q, 0, 2.3, 0.95 * power, tone, shown, dash)
      if (!s.light) curve(c, q, -0.48, 0.9, 0.86 * power, "#fff", shown, dash)
    }
    for (let i = 0; i < 2; i++) {
      const come = i ? Math.max(0, shown * 4 - 3) : 1
      halo(c, i ? q.E : q.X, i ? q.F : q.Y, 34, tone, 0.68 * power * (0.35 + 0.65 * come))
    }
    c.restore()
  }
  // What lives along it: strands that curl, a light that runs its length, places that breathe.
  function lively(j, moved, shown) {
    const q = shape(j)
    if (!q) return
    const c = lineColor(j, s.light),
      near = Math.min(1, q.deep * 9),
      power = routePower(q) * risen,
      now = time.t
    g.save()
    if (!s.light) g.globalCompositeOperation = "screen"
    if (q.length > 80 && shown > 0) {
      // Parallel light strands curl around the selected connection.
      g.lineWidth = 0.72
      g.globalAlpha = 0.33 * power * (documented(j) ? 1 : 0.6)
      g.strokeStyle = c
      g.beginPath()
      for (let k = 0; k < 12; k++)
        for (let i = 0; i <= 48; i++) {
          const t = (i / 48) * shown,
            phase = t * 13 + k * 0.47 + now * 0.58
          along(q, t, Math.sin(phase) * 11)
          px += Math.sin(Math.PI * t) * 2 * Math.cos(phase)
          if (i) g.lineTo(px, py)
          else g.moveTo(px, py)
        }
      g.stroke()
    }
    // The light leads while the route draws itself, then runs its length again and again.
    const t = shown < 1 ? shown : time.turns(0.2, 1 - runFrom),
      bright = near * (shown < 1 ? Math.min(1, shown * 8, 0.15 + (1 - shown) * 8) : moved * risen * onItsWay(t))
    if (bright > 0.02 && allowedMotion()) {
      g.lineWidth = 2.3
      g.strokeStyle = s.light ? c : "#e4ffff"
      for (let k = 1; k <= 12 && t - k * 0.01 > 0; k++) {
        g.beginPath()
        along(q, t - (k - 1) * 0.01)
        g.moveTo(px, py)
        along(q, t - k * 0.01)
        g.lineTo(px, py)
        g.globalAlpha = (1 - k / 12) * 0.93 * bright
        g.stroke()
      }
      along(q, t)
      const u = px,
        v = py
      shine(g, u, v, 16, c, bright)
      shine(g, u, v, 4, "#ffffff", bright)
    }
    if (moved > 0)
      for (let i = 0; i < 2; i++) {
        const u = i ? q.E : q.X,
          v = i ? q.F : q.Y,
          come = i ? Math.max(0, shown * 4 - 3) : 1,
          p = time.turns(0.23, 0.3 + i * 0.5)
        shine(g, u, v, 34, c, 0.42 * power * moved * come * (0.5 + 0.5 * Math.sin(now * 0.9 + i * 1.9)))
        g.globalAlpha = 0.8 * Math.min(1, p * 7) * (1 - p) * power * moved * come
        g.lineWidth = 1
        g.strokeStyle = c
        g.beginPath()
        g.arc(u, v, 11 + p * 17, 0, Math.PI * 2)
        g.stroke()
      }
    g.restore()
  }
  // Drawn last, so no line crosses the open middle of a hollow mark.
  function endMarks(j) {
    const q = shape(j)
    if (!q) return
    spot(g, q.X, q.Y, j.from.mark, j.from.approx, lineColor(j, s.light), 1.12)
    spot(g, q.E, q.F, j.to.mark, j.to.approx, lineColor(j, s.light), 1.12)
  }
  // Names of the states, written once into one picture and stamped from it.
  const stamps = document.createElement("canvas")
  let stamped = "",
    early = 0 // the names are written in a quiet moment, before the first close view needs them
  function stampNames() {
    const tone = s.light ? "#3f5876" : "#a9c6ee"
    if (stamped === tone) return
    stamped = tone
    stamps.width = 440
    stamps.height = areas.length * 40
    const c = stamps.getContext("2d")
    c.scale(2, 2)
    c.font = "500 12px Helvetica Neue, Arial, sans-serif"
    c.textAlign = "center"
    c.textBaseline = "middle"
    c.fillStyle = tone
    areas.forEach((a, i) => {
      a.wide = c.measureText(a.name).width
      c.fillText(a.name, 110, i * 20 + 10)
    })
  }
  // A state's name gives way to the names of places.
  function nameStates(c) {
    if (cam.zoom <= 2.1 || !areas.length) return
    stampNames()
    c.globalAlpha = bound((cam.zoom - 2.1) / 1.5, 0, 0.8) * (1 - 0.3 * settle())
    areas.forEach((a, i) => {
      if (a.span * deg * r * 0.8 < a.wide) return
      project(a)
      if (pz < 0.2 || px < 20 || px > w - 20 || py < 14 || py > h - 20) return
      const x0 = px - a.wide / 2 - 4,
        x1 = px + a.wide / 2 + 4
      if ((py < foot.top + 6 && x0 < foot.scopes) || (py > foot.y - 8 && x0 < foot.right) || (py < foot.under && x1 > foot.tools)) return
      for (const p of placed) if (p.shown && x0 < p.x + p.w && x1 > p.x && py - 9 < p.y + p.h && py + 9 > p.y) return
      c.drawImage(stamps, 0, i * 40, 440, 40, px - 110, py - 10, 220, 20)
    })
  }
  // Widths come from letter widths and a few sample labels, so drawing never waits for the page.
  const ruler = document.createElement("canvas").getContext("2d")
  const sizes = new Map(),
    samples = new Map()
  function sample() {
    if (samples.size) return
    const kinds = []
    for (const kind of ["known", "area", "likely"])
      for (const first of [false, true]) {
        const b = el(labels, "button", "vx-pin" + (first ? " vx-chosen" : ""))
        b.style.visibility = "hidden"
        mark(b, kind)
        b.append("n")
        kinds.push([kind + first, b])
      }
    for (const [key, b] of kinds) {
      const c = getComputedStyle(b),
        font = c.fontWeight + " " + c.fontSize + " " + c.fontFamily
      ruler.font = font
      samples.set(key, { font, tight: parseFloat(c.letterSpacing) || 0, more: b.offsetWidth - ruler.measureText("n").width, h: b.offsetHeight })
    }
    for (const [, b] of kinds) b.remove()
  }
  function sizeOf(p) {
    let at = sizes.get(p.size)
    if (!at) {
      const m = samples.get(p.loc.mark + p.first)
      ruler.font = m.font
      at = [Math.ceil(ruler.measureText(p.words).width + m.tight * p.words.length + m.more), m.h]
      sizes.set(p.size, at)
    }
    return at
  }
  const hits = (list, x0, y0, bw, bh) => {
    let n = 0
    for (const p of list) if (x0 < p.x + p.w + 5 && x0 + bw + 5 > p.x && y0 < p.y + p.h + 4 && y0 + bh + 4 > p.y) n++
    return n
  }
  // Chooses which places get a name and where each name sits beside its mark.
  function plan() {
    const k = !!active && chosen && !wide && !s.playing
    const fixed = [
        { x: 0, y: foot.y - 8, w: Math.min(foot.right + 20, w * 0.9), h: h },
        { x: foot.tools, y: 0, w: w, h: foot.under },
        { x: 0, y: 0, w: foot.scopes, h: foot.top - 8 },
        { x: w - 190, y: h - 92, w: 190, h: 92 },
      ],
      soft = []
    const marked = active ? [active, ...drawn.filter((j) => j !== active)] : drawn
    const line = active && shape(active)
    if (line)
      for (let t = 0.08; t < 0.95; t += 0.07) {
        along(line, t)
        soft.push({ x: px - 5, y: py - 5, w: 10, h: 10 })
      }
    for (const j of marked.slice(0, k ? 1 : 40))
      for (const loc of [j.from, j.to]) {
        project(loc)
        const m = j === active ? 13 : 5
        if (pz > 0) soft.push({ x: px - m, y: py - m, w: m * 2, h: m * 2 })
      }
    // The two ends of the chosen journey come first. While it has the stage, only a few others follow.
    const most = k ? (small() ? 2 : 6) : small() ? 7 : 18,
      seen = new Map(),
      wanted = []
    for (const j of marked)
      for (const loc of [j.from, j.to]) {
        const first = j === active,
          key = loc.place.i
        if (seen.has(key) || (!first && wanted.length >= most * 2)) continue
        project(loc)
        if (pz < 0.06 || (!first && (px < 6 || px > w - 6 || py < 6 || py > h - 30 || (k && line && Math.min(Math.hypot(px - line.X, py - line.Y), Math.hypot(px - line.E, py - line.F)) < 110)))) continue
        let b = pins.get(key)
        if (!b) {
          b = button(labels, "vx-pin", "", () => onPlace(b._loc.place))
          b.hidden = true
          pins.set(key, b)
          tells(b, () => b._loc)
        }
        // Someone with real records gets the full wording. The rest keep the short name and a hollow mark.
        const words = first || (j.solid && loc.label.length < 30) ? loc.label : loc.short,
          size = words + "|" + loc.mark + "|" + first
        if (b._words !== words + loc.mark) {
          b._words = words + loc.mark
          b.replaceChildren()
          mark(b, loc.mark)
          b.append(words)
        }
        if (b._loc !== loc) {
          b._loc = loc
          b.setAttribute("aria-label", loc.title + ". " + loc.sure.word + ". See who was here")
        }
        b.classList.toggle("vx-chosen", first)
        b.classList.toggle("vx-faint", k && !first)
        b.style.setProperty("--vx", lineColor(j, s.light))
        const item = { b, loc, j, first, size, words, X: px, Y: py, other: first ? (loc === j.from ? j.to : j.from) : null, x: 0, y: 0, w: 0, h: 0, dx: 0, dy: 0, tone: lineColor(j, s.light), was: b._first === first ? b._slot : null, shown: false }
        seen.set(key, item)
        wanted.push(item)
      }
    const next = []
    for (const p of wanted) {
      if (!p.first && next.length >= most) break
      const [bw, bh] = sizeOf(p)
      let side = p.X < w / 2 ? -1 : 1
      if (p.other) {
        project(p.other)
        side = p.X < px ? -1 : 1
      }
      const slots = [
        [side * (bw / 2 + 19), 0],
        [0, -33],
        [0, 34],
        [-side * (bw / 2 + 18), 0],
        [side * 23, -47],
        [side * 31, 51],
        [-side * 44, -58],
        [side * 16, 71],
        [side * 21, -77],
        [side * 75, 38],
        [-side * 66, 62],
        [side * 68, -47],
        [side * 95, -5],
        [-side * 81, 62],
      ]
      const beside = slots[0]
      slots.sort((a, b) => Math.hypot(...a) - Math.hypot(...b))
      if (p.first) slots.unshift(beside)
      // A name stays where it was if that still works.
      if (p.was) slots.unshift(p.was)
      let best = null
      for (const [dx, dy] of slots) {
        const x0 = bound(p.X + dx - bw / 2, 5, w - bw - 5),
          y0 = bound(p.Y + dy - bh / 2, 7, h - bh - 45)
        if (x0 - 8 < p.X && p.X < x0 + bw + 8 && y0 - 8 < p.Y && p.Y < y0 + bh + 8) continue
        const cost = 100 * hits(fixed, x0, y0, bw, bh) + 100 * hits(next, x0, y0, bw, bh) + hits(soft, x0, y0, bw, bh)
        if (!best || cost < best.cost) best = { cost, x0, y0, slot: [dx, dy] }
        if (!cost) break
      }
      // The two ends are always named. Anything else needs a free place.
      if (!best || (best.cost && !p.first)) continue
      p.w = bw
      p.h = bh
      p.x = best.x0
      p.y = best.y0
      p.dx = best.x0 - p.X
      p.dy = best.y0 - p.Y
      p.b._slot = best.slot
      p.b._first = p.first
      next.push(p)
    }
    const keep = new Set(next.map((p) => p.b))
    for (const b of pins.values())
      if (!keep.has(b)) {
        b._slot = null
        if (!b.hidden) b.hidden = true
      }
    placed = next
  }
  // Every frame: the names travel with their marks.
  function carry() {
    for (let i = 0; i < placed.length; i++) {
      const p = placed[i]
      project(p.loc)
      p.X = px
      p.Y = py
      p.x = px + p.dx
      p.y = py + p.dy
      let ok = pz > 0.06 && px > 4 && px < w - 4 && py > 4 && py < h - 20
      for (let k = 0; ok && !p.first && k < i; k++) {
        const o = placed[k]
        if (o.shown && p.x < o.x + o.w + 3 && p.x + p.w + 3 > o.x && p.y < o.y + o.h + 2 && p.y + p.h + 2 > o.y) ok = false
      }
      if (p.first) p.x = bound(p.x, 5, w - p.w - 5)
      p.shown = ok
      if (p.b.hidden === ok) p.b.hidden = !ok
      if (ok) p.b.style.transform = "translate(" + p.x.toFixed(1) + "px," + p.y.toFixed(1) + "px)"
    }
  }
  function leaders(g) {
    g.lineWidth = 0.95
    for (const p of placed) {
      if (!p.shown) continue
      const endX = bound(p.X, p.x + 3, p.x + p.w - 3),
        endY = bound(p.Y, p.y + 3, p.y + p.h - 3)
      const gap = Math.min(1, ((p.loc.mark === "area" || (p.first && p.loc.approx) ? 13 : 7) * (p.first ? 1.12 : 0.6)) / (Math.hypot(endX - p.X, endY - p.Y) || 1))
      g.beginPath()
      g.moveTo(p.X + (endX - p.X) * gap, p.Y + (endY - p.Y) * gap)
      g.lineTo(endX, endY)
      g.strokeStyle = p.tone
      g.globalAlpha = p.first ? 1 : 1 - 0.5 * settle()
      g.stroke()
    }
  }
  function choose() {
    // Draw as many as stay readable: long routes on screen first, then well documented ones.
    const room = small() ? 22 : 46
    drawn = subset
      .map((j) => {
        const q = shape(j)
        return q && q.inside && q.length > 14 ? { j, rank: j.weight + Math.min(5, q.length / 90) + (related.has(j) ? 9 : 0) } : null
      })
      .filter(Boolean)
      .sort((a, b) => b.rank - a.rank)
      .slice(0, room)
      .map((d) => d.j)
    inDrawn = new Set(drawn)
  }
  function queue() {
    if (!raf && onscreen && !host.hidden && !document.hidden) raf = requestAnimationFrame(frame)
  }
  function frame(now) {
    raf = 0
    if (host.hidden || !w) return
    const alive = allowedMotion(),
      calmTo = active && chosen && !wide && !s.playing ? 1 : 0,
      turning = !!moving || !!coast || fingers.size > 0 || now - wheelAt < 160,
      bloomTo = turning ? 0 : 1
    // While a hand rests on the globe without turning it, there is nothing new to draw.
    const anew = stale && !moving && now - planAt > (turning ? 240 : 0),
      changing = calm !== calmTo || bloom !== bloomTo || !!moving || !!coast || fading || risen < 1 || !planned || anew
    if (!dirty && !changing && !time.due(now)) return queue()
    const dt = Math.min(90, now - last)
    last = now
    time.beat(now, !alive)
    const shown = bare ? 0 : !alive || !chosen || wide || s.playing ? 1 : bound((now - revealAt) / REVEAL, 0, 1)
    if (bare) glowing = 0
    else if (alive) glowing = Math.min(1, glowing + dt / 1400)
    const moved = alive ? glowing * glowing * (3 - 2 * glowing) : 0
    // The runner sets off from the first place when the route has drawn itself, and never again.
    if (chosen && shown < 1) runFrom = time.turns(0.2)
    if (changing || shown !== drawnTo) dirty = true
    drawnTo = shown
    const ease = (v, to, ms) => (alive ? (to > v ? Math.min(to, v + dt / ms) : Math.max(to, v - dt / ms)) : to)
    calm = ease(calm, calmTo, 420)
    bloom = ease(bloom, bloomTo, 220)
    risen = ease(risen, 1, 320)
    if (risen === 1) ebbing = null
    if (moving) travel(now)
    else if (coast) {
      cam.lon += coast.lon * dt
      cam.lat = bound(cam.lat + coast.lat * dt, -1.5, 1.5)
      const slow = Math.exp(-dt / 260)
      coast.lon *= slow
      coast.lat *= slow
      stale = true
      if (Math.hypot(coast.lon, coast.lat) * base() * cam.zoom < 0.02) coast = null
    }
    if (dirty) {
      stand()
      // While a hand turns the globe, names and lines are chosen again a few times a second.
      if (!planned || anew) {
        const at = moving?.end || cam
        within(at, () => {
          choose()
          plan()
        })
        planned = true
        planAt = now
        stale = false
      }
      const near = active && shape(active)
      if (near) {
        strokes[0] = near.X
        strokes[1] = near.Y
        strokes[2] = near.E
        strokes[3] = near.F
      }
      scene.draw({ w, h, x, y, r, lat: cam.lat, lon: cam.lon, light: s.light, lightGain: s.lightGain, zoom: cam.zoom, calm: settle(), ends: near ? strokes : null })
      for (const j of drawn) if (!strength.has(j)) strength.set(j, fresh ? 1 : 0)
      fresh = false
      fading = false
      b2.clearRect(0, 0, w, h)
      b2.save()
      if (!s.light) b2.globalCompositeOperation = "lighter"
      lit.clear()
      for (const [j, a] of strength) {
        const to = inDrawn.has(j) ? 1 : 0,
          v = ease(a, to, 260)
        if (v !== a) strength.set(j, v)
        if (v !== to) fading = true
        if (!v && !to) strength.delete(j)
        else if (j !== active || risen < 1) quiet(b2, j, j === active ? v * (1 - risen) : v)
      }
      marks(b2)
      b2.restore()
      carry()
      nameStates(b2)
      if (ebbing) route(b2, ebbing, 1, 1 - risen)
      if (active) route(b2, active, shown * shown * (3 - 2 * shown), risen)
      if (!bare) leaders(b2)
      b2.globalAlpha = 1
      dirty = false
    }
    g.clearRect(0, 0, w, h)
    // While a hand turns the globe only the chosen route keeps its lights.
    const sparks = moved * bloom * (1 - settle())
    if (sparks > 0.02) {
      g.save()
      if (!s.light) g.globalCompositeOperation = "lighter"
      for (let i = 0; i < Math.min(drawn.length, small() ? 7 : 14); i++) if (drawn[i] !== active) spark(drawn[i], sparks)
      breathe(sparks)
      g.restore()
    }
    if (active) lively(active, moved, shown * shown * (3 - 2 * shown))
    if (active) endMarks(active)
    g.globalAlpha = 1
    if (bare) return
    // With motion turned off, no more frames until something happens.
    if (alive || turning || moving || fading || risen < 1 || shown < 1 || calm !== calmTo || bloom !== (fingers.size || moving || coast ? 0 : 1)) queue()
  }
  // The visitor turned or zoomed the globe.
  function resume() {
    dirty = true
    stale = true
    if (s) queue()
  }
  // The page became visible again.
  function wake() {
    changed()
    if (s) queue()
  }
  const observer = new IntersectionObserver(([item]) => {
    onscreen = !!item?.isIntersecting
    if (onscreen && s) wake()
  })
  observer.observe(host)
  // The place on the globe under a point of the frame, or null off its face or close to its edge.
  function placeAt(X, Y) {
    stand()
    const u = (X - x) / r,
      v = (y - Y) / r,
      far = u * u + v * v
    if (far > 0.8) return null
    const z = Math.sqrt(1 - far)
    return { lat: Math.asin(bound(v * cosLat + z * sinLat, -1, 1)), lon: cam.lon + Math.atan2(u, z * cosLat - v * sinLat) }
  }
  // Turns the globe so that a place on it lies at a point of the frame, at the zoom it has now.
  function putAt(place, X, Y) {
    stand()
    const side = Math.asin(bound((X - x) / r / Math.cos(place.lat), -0.94, 0.94)),
      q = Math.cos(place.lat) * Math.cos(side),
      up = Math.sin(place.lat)
    cam.lon = place.lon - side
    cam.lat = bound(Math.atan2(up, q) - Math.asin(bound((y - Y) / r / Math.hypot(up, q), -0.94, 0.94)), -1.45, 1.45)
  }
  const zoomed = (z) => bound(z, 0.72, 34)
  // Zooms on the place under a point, so it stays there.
  function closeOn(k, X, Y, ms) {
    const place = placeAt(X, Y),
      from = { ...cam }
    cam.zoom = zoomed(cam.zoom * k)
    if (place && Math.abs(place.lat) < 1.2) putAt(place, X, Y)
    framed = false
    if (!ms) return
    const end = { ...cam }
    Object.assign(cam, from)
    fly(end, ms)
  }
  // One finger turns the globe, two fingers zoom it. The land stays under the fingers.
  let corner = null
  function hold() {
    const pts = [...fingers.values()]
    if (!pts.length) return (grab = null)
    const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length,
      my = pts.reduce((a, p) => a + p.y, 0) / pts.length,
      place = placeAt(mx - corner.left, my - corner.top)
    grab = {
      x: mx,
      y: my,
      spread: pts.length > 1 ? Math.max(20, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)) : 0,
      cam: { ...cam },
      place: place && Math.abs(place.lat) < 1.1 ? place : null,
      moved: grab?.moved,
      trail: [],
    }
  }
  // The marks themselves answer to a pointer or a finger, not only their labels.
  function endAt(tx, ty, all) {
    let best = null
    // The chosen journey answers first where marks crowd together.
    for (const j of all ? [active, ...drawn] : [active]) {
      if (best && best.d < 14 && best.j === active) break
      const q = j && shape(j)
      if (!q) continue
      for (const [u, v, end] of [
        [q.X, q.Y, j.from],
        [q.E, q.F, j.to],
      ]) {
        const d = Math.hypot(u - tx, v - ty)
        if (d < (best?.d ?? (!all ? 20 : j === active ? 14 : 10))) best = { d, u, v, end, j }
      }
    }
    return best
  }
  const spotted = {}
  globe.addEventListener("pointermove", (e) => {
    if (fingers.size || e.pointerType !== "mouse" || held || !s) return
    const box = globe.getBoundingClientRect(),
      hit = endAt(e.clientX - box.left, e.clientY - box.top, true)
    globe.style.cursor = hit ? "help" : ""
    if (hit) openTip(spotted, hit.end, [hit.u, hit.v])
    else if (tipFor === spotted) closeTip()
  })
  globe.addEventListener("pointerleave", () => tipFor === spotted && !held && closeTip())
  let tapped = 0
  globe.onpointerdown = (e) => {
    if (e.button !== 0) return
    // The globe stops under a finger at once, wherever it was going.
    moving = coast = null
    if (!fingers.size) corner = globe.getBoundingClientRect()
    framed = false
    closeTip()
    globe.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.size === 1) grab = null
    hold()
  }
  globe.onpointermove = (e) => {
    if (!fingers.has(e.pointerId) || !grab) return
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pts = [...fingers.values()],
      mx = pts.reduce((a, p) => a + p.x, 0) / pts.length,
      my = pts.reduce((a, p) => a + p.y, 0) / pts.length
    if (Math.hypot(mx - grab.x, my - grab.y) > 5 || pts.length > 1) grab.moved = true
    if (pts.length > 1 && grab.spread)
      cam.zoom = zoomed((grab.cam.zoom * Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)) / grab.spread)
    if (!grab.moved) return
    if (grab.place) putAt(grab.place, mx - corner.left, my - corner.top)
    else {
      const k = 1.15 / (base() * cam.zoom)
      cam.lon = grab.cam.lon - ((mx - grab.x) * k) / Math.max(0.35, Math.cos(cam.lat))
      cam.lat = bound(grab.cam.lat + (my - grab.y) * k, -1.5, 1.5)
    }
    if (pts.length === 1) {
      grab.trail.push([e.timeStamp, cam.lon, cam.lat])
      if (grab.trail.length > 8) grab.trail.shift()
    }
    resume()
  }
  // Only the last tenth of a second counts, as in the tree: a hand that stopped leaves no turn behind.
  function flick(trail, now) {
    const b = trail.at(-1),
      a = trail.find((q) => now - q[0] < 100)
    if (!a || !allowedMotion() || now - b[0] > 60 || b[0] - a[0] < 8) return
    const top = 2.6 / (base() * cam.zoom),
      rate = (i) => bound((b[i] - a[i]) / (b[0] - a[0]), -top, top)
    coast = { lon: rate(1), lat: rate(2) }
    if (Math.hypot(coast.lon, coast.lat) < top * 0.05) coast = null
  }
  globe.onpointerup = globe.onpointercancel = (e) => {
    if (!fingers.has(e.pointerId)) return
    const was = grab
    fingers.delete(e.pointerId)
    hold()
    if (!fingers.size && was?.moved && e.type === "pointerup") flick(was.trail, e.timeStamp)
    if (!fingers.size && was && !was.moved && e.type === "pointerup") {
      const now = performance.now()
      if (now - tapped < 320) {
        tapped = 0
        closeOn(2, e.clientX - corner.left, e.clientY - corner.top, 420)
        return
      }
      tapped = now
      const tx = e.clientX - corner.left,
        ty = e.clientY - corner.top
      const end = endAt(tx, ty, false)
      if (end) {
        openTip(spotted, end.end, [end.u, end.v])
        held = true
        return resume()
      }
      let best = null
      for (const j of drawn) {
        const q = shape(j)
        if (!q) continue
        for (let t = 0; t <= 1; t += 0.04) {
          along(q, t)
          const d = Math.hypot(tx - px, ty - py)
          if (d < (best?.d ?? 16)) best = { d, j }
        }
      }
      if (best) pick(best.j)
    }
    resume()
  }
  const unwheel = zoomPad(globe, {
    busy: () => fingers.size > 0 || !s,
    zoom(factor, X, Y) {
      moving = coast = null
      wheelAt = performance.now()
      if (tipFor) closeTip()
      closeOn(factor, X, Y)
      resume()
    },
  })
  document.addEventListener("visibilitychange", wake)
  const fits = (j) => s.scope === "all" || s.scope === j.kind
  let shownKey = null,
    unsized = true
  const sizer = new ResizeObserver(() => (unsized = true))
  sizer.observe(host)
  function update(state) {
    const before = s
    s = { lightGain: 1, light: false, scope: "ocean", ...state }
    if (host.hidden) {
      cancelAnimationFrame(raf)
      raf = 0
      arrive() // a move that was under way is over when the visitor returns
      return
    }
    if (!scene) scene = globeSurface(globe, THREE, mask, lines, onLost)
    // While the years play the size is known, and asking again would make the page lay itself out.
    const known = s.playing && w && !unsized,
      W = known ? w : host.clientWidth,
      H = known ? h : host.clientHeight
    unsized = false
    if (!W || !H) return
    const resized = w !== W || h !== H
    if (resized) {
      w = W
      h = H
      g = surface2d(overlay, w, h)
      b2 = surface2d(still, w, h)
      sizes.clear()
      samples.clear()
    }
    const open = s.journeys.filter((j) => j.year <= s.year)
    for (const b of scopeButtons) {
      const key = b.dataset.scope
      b.setAttribute("aria-pressed", String(s.scope === key))
      setText(b.lastChild, String(open.filter((j) => key === "all" || key === j.kind).length))
    }
    journeys = s.journeys
    subset = open.filter(fits)
    if (tipFor) closeTip()
    // Only the selected person's journey is ever shown as chosen. While nobody has been picked,
    // the map shows them all.
    waiting = !s.playing && !s.browsing && s.journey && s.later && !s.full ? s.journey : null
    const shownBefore = active
    if (s.playing) active = subset.at(-1)
    else if (s.browsing || waiting) active = null
    else active = s.journey || null
    if (active !== shownBefore && before) {
      ebbing = shownBefore || null
      risen = 0
    }
    own = !!waiting || (!active && !s.playing && !s.browsing && s.touched)
    if (active && !subset.includes(active)) subset = [...subset, active].sort((a, b) => a.year - b.year)
    // While the years play most of them bring no journey, and then nothing here changes.
    const key = s.playing && [active ? active.id : s.year, subset.length, open.length, s.scope, s.filter, s.light, s.id, s.browsing, s.touched, !!s.details, w, h].join("|")
    if (key && key === shownKey) {
      return queue()
    }
    shownKey = key
    takeSides()
    // While the years play the new words are measured with the next ones, when the page has long
    // laid them out. Asking at once would make it do that in the middle of a frame.
    if (unmeasured) measure()
    updateInfo()
    if (s.playing && foot.y) unmeasured = true
    else measure()
    chosen = !!active && (active === s.journey || active.people.includes(s.id))
    const wanted = chosen ? active.id : waiting?.id || null,
      now = performance.now()
    related = new Set(active ? s.journeys.filter((j) => j !== active && j.party.some((n) => active.party.includes(n))) : [])
    changed()
    if (wanted && wanted !== lastFocus && !s.playing) {
      wide = false
      focus(active || waiting, before ? undefined : 0)
      begin(now)
    } else if (!wanted && before && (before.scope !== s.scope || (lastFocus && !s.playing))) s.scope === "land" ? overview() : reset()
    else if (resized && framed && (active || waiting)) focus(active || waiting, 0)
    lastFocus = wanted
    queue()
    if (areas.length && !stamped) early ||= setTimeout(() => (window.requestIdleCallback || setTimeout)(stampNames), 900)
  }
  // Where the words end and the clear part of the frame begins. Read here, never while drawing.
  let footed = "",
    tabs = 0
  let foot = { y: 0, top: 0, right: 0, tools: 0, under: 0, scopes: 0 }
  let unmeasured = false
  function measure() {
    unmeasured = false
    sample()
    // With a profile open on a phone the words are put away and the whole strip is clear.
    const words = info.box.offsetHeight > 0
    // On a phone held sideways the key stands beside the tabs, not below them.
    if (tabs !== scopes.offsetWidth) host.style.setProperty("--vx-tabs", (tabs = scopes.offsetWidth) + "px")
    const beside = legend.offsetHeight > 0 && legend.offsetTop < scopes.offsetTop + scopes.offsetHeight - 4
    foot = { y: words ? info.box.offsetTop : h - 6, top: (legend.offsetHeight && !beside ? legend.offsetTop + legend.offsetHeight : scopes.offsetTop + scopes.offsetHeight) + 6, right: info.box.offsetLeft + info.box.offsetWidth, scopes: beside ? legend.offsetLeft + legend.offsetWidth + 8 : scopes.offsetWidth + 40, tools: zoom.offsetLeft - 4, under: zoom.offsetTop + zoom.offsetHeight + 4 }
    const rise = h - foot.y + "px"
    if (rise !== footed) host.style.setProperty("--vx-foot", (footed = rise))
  }
  // What a passage follows from here, or to here. See src/passage.js.
  function passing(coming) {
    if (!s || !w || !host.clientWidth) return null
    if (coming) {
      arrive()
      bare = fresh = true
      risen = 1
      ebbing = null
      strength.clear()
      calm = active && chosen && !wide && !s.playing ? 1 : 0
      bloom = 1
      cancelAnimationFrame(raf)
      frame(performance.now())
    }
    const box = host.getBoundingClientRect(),
      q = active && chosen && shape(active),
      line = []
    if (q) {
      // Close up, most of a long journey is out of sight, and there is nothing to follow.
      if (q.inside && q.length < 3 * Math.max(w, h))
        for (let i = 0; i <= 40; i++) {
          along(q, i / 40)
          line.push([box.left + px, box.top + py])
        }
    } else {
      // Without a journey to light, the strand ends as the short stroke beside the words.
      line.push(...dashOf(info.eyebrow))
    }
    return {
      id: active || own ? lead() : null,
      line: line.length ? line : null,
      broken: q && !documented(active) ? BROKEN : null,
      name: info.name.offsetWidth ? info.name : null,
      later: [labels, info.eyebrow, ends, party, fine, way, arrows.group],
      mark: q ? [box.left + q.E, box.top + q.F] : null,
      land() {
        bare = false
        const now = performance.now()
        revealAt = now - REVEAL
        runFrom = time.turns(0.2)
        dirty = true
        queue()
      },
    }
  }
  return {
    update,
    carry: passing,
    focus: pick,
    // For the keyboard: closer, further, and a turn by a part of the frame.
    scale,
    turn(dx, dy) {
      const k = 1 / (base() * cam.zoom)
      framed = false
      fly({ ...cam, lon: cam.lon + (dx * w * k) / Math.max(0.35, Math.cos(cam.lat)), lat: bound(cam.lat + dy * h * k, -1.45, 1.45) }, 300)
    },
    // Out of sight for a while: the drawing surfaces are given back, and made again on return.
    rest() {
      if (!host.hidden || !w) return
      w = h = 0
      release(overlay, still)
      scene?.rest?.()
    },
    where: () => ({ ...(moving?.end || cam), wide }),
    place(spot) {
      moving = null
      framed = false
      wide = !!spot.wide
      Object.assign(cam, { lon: spot.lon, lat: spot.lat, zoom: spot.zoom })
      wake()
    },
    destroy() {
      cancelAnimationFrame(raf)
      observer.disconnect()
      sizer.disconnect()
      clearTimeout(early)
      unwheel()
      release(overlay, still)
      scene?.destroy()
      document.removeEventListener("visibilitychange", wake)
      document.removeEventListener("pointerdown", away, true)
      host.replaceChildren()
    },
  }
}
