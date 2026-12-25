// The picture of one record. The whole of it is shown first, fitted to its space whatever its shape.
// Then pinch, wheel, double tap and the buttons zoom, drag moves, and one button fills the screen.
// Where content/evidence.json marks a passage, the view moves in on it with the writing around it.
// The outlines are drawn over the scan, never on it.
//
// It is made for one record and thrown away with it, so nothing it knows can reach the next one.
import { el, button, setText, bound } from "./shared.js"
import { panZoom } from "./gestures.js"
import { src, shapes } from "./covers.js"

const icon = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + "</svg>"
const NS = "http://www.w3.org/2000/svg"
const ROW = 48 // the row of buttons under the picture: .rd-strip
// A closed outline with softened corners, in screen pixels.
function outlineOf(corners, soft) {
  let d = ""
  corners.forEach((c, i) => {
    const toward = (o) => {
      const far = Math.hypot(o[0] - c[0], o[1] - c[1]) || 1,
        k = Math.min(soft, far / 2.4) / far
      return (c[0] + (o[0] - c[0]) * k).toFixed(1) + " " + (c[1] + (o[1] - c[1]) * k).toFixed(1)
    }
    const n = corners.length
    d += (i ? "L" : "M") + toward(corners[(i + n - 1) % n]) + "Q" + c[0].toFixed(1) + " " + c[1].toFixed(1) + " " + toward(corners[(i + 1) % n])
  })
  return d + "Z"
}
function within(corners, x, y) {
  let hit = false
  corners.forEach(([ax, ay], i) => {
    const [bx, by] = corners[(i + corners.length - 1) % corners.length]
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit
  })
  return hit
}

