import { button, controls, el, wrap, lineColor, setText, bound, seed, reducedMotion } from "./shared.js"
import { renderCover, kindLabel, whose } from "./covers.js"
import { carryPiece } from "./lift.js"
import { LINKS } from "./links.js"

const paperKinds = ["Will", "Deed", "Letter", "Probate", "Pension", "Court", "Land"]
const FILTERS = [
  ["Highlights", (d) => d.top && d.images.length],
  ["Stories", (d) => d.kind === "Story"],
  ["Photos", (d) => d.kind === "Photo"],
  ["Census", (d) => d.kind === "Census"],
  ["Marriage", (d) => d.kind === "Marriage"],
  ["Death", (d) => d.kind === "Death"],
  ["Letters, wills and deeds", (d) => paperKinds.includes(d.kind)],
  ["Other", (d) => !["Story", "Photo", "Census", "Marriage", "Death", ...paperKinds].includes(d.kind)],
  ["Everything", () => true],
]

// What the visitor sees. The archive is every record of the people in view. The kind picks some of
// them, and the year hides those that are later. While a year is set, records without a date
// cannot be placed before or after it, so they stand in a group of their own, and the cards and
// the reader step through one group at a time. The position is always within that group.
//
// The deck: how a card stands 0, 1, 2 and 3 places from the front.
const SLOT = {
  rise: [0, 1.4, 3.6, 6.6],
  yaw: [0, 11, 16, 19],
  roll: [0, 0.7, 1.3, 1.8],
  size: [1, 0.92, 0.85, 0.78],
  shade: [0, 0.26, 0.46, 0.64],
  back: [0, 4, 8, 12],
}
const NEAR = [0.95, 0.76, 0.6] // how much of two neighbors' width lies between their centers
const lerp = (a, b, t) => a + (b - a) * t

