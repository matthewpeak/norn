// One small pan and zoom controller for the fan and the record viewer: drag, wheel, pinch,
// double tap, keyboard zoom and animated moves. State is {x, y, k}: screen = k * point + (x, y).
import { bound, reducedMotion } from "./shared.js"

// Safari reports two fingers on a trackpad as gesture events, which it also sends for fingers on the
// glass. Those are already being followed as pointers, so busy() says when to leave them alone.
export function padPinch(node, { busy = () => false, zoom }) {
  let was = 1
  const start = (e) => {
    e.preventDefault()
    was = 1
  }
  const change = (e) => {
    e.preventDefault()
    if (busy() || !(e.scale > 0)) return
    const box = node.getBoundingClientRect()
    zoom(e.scale / was, e.clientX - box.left, e.clientY - box.top)
    was = e.scale
  }
  node.addEventListener("gesturestart", start)
  node.addEventListener("gesturechange", change)
  return () => {
    node.removeEventListener("gesturestart", start)
    node.removeEventListener("gesturechange", change)
  }
}
// Wheel and trackpad zoom for the pictures that keep a camera of their own. zoom(factor, x, y) is
// called at most once a frame. A mouse wheel moves in steps, and is smoothed over a few frames.
export function zoomPad(node, { busy, zoom }) {
  let left = 0,
    raf = 0,
    x = 0,
    y = 0,
    ease = 26,
    last = 0
  const step = (now) => {
    const near = Math.abs(left) < 0.003,
      part = near || reducedMotion.matches ? left : left * (1 - Math.exp(-bound(now - last, 4, 50) / ease))
    last = now
    left -= part
    raf = Math.abs(left) > 0 ? requestAnimationFrame(step) : 0
    zoom(Math.exp(part), x, y)
  }
  const wheel = (e) => {
    e.preventDefault()
    if (busy?.()) return
    const box = node.getBoundingClientRect()
    x = e.clientX - box.left
    y = e.clientY - box.top
    ease = Math.abs(e.deltaY) >= 40 && !e.ctrlKey ? 70 : 26
    left = bound(left - Math.LN2 * e.deltaY * (e.deltaMode === 1 ? 0.05 : e.deltaMode ? 1 : 0.0022) * (e.ctrlKey ? 5 : 1), -1.6, 1.6)
    if (raf) return
    last = performance.now() - 16
    raf = requestAnimationFrame(step)
  }
  node.addEventListener("wheel", wheel, { passive: false })
  const off = padPinch(node, { busy, zoom })
  return () => {
    cancelAnimationFrame(raf)
    node.removeEventListener("wheel", wheel)
    off()
  }
}

const smooth = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