// onChoose(passage or null) is called before the camera moves, so that the words beside the picture
// have settled and the picture has its final size.
export function mountScan(holder, record, { page, passages, many, still, onChoose, onStep, onReady }) {
  const stage = el(holder, "div", "rd-stage")
  const view = el(stage, "div", "rd-view")
  view.tabIndex = 0
  view.setAttribute("role", "group")
  view.setAttribute("aria-label", "The document")
  const picture = el(view, "img", "rd-img")
  picture.draggable = false
  const marks = document.createElementNS(NS, "svg")
  marks.setAttribute("class", "rd-marks")
  marks.setAttribute("aria-hidden", "true")
  view.append(marks)
  view.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || e.buttons || !passages.length) return
    const r = view.getBoundingClientRect(),
      p = passageAt(e.clientX - r.left, e.clientY - r.top)
    for (const q of passages) q.path?.classList.toggle("rd-near", q === p && q !== lit)
    view.classList.toggle("rd-over", !!p && p !== lit)
  })
  const strip = el(stage, "div", "rd-strip")
  const pages = el(strip, "div", "rd-pages")
  // The way back to the whole document. It is there whenever less than all of it is in view.
  const back = button(strip, "rd-whole", "", () => whole(), "")
  back.removeAttribute("aria-label")
  back.innerHTML = icon('<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/><rect x="8" y="8.500" width="8" height="7" rx="1"/>') + "<span>Full document</span>"
  back.hidden = true
  const hint = el(strip, "span", "rd-hint")
  const tools = el(strip, "div", "rd-tools")
  const nearer = (k) => {
    aim = null
    pan.zoomBy(k)
  }
  const minus = button(tools, "", "Zoom out", () => nearer(1 / 1.7))
  minus.innerHTML = icon('<path d="M5 12h14"/>')
  const plus = button(tools, "", "Zoom in", () => nearer(1.7))
  plus.innerHTML = icon('<path d="M5 12h14M12 5v14"/>')
  const full = button(tools, "", "Full screen", () => fill(!filled()))
  let index = 0,
    W = 0,
    H = 0,
    iw = 0,
    ih = 0,
    fitK = 1,
    lit = null, // the passage being shown
    litAt = 0,
    waiting = null, // a passage to show once its page has loaded
    aim = "home", // what the camera is on: the whole of it, "passage", or null where the visitor has taken it
    over = false
  const filled = () => stage.classList.contains("rd-full")
  const pan = panZoom(view, {
    onChange(t, why) {
      picture.style.transform = "translate(" + t.x + "px," + t.y + "px) scale(" + t.k + ")"
      trace(t)
      const all = t.k <= fitK * 1.02
      if (why === "drag" || why === "move") aim = null
      if (all && !lit && why !== "fly") aim = "home"
      minus.disabled = all
      plus.disabled = t.k >= limit() * 0.99
      if (!all && !lit) hint.hidden = true
      wayBack(all)
      stage.classList.toggle("rd-near", all)
      if (why === "end" || why === "set") view.style.cursor = all ? "zoom-in" : ""
    },
    limits: () => [fitK, limit()],
    settle(t, why) {
      const free = why === "drag" ? 46 : 0
      const hold = (at, size, room) => (size <= room ? bound(at, (room - size) / 2 - free, (room - size) / 2 + free) : bound(at, room - size - free, free))
      return { k: t.k, x: hold(t.x, iw * t.k, W), y: hold(t.y, ih * t.k, H) }
    },
    // Sideways goes through the pages, and past the last or first one to the next record.
    canSwipe: () => (record.images.length > 1 || many) && !lit && pan.value.k <= fitK * 1.02,
    onSwipe(dx, done, speed) {
      marks.style.opacity = done ? "" : "0"
      picture.style.transform = "translate(" + (pan.value.x + (done ? 0 : dx)) + "px," + pan.value.y + "px) scale(" + pan.value.k + ")"
      if (!done || over) return
      const go = Math.abs(speed) > 0.3 ? -Math.sign(speed) : Math.abs(dx) > Math.min(120, W * 0.24) ? -Math.sign(dx) : 0
      if (!go || go !== -Math.sign(dx)) return
      if (index + go >= 0 && index + go < record.images.length) turn(index + go)
      else if (many && !filled()) onStep(go)
      else if (record.images.length > 1) turn(index + go)
    },
    onTap(x, y) {
      const p = passageAt(x, y)
      if (p && p !== lit) show(p)
    },
    onDoubleTap(x, y) {
      if (performance.now() - litAt < 500) return
      if (lit || pan.value.k > fitK * 1.05) return whole()
      const target = bound(Math.max(fitK * 2.4, Math.min((H * 0.92) / ih, 1.1)), fitK, Math.max(fitK * 2.4, 1.6))
      aim = null
      pan.fly(pan.about(target, x, y), 300)
    },
  })
  const limit = () => Math.max(fitK * 6, 3)
  const home = () => ({ k: fitK, x: (W - iw * fitK) / 2, y: (H - ih * fitK) / 2 })
  function wayBack(all = pan.value.k <= fitK * 1.02) {
    const off = all && !lit
    if (back.hidden !== off) back.hidden = off
  }

  // ---------- passages on the scan ----------
  const here = () => passages.filter((p) => p.page === index && Math.abs(p.aspect / (iw / ih) - 1) < 0.02)
  let veil = null
  function plot() {
    marks.replaceChildren()
    marks.classList.remove("rd-veiled")
    for (const p of passages) p.path = null
    const list = iw ? here() : []
    if (!list.length) return
    const add = (cls) => {
      const n = document.createElementNS(NS, "path")
      n.setAttribute("class", cls)
      marks.append(n)
      return n
    }
    veil = add("rd-veil")
    for (const p of list) {
      p.path = add("rd-outline")
      p.path.setAttribute("pathLength", "1")
    }
    trace(pan.value)
  }
  // Called for every frame of a move, so it only writes a few short paths.
  function trace(t) {
    for (const p of passages) {
      if (!p.path) continue
      const d = outlineOf(p.outline.map(([x, y]) => [t.x + x * iw * t.k, t.y + y * ih * t.k]), 5)
      p.path.setAttribute("d", d)
      if (p === lit) veil.setAttribute("d", "M-9 -9H" + (W + 9) + "V" + (H + 9) + "H-9Z" + d)
    }
  }
  function passageAt(x, y) {
    if (!iw) return null
    const t = pan.value,
      u = (x - t.x) / t.k / iw,
      v = (y - t.y) / t.k / ih
    return here().find((p) => within(p.outline, u, v)) || null
  }
  // The camera for a passage. A frame already holds what belongs around it. An outline on its own
  // gets the lines above, below and beside it, so that it is seen where it was written.
  function closeUp(p) {
    const xs = p.outline.map((c) => c[0]),
      ys = p.outline.map((c) => c[1]),
      [l, t, r, b] = p.frame || [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      wide = p.frame ? 0.94 : W < 560 ? 0.86 : 0.78,
      tall = p.frame ? 0.8 : 0.66
    const k = bound(Math.min((W * wide) / ((r - l) * iw), (H * tall) / ((b - t) * ih)), fitK, Math.max(fitK * 1.3, 3.4))
    return { k, x: W / 2 - (k * iw * (l + r)) / 2, y: H / 2 - (k * ih * (t + b)) / 2 }
  }
  function show(p, at_once = still) {
    if (over) return
    if (p.page !== index) {
      turn(p.page)
      waiting = [p, at_once]
      return
    }
    if (!iw) return void (waiting = [p, at_once])
    waiting = null
    const far = !lit
    lit = p
    litAt = performance.now()
    aim = "passage"
    marks.classList.add("rd-veiled")
    for (const q of passages) q.path?.classList.toggle("rd-on", q === p)
    onChoose(p)
    wayBack(false)
    pan.fly(closeUp(p), at_once ? 0 : far ? 1150 : 900)
    caption()
  }
  function whole() {
    const held = document.activeElement === back,
      ms = lit ? 800 : 420
    aim = "home"
    if (lit) {
      lit = null
      marks.classList.remove("rd-veiled")
      for (const q of passages) q.path?.classList.remove("rd-on")
      onChoose(null)
    }
    pan.fly(home(), still ? 0 : ms)
    caption()
    if (held) view.focus({ preventScroll: true })
  }
  // In full screen the text is out of sight, so the strip says what is being shown.
  function caption() {
    if (lit) {
      hint.hidden = !filled()
      return setText(hint, lit.shows)
    }
    // A thin strip cannot fill the frame, so say how to come closer.
    hint.hidden = !(fitK < 0.5 && ih * fitK < 170 && aim === "home")
    setText(hint, matchMedia("(pointer: coarse)").matches ? "Double tap to read it" : "Double click to read it")
  }

  // ---------- where it stands ----------
  // In a new space the camera stays on what it was on: all of it, the passage, or the same spot.
  function fit(anew) {
    if (!iw || over) return
    if (anew !== true && W === view.clientWidth && H === view.clientHeight) return
    const t = pan.value,
      spot = [(W / 2 - t.x) / t.k, (H / 2 - t.y) / t.k]
    W = view.clientWidth
    H = view.clientHeight
    if (!W || !H) return
    const edge = filled() || W < 560 ? 0 : 14
    fitK = Math.min((W - edge * 2) / iw, (H - edge * 2) / ih, 1.6)
    if (aim === "passage" && lit) pan.set(closeUp(lit))
    else if (aim) pan.set(home())
    else {
      const k = bound(t.k, fitK, limit())
      pan.set({ k, x: W / 2 - spot[0] * k, y: H / 2 - spot[1] * k })
      aim = pan.value.k > fitK * 1.02 || lit ? null : "home"
    }
    caption()
  }
  // Above its words the frame takes the picture's own height, within reason.
  function measure(stacked, width, height) {
    if (!iw || !width || filled()) return
    holder.style.height = stacked ? Math.round(bound((width * ih) / iw, 96, Math.max(150, height * 0.52 - ROW))) + ROW + "px" : ""
    fit()
  }
  const sight = new ResizeObserver(() => fit())
  sight.observe(view)
  picture.onload = () => {
    if (over) return
    iw = picture.naturalWidth
    ih = picture.naturalHeight
    shapes.set(record.images[index], iw / ih)
    picture.style.width = iw + "px"
    picture.style.height = ih + "px"
    picture.style.opacity = "1"
    stage.classList.remove("rd-missing")
    onReady(record.images[index], iw / ih)
    fit(true)
    plot()
    if (waiting) show(...waiting)
  }
  picture.onerror = () => {
    if (over) return
    stage.classList.add("rd-missing")
    hint.hidden = false
    setText(hint, "This picture could not be loaded.")
    onReady(null, 0)
  }
  function turn(i) {
    const n = record.images.length
    index = (i + n) % n
    waiting = null
    aim = "home"
    if (lit) {
      lit = null
      onChoose(null)
    }
    marks.replaceChildren()
    for (const p of passages) p.path = null
    picture.style.opacity = "0"
    iw = 0
    hint.hidden = back.hidden = true
    picture.alt = (record.kind === "Photo" ? "Photograph: " : "Scan: ") + record.title + (n > 1 ? ", page " + (index + 1) + " of " + n : "")
    picture.src = src(record.images[index])
    pages.hidden = n < 2
    pages.replaceChildren()
    if (!pages.hidden)
      record.images.forEach((_, k) => {
        const b = button(pages, "", "Page " + (k + 1) + " of " + n, () => turn(k), String(k + 1))
        b.setAttribute("aria-pressed", String(k === index))
      })
  }
  function fill(on, focus = true) {
    stage.classList.toggle("rd-full", on)
    // Containers trap fixed positions, so the frame itself moves to the outer page.
    if (on) page.append(stage)
    else holder.append(stage)
    full.innerHTML = icon(on ? '<path d="M9 4v5H4m16 0h-5V4M4 15h5v5m6 0v-5h5"/>' : '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>')
    full.setAttribute("aria-label", on ? "Leave full screen" : "Full screen")
    fit(true)
    if (focus) full.focus({ preventScroll: true })
  }
  fill(false, false)
  turn(0)
  return {
    stage,
    show,
    whole,
    turn,
    measure,
    fill,
    get filled() {
      return filled()
    },
    get lit() {
      return lit
    },
    get page() {
      return index
    },
    // The picture as it lies open, or null while it loads. See src/passage.js.
    get sheet() {
      return iw && !stage.classList.contains("rd-missing") ? picture : null
    },
    get loading() {
      return !iw && !stage.classList.contains("rd-missing")
    },
    marks,
    // Where a part of the page stands on screen, or null while the picture loads.
    placeOf([l, t, r, b]) {
      if (!iw) return null
      const v = view.getBoundingClientRect(),
        { x, y, k } = pan.value
      return { left: v.left + x + l * iw * k, top: v.top + y + t * ih * k, width: (r - l) * iw * k, height: (b - t) * ih * k }
    },
    get atHome() {
      return aim === "home" && !lit
    },
    // The keys of a picture. Gives false for any other.
    key(k) {
      if (k === "+" || k === "=") nearer(1.5)
      else if (k === "-") nearer(1 / 1.5)
      else if (k === "0") whole()
      else if (k === "f") fill(!filled())
      else return false
      return true
    },
    stop: () => pan.stop(),
    destroy() {
      over = true
      pan.stop()
      sight.disconnect()
      picture.onload = picture.onerror = null
      picture.removeAttribute("src")
      stage.remove()
    },
  }
}
