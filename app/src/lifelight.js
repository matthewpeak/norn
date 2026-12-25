// Lights that run along the lives in Timeline, each from a birth to a death. They have a canvas of
// their own between the strands and the names, so nothing else is drawn again for them.
import { clock, shine, ROUND } from "./pulse.js"
import { bound, coarse, lineColor, reducedMotion, release, seed, surface2d } from "./shared.js"

const YEARS = 11 // the length of a light's tail
export function lifeLights(host, canvas) {
  const time = clock()
  let g = null,
    w = 0,
    h = 0,
    raf = 0,
    lives = [], // { points: [{ year, py }], tone }
    names = [], // { x, y, wid }: the lights go out before they reach a name
    at = (year) => year, // where a year lies across the graph
    light = false,
    motion = false,
    own = null, // the strand of the chosen life, which always has a light of its own
    mine = null // the one that light is on: it goes out there before it changes over
  // A light takes one life after another. Which one comes next follows from how many there were.
  const runners = Array.from({ length: coarse.matches ? 14 : 30 }, (_, k) => ({
    rounds: Math.round((0.055 + 0.04 * seed(k + 7)) * ROUND),
    from: seed(k + 60),
    k,
    size: 0.6 + 0.55 * seed(k + 21),
    seen: 0,
  }))
  const chosen = { rounds: Math.round(0.09 * ROUND), from: 0.2, k: 99, size: 1.5, seen: 0 }
  // How clear a place is of names, 0 to 1.
  function room(x, y) {
    let free = 1
    for (let i = 0; i < names.length && free > 0; i++) {
      const n = names[i],
        dx = Math.max(0, Math.abs(x - n.x) - n.wid / 2),
        dy = Math.max(0, Math.abs(y - n.y) - 15)
      free = Math.min(free, Math.sqrt(dx * dx + dy * dy) / 26)
    }
    return free
  }
  function height(points, u) {
    const i = Math.min(points.length - 2, Math.floor(u))
    return points[i].py + (points[i + 1].py - points[i].py) * (u - i)
  }
  function run(r, life, u, ms, power) {
    const { points, tone } = life,
      far = u * (points.length - 1),
      first = points[0].year,
      x = at(first + far),
      y = height(points, far)
    // It comes up at the birth and dies away toward the death.
    const goal = power * room(x, y)
    r.seen += (goal - r.seen) * Math.min(1, ms / 180)
    const a = r.seen * Math.min(1, u * 6, (1 - u) * 6)
    if (a < 0.01) return
    g.strokeStyle = light ? tone : "#e8f4ff"
    g.lineWidth = 1.6 * r.size
    for (let i = 0; i < YEARS; i++) {
      const from = far - i,
        to = Math.max(0, from - 1)
      if (from <= 0) break
      g.globalAlpha = a * 0.62 * (1 - i / YEARS) ** 1.6
      g.beginPath()
      g.moveTo(at(first + from), height(points, from))
      g.lineTo(at(first + to), height(points, to))
      g.stroke()
    }
    shine(g, x, y, 17 * r.size, tone, 0.85 * a)
    shine(g, x, y, 4.4 * r.size, light ? tone : "#ffffff", 0.9 * a)
  }
  const alive = () => motion && !reducedMotion.matches && !host.hidden && lives.length > 0
  function queue() {
    if (!raf && alive() && !document.hidden) raf = requestAnimationFrame(frame)
  }
  function frame(now) {
    raf = 0
    if (!g || !alive() || document.hidden) return
    if (!time.due(now)) return queue()
    const ms = time.beat(now)
    g.clearRect(0, 0, w, h)
    g.globalCompositeOperation = light ? "source-over" : "lighter"
    const most = Math.min(runners.length, Math.ceil(lives.length / 3))
    for (let i = 0; i < most; i++) {
      const r = runners[i],
        p = (time.t * r.rounds) / ROUND + r.from,
        n = Math.floor(p)
      run(r, lives[Math.floor(seed(r.k * 31 + (n % r.rounds)) * lives.length)], p - n, ms, 0.8)
    }
    if (mine !== own && chosen.seen < 0.03) mine = own
    if (mine) {
      const p = time.turns(0.09, chosen.from)
      run(chosen, mine, p, ms, mine === own ? 1 : 0)
    }
    queue()
  }
  document.addEventListener("visibilitychange", queue)
  return {
    // The strands were painted anew.
    load(paths, size, years, day) {
      w = size.w
      h = size.h
      at = years
      light = day
      g = surface2d(canvas, w, h)
      lives = paths.filter((p) => p.points.length > 12).map(({ l, points }) => ({ id: l.personId, points, tone: lineColor(l, day) }))
      own = mine = null
      for (const r of runners) r.seen = 0
      chosen.seen = 0
    },
    update(state) {
      motion = state.motion
      names = state.names
      own = (state.id != null && lives.find((l) => l.id === state.id)) || null
      if (!alive()) {
        cancelAnimationFrame(raf)
        raf = 0
        if (g && !host.hidden) g.clearRect(0, 0, w, h)
      } else queue()
    },
    rest() {
      g = null
      release(canvas)
    },
    destroy() {
      cancelAnimationFrame(raf)
      document.removeEventListener("visibilitychange", queue)
    },
  }
}
