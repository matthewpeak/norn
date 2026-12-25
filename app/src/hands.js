// Signatures that write themselves again. The ink is lifted from the scan, and appears along the way
// the pen went, in the order it went there. The paths are in content/hands.json. Nothing is drawn
// that is not on the scan: where the ink is faint, it stays faint.
import { el, lineColor, sharpness, release, bound, reducedMotion } from "./shared.js"
import { clock, shine } from "./pulse.js"
import { src } from "./covers.js"
import kept from "../content/hands.json"

export const said = { title: kept.title || "", says: kept.says || "" }
const REST = 0.05 // seconds the pen is off the paper between two strokes
const SPEED = 1500 // pixels of the scan in a second
let written = false // they write themselves once in a visit

// Everyone in view who has a signature here, the nearest first.
export function handOf(model, line) {
  return (kept.hands || [])
    .map((h) => ({ ...h, person: model.get(h.n), record: model.recordById.get(h.rec) }))
    .filter((h) => h.person?.branch === line && h.record?.images[h.page || 0])
    .sort((a, b) => a.person.gen - b.person.gen)[0]
}
function strokesOf(h) {
  let at = 0
  return (h.strokes || []).map((s) => {
    const points = (s.p || s).split(" ").map((p) => p.split(",").map(Number)),
      wide = s.w || 9.5,
      far = [0]
    for (let i = 1; i < points.length; i++) far.push(far[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
    const stroke = { points, wide, far, from: at, time: far.at(-1) / SPEED }
    at += stroke.time + REST
    return stroke
  })
}
// How dark each point is against the paper around it, from 0 to 1, whether the pen was black or
// nearly dry. The paper and the darkest ink nearby are worked out on a small copy.
function liftInk(image, [x, y, w, h]) {
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  const g = c.getContext("2d", { willReadFrequently: true })
  g.drawImage(image, x, y, w, h, 0, 0, w, h)
  const all = g.getImageData(0, 0, w, h),
    d = all.data,
    lum = new Float32Array(w * h)
  for (let i = 0; i < lum.length; i++) lum[i] = d[4 * i] * 0.3 + d[4 * i + 1] * 0.59 + d[4 * i + 2] * 0.11
  const S = 4,
    sw = Math.ceil(w / S),
    sh = Math.ceil(h / S)
  const most = (from, pick, rx, ry) => {
    const to = new Float32Array(sw * sh)
    for (let j = 0; j < sh; j++)
      for (let i = 0; i < sw; i++) {
        let v = -1
        for (let b = Math.max(0, j - ry); b <= Math.min(sh - 1, j + ry); b++) for (let a = Math.max(0, i - rx); a <= Math.min(sw - 1, i + rx); a++) v = Math.max(v, pick(from, a, b))
        to[j * sw + i] = v
      }
    return to
  }
  const soften = (v, r) => {
    for (const step of [1, sw])
      for (let again = 0; again < 2; again++) {
        const o = v.slice()
        for (let k = 0; k < v.length; k++) {
          let sum = 0,
            n = 0
          for (let q = -r; q <= r; q++) {
            const m = k + q * step
            if (m < 0 || m >= v.length || (step === 1 && Math.floor(m / sw) !== Math.floor(k / sw))) continue
            sum += o[m]
            n++
          }
          v[k] = sum / n
        }
      }
    return v
  }
  // In each small square the lightest point is paper, and the darkest may be ink.
  const light = new Float32Array(sw * sh).fill(0),
    dark = new Float32Array(sw * sh).fill(255)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = Math.floor(j / S) * sw + Math.floor(i / S),
        v = lum[j * w + i]
      if (v > light[k]) light[k] = v
      if (v < dark[k]) dark[k] = v
    }
  const at = (v, a, b) => v[b * sw + a],
    paper = soften(most(light, at, 1, 1), 3),
    depth = soften(most(paper.map((p, k) => Math.max(0, p - dark[k])), at, 5, 3), 4)
  const read = (v, i, j) => {
    const a = bound(i / S - 0.5, 0, sw - 1),
      b = bound(j / S - 0.5, 0, sh - 1),
      a0 = Math.floor(a),
      b0 = Math.floor(b),
      a1 = Math.min(sw - 1, a0 + 1),
      b1 = Math.min(sh - 1, b0 + 1),
      p = a - a0,
      q = b - b0
    return (at(v, a0, b0) * (1 - p) + at(v, a1, b0) * p) * (1 - q) + (at(v, a0, b1) * (1 - p) + at(v, a1, b1) * p) * q
  }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i
      d[4 * k] = d[4 * k + 1] = d[4 * k + 2] = 255
      d[4 * k + 3] = 255 * bound((read(paper, i, j) - lum[k]) / Math.max(18, read(depth, i, j)), 0, 1)
    }
  g.putImageData(all, 0, 0)
  return c
}