export function mountRecords(host, { maxYear, tell, onSelect, onRead, onAllYears }) {
  const head = el(host, "div", "vx-recbar")
  const heading = el(head, "div", "vx-heading")
  el(heading, "strong", "vx-rec-title", "Family archive")
  const count = el(heading, "span", "vx-whole")
  const types = el(head, "select", "vx-types")
  types.setAttribute("aria-label", "Kind of record")
  const modes = el(head, "div", "vx-modes")
  modes.setAttribute("role", "group")
  modes.setAttribute("aria-label", "Layout")
  const deckMode = button(modes, "", "Show as cards", () => setMode(false))
  deckMode.innerHTML = '<svg viewBox="0 0 24 24"><rect x="8" y="4" width="8" height="16" rx="1.5"/><path d="M4.5 7v10M19.5 7v10"/></svg>'
  const gridMode = button(modes, "", "Show as a grid", () => setMode(true))
  gridMode.innerHTML =
    '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2"/></svg>'
  // Shown only while a year hides something or sets the undated apart.
  const parts = el(host, "div", "vx-parts")
  const pair = el(parts, "div", "vx-pair")
  pair.setAttribute("role", "group")
  pair.setAttribute("aria-label", "Dated and undated records")
  const datedChip = button(pair, "", "", () => toPart(false), "")
  const undatedChip = button(pair, "", "", () => toPart(true), "")
  for (const b of [datedChip, undatedChip]) {
    b.removeAttribute("aria-label")
    el(b, "span", "")
    el(b, "small", "")
  }
  const laterChip = button(parts, "vx-later", "", onAllYears, "")
  laterChip.removeAttribute("aria-label")
  const rail = el(host, "div", "vx-rail")
  const deck = el(rail, "div", "vx-deck")
  const grid = el(host, "div", "vx-grid")
  grid.hidden = true
  const empty = el(host, "div", "vx-empty")
  const footer = el(host, "div", "vx-recfoot")
  const caption = button(footer, "vx-cap", "Open record", () => active && onRead(active, list, pieceOf(faceIn(cards.get(active.id)?.b))))
  const name = el(caption, "span", "vx-docname")
  const meta = el(caption, "span", "vx-docmeta")
  const spot = el(caption, "span", "vx-spot")
  const nav = controls(footer, "record", step)
  const cards = new Map()
  let filter = "Highlights",
    asGrid = false,
    source,
    sources = [],
    list = [], // the group the active record is in
    dated = [],
    undated = [],
    active,
    cut = false, // a year is set
    last = {},
    s,
    drag = null,
    chosen = null,
    gridStamp = "",
    ignore = false,
    person,
    painted = false,
    settle = 0,
    ahead = 0,
    stamp
  const who = (d) => whose(d, s.members, s.nameOf),
    said = ({ name, also }) => name + also
  function setMode(on) {
    if (on === asGrid) return
    const from = moving() && active && standing()
    upright()
    asGrid = on
    // The cards of the deck stand where they belong at once, so that the way there can be measured.
    deck.classList.add("vx-held")
    paint()
    requestAnimationFrame(() => requestAnimationFrame(() => !drag && deck.classList.remove("vx-held")))
    if (on) grid.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "center" })
    if (from) travel(from)
  }
  // ---------- one and the same card, on the deck and in the grid ----------
  const faceIn = (b) => b?.querySelector(".cv")
  const moving = () => !!s && s.motion && !reducedMotion.matches && !host.hidden
  // The cards in sight now: record id -> { box, face }.
  function standing() {
    const room = (asGrid ? grid : rail).getBoundingClientRect(),
      all = asGrid ? [...grid.querySelectorAll(".vx-cell")].map((b) => [b.dataset.id, b]) : [...cards].filter(([, c]) => !c.b.hidden).map(([id, c]) => [id, c.b])
    const out = new Map()
    for (const [id, b] of all) {
      // Cells out of sight are not even laid out, and asking what is in them would do it.
      const near = b.getBoundingClientRect()
      if (asGrid && (near.bottom < room.top || near.top > room.bottom)) continue
      const face = faceIn(b),
        box = face.getBoundingClientRect()
      if (box.bottom > room.top && box.top < room.bottom && box.right > room.left && box.left < room.right) out.set(id, { b, face, box })
    }
    return out
  }
  // Each card that is in sight in both goes from the one place to the other. The rest come up around them.
  function travel(from) {
    const now = standing(),
      time = { duration: 560, easing: "cubic-bezier(.22,.8,.2,1)", fill: "backwards" }
    for (const [id, to] of now) {
      const was = from.get(id)
      if (asGrid) for (const n of to.b.children) if (!n.contains(to.face)) n.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], time)
      if (!was) {
        ;(asGrid ? to.face : to.b).animate([{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1 }], { ...time, easing: "ease-out" })
        continue
      }
      // The picture that is already on screen goes, not a copy that still has to load.
      let { face } = to
      if (asGrid) {
        const same = was.face.cloneNode(true)
        for (const im of same.querySelectorAll("img")) im.decoding = "sync"
        const mine = was.face.querySelector(".cv-scan"),
          held = same.querySelector(".cv-scan")
        if (mine) held.lift = mine.lift
        face.replaceWith(same)
        face = same
        to.b.style.contentVisibility = "visible"
      }
      const own = asGrid ? 1 : to.box.width / (to.face.offsetWidth || 1),
        go = face.animate(
          [
            { transformOrigin: "0 0", transform: `translate(${(was.box.left - to.box.left) / own}px, ${(was.box.top - to.box.top) / own}px) scale(${was.box.width / to.box.width}, ${was.box.height / to.box.height})`, zIndex: 2 },
            { transformOrigin: "0 0", transform: "none", zIndex: 2 },
          ],
          time,
        )
      go.onfinish = go.oncancel = () => to.b.style.removeProperty("content-visibility")
    }
  }
  // What the card shows of its document and where that is on screen, for the reader to take up.
  function pieceOf(face) {
    const scan = face?.querySelector(".cv-scan:not(.cv-off)"),
      im = (scan || face)?.querySelector(scan ? "img" : ".cv-img")
    if (!im?.naturalWidth) return null
    return { rect: (scan ? scan.querySelector(".cv-band") : im).getBoundingClientRect(), page: scan?.lift.page || 0, box: scan ? scan.lift.box : [0, 0, 1, 1], src: im.src }
  }
  // The piece comes back from the open record to its card.
  function take(id, piece) {
    const b = asGrid ? grid.querySelector('.vx-cell[data-id="' + CSS.escape(id) + '"]') : cards.get(id)?.b,
      mine = pieceOf(faceIn(b)),
      room = (asGrid ? grid : rail).getBoundingClientRect()
    if (!mine || !moving() || mine.rect.top < room.top || mine.rect.bottom > room.bottom) return
    carryPiece(host.closest(".ft-demo"), piece, mine.rect, { ms: 520 })
  }
  // The card in front leans a little toward the hand. Its place is read once, when the hand comes.
  let lean = null
  function leaning(e) {
    if (!moving() || asGrid || ignore) return upright()
    const front = cards.get(active?.id)
    if (!front || (lean && lean.front !== front)) upright()
    if (!front) return
    lean ??= { front, box: rail.getBoundingClientRect(), node: front.b.querySelector(".vx-lift") }
    lean.x = bound((e.clientX - lean.box.left) / lean.box.width - 0.5, -0.5, 0.5)
    lean.y = bound((e.clientY - lean.box.top) / lean.box.height - 0.5, -0.5, 0.5)
    lean.raf ||= requestAnimationFrame(() => {
      if (!lean) return
      lean.raf = 0
      lean.node.style.transform = `perspective(1400px) rotateY(${(lean.x * 7).toFixed(2)}deg) rotateX(${(lean.y * -5).toFixed(2)}deg)`
    })
  }
  function upright() {
    if (!lean) return
    cancelAnimationFrame(lean.raf)
    lean.node.style.transform = ""
    lean = null
  }
  function step(n) {
    if (list.length < 2) return
    select(list[wrap(list.indexOf(active) + n, list.length)])
  }
  function select(d) {
    chosen = d.id
    onSelect(d)
    stamp = null
    update({ ...s, recordId: d.id })
  }
  // To the other group, on the record last looked at there.
  function toPart(none) {
    const to = none ? undated : dated
    if (!to.length || to === list) return
    const d = to.find((d) => d.id === last[none]) || (none ? to[0] : to.at(-1))
    select(d)
    if (asGrid) grid.querySelector(none ? '[data-part="none"]' : '[data-part="dated"]')?.scrollIntoView({ block: "start" })
  }
  function fillTypes() {
    const now = filter
    types.replaceChildren()
    for (const [label, test] of FILTERS) {
      const n = sources.filter(test).length
      if (!n) continue
      const o = el(types, "option", "", label)
      o.value = label
    }
    filter = [...types.options].some((o) => o.value === now) ? now : types.options[0]?.value || "Everything"
    types.value = filter
  }
  function card(d) {
    if (!cards.has(d.id)) {
      const c = { at: 0, wide: 1.02, who: said(who(d)) }
      const b = button(deck, "vx-sheetbtn", [kindLabel(d), d.title, d.year].filter(Boolean).join(", "), () => {
        if (ignore) return
        if (d === active) onRead(d, list, pieceOf(faceIn(b)))
        else select(d)
      })
      c.b = b
      b.hidden = true
      cards.set(d.id, c)
      const lift = el(b, "span", "vx-lift"),
        face = el(lift, "span", "cv")
      c.veil = el(lift, "span", "vx-veil")
      c.float = floats(lift)
      renderCover(face, d, {
        eager: true,
        sharp: true,
        tell,
        who: who(d),
        onShape: () => {
          for (const k of ["--a", "--wf"]) b.style.setProperty(k, face.style.getPropertyValue(k))
          const wide = +face.style.getPropertyValue("--wf") || 1
          if (wide === c.wide) return
          c.wide = wide
          // Its neighbors make room once its shape is known.
          if (!b.hidden && !settle) settle = requestAnimationFrame(() => ((settle = 0), !drag && !asGrid && active && paintDeck(list.indexOf(active))))
        },
      })
    }
    const c = cards.get(d.id)
    c.at = performance.now()
    return c
  }
  // Every card floats a little on its own two slow swings. The browser moves them by itself, without
  // any script and at the pace of the screen. Out of sight they pause, and go on from there.
  let afloat = false,
    kinds = 0
  const SWINGS = [
    [["translate", "-0.7px -3.2px", "0.7px 3.2px"], 4700],
    [["rotate", "-0.2deg", "0.2deg"], 6900],
  ]
  function floats(lift) {
    if (!lift.animate) return []
    const nth = kinds++
    return SWINGS.map(([[what, from, to], ms], i) => {
      const a = lift.animate({ [what]: [from, to] }, { duration: ms + seed(nth * 2 + i) * 1500, iterations: Infinity, direction: "alternate", easing: "cubic-bezier(.37,0,.63,1)" })
      a.currentTime = seed(nth * 2 + i + 40) * ms * 2
      if (!afloat) a.pause()
      return a
    })
  }
  function drift() {
    const on = !!s && s.motion && !reducedMotion.matches && !host.hidden && !asGrid && !document.hidden
    if (on === afloat) return
    afloat = on
    for (const c of cards.values()) for (const a of c.float) on ? a.play() : a.pause()
  }
  document.addEventListener("visibilitychange", drift)
  reducedMotion.addEventListener("change", drift)
  // Only cards near the front exist. Older ones are dropped so a long browse stays light.
  function prune(keep) {
    if (cards.size < 28) return
    const old = [...cards].filter(([id]) => !keep.has(id)).sort((a, b) => a[1].at - b[1].at)
    for (const [id, c] of old.slice(0, cards.size - 20)) {
      c.b.remove()
      c.float.forEach((a) => a.cancel())
      cards.delete(id)
    }
  }
  // Where the cards stand when the one at index "front" is at the front. Wide cards take more room.
  function stand(front, reach) {
    const wide = (k) => cards.get(list[wrap(front + k, list.length)].id)?.wide || 1.02
    const at = { 0: 0 }
    for (const side of [-1, 1])
      for (let k = 1; k <= reach; k++) {
        const j = Math.min(k, 3)
        at[k * side] = at[(k - 1) * side] + (side * NEAR[j - 1] * (wide((k - 1) * side) * SLOT.size[j - 1] + wide(k * side) * SLOT.size[j])) / 2
      }
    return at
  }
  // p is the place in the list at the front. It has a fraction while a finger moves the cards.
  function paintDeck(p) {
    const used = new Set()
    if (active) {
      const low = Math.floor(p),
        t = p - low,
        front = Math.round(p),
        reach = Math.min(3, Math.floor(list.length / 2)),
        fresh = []
      for (let k = -reach; k <= reach; k++) {
        const d = list[wrap(front + k, list.length)]
        if (used.has(d.id)) continue
        const c = card(d)
        used.add(d.id)
        fresh.push([front + k, c, d])
      }
      const a = stand(low, 4),
        b = t ? stand(low + 1, 4) : a
      for (const [j, c, d] of fresh) {
        const u = bound(j - low, -4, 4),
          v = t ? bound(j - low - 1, -4, 4) : u
        const pose = (name, k) => SLOT[name][Math.min(3, Math.abs(k))],
          mix = (name, sided) => lerp(pose(name, u) * (sided ? Math.sign(u) : 1), pose(name, v) * (sided ? Math.sign(v) : 1), t)
        const st = c.b.style
        st.zIndex = String(10 - Math.abs(j - front))
        // Written straight onto the card, because a property that is handed down would restyle all it holds.
        st.transform = `translate(-50%, -50%) translate3d(calc(var(--vw-card) * var(--v-step) * ${lerp(a[u], b[v], t).toFixed(4)}), ${mix("rise").toFixed(2)}%, ${(-mix("back")).toFixed(2)}cqw) rotateZ(${mix("roll", true).toFixed(2)}deg) rotateY(${(-mix("yaw", true)).toFixed(2)}deg) scale(${mix("size").toFixed(4)})`
        c.veil.style.opacity = (mix("shade") * (s.light ? 0.78 : 1)).toFixed(3)
        const side = String(Math.sign(j - front))
        if (c.side !== side) st.setProperty("--v-side", (c.side = side))
        c.b.setAttribute("aria-pressed", String(j === front))
        c.b.tabIndex = Math.abs(j - front) > 1 ? -1 : 0
        if (c.b.hidden) {
          c.b.hidden = false
          if (painted && s.motion && !reducedMotion.matches) c.b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: "ease-out" })
        }
        if (drag && j === front) label(d, wrap(front, list.length))
      }
      painted = true
    }
    for (const [id, ref] of cards)
      if (!used.has(id)) {
        ref.b.hidden = true
        ref.b.setAttribute("aria-pressed", "false")
      }
    prune(used)
  }
  function paintGrid() {
    const token = [dated, undated].map((l) => l.map((d) => d.id).join()).join("|") + s.light + (cut && s.year) + s.filter
    if (token !== gridStamp) {
      gridStamp = token
      grid.replaceChildren()
      grid.scrollTop = 0
      const row = (d) => {
        const b = button(grid, "vx-cell", [kindLabel(d), d.title, d.year].filter(Boolean).join(", "), () => {
          chosen = d.id
          onSelect(d)
          onRead(d, cut ? (d.year == null ? undated : dated) : [...dated, ...undated], pieceOf(faceIn(b)))
        })
        b.dataset.id = d.id
        b.style.setProperty("--vx", lineColor(d, s.light))
        const face = el(el(b, "span", "vx-frame"), "span", "cv")
        renderCover(face, d, { who: who(d), tell })
        el(b, "span", "vx-cell-name", d.title)
        el(b, "span", "vx-docmeta", [kindLabel(d), d.year || "undated"].join("   ·   "))
      }
      const title = (text, n, part, note) => {
        const h = el(grid, "h3", "vx-part", text + " ")
        h.dataset.part = part
        el(h, "small", "", String(n))
        if (note) el(h, "span", "", note)
      }
      if (cut && dated.length) title("Through " + s.year, dated.length, "dated")
      dated.forEach(row)
      if (undated.length) title("No date", undated.length, "none", cut ? "These could be earlier or later than " + s.year + "." : "")
      undated.forEach(row)
    }
    for (const b of grid.querySelectorAll(".vx-cell")) b.setAttribute("aria-current", String(b.dataset.id === active?.id))
  }
  function label(d, n) {
    host.style.setProperty("--vx", lineColor(d, s.light))
    setText(name, d.title)
    name.classList.toggle("vx-long", d.title.length > 44)
    setText(meta, [kindLabel(d), d.year || "undated", d.kind === "Photo" && !d.doubt ? "" : who(d).name].filter(Boolean).join("   ·   "))
    caption.setAttribute("aria-label", "Open: " + d.title)
    setText(spot, n + 1 + " of " + list.length + (cut ? (d.year == null ? " without a date" : " through " + s.year) : ""))
  }
  const plural = (n, one) => n + " " + one + (n === 1 ? "" : "s")
  function paint() {
    drift()
    cut = s.year < maxYear
    const test = FILTERS.find((f) => f[0] === filter)?.[1] || (() => true)
    const kind = sources.filter(test),
      later = kind.filter((d) => d.year > s.year)
    dated = kind.filter((d) => d.year != null && d.year <= s.year)
    undated = kind.filter((d) => d.year == null)
    const open = [...dated, ...undated]
    active =
      open.find((d) => d.id === chosen) ||
      (s.touched && (open.find((d) => d.people.includes(s.id) && d.year === s.eventYear) || open.find((d) => d.people.includes(s.id)))) ||
      (cut && dated.at(-1)) ||
      open.filter((d) => d.kind === "Photo").sort((a, b) => b.people.length - a.people.length)[0] ||
      open.at(-1)
    const none = !!active && active.year == null
    list = cut ? (none ? undated : dated) : open
    if (active) last[none] = active.id
    const n = list.indexOf(active)
    // The whole archive, whatever the kind or the year.
    setText(count, plural(sources.length, "record"))
    for (const o of types.options) {
      const test = FILTERS.find((f) => f[0] === o.value)[1]
      setText(o, o.value + "  " + sources.filter((d) => test(d) && (d.year == null || d.year <= s.year)).length)
    }
    parts.hidden = !cut || !(undated.length || later.length)
    if (!parts.hidden) {
      pair.hidden = !undated.length || !dated.length
      setText(datedChip.firstChild, "Through " + s.year)
      setText(datedChip.lastChild, String(dated.length))
      setText(undatedChip.firstChild, "No date")
      setText(undatedChip.lastChild, String(undated.length))
      datedChip.setAttribute("aria-pressed", String(!none))
      undatedChip.setAttribute("aria-pressed", String(none))
      laterChip.hidden = !later.length || !active
      setText(laterChip, "Show " + later.length + " later")
    }
    empty.hidden = !!active
    footer.hidden = !active || asGrid
    rail.hidden = asGrid
    grid.hidden = !asGrid || !active
    nav.group.hidden = list.length <= 1
    deckMode.setAttribute("aria-pressed", String(!asGrid))
    gridMode.setAttribute("aria-pressed", String(asGrid))
    if (!active) {
      empty.replaceChildren()
      const first = later[0]
      el(empty, "span", "", first ? "The first of these is from " + first.year + "." : "No records here yet.")
      if (first) button(empty, "vx-jump", "Show every year", onAllYears, "Show every year")
    }
    if (asGrid) paintGrid()
    else {
      paintDeck(n)
      // The grid is made while the deck rests, so that it is there when it is asked for.
      clearTimeout(ahead)
      ahead = setTimeout(() => (window.requestIdleCallback || setTimeout)(() => active && !asGrid && !drag && !host.hidden && paintGrid()), 700)
    }
    if (active) label(active, n)
  }
  types.onchange = () => {
    filter = types.value
    // The record in hand stays if it is of the new kind too.
    paint()
    if (active) {
      chosen = active.id
      onSelect(active)
      s = { ...s, recordId: chosen }
    }
  }
  host.addEventListener("keydown", (e) => {
    if (e.target === types || asGrid) return
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault()
      step(e.key === "ArrowRight" ? 1 : -1)
    }
  })
  // The cards follow the finger through their places, and come to rest on the nearest one.
  let pulling = 0
  const stride = () => Math.max(120, (deck.querySelector('[aria-pressed="true"]')?.offsetWidth || 300) * 0.86)
  rail.onpointerdown = (e) => {
    if (e.button !== 0 || !active) return
    drag = { x: e.clientX, dx: 0, at: list.indexOf(active), size: stride(), trail: [] }
    ignore = false
  }
  rail.onpointermove = (e) => {
    if (!drag || list.length < 2) return
    drag.dx = e.clientX - drag.x
    if (!ignore && Math.abs(drag.dx) > 8) {
      rail.setPointerCapture(e.pointerId)
      ignore = true
      deck.classList.add("vx-held")
    }
    drag.trail.push([performance.now(), e.clientX])
    if (drag.trail.length > 5) drag.trail.shift()
    if (ignore && !pulling)
      pulling = requestAnimationFrame(() => {
        pulling = 0
        if (drag) paintDeck(drag.at - drag.dx / drag.size)
      })
  }
  const release = (e) => {
    if (!drag) return
    const { dx, at, size, trail } = drag,
      a = trail[0],
      b = trail.at(-1),
      speed = b && b[0] - a[0] > 8 && performance.now() - b[0] < 70 ? (b[1] - a[1]) / (b[0] - a[0]) : 0
    drag = null
    cancelAnimationFrame(pulling)
    pulling = 0
    deck.classList.remove("vx-held")
    if (ignore) {
      let go = -(dx + speed * 170) / size
      // A clear pull always moves on by at least one.
      if (Math.abs(go) > 0.16 && Math.abs(go) < 0.5) go = Math.sign(go)
      const to = e.type === "pointerup" ? at + bound(Math.round(go), -5, 5) : at
      select(list[wrap(to, list.length)])
    }
    setTimeout(() => (ignore = false), 0)
  }
  rail.onpointerup = rail.onpointercancel = release
  rail.addEventListener("pointermove", leaning)
  rail.addEventListener("pointerleave", upright)
  rail.addEventListener("pointerup", (e) => e.pointerType !== "mouse" && upright())
  let wheelAt = 0
  rail.addEventListener(
    "wheel",
    (e) => {
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      e.preventDefault()
      if (Math.abs(d) < 12 || performance.now() - wheelAt < 190) return
      wheelAt = performance.now()
      step(d > 0 ? 1 : -1)
    },
    { passive: false },
  )
  function update(state) {
    s = state
    drift()
    if (host.hidden) {
      stamp = null
      return
    }
    if (source !== s.sources) {
      source = s.sources
      stamp = null // another group or line is in view, so it is drawn again whatever else stayed the same
      sources = [...source].sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.index - b.index)
      chosen = null
      fillTypes()
      // A card that would name someone who is no longer in view is made again.
      for (const [id, c] of cards) {
        const d = sources.find((d) => d.id === id)
        if (d && c.who === said(who(d))) continue
        c.b.remove()
        c.float.forEach((a) => a.cancel())
        cards.delete(id)
      }
    }
    const token = [state.id, state.eventYear, state.year, state.light, state.recordId].join("|")
    if (stamp === token) return
    // Someone else has been selected since: open on a record of theirs the year allows.
    let wanted = state.recordId
    if (state.touched && state.id !== person) {
      person = state.id
      // The records that do name them come before those that only may.
      const rank = (d) => LINKS[d.links.get(person).state].rank,
        theirs = sources.filter((d) => d.people.includes(person) && (d.year == null || d.year <= state.year)).sort((a, b) => rank(a) - rank(b))
      wanted ||= (theirs.find((d) => d.year === state.eventYear) || theirs.find((d) => d.top && d.images.length) || theirs[0])?.id
      if (!wanted) chosen = null
    }
    if (wanted && wanted !== chosen) {
      const d = sources.find((d) => d.id === wanted)
      if (d) {
        chosen = d.id
        const now = FILTERS.find((f) => f[0] === filter)?.[1]
        if (now && !now(d)) {
          filter = (FILTERS.find((f) => f[1](d)) || FILTERS.at(-1))[0]
          types.value = filter
        }
      }
    }
    stamp = token
    paint()
  }
  return {
    update,
    take,
    where: () => ({ filter, asGrid, chosen: active?.id || null, top: grid.scrollTop }),
    place(spot) {
      if ([...types.options].some((o) => o.value === spot.filter)) types.value = filter = spot.filter
      chosen = spot.chosen
      asGrid = spot.asGrid
      paint()
      grid.scrollTop = spot.top
    },
    destroy() {
      clearTimeout(ahead)
      document.removeEventListener("visibilitychange", drift)
      reducedMotion.removeEventListener("change", drift)
      host.replaceChildren()
      cards.clear()
    },
  }
}
