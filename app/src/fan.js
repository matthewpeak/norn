// The live app's glass fan. glass.js draws every ancestor as a cell of lit or dark glass;
// this file keeps the angles, the names, the camera and the life of each cell through time.
import "./glass.js"
import { panZoom } from "./gestures.js"
import { clock } from "./pulse.js"
import { bound, reducedMotion, release, sharpness } from "./shared.js"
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

export function mountFan(host, model, { onSelect, onBackground, onLost, onMoved }) {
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
    .map((n) => ({
      n,
      g: gen(n),
      b: by(n),
      d: people.get(n).status === "Living" ? 9999 : people.get(n).died || by(n) + 65,
      a0: 0,
      a1: 0,
      line: lineOf(n),
      proof: 1,
      life: 0.5,
      sel: 0,
      dim: 0,
      leaf: 0,
    }))
  const at = Object.fromEntries(cells.map((c) => [c.n, c]))
  let s = { id: 0, year: null, light: false, motion: true, path: null, members: null, by: "line", gens: 16, branch: null, trace: false },
    SP = 4,
    rr = Array.from({ length: 17 }, (_, i) => i * 100),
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
    cast = "",
    drawnAt = null,
    rows = null, // where a traced line keeps its names, so they do not change sides as it moves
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
    onscreen = false
  const pulses = [],
    time = clock(),
    camera = [0, 0, 1],
    beam = [0, 0],
    PAGE = [rgb("#06070a"), rgb("#f9f8f5")]
  try {
    G = window.Glass(glc, cells, rr, SP)
  } catch (e) {
    console.warn(e.message)
  }
  const vis = (n) => !s.path || s.path.has(n)
  const mem = (n) => !s.members || s.members.has(n)
  const wid = (t, wt = 600) => {
    mctx.font = wt + " 100px " + FACE
    return mctx.measureText(t).width / 100
  }
  // Angles are shared out by how many people each branch holds. A chosen line opens out to most of
  // the fan, which brings its far generations up to a size that can be read. The others fold up.
  function layout() {
    const w0 = W - pad.left - pad.right,
      h0 = H - pad.top - pad.bottom
    const max = +s.gens,
      upright = w0 < h0
    // A wide page takes a flatter fan, which can be drawn larger. The page decides, not the space
    // left beside an open profile, so opening one does not change the shape.
    SP = ((upright ? 330 : innerWidth > innerHeight * 1.4 ? 204 : 236) * Math.PI) / 180
    const ring =
      max === 7
        ? [0, 92, 190, 310, 450, 610, 790, 990]
        : max === 5
          ? [0, 110, 250, 440, 660, 920]
          : upright
            ? [0, 84, 166, 254, 346, 440, 536, 634, 732, 830, 928]
            : [0, 92, 176, 268, 366, 470, 576, 684, 792, 900, 1008]
    while (ring.length < 17) ring.push(ring.at(-1) + (max > 10 ? (upright ? 98 : 108) : 1))
    rr = ring
    const w = {}
    const wt = (n) => {
      if (!people.has(n) || gen(n) >= max || !vis(n)) return 0
      const own = (1060 / rr[gen(n) + 1]) * (s.branch != null && n > 3 && branchOf(n) !== s.branch ? 0.1 : 1),
        a = wt(2 * n),
        b = wt(2 * n + 1)
      return (w[n] = Math.max(own, a + b + (a > 0 !== b > 0 ? own * 0.5 : 0)))
    }
    wt(1)
    const put = (n, a0, a1) => {
      const c = at[n]
      c.off = 0
      c.a0 = n === 1 ? 0 : a0
      c.a1 = n === 1 ? 1 : a1
      const l = w[2 * n] || 0,
        r = w[2 * n + 1] || 0
      c.leaf = !l && !r ? 1 : 0
      if (c.leaf) return
      const t = Math.max(w[n], l + r),
        sp = a1 - a0,
        L = l ? (r ? l / (l + r) : l / t) : 0,
        m = a0 + sp * L
      if (l) put(2 * n, a0, r ? m : a0 + (sp * l) / t)
      if (r) put(2 * n + 1, l ? m : a1 - (sp * r) / t, a1)
    }
    cells.forEach((c) => (c.off = 1))
    put(1, 0, 1)
    cells.forEach(label)
    G?.layout(rr, SP)
    G?.names(
      cells.flatMap((c, i) =>
        c.off ? [] : c.t.map(([t, x, y, f, wt]) => ({ i, g: c.g, cx: c.x, cy: c.y, r: c.r, x, y, f, t, wt, w: wid(t, wt) })),
      ),
      FACE,
    )
  }
  function label(c) {
    if (c.off) return
    const p = people.get(c.n),
      w = rr[c.g + 1] - rr[c.g],
      q = (rr[c.g] + rr[c.g + 1]) / 2,
      m = ((c.a0 + c.a1 - 1) / 2) * SP
    c.x = q * Math.sin(m)
    c.y = -q * Math.cos(m)
    if (c.n === 1) {
      c.x = c.y = 0
      c.t = [[p.short, 0, 0, Math.min(30, 150 / wid(p.short) / 1.05), 600]]
      c.r = 0
      return
    }
    const arc = Math.min((c.a1 - c.a0) * SP * q, q) - 5,
      name = p.short,
      y = p.status === "Living" ? "" : p.years,
      ww = wid(name),
      yw = wid(y, 400),
      span = w - 12,
      parts = name.split(" ")
    const two = parts.length > 1 ? [parts.slice(0, -1).join(" "), parts.at(-1)] : [name],
      t2 = Math.max(...two.map((t) => wid(t)))
    const cand = [
      ["t1", Math.min(arc / Math.max(ww, yw * 0.72), span / 2.3)],
      ["t2", Math.min(arc / Math.max(t2, yw * 0.72), span / 3.5)],
      ["r2", Math.min(span / Math.max(ww, yw * 0.72), arc / 2.15)],
      ["r1", Math.min(span / (ww + yw * 0.8 + 0.5), arc / 1.12)],
    ].map(([k, f]) => [k, Math.min(f, c.g < 2 ? 26 : 23)])
    const [k, f] = cand.reduce((a, b) => (b[1] > a[1] * 1.04 ? b : a))
    let turn = m
    if (k[0] === "r") turn = m > 0 ? m - Math.PI / 2 : m + Math.PI / 2
    else if (Math.abs(m) > Math.PI / 2) turn += Math.PI
    c.r = turn
    if (k === "r1") {
      const tot = ww * f + (y ? 0.4 * f + yw * f * 0.8 : 0)
      c.t = [[name, -tot / 2 + (ww * f) / 2, 0, f, 600]]
      if (y) c.t.push([y, tot / 2 - yw * f * 0.4, 0, f * 0.8, 400])
    } else {
      const rows =
        k === "t2"
          ? [
              [two[0], -1.0, 1],
              [two[1] || "", 0.02, 1],
              [y, 1.0, 0],
            ]
          : [
              [name, y ? -0.52 : 0, 1],
              [y, 0.56, 0],
            ]
      c.t = rows.filter((r) => r[0]).map(([t, o, b]) => [t, 0, o * f, b ? f : f * 0.72, b ? 600 : 400])
    }
  }
  function fit() {
    let x0 = -rr[1],
      x1 = rr[1],
      y0 = -rr[1],
      y1 = rr[1]
    for (const c of cells)
      // A chosen line fills the view. The folded ones may run past the edges.
      if (!c.off && c.n > 1 && (s.branch == null || c.n < 4 || branchOf(c.n) === s.branch))
        for (let i = 0; i <= 6; i++) {
          const a = (c.a0 + ((c.a1 - c.a0) * i) / 6 - 0.5) * SP,
            o = rr[c.g + 1]
          x0 = Math.min(x0, o * Math.sin(a))
          x1 = Math.max(x1, o * Math.sin(a))
          y0 = Math.min(y0, -o * Math.cos(a))
          y1 = Math.max(y1, -o * Math.cos(a))
        }
    const w = W - pad.left - pad.right,
      h = H - pad.top - pad.bottom,
      k = Math.min((w - 16) / (x1 - x0), h / (y1 - y0))
    return { x: pad.left + w / 2 - (k * (x0 + x1)) / 2, y: pad.top + h / 2 - (k * (y0 + y1)) / 2, k }
  }
  let strayed = false // the visitor has moved the picture from its first place
  const cam = panZoom(tx, {
    onChange(t) {
      T = t
      const away = Math.abs(t.k / home.k - 1) > 0.03 || Math.hypot(t.x - home.x, t.y - home.y) > 12
      if (away !== strayed) onMoved?.((strayed = away))
      dirty = true
      queue()
    },
    limits: () => [home.k * 0.7, home.k * 50],
    settle(t) {
      // Never lose the fan: some of it always stays on screen.
      const reach = rr[Math.min(16, +s.gens)] * t.k * 0.8
      return { k: t.k, x: bound(t.x, -reach, W + reach), y: bound(t.y, -reach, H + reach) }
    },
    // A finger lights the cell at once. It opens a moment later, when no second tap has followed.
    onPress(x, y) {
      hover = hit(x, y)
      drawnAt = null
      dirty = true
      queue()
    },
    onTap(x, y, e) {
      if (e.pointerType !== "mouse") hover = 0
      const n = hit(x, y)
      if (n) onSelect(n)
      else onBackground()
    },
    onDoubleTap(x, y) {
      cam.zoomBy(2.2, 320, x, y)
    },
  })
  function palette() {
    const proof = s.by === "proof",
      P = proof ? PROOF : [0, 1, 2, 3, 4].map((i) => PAIR[i])
    pal = new Float32Array(P.flat().flatMap(rgb))
    for (const c of cells) {
      const p = people.get(c.n)
      c.line = proof && c.n > 3 ? (PROOF_AT[p.status] ?? 2) : lineOf(c.n)
      c.proof = proof || p.solid ? 1 : 0
    }
    G?.layout(rr, SP)
  }
  function states(dt) {
    let moving = false
    const path = new Set(),
      Y = s.year
    if (s.id && s.trace) for (let k = s.id; k; k >>= 1) path.add(k)
    for (const c of cells) {
      const life = Y == null ? 0.5 : c.d === 9999 ? (Y >= c.b ? 1 : 0) : Y < c.b ? 0 : Y <= c.d ? 1 : 0.5,
        k = Math.min(1, dt * 8)
      const sel = c.n === s.id || s.link?.includes(c.n) ? 1 : path.has(c.n) ? 0.55 : c.n === hover ? 0.5 : 0
      const off = s.branch != null && c.n > 3 && branchOf(c.n) !== s.branch
      const dim = s.link?.includes(c.n) ? 0 : s.id && s.trace && !path.has(c.n) ? 0.55 : off ? 0.85 : s.members && c.n > 3 && !mem(c.n) && c.n !== s.id ? 0.45 : 0
      moving = near(c, "life", life, k) | near(c, "sel", sel, k) | near(c, "dim", dim, k) | moving
    }
    return !!moving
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
    const night = !s.light
    const lifted = full || pulses.length || s.id || hover
    if (!lifted && !inked) return
    // The labels move only with the camera. drawnAt is emptied when what they say may have changed.
    if (!full && !pulses.length && drawnAt === T) return
    drawnAt = pulses.length ? null : T
    inked = !!lifted
    cx.setTransform(ratio, 0, 0, ratio, 0, 0)
    cx.clearRect(0, 0, W, H)
    cx.textAlign = "center"
    cx.textBaseline = "middle"
    for (const c of full ? cells : []) {
      if (c.off) continue
      const X = T.x + T.k * c.x,
        Y = T.y + T.k * c.y,
        m = T.k * 90 + 40
      if (X < -m || Y < -m || X > W + m || Y > H + m) continue
      if (c.t[0][3] * T.k < 2.6) continue
      const a = bound(bloom * 17 - c.g - 0.8, 0, 1) * (s.year != null && c.life < 0.4 ? (c.n === 1 ? 0 : 0.2) + c.life : 1)
      if (a < 0.02) continue
      const lit = shine(c)
      cx.fillStyle = c.n === 1 ? (night ? "#07080a" : "#fff") : lit > 0.5 ? "#050608" : night ? "#f3f5f8" : "#0b0d11"
      const base = a * (c.n === 1 ? 1 : 1 - c.dim * 0.55)
      cx.save()
      cx.translate(X, Y)
      cx.rotate(c.r)
      for (const [t, x, y, f, w] of c.t) {
        cx.globalAlpha = base * (w < 500 ? 0.74 : 1)
        cx.font = w + " " + (f * T.k).toFixed(2) + "px " + FACE
        cx.fillText(t, x * T.k, y * T.k)
      }
      cx.restore()
    }
    cx.globalAlpha = 1
    cx.globalCompositeOperation = night ? "lighter" : "source-over"
    for (const p of pulses) {
      const a = at[p.n],
        b = at[p.n >> 1],
        e = ease(Math.min(1, p.t)),
        x = T.x + T.k * (a.x + (b.x - a.x) * e),
        y = T.y + T.k * (a.y + (b.y - a.y) * e),
        q = 26 * Math.sin(Math.PI * Math.min(1, p.t)) * bound(T.k * 1.4, 0.5, 1.4) + 1,
        tone = HEX[a.line]
      const gd = cx.createRadialGradient(x, y, 0, x, y, q)
      gd.addColorStop(0, night ? "#ffffffee" : tone)
      gd.addColorStop(0.25, tone + "99")
      gd.addColorStop(1, tone + "00")
      cx.fillStyle = gd
      cx.beginPath()
      cx.arc(x, y, q, 0, 7)
      cx.fill()
    }
    cx.globalCompositeOperation = "source-over"
    tags(night)
  }
  // Names that would be too small to read are lifted out of their cells as labels.
  function tags(night) {
    // They arrive when the fan has opened and the camera is there.
    if (bloom < 1) return
    const ids = [s.id, hover, ...(s.link || []), ...(s.id && s.trace ? pathIds(s.id) : [])].filter((n, i, a) => n > 0 && a.indexOf(n) === i)
    const taken = []
    const traced = !!(s.id && s.trace),
      least = traced ? 6.6 : 11,
      h = 27
    const lifted = []
    for (const n of ids) {
      const c = at[n]
      if (!c || c.off || c.t[0][3] * T.k >= least || n === 1) continue
      // Nobody is named before they were born, unless their line is being traced.
      if (s.year != null && c.b > s.year && !traced) continue
      const p = people.get(n),
        strong = n === s.id,
        X = T.x + T.k * c.x,
        Y = T.y + T.k * c.y
      if (X < 0 || X > W || Y < pad.top - 20 || Y > H) continue
      const years = ((strong && W > 700) || traced) && p.years && p.status !== "Living" ? "  " + p.years : "",
        text = (traced ? p.brief : p.short) + years
      cx.font = (strong ? "600" : "500") + " 13px " + FACE
      lifted.push({ c, X, Y, strong, text, w: wide(text, strong) + 18, put: null })
    }
    if (traced && lifted.length > 2) inRows(lifted)
    else
      for (const t of lifted) {
        const { c, X, Y, w } = t
        // One selected name stands outward, clear of the larger names in the middle.
        const u = Math.hypot(c.x, c.y),
          out = t.strong && !traced ? [[(c.x / u) * (w / 2 + 18), (c.y / u) * 34]] : []
        for (const [dx, dy] of [...out, [0, -30], [0, 30], [w / 2 + 16, 0], [-w / 2 - 16, 0], [w * 0.5, -46], [-w * 0.5, -46], [w * 0.5, 46], [-w * 0.5, 46]]) {
          const x = bound(X + dx - w / 2, 8, W - w - 8),
            y = bound(Y + dy - h / 2, pad.top, H - pad.bottom - h)
          if (taken.some((t) => x < t.x + t.w + 4 && x + w + 4 > t.x && y < t.y + h + 4 && y + h + 4 > t.y)) continue
          taken.push((t.put = { x, y, w }))
          break
        }
      }
    for (const { X, Y, w, strong, text, put } of lifted) {
      if (!put) continue
      cx.font = (strong ? "600" : "500") + " 13px " + FACE
      cx.globalAlpha = 1
      cx.strokeStyle = night ? "#ffffffa0" : "#14161ba0"
      cx.lineWidth = 1
      cx.beginPath()
      cx.moveTo(X, Y)
      cx.lineTo(bound(X, put.x + 5, put.x + w - 5), bound(Y, put.y, put.y + h))
      cx.stroke()
      cx.beginPath()
      cx.roundRect(put.x, put.y, w, h, 6)
      cx.fillStyle = strong ? (night ? "#f8fbff" : "#12131b") : night ? "#070810ee" : "#fffffff2"
      cx.fill()
      cx.strokeStyle = night ? "#f5f7ff30" : "#14162730"
      cx.stroke()
      cx.fillStyle = strong ? (night ? "#07080b" : "#fff") : night ? "#f8fbff" : "#12131b"
      cx.fillText(text, put.x + w / 2, put.y + h / 2 + 0.5)
    }
  }
  // A traced line that has many small names gets them in rows, in order, so no leader crosses another.
  function inRows(list) {
    const step = 31,
      low = pad.top + 4,
      high = H - pad.bottom - 4 - list.length * step
    list.sort((a, b) => a.c.n - b.c.n)
    const a = list[0],
      z = list.at(-1),
      xs = list.map((t) => t.X),
      ys = list.map((t) => t.Y)
    rows ??= {
      level: Math.abs(z.Y - a.Y) > Math.abs(z.X - a.X),
      left: Math.min(...xs) > W - Math.max(...xs),
      up: Math.min(...ys) - pad.top > H - pad.bottom - Math.max(...ys),
      right: z.X > a.X,
    }
    const { left, up, right } = rows
    if (rows.level) {
      // The line runs up or down: names stand level with their people, on the side with more room.
      list.sort((p, q) => p.Y - q.Y)
      let y = bound(Math.min(...ys) - 13, low, Math.max(low, high))
      list.forEach((t, i) => {
        y = Math.max(y, Math.min(t.Y - 13, H - pad.bottom - 4 - (list.length - i) * step))
        t.put = { x: bound(left ? Math.min(...xs) - 26 - t.w : Math.max(...xs) + 26, 8, W - t.w - 8), y, w: t.w }
        y += step
      })
      return
    }
    // The line runs across: names step away from it, each reaching back from its own leader.
    const base = bound(up ? Math.min(...ys) - 14 - list.length * step : Math.max(...ys) + 18, low, Math.max(low, high))
    list.forEach((t, i) => {
      t.put = { x: bound(right ? t.X + 12 - t.w : t.X - 12, 8, W - t.w - 8), y: base + (up ? list.length - 1 - i : i) * step, w: t.w }
    })
  }
  const widths = new Map()
  const wide = (t, strong) => {
    const key = strong + t
    if (!widths.has(key)) widths.set(key, cx.measureText(t).width)
    return widths.get(key)
  }
  const pathIds = (n) => {
    const out = []
    for (let k = n >> 1; k > 1; k >>= 1) out.push(k)
    return out
  }
  function flat() {
    const c = glc.getContext("2d")
    if (!c) return
    c.setTransform(ratio, 0, 0, ratio, 0, 0)
    c.fillStyle = s.light ? "#f9f8f5" : "#06070a"
    c.fillRect(0, 0, W, H)
    for (const q of cells) {
      if (q.off) continue
      c.beginPath()
      if (q.n === 1) c.arc(T.x, T.y, rr[1] * T.k, 0, 7)
      else {
        const a = (q.a0 - 0.5) * SP - Math.PI / 2,
          b = (q.a1 - 0.5) * SP - Math.PI / 2
        c.arc(T.x, T.y, rr[q.g + 1] * T.k - 1, a, b)
        c.arc(T.x, T.y, rr[q.g] * T.k + 1, b, a, true)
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
      busy0 = dirty || settling || pulses.length || bloom < 1
    // At rest the light goes on through the glass, in pictures evenly apart.
    if (!busy0 && !time.due(ms)) return alive ? queue() : undefined
    const gap = time.beat(ms, !alive),
      dt = Math.min(0.05, (ms - prev) / 1000)
    prev = ms
    if (bloom < 1) {
      bloom = alive ? Math.min(1, bloom + (dt * 1000) / unfolding) : 1
      dirty = true
      drawnAt = null
    }
    const moving = busy0 && states(dt)
    settling = moving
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
      G.draw(camera, beam, time.t, s.light ? 0 : 1, bloom, pal, PAGE[+s.light], share, quick, ratio, busy)
    } else flat()
    if (busy) names(!quick)
    dirty = false
    if (busy || (alive && G)) queue()
  }
  function hit(mx, my) {
    const x = (mx - T.x) / T.k,
      y = (my - T.y) / T.k,
      r = Math.hypot(x, y)
    if (r < rr[1]) return 1
    const u = Math.atan2(x, -y) / SP + 0.5,
      g = rr.findIndex((v, i) => r >= v && r < rr[i + 1])
    return cells.find((c) => !c.off && c.g === g && c.n > 1 && u >= c.a0 && u <= c.a1)?.n || 0
  }
  tx.addEventListener("pointermove", (e) => {
    const box = tx.getBoundingClientRect()
    light = [e.clientX - box.left, e.clientY - box.top]
    if (e.pointerType === "mouse" && !e.buttons) {
      const n = hit(...light)
      if (n !== hover) {
        hover = n
        drawnAt = null
        tx.style.cursor = n ? "pointer" : ""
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
    const to = { ArrowUp: 2 * n, ArrowRight: 2 * n + 1, ArrowDown: n >> 1, ArrowLeft: n ^ 1 }[e.key]
    if (to == null) return
    e.preventDefault()
    if (at[to] && !at[to].off) {
      onSelect(to)
      fly(to, 500)
    }
  })
  function resize(goHome = true, anew = true) {
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h) return
    const same = w === W && h === H
    W = w
    H = h
    ratio = sharpness(W, H, 1)
    if (!same)
      for (const c of [tx, glc]) {
        c.width = Math.round(W * ratio)
        c.height = Math.round(H * ratio)
      }
    layout()
    palette()
    home = fit()
    const was = stood
    stood = host.getBoundingClientRect()
    if (goHome && was && !anew && !still()) {
      // The frame changed size, as when a profile opens. The fan goes from where it stood to its new place.
      cam.set({ x: T.x + was.left - stood.left, y: T.y + was.top - stood.top, k: T.k })
      cam.fly(home, 420)
    } else if (goHome) cam.set(home)
    if (!light[0]) light = [W * 0.5, H * 0.25]
    dirty = true
    queue()
  }
  function fly(n, ms = 1100, off = [0, 0]) {
    const c = at[n]
    if (!c || c.off || !W) return
    const f = Math.max(...c.t.map((t) => t[3])),
      k = n === 1 ? home.k * 1.5 : bound((W < 700 ? 17 : 21) / f, home.k * 1.25, home.k * 50)
    const mx = pad.left + (W - pad.left - pad.right) / 2 + off[0],
      my = pad.top + (H - pad.top - pad.bottom) / 2 + off[1]
    cam.fly({ x: mx - k * c.x, y: my - k * c.y, k }, still() ? 0 : ms)
  }
  // The whole line from this person to the root, as close as it can be and still be in view.
  function line(n, ms) {
    rows = null
    const c = at[n]
    if (!c || c.off || !W) return
    let x0 = -rr[1], x1 = rr[1], y0 = -rr[1], y1 = rr[1]
    for (let k = n; k > 1; k >>= 1) {
      const q = at[k],
        r = (rr[q.g + 1] - rr[q.g]) / 2
      x0 = Math.min(x0, q.x - r)
      x1 = Math.max(x1, q.x + r)
      y0 = Math.min(y0, q.y - r)
      y1 = Math.max(y1, q.y + r)
    }
    const w = W - pad.left - pad.right,
      h = H - pad.top - pad.bottom,
      f = Math.max(...c.t.map((t) => t[3])),
      k = bound(Math.min((w - 40) / (x1 - x0), (h - 40) / (y1 - y0)), home.k, Math.max(home.k, 24 / f))
    cam.fly({ x: pad.left + w / 2 - (k * (x0 + x1)) / 2, y: pad.top + h / 2 - (k * (y0 + y1)) / 2, k }, still() ? 0 : ms)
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
  let stamp = "",
    stood = null // where the frame stood on the page when it was last measured
  // The tie being pointed out, from child to parent: a bridge over the edge the two cells share,
  // short enough to leave both names clear.
  function thread() {
    const [a, b] = (s.link || []).map((n) => at[n])
    if (!a || !b || a.off || b.off) return null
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
    has: (n) => !!at[n] && !at[n].off,
    fly,
    frame: line,
    unfold: () => unfold(bloom < 1 ? 1300 : 1000),
    home: (ms = 900) => cam.fly(home, still() ? 0 : ms),
    zoom: (k) => cam.zoomBy(k, 260),
    where: () => ({ ...cam.value, W, H }),
    // A position only means the same thing in a frame of the same size.
    // What a passage follows from here: the cells of the selected line. See src/passage.js. Fan opens
    // with a move of its own, so nothing is brought to it.
    carry(coming) {
      const c = !coming && s.id > 1 && at[s.id]
      if (!c || c.off || !W) return null
      const box = tx.getBoundingClientRect(),
        line = []
      for (let k = s.id; k; k >>= 1) line.unshift([box.left + T.x + T.k * at[k].x, box.top + T.y + T.k * at[k].y])
      const [x, y] = line.at(-1),
        seen = x > box.left && x < box.right && y > box.top && y < box.bottom
      return seen ? { id: s.id, line: line.length > 2 ? line : null, spot: [x, y] } : null
    },
    place: (spot) => spot.W === W && spot.H === H && cam.set({ x: spot.x, y: spot.y, k: spot.k }),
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
      if (s.id !== before.id || s.trace !== before.trace) rows = null
      shown = !!s.shown
      if (s.pad) pad = s.pad
      const only = "year" in patch && Object.keys(patch).length === 1
      if (before.year != null && s.year != null && s.year > before.year && s.year - before.year < 4)
        for (const c of cells)
          if (!c.off && c.n > 1 && c.b > before.year && c.b <= s.year && pulses.length < 60 && !still()) pulses.push({ n: c.n, t: 0 })
      if (!shown) {
        cancelAnimationFrame(raf)
        raf = 0
        return
      }
      // A year passing changes no shape, so playback skips this and reads no layout.
      if (!only) {
        const people = [s.gens, s.members ? [...s.members].join() : "", s.branch].join("|"),
          now = [people, s.by, JSON.stringify(pad), host.clientWidth, host.clientHeight].join("|")
        if (now !== stamp) {
          const first = !stamp
          stamp = now
          resize(true, first || people !== cast)
          if (first) prev = performance.now()
          else if (people !== cast) unfold(800)
          cast = people
        }
      }
      dirty = true
      drawnAt = null
      queue()
    },
    evidence: EVIDENCE,
  }
}
