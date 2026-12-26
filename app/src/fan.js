// The live app's glass fan. glass.js draws every ancestor as a cell of lit or dark glass;
// this file keeps the angles, the names, the camera and the life of each cell through time.
//
// The fan has two shapes. Whole, everyone has a part of the circle. With someone chosen, their part
// opens: it widens and stands out further, and the others close up like the folds of a fan. aim() works
// out where everything belongs, and everything goes there on springs of one strength, the camera too.
// So it is one movement, and a new aim halfway turns it round without a jump.
import { mountGlass, SETS } from "./glass.js"
import { panZoom } from "./gestures.js"
import { clock } from "./pulse.js"
import { ease as strain } from "./ease.js"
import { bound, button, el, reducedMotion, release, setText, sharpness } from "./shared.js"
import { tones } from "./settings.js"
import { gen, branchOf, EVIDENCE, lightingYears } from "./data.js"

const PAIR = [...tones.map((t) => t.fan), ["#8b94a6", "#d5dbe6"]]
const PROOF = [["#0fc795", "#4be8b8"], ["#2f74ff", "#58a8ff"], ["#7d8696", "#a9b2c0"], ["#ff3f6b", "#ff7d8d"], PAIR[4]]
const PROOF_AT = { Confirmed: 0, Probable: 1, "Shared tree only": 2, Conflict: 3 }
const HEX = [...tones.map((t) => t.name), "#9aa3b2"]
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
const FACE = '"Helvetica Neue", Arial, sans-serif'
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const lineOf = (n) => branchOf(n) ?? 4
const mix = (a, b, t) => a + (b - a) * t
const holds = (a, b) => b >> Math.max(0, gen(b) - gen(a)) === a // b is a, or one of the ancestors of a
// What moves for each cell: its two edges, the size of the name it had and of the one it has, how far
// the change of name is, and whether it is there at all.
const [A0, A1, WAS, SIZE, MIX, THERE, PER] = [0, 1, 2, 3, 4, 5, 6]
const SPRING = 11, // settles in about 0.6 seconds
  SETTLED = 1000
// How a name can be set: its rows one above the other, in two rows, on one line, or without its years.
// Times four, plus the way it runs: along the ring, along it the other way up, outward on the left, on the right.
const [STACK, SPLIT, INLINE, BARE] = [0, 4, 8, 12]
const NOBODY = -1 // a place in the fan where nobody of the group stands
const COUNTS = [5, 7, 10, 16] // how many generations the visitor can ask for. The last means all.

