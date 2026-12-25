// An opened record. The whole picture is shown first, fitted to its space whatever its shape.
// Then pinch, wheel, double tap and the buttons zoom, drag moves, and one button fills the screen.
// Where content/evidence.json marks a passage, the reader can move in on it, light its words in the
// transcript and say what it shows. The outlines are drawn over the scan, never on it.
import { el, button, lineColor, setText, bound, reducedMotion, dashOf } from "./shared.js"
import { panZoom } from "./gestures.js"
import { renderCover, src, strips, kindLabel, shapes } from "./covers.js"
import { passagesOf, cutUp } from "./evidence.js"

const icon = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + "</svg>"
const NS = "http://www.w3.org/2000/svg"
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

export function mountReader(host, { page, nameOf, metaOf, toneOf, onPerson, onTimeline, onMap, onBack, onStep, onLine, onReady }) {
  const bar = el(host, "div", "rd-bar")
  const back = button(bar, "rd-back", "Back", () => onBack(), "")
  const steps = el(bar, "div", "vx-buttons rd-steps")
  button(steps, "vx-prev", "Previous record", () => onStep(-1))
  const spot = el(steps, "span", "rd-spot")
  button(steps, "vx-next", "Next record", () => onStep(1))
  const body = el(host, "div", "rd-body")
  const holder = el(body, "div", "rd-holder")
  const stage = el(holder, "div", "rd-stage")
  const view = el(stage, "div", "rd-view")
  view.tabIndex = 0
  view.setAttribute("role", "group")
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
  const hint = el(strip, "span", "rd-hint")
  const tools = el(strip, "div", "rd-tools")
  const minus = button(tools, "", "Zoom out", () => pan.zoomBy(1 / 1.7))
  minus.innerHTML = icon('<path d="M5 12h14"/>')
  const plus = button(tools, "", "Zoom in", () => pan.zoomBy(1.7))
  plus.innerHTML = icon('<path d="M5 12h14M12 5v14"/>')
  const full = button(tools, "", "Full screen", () => fill(!stage.classList.contains("rd-full")))
  const words = el(body, "article", "rd-text")
  words.tabIndex = -1
  let doc,
    light = false,
    index = 0,
    W = 0,
    H = 0,
    iw = 0,
    ih = 0,
    fitK = 1,
    passages = [],
    lit = null, // the passage being shown
    many = false, // there is a record before or after this one
    litAt = 0,
    waiting = null, // a passage to show once its page has loaded
    still = false,
    proof = null,
    leaving = null
  const pan = panZoom(view, {
    onChange(t, why) {
      picture.style.transform = "translate(" + t.x + "px," + t.y + "px) scale(" + t.k + ")"
      trace(t)
      const near = t.k <= fitK * 1.02
      minus.disabled = near
      plus.disabled = t.k >= limit() * 0.99
      if (!near && !lit) hint.hidden = true
      stage.classList.toggle("rd-near", near)
      if (why === "end" || why === "set") view.style.cursor = near ? "zoom-in" : ""
    },
    limits: () => [fitK, limit()],
    settle(t, why) {
      const free = why === "drag" ? 46 : 0
      const hold = (at, size, room) => (size <= room ? bound(at, (room - size) / 2 - free, (room - size) / 2 + free) : bound(at, room - size - free, free))
      return { k: t.k, x: hold(t.x, iw * t.k, W), y: hold(t.y, ih * t.k, H) }
    },
    // Sideways goes through the pages, and past the last or first one to the next record.
    canSwipe: () => (doc?.images.length > 1 || many) && !lit && pan.value.k <= fitK * 1.02,
    onSwipe(dx, done, speed) {
      marks.style.opacity = done ? "" : "0"
      picture.style.transform = "translate(" + (pan.value.x + (done ? 0 : dx)) + "px," + pan.value.y + "px) scale(" + pan.value.k + ")"
      if (!done || !doc) return
      const go = Math.abs(speed) > 0.3 ? -Math.sign(speed) : Math.abs(dx) > Math.min(120, W * 0.24) ? -Math.sign(dx) : 0
      if (!go || go !== -Math.sign(dx)) return
      if (index + go >= 0 && index + go < doc.images.length) turn(index + go)
      else if (many && !stage.classList.contains("rd-full")) onStep(go)
      else if (doc.images.length > 1) turn(index + go)
    },
    onTap(x, y) {
      const p = passageAt(x, y)
      if (p && p !== lit) show(p)
    },
    onDoubleTap(x, y) {
      if (performance.now() - litAt < 500) return
      if (lit) return whole()
      if (pan.value.k > fitK * 1.05) return pan.fly(home(), 260)
      const target = bound(Math.max(fitK * 2.4, Math.min((H * 0.92) / ih, 1.1)), fitK, Math.max(fitK * 2.4, 1.6))
      pan.fly(pan.about(target, x, y), 300)
    },
  })
  const limit = () => Math.max(fitK * 6, 3)
  const home = () => ({ k: fitK, x: (W - iw * fitK) / 2, y: (H - ih * fitK) / 2 })
  // ---------- passages on the scan ----------
  const here = () => passages.filter((p) => p.page === index && Math.abs(p.aspect / (iw / ih) - 1) < 0.02)
  function plot() {
    marks.replaceChildren()
    marks.classList.remove("rd-veiled")
    for (const p of passages) p.path = null
    if (!iw) return
    const add = (cls) => {
      const n = document.createElementNS(NS, "path")
      n.setAttribute("class", cls)
      marks.append(n)
      return n
    }
    const list = here()
    if (!list.length) return
    plot.veil = add("rd-veil")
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
      if (p === lit) plot.veil.setAttribute("d", "M-9 -9H" + (W + 9) + "V" + (H + 9) + "H-9Z" + d)
    }
  }
  function passageAt(x, y) {
    if (!iw) return null
    const t = pan.value,
      u = (x - t.x) / t.k / iw,
      v = (y - t.y) / t.k / ih
    return here().find((p) => within(p.outline, u, v)) || null
  }
  // The camera for a passage: its frame, or its outline, with air around it.
  function closeUp(p) {
    const xs = p.outline.map((c) => c[0]),
      ys = p.outline.map((c) => c[1]),
      [l, t, r, b] = p.frame || [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    const k = bound(Math.min((W * 0.9) / ((r - l) * iw), (H * 0.8) / ((b - t) * ih)), fitK, Math.max(fitK * 1.3, 3.4))
    return { k, x: W / 2 - (k * iw * (l + r)) / 2, y: H / 2 - (k * ih * (t + b)) / 2 }
  }
  function show(p) {
    if (!doc) return
    if (p.page !== index) {
      waiting = p
      return turn(p.page)
    }
    if (!iw) return void (waiting = p)
    waiting = null
    const far = !lit
    lit = p
    litAt = performance.now()
    marks.classList.add("rd-veiled")
    for (const q of passages) q.path?.classList.toggle("rd-on", q === p)
    // The words first, so that the picture has its final size before the camera moves.
    explain()
    pan.fly(closeUp(p), still ? 0 : far ? 1150 : 900)
    caption()
  }
  function whole() {
    if (!lit) return
    lit = null
    marks.classList.remove("rd-veiled")
    for (const q of passages) q.path?.classList.remove("rd-on")
    explain()
    pan.fly(home(), still ? 0 : 800)
    caption()
  }
  // In full screen the text is out of sight, so the strip says what is being shown.
  function caption() {
    if (!lit) return fitHint()
    hint.hidden = !stage.classList.contains("rd-full")
    setText(hint, lit.shows)
  }
  // Move the words that stay from where they were to where they go, instead of jumping.
  function explain() {
    if (!proof) return
    const kept = [proof.box, words.querySelector(".rd-quote")].filter(Boolean),
      quiet = still || reducedMotion.matches,
      from = quiet ? [] : kept.map((n) => n.getBoundingClientRect().top)
    words.classList.toggle("rd-close", !!lit)
    proof.paint()
    for (const [b, p] of proof.runs) b.classList.toggle("rd-on", p === lit)
    words.scrollTop = 0
    const run = lit && proof.runs.find(([, p]) => p === lit)?.[0],
      quote = words.querySelector(".rd-quote")
    // The transcript is a window for now, and opens at the words.
    if (run && quote.scrollHeight > quote.clientHeight + 4) quote.scrollTop = run.offsetTop - Math.max(0, (quote.clientHeight - run.offsetHeight) / 2)
    else if (quote) quote.scrollTop = 0
    // Where the text beside the scan is short, all of it scrolls, and it too has to reach the words.
    if (run) {
      const seen = words.getBoundingClientRect(),
        at = run.getBoundingClientRect(),
        low = at.bottom - (seen.bottom - 18)
      if (low > 0) words.scrollTop = Math.min(low + Math.max(0, (seen.height - at.height) * 0.3), words.scrollTop + at.top - seen.top - 12)
    }
    if (!quiet)
      kept.forEach((n, i) => {
        const d = from[i] - n.getBoundingClientRect().top
        n.animate([{ transform: "translateY(" + bound(d, -260, 260) + "px)", opacity: 0.35 }, { transform: "none", opacity: 1 }], { duration: 620, easing: "cubic-bezier(.2,.75,.2,1)" })
      })
  }
  function writeProof(ctx) {
    proof = null
    if (!passages.length) return
    const box = el(words, "section", "rd-proof"),
      lead = passages.find((p) => p.link) || passages[0]
    box.setAttribute("aria-label", "What the scan shows")
    const tabs = el(box, "div", "rd-passages")
    tabs.setAttribute("role", "group")
    tabs.setAttribute("aria-label", "Passages")
    const chips = passages.map((p) => button(tabs, "", p.name, () => show(p), p.name))
    const said = el(box, "div", "rd-shows")
    said.setAttribute("aria-live", "polite")
    const line = el(said, "strong", ""),
      text = el(said, "p", "")
    const acts = el(box, "div", "vx-links")
    let pressed = -1e4
    const go = button(acts, "vx-jump rd-go", "", () => {
      // The second press of a quick pair belongs to the first, and does not undo it.
      const now = performance.now(),
        twice = now - pressed < 450
      pressed = now
      if (twice) return
      const at = lit
      if (at) whole()
      else show(lead)
    })
    go.removeAttribute("aria-label")
    if (lead.link) button(acts, "vx-jump", "", () => onLine(lead.link), ctx.returning ? "Back to their line" : "See their line in the tree").removeAttribute("aria-label")
    proof = {
      box,
      runs: [],
      paint() {
        const p = lit || lead
        tabs.hidden = !lit || passages.length < 2
        chips.forEach((b, i) => b.setAttribute("aria-pressed", String(passages[i] === lit)))
        setText(line, p.shows)
        text.hidden = !lit
        setText(text, p.text)
        setText(go, lit ? "Full document" : "Show in scan")
      },
    }
    proof.paint()
  }
  const fitHint = () => {
    // A thin strip cannot fill the frame, so say how to come closer.
    const thin = fitK < 0.5 && ih * fitK < 170
    hint.hidden = !thin
    setText(hint, matchMedia("(pointer: coarse)").matches ? "Double tap to read it" : "Double click to read it")
  }
  function fit() {
    W = view.clientWidth
    H = view.clientHeight
    if (!W || !H || !iw) return
    const edge = stage.classList.contains("rd-full") ? 0 : W < 560 ? 0 : 14
    fitK = Math.min((W - edge * 2) / iw, (H - edge * 2) / ih, 1.6)
    pan.set(lit ? closeUp(lit) : home())
    caption()
  }
  function measure() {
    // On a phone the frame takes the picture's own height, within reason, above the text.
    if (!iw || !host.clientWidth) return
    const narrow = getComputedStyle(body).display === "flex"
    stage.style.height = ""
    holder.style.height = narrow
      ? Math.round(bound((body.clientWidth * ih) / iw, 96, Math.max(200, body.clientHeight * 0.52 - 48))) + 48 + "px"
      : ""
    fit()
  }
  picture.onload = () => {
    if (!iw) picture.style.opacity = ""
    iw = picture.naturalWidth
    ih = picture.naturalHeight
    shapes.set(doc.images[index], iw / ih)
    picture.style.width = iw + "px"
    picture.style.height = ih + "px"
    picture.style.opacity = "1"
    stage.classList.remove("rd-missing")
    measure()
    plot()
    parts()
    if (waiting) show(waiting)
    onReady()
  }
  picture.onerror = () => {
    stage.classList.add("rd-missing")
    hint.hidden = false
    setText(hint, "This picture could not be loaded.")
    onReady()
  }
  function turn(i) {
    if (!doc) return
    index = (i + doc.images.length) % doc.images.length
    if (lit) {
      lit = null
      explain()
    }
    marks.replaceChildren()
    picture.style.opacity = "0"
    iw = 0
    hint.hidden = true
    picture.alt = (doc.kind === "Photo" ? "Photograph: " : "Scan: ") + doc.title + (doc.images.length > 1 ? ", page " + (index + 1) + " of " + doc.images.length : "")
    picture.src = src(doc.images[index])
    pages.hidden = doc.images.length < 2
    pages.replaceChildren()
    if (!pages.hidden) {
      doc.images.forEach((_, k) => {
        const b = button(pages, "", "Page " + (k + 1) + " of " + doc.images.length, () => turn(k), String(k + 1))
        b.setAttribute("aria-pressed", String(k === index))
      })
    }
  }
  function fill(on) {
    stage.classList.toggle("rd-full", on)
    // Containers trap fixed positions, so the frame itself moves to the outer page.
    if (on) page.append(stage)
    else holder.append(stage)
    full.innerHTML = icon(on ? '<path d="M9 4v5H4m16 0h-5V4M4 15h5v5m6 0v-5h5"/>' : '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>')
    full.setAttribute("aria-label", on ? "Leave full screen" : "Full screen")
    if (!on) measure()
    fit()
    full.focus({ preventScroll: true })
  }
  new ResizeObserver(() => {
    if (!host.hidden || stage.classList.contains("rd-full")) stage.classList.contains("rd-full") ? fit() : measure()
  }).observe(view)
  new ResizeObserver(() => !host.hidden && !stage.classList.contains("rd-full") && measure()).observe(body)
  let slices
  function parts() {
    if (!slices) return
    slices.replaceChildren()
    const aspect = iw / ih
    slices.hidden = !(aspect > 4.4)
    if (slices.hidden) return
    strips(slices, doc.images[index], aspect, 3.1, 5)
  }
  function write(ctx) {
    words.replaceChildren()
    words.scrollTop = 0
    const top = el(words, "div", "vx-eye", [kindLabel(doc), doc.year].filter(Boolean).join("    /    "))
    top.style.whiteSpace = "pre-wrap"
    const title = el(words, "h2", "rd-title", doc.title)
    title.classList.toggle("vx-long", doc.title.length > 44)
    if (doc.place && !doc.title.includes(doc.place)) el(words, "div", "vx-place", doc.place)
    writeProof(ctx)
    if (doc.says) el(words, "p", "vx-copy", doc.says)
    if (doc.why) el(words, "p", "vx-copy", doc.why)
    slices = doc.images.length ? el(words, "div", "rd-slices") : null
    if (slices) slices.hidden = true
    const actions = el(words, "div", "vx-links")
    if (doc.year && ctx.dated) button(actions, "vx-jump", "See " + doc.year + " on the timeline", () => onTimeline(doc), "View on timeline  ↗")
    if (ctx.journey) button(actions, "vx-jump", "See the journey on the map", () => onMap(doc, ctx.journey), "Map  ↗")
    if (!actions.children.length) actions.remove()
    if (doc.transcript) {
      el(words, "h3", "", "What it says")
      const quote = el(words, "blockquote", "rd-quote")
      for (const [text, p] of cutUp(doc.transcript, passages)) {
        if (!p) {
          quote.append(text)
          continue
        }
        // Inline, so a long passage still runs on with the lines around it.
        const run = el(quote, "span", "rd-run", text)
        run.setAttribute("role", "button")
        run.tabIndex = 0
        run.title = "Show in scan"
        run.onclick = () => getSelection()?.toString() || (p === lit ? whole() : show(p))
        run.onkeydown = (e) => {
          if (e.key !== "Enter" && e.key !== " ") return
          e.preventDefault()
          e.stopPropagation()
          run.onclick()
        }
        proof.runs.push([run, p])
      }
    }
    if (doc.caution) {
      const c = el(words, "p", "rd-caution")
      el(c, "strong", "", "What is uncertain")
      el(c, "span", "", doc.caution)
    }
    if (doc.people.length) {
      el(words, "h3", "", doc.people.length > 1 ? "People" : "Person")
      const box = el(words, "div", "rd-people")
      for (const n of doc.people) {
        const b = button(box, "rd-person", "Open " + nameOf(n), () => onPerson(n))
        b.style.setProperty("--vx", toneOf(n))
        b.dataset.person = n
        el(b, "strong", "", nameOf(n))
        el(b, "small", "", metaOf(n))
      }
    }
    if (doc.citation) {
      el(words, "h3", "", "Source")
      el(words, "p", "rd-source", doc.citation)
    }
  }
  function open(record, ctx) {
    leaving?.cancel()
    leaving = null
    host.inert = false
    const fresh = host.hidden
    doc = record
    passages = passagesOf(doc)
    lit = waiting = null
    still = !!ctx.still
    light = ctx.light
    host.hidden = false
    host.style.setProperty("--vx", lineColor(doc, light))
    stage.style.setProperty("--vx", lineColor(doc, light))
    setText(back, "‹   " + ctx.back)
    back.setAttribute("aria-label", "Back to " + ctx.back)
    many = ctx.total > 1
    steps.hidden = !many
    setText(spot, ctx.total > 1 ? ctx.at + 1 + " / " + ctx.total : "")
    host.classList.toggle("rd-words", !doc.images.length)
    holder.querySelector(".rd-cover")?.remove()
    stage.hidden = !doc.images.length
    holder.style.height = ""
    write(ctx)
    if (doc.images.length) turn(0)
    else {
      const cover = el(holder, "div", "rd-cover")
      renderCover(el(cover, "span", "cv"), doc)
    }
    host.setAttribute("aria-label", doc.title)
    if (fresh && !still && !ctx.brought && !reducedMotion.matches) {
      host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" })
      holder.animate([{ transform: "translateY(14px) scale(.985)" }, { transform: "none" }], { duration: 520, easing: "cubic-bezier(.2,.75,.2,1)" })
    }
    if (ctx.focus !== false) back.focus({ preventScroll: true })
  }
  // soft: fade away over whatever is already waiting behind.
  function close(soft) {
    if (stage.classList.contains("rd-full")) fill(false)
    pan.stop()
    doc = lit = waiting = null
    const gone = () => {
      leaving = null
      host.hidden = true
      host.inert = false
      passages = []
      marks.replaceChildren()
      picture.removeAttribute("src")
    }
    if (soft !== true) return gone()
    host.inert = true
    leaving = host.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: "ease-in-out", fill: "forwards" })
    leaving.onfinish = () => {
      leaving?.cancel()
      gone()
    }
    leaving.oncancel = () => (host.inert = false)
  }
  fill(false)
  document.activeElement?.blur?.()
  host.hidden = true
  // What a passage follows from here, or to here. See src/passage.js.
  function carry(coming, id) {
    if (!doc) return null
    const missing = stage.classList.contains("rd-missing")
    if (coming && doc.images.length && !iw && !missing) return { wait: 1200 }
    const name = words.querySelector('[data-person="' + id + '"] strong'),
      box = name?.getBoundingClientRect(),
      room = words.getBoundingClientRect()
    return {
      id,
      name: box && box.top >= room.top && box.bottom <= Math.min(room.bottom, innerHeight) ? name : null,
      line: dashOf(words.querySelector(".vx-eye")),
      sheet: iw && !missing ? picture : null,
      later: [marks],
    }
  }
  return {
    open,
    close,
    carry,
    get record() {
      return doc
    },
    tint(on) {
      light = on
      if (doc) for (const n of [host, stage]) n.style.setProperty("--vx", lineColor(doc, light))
    },
    // Escape leaves full screen first, then a passage, then the record.
    escape() {
      if (host.hidden || !doc) return false
      if (stage.classList.contains("rd-full")) fill(false)
      else if (lit) whole()
      else onBack()
      return true
    },
    key(e) {
      if (host.hidden || !doc) return false
      if (e.key === "+" || e.key === "=") pan.zoomBy(1.5)
      else if (e.key === "-") pan.zoomBy(1 / 1.5)
      else if (e.key === "f") doc.images.length && fill(!stage.classList.contains("rd-full"))
      else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        const d = e.key === "ArrowRight" ? 1 : -1
        if (doc.images.length > 1 && index + d >= 0 && index + d < doc.images.length) turn(index + d)
        else if (!stage.classList.contains("rd-full")) onStep(d)
      } else return false
      return true
    },
  }
}
