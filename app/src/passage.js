// The move from one view to the next, so that the eye never loses the person it was following.
//
// By the time a passage is seen, the app is already in its finished state: the new view stands
// complete underneath, with the same person, year and event. A passage only lays a picture over that
// and takes it away again. So it can stop at any moment with nothing to undo, and it never decides
// anything. It is given no way to change the context.
//
//   leave(host, carried, also)  before anything changes: keeps the old view on screen and dims it
//   arrive(get)                 after the new view is drawn. get() -> { host, ...carried }. While that
//                               view is still loading, get() gives wait, the milliseconds worth
//                               waiting, and again() is called once it is there.
//   finish()                    lands at once. Any touch, click, key, wheel or resize does this too.
//   shown()                     a promise for the moment the dimming is on screen, so that slow work
//                               can wait for it. The dimming goes on while the page is busy.
//
// A view that takes part offers carry(coming) -> what the eye should follow, in page coordinates:
//   { id, line: [[x, y], ...] or null, broken: a dash pattern, name: element or null, later: [elements],
//     spot: [x, y] and words, for a name that has no element,
//     mark: [x, y], where a document belongs, or sheet: the document itself, an image }
// and the app adds host, the view's element, and tone, the person's family color.
// line runs along the person's own strand. Two points mean a plain stroke. With coming, the view
// draws itself settled, leaves its strand out, and gives land(lit), which puts the strand in. lit
// says whether a strand has just arrived there.
//
// Everything that moves is a finished picture moved by transform and opacity, so the browser can
// play a passage without running any script. All positions are read and all pictures drawn once,
// before the first frame.
const FULL = 860, // from a line to a line
  SHORT = 380, // the same move on a device that is short of time
  FADE = 240, // between views with nothing in common to follow
  DIM = 0.26,
  LAND = 0.72 // the part of a passage after which the strand is in place
const SLOW = 45, // milliseconds a frame. Above this a passage hurries. Low power mode runs at 33.
  STUCK = 90 // above this it ends
