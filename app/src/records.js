import { button, controls, el, wrap, lineColor, setText, bound, seed, reducedMotion } from "./shared.js"
import { renderCover, kindLabel } from "./covers.js"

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
  rise: [0, 3, 9, 17],
  yaw: [0, 26, 39, 46],
  roll: [0, 6, 10, 14],
  size: [1, 0.885, 0.787, 0.695],
  shade: [0, 0.3, 0.55, 0.76],
  back: [0, 5, 10, 15],
}
const NEAR = [0.88, 0.63, 0.5] // how much of two neighbors' width lies between their centers
const lerp = (a, b, t) => a + (b - a) * t

export function mountRecords(host, { maxYear, onSelect, onRead, onAllYears }) {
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
  const caption = button(footer, "vx-cap", "Open record", () => active && onRead(active, list))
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
    stamp
  function setMode(on) {
    asGrid = on
    paint()
    if (on) requestAnimationFrame(() => grid.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "center" }))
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
      const c = { at: 0, wide: 1.02 }
      const b = button(deck, "vx-sheetbtn", [kindLabel(d), d.title, d.year].filter(Boolean).join(", "), () => {
        if (ignore) return
        if (d === active) onRead(d, list)
        else select(d)
      })
      c.b = b
      b.hidden = true
      cards.set(d.id, c)
      const lift = el(b, "span", "vx-lift"),
        face = el(lift, "span", "cv")
      c.float = floats(lift)
      renderCover(face, d, {
        eager: true,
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
        st.setProperty("--v-distance", lerp(a[u], b[v], t).toFixed(4))
        st.setProperty("--v-side", String(Math.sign(j - front)))
        st.setProperty("--v-rise", mix("rise").toFixed(2) + "%")
        st.setProperty("--v-yaw", (-mix("yaw", true)).toFixed(2) + "deg")
        st.setProperty("--v-roll", mix("roll", true).toFixed(2) + "deg")
        st.setProperty("--v-size", mix("size").toFixed(4))
        st.setProperty("--v-shade", mix("shade").toFixed(3))
        st.setProperty("--v-back", (-mix("back")).toFixed(2) + "cqw")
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
    const token = [dated, undated].map((l) => l.map((d) => d.id).join()).join("|") + s.light + (cut && s.year)
    if (token !== gridStamp) {
      gridStamp = token
      grid.replaceChildren()
      grid.scrollTop = 0
      const row = (d) => {
        const b = button(grid, "vx-cell", [kindLabel(d), d.title, d.year].filter(Boolean).join(", "), () => {
          chosen = d.id
          onSelect(d)
          onRead(d, cut ? (d.year == null ? undated : dated) : [...dated, ...undated])
        })
        b.dataset.id = d.id
        b.style.setProperty("--vx", lineColor(d, s.light))
        const frame = el(b, "span", "vx-frame")
        renderCover(el(frame, "span", "cv"), d)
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
    setText(meta, [kindLabel(d), d.year || "undated", d.kind === "Photo" ? "" : d.name].filter(Boolean).join("   ·   "))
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
    else paintDeck(n)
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
      sources = [...source].sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.index - b.index)
      chosen = null
      fillTypes()
    }
    const token = [state.id, state.eventYear, state.year, state.light, state.recordId].join("|")
    if (stamp === token) return
    // Someone else has been selected since: open on a record of theirs the year allows.
    let wanted = state.recordId
    if (state.touched && state.id !== person) {
      person = state.id
      const theirs = sources.filter((d) => d.people.includes(person) && (d.year == null || d.year <= state.year))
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
    where: () => ({ filter, asGrid, chosen: active?.id || null, top: grid.scrollTop }),
    place(spot) {
      if ([...types.options].some((o) => o.value === spot.filter)) types.value = filter = spot.filter
      chosen = spot.chosen
      asGrid = spot.asGrid
      paint()
      grid.scrollTop = spot.top
    },
    destroy() {
      document.removeEventListener("visibilitychange", drift)
      reducedMotion.removeEventListener("change", drift)
      host.replaceChildren()
      cards.clear()
    },
  }
}