export function mountHands(scroller) {
  const time = clock()
  let hands = [],
    raf = 0,
    light = false,
    motion = true,
    seen = false,
    begun = 0
  const still = () => !motion || reducedMotion.matches
  const near = new IntersectionObserver(
    (all) => {
      for (const e of all) for (const h of hands) if (h.canvas === e.target) h.on = e.isIntersecting
      seen = hands.some((h) => h.on)
      queue()
    },
    { root: scroller },
  )
  function add(host, hand) {
    const canvas = el(host, "canvas", "hd-ink"),
      [, , w, h] = hand.box,
      strokes = strokesOf(hand)
    canvas.style.aspectRatio = w + " / " + h
    // All are shown at one scale, so a large hand stays larger than a small one.
    canvas.style.width = (w / Math.max(...(kept.hands || []).map((o) => o.box[2]))) * 100 + "%"
    canvas.setAttribute("aria-hidden", "true")
    const it = { ...hand, canvas, strokes, last: strokes.at(-1).from + strokes.at(-1).time, at: 0, raw: null, ink: null, size: 0, on: false, begin: null, fresh: true }
    const im = new Image()
    im.decoding = "async"
    im.src = src(hand.record.images[hand.page || 0])
    im.decode()
      .then(() => {
        if (Math.abs((im.naturalWidth / im.naturalHeight) * (hand.size[1] / hand.size[0]) - 1) > 0.02) return
        const k = im.naturalWidth / hand.size[0]
        it.raw = liftInk(im, hand.box.map((v) => Math.round(v * k)))
        queue()
      })
      .catch(() => {})
    hands.push(it)
    near.observe(canvas)
  }
  // The ink at the size it is shown, with a firm edge, in the color of the line.
  function ready(h) {
    const wide = h.canvas.clientWidth
    if (!h.raw || !wide) return false
    const tone = lineColor(h.person, light)
    if (h.size === wide && h.tone === tone) return true
    const s = sharpness(wide, wide / 4),
      W = Math.round(wide * s),
      H = Math.round((W * h.box[3]) / h.box[2])
    release(h.ink)
    h.ink = document.createElement("canvas")
    h.canvas.width = h.ink.width = W
    h.canvas.height = h.ink.height = H
    const g = h.ink.getContext("2d", { willReadFrequently: true })
    g.imageSmoothingQuality = "high"
    g.drawImage(h.raw, 0, 0, W, H)
    const all = g.getImageData(0, 0, W, H),
      d = all.data
    for (let i = 3; i < d.length; i += 4) d[i] = 255 * bound((d[i] / 255 - 0.1) / 0.55, 0, 1) ** 0.8
    g.putImageData(all, 0, 0)
    g.globalCompositeOperation = "source-in"
    g.fillStyle = tone
    g.fillRect(0, 0, W, H)
    Object.assign(h, { size: wide, tone, scale: W / h.box[2], fresh: true })
    return true
  }
  // Leaves on the canvas the ink along the way of the pen up to now, and gives where the pen is.
  function write(h, now) {
    const g = h.canvas.getContext("2d"),
      k = h.scale
    let tip = null
    g.globalCompositeOperation = "source-over"
    g.globalAlpha = 1
    g.clearRect(0, 0, h.canvas.width, h.canvas.height)
    g.lineCap = g.lineJoin = "round"
    g.strokeStyle = "#000"
    for (const { points: p, far, wide, from, time: whole } of h.strokes) {
      if (now <= from) break
      const reach = bound((now - from) / whole, 0, 1) * far.at(-1)
      g.lineWidth = wide * k
      g.beginPath()
      g.moveTo(p[0][0] * k, p[0][1] * k)
      let i = 1
      for (; i < p.length && far[i] <= reach; i++) g.lineTo(p[i][0] * k, p[i][1] * k)
      if (i < p.length) {
        const u = (reach - far[i - 1]) / (far[i] - far[i - 1])
        tip = [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * u, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * u]
        g.lineTo(tip[0] * k, tip[1] * k)
      }
      g.stroke()
    }
    g.globalCompositeOperation = "source-in"
    g.drawImage(h.ink, 0, 0)
    g.globalCompositeOperation = "source-over"
    return tip
  }
  const queue = () => {
    if (!raf && seen && !document.hidden) raf = requestAnimationFrame(paint)
  }
  function paint(now) {
    raf = 0
    if (!seen || document.hidden) return
    const resting = hands.every((h) => h.done),
      quiet = still()
    if (resting && !quiet && !time.due(now)) return queue()
    time.beat(now, quiet)
    // Afterwards one light goes over the names, one after another, and the ink answers.
    const turn = time.turns(0.04) * hands.length
    let more = !quiet
    begun ||= now
    hands.forEach((h, i) => {
      if (!h.on || !ready(h)) return
      if (quiet || written) h.done = true
      if (!h.done) {
        // Each begins while the one before it is still being finished.
        const before = hands[i - 1]
        if (h.begin == null) {
          if (before?.raw && before.on && !(before.at > before.last * 0.72)) return
          h.begin = now
        }
        h.at = ((now - h.begin) / 1000) * (0.8 + 0.2 * Math.min(1, (now - h.begin) / 500))
        const tip = write(h, h.at)
        if (tip && !light) shine(h.canvas.getContext("2d"), tip[0] * h.scale, tip[1] * h.scale, 34 * h.scale * 0.6, "#ffffff", 0.55)
        if (h.at >= h.last) h.done = true
        h.fresh = true
        return
      }
      const over = Math.floor(turn) === i && !quiet
      if (!h.fresh && !over) return
      h.whole ??= document.createElement("canvas")
      if (h.fresh) {
        write(h, h.last + 1)
        h.whole.width = h.canvas.width
        h.whole.height = h.canvas.height
        h.whole.getContext("2d").drawImage(h.canvas, 0, 0)
        h.fresh = false
      }
      const g = h.canvas.getContext("2d")
      g.globalAlpha = 1
      g.clearRect(0, 0, h.canvas.width, h.canvas.height)
      g.drawImage(h.whole, 0, 0)
      if (over) {
        const u = turn - i,
          x = (u * 1.3 - 0.15) * h.canvas.width
        g.globalCompositeOperation = "source-atop"
        shine(g, x, h.canvas.height / 2, h.canvas.width * 0.16, light ? "#14161b" : "#ffffff", 0.85 * Math.sin(Math.PI * u))
        g.globalCompositeOperation = "source-over"
        g.globalAlpha = 1
      }
    })
    if (hands.length && hands.every((h) => h.done)) written = true
    if (hands.some((h) => h.on && !h.done && h.raw)) more = true
    if (more) queue()
  }
  return {
    add,
    clear() {
      near.disconnect()
      for (const h of hands) release(h.ink, h.whole, h.raw, h.canvas)
      hands = []
      seen = false
    },
    update(state) {
      if (light !== state.light || motion !== state.motion) for (const h of hands) h.fresh = true
      light = state.light
      motion = state.motion
      queue()
    },
    again: queue,
    stop() {
      cancelAnimationFrame(raf)
      raf = 0
    },
  }
}