const between = (a, b, t) => a + (b - a) * t
const bound = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const smooth = (a, b, x) => {
  const t = bound((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
// Sets off gently and settles slowly.
const drive = (t) => 1 - (1 - t ** 1.7) ** 2.7

export function createPassage(page, { allowed, light }) {
  let run = null,
    pace = 16 // the last passage's frame time, so a slow device is not asked twice

  // ---------- pictures ----------
  // A strand as the tree draws it: a white core in its family color, with fine threads around it.
  function strand(points, tone, broken) {
    const pad = 30,
      xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1]),
      left = Math.floor(Math.min(...xs) - pad),
      top = Math.floor(Math.min(...ys) - pad),
      w = Math.ceil(Math.max(...xs) + pad) - left,
      h = Math.ceil(Math.max(...ys) + pad) - top,
      sharp = Math.min(bound(devicePixelRatio || 1, 1, 2), 3000 / Math.max(w, h)),
      node = document.createElement("canvas")
    node.width = w * sharp
    node.height = h * sharp
    node.style.cssText = "left:" + left + "px;top:" + top + "px;width:" + w + "px;height:" + h + "px"
    const g = node.getContext("2d")
    g.setTransform(sharp, 0, 0, sharp, -left * sharp, -top * sharp)
    g.lineJoin = "round"
    const stroke = (width, alpha, color, off) => {
      g.lineCap = width > 3 ? "butt" : "round" // a wide round end would show when the picture is stretched
      g.lineWidth = width
      g.globalAlpha = alpha
      g.strokeStyle = color
      g.beginPath()
      points.forEach((p, i) => {
        if (!off) return g.lineTo(p[0], p[1])
        const a = points[Math.max(0, i - 1)],
          b = points[Math.min(points.length - 1, i + 1)],
          size = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
          d = off(i / (points.length - 1))
        g.lineTo(p[0] - ((b[1] - a[1]) / size) * d, p[1] + ((b[0] - a[0]) / size) * d)
      })
      g.stroke()
    }
    const day = light()
    for (const [width, alpha] of [[26, 0.05], [13, 0.09], [6, 0.2], [2.8, 0.4]]) stroke(width, alpha, tone)
    if (points.length > 2)
      for (let k = 0; k < 9; k++) stroke(0.8, 0.26, tone, (t) => 7 * Math.sin(k * 0.7 + t * (9 + k * 0.6)) * Math.sin(Math.PI * t) ** 0.5)
    if (broken) g.setLineDash(broken)
    stroke(broken ? 2.1 : 1.5, 0.95, broken || day ? tone : "#fff")
    node.from = points[0]
    node.to = points.at(-1)
    node.left = left
    node.top = top
    return node
  }
  // A copy of a name as it stands: its box, and each piece of its text exactly where it is.
  function likeness(el) {
    const range = document.createRange(),
      walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
      box = el.getBoundingClientRect(),
      look = getComputedStyle(el),
      node = document.createElement("div")
    let first = null
    const add = (cls, css, x, y, text) => {
      const n = document.createElement("span")
      n.className = cls
      if (text) n.textContent = text
      Object.assign(n.style, css)
      n._at = [x, y]
      node.append(n)
    }
    if (look.backgroundColor !== "rgba(0, 0, 0, 0)")
      add("", { width: box.width + "px", height: box.height + "px", background: look.backgroundColor, borderRadius: look.borderRadius, boxShadow: look.boxShadow }, box.left, box.top)
    while (walk.nextNode()) {
      const text = walk.currentNode
      if (!text.data.trim()) continue
      range.selectNodeContents(text)
      const lines = range.getClientRects(),
        all = range.getBoundingClientRect()
      if (!all.width) continue
      const s = getComputedStyle(text.parentElement),
        one = lines[0].height,
        tall = lines.length > 1 ? parseFloat(s.lineHeight) || one : one
      add(
        "",
        {
          width: lines.length > 1 ? all.width + 2 + "px" : "auto",
          whiteSpace: lines.length > 1 ? "normal" : "nowrap",
          textAlign: s.textAlign === "center" ? "center" : "left",
          font: s.fontWeight + " " + s.fontSize + " " + s.fontFamily,
          lineHeight: tall + "px",
          letterSpacing: s.letterSpacing,
          fontVariantNumeric: s.fontVariantNumeric,
          color: s.color,
          opacity: text.parentElement === el ? 1 : s.opacity,
        },
        all.left,
        all.top - (tall - one) / 2,
        text.data,
      )
      first ??= { x: all.left, y: lines[0].top + one / 2, size: parseFloat(s.fontSize) }
    }
    if (!first) return null
    for (const n of node.children) {
      n.style.left = n._at[0] - first.x + "px"
      n.style.top = n._at[1] - first.y + "px"
    }
    node.style.left = first.x - run.origin[0] + "px"
    node.style.top = first.y - run.origin[1] + "px"
    return Object.assign(node, { at: first })
  }

  // The same for a name that is drawn on a canvas and so has no element of its own.
  function tag({ spot: [x, y], words }) {
    const node = document.createElement("div"),
      text = document.createElement("span")
    text.className = "ps-tag"
    text.textContent = words
    node.append(text)
    node.style.left = x - run.origin[0] + "px"
    node.style.top = y - run.origin[1] + "px"
    return Object.assign(node, { at: { x, y, size: 13 } })
  }

  // ---------- playing ----------
  function play(el, frames, ms, more) {
    const a = el.animate(frames, { duration: ms, fill: "both", ...more })
    run.playing.push(a)
    return a
  }
  // Keeps an element on screen, in its place and size, although the app has put it away.
  function hold(el, dim) {
    const box = el.getBoundingClientRect()
    if (!box.width || !box.height) return
    const show = getComputedStyle(el).display
    el.style.setProperty("display", show, "important")
    el.classList.add("ps-held")
    el.setAttribute("aria-hidden", "true")
    Object.assign(el.style, { width: box.width + "px", height: box.height + "px", left: "0px", top: "0px" })
    run.held.push({ el, box, dim })
    play(el, [{ opacity: 1 }, { opacity: dim }], 190, { easing: "ease-out" })
  }
  function release({ el }) {
    for (const k of ["display", "width", "height", "left", "top"]) el.style.removeProperty(k)
    el.classList.remove("ps-held")
    el.removeAttribute("aria-hidden")
  }
  // The layout around a held element has changed, so its place is found again.
  function pin() {
    for (const { el, box } of run.held) {
      const now = el.getBoundingClientRect()
      el.style.left = box.left - now.left + "px"
      el.style.top = box.top - now.top + "px"
    }
  }

  function leave(host, carried, also = []) {
    finish()
    if (!allowed()) return
    const box = page.getBoundingClientRect(),
      layer = document.createElement("div")
    layer.className = "ps-layer"
    layer.setAttribute("aria-hidden", "true")
    run = { layer, origin: [box.left, box.top], held: [], playing: [], from: carried || {}, began: performance.now(), waited: false, late: 0, land: null, get: null }
    const { from } = run
    if (from.line?.length && pace < SLOW) {
      from.strand = strand(from.line, from.tone)
      from.flat = from.line.length < 3
    }
    if (pace < SLOW) from.likeness = from.name ? likeness(from.name) : from.spot ? tag(from) : null
    hold(host, DIM)
    for (const el of also) if (!el.hidden) hold(el, 0)
    // The old name gives way to its likeness, which is about to move.
    if (from.name && from.likeness) play(from.name, [{ opacity: 0 }, { opacity: 0 }], 1)
    if (from.sheet) from.paper = paper(from.sheet)
    if (from.paper) {
      layer.append(from.paper)
      play(from.sheet, [{ opacity: 0 }, { opacity: 0 }], 1)
    }
    if (from.strand) {
      place(from.strand)
      play(from.strand, [{ opacity: 0 }, { opacity: 1 }], 120)
    }
    if (from.likeness) layer.append(from.likeness)
    page.append(layer)
    addEventListener("resize", finish)
    document.addEventListener("visibilitychange", finish)
    // The touch that started this has already been heard. The next one ends it.
    for (const k of ENDS) addEventListener(k, finish, { capture: true, passive: true })
  }
  const ENDS = ["pointerdown", "keydown", "wheel", "click"]
  function place(node) {
    node.style.left = node.left - run.origin[0] + "px"
    node.style.top = node.top - run.origin[1] + "px"
    run.layer.append(node)
  }

  function arrive(get) {
    if (!run) return
    run.get = get
    const mine = run
    // Whatever else the same press does to the view is done before it is measured.
    queueMicrotask(() => run === mine && again())
  }
  function again() {
    if (!run?.get) return
    if (!run.pinned) {
      pin()
      run.pinned = true
    }
    const to = run.get()
    if (to.wait) {
      if (!run.waited) play(to.host, [{ opacity: 0 }, { opacity: 0 }], 1)
      run.waited = true
      run.timer ??= setTimeout(finish, to.wait)
      return
    }
    clearTimeout(run.timer)
    run.get = null
    begin(to)
  }

  function begin(to) {
    const { from, layer } = run,
      same = from.id != null && from.id === to.id,
      line = same && from.strand && to.line?.length && to.line,
      name = same && from.likeness && to.name && likeness(to.name),
      sheet = from.mark && to.sheet ? paper(to.sheet) : to.mark && from.paper,
      led = line || name || sheet
    run.land = to.land
    run.lit = !!line
    const late = performance.now() - run.began
    const ms = !led ? FADE : run.waited ? 640 : bound(FULL - Math.max(0, late - 60) * 1.4, SHORT, FULL)
    // The old view goes dark, then goes. The new one comes up out of the dark.
    for (const { el, dim } of run.held)
      play(el, [{ opacity: dim }, { opacity: 0 }], ms * 0.4, { delay: run.waited || ms === FADE ? 0 : ms * 0.2, fill: "forwards" })
    if (led)
      play(to.host, [
        { opacity: 0, transform: "scale(1.045)", easing: "cubic-bezier(.2,.7,.2,1)" },
        { opacity: 0, transform: "scale(1.04)", offset: 0.12, easing: "cubic-bezier(.3,.6,.3,1)" },
        { opacity: 1, transform: "scale(1.004)", offset: 0.56, easing: "ease-out" },
        { opacity: 1, transform: "none", offset: LAND },
        { opacity: 1, transform: "none" },
      ], ms)
    else play(to.host, [{ opacity: 0 }, { opacity: 1 }], ms, { easing: "ease-out" })
    if (line) draw(from, to, ms)
    else if (from.strand) play(from.strand, [{ opacity: 1 }, { opacity: 0 }], ms * 0.45)
    if (name) carry(from.likeness, name, to.name, ms)
    else if (from.likeness) play(from.likeness, [{ opacity: 1 }, { opacity: 0 }], ms * 0.45)
    if (from.paper && !sheet) play(from.paper, [{ opacity: 1 }, { opacity: 0 }], ms * 0.45)
    if (sheet) bring(sheet, from.mark || to.mark, !!from.mark, to.sheet, ms)
    if (led)
      (to.later || []).forEach((el) =>
        play(el, [
          { opacity: 0, translate: "0 5px" },
          { opacity: 0, translate: "0 5px", offset: LAND - 0.1, easing: "ease-out" },
          { opacity: getComputedStyle(el).opacity, translate: "0 0" },
        ], ms),
      )
    if (line) play(layer, [], ms * LAND).onfinish = ground
    else ground()
    play(layer, [], ms).onfinish = finish
    watch()
  }
  // The strand draws taut between its two ends, travels, and is let out along the new line.
  // Both pictures are thin when one takes over from the other, so the change does not show.
  function draw(from, to, ms) {
    const goal = to.line.slice()
    // The ends that already lie on the same side stay together, so the strand never turns over.
    const [a, b] = [from.strand.from, from.strand.to],
      p = goal[0],
      q = goal.at(-1)
    if ((b[0] - a[0]) * (q[0] - p[0]) + (b[1] - a[1]) * (q[1] - p[1]) < 0) goal.reverse()
    const flat = goal.length < 3,
      start = from.strand,
      end = flat ? null : strand(goal, to.tone, to.broken),
      reach = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      taut = strand([a, [a[0] + bound(reach, 60, 700), a[1]]], to.tone)
    if (from.flat) start.remove()
    place(taut)
    if (end) place(end)
    const steps = 18,
      first = [],
      middle = [],
      last = []
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        u = bound(t / LAND, 0, 1),
        k = drive(u),
        P = [between(a[0], goal[0][0], k), between(a[1], goal[0][1], k)],
        Q = [between(b[0], goal.at(-1)[0], k), between(b[1], goal.at(-1)[1], k)]
      const pull = 1 - 0.94 * smooth(0, 0.44, u),
        let_ = 0.06 + 0.94 * (1 - (1 - smooth(0.46, 1, u)) ** 1.4)
      first.push({ offset: t, opacity: 1 - smooth(0.36, 0.48, u), transform: lay(start, P, Q, pull) })
      middle.push({
        offset: t,
        opacity: (from.flat ? 1 : smooth(0.32, 0.44, u)) * (flat ? 1 - smooth(0.9, 1, u) : 1 - smooth(0.5, 0.74, u)),
        transform: lay(taut, P, Q, from.flat || flat ? 0.8 : 1),
      })
      if (end) last.push({ offset: t, opacity: smooth(0.44, 0.6, u) * (1 - smooth(0.8, 0.97, t)), transform: lay(end, P, Q, let_) })
    }
    if (!from.flat) play(start, first, ms)
    play(taut, middle, ms)
    if (end) play(end, last, ms)
  }
  // The transform that puts a picture's two ends on P and Q, with its bends scaled by k.
  function lay(node, P, Q, k) {
    const [x0, y0] = node.from,
      dx = node.to[0] - x0,
      dy = node.to[1] - y0,
      size = Math.hypot(dx, dy) || 1,
      ux = dx / size,
      uy = dy / size,
      ax = (Q[0] - P[0]) / size,
      ay = (Q[1] - P[1]) / size,
      far = Math.hypot(ax, ay) || 1e-3,
      nx = (-ay / far) * k,
      ny = (ax / far) * k
    // Along the strand, then across it.
    const m = [ax * ux - nx * uy, ay * ux - ny * uy, ax * uy + nx * ux, ay * uy + ny * ux]
    const ox = node.left - x0,
      oy = node.top - y0
    return "matrix(" + [...m, P[0] + m[0] * ox + m[2] * oy - node.left, P[1] + m[1] * ox + m[3] * oy - node.top].map((v) => +v.toFixed(5)).join() + ")"
  }
  // The name goes with the strand. Its old look gives way to the new one early, while it is near.
  function carry(old, now, el, ms) {
    run.layer.append(now)
    const a = old.at,
      b = now.at,
      one = [],
      two = []
    for (let i = 0; i <= 14; i++) {
      const t = i / 14,
        u = bound((t - 0.05) / (LAND - 0.05), 0, 1),
        k = drive(u),
        x = between(a.x, b.x, k),
        y = between(a.y, b.y, k),
        size = a.size * (b.size / a.size) ** k,
        swap = smooth(0.16, 0.44, u)
      one.push({ offset: t, opacity: 1 - swap, transform: "translate(" + (x - a.x).toFixed(2) + "px," + (y - a.y).toFixed(2) + "px) scale(" + (size / a.size).toFixed(4) + ")" })
      two.push({ offset: t, opacity: smooth(0.08, 0.34, u), transform: "translate(" + (x - b.x).toFixed(2) + "px," + (y - b.y).toFixed(2) + "px) scale(" + (size / b.size).toFixed(4) + ")" })
    }
    play(old, one, ms)
    play(now, two, ms)
    play(el, [{ opacity: 0 }, { opacity: 0, offset: LAND + 0.06 }, { opacity: 1, offset: 0.97 }, { opacity: 1 }], ms)
  }
  // A copy of a document, if all of it is in view.
  function paper(img) {
    const box = img.getBoundingClientRect(),
      room = (img.offsetParent || page).getBoundingClientRect()
    if (!box.width || pace > SLOW || box.left < room.left - 2 || box.top < room.top - 2 || box.right > room.right + 2 || box.bottom > room.bottom + 2) return null
    const node = new Image()
    node.src = img.currentSrc || img.src
    node.box = box
    node.style.cssText = "left:" + (box.left - run.origin[0]) + "px;top:" + (box.top - run.origin[1]) + "px;width:" + box.width + "px;height:" + box.height + "px;transform-origin:50% 50%"
    return node
  }
  // The document rises from its place on the map until it lies open, or goes back to it.
  function bring(node, [x, y], open, real, ms) {
    run.layer.append(node)
    const { box } = node,
      dx = x - box.left - box.width / 2,
      dy = y - box.top - box.height / 2,
      least = 16 / Math.max(box.width, box.height),
      frames = []
    for (let i = 0; i <= 14; i++) {
      const t = i / 14,
        u = bound(open ? (t - 0.06) / (LAND - 0.06) : t / LAND, 0, 1),
        k = open ? drive(u) : 1 - drive(u)
      frames.push({
        offset: t,
        opacity: open ? smooth(0, 0.16, u) : 1 - smooth(0.6, 0.95, u),
        transform: "translate(" + (dx * (1 - k)).toFixed(2) + "px," + (dy * (1 - k)).toFixed(2) + "px) scale(" + (least ** (1 - k)).toFixed(4) + ")",
      })
    }
    play(node, frames, ms)
    if (open) play(real, [{ opacity: 0 }, { opacity: 0, offset: LAND }, { opacity: 1, offset: LAND + 0.02 }, { opacity: 1 }], ms)
  }
  function ground() {
    const { land } = run || {}
    if (!land) return
    run.land = null
    land(run.lit)
  }

  // One look at the clock in each frame. A device that cannot keep up gets less to do, not worse.
  function watch() {
    const mine = run
    let prev = performance.now(),
      n = 0
    const look = (now) => {
      if (run !== mine) return
      // A first picture that takes this long says enough.
      if (now - prev > 400) {
        pace = STUCK
        return finish()
      }
      if (n++ > 1) {
        pace += (Math.min(now - prev, 200) - pace) * 0.3
        if (pace > STUCK) return finish()
        if (pace > SLOW && !mine.hurried) {
          mine.hurried = true
          for (const a of mine.playing) a.updatePlaybackRate(2.2)
        }
      }
      prev = now
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }

  function finish() {
    if (!run) return
    const { layer, held, playing, timer } = run
    clearTimeout(timer)
    removeEventListener("resize", finish)
    document.removeEventListener("visibilitychange", finish)
    for (const k of ENDS) removeEventListener(k, finish, { capture: true })
    ground()
    run = null
    for (const a of playing) {
      a.onfinish = null
      a.cancel()
    }
    held.forEach(release)
    layer.remove()
  }
  const shown = () =>
    run ? new Promise((done) => (setTimeout(done, 120), requestAnimationFrame(() => requestAnimationFrame(done)))) : Promise.resolve()
  return {
    leave,
    arrive,
    again,
    finish,
    shown,
    get on() {
      return !!run
    },
  }
}
