import { button, controls, el, halo, openContext, bound, wrap, lineColor, surface2d, release, setText, reducedMotion, dashOf, coarse } from "./shared.js"
import { zoomPad } from "./gestures.js"
import { clock, shine } from "./pulse.js"
import { globeSurface, worldMask, borderArcs, areaLabels } from "./globe.js"
import { globeStart, home, tones } from "./settings.js"
import { explain, mark } from "./certain.js"
import { LINKS } from "./links.js"
import { kindLabel } from "./covers.js"
import { byThen } from "./gather.js"

const deg = Math.PI / 180
const plainly = (words) => words[0].toLowerCase() + words.slice(1)
// Every journey is of one of the first three kinds, so their counts add up to the last.
const SCOPES = [
  { key: "ocean", name: "Crossings", one: "crossing", many: "crossings", each: "Each crosses an ocean." },
  { key: "land", name: home.inside, one: "move " + plainly(home.inside), many: "moves " + plainly(home.inside), each: "Each stays " + plainly(home.inside) + "." },
  { key: "europe", name: home.outside, one: "move " + plainly(home.outside), many: "moves " + plainly(home.outside), each: "Each stays " + plainly(home.outside) + "." },
  { key: "all", name: "All", one: "journey", many: "journeys", each: "" },
]
// What a line that is not whole stands for, said with the journey it belongs to.
const MEANS = {
  broken: "The broken line joins two life events.",
  ways: "The broken lines join the voyage to life events before and after it.",
}
const amount = (n, of) => n + " " + (n === 1 ? of.one : of.many)
const inWords = (list) => list.slice(0, -1).join(", ") + (list.length > 1 ? " and " : "") + (list.at(-1) || "")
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
// site    a record's own place, shown alone: see siteFor() in app.js. While it is there, no journey is
export function mountAtlas(host, { THREE, land, onSelect, onOpen, onPlace, onScope, onFull, onBrowse, recordOf, onRecord, onLost }) {
  const globe = el(host, "canvas", "vx-globe")
  globe.setAttribute("role", "img")
  globe.setAttribute("aria-label", "Globe of family journeys. Drag to turn it, pinch or scroll to zoom.")
  const still = el(host, "canvas", "vx-sky")
  const overlay = el(host, "canvas", "vx-sky")
  still.style.transformOrigin = overlay.style.transformOrigin = "0 0"
  still.setAttribute("aria-hidden", "true")
  overlay.setAttribute("aria-hidden", "true")
  const labels = el(host, "div", "vx-pins")
  const scopes = el(host, "div", "vx-scope")
  scopes.setAttribute("role", "group")
  scopes.setAttribute("aria-label", "Which journeys to show")
  const scopeButtons = SCOPES.map(({ key, name }) => {
    const b = button(scopes, "", name, () => onScope(key), name)
    b.dataset.scope = key
    el(b, "small", "")
    return b
  })
  const info = openContext(host, "Open traveler", () => (site ? site.spot.place && onPlace(site.spot.place) : (active || own) && onOpen(active || waiting, lead())))
  info.sub.remove()
  // One line under the name: when it was, or what lies around a record's place, and then who came along.
  const line = el(info.box, "div", "vx-when")
  const when = el(line, "span", "")
  const party = el(line, "span", "vx-party")
  const says = el(info.box, "p", "vx-says")
  const ends = el(info.box, "div", "vx-ends")
  const endRows = ["from", "to"].map((side) => {
    const b = button(ends, "vx-end", "", () => told() && toggleTip(b, told()[side]))
    b._end = () => told()?.[side]
    return b
  })
  const fine = el(info.box, "div", "vx-fine")
  const way = button(info.box, "vx-jump vx-way", "", null, "")
  way.hidden = true
  const see = button(line, "vx-jump vx-see", "", () => onRecord(site?.record || recordOf(active)), "")
  const apart = el(info.box, "div", "vx-apart")
  const arrows = controls(host, "journey", step)
  const place = el(arrows.group, "span", "vx-place-count")
  arrows.group.insertBefore(place, arrows.next)
  const zoom = el(host, "div", "vx-buttons vx-magnify")
  button(zoom, "vx-minus", "Zoom out on map", () => scale(0.62), "−")
  button(zoom, "vx-plus", "Zoom in on map", () => scale(1.62), "+")
  button(zoom, "vx-center", "Show the whole globe", reset, "◎")
  el(host, "small", "vx-credit", "Natural Earth · World Atlas 2.0.2 · US Atlas")
  // A place to say why something is uncertain.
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
    site = null,
    waiting = null, // the selected person's journey, when the year hides it
    own = false, // the frame is about the selected person, with or without a journey
    raf = 0,
    last = 0,
    bloomWas = 1,
    glowing = 0, // how far the lights have come up, 0 to 1
    beacons = [], // the marks that breathe
    dirty = true,
    moving = null,
    chosen = false,
    alone = false, // the words are about one journey, person or place, so everything else recedes
    wide = false,
    calm = 0,
    bloom = 1,
    framed = false, // the camera still stands where the last journey put it
    planned = false,
    planAt = 0,
    revealAt = -1e4,
    related = new Set(),
    inDrawn = new Set(),
    fading = false,
    fresh = true, // nothing has been drawn yet, so nothing fades in
    bare = false, // a passage is bringing the chosen route in, so it is left out until it lands
    grounded = "", // the globe as it was last drawn
    livelier = true, // something stands on the live layer
    unsettled = 0, // the hand moved the view: which step of putting everything in order comes next
    restir = false, // a year passed or a journey fades, and the page's own layers stay as they are
    laid = null, // the view that the page's own layers were drawn for
    gripped = null, // the place under the hand, which stays there while those layers are stretched
    handAt = -1e4,
    risen = 1, // how far the route on show has taken over from the one before it
    ebbing = null, // that one
    drawnTo = -1 // how much of the chosen route the still layer shows
  let placed = []
  const strokes = [0, 0, 0, 0]
  const strength = new Map() // how far each journey on the globe has faded in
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
    let left = 1e9,
      right = -1e9,
      top = 1e9,
      low = -1e9
    for (const leg of j.legs) {
      const q = shape(leg)
      if (!q || q.deep < 0.1) return null
      left = Math.min(left, q.X, q.E)
      right = Math.max(right, q.X, q.E)
      top = Math.min(top, q.Y, q.F, (q.Y + q.F + 2 * q.cy) / 4)
      low = Math.max(low, q.Y, q.F)
    }
    const q = shape(j),
      [L, R] = q.X < q.E ? [j.from, j.to] : [j.to, j.from]
    const room = (loc) => (small() || slim ? 20 : h < 320 ? 56 : Math.min(250, Math.max(...cutName(loc.label).map((t) => t.length)) * 9 + 34)),
      air = slim ? 16 : small() ? 50 : 34
    reach[0] = left - room(L)
    reach[1] = top - air
    reach[2] = right + room(R)
    reach[3] = low + air
    return Math.max(right - left, q.length)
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
            ok = !!e && fitsIn(c) && e <= most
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
  // Stands on one place, as close as it is known: near a town, further off for a county or a state.
  function standOn({ loc, spot }, ms) {
    if (!w) return
    if (!loc) {
      framed = false
      return fly(defaultCam, ms)
    }
    const all = clearings(),
      c = all.length > 1 && !small() ? all[1] : all[0]
    const zoom = { town: 6.4, area: 5, state: 3 }[spot.exact] * (small() ? 1.25 : 1)
    lookAt({ lat: loc.xy[1] * deg, lon: loc.xy[0] * deg }, zoom, ms, c)
    framed = true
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
  // about: whose side of the journey to tell, when it is not the selected person's.
  function pick(j, about) {
    const again = j === active && chosen
    wide = false
    if (again) {
      begin(performance.now())
      focus(j)
    }
    onSelect(j, about)
  }
  // ---------- the years play
  // Every place lights up when somebody of the family is known to be there, and stays lit. Journeys
  // come up in their year and then fade to threads. The camera leaves its place for one thing only, a
  // crossing that a record documents: it frames the voyage, the light runs it once, and the camera
  // goes back. As soon as a hand touches the globe it is the visitor's, and the camera stays out of it.
  // A journey that is only inferred appears and never moves.
  const RECENT = 16 // years for which a journey stays bright
  const VOYAGE = 1900 // how long the camera stays once the voyage has been drawn
  let voyage = null, // { j, back: the view before it, ends }
    handed = false,
    spoken = null, // the voyage that the words tell of
    lastYear = 0,
    tickAt = 0,
    picked = 0
  const madeIn = (j) => j.route.year || j.year
  // Called for each year that passes. Changes nothing on the page but a few words.
  function pass(first) {
    const now = performance.now(),
      from = first ? s.year : lastYear
    if (first) handed = false
    lastYear = s.year
    tickAt = now
    const sailed = handed || voyage ? null : subset.find((j) => madeIn(j) > from && madeIn(j) <= s.year && j.legs.some((l) => l.line === "whole"))
    if (sailed && allowedMotion()) {
      voyage = { j: sailed, back: { ...cam }, ends: Infinity }
      fly(frameFor(sailed), 1000)
      begin(now)
      voyage.ends = revealAt + timing(sailed).total + VOYAGE
    }
    if (first || (sailed && voyage) || now - planAt > 600) planned = false
    restir = true
    // The words keep up in steps of three years, which reads the same and is a third of the work.
    const sail = voyage?.j
    if (!first && sail === spoken && s.year % 3) return
    spoken = sail
    const n = byThen(s.gathering.people, s.year)
    plainEyebrow([s.name || "Everyone", "by " + s.year].join(gap().slice(5)))
    setText(info.name, people(n))
    setText(when, sail ? sail.name + (sail.legs.length > 2 ? ", " + sail.legs[1].from.label + " to " + sail.legs[1].to.label : ", " + sail.from.label + " to " + sail.to.label) : "in " + amount(s.gathering.spots.filter((at) => at.now).length, { one: "place", many: "places" }))
    setText(party, sail ? sail.route.title.toLowerCase() : "")
  }
  // The voyage is over: the camera goes back to where the visitor had it, unless they have moved it.
  function homeward(now) {
    if (!voyage || (now < voyage.ends && !handed && s.playing)) return
    const { back } = voyage
    voyage = null
    ebbing = active
    risen = 0
    active = null
    planned = false
    if (!handed && s.playing) fly(back, 1100)
  }
  // How many people had been at each place by the year on show.
  let counted = 0,
    countedIn = null
  function count() {
    if (!s.gathering || (counted === s.year && countedIn === s.gathering)) return
    const now = performance.now()
    for (const at of s.gathering.spots) {
      const n = byThen(at.people, s.year)
      if (n > (at.now || 0) && s.playing) {
        at.since = now
        at.burst = at.now ? 0.3 : 1 // the first to come there count most
        if (!flares.includes(at)) flares.push(at)
      }
      at.now = n
    }
    counted = s.year
    countedIn = s.gathering
    restir = true
  }
  // Something other than a turning globe changed: labels and lines have to be chosen anew.
  function changed() {
    dirty = true
    planned = false
  }
  // The camera has both ends in the frame first. Then the stretches of the way come one after the
  // other. One that an account tells of is drawn from its first place to its last with a light at its
  // head, once. One that is only inferred appears where it is, all at once, because nobody knows the
  // way that was taken. After that the picture is still.
  function begin(now) {
    revealAt = now + (moving ? moving.ms : 60)
  }
  const known = (leg) => leg.line === "whole" || leg.line === "thin"
  function timing(j) {
    if (j.legs.total) return j.legs
    let at = 0,
      end = 0
    for (const leg of j.legs) {
      const a = (leg.from.v ??= vector(leg.from.xy)),
        b = (leg.to.v ??= vector(leg.to.xy)),
        far = Math.acos(bound(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1))
      leg.starts = at
      leg.lasts = known(leg) ? bound(560 + far * 820, 620, 1350) : 360
      end = at + leg.lasts
      at += leg.lasts * (known(leg) ? 0.94 : 0.6)
    }
    j.legs.total = end + 420 // the light goes out where it arrived
    return j.legs
  }
  const eased = (t) => t * t * (3 - 2 * t)
  const partOf = (leg, elapsed) => eased(bound((elapsed - leg.starts) / leg.lasts, 0, 1))
  // A hand on the globe takes over at once. What is left of the journey is drawn under it.
  function takeOver() {
    if (moving) unsettled = 1
    moving = coast = null
    revealAt = Math.min(revealAt, performance.now())
    handed = true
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
    if (about.accounts)
      for (const { says, by } of about.accounts) {
        const p = el(tip, "p", "", says)
        el(p, "small", "", by)
      }
    else {
      const e = explain(about)
      el(tip, "strong", "", e.title)
      el(tip, "small", "", about.what)
      const how = el(tip, "p", "vx-sure")
      how.style.setProperty("--vx", at ? lineColor(at[2], s.light) : anchor.style?.getPropertyValue("--vx") || lineColor(told(), s.light))
      mark(how, about.mark, about.approx).after(e.word)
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
    if (small()) [left, top] = clearing(a, box, left, top, tw, th)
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
    keep.push([info.box.getBoundingClientRect(), 1])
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
  const away = (e) => held && !tipFor?.contains?.(e.target) && closeTip()
  document.addEventListener("pointerdown", away, true)
  host.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !tipFor) return
    e.stopPropagation()
    closeTip()
  })
  // Each traveler has events and certainty of their own, so the journey on show takes the side of
  // the person it is about, and goes back to the lead traveler's when another is on show.
  // With a group in view a journey is about someone in it, and nobody else is named or gives it a color.
  const sideOf = (j) => (!s.members || s.members.has(j.personId) ? j.personId : (j.people.find((n) => s.members.has(n)) ?? j.personId))
  function takeSides() {
    const j = told()
    for (const o of s.journeys) {
      const n = o === j ? lead() : sideOf(o)
      if (o.side !== n) o.tell((o.side = n))
    }
  }
  // j.party names each person once, even someone two lines lead back to.
  const others = (j) => j.party.filter((n) => n !== lead() && !s.places?.includes(n) && (!s.members || s.members.has(n)))
  const gap = () => (small() ? " line  /  " : " line    /    ")
  // The journey the words are about: the one shown, or the selected person's own while it waits.
  const told = () => (s.playing ? null : active || waiting)
  // A journey shared by several people is told from the selected one's side.
  const lead = () => {
    const j = told()
    return !j || j === s.journey || j.people.includes(s.id) ? s.id : sideOf(j)
  }
  // The line, how the trip is known and by whose account. A phone on its side leaves out the first.
  // The stroke before the words is drawn as the journey is: whole, thin, broken or unlit.
  function sayHow(j) {
    info.eyebrow.replaceChildren()
    info.eyebrow.dataset.line = j.route.line
    const words = el(info.eyebrow, "span", "vx-how")
    if (j.family) el(words, "span", "vx-of", j.family + gap())
    words.append(j.route.title)
    if (j.route.by) el(words, "span", "vx-by", ", by " + j.route.by)
  }
  function plainEyebrow(words) {
    delete info.eyebrow.dataset.line
    setText(info.eyebrow, words)
  }
  // "Crossed in September 1821", or for a trip that no account dates, the two events it lies between.
  // Where accounts of it differ, both are one tap away.
  function sayWhen(j) {
    const { first, year, route } = j.as(lead()),
      told = s.accountsOf(lead())
    if (told?.differs && told.summary.includes(String(year))) {
      const b = button(when, "vx-differ", told.summary + ". " + told.differs + " See the accounts", () => toggleTip(b, told), told.summary + " · " + told.differs)
      b.setAttribute("aria-expanded", "false")
    } else setText(when, (j.ocean ? "Crossed " : "Moved ") + (route.when || (first < year ? "between " + first + " and " + year : "in " + year)))
  }
  // What is on the globe while nobody's journey is chosen. The heading counts the very journeys that
  // are drawn, and the words say what a whole and a broken line mean, by how many of them there are.
  function overviewWords() {
    const of = SCOPES.find((o) => o.key === s.scope),
      n = subset.length
    plainEyebrow([s.name || "Everyone", s.year < s.lastYear && "through " + s.year].filter(Boolean).join(gap().slice(5)))
    setText(info.name, amount(n, of))
    if (!n) {
      const next = journeys.find(fits)
      return setText(when, next ? "The first is dated " + next.year + "." : "")
    }
    const parts = SCOPES.slice(0, 3).map((o) => [subset.filter((j) => j.kind === o.key).length, o]).filter(([k]) => k)
    setText(when, of.each || (parts.length > 1 ? inWords(parts.map(([k, o]) => amount(k, o))) + "." : ""))
    const count = { whole: 0, thin: 0, broken: 0, unlit: 0 }
    for (const j of subset) count[j.route.line]++
    const row = el(fine, "span", "vx-lines")
    const say = (kind, words) => count[kind] && mark(el(row, "span", ""), kind).after(words(count[kind]))
    say("whole", (k) => k + " documented")
    say("thin", (k) => k + " reported or probable")
    say("broken", (k) => k + " drawn between two life events, with no record of the trip")
    say("unlit", (k) => k + " in doubt")
  }
  // No journey is shown as chosen. Say why, and offer the way on.
  function standIn() {
    const j = waiting,
      name = s.nameOf(s.id)
    info.name.disabled = !own
    info.box.style.setProperty("--vx", j ? lineColor(j, s.light) : "var(--muted)")
    if (j) sayHow(j)
    else if (own) plainEyebrow("Selected person")
    else overviewWords()
    if (own) {
      setText(info.name, name)
      if (!j) setText(when, s.members && !s.places.some((n) => s.members.has(n)) ? s.outside || "Not among the people shown now." : "No journey is mapped for this person.")
      else setText(fine, "Dated by an event in " + j.as(s.id).year + ", so it is hidden while the year is " + s.year + ".")
    }
    info.name.setAttribute("aria-label", own ? "Open " + name : info.name.textContent)
    if (j) offer("Show full journey", () => onFull(j))
    else if (own) offer("Browse all journeys", () => onBrowse(true))
    else if (s.browsing) offer("Back to " + name, () => onBrowse(false))
    else offer()
    arrows.group.hidden = subset.length < 1
    place.hidden = true
  }
  function offer(text, go) {
    way.hidden = !text
    way.onclick = go || null
    setText(way, text || "")
    way.setAttribute("aria-label", text || "")
  }
  // A record's own place: where it is, what the record says happened there, how exactly the place is
  // known, and whether the record is about anyone here. Journeys belong to people and not to the
  // record, so they stand apart from it, and only those of people it is known to name are offered.
  function siteWords() {
    const { record, spot, trips, maybe } = site
    info.box.style.setProperty("--vx", site.tone)
    plainEyebrow([kindLabel(record), record.year].filter(Boolean).join(gap().slice(5)))
    setText(info.name, spot.label || "Place not known")
    info.name.disabled = !spot.place
    info.name.setAttribute("aria-label", (spot.name || "Place not known") + (spot.place ? ". See who was here" : ""))
    setText(when, spot.around)
    const how = el(party, "span", "vx-sure")
    if (spot.exact) mark(how, spot.exact === "town" ? "known" : "area")
    how.append(spot.words)
    setText(says, record.says || record.title)
    if (record.year > s.year) setText(fine, "Dated " + record.year + ", after the year shown, " + s.year + ".")
    if (maybe.length) {
      const row = el(apart, "div", "vx-maybe")
      mark(row, "unlit")
      const t = el(row, "span", "")
      el(t, "strong", "", LINKS.possible.label)
      const { n, why } = maybe[0]
      button(t, "", "Open " + s.nameOf(n), () => onOpen(null, n), s.nameOf(n) + (s.yearsOf(n) ? ", " + s.yearsOf(n) : ""))
      const said = record.says.toLowerCase().includes(why.toLowerCase().replace(/\.$/, ""))
      el(t, "small", "", [!said && why, !trips.length && "No journey is drawn from this record."].filter(Boolean).join(" "))
    } else if (record.doubtWhy) el(apart, "small", "", record.doubtWhy)
    apart.append(see)
    if (trips.length) {
      el(apart, "h4", "", trips.length > 1 ? "Journeys of the people it names" : "A journey of someone it names")
      for (const { j, n } of trips.slice(0, h < 320 ? 1 : small() ? 2 : 3)) {
        const { from, to, route } = j.as(n)
        const b = button(apart, "vx-trip", "Show the journey of " + s.nameOf(n) + " from " + from.title + " to " + to.title, () => pick(j, [n]))
        b.style.setProperty("--vx", lineColor(j.as(n), s.light))
        mark(b, route.line)
        const t = el(b, "span", "")
        el(t, "strong", "", s.nameOf(n))
        el(t, "small", "", from.label + " → " + to.label)
      }
    }
    arrows.group.hidden = true
  }
  function updateInfo() {
    const told0 = told(),
      proof = !s.playing && (site ? site.record : active && recordOf(active))
    see.hidden = !proof
    if (proof) {
      setText(see, site ? "See the record" : "See the " + proof.year + " record")
      see.setAttribute("aria-label", see.textContent + ": " + proof.title)
    }
    endRows.forEach((row, i) => {
      const end = told0?.[i ? "to" : "from"]
      row.hidden = !end
      row.replaceChildren()
      if (!end) return
      mark(row, end.mark, end.approx)
      const t = el(row, "span", "")
      el(t, "strong", "", end.title)
      el(t, "small", "", end.what)
      // "By 1821, by a grandson's account"
      if (end.what.startsWith("By ") && end.sure.word.startsWith("By ")) el(t, "i", "vx-on", plainly(end.sure.word))
      else el(t, "i", "", end.sure.word)
      row.setAttribute("aria-label", end.title + ". " + end.what + ". " + end.sure.word + ". Why?")
    })
    for (const n of [when, says, party, fine, apart]) n.replaceChildren()
    offer()
    if (site) return siteWords()
    // The record stands behind what the line says, so its button is there too.
    line.append(see)
    if (s.playing) {
      // pass() says how far the years have come.
      info.name.disabled = true
      info.box.style.setProperty("--vx", "var(--muted)")
      arrows.group.hidden = true
      return
    }
    if (told0) sayWhen(told0)
    if (!active) return standIn()
    if (s.full && s.later && !s.playing) offer("Back to " + s.year, () => onFull(null))
    info.name.disabled = false
    info.box.style.setProperty("--vx", lineColor(active, s.light))
    sayHow(active)
    const who = active === s.journey || lead() !== active.personId ? s.nameOf(lead()) : active.name
    setText(info.name, who)
    info.name.setAttribute("aria-label", "Open " + who)
    const more = others(active)
    if (more.length) {
      el(party, "span", "", "with")
      for (const n of more.slice(0, 3)) button(party, "", "Open " + s.nameOf(n), () => onOpen(active, n), s.nameOf(n))
      if (more.length > 3) el(party, "span", "", "and " + (more.length - 3) + " more")
    }
    const vague = [active.from, active.to].filter((l) => l.approx)
    const bits = [MEANS[active.route.line], active.route.text, active.legs.some((l) => l.line === "broken") && active.legs.length > 1 && MEANS.ways].filter(Boolean)
    if (s.full && s.later && !s.playing) bits.unshift("Shown in full. The year is still " + s.year + ".")
    if (vague.length) bits.push((vague.length > 1 ? "The soft lights stand" : "The soft light stands") + " for a whole county or region.")
    if (!active.as(lead()).solid) bits.push("From the shared tree only.")
    setText(fine, bits.join(" "))
    arrows.group.hidden = subset.length < 2
    place.hidden = false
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
  // Two separate things show in a mark. Its outline says how sure the place is, as a line does:
  // filled or whole, documented; whole and thin, by an account; broken, not proven; gray, in conflict.
  // Its size says how exactly the place is known: a point, or a soft patch as large as the area.
  const REACH = { town: 3, county: 20, region: 60, country: 150 }
  const reachOf = (loc) => (loc.km ??= !loc.approx ? 0 : /\b(county|parish|shire)\b|shire,/i.test(loc.place?.name || loc.title) ? REACH.county : loc.place?.region ? REACH.region : REACH.country)
  const patch = (km, least) => bound((r * km) / 6371, least, 74)
  function spot(c, u, v, kind, km, tone, k, a = 1) {
    const paper = s.light ? "#f7f9fc" : "#0a1220",
      sure = kind === "known" || kind === "area"
    if (kind === "unlit") tone = s.light ? "#6b7482" : "#8d97a8"
    c.save()
    c.globalCompositeOperation = "source-over"
    c.strokeStyle = tone
    const R = km ? patch(km, 8.5 * k) : (sure ? 3.7 : kind === "said" ? 4.5 : 5.2) * k
    c.beginPath()
    c.arc(u, v, R, 0, Math.PI * 2)
    if (km) {
      const glow = c.createRadialGradient(u, v, 0, u, v, R)
      glow.addColorStop(0, tone + (sure ? "a8" : "58"))
      glow.addColorStop(0.55, tone + (sure ? "62" : "30"))
      glow.addColorStop(1, tone + "0a")
      c.fillStyle = glow
      c.globalAlpha = a
    } else {
      // Small, an open middle would read as a black dot.
      c.fillStyle = sure ? (s.light ? tone : "#fff") : k < 0.9 ? tone + "50" : paper
      c.globalAlpha = a
    }
    c.fill()
    if (!sure && kind !== "said") {
      // Three gaps in a small ring, more in a large one, so a broken outline reads as broken at any size.
      const part = (Math.PI * 2 * R) / Math.max(3, Math.round(R / 2.2))
      c.setLineDash([part * 0.62, part * 0.38])
    } else c.setLineDash(SOLID)
    c.lineWidth = Math.max(1, (km ? 1.1 : kind === "known" ? 1.6 : 1.5) * k)
    c.globalAlpha = (km ? (k < 0.9 ? 0.35 : 0.8) : 1) * a
    c.stroke()
    c.restore()
  }
  const lit = new Map()
  const firmness = { known: 4, area: 3, said: 2, likely: 1, unlit: 0 }
  function light(u, v, end, j, power) {
    const key = Math.round(u / 7) * 8192 + Math.round(v / 7),
      had = lit.get(key)
    if (!had || firmness[end.mark] > firmness[had.end.mark]) lit.set(key, { u, v, end, j, power: Math.max(power, had?.power || 0) })
  }
  // calm, eased at both ends
  const settle = () => calm * calm * (3 - 2 * calm)
  // Where the family was: a light in every place, as large as the number of people. From far away
  // the lights of a region run together into one. Around a chosen journey they step back.
  const toneOf = (line) => (s.light ? tones[line].day : tones[line].base)
  // How large and how strong the lights are at this distance. From afar hundreds of them lie on one
  // another, so each is faint.
  const lightSize = () => bound(cam.zoom ** 0.42, 1, 3) * (small() ? 0.72 : 1) * Math.sqrt(base() / 640)
  const lightPower = () => 0.13 + 0.25 * bound((cam.zoom - 1.2) / 5, 0, 1)
  // The places of many people breathe, on the live layer.
  function breathing() {
    beacons.length = 0
    const k = settle(),
      size = lightSize()
    if (!s.gathering || k > 0.5) return
    for (const at of s.gathering.spots) {
      if (!(at.now > 7)) continue
      project(at)
      if (pz < 0.04 || px < -60 || px > w + 60 || py < -60 || py > h + 60) continue
      beacons.push({ u: px, v: py, r: (7 + 4.4 * Math.sqrt(at.now)) * size * 1.15, tone: toneOf(at.line), power: Math.min(1, pz * 5) * (1 - k), phase: px * 0.021 + py * 0.013 })
    }
  }
  // A place that somebody has just reached flares up while the years play, and stays lit.
  const FLARE = 1600
  let flares = []
  function flare(now) {
    if (!flares.length) return
    flares = flares.filter((at) => now - at.since < FLARE)
    const size = lightSize()
    for (const at of flares) {
      const t = (now - at.since) / FLARE
      project(at)
      if (pz < 0.04 || t < 0) continue
      const a = (1 - t) * (1 - t) * Math.min(1, pz * 5) * at.burst,
        R = (7 + 4.4 * Math.sqrt(at.now)) * size,
        tone = toneOf(at.line)
      shine(g, px, py, R * (1.1 + 0.9 * t), tone, 0.75 * a)
      shine(g, px, py, 5, s.light ? tone : "#ffffff", 0.8 * a)
    }
  }
  function marks(c) {
    const near = active && shape(active),
      k = settle()
    if (k < 0.02) return
    lit.clear()
    for (const [j, a] of strength) {
      if (j === active || a < 0.05) continue
      for (const end of [j.from, j.to]) {
        project(end)
        if (pz > 0.02 && px > -20 && px < w + 20 && py > -20 && py < h + 20) light(px, py, end, j, a)
      }
    }
    for (const { u, v, end, j, power } of lit.values()) {
      if (near && Math.min(Math.hypot(u - near.X, v - near.Y), Math.hypot(u - near.E, v - near.F)) < 9 + 12 * k) continue
      const tone = lineColor(j, s.light)
      spot(c, u, v, end.mark, k > 0.5 ? 0 : reachOf(end), tone, (j.solid ? 0.72 : 0.58) * (1 - 0.2 * k), k * power * (related.has(j) ? 0.55 : 0.24))
    }
  }
  // Closer by the people matter more than the lines between far places.
  const receding = () => (alone && !wide ? 1 : 1 - 0.8 * bound((cam.zoom - 2.6) / 4, 0, 1))
  // ---------- what the graphics chip draws
  // Every journey and every light is on the globe itself, so turning it or coming closer sends
  // nothing to the chip but where it stands. weave() writes down where they are and in which color.
  // stir() says how strongly each shows, and sends it only when that has changed.
  const KINDS = { broken: 0, thin: 1, whole: 2, unlit: 3 }
  const colorOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  let stirred = 0 // counts the changes, so the globe is drawn again for each
  function weave() {
    const all = s.journeys,
      n = all.reduce((k, j) => k + j.legs.length, 0),
      { position, ahead, tone, how, state } = scene.threads.open(n)
    let i = 0
    for (const j of all) {
      const color = colorOf(lineColor(j, s.light))
      j.at = i
      for (const leg of j.legs) {
        position.set((leg.from.v ??= vector(leg.from.xy)), i * 3)
        ahead.set((leg.to.v ??= vector(leg.to.xy)), i * 3)
        tone.set(color, i * 3)
        how.set([leg.bend ?? 0.75, leg.slant ?? 0, KINDS[leg.line], +j.solid], i * 4)
        state.set([-1, 0], i * 2)
        i++
      }
    }
    if (n) scene.threads.send()
    const spots = s.gathering?.spots || [],
      dots = scene.lights.open(spots.length)
    spots.forEach((at, i) => {
      dots.position.set((at.v ??= vector(at.xy)), i * 3)
      dots.tone.set(colorOf(toneOf(at.line)), i * 3)
      dots.count[i] = 0
    })
    if (spots.length) scene.lights.send()
    stirred++
  }
  function stir() {
    const state = scene.threads.array("state"),
      count = scene.lights.array("count")
    let changed = false
    const put = (list, i, v) => {
      if (Math.abs(list[i] - v) < 1e-3) return
      list[i] = v
      changed = true
    }
    if (s.journeys.length) {
      const seen = new Set(subset)
      for (const j of s.journeys)
        for (let i = j.at, k = 0; k < j.legs.length; k++, i++) {
          // The chosen one is drawn over this in full. It is here for the moments when the hand moves.
          const own = j === active && risen === 1
          put(state, i * 2, !seen.has(j) && !own ? -1 : own ? (drawnTo >= timing(j).total ? 1 : -1) : (strength.get(j) || 0) * (j === active ? 1 - risen : 1))
          put(state, i * 2 + 1, own ? 2 : related.has(j) ? 1 : 0)
        }
      if (changed) scene.threads.send("state")
    }
    if (changed) stirred++
    changed = false
    s.gathering?.spots.forEach((at, i) => put(count, i, at.now || 0))
    if (changed) scene.lights.send("count"), stirred++
  }
  const BROKEN = [11, 7],
    DIM = [2, 6],
    UNLIT = "#8d97a8"
  // The places breathe, each in its own time.
  function breathe(power) {
    for (let i = 0; i < beacons.length; i++) {
      const b = beacons[i],
        a = (0.5 + 0.5 * Math.sin(time.t * 0.9 + b.phase)) * b.power * power
      if (a > 0.02) shine(g, b.u, b.v, b.r, b.tone, 0.2 * a)
    }
  }
  const routePower = (q) => (s.light ? 0.88 : 1) * Math.min(1, q.deep * 9) * (s.playing || !chosen ? 1 : 0.62 + 0.38 * settle())
  // The chosen route, on the still layer, as much of it as has come after this many milliseconds.
  function route(c, j, elapsed, much = 1) {
    const tone = lineColor(j, s.light)
    timing(j)
    c.save()
    if (!s.light) c.globalCompositeOperation = "screen"
    for (const leg of j.legs) {
      const q = shape(leg),
        part = partOf(leg, elapsed)
      if (!q || !part) continue
      trim(q)
      const { line } = leg,
        shown = known(leg) ? part : 1,
        power = routePower(q) * much * (known(leg) ? 1 : part)
      if (line === "unlit") curve(c, q, 0, 1.6, 0.9 * power, UNLIT, 1, DIM)
      else if (line === "broken") {
        curve(c, q, 0, 7, 0.1 * power, tone)
        curve(c, q, 0, 1.9, 0.92 * power, tone, 1, BROKEN)
        if (!s.light) curve(c, q, -0.4, 0.7, 0.7 * power, "#fff", 1, BROKEN)
      } else if (line === "thin") {
        curve(c, q, 0, 16, 0.045 * power, tone, shown)
        curve(c, q, 0, 6, 0.13 * power, tone, shown)
        curve(c, q, 0, 1.5, 0.95 * power, tone, shown)
        if (!s.light) curve(c, q, -0.3, 0.6, 0.8 * power, "#fff", shown)
      } else {
        curve(c, q, 0, 30, 0.027 * power, tone, shown)
        curve(c, q, 0, 16, 0.05 * power, tone, shown)
        curve(c, q, 0, 7, 0.14 * power, tone, shown)
        curve(c, q, 0, 3, 0.26 * power, tone, shown)
        strands(c, q, 0.4 * power, tone, shown)
        curve(c, q, 0, 2.5, 0.95 * power, tone, shown)
        if (!s.light) curve(c, q, -0.48, 1, 0.9 * power, "#fff", shown)
      }
    }
    for (const end of [j.from, j.to]) {
      project(end)
      if (pz > 0.02 && end.mark !== "unlit") halo(c, px, py, 34, tone, 0.6 * (s.light ? 0.8 : 1) * much * Math.min(1, pz * 9))
    }
    c.restore()
  }
  // Fibers that twist about a stretch that a record documents, and no other. They lie still.
  function strands(c, q, opacity, tone, shown) {
    if (q.length < 80) return
    const steps = 44,
      wide = Math.min(9, q.length * 0.02)
    c.lineWidth = 0.6
    c.globalAlpha = opacity
    c.strokeStyle = tone
    c.beginPath()
    for (let k = 0; k < 9; k++)
      for (let i = 0; i <= steps; i++) {
        const t = q.a + ((Math.min(shown, q.b) - q.a) * i) / steps
        along(q, t, Math.sin(t * 13 + k * 0.7) * wide * Math.sin(Math.PI * Math.min(1, t * 1.02)))
        if (i) c.lineTo(px, py)
        else c.moveTo(px, py)
      }
    c.stroke()
  }
  // The light at the head of a stretch that is being drawn, and the place it reaches.
  function runner(j, elapsed) {
    const c = lineColor(j, s.light)
    g.save()
    if (!s.light) g.globalCompositeOperation = "screen"
    for (const leg of j.legs) {
      const since = elapsed - leg.starts
      if (!known(leg) || since <= 0 || since > leg.lasts + 420) continue
      const q = shape(leg)
      if (!q) continue
      const t = partOf(leg, elapsed),
        bright = Math.min(1, q.deep * 9, since / 160)
      if (since < leg.lasts) {
        g.lineWidth = 2.3
        g.strokeStyle = s.light ? c : "#e4ffff"
        for (let k = 1; k <= 14 && t - k * 0.011 > 0; k++) {
          g.beginPath()
          along(q, t - (k - 1) * 0.011)
          g.moveTo(px, py)
          along(q, t - k * 0.011)
          g.lineTo(px, py)
          g.globalAlpha = (1 - k / 14) * 0.93 * bright
          g.stroke()
        }
        along(q, t)
        const u = px,
          v = py
        shine(g, u, v, 18, c, bright)
        shine(g, u, v, 4.5, "#ffffff", bright)
      } else {
        const fade = 1 - (since - leg.lasts) / 420
        shine(g, q.E, q.F, 18 + 26 * (1 - fade), c, 0.9 * fade)
      }
    }
    g.restore()
  }
  // Drawn last, so no line crosses the open middle of a hollow mark. The ports on the way come with
  // the stretch that leads to them.
  function endMarks(j, elapsed) {
    const tone = lineColor(j, s.light)
    for (const end of [j.from, j.to]) {
      project(end)
      if (pz > 0.02) spot(g, px, py, end.mark, reachOf(end), tone, 1.12)
    }
    for (const leg of j.legs) {
      if (leg.to === j.to) continue
      project(leg.to)
      const a = bound((elapsed - leg.starts - leg.lasts * 0.8) / 200, 0, 1)
      if (pz > 0.02 && a) spot(g, px, py, leg.to.mark, 0, tone, 0.86, a)
    }
  }
  // A record's place, alone. Its light has the color of a line only when the record is known to be about them.
  function siteMark(g) {
    if (!site.loc) return
    project(site.loc)
    if (pz < 0.05) return
    const u = px,
      v = py,
      { exact, km } = site.spot
    halo(g, u, v, 46, site.tone, (s.light ? 0.34 : 0.5) * risen)
    spot(g, u, v, exact === "town" ? "known" : "area", exact === "town" ? 0 : km, site.tone, 1.25, risen)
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
  // Widths come from letter widths and two sample labels, so drawing never waits for the page.
  const ruler = document.createElement("canvas").getContext("2d")
  const sizes = new Map(),
    samples = new Map()
  function sample() {
    if (samples.size) return
    const kinds = [false, true].map((first) => {
      const b = el(labels, "button", "vx-pin" + (first ? " vx-chosen" : ""))
      b.style.visibility = "hidden"
      return [first, b, el(b, "b", "", "n"), el(b, "small", "", "n")]
    })
    for (const [first, b, ...parts] of kinds) {
      const [main, small] = parts.map((n) => {
        const c = getComputedStyle(n)
        return { font: c.fontWeight + " " + c.fontSize + " " + c.fontFamily, tight: parseFloat(c.letterSpacing) || 0, h: n.offsetHeight }
      })
      samples.set(first, { main, small, h: b.offsetHeight, bare: b.offsetHeight - (first ? small.h : 0) })
    }
    for (const [, b] of kinds) b.remove()
  }
  function widthOf(text, { font, tight }) {
    ruler.font = font
    return ruler.measureText(text).width + tight * text.length
  }
  // A chosen place has its second line under the name, any other beside it.
  function sizeOf(p) {
    let at = sizes.get(p.size)
    if (!at) {
      const m = samples.get(p.first),
        a = widthOf(p.words, m.main),
        b = p.more ? widthOf(p.more, m.small) : 0
      at = [Math.ceil(p.first ? Math.max(a, b) : a + (b && b + 6)) + 1, p.first && !p.more ? m.bare : m.h]
      sizes.set(p.size, at)
    }
    return at
  }
  const hits = (list, x0, y0, bw, bh) => {
    let n = 0
    for (const p of list) if (x0 < p.x + p.w + 5 && x0 + bw + 5 > p.x && y0 < p.y + p.h + 4 && y0 + bh + 4 > p.y) n++
    return n
  }
  // "Marsh County · possibly Hill End" is a name and a doubt. The doubt is said more quietly.
  const cutName = (label) => {
    const at = label.indexOf(" · ")
    return at < 0 ? [label, ""] : [label.slice(0, at), label.slice(at + 3)]
  }
  // Where a name can stand beside its light: close by first, all around, and further off only for the
  // two ends of a journey, with a hairline back to the light.
  function slotsFor(bw, bh, side, gap, far) {
    const X = bw / 2 + gap,
      Y = bh / 2 + gap - 2
    const near = [
      [side * X, 0],
      [0, Y],
      [0, -Y],
      [-side * X, 0],
      [side * (X - 4), Y * 0.72],
      [side * (X - 4), -Y * 0.72],
      [-side * (X - 4), Y * 0.72],
      [-side * (X - 4), -Y * 0.72],
    ]
    if (!far) return near
    for (const d of [22, 40, 62]) near.push([0, Y + d], [0, -Y - d], [side * (X * 0.7 + d), Y + d], [side * (X * 0.7 + d), -Y - d], [side * (X + d), 0], [-side * (X * 0.7 + d), Y + d], [-side * (X * 0.7 + d), -Y - d], [-side * (X + d), 0])
    return near
  }
  // ---------- who was where, from regions to people
  // Three distances: whole regions, then towns and counties, then the people of a place by name.
  const levelAt = (zoom) => (zoom < 2.2 ? 0 : zoom < (small() ? 8.5 : 7.5) ? 1 : 2)
  const ROW = coarse.matches ? 30 : 23
  const people = (n) => n + (n === 1 ? " person" : " people")
  // The names that can stand on the globe at this distance, those of the most people first.
  function gathered() {
    const level = levelAt(cam.zoom),
      out = []
    const seen = (at, margin) => {
      project(at)
      return pz > 0.12 && px > margin && px < w - margin && py > foot.top - 20 && py < h - 40
    }
    const name = (at, words, more, n, go, does, rows) => out.push({ loc: at, j: null, line: at.line, first: false, other: null, words, more, X: px, Y: py, pull: n, x: 0, y: 0, w: 0, h: 0, dx: 0, dy: 0, far: false, shown: false, size: words + "|" + more + "|false", go, does, rowsOf: rows, rows: null, light: level ? 7 : 5 + Math.sqrt(n) })
    if (!level) {
      const least = Math.max(1, ...s.gathering.regions.map((at) => byThen(at.people, s.year))) / 25
      for (const at of s.gathering.regions) {
        const n = byThen(at.people, s.year)
        at.title ??= at.name
        // A few people among hundreds are a light without a name until one comes closer.
        if (n >= least && seen(at, 4)) name(at, at.name, people(n), n, () => flyOver(at.spots), "Closer")
      }
      return out
    }
    // Places that stand together share a name until they come apart, and are counted together.
    const near = small() ? 34 : 46,
      heads = []
    // A whole state or country gives its name to nothing around it, so those come last.
    for (const at of s.gathering.spots.concat().sort((a, b) => !a.place.region - !b.place.region)) {
      const broad = !at.place.region // only the state or the country is known
      if (!at.now || (broad && level === 2) || !seen(at, 4)) continue
      const X = px,
        Y = py,
        head = level === 1 && heads.find((o) => Math.hypot(o.X - X, o.Y - Y) < near)
      if (head) head.spots.push(at)
      else heads.push({ X, Y, at, spots: [at] })
    }
    for (const { X, Y, at, spots } of heads) {
      const broad = !at.place.region
      px = X
      py = Y
      const all = new Set(spots.flatMap((o) => o.people.slice(0, o.now).map((p) => p.n)))
      const more = (spots.length > 1 ? "and nearby, " : "") + people(all.size) + (broad && spots.length < 2 ? ", town not known" : "")
      // Where the town is not known the name comes last: there is no such spot.
      if (level === 1) name(at, at.name, more, broad ? 0.5 : all.size, spots.length > 1 ? () => flyOver(spots) : () => closeTo(at), "Closer")
      else name(at, at.name, more, all.size / (1 + Math.hypot(X - w / 2, Y - middle()) / 160), () => onPlace(at.place), "See who was here", () => rowsOf(at))
    }
    return out
  }
  // The people of a place, those with most to tell first, and then its records.
  function rowsOf(at) {
    const room = small() ? (cam.zoom > 14 ? 5 : 3) : cam.zoom > 14 ? 5 : 4,
      who = at.people.slice(0, at.now).sort((a, b) => s.tells(b.n) - s.tells(a.n) || a.year - b.year),
      papers = at.records.filter((r) => !r.year || r.year <= s.year).slice(0, small() ? 1 : 2),
      rows = who.slice(0, room).map(({ n, year, what }) => ({ text: s.nameOf(n), more: what + " " + year, does: "Open " + s.nameOf(n), go: () => onOpen(null, n) }))
    if (who.length > room) rows.push({ text: "and " + (who.length - room) + " more", paper: true, does: "See everyone who was here", go: () => onPlace(at.place) })
    for (const r of papers) rows.push({ text: [r.year, r.kind === "Other" ? "record" : r.kind.toLowerCase()].filter(Boolean).join(" ") + " ↗", paper: true, does: "Read: " + r.title, go: () => onRecord(r) })
    return rows
  }
  function writeRows(b, p) {
    if (!p.rows) return b._rows && (b._rows.hidden = true)
    b._rows ??= el(labels, "div", "vx-rows")
    b._rowsFor = p
    const key = p.rows.map((r) => r.text + r.more).join("|")
    if (b._rowed !== key) {
      b._rowed = key
      b._rows.replaceChildren()
      for (const r of p.rows) {
        const row = button(b._rows, r.paper ? "vx-source" : "", r.does, r.go, r.text)
        if (r.more) el(row, "small", "", r.more)
      }
    }
    b._rows.dataset.at = p.x + p.w / 2 < p.X ? "left" : "right"
    b._rows.style.width = p.w + "px"
    b._rows.hidden = false
  }
  // Comes so close that all of these places are in the clear part of the frame.
  function flyOver(spots) {
    const v = spots.map((o) => (o.v ??= vector(o.xy))),
      mid = [0, 1, 2].map((i) => v.reduce((a, q, k) => a + q[i] * Math.sqrt(spots[k].now || 1), 0)),
      size = Math.hypot(...mid),
      far = Math.max(0.012, ...v.map((q) => Math.acos(bound((q[0] * mid[0] + q[1] * mid[1] + q[2] * mid[2]) / size, -1, 1))))
    const c = clearings()[0],
      zoom = (Math.min(c[2] - c[0], c[3] - c[1]) * 0.62) / (base() * Math.min(far, 0.2))
    // From a region to its towns, and only then to the people: each step shows the next thing.
    lookAt({ lat: Math.asin(mid[1] / size), lon: Math.atan2(mid[0], mid[2]) }, bound(zoom, Math.max(2.8, cam.zoom * 1.5), levelAt(cam.zoom) ? 18 : small() ? 7 : 5.6))
  }
  const closeTo = (at) => lookAt({ lat: at.xy[1] * deg, lon: at.xy[0] * deg }, Math.max(9.5, cam.zoom * 1.6))
  function lookAt(place, zoom, ms, c = clearings()[0]) {
    const was = { ...cam }
    cam.zoom = Math.min(zoom, 34)
    putAt(place, (c[0] + c[2]) / 2, (c[1] + c[3]) / 2)
    const view = { ...cam }
    Object.assign(cam, was)
    stand()
    framed = false
    fly(view, ms)
  }
  // Chooses which places get a name and where each name stands.
  function plan(inPieces) {
    later = []
    const k = alone && !wide && !s.playing
    const fixed = foot.lines || [
        { x: 0, y: foot.y - 8, w: Math.min(foot.right + 20, w * 0.9), h: h },
        { x: foot.tools, y: 0, w: w, h: foot.under },
        { x: 0, y: 0, w: foot.scopes, h: foot.top - 8 },
        { x: w - 190, y: h - 92, w: 190, h: 92 },
      ],
      // Between the lines of the words only where nothing else is free.
      soft = foot.lines ? Array(4).fill({ x: 0, y: foot.y, w: foot.right, h: h }) : []
    const strew = (leg, from, to, by, size) => {
      const q = shape(leg)
      if (q) for (let t = from; t <= to; t += by) along(q, t), soft.push({ x: px - size, y: py - size, w: size * 2, h: size * 2 })
    }
    if (active) for (const leg of active.legs) strew(leg, 0, 1, 0.05, 7)
    // From afar a name keeps off the lines. Closer by they are faint, and names may cross them.
    else if (!site && !levelAt(cam.zoom)) for (const j of drawn) for (const leg of j.legs) strew(leg, 0.12, 0.9, 0.095, 4)
    // Every place of the journeys on the globe once, with how much of the family stands there.
    const seen = new Map(),
      wanted = []
    const want = (loc, j, first, other, more) => {
      const key = loc.place?.i ?? loc,
        had = seen.get(key)
      if (had) {
        had.pull += j.weight
        return
      }
      project(loc)
      if (pz < 0.06 || (!first && (px < 6 || px > w - 6 || py < 6 || py > h - 30))) return
      const [words, doubt] = cutName(first || loc.label.length < 34 ? loc.label : loc.short),
        item = { loc, j, first, other, words, more: [doubt, more].filter(Boolean).join(" · "), X: px, Y: py, pull: j.weight + (first ? 1e4 : loc.port ? 1e3 : 0), x: 0, y: 0, w: 0, h: 0, dx: 0, dy: 0, far: false, shown: false }
      item.size = item.words + "|" + item.more + "|" + first
      seen.set(key, item)
      wanted.push(item)
    }
    const crowded = !k && s.gathering
    if (crowded) wanted.push(...gathered())
    if (site?.loc) want(site.loc, site, true, null, "")
    if (active) {
      // Where the account of the crossing says when they came, that is the year.
      const { first, year: event, route } = active.as(lead()),
        year = active.legs.length === 1 && active.route.line !== "broken" ? route.year || event : event
      want(active.from, active, true, active.to, String(first))
      want(active.to, active, true, active.from, String(year))
      // The ports on the way are named where there is room.
      for (const leg of active.legs) if (leg.to !== active.to) want(leg.to, active, false, null, leg.to.when)
    }
    wanted.sort((a, b) => b.pull - a.pull)
    // Places that stand together at this distance share the light, and the one where most of the
    // family's journeys meet gives its name. Closer by they come apart, and more of them are named.
    const level = levelAt(cam.zoom),
      most = small() ? [6, 7, 4][level] : [13, 14, 7][level],
      close = small() ? 30 : 40,
      next = []
    let listed = 0
    for (const p of wanted) {
      if (!p.first && (next.length >= most || next.some((o) => Math.hypot(o.X - p.X, o.Y - p.Y) < (p.loc.port ? 12 : close)))) continue
      let b = pins.get(p.loc.place?.i ?? p.loc.title)
      if (!b) {
        b = button(labels, "vx-pin", "", () => (b._go ? b._go() : b._loc.place && onPlace(b._loc.place)))
        b.hidden = true
        b._main = el(b, "b", "")
        b._more = el(b, "small", "")
        pins.set(p.loc.place?.i ?? p.loc.title, b)
        tells(b, () => b._loc.sure && b._loc)
      }
      p.b = b
      p.was = b._first === p.first ? (b._slot ?? null) : null
      const [hw, hh] = sizeOf(p)
      let bw = hw,
        bh = hh
      // From close by the people and the records stand under the name of their place, for as many
      // places as have room for it.
      p.rows = p.rowsOf && listed < (small() ? 2 : 3) ? p.rowsOf() : null
      if (p.rows) {
        for (const row of p.rows) bw = Math.max(bw, Math.ceil(widthOf(row.text + " " + (row.more || ""), samples.get(false).main)) + 2)
        bh += p.rows.length * ROW
      }
      let side = p.X < w / 2 ? -1 : 1
      if (p.other) {
        project(p.other)
        side = p.X < px ? -1 : 1
      }
      const light = p.light || (p.loc.approx || p.loc.km ? patch(reachOf(p.loc), 9) : 5),
        gap = light + (p.first ? 9 : 6)
      let slots = slotsFor(bw, bh, side, gap, p.first),
        best = null
      // A name stays where it was if that still works.
      for (let n = p.was != null ? -1 : 0; n < slots.length || (p.rows && (!best || best.cost > 12)); n++) {
        if (n >= slots.length) {
          // No room for all of them. The name of the place alone then.
          p.rows = best = null
          bw = hw
          bh = hh
          slots = slotsFor(bw, bh, side, gap, p.first)
          n = 0
        }
        const i = n < 0 ? p.was : n,
          [dx, dy] = slots[i]
        const x0 = bound(p.X + dx - bw / 2, 8, w - bw - 8),
          y0 = bound(p.Y + dy - bh / 2, 7, h - bh - 12)
        if (x0 - 5 < p.X && p.X < x0 + bw + 5 && y0 - 4 < p.Y && p.Y < y0 + bh + 4) continue
        const cost = 100 * hits(fixed, x0, y0, bw, bh) + 100 * hits(next, x0, y0, bw, bh) + 4 * hits(soft, x0, y0, bw, bh)
        if (!best || cost < best.cost) best = { cost, x0, y0, slot: i }
        if (!cost) break
      }
      // The two ends are always named. Anything else needs a place that is free, or nearly.
      if (!best || (best.cost > 12 && !p.first)) continue
      if (p.rows) listed++
      p.w = bw
      p.h = bh
      p.hw = hw
      p.x = best.x0
      p.y = best.y0
      p.dx = best.x0 - p.X
      p.dy = best.y0 - p.Y
      p.far = Math.hypot(Math.max(p.x - p.X, 0, p.X - p.x - bw), Math.max(p.y - p.Y, 0, p.Y - p.y - bh)) > gap + 10
      b._slot = best.slot
      b._first = p.first
      b._go = p.go || null
      p.top = hh
      if (inPieces && p.rows) {
        if (b._rows) b._rows.hidden = true
        later.push(() => writeRows(b, p))
      } else writeRows(b, p)
      if (b._words !== p.size) {
        b._words = p.size
        setText(b._main, p.words)
        setText(b._more, p.more)
      }
      if (b._loc !== p.loc) {
        b._loc = p.loc
        if (!p.go) b.setAttribute("aria-label", p.loc.title + (p.loc.sure ? ". " + p.loc.sure.word : "") + (p.loc.place ? ". See who was here" : ""))
      }
      if (p.go) b.setAttribute("aria-label", p.loc.title + ", " + p.more + ". " + p.does)
      b.classList.toggle("vx-chosen", p.first)
      b.dataset.at = p.x + bw < p.X ? "left" : p.x > p.X ? "right" : "middle"
      b.style.setProperty("--vx", (p.tone = p.line != null ? toneOf(p.line) : lineColor(p.j, s.light)))
      next.push(p)
    }
    const keep = new Set(next.map((p) => p.b))
    for (const b of pins.values())
      if (!keep.has(b)) {
        b._slot = null
        if (!b.hidden) b.hidden = true
        if (b._rows) b._rows.hidden = true
      }
    placed = next
  }
  // Every frame: the names travel with their marks. Each is a layer of its own that the graphics chip
  // moves, on whole pixels, so nothing is written anew while the globe turns.
  const crisp = (v) => Math.round(v * grid) / grid
  let grid = 1
  function carry() {
    grid = window.devicePixelRatio || 1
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
      if (p.rows && p.b._rowsFor === p) {
        p.b._rows.hidden = !ok
        if (ok) p.b._rows.style.transform = "translate3d(" + crisp(p.x) + "px," + crisp(p.y + p.top) + "px,0)"
      }
      if (ok) p.b.style.transform = "translate3d(" + crisp(p.x + (p.rows && p.x + p.w / 2 < p.X ? p.w - p.hw : 0)) + "px," + crisp(p.y) + "px,0)"
    }
  }
  // A hairline back to the light, only for a name that had to stand away from it.
  function leaders(g) {
    g.lineWidth = 0.8
    for (const p of placed) {
      if (!p.shown || !p.far) continue
      const endX = bound(p.X, p.x + 3, p.x + p.w - 3),
        endY = bound(p.Y, p.y + 3, p.y + p.h - 3)
      const gap = Math.min(1, ((p.loc.approx ? patch(reachOf(p.loc), 9) : 5) + 3) / (Math.hypot(endX - p.X, endY - p.Y) || 1))
      g.beginPath()
      g.moveTo(p.X + (endX - p.X) * gap, p.Y + (endY - p.Y) * gap)
      g.lineTo(endX, endY)
      g.strokeStyle = p.tone
      g.globalAlpha = 0.6
      g.stroke()
    }
  }
  function choose() {
    // Draw as many as stay readable: long routes on screen first, then well documented ones.
    const room = s.playing ? (small() ? 8 : 16) : small() ? 22 : 46
    drawn = (s.playing ? subset.filter((j) => j !== active && madeIn(j) > s.year - RECENT) : subset)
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
  // While a hand turns the globe or comes closer, the graphics chip alone draws. What the page itself
  // draws, the chosen route and the names of the states, is a picture that is only moved and
  // stretched with the globe, and gives way as it grows. When the hand has rested for a moment
  // everything is put in order, one thing in each frame: see tidyUp().
  const REST = 120
  function follow(now) {
    laid.from ??= now
    let zoom = cam.zoom / laid.cam.zoom,
      a = zoom,
      b = 0,
      e = 0,
      f = 0
    const q = active && laid.ends && shape(active)
    if (q) {
      // Both ends of the journey stay in their places.
      const [X, Y, E, F] = laid.ends,
        dx = E - X,
        dy = F - Y,
        size = dx * dx + dy * dy || 1
      a = ((q.E - q.X) * dx + (q.F - q.Y) * dy) / size
      b = ((q.F - q.Y) * dx - (q.E - q.X) * dy) / size
      e = q.X - a * X + b * Y
      f = q.Y - b * X - a * Y
    } else {
      laid.hold ??= within(laid.cam, () => {
        const [X, Y] = gripped || [w / 2, middle()],
          at = placeAt(X, Y)
        return { X, Y, v: at && vector([at.lon / deg, at.lat / deg]) }
      })
      const { X, Y, v } = laid.hold
      if (v) look(v)
      e = (v ? px : X) - a * X
      f = (v ? py : Y) - a * Y
    }
    // An arc does not grow evenly, so a stretched one soon parts from the true one, which the chip
    // draws. The chosen route therefore changes over to the chip's at once.
    const far = Math.abs(Math.log2(Math.hypot(a, b) || 1))
    still.style.opacity = overlay.style.opacity = (1 - (q ? Math.max(bound((now - laid.from) / 120, 0, 1), bound(far / 0.12, 0, 1)) : bound((far - 0.12) / 0.6, 0, 1))).toFixed(3)
    still.style.transform = overlay.style.transform = "matrix(" + [a, b, -b, a, e, f].map((v) => v.toFixed(4)).join() + ")"
  }
  function tidyUp() {
    stand()
    if (unsettled === 1) choose()
    else if (unsettled === 2) plan(true)
    else if (later.length) {
      later.shift()()
      return (dirty = true)
    } else {
      planned = true
      planAt = performance.now()
      picked = tickAt
      unsettled = 0
      dirty = true
      return
    }
    unsettled++
    restir = true
  }
  let later = [] // rows of names that are still to be written
  function paint() {
    const near = active && shape(active)
    if (near) {
      strokes[0] = near.X
      strokes[1] = near.Y
      strokes[2] = near.E
      strokes[3] = near.F
    } else if (site?.loc) {
      project(site.loc)
      strokes[0] = strokes[2] = px
      strokes[1] = strokes[3] = py
    }
    // While a line draws itself the globe behind it does not change, and is left as it is.
    const k = settle(),
      aside = receding(),
      ends = near || site?.loc ? strokes : null,
      ground = [w, h, cam.lat, cam.lon, cam.zoom, k, bloom, s.light, s.lightGain, stirred, chosen, ends?.join()].join()
    if (ground === grounded) return
    grounded = ground
    scene.draw({ w, h, x, y, r, lat: cam.lat, lon: cam.lon, light: s.light, lightGain: s.lightGain, zoom: cam.zoom, calm: k, ends, family: { bloom, near: aside, chosen: chosen && cam.zoom > 2.4 ? 0.5 + 0.35 * k : 1, size: lightSize(), each: lightPower() } })
  }
  function frame(now) {
    raf = 0
    if (host.hidden || !w) return
    const alive = allowedMotion(),
      calmTo = alone && !wide && !s.playing ? 1 : 0,
      hand = !moving && !bare && !!laid && (!!coast || now - handAt < REST),
      bloomTo = moving || hand ? 0 : 1
    if (voyage) homeward(now)
    const changing = calm !== calmTo || !!moving || risen < 1 || !planned
    if (!dirty && !changing && !hand && !unsettled && !restir && !fading && bloom === bloomTo && !time.due(now)) return queue()
    const dt = Math.min(90, now - last)
    last = now
    time.beat(now, !alive)
    const ease = (v, to, ms) => (alive ? (to > v ? Math.min(to, v + dt / ms) : Math.max(to, v - dt / ms)) : to)
    bloom = ease(bloom, bloomTo, 220)
    if (hand) {
      if (coast) {
        cam.lon += coast.lon * dt
        cam.lat = bound(cam.lat + coast.lat * dt, -1.5, 1.5)
        const slow = Math.exp(-dt / 260)
        coast.lon *= slow
        coast.lat *= slow
        handAt = now
        unsettled = 1
        if (Math.hypot(coast.lon, coast.lat) * base() * cam.zoom < 0.02) coast = null
      }
      later = []
      if (active && drawnTo < timing(active).total) {
        // The hand came while the route was still drawing itself. Now all of it is there.
        drawnTo = timing(active).total
        stir()
      }
      stand()
      paint()
      carry()
      follow(now)
      return queue()
    }
    const whole = active ? timing(active).total : 0,
      shown = bare ? 0 : !alive || !(chosen || voyage) || wide || (s.playing && !voyage) ? whole : bound(now - revealAt, 0, whole)
    if (bare) glowing = 0
    else if (alive) glowing = Math.min(1, glowing + dt / 1400)
    const moved = alive ? glowing * glowing * (3 - 2 * glowing) : 0
    if (changing || shown !== drawnTo) dirty = true
    if (moving) unsettled = 0
    drawnTo = shown
    calm = ease(calm, calmTo, 420)
    risen = ease(risen, 1, 320)
    if (risen === 1) ebbing = null
    if (moving) travel(now)
    if (unsettled && planned) tidyUp()
    if (dirty || restir || fading || bloom !== bloomWas || picked !== tickAt) {
      bloomWas = bloom
      stand()
      if (!planned) {
        within(moving?.end || cam, () => {
          choose()
          plan()
        })
        planned = true
        unsettled = 0
        picked = tickAt
        planAt = now
        dirty = true
      } else if (picked !== tickAt) {
        // A year has passed. The new journeys are taken up at once, the names a little later.
        within(moving?.end || cam, choose)
        picked = tickAt
      }
      for (const j of drawn) if (!strength.has(j)) strength.set(j, fresh ? 1 : 0)
      fresh = false
      fading = false
      for (const [j, a] of strength) {
        const to = inDrawn.has(j) ? 1 : 0,
          v = ease(a, to, s.playing && !to ? 1500 : 260)
        if (v !== a) strength.set(j, v)
        if (v !== to) fading = true
        if (!v && !to) strength.delete(j)
      }
      stir()
      paint()
      breathing()
      restir = false
    }
    // Not while things are being put in order: the picture stays stretched until its turn comes.
    if (dirty && !unsettled) {
      b2.clearRect(0, 0, w, h)
      b2.save()
      if (!s.light) b2.globalCompositeOperation = "lighter"
      marks(b2)
      b2.restore()
      carry()
      nameStates(b2)
      if (ebbing) route(b2, ebbing, 1e5, 1 - risen)
      if (active) route(b2, active, shown, risen)
      if (site) siteMark(b2)
      if (!bare) leaders(b2)
      b2.globalAlpha = 1
      dirty = false
      const q = active && shape(active)
      laid = { cam: { ...cam }, ends: q ? [q.X, q.Y, q.E, q.F] : null, hold: null }
      if (still.style.transform) still.style.transform = overlay.style.transform = still.style.opacity = overlay.style.opacity = ""
    } else if (unsettled) {
      carry()
      return queue()
    }
    const lively = !!active || (moved > 0 && bloom * (1 - settle()) * moved > 0.02)
    if (lively || livelier) g.clearRect(0, 0, w, h)
    livelier = lively
    const breath = moved * bloom * (1 - settle())
    if (breath > 0.02) {
      g.save()
      if (!s.light) g.globalCompositeOperation = "lighter"
      breathe(breath)
      if (s.playing) flare(now)
      g.restore()
    }
    if (active) {
      if (shown < whole && alive) runner(active, shown)
      endMarks(active, shown)
    }
    g.globalAlpha = 1
    if (bare) return
    // Around one journey or place the picture is still, and with motion turned off it always is: then
    // no more frames are drawn until something happens.
    if ((alive && !(alone && !wide && !s.playing)) || moving || unsettled || fading || risen < 1 || shown < whole || calm !== calmTo || bloom !== bloomTo) queue()
  }
  // The visitor turned or zoomed the globe.
  function resume(X, Y) {
    const now = performance.now()
    if (!unsettled || now - handAt > REST) gripped = X == null ? null : [X, Y]
    handAt = now
    unsettled = 1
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
      if (!j) continue
      for (const end of j === active ? [j.from, j.to, ...j.legs.map((l) => l.to)] : [j.from, j.to]) {
        project(end)
        if (pz < 0.05) continue
        const u = px,
          v = py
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
    if (hit) openTip(spotted, hit.end, [hit.u, hit.v, hit.j])
    else if (tipFor === spotted) closeTip()
  })
  globe.addEventListener("pointerleave", () => tipFor === spotted && !held && closeTip())
  let tapped = 0
  globe.onpointerdown = (e) => {
    if (e.button !== 0) return
    // The globe stops under a finger at once, wherever it was going.
    takeOver()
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
    resume(mx - corner.left, my - corner.top)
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
        openTip(spotted, end.end, [end.u, end.v, end.j])
        held = true
        return resume()
      }
      // Closer by, the lights themselves answer: a town comes nearer, a place says who was there.
      if (!alone && s.gathering && levelAt(cam.zoom)) {
        let light = null
        for (const at of s.gathering.spots) {
          if (!at.now) continue
          project(at)
          const d = Math.hypot(tx - px, ty - py) - Math.sqrt(at.now) * 2
          if (pz > 0.05 && d < (light?.d ?? 14)) light = { d, at }
        }
        if (light) return levelAt(cam.zoom) === 1 ? closeTo(light.at) : onPlace(light.at.place)
      }
      let best = null
      for (const j of site ? [] : subset)
        for (const leg of j.legs) {
          const q = shape(leg)
          if (!q || !q.inside) continue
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
      takeOver()
      if (tipFor) closeTip()
      closeOn(factor, X, Y)
      resume(X, Y)
    },
  })
  // A wheel or a trackpad works over the names too.
  labels.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault()
      globe.dispatchEvent(new WheelEvent("wheel", e))
    },
    { passive: false },
  )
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
    const siteBefore = site
    site = s.playing ? null : s.site || null
    if (site) site.loc = site.spot.xy ? { ...site.spot, title: site.spot.name, approx: site.spot.exact !== "town" } : null
    const open = s.journeys.filter((j) => madeIn(j) <= s.year)
    if (!s.playing || !before?.playing || s.year % 3 === 0) scopeButtons.forEach((b, i) => {
      const { key, name, each } = SCOPES[i],
        of = (j) => key === "all" || key === j.kind,
        n = open.filter(of).length
      // A kind of journey that nobody here ever made is not offered.
      b.hidden = key === "europe" && !s.journeys.some(of)
      b.setAttribute("aria-pressed", String(!site && s.scope === key))
      b.setAttribute("aria-label", name + ", " + n + (each ? ". " + each : ""))
      setText(b.lastChild, String(n))
    })
    journeys = s.journeys
    subset = site ? [] : open.filter(fits)
    count()
    if (tipFor) closeTip()
    // Only the selected person's journey is ever shown as chosen. While nobody has been picked,
    // the map shows them all.
    waiting = !site && !s.playing && !s.browsing && s.journey && s.later && !s.full ? s.journey : null
    const shownBefore = active
    if (!s.playing) voyage = null
    if (s.playing) active = voyage?.j || null
    else if (site || s.browsing || waiting) active = null
    else active = s.journey || null
    if ((active !== shownBefore || site?.record !== siteBefore?.record) && before) {
      ebbing = shownBefore || null
      risen = 0
    }
    own = !site && (!!waiting || (!active && !s.playing && !s.browsing && s.touched))
    if (active && !subset.includes(active)) subset = [...subset, active].sort((a, b) => a.year - b.year)
    // While the years play most of them bring no journey, and then nothing here changes.
    const key = s.playing && [s.scope, s.filter, s.light, s.id, !!s.details, w, h].join("|")
    if (key && key === shownKey) {
      pass()
      active = voyage?.j || null
      if (active && active !== shownBefore) risen = 0
      return queue()
    }
    shownKey = key
    takeSides()
    weave()
    // While the years play the new words are measured with the next ones, when the page has long
    // laid them out. Asking at once would make it do that in the middle of a frame.
    if (unmeasured) measure()
    updateInfo()
    if (s.playing) pass(!before?.playing)
    if (s.playing && foot.y) unmeasured = true
    else measure()
    chosen = !!active && (active === s.journey || active.people.includes(s.id))
    alone = !!site || chosen || own
    const wanted = site ? "site " + site.record.id : chosen ? active.id : waiting?.id || null,
      now = performance.now()
    related = new Set(active ? s.journeys.filter((j) => j !== active && j.party.some((n) => active.party.includes(n))) : [])
    changed()
    if (wanted && wanted !== lastFocus && !s.playing) {
      wide = false
      if (site) standOn(site, before ? undefined : 0)
      else focus(active || waiting, before ? undefined : 0)
      begin(now)
    } else if (!wanted && before && (before.scope !== s.scope || (lastFocus && !s.playing))) s.scope === "land" ? overview() : reset()
    else if (resized && framed && (site || active || waiting)) site ? standOn(site, 0) : focus(active || waiting, 0)
    lastFocus = wanted
    queue()
    if (areas.length && !stamped) early ||= setTimeout(() => (window.requestIdleCallback || setTimeout)(stampNames), 900)
  }
  // On a low page the journey stands close beside the words. There a name keeps off each line of them,
  // and even more off the controls, which would hide it.
  const spanOf = (e) => ({ x: e.offsetLeft, y: e.offsetTop, w: e.offsetWidth, h: e.offsetHeight })
  function linesOf(box) {
    const from = host.getBoundingClientRect(),
      range = document.createRange()
    return [...box.querySelectorAll("*")]
      .filter((e) => e.offsetHeight && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()))
      .map((e) => {
        if (e.localName !== "button") range.selectNodeContents(e)
        const r = (e.localName === "button" ? e : range).getBoundingClientRect()
        return { x: r.left - from.left, y: r.top - from.top, w: r.width, h: r.height }
      })
  }
  // Where the words end and the clear part of the frame begins. Read here, never while drawing.
  let footed = ""
  let foot = { y: 0, top: 0, right: 0, tools: 0, under: 0, scopes: 0 }
  let unmeasured = false
  function measure() {
    unmeasured = false
    sample()
    // With a profile open on a phone the words are put away and the whole strip is clear.
    const words = info.box.offsetHeight > 0
    foot = { y: words ? info.box.offsetTop : h - 6, top: scopes.offsetTop + scopes.offsetHeight + 6, right: info.box.offsetLeft + info.box.offsetWidth, scopes: scopes.offsetLeft + scopes.offsetWidth + 12, tools: zoom.offsetLeft - 4, under: zoom.offsetTop + zoom.offsetHeight + 4, lines: h < 320 ? [...(words ? linesOf(info.box) : []), ...[arrows.group, scopes, zoom].map(spanOf).flatMap((r) => [r, r])] : null }
    const rise = h - foot.y + "px"
    if (rise !== footed) host.style.setProperty("--vx-foot", (footed = rise))
  }
  // A record rises from its own place, and sinks back to it.
  function standing(box) {
    if (!site?.loc) return null
    project(site.loc)
    return pz > 0.05 ? [box.left + px, box.top + py] : null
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
      calm = alone && !wide && !s.playing ? 1 : 0
      bloom = 1
      cancelAnimationFrame(raf)
      frame(performance.now())
    }
    const box = host.getBoundingClientRect(),
      q = active && chosen && shape(active),
      strand = []
    if (q) {
      // Close up, most of a long journey is out of sight, and there is nothing to follow.
      if (q.inside && q.length < 3 * Math.max(w, h))
        for (const leg of active.legs) {
          const part = shape(leg)
          if (part) for (let i = 0; i <= 40; i += active.legs.length) along(part, i / 40), strand.push([box.left + px, box.top + py])
        }
    } else {
      // Without a journey to light, the strand ends as the short stroke beside the words.
      strand.push(...dashOf(info.eyebrow))
    }
    return {
      id: !site && (active || own) ? lead() : null,
      line: strand.length ? strand : null,
      broken: q && !active.legs.some(known) ? BROKEN : null,
      name: !site && info.name.offsetWidth ? info.name : null,
      later: [labels, info.eyebrow, line, says, ends, apart, fine, way, arrows.group],
      mark: q ? [box.left + q.E, box.top + q.F] : standing(box),
      land() {
        bare = false
        const now = performance.now()
        revealAt = now - 1e5
        dirty = true
        queue()
      },
    }
  }
  return {
    update,
    carry: passing,
    focus: pick,
    // How fast the years may go: slowly while a voyage is on its way.
    pace: () => (voyage && !handed ? 0.22 : 1),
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
      grounded = ""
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