export function panZoom(node, { onChange, limits, settle = (t) => t, onTap, onPress, onDoubleTap, onSwipe, canSwipe, enabled = () => true }) {
  let t = { x: 0, y: 0, k: 1 },
    raf = 0,
    fingers = new Map(),
    start = null,
    lastTap = null,
    tapTimer = 0,
    trail = [],
    pulls = [] // the last places of a sideways swipe, for its speed
  const apply = (next, why = "move") => {
    t = settle(next, why)
    onChange(t, why)
  }
  let wheel = null
  const stop = () => {
    wheel = null
    cancelAnimationFrame(raf)
    raf = 0
  }
  // Read when a touch begins, not for every move of it.
  let corner = null
  const box = () => node.getBoundingClientRect()
  function set(next) {
    stop()
    apply(next, "set")
  }
  // glide: start at the speed the hand left off, and slow down.
  function fly(next, ms = 420, glide = false) {
    stop()
    const end = settle(next, "end")
    if (ms <= 0 || reducedMotion.matches) return apply(end, "end")
    const from = { ...t },
      begun = performance.now(),
      rect = box(),
      cx = rect.width / 2,
      cy = rect.height / 2
    // Move the point at the centre of the frame, and change scale evenly, so long moves feel level.
    const p = [(cx - from.x) / from.k, (cy - from.y) / from.k],
      q = [(cx - end.x) / end.k, (cy - end.y) / end.k]
    const turn = (now) => {
      const u = bound((now - begun) / ms, 0, 1),
        e = glide ? 1 - (1 - u) ** 3 : smooth(u)
      if (u === 1) {
        raf = 0
        apply(end, "end")
        return
      }
      const k = from.k * (end.k / from.k) ** e
      const w = Math.abs(end.k - from.k) < 1e-6 ? e : (1 / k - 1 / from.k) / (1 / end.k - 1 / from.k)
      t = { k, x: cx - k * (p[0] + (q[0] - p[0]) * w), y: cy - k * (p[1] + (q[1] - p[1]) * w) }
      onChange(t, "fly")
      raf = requestAnimationFrame(turn)
    }
    raf = requestAnimationFrame(turn)
  }
  function about(k, x, y, base = t) {
    const [lo, hi] = limits()
    k = bound(k, lo, hi)
    const r = k / base.k
    return { k, x: x - (x - base.x) * r, y: y - (y - base.y) * r }
  }
  function zoomBy(factor, ms = 240, x = node.clientWidth / 2, y = node.clientHeight / 2) {
    fly(about(t.k * factor, x, y), ms)
  }
  function begin() {
    const pts = [...fingers.values()]
    const x = pts.reduce((a, p) => a + p.x, 0) / pts.length,
      y = pts.reduce((a, p) => a + p.y, 0) / pts.length
    const spread = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0
    start = { x, y, spread, t: { ...t }, moved: start?.moved || pts.length > 1, count: pts.length, at: performance.now() }
  }
  node.addEventListener("pointerdown", (e) => {
    if (!enabled(e) || (e.pointerType === "mouse" && e.button !== 0)) return
    if (!fingers.size || !corner) corner = box()
    const r = corner
    stop()
    node.setPointerCapture?.(e.pointerId)
    if (!fingers.size) start = null
    fingers.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top })
    trail = []
    pulls = []
    begin()
  })
  node.addEventListener("pointermove", (e) => {
    if (!fingers.has(e.pointerId) || !start) return
    const r = corner
    fingers.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top })
    const pts = [...fingers.values()],
      x = pts.reduce((a, p) => a + p.x, 0) / pts.length,
      y = pts.reduce((a, p) => a + p.y, 0) / pts.length
    if (!start.moved && Math.hypot(x - start.x, y - start.y) < 5) return
    start.moved = true
    start.dx = x - start.x
    start.dy = y - start.y
    pulls.push([e.timeStamp, x])
    if (pulls.length > 6) pulls.shift()
    if (pts.length === 1 && canSwipe?.()) {
      onSwipe?.(start.dx, false)
      return
    }
    let k = start.t.k
    if (pts.length > 1 && start.spread) {
      const [lo, hi] = limits()
      k = bound((start.t.k * Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)) / start.spread, lo * 0.8, hi)
    }
    const f = k / start.t.k
    apply({ k, x: x - (start.x - start.t.x) * f, y: y - (start.y - start.t.y) * f }, "drag")
    trail.push([performance.now(), t.x, t.y])
    if (trail.length > 6) trail.shift()
  })
  function lift(e) {
    if (!fingers.has(e.pointerId)) return
    const p = fingers.get(e.pointerId)
    fingers.delete(e.pointerId)
    if (fingers.size) return begin()
    const s = start
    start = null
    if (!s) return
    if (!s.moved) {
      if (e.type === "pointercancel") return
      const now = performance.now()
      if (onDoubleTap && lastTap && now - lastTap.at < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 28) {
        clearTimeout(tapTimer)
        lastTap = null
        onDoubleTap(p.x, p.y)
        return
      }
      lastTap = { at: now, x: p.x, y: p.y }
      // Where a double tap means something, a finger's tap waits a moment to see if there is one.
      if (onTap && onPress && e.pointerType !== "mouse") {
        onPress(p.x, p.y)
        clearTimeout(tapTimer)
        tapTimer = setTimeout(() => onTap(p.x, p.y, e), 230)
      } else if (onTap) onTap(p.x, p.y, e)
      return
    }
    if (s.count === 1 && canSwipe?.()) {
      const a = pulls[0],
        b = pulls.at(-1),
        speed = b && b[0] - a[0] > 8 && e.timeStamp - b[0] < 60 ? (b[1] - a[1]) / (b[0] - a[0]) : 0
      onSwipe?.(s.dx || 0, true, e.type === "pointercancel" ? 0 : speed)
      return
    }
    // Let a flick carry on a little, then settle inside the limits.
    const a = trail[0],
      b = trail.at(-1)
    if (s.count === 1 && a && b && b[0] - a[0] > 8 && performance.now() - b[0] < 60) {
      const vx = (b[1] - a[1]) / (b[0] - a[0]),
        vy = (b[2] - a[2]) / (b[0] - a[0])
      if (Math.hypot(vx, vy) > 0.25) return fly({ k: t.k, x: t.x + vx * 160, y: t.y + vy * 160 }, 480, true)
    }
    const [lo] = limits(),
      end = settle(t.k < lo ? { ...t, k: lo } : t, "end")
    if (Math.abs(end.x - t.x) + Math.abs(end.y - t.y) > 0.5 || end.k !== t.k) fly(end, 220, true)
  }
  node.addEventListener("pointerup", lift)
  node.addEventListener("pointercancel", lift)
  node.addEventListener(
    "wheel",
    (e) => {
      if (!enabled(e)) return
      e.preventDefault()
      const r = box(),
        d = -e.deltaY * (e.deltaMode === 1 ? 0.05 : e.deltaMode ? 1 : 0.0022) * (e.ctrlKey ? 5 : 1)
      const [lo, hi] = limits()
      const goal = bound((wheel ? wheel.k : t.k) * 2 ** d, lo, hi)
      if (!wheel) stop()
      const going = !!wheel
      // A mouse wheel moves in big steps and needs a longer glide than a trackpad.
      wheel = { k: goal, x: e.clientX - r.left, y: e.clientY - r.top, ease: Math.abs(e.deltaY) >= 40 && !e.ctrlKey ? 70 : 26 }
      if (reducedMotion.matches) {
        const w = wheel
        stop()
        return apply(about(w.k, w.x, w.y), "end")
      }
      // Wheels move in steps. Glide between them so the picture never jumps.
      if (going) return
      let last = performance.now()
      const step = (now) => {
        if (!wheel) return
        const left = Math.log(wheel.k / t.k),
          near = Math.abs(left) < 0.0015,
          part = near ? 1 : 1 - Math.exp(-Math.max(4, Math.min(50, now - last)) / wheel.ease)
        last = now
        const w = wheel
        if (near) wheel = null
        raf = near ? 0 : requestAnimationFrame(step)
        apply(about(t.k * Math.exp(left * part), w.x, w.y), near ? "end" : "move")
      }
      raf = requestAnimationFrame(step)
    },
    { passive: false },
  )
  padPinch(node, { busy: () => fingers.size > 0 || !enabled(), zoom: (factor, x, y) => (stop(), apply(about(t.k * factor, x, y), "move")) })
  return {
    set,
    fly,
    zoomBy,
    about,
    stop,
    get value() {
      return t
    },
    get busy() {
      return !!raf || fingers.size > 0
    },
  }
}
