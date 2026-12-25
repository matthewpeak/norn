// Plain lines with the calls of silk.js, for a device whose graphics chip cannot be had. The names
// and everything they do stay the same; only the material is missing.
import { branchColors, tones } from "../settings.js"
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (t) => t * t * (3 - 2 * t)
const NONE = "#c3cbd9"

export function mountLines(canvas) {
  const g = canvas.getContext("2d"),
    parts = new Map(), // "person:line" to one length of a line
    spots = new Map() // person to { from, to, now }
  let w = 1,
    h = 1,
    dpr = 1,
    cam = [0, 0, 1],
    day = false,
    quiet = false,
    flow = null,
    lit = null,
    dark = new Set()
  const at = (p, t) => {
    const u = 1 - t,
      a = u * u * u,
      b = 3 * u * u * t,
      c = 3 * u * t * t,
      d = t * t * t
    return [a * p[0] + b * p[2] + c * p[4] + d * p[6], a * p[1] + b * p[3] + c * p[5] + d * p[7]]
  }
  function step(now = performance.now()) {
    if (!flow) return
    const t = flow.ms > 0 ? Math.min(1, (now - flow.start) / flow.ms) : 1,
      e = smooth(t)
    for (const s of spots.values()) s.now = [lerp(s.from[0], s.to[0], e), lerp(s.from[1], s.to[1], e)]
    for (const [k, q] of parts) {
      q.now = q.from.map((v, i) => lerp(v, q.to[i], e))
      q.power = lerp(q.was, q.goal, e)
      q.amp = lerp(q.wasAmp, q.goalAmp, e)
      if (t === 1 && !q.goal) parts.delete(k)
    }
    if (t === 1) flow = null
  }
  function show({ edges, rows }, ms = 0) {
    step()
    const keep = new Set(),
      put = (id, to) => {
        const s = spots.get(id)
        spots.set(id, { from: s ? s.now : to, to, now: s ? s.now : to })
      },
      add = (id, l, to, amp, start) => {
        const k = id + ":" + l.line
        keep.add(k)
        const q = parts.get(k) || { now: start || to, power: 0, amp }
        parts.set(k, { ...q, id, line: l, from: q.now, to, was: q.power, goal: l.thin ? 0.55 : 1, wasAmp: q.amp, goalAmp: amp })
      }
    if (rows)
      for (const r of rows) {
        put(r.id, [r.x0, r.y])
        const to = [r.x0, r.y, lerp(r.x0, r.x1, 0.33), r.y, lerp(r.x0, r.x1, 0.67), r.y, r.x1, r.y],
          own = [...parts.values()].filter((q) => q.id === r.id)
        for (const q of own.length ? own : [{ line: { line: r.id, family: r.family ?? null, shade: 0 } }]) add(r.id, q.line, to, 1.5)
      }
    else
      for (const e of edges) {
        const old = spots.get(e.from)?.now || e.path[0]
        put(e.key, e.path[3])
        if (!spots.has(e.from) || !edges.some((q) => q.key === e.from)) put(e.from, e.path[0])
        for (const l of e.lanes) add(e.key, { ...l, thin: e.thin }, e.path.flat(), e.thin ? 1 : 2 + e.lanes.length, [...old, ...old, ...old, ...old])
      }
    for (const [k, q] of parts) if (!keep.has(k)) Object.assign(q, { from: q.now, to: q.now, was: q.power, goal: 0, wasAmp: q.amp, goalAmp: q.amp })
    flow = { start: performance.now(), ms: quiet ? 0 : ms }
    if (!flow.ms) step()
  }
  function draw() {
    step()
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.fillStyle = day ? "#f9f8f5" : "#06070a"
    g.fillRect(0, 0, w, h)
    g.translate(cam[0], cam[1])
    g.scale(cam[2], cam[2])
    for (const q of parts.values()) {
      const f = q.line.family
      g.strokeStyle = f == null ? NONE : day ? tones[f].day : branchColors[f]
      g.globalAlpha = q.power * (dark.has(q.id) ? 0.1 : lit && !lit.has(q.id) ? 0.2 : 0.85)
      g.lineWidth = 1.2
      g.setLineDash(q.line.sure === 1 ? [5, 5] : q.line.sure === 0 ? [2, 6] : [])
      for (let k = 0; k < 3; k++) {
        g.beginPath()
        for (let i = 0; i <= 40; i++) {
          const t = i / 40,
            [x, y] = at(q.now, t),
            [a, b] = at(q.now, Math.max(0, t - 0.01)),
            [c, d] = at(q.now, Math.min(1, t + 0.01)),
            n = Math.hypot(c - a, d - b) || 1,
            o = q.amp * Math.sin(t * Math.PI * 3 + q.line.shade * 2.4 + k * 0.5) + (k - 1) * 1.1
          g.lineTo(x - ((d - b) / n) * o, y + ((c - a) / n) * o)
        }
        g.stroke()
      }
    }
    g.setLineDash([])
    g.globalAlpha = 1
  }
  return {
    show,
    draw,
    light: (ids) => (lit = ids && new Set(ids)),
    shade: (s) => (dark = new Set(s.dark || [])),
    pointAt: (id) => (step(), spots.get(id)?.now),
    girth: (id) => 3 + Math.min(4, [...parts.values()].filter((q) => q.id === id).length),
    hit(x, y, reach) {
      let best = null,
        near = reach
      for (const q of parts.values())
        for (let i = 2; i <= 20 && q.goal; i++) {
          const p = at(q.now, i / 20),
            d = Math.hypot(p[0] - x, p[1] - y)
          if (d < near) [near, best] = [d, q.id]
        }
      return best
    },
    look: (x, y, k) => (cam = [x, y, k]),
    theme: (light) => (day = light),
    size(a, b, s) {
      ;[w, h, dpr] = [a, b, s]
      canvas.width = Math.round(a * s)
      canvas.height = Math.round(b * s)
    },
    moving: () => (step(), !!flow),
    still: (on) => (quiet = on),
    rest: () => (canvas.width = canvas.height = 1),
    dispose: () => parts.clear(),
  }
}