export function mountFan(host, model, { onSelect, onBackground, onLost, onMoved, onWhole, onBraid, onGens }) {
  const glc = document.createElement("canvas"),
    tx = document.createElement("canvas")
  glc.className = "fan-glass"
  tx.className = "fan-names"
  glc.setAttribute("aria-hidden", "true")
  tx.setAttribute("role", "img")
  tx.tabIndex = 0
  tx.setAttribute(
    "aria-label",
    "Fan of ancestors. Arrow keys move between parents and children. Search opens anyone by name.",
  )
  host.append(glc, tx)
  const cx = tx.getContext("2d"),
    mctx = document.createElement("canvas").getContext("2d")
  const people = model.people
  // Missing dates are estimated here only to decide when a cell lights up, never shown as facts.
  const by = model.lightAt || lightingYears(model)
  const cells = [...people.keys()]
    .sort((a, b) => a - b)
    .map((n, i) => ({
      n,
      i,
      g: gen(n),
      b: by(n),
      d: people.get(n).status === "Living" ? 9999 : people.get(n).died || by(n) + 65,
      a0: 0,
      a1: 0,
      r0: 0,
      r1: 0,
      x: 0,
      y: 0,
      on: false, // it belongs to the fan as it is, or is about to
      there: 0,
      was: -1,
      wasSize: 0,
      kind: -1,
      size: 0,
      mix: 1,
      set: 0,
      way: 0, // someone who is only on the way to the people of a group
      from: 0,
      to: 0,
      runs: [],
      line: lineOf(n),
      proof: 1,
      life: 0.5,
      sel: 0,
      dim: 0,
      lum: 1, // how bright its light is among the generations
      leaf: 0, // nobody stands beyond it
    }))
  const at = Object.fromEntries(cells.map((c) => [c.n, c]))
  const RINGS = cells.length * PER,
    SPAN = RINGS + SETS * 17,
    WORDS = SPAN + 1, // where the words below the fan stand: their middle and their top
    now = new Float64Array(WORDS + 2),
    speed = new Float64Array(WORDS + 2),
    goal = new Float64Array(WORDS + 2),
    ringsOf = (from, k) => from.subarray(RINGS + k * 17, RINGS + k * 17 + 17),
    whole = Math.max(...cells.map((c) => c.g)) + 1
  let s = { id: 0, year: null, light: false, motion: true, path: null, members: null, by: "line", gens: 16, branch: null, trace: false, foot: "full" },
    open = 0, // whose part of the fan is open
    parts = [], // the cells whose stretch of the fan has rings of its own, innermost first
    since = -1, // milliseconds since the last aim, -1 at rest
    flight = null, // the camera on its way: { to, speed, since }
    held = null, // the same, stopped by a finger that may turn out to be a tap
    SP = 4,
    G = null,
    T = { x: 0, y: 0, k: 1 },
    home = { x: 0, y: 0, k: 1 },
    W = 0,
    H = 0,
    ratio = 1,
    pad = { top: 60, bottom: 130, left: 0, right: 0 },
    hover = 0,
    bloom = 0,
    unfolding = 1900,
    drawnAt = null,
    tags = [], // the names on screen that stand outside their cells, with their places
    aimed = 0, // who was under the finger when it came down
    pressed = 0,
    foot = { w: 0, h: 0, side: 0, anew: true, seat: 0 },
    dirty = true,
    raf = 0,
    prev = 0,
    pal,
    light = [0, 0], // where the pointer is
    lamp = null, // where its light is: it follows the pointer
    settling = true, // cells are still on their way to how they should look
    shown = false,
    inked = false,
    // Share of full resolution used for the glass, moving or at rest. It drops while something moves,
    // and only if pictures come later than the screen asks for them. It does not go back up, because
    // a change of sharpness shows.
    share = 1,
    pace = 16,
    lifted = 0 // whose part of the fan is lifted. It comes down before another goes up.
  const pulses = [],
    sparks = new Float32Array(60 * 4), // where they are in this picture, see glass.js
    time = clock(),
    camera = [0, 0, 1],
    beam = [0, 0],
    wire = { n: 0, r: 0, x: 0, y: 0, show: 0, way: new Float32Array(34), lift: 0, raised: new Float32Array(51), deep: 0, rays: 0.16 }, // see glass.js
    PAGE = [rgb("#06070a"), rgb("#f9f8f5")]
  try {
    G = mountGlass(glc, cells, HEX.flatMap(rgb))
  } catch (e) {
    console.warn(e.message)
  }
  const vis = (n) => !s.path || s.path.has(n)
  // A group shows only its own people, each in their place, and whoever is chosen or tied.
  const mem = (n) => !s.members || n === 1 || s.members.has(n) || n === s.id || !!s.link?.includes(n)
  const wid = (t, wt = 600) => {
    mctx.font = wt + " 100px " + FACE
    return mctx.measureText(t).width / 100
  }
  // ---------- names ----------
  // Every way a name can be written, in sizes of the type: [words, x, y, share of the size, weight].
  for (const c of cells) {
    const p = people.get(c.n),
      name = p.short,
      y = p.status === "Living" ? "" : p.years,
      parts = name.split(" "),
      two = parts.length > 1 ? [parts.slice(0, -1).join(" "), parts.at(-1)] : [name],
      ww = wid(name),
      yw = wid(y, 400)
    c.wide = { name: ww, years: yw, two: Math.max(...two.map((t) => wid(t))) }
    const all = ww + (y ? 0.4 + yw * 0.8 : 0)
    c.rows = {
      [STACK]: [[name, 0, y ? -0.52 : 0, 1, 600], [y, 0, 0.56, 0.72, 400]],
      [SPLIT]: [[two[0], 0, y ? -1 : -0.52, 1, 600], [two[1] || "", 0, y ? 0.02 : 0.52, 1, 600], [y, 0, 1, 0.72, 400]],
      [INLINE]: [[name, -all / 2 + ww / 2, 0, 1, 600], [y, all / 2 - yw * 0.4, 0, 0.8, 400]],
      [BARE]: [[name, 0, 0, 1, 600]],
    }
    for (const k in c.rows) c.rows[k] = c.rows[k].filter((r) => r[0])
  }
  G?.letters(cells.flatMap((c) => c.rows[STACK].map(([t, , , , wt]) => ({ t, wt }))), FACE)
  // The largest size at which a name set this way fits a cell this wide and this deep.
  function sizeOf(c, kind, arc, deep) {
    const { name, years, two } = c.wide,
      span = deep - Math.min(14, deep * 0.2),
      room = arc * 0.88,
      along = kind % 4 < 2,
      [len, across] = along ? [room, span] : [span, room]
    switch (kind & 12) {
      case STACK:
        return Math.min(len / Math.max(name, years * 0.72), across / (years ? (along ? 2.3 : 2.15) : 1.3))
      case SPLIT:
        return Math.min(len / Math.max(two, years * 0.72), across / (years ? 3.5 : 2.5))
      case INLINE:
        return Math.min(len / (name + years * 0.8 + 0.5), across / 1.12)
      default:
        return Math.min(len / (name + 0.3), across / 1.3)
    }
  }
  // The best way to set a name in the cell as it will be. A name without its years has to be clearly
  // larger than one with them, unless with them it is too small to read.
  function setName(c, a0, a1, r0, r1, sp, most, least) {
    if (c.n === 1) return [BARE, Math.min(Math.max(30, most), (1.6 * r1) / c.wide.name)]
    const m = ((a0 + a1 - 1) / 2) * sp,
      arc = (a1 - a0) * sp * ((r0 + r1) / 2),
      along = Math.abs(m) > Math.PI / 2 ? 1 : 0,
      out = m > 0 ? 3 : 2
    let best = STACK,
      size = -1
    for (const k of [STACK + along, SPLIT + along, STACK + out, INLINE + out, BARE + along, BARE + out]) {
      const f = Math.min(sizeOf(c, k, arc, r1 - r0), most) * (k >= BARE && size > least ? 0.7 : 1)
      if (f > size * 1.04) (best = k), (size = f)
    }
    return [best, Math.min(sizeOf(c, best, arc, r1 - r0), most)]
  }

  // ---------- where everything belongs ----------
  // The rings of the whole fan, and with someone chosen those of their part and of the folds.
  // Under a group a ring where none of them stands is narrow.
  function ringSets(max, tall) {
    const held = s.members && new Set([...s.members].filter(vis).map(gen)),
      ring = held
        ? [0]
        : max === 7
        ? [0, 92, 190, 310, 450, 610, 790, 990]
        : max === 5
          ? [0, 110, 250, 440, 660, 920]
          : tall
            ? [0, 84, 166, 254, 346, 440, 536, 634, 732, 830, 928]
            : [0, 92, 176, 268, 366, 470, 576, 684, 792, 900, 1008]
    while (ring.length < 17) ring.push(ring.at(-1) + (max > 10 && ring.length <= max ? (tall ? 98 : 108) : 1))
    if (held) for (let i = 0, far = Math.max(1, ...held); i < 16; i++) ring[i + 1] = ring[i] + (i > far ? 1 : !i ? (tall ? 84 : 92) : held.has(i) ? 112 : 40)
    if (!open) return { ring, folds: ring, part: ring }
    const g = gen(open),
      lane = g > 2 ? bound(250 / (g - 2), 20, 54) : 0,
      near = [118, 108, 100, 62],
      depth = (i, fold) => (i >= max ? 1 : !i ? (tall ? 84 : 92) : held && i !== g && !held.has(i) ? 17 : i < g - 1 ? lane : i === g - 1 ? 84 : fold ? 17 : (near[i - g] ?? 24)),
      sum = (fold) => {
        const out = [0]
        for (let i = 0; i < 16; i++) out.push(out[i] + depth(i, fold))
        return out
      }
    return { ring, folds: sum(true), part: sum(false) }
  }
  // Angles are shared out by how many people each branch holds. A chosen line opens out to most of
  // the fan, which brings its far generations up to a size that can be read. The others fold up.
  function deal(max, ring) {
    const w = {},
      g = open ? gen(open) : 0
    // Of the last ring on show only the people themselves count. Whoever is further back waits inside them.
    const weigh = (n) => {
      if (!people.has(n) || !vis(n)) return 0
      const own = !mem(n) ? 0 : (1060 / ring[gen(n) + 1]) * (s.branch != null && n > 3 && branchOf(n) !== s.branch ? 0.1 : 1),
        a = weigh(2 * n),
        b = weigh(2 * n + 1)
      return (w[n] = gen(n) === max - 1 ? own : Math.max(own, a + b + (a > 0 !== b > 0 ? own * 0.5 : 0)))
    }
    weigh(1)
    // What the open part takes of the fan, what its partner takes, and what is left for the folds.
    const take = {}
    if (open) {
      const others = []
      for (let n = open >> 1; n > 1; n >>= 1) if (w[n ^ 1]) others.push(n ^ 1)
      const all = others.reduce((sum, n) => sum + w[n], 0),
        rest = all ? 0.3 : 0,
        mate = w[open ^ 1] ? (all ? 0.13 : 0.27) : 0
      take[open] = 1 - rest - mate
      take[open ^ 1] = mate
      for (const n of others) take[n] = (rest * w[n]) / all
      for (let n = open >> 1; n; n >>= 1) take[n] = (take[2 * n] || 0) + (take[2 * n + 1] || 0)
    }
    const put = (n, a0, a1) => {
      const c = at[n]
      if (!c) return
      goal[c.i * PER + A0] = a0
      goal[c.i * PER + A1] = a1
      c.on = gen(n) < max && vis(n)
      // A few people of a group do not have to fill the circle.
      if (s.members && c.on && n !== open && !w[2 * n] && !w[2 * n + 1]) {
        const most = 400 / (goal[SPAN] * ring[gen(n) + 1]),
          half = Math.min(a1 - a0, most) / 2
        goal[c.i * PER + A0] = (a0 + a1) / 2 - half
        goal[c.i * PER + A1] = (a0 + a1) / 2 + half
      }
      let l = w[2 * n] || 0,
        r = w[2 * n + 1] || 0
      const t = Math.max(w[n] || 0, l + r) || 1,
        d = gen(n) - g
      if (open && d < 0 && take[n] != null && holds(n, open)) {
        l = take[2 * n] || 0
        r = take[2 * n + 1] || 0
        const sum = l + r || 1
        l /= sum
        r /= sum
      } else if (l && r) {
        l /= l + r
        // Near the chosen person father and mother get more even parts, so that both can be read.
        if (open && d < 3 && holds(open, n)) l = mix(l, 0.5, [0.6, 0.45, 0.25][d])
        r = 1 - l
      } else {
        l /= t
        r /= t
        if (open && d < 3 && holds(open, n)) l ? (l = Math.max(l, 0.7)) : r && (r = Math.max(r, 0.7))
      }
      // The four families stand apart, and so do the two sides.
      const apart = n < 4 && l && r ? Math.min((a1 - a0) * Math.min(l, r) * 0.3, (n === 1 ? 0.024 : 0.018) / goal[SPAN]) : 0,
        cut = a0 + (a1 - a0) * l
      put(2 * n, a0, cut - apart / 2)
      put(2 * n + 1, r ? Math.max(cut, a1 - (a1 - a0) * r) + apart / 2 : a1, a1)
    }
    put(1, 0, 1)
  }
  // Which stretches of the fan have rings of their own. The one that opens starts with the rings that are
  // there now, and the one that closes keeps its own until they are the same as those around it.
  function raise(n, part, folds) {
    const kept = parts.map((q, k) => ({ n: q, x: ringsOf(now, k + 1).slice(), v: ringsOf(speed, k + 1).slice() })),
      around = (q) => kept.filter((o) => o.n !== q && holds(o.n, q)).sort((a, b) => b.n - a.n)[0] || { x: ringsOf(now, 0), v: ringsOf(speed, 0) }
    if (n && !kept.some((q) => q.n === n)) kept.push({ n, x: around(n).x.slice(), v: around(n).v.slice() })
    while (kept.length > SETS - 1) {
      // Too many at once. The one that differs least goes first.
      const gap = (q) => (q.n === n ? Infinity : Math.max(...q.x.map((x, i) => Math.abs(x - around(q.n).x[i]))))
      kept.splice(kept.indexOf(kept.reduce((a, b) => (gap(b) < gap(a) ? b : a))), 1)
    }
    kept.sort((a, b) => gen(b.n) - gen(a.n))
    ringsOf(goal, 0).set(folds)
    kept.forEach((q, k) => {
      ringsOf(now, k + 1).set(q.x)
      ringsOf(speed, k + 1).set(q.v)
      ringsOf(goal, k + 1).set(n && holds(n, q.n) ? part : folds)
    })
    parts = kept.map((q) => q.n)
    for (const c of cells) c.set = parts.findIndex((q) => holds(q, c.n)) + 1
  }
  const upright = () => W - pad.left - pad.right < H - pad.top - pad.bottom
  function aim() {
    const tall = upright()
    open = s.trace && at[s.id] && vis(s.id) && s.id > 1 ? s.id : 0
    const max = s.members ? 16 : open ? Math.min(16, Math.max(+s.gens, gen(open) + 4)) : +s.gens,
      // A wide page takes a flatter fan, which can be drawn larger. The page decides, not the space
      // left beside an open profile, so opening one does not change the shape.
      full = tall ? 330 : innerWidth > innerHeight * 1.4 ? 204 : 236,
      { ring, folds, part } = ringSets(max, tall)
    goal[SPAN] = ((open ? Math.min(full, tall ? 236 : 208) : full) * Math.PI) / 180
    deal(max, ring)
    raise(open && open >> 1, part, folds)
    setFoot()
    home = fit()
    const px = (n) => n / home.k,
      close = { 0: px(W < 700 ? 19 : 27), 1: px(W < 700 ? 15 : 20), 2: px(W < 700 ? 13 : 17) },
      sized = Array.from({ length: 16 }, () => []),
      runs = []
    for (const c of cells) {
      const i = c.i * PER,
        r = ringsOf(goal, c.set),
        r0 = r[c.g],
        r1 = r[c.g + 1],
        apart = open ? (c.n === open ? 0 : c.n >> 1 === open || c.n === open >> 1 ? 1 : holds(open, c.n) || holds(c.n, open) || c.n === (open ^ 1) ? 2 : 3) : 3,
        most = close[apart] ?? Math.max(23, px((max > 10 ? 10 : max > 7 ? 11 : 12) + (c.g < 2 ? 2 : 0) + (W < 700 ? 0 : 3))),
        name = setName(c, goal[i + A0], goal[i + A1], r0, r1, goal[SPAN], most, px(8.5))
      goal[i + THERE] = c.on ? 1 : 0
      c.next = name
      c.most = most
      c.arc = (goal[i + A1] - goal[i + A0]) * goal[SPAN] * ((r0 + r1) / 2)
      c.deep = r1 - r0
      c.alike = !open && c.n > 1
      if (c.alike && c.on && mem(c.n) && name[1] * home.k > 5.5) sized[c.g].push(name[1])
    }
    // Those names of a ring that can be read are about one size. A short name does not get to shout.
    const even = sized.map((a) => (a.length > 2 ? a.sort((x, y) => x - y)[a.length >> 1] * 1.15 : Infinity))
    for (const c of cells) {
      const i = c.i * PER
      rename(c, c.next[0], c.alike ? Math.min(c.next[1], even[c.g]) : c.next[1])
      // The name that is on its way out keeps to its cell as well.
      if (c.was >= 0) goal[i + WAS] = Math.min(sizeOf(c, c.was, c.arc, c.deep), c.most)
      if (!G || (!c.on && c.there < 0.004)) continue
      if (c.was >= 0) runs.push([spelled(c, c.was), 0])
      runs.push([spelled(c, c.kind), 1])
    }
    G?.names(runs)
    since = 0
  }
  const spelled = (c, kind) => (c.runs[kind >> 2] ??= G.spell(c.i, c.rows[kind & 12], FACE))
  // Every way to set every name is made ready while the page has nothing else to do, a few at a time, so
  // that no picture waits for it when a part opens.
  const soon = window.requestIdleCallback || ((go) => setTimeout(go, 40))
  let ready = 0
  function prepare() {
    for (let k = 0; k < 8 && ready < cells.length; k++) for (const kind of [STACK, SPLIT, INLINE, BARE]) spelled(cells[ready], kind), kind === BARE && ready++
    if (ready < cells.length) soon(prepare)
  }
  if (G?.hasNames()) setTimeout(() => soon(prepare), 2500)
  // A name that will be set another way fades out of the old one and into the new. Turned round
  // halfway, it goes back the way it came.
  function rename(c, kind, size) {
    const i = c.i * PER
    goal[i + MIX] = 1
    if (kind !== c.kind) {
      const back = kind === c.was
      if (back || now[i + MIX] > 0.5) {
        // The one on show becomes the one that goes.
        const [was, x, v] = [c.was, now[i + WAS], speed[i + WAS]]
        c.was = c.kind
        now[i + WAS] = now[i + SIZE]
        speed[i + WAS] = speed[i + SIZE]
        c.kind = was
        now[i + SIZE] = x
        speed[i + SIZE] = v
        now[i + MIX] = 1 - now[i + MIX]
        speed[i + MIX] = -speed[i + MIX]
      }
      if (!back) {
        c.kind = kind
        now[i + SIZE] = Math.min(size, sizeOf(c, kind, (c.a1 - c.a0) * SP * ((c.r0 + c.r1) / 2), c.r1 - c.r0))
        speed[i + SIZE] = 0
      }
      if (c.was < 0) now[i + MIX] = 1
    }
    goal[i + SIZE] = size
  }
  // One step on the way. The spring is worked out exactly, so a slow frame lands where a fast one would.
  function step(ms) {
    const dt = ms / 1000,
      fall = Math.exp(-SPRING * dt)
    for (let i = 0; i < now.length; i++) {
      const d = now[i] - goal[i],
        v = speed[i]
      if (!d && !v) continue
      const t = (v + SPRING * d) * dt
      now[i] = goal[i] + (d + t) * fall
      speed[i] = (v - SPRING * t) * fall
    }
    since += ms
    if (since > SETTLED) return land()
    spread()
  }
  // There, at once.
  function land() {
    now.set(goal)
    speed.fill(0)
    since = -1
    // What was only needed on the way is dropped.
    const n = open >> 1,
      runs = []
    if (parts.length > (n ? 1 : 0)) {
      if (n) ringsOf(now, 1).set(ringsOf(goal, parts.indexOf(n) + 1))
      ringsOf(goal, 1).set(ringsOf(now, 1))
      parts = n ? [n] : []
      for (const c of cells) c.set = n && holds(n, c.n) ? 1 : 0
    }
    for (const c of cells) {
      c.was = -1
      if (c.on && G) runs.push([spelled(c, c.kind), 1])
    }
    G?.names(runs)
    spread()
  }
  const sets = [],
    ruled = []
  function spread() {
    SP = now[SPAN]
    for (const c of cells) {
      const i = c.i * PER,
        r = RINGS + c.set * 17 + c.g
      c.a0 = now[i + A0]
      c.a1 = now[i + A1]
      c.wasSize = now[i + WAS]
      c.size = now[i + SIZE]
      c.mix = now[i + MIX]
      c.there = bound(now[i + THERE], 0, 1)
      c.leaf = at[2 * c.n]?.on || at[2 * c.n + 1]?.on ? 0 : 1
      c.r0 = now[r]
      c.r1 = now[r + 1]
      if (c.n === 1) continue
      const m = ((c.a0 + c.a1 - 1) / 2) * SP,
        q = (c.r0 + c.r1) / 2
      c.x = q * Math.sin(m)
      c.y = -q * Math.cos(m)
    }
    if (s.members)
      for (const c of cells) {
        c.from = c.to = (c.a0 + c.a1) / 2
        for (let n = 2 * c.n; n < 2 * c.n + 2; n++) {
          const p = at[n]
          if (!p?.on) continue
          c.from = Math.min(c.from, (p.a0 + p.a1) / 2)
          c.to = Math.max(c.to, (p.a0 + p.a1) / 2)
        }
      }
    if (foot.h) below.style.transform = "translate(" + now[WORDS].toFixed(1) + "px," + now[WORDS + 1].toFixed(1) + "px) translateX(-50%)"
    for (let k = 0; k < SETS; k++) {
      sets[k] = !k || parts[k - 1] ? ringsOf(now, k) : null
      if (k) ruled[k - 1] = parts[k - 1] ? at[parts[k - 1]].i : 0
    }
    G?.layout(sets, ruled, SP)
    drawnAt = null
  }
  // The place of the camera from which the fan, as it is about to be, fills the space it has, with room
  // for the words below it.
  function fit() {
    const sp = goal[SPAN],
      core = ringsOf(goal, 0)[1]
    let x0 = -core,
      x1 = core,
      y0 = -core,
      y1 = core
    for (const c of cells)
      // A chosen line fills the view. The folded ones may run past the edges.
      if (c.on && c.n > 1 && (open || s.branch == null || c.n < 4 || branchOf(c.n) === s.branch)) {
        const a0 = goal[c.i * PER + A0],
          a1 = goal[c.i * PER + A1],
          o = goal[RINGS + c.set * 17 + c.g + 1]
        for (let i = 0; i <= 6; i++) {
          const a = (a0 + ((a1 - a0) * i) / 6 - 0.5) * sp
          x0 = Math.min(x0, o * Math.sin(a))
          x1 = Math.max(x1, o * Math.sin(a))
          y0 = Math.min(y0, -o * Math.cos(a))
          y1 = Math.max(y1, -o * Math.cos(a))
        }
      }
    const h = H - pad.top - pad.bottom,
      // On a phone on its side the words stand beside the fan, on the side the open part leaves free.
      side = foot.h && H < 480 && W > H ? (open && goal[at[open].i * PER] + goal[at[open].i * PER + 1] < 1 ? 1 : -1) : 0,
      aside = side ? foot.w + 12 : 0,
      w = W - pad.left - pad.right - aside,
      f = side ? 0 : foot.h,
      // Under a flat fan the middle is free, so the words can stand higher than its lowest folds.
      flat = sp < 4,
      k = Math.min((w - 16) / (x1 - x0), (h - 4) / (y1 - y0), f ? (h - f - 14) / ((flat ? core : y1) - y0) : Infinity, open ? 1.1 : Infinity),
      used = Math.max(k * (y1 - y0), f ? k * ((flat ? core : y1) - y0) + 14 + f : 0),
      y = pad.top + (h - used) / 2 - k * y0,
      x = pad.left + (side < 0 ? aside : 0) + w / 2 - (k * (x0 + x1)) / 2
    if (foot.h) {
      foot.side = side
      goal[WORDS] = side ? (side < 0 ? 14 + foot.w / 2 : W - foot.w / 2 - 14) : bound(x, 8 + foot.w / 2, Math.max(8 + foot.w / 2, W - foot.w / 2 - 8))
      goal[WORDS + 1] = side ? H - pad.bottom - foot.h - 6 : y + k * (flat ? core : y1) + 14
      foot.seat = goal[WORDS + 1]
      if (strayed && !side) goal[WORDS + 1] = H - pad.bottom - foot.h
      if (foot.anew) for (const i of [WORDS, WORDS + 1]) (now[i] = goal[i]), (speed[i] = 0)
    }
    return { x, y, k }
  }
  let strayed = false // the visitor has moved the picture from its first place
  function stray(t) {
    const away = Math.abs(t.k / home.k - 1) > 0.03 || Math.hypot(t.x - home.x, t.y - home.y) > 12
    if (away !== strayed) wander(away)
  }
  // While the fan is moved or closer, the words below it step down to the edge and leave the picture free.
  function wander(away) {
    strayed = away
    onMoved?.(away)
    if (!foot.h || foot.side) return
    goal[WORDS + 1] = away ? H - pad.bottom - foot.h : foot.seat
    if (still()) land()
    else since = 0
  }
  const cam = panZoom(tx, {
    onChange(t, why) {
      T = t
      if (why !== "set") {
        flight = held = null // the hand has the camera now
        stray(t)
      }
      dirty = true
      queue()
    },
    limits: () => [home.k * 0.7, home.k * 50],
    settle(t) {
      // Never lose the fan: some of it always stays on screen.
      const reach = Math.max(now[RINGS + Math.min(16, +s.gens)], open ? now[RINGS + 17 + 16] : 0) * t.k * 0.8
      return { k: t.k, x: bound(t.x, -reach, W + reach), y: bound(t.y, -reach, H + reach) }
    },
    // A finger lights the cell at once. It opens a moment later, when no second tap has followed.
    onPress() {
      hover = pressed = aimed
      drawnAt = null
      dirty = true
      queue()
    },
    // One tap is one choice: the person who was under the finger when it came down, whatever has
    // moved there since.
    onTap(x, y, e) {
      const n = e.pointerType === "mouse" ? aimed : pressed
      if (e.pointerType !== "mouse") hover = 0
      if (n > 0) onSelect(n)
      else if (n !== NOBODY) onBackground()
    },
    onDoubleTap(x, y) {
      hover = 0
      cam.zoomBy(2.2, 320, x, y)
    },
  })
  tx.addEventListener("pointerdown", (e) => {
    const box = tx.getBoundingClientRect()
    aimed = find(e.clientX - box.left, e.clientY - box.top)
    if (flight) (held = flight), (flight = null)
  })
  for (const k of ["pointerup", "pointercancel"])
    tx.addEventListener(k, () => {
      if (held && !flight) (flight = held), queue()
      held = null
    })
  // Brings the camera to a place, on the same spring as the fan.
  function go(to, ms = 1) {
    if (ms <= 0 || still() || !W) {
      flight = held = null
      cam.set(to)
      return stray(cam.value)
    }
    cam.stop()
    flight = { to, v: flight ? flight.v : held ? held.v : { x: 0, y: 0, k: 0 }, since: 0 }
    held = null
    if (to === home && strayed) wander(false)
    dirty = true
    queue()
  }
  function glide(ms) {
    const f = flight,
      dt = ms / 1000,
      fall = Math.exp(-SPRING * dt),
      next = {}
    f.since += ms
    for (const q of ["x", "y", "k"]) {
      const d = T[q] - f.to[q],
        t = (f.v[q] + SPRING * d) * dt
      next[q] = f.to[q] + (d + t) * fall
      f.v[q] = (f.v[q] - SPRING * t) * fall
    }
    if (f.since > SETTLED) flight = null
    cam.set(f.since > SETTLED ? f.to : next)
  }
  function palette() {
    const proof = s.by === "proof",
      P = proof ? PROOF : [0, 1, 2, 3, 4].map((i) => PAIR[i])
    pal = new Float32Array(P.flat().flatMap(rgb))
    for (const c of cells) {
      const p = people.get(c.n)
      c.line = proof && c.n > 3 ? (PROOF_AT[p.status] ?? 2) : lineOf(c.n)
      c.proof = proof || p.solid ? 1 : 0
    }
    if (since < 0) spread() // the light behind the fan takes its colors from the cells
  }
  function states(dt) {
    let moving = false
    const k = Math.min(1, dt * 8)
    const path = new Set(),
      Y = s.year
    if (open) for (let k = open; k; k >>= 1) path.add(k)
    for (const c of cells) {
      const life = Y == null ? 0.5 : c.d === 9999 ? (Y >= c.b ? 1 : 0) : Y < c.b ? 0 : Y <= c.d ? 1 : 0.5
      const sel = c.n === s.id || s.link?.includes(c.n) ? 1 : path.has(c.n) ? 0.55 : c.n === hover ? 0.5 : 0
      const off = s.branch != null && c.n > 3 && branchOf(c.n) !== s.branch
      // The open part keeps its light. The folds fall back and stay recognizable.
      const fold = open && !path.has(c.n) && !holds(open, c.n) ? (c.n === (open ^ 1) ? 0.2 : 0.5) : 0
      const dim = s.link?.includes(c.n) ? 0 : off ? Math.max(0.7, fold) : fold
      moving = near(c, "way", mem(c.n) ? 0 : 1, k) | near(c, "life", life, k) | near(c, "sel", sel, k) | near(c, "dim", dim, k) | near(c, "lum", lumen(c), k) | moving
    }
    if (lifted !== open && wire.lift < 0.06) lifted = open
    moving = near(wire, "lift", lifted && lifted === open ? 1 : 0, k * 1.4) | near(wire, "rays", s.members ? 0.8 : 0.16, k) | moving
    if (lifted !== open) moving = 1
    return !!moving
  }
  // The parents are the brightest ring, and each generation further back is a little quieter. With
  // someone chosen the same is counted from them.
  function lumen(c) {
    if (c.n === 1) return 1
    if (s.members) return 1.04 // the people of a group are all alike
    if (!open) return Math.max(0.72, 1.16 - 0.055 * c.g - (c.g > 1 ? 0.02 : 0))
    if (c.n === open) return 1.1
    if (holds(open, c.n)) return [1.06, 0.92, 0.82][c.g - gen(open) - 1] ?? 0.75
    if (holds(c.n, open)) return c.n === open >> 1 ? 0.98 : 0.92
    return 0.9
  }
  function near(c, what, to, k) {
    const off = to - c[what]
    if (Math.abs(off) <= 0.004) {
      c[what] = to
      return 0
    }
    c[what] += off * (still() ? 1 : k)
    return 1
  }
  const still = () => !s.motion || reducedMotion.matches
  const shine = (c) => (c.life < 0.5 ? 0 : c.life < 0.9 ? c.proof : 1) * (1 - c.dim * 0.7)
  function names(full) {
    const lifted = full || small(hover) || s.link?.some(small)
    if (!lifted && !inked) return
    // The labels move only with the camera and the fan. drawnAt is emptied when what they say may have changed.
    if (!full && drawnAt === T) return
    const night = !s.light
    drawnAt = T
    inked = !!lifted
    tx.classList.toggle("blank", !inked)
    tags.length = 0
    cx.setTransform(ratio, 0, 0, ratio, 0, 0)
    cx.clearRect(0, 0, W, H)
    if (!lifted) return
    cx.textAlign = "center"
    cx.textBaseline = "middle"
    // Only without the graphics that draw the names letter by letter.
    for (const c of full ? cells : []) {
      if (!c.on || c.kind < 0 || c.way > 0.5) continue
      const X = T.x + T.k * c.x,
        Y = T.y + T.k * c.y,
        m = T.k * 90 + 40
      if (X < -m || Y < -m || X > W + m || Y > H + m) continue
      if (c.size * T.k < 4) continue
      const a = bound(bloom * 17 - c.g - 0.8, 0, 1) * c.there * (s.year != null && c.life < 0.4 ? (c.n === 1 ? 0 : 0.2) + c.life : 1)
      if (a < 0.02) continue
      const lit = shine(c),
        run = c.kind % 4,
        middle = ((c.a0 + c.a1 - 1) / 2) * SP
      cx.fillStyle = c.n === 1 ? (night ? "#07080a" : "#fff") : lit > 0.5 ? "#050608" : night ? "#f3f5f8" : "#0b0d11"
      const base = a * (c.n === 1 ? 1 : 1 - c.dim * 0.55)
      cx.save()
      cx.translate(X, Y)
      cx.rotate(c.n === 1 ? 0 : middle + [0, Math.PI, Math.PI / 2, -Math.PI / 2][run])
      for (const [t, x, y, f, w] of c.rows[c.kind & 12]) {
        cx.globalAlpha = base * (w < 500 ? 0.74 : 1)
        cx.font = w + " " + (f * c.size * T.k).toFixed(2) + "px " + FACE
        cx.fillText(t, x * c.size * T.k, y * c.size * T.k)
      }
      cx.restore()
    }
    cx.globalAlpha = 1
    lift(night)
  }
  // Where the lights are that run from someone just born in to their child.
  function kindle() {
    pulses.forEach((p, i) => {
      const a = at[p.n],
        b = at[p.n >> 1],
        t = Math.min(1, p.t),
        e = ease(t)
      sparks[i * 4] = (T.x + T.k * (a.x + (b.x - a.x) * e)) * ratio
      sparks[i * 4 + 1] = (T.y + T.k * (a.y + (b.y - a.y) * e)) * ratio
      sparks[i * 4 + 2] = (26 * Math.sin(Math.PI * t) * bound(T.k * 1.4, 0.5, 1.4) + 1) * ratio
      sparks[i * 4 + 3] = lineOf(p.n)
    })
    return pulses.length
  }
  // Whose name stands outside their cell, because the cell is too small for it.
  function small(n) {
    const c = at[n]
    return !!c && c.on && n !== 1 && c.way <= 0.5 && c.size * T.k < 9
  }
  // The name of someone who is pointed at, where their cell is too small for it: plain words on a soft
  // shade of the page. The chosen person's words stand below the fan instead.
  function lift(night) {
    if (bloom < 1) return
    const h = 26,
      ink = night ? "#f8fbff" : "#12131b",
      shade = night ? "6,7,10" : "249,248,245"
    for (const n of new Set([hover, ...(s.link || [])])) {
      const c = at[n]
      if (!small(n)) continue
      // Nobody is named before they were born.
      if (s.year != null && c.b > s.year) continue
      const X = T.x + T.k * c.x,
        Y = T.y + T.k * c.y
      if (X < 0 || X > W || Y < pad.top - 20 || Y > H) continue
      const p = people.get(n),
        years = p.years && p.status !== "Living" ? p.years : "",
        a = wide(p.short, "600 14px "),
        b = years ? wide(years, "400 13px ") + 8 : 0,
        w = a + b + 12
      let put = null
      for (const [dx, dy] of [[0, -32], [0, 32], [w / 2 + 18, 0], [-w / 2 - 18, 0], [0, -60], [0, 60]]) {
        const x = bound(X + dx - w / 2, 8, W - w - 8),
          y = bound(Y + dy - h / 2, pad.top, H - pad.bottom - h)
        if (tags.some((t) => x < t.x + t.w + 4 && x + w + 4 > t.x && y < t.y + t.h + 4 && y + h + 4 > t.y)) continue
        put = { n, x, y, w, h, words: p.short }
        break
      }
      if (!put) continue
      tags.push(put)
      cx.save()
      cx.translate(put.x + w / 2, put.y + h / 2)
      cx.scale(w / 2 + 30, h / 2 + 16)
      const soft = cx.createRadialGradient(0, 0, 0.35, 0, 0, 1)
      soft.addColorStop(0, "rgba(" + shade + ",.9)")
      soft.addColorStop(0.6, "rgba(" + shade + ",.66)")
      soft.addColorStop(1, "rgba(" + shade + ",0)")
      cx.fillStyle = soft
      cx.fillRect(-1, -1, 2, 2)
      cx.restore()
      cx.strokeStyle = cx.fillStyle = ink
      cx.lineWidth = 1
      cx.globalAlpha = 0.6
      cx.beginPath()
      cx.moveTo(X, Y)
      cx.lineTo(bound(X, put.x + 6, put.x + w - 6), bound(Y, put.y + 2, put.y + h - 2))
      cx.stroke()
      cx.globalAlpha = 1
      cx.beginPath()
      cx.arc(X, Y, 2.4, 0, 7)
      cx.fill()
      cx.font = "600 14px " + FACE
      cx.fillText(p.short, put.x + 6 + a / 2, put.y + h / 2 + 0.5)
      if (!years) continue
      cx.globalAlpha = 0.72
      cx.font = "400 13px " + FACE
      cx.fillText(years, put.x + 6 + a + b / 2 + 4, put.y + h / 2 + 0.5)
      cx.globalAlpha = 1
    }
  }
  const widths = new Map()
  function wide(t, font) {
    const key = font + t
    if (!widths.has(key)) {
      cx.font = font + FACE
      widths.set(key, cx.measureText(t).width)
    }
    return widths.get(key)
  }

  // ---------- the words below the fan ----------
  // With nobody chosen: how many generations are shown. With someone chosen: who they are, upright in
  // the free space, with a fine line to their cell, and what can be done from here.
  const below = el(host, "div", "fan-foot"),
    who = button(below, "fan-who", "", () => onSelect(s.id)),
    whoName = el(who, "b", "", ""),
    whoSays = el(who, "span", "", ""),
    acts = el(below, "div", "fan-acts"),
    count = el(below, "div", "fan-count")
  const arc = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'
  button(acts, "fan-back", "Back to the whole fan", () => onWhole?.()).innerHTML = arc("M3 17a10 10 0 1 1 18 0l-9-4zM12 3v10M5 6l7 7 7-7") + "Whole fan"
  button(acts, "fan-braid", "", () => onBraid?.(), "Open in Braid")
  button(acts, "fan-profile", "", () => onSelect(s.id), "Profile")
  count.setAttribute("role", "group")
  count.setAttribute("aria-label", "How many generations are shown")
  el(count, "span", "", "Generations").setAttribute("aria-hidden", "true")
  for (const k of COUNTS.filter((k) => k < whole || k === 16)) {
    const b = button(count, "", k === 16 ? "All " + whole + " generations" : k + " generations", () => onGens?.(k), k === 16 ? "All" : String(k))
    b.dataset.count = k
  }
  function setFoot() {
    const p = s.id > 1 && at[s.id] && people.get(s.id),
      said = s.foot === "full" && !!p
    below.hidden = s.foot === "none" || (s.foot === "row" && !open)
    who.hidden = !said
    acts.hidden = !open
    acts.classList.toggle("only", !said)
    count.hidden = !!open || !!s.members || s.foot !== "full" || whole <= COUNTS[0]
    below.classList.toggle("fan-plain", !count.hidden)
    for (const b of count.querySelectorAll("button")) b.setAttribute("aria-pressed", String(+b.dataset.count === +s.gens))
    who.dataset.n = p ? s.id : 0
    if (p) {
      setText(whoName, p.brief)
      setText(whoSays, [p.relation, p.status === "Living" ? "" : p.years].filter(Boolean).join("  ·  "))
      who.setAttribute("aria-label", [p.brief, p.relation, p.status === "Living" ? "" : p.years].filter(Boolean).join(", ") + ". " + (open ? "Open the profile" : "Open this part of the fan"))
      acts.children[1].setAttribute("aria-label", "Open " + p.brief + " in the Braid")
      acts.children[2].setAttribute("aria-label", "Profile of " + p.brief)
    }
    foot.anew = !foot.h // they were not there, so they do not come from anywhere
    foot.w = below.hidden ? 0 : below.offsetWidth
    foot.h = below.hidden ? 0 : below.offsetHeight
  }
  // The outline of the part that is lifted, in this picture: the line down to the middle, and beyond the
  // chosen person everyone behind them.
  function outline() {
    const c = at[lifted]
    if (!c || wire.lift < 0.003) return
    const rings = ringsOf(now, c.set)
    wire.deep = c.g
    for (let g = 1; g < 17; g++) {
      const p = g <= c.g ? at[lifted >> (c.g - g)] : c
      wire.raised[g * 3] = (p.a0 - 0.5) * SP
      wire.raised[g * 3 + 1] = (p.a1 - 0.5) * SP
      wire.raised[g * 3 + 2] = g <= c.g + 1 ? rings[g] : 0
    }
  }
  // Where the fine line runs in this picture: in along the edges of the cells, round the middle and down.
  function string(k) {
    const c = at[s.id],
      m = c && c.a0 + c.a1 < 1 ? -1 : 1,
      low = T.y + T.k * now[RINGS + 1],
      left = now[WORDS] - foot.w / 2,
      end = now[WORDS + 1] + (foot.side ? foot.h - 20 : -5),
      shown = c && c.n > 1 && c.on && s.foot === "full" && bloom >= 1 && low < end && T.x > -40 && T.x < W + 40
    near(wire, "show", shown ? 1 : 0, k)
    if (!c || c.n === 1) return
    wire.n = c.g
    wire.r = (c.r0 + c.r1) / 2
    for (let p = c; p.n > 1; p = at[p.n >> 1]) {
      wire.way[p.g * 2] = ((m < 0 ? p.a0 : p.a1) - 0.5) * SP
      wire.way[p.g * 2 + 1] = p.r0
    }
    wire.x = (foot.side ? (foot.side < 0 ? left + foot.w + 8 : left - 8) : bound(T.x, left + 24, left + foot.w - 24)) * ratio
    wire.y = end * ratio
  }
  function flat() {
    const c = glc.getContext("2d")
    if (!c) return
    c.setTransform(ratio, 0, 0, ratio, 0, 0)
    c.fillStyle = s.light ? "#f9f8f5" : "#06070a"
    c.fillRect(0, 0, W, H)
    for (const q of cells) {
      if (q.there < 0.02 || q.way > 0.5) continue
      c.beginPath()
      if (q.n === 1) c.arc(T.x, T.y, q.r1 * T.k, 0, 7)
      else {
        const a = (q.a0 - 0.5) * SP - Math.PI / 2,
          b = (q.a1 - 0.5) * SP - Math.PI / 2
        c.arc(T.x, T.y, Math.max(0, q.r1 * T.k - 0.5), a, b)
        c.arc(T.x, T.y, q.r0 * T.k, b, a, true)
      }
      c.fillStyle = q.n === 1 ? (s.light ? "#0b0d11" : "#fff") : HEX[q.line]
      c.globalAlpha = q.life < 0.4 ? 0.06 : shine(q) > 0.5 ? 1 : 0.25
      c.fill()
    }
    c.globalAlpha = 1
  }
  function queue() {
    if (!raf && shown && !document.hidden) raf = requestAnimationFrame(frame)
  }
  function frame(ms) {
    raf = 0
    if (!shown || !W || document.hidden) return
    const alive = !still(),
      busy0 = dirty || settling || pulses.length || bloom < 1 || since >= 0 || flight
    // At rest the light goes on through the glass, in pictures evenly apart.
    if (!busy0 && !time.due(ms)) return alive ? queue() : undefined
    const gap = time.beat(ms, !alive),
      real = bound(ms - prev, 0, 250),
      dt = Math.min(0.05, real / 1000)
    prev = ms
    if (since >= 0) step(real)
    if (flight) glide(real)
    if (bloom < 1) {
      bloom = alive ? Math.min(1, bloom + (dt * 1000) / unfolding) : 1
      dirty = true
      drawnAt = null
    }
    string(Math.min(1, dt * 8))
    outline()
    const moving = busy0 && states(dt)
    settling = moving || (wire.show > 0 && wire.show < 1)
    for (let i = pulses.length; i--; ) {
      pulses[i].t += dt * 1.15
      if (pulses[i].t > 1) pulses.splice(i, 1)
    }
    const busy = busy0 || moving
    const quick = !!G?.hasNames()
    if (busy && quick && time.screen) {
      pace += (gap - pace) * 0.12
      if (pace > Math.max(24, time.screen * 1.4) && share > 0.5) (share = Math.max(0.5, share * 0.8)), (pace = 17)
    }
    lamp ??= [light[0], light[1]]
    const pull = alive ? 1 - Math.exp(-gap / 90) : 1
    lamp[0] += (light[0] - lamp[0]) * pull
    lamp[1] += (light[1] - lamp[1]) * pull
    if (G) {
      camera[0] = T.x * ratio
      camera[1] = T.y * ratio
      camera[2] = T.k * ratio
      beam[0] = lamp[0] * ratio
      beam[1] = lamp[1] * ratio
      G.draw(camera, beam, time.t, s.light ? 0 : 1, bloom, pal, PAGE[+s.light], Math.min(share, strain.k), quick, ratio, busy, wire, sparks, quick ? kindle() : 0)
    } else flat()
    if (busy) names(!quick)
    dirty = false
    if (busy || (alive && G)) queue()
  }
  // Who is at a place on the screen. A name on screen comes before the cell under it.
  function find(mx, my) {
    const over = tags.findLast((t) => mx > t.x - 6 && mx < t.x + t.w + 6 && my > t.y - 7 && my < t.y + t.h + 7)
    return over ? over.n : hit(mx, my)
  }
  function hit(mx, my) {
    const x = (mx - T.x) / T.k,
      y = (my - T.y) / T.k,
      r = Math.hypot(x, y)
    if (r < now[RINGS + 1]) return 1
    const u = Math.atan2(x, -y) / SP + 0.5
    const c = cells.find((c) => c.on && c.n > 1 && r >= c.r0 && r < c.r1 && u >= c.a0 && u <= c.a1)
    return !c ? 0 : c.way > 0.5 ? NOBODY : c.n
  }
  // For the checks in tools/: every name that can be read now, whose it is and where its middle is.
  tx.readNames = () => [
    ...tags.map((t) => ({ n: t.n, words: t.words, x: t.x + t.w / 2, y: t.y + t.h / 2, lifted: true })),
    ...cells
      .filter((c) => c.on && c.n > 1 && c.way < 0.5 && c.size * T.k > 5 && (s.year == null || c.life > 0.4))
      .map((c) => ({ n: c.n, words: c.rows[c.kind & 12].map((r) => r[0]).join(" "), x: T.x + T.k * c.x, y: T.y + T.k * c.y }))
      .filter((c) => c.x > 0 && c.y > 0 && c.x < W && c.y < H && !tags.some((t) => c.x > t.x - 6 && c.x < t.x + t.w + 6 && c.y > t.y - 7 && c.y < t.y + t.h + 7)),
  ]
  tx.atRest = () => since < 0 && !flight && !held && !cam.busy && bloom >= 1 && !dirty
  // The people who have a cell now, or with empty the places of those who are only on the way to them.
  tx.readCells = (empty) => cells.filter((c) => c.on && c.n > 1 && c.way > 0.5 === !!empty).map((c) => ({ n: c.n, x: T.x + T.k * c.x, y: T.y + T.k * c.y }))
  tx.addEventListener("pointermove", (e) => {
    const box = tx.getBoundingClientRect()
    light = [e.clientX - box.left, e.clientY - box.top]
    if (e.pointerType === "mouse" && !e.buttons) {
      const n = find(...light)
      if (n !== hover) {
        hover = n
        drawnAt = null
        tx.style.cursor = n > 0 ? "pointer" : ""
        dirty = true
      }
    }
    if (still()) dirty = true
    queue()
  })
  tx.addEventListener("pointerleave", () => {
    hover = 0
    drawnAt = null
    dirty = true
    queue()
  })
  tx.addEventListener("keydown", (e) => {
    const n = s.id || 1
    if (e.key === "Enter") return s.id && onSelect(n)
    const to = { ArrowUp: 2 * n, ArrowRight: 2 * n + 1, ArrowDown: n >> 1, ArrowLeft: n ^ 1 }[e.key]
    if (to == null) return
    e.preventDefault()
    if (to === 1) onWhole?.()
    else if (at[to] && vis(to)) onSelect(to)
  })
  function resize(anew) {
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h) return
    const same = w === W && h === H
    W = w
    H = h
    ratio = sharpness(W, H, 1, true)
    if (!same)
      for (const c of [tx, glc]) {
        c.width = Math.round(W * ratio)
        c.height = Math.round(H * ratio)
      }
    aim()
    const was = stood
    stood = host.getBoundingClientRect()
    if (anew || still() || !was) {
      land()
      go(home, 0)
    } else {
      // The frame changed size, as when a profile opens. The fan goes from where it stood to its new place.
      if (was.left !== stood.left || was.top !== stood.top) cam.set({ x: T.x + was.left - stood.left, y: T.y + was.top - stood.top, k: T.k })
      go(home)
    }
    if (!light[0]) light = [W * 0.5, H * 0.25]
    dirty = true
    queue()
  }
  // Close to one person, or back to the open part of the fan if it is theirs.
  function fly(n, ms = 1) {
    const c = at[n]
    if (!c || !c.on || !W) return
    if (ms <= 0) land()
    if (n === open || n === 1) return go(home, ms)
    const i = c.i * PER,
      r = ringsOf(goal, c.set),
      q = (r[c.g] + r[c.g + 1]) / 2,
      m = ((goal[i + A0] + goal[i + A1] - 1) / 2) * goal[SPAN],
      k = bound((W < 700 ? 17 : 21) / goal[i + SIZE], home.k, home.k * 50)
    go({ x: pad.left + (W - pad.left - pad.right) / 2 - k * q * Math.sin(m), y: pad.top + (H - pad.top - pad.bottom) / 2 + k * q * Math.cos(m), k }, ms)
  }
  // Grow outward again from the middle.
  function unfold(ms) {
    if (still()) return
    bloom = Math.min(bloom, 0.06)
    unfolding = ms
    dirty = true
    queue()
  }
  document.addEventListener("visibilitychange", queue)
  // Taken away by the system, as an iPhone does to apps in the background: the host starts again.
  const away = (e) => {
    e.preventDefault()
    onLost?.()
  }
  glc.addEventListener("webglcontextlost", away)
  let tint = "",
    arrived = true, // it came on screen with the last call, so nothing is seen to move yet
    stamp = "",
    stood = null // where the frame stood on the page when it was last measured
  // The tie being pointed out, from child to parent: a bridge over the edge the two cells share,
  // short enough to leave both names clear.
  function thread() {
    const [a, b] = (s.link || []).map((n) => at[n])
    if (!a || !b || !a.on || !b.on) return null
    const polar = (c) => [Math.hypot(c.x, c.y), c.n === 1 ? null : ((c.a0 + c.a1 - 1) / 2) * SP],
      [ra, ta] = polar(a),
      [rb, tb] = polar(b)
    return Array.from({ length: 25 }, (_, i) => {
      const u = 0.34 + (0.32 * i) / 24,
        r = ra + (rb - ra) * u,
        e = u * u * (3 - 2 * u),
        m = (ta ?? tb) + (tb - (ta ?? tb)) * e
      return [T.x + T.k * r * Math.sin(m), T.y - T.k * r * Math.cos(m)]
    })
  }
  return {
    thread,
    has: (n) => !!at[n]?.on,
    fly,
    frame: fly,
    unfold: () => unfold(bloom < 1 ? 1300 : 1000),
    home: (ms = 900) => go(home, ms),
    zoom: (k) => cam.zoomBy(k, 260),
    where: () => ({ ...cam.value, W, H }),
    // A position only means the same thing in a frame of the same size. The shape comes with update().
    // What a passage follows from here: the cells of the selected line. See src/passage.js. Fan opens
    // with a move of its own, so nothing is brought to it.
    carry(coming) {
      const c = !coming && s.id > 1 && at[s.id]
      if (!c || !c.on || !W) return null
      const box = tx.getBoundingClientRect(),
        line = []
      for (let k = s.id; k; k >>= 1) line.unshift([box.left + T.x + T.k * at[k].x, box.top + T.y + T.k * at[k].y])
      const [x, y] = line.at(-1),
        seen = x > box.left && x < box.right && y > box.top && y < box.bottom
      return seen ? { id: s.id, line: line.length > 2 ? line : null, spot: [x, y] } : null
    },
    // Coming back from another view it stands there at once. In the open fan it is a movement like any other.
    place(spot) {
      if (spot.W !== W || spot.H !== H) return
      if (arrived) land()
      go({ x: spot.x, y: spot.y, k: spot.k }, arrived ? 0 : 1)
    },
    resize,
    // Out of sight for a while: the drawing surfaces are given back, and made again on return.
    rest() {
      if (shown || !W) return
      W = H = 0
      stamp = ""
      stood = null
      release(tx, glc)
    },
    destroy() {
      ready = cells.length
      cancelAnimationFrame(raf)
      cam.stop()
      document.removeEventListener("visibilitychange", queue)
      glc.removeEventListener("webglcontextlost", away)
      glc.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext()
      release(tx)
      host.replaceChildren()
    },
    update(patch) {
      const before = s
      s = { ...s, ...patch }
      shown = !!s.shown
      if (s.pad) pad = s.pad
      const only = "year" in patch && Object.keys(patch).length === 1
      if (before.year != null && s.year != null && s.year > before.year && s.year - before.year < 4)
        for (const c of cells)
          if (c.on && c.n > 1 && c.b > before.year && c.b <= s.year && pulses.length < 60 && !still()) pulses.push({ n: c.n, t: 0 })
      if (!shown) {
        cancelAnimationFrame(raf)
        raf = 0
        return
      }
      // A year passing changes no shape, so playback skips this and reads no layout.
      if (!only) {
        const by = [s.by, s.light].join(),
          people = [s.gens, s.members ? [...s.members].join() : "", s.branch, s.id, s.trace, s.foot].join("|"),
          now = [people, JSON.stringify(pad), host.clientWidth, host.clientHeight].join("|")
        arrived = !before.shown
        if (now !== stamp) {
          const first = !stamp
          stamp = now
          resize(first || arrived)
          if (first) prev = performance.now()
        }
        if (by !== tint) palette()
        tint = by
      }
      dirty = true
      // A year changes what the names outside their cells say only for someone born in between.
      const late = (n, y) => !!at[n] && y != null && at[n].b > y
      if (!only || [hover, ...(s.link || [])].some((n) => late(n, before.year) !== late(n, s.year))) drawnAt = null
      queue()
    },
    evidence: EVIDENCE,
  }
}
