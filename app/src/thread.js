// Points out one family tie in the tree for a few seconds: the strand from parent to child lights
// up, with the words of the record beside it, while everything else falls back a little.
// view.thread() gives the strand as last drawn, so this follows the tree wherever it moves.
import { el, bound, reducedMotion } from "./shared.js"

const NS = "http://www.w3.org/2000/svg"
const shape = (host, name, cls) => {
  const n = document.createElementNS(NS, name)
  n.setAttribute("class", cls)
  host.append(n)
  return n
}
const HOLD = 3400

export function pointOut(host, view, { quote, source, tone, still, onEnd }) {
  still ||= reducedMotion.matches
  // The light goes under the names of the tree where it has them, and the words go on top.
  const stage = host.querySelector(".br"),
    layers = [0, 1].map(() => {
      const n = el(host, "div", "tie" + (still ? " tie-still" : ""))
      n.style.setProperty("--tone", tone)
      return n
    }),
    [under, over] = layers,
    mood = (c) => layers.forEach((n) => n.classList.add(c))
  if (stage) {
    stage.querySelector(".br-people").before(under)
    stage.classList.add("tie-hush")
  }
  const veil = el(under, "div", "tie-veil")
  const svg = shape(under, "svg", "tie-light")
  svg.setAttribute("aria-hidden", "true")
  const lines = ["tie-glow", "tie-strand", "tie-core"].map((c) => {
    const n = shape(svg, "path", c)
    n.setAttribute("pathLength", "1")
    return n
  })
  const ends = [shape(svg, "circle", "tie-end"), shape(svg, "circle", "tie-end")]
  ends.forEach((c) => c.setAttribute("r", "5"))
  const words = el(over, "div", "tie-words")
  el(words, "q", "", quote)
  el(words, "small", "", source)
  let W, H, w, h
  function measure() {
    W = host.clientWidth
    H = host.clientHeight
    w = words.offsetWidth
    h = words.offsetHeight
  }
  let raf = 0,
    timer = 0,
    done = false,
    seat = null
  function draw() {
    const p = view.thread?.()
    if (!p) return
    const d = "M" + p.map((q) => q[0].toFixed(1) + " " + q[1].toFixed(1)).join("L")
    // From the parent down to the child, the way the family runs.
    const down = "M" + [...p].reverse().map((q) => q[0].toFixed(1) + " " + q[1].toFixed(1)).join("L")
    lines.forEach((n, i) => n.setAttribute("d", i ? down : d))
    ;[p[0], p.at(-1)].forEach((q, i) => {
      ends[i].setAttribute("cx", q[0].toFixed(1))
      ends[i].setAttribute("cy", q[1].toFixed(1))
    })
    const m = p[12]
    veil.style.setProperty("--x", m[0].toFixed(0) + "px")
    veil.style.setProperty("--y", m[1].toFixed(0) + "px")
    if (seat) words.style.transform = "translate(" + bound(m[0] + seat[0] - w / 2, 10, W - w - 10).toFixed(1) + "px," + bound(m[1] + seat[1] - h / 2, 8, H - h - 8).toFixed(1) + "px)"
  }
  // Once the strand has come to rest, the words take the nearest place clear of it and the names.
  function sit() {
    const p = view.thread?.()
    if (!p) return
    measure()
    const at = host.getBoundingClientRect(),
      tags = [...host.querySelectorAll(".br-name")].map((n) => {
        const r = n.getBoundingClientRect()
        return { l: r.left - at.left - 8, r: r.right - at.left + 8, t: r.top - at.top - 6, b: r.bottom - at.top + 6, cost: n.parentNode.classList.contains("linked") ? 900 : 260 }
      }),
      m = p[12],
      // Without name tags the names are written in the cells along the strand.
      clear = tags.length ? 13 : 42,
      // The line goes on past the child, so keep off that side too.
      on = [...p, ...[1, 2, 3].map((k) => [p[0][0] + ((p[0][0] - p.at(-1)[0]) * k) / (tags.length ? 3 : 0.7), p[0][1] + ((p[0][1] - p.at(-1)[1]) * k) / (tags.length ? 3 : 0.7)])]
    let best = Infinity
    for (let l = 10; l <= W - w - 10; l += 14)
      for (let t = 8; t <= H - h - 8; t += 12) {
        const x = l + w / 2 - m[0],
          y = t + h / 2 - m[1]
        let c = Math.hypot(x * 0.8, y)
        for (const r of tags) if (l < r.r && l + w > r.l && t < r.b && t + h > r.t) c += r.cost
        for (const q of on) if (q[0] > l - clear && q[0] < l + w + clear && q[1] > t - clear && q[1] < t + h + clear) c += 120
        if (c < best) {
          best = c
          seat = [x, y]
        }
      }
    mood("tie-said")
  }
  const settle = () => {
    if (done) return
    sit()
    draw()
  }
  // The profile sheet may still be taking its place, which moves the tree.
  const room = new ResizeObserver(() => (still || seat) && requestAnimationFrame(settle))
  room.observe(host)
  measure()
  const step = () => {
    draw()
    raf = requestAnimationFrame(step)
  }
  const stop = () => end(true)
  function end(soon) {
    if (done) return
    done = true
    clearTimeout(timer)
    for (const k of ["pointerdown", "wheel", "keydown"]) removeEventListener(k, stop, true)
    onEnd?.()
    mood("tie-out")
    if (soon) mood("tie-soon")
    stage?.classList.remove("tie-hush")
    setTimeout(
      () => {
        cancelAnimationFrame(raf)
        room.disconnect()
        layers.forEach((n) => n.remove())
      },
      still ? 0 : soon ? 200 : 900,
    )
  }
  if (still) {
    // The finished picture at once, with nothing moving.
    settle()
    timer = setTimeout(end, HOLD + 900)
  } else {
    step()
    requestAnimationFrame(() => mood("tie-on"))
    timer = setTimeout(() => {
      sit()
      timer = setTimeout(end, HOLD)
    }, 950)
  }
  // Any touch, scroll or key hands the tree straight back.
  setTimeout(() => {
    if (!done) for (const k of ["pointerdown", "wheel", "keydown"]) addEventListener(k, stop, { capture: true, passive: true })
  }, 60)
  return { end }
}
