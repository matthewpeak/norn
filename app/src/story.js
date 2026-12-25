// The reading view. A thread of light runs beside the words, takes the colour of the family
// line each chapter belongs to, and brightens as far as you have read.
import { el, button, lineColor, seed, bound, reducedMotion, setText, surface2d } from "./shared.js"
import { clock, shine } from "./pulse.js"
import { EVIDENCE } from "./data.js"
import { branchColors } from "./settings.js"
import { renderCover, src, small, strips, shapes, kindLabel } from "./covers.js"
import evidenceFor from "../content/story.json"

const quoteOf = (d, size) => {
  const t = (d.transcript || "").trim()
  if (t.length <= size) return t
  const cut = t.slice(0, size),
    stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "))
  return stop > size * 0.45 ? cut.slice(0, stop + 1) : cut.slice(0, cut.lastIndexOf(" ")) + "…"
}
// "Ada's household, {later}." The gap is worked out from the chapter's year and the record's.
const captionOf = (words, from, year) => {
  const gap = year - from
  if (!words?.includes("{later}")) return words || ""
  return from && gap > 0 ? words.replace("{later}", gap === 1 ? "a year later" : gap + " years later") : ""
}
const TAG = { likely: "Probable" }
const page = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h8.5L19 8v12.5H6zM14 3.5V8.5h5M9 13h7M9 16.5h5"/></svg>'
export function mountStory(host, model, { onPerson, onRecord, onMap, onPeople }) {
  const thread = el(host, "canvas", "st-thread")
  thread.setAttribute("aria-hidden", "true")
  const scroller = el(host, "div", "st-scroll")
  scroller.tabIndex = -1
  const layout = el(scroller, "div", "st-layout")
  const rail = el(layout, "nav", "st-rail")
  rail.setAttribute("aria-label", "Chapters")
  const column = el(layout, "div", "st-column")
  const jump = button(host, "st-jump", "Choose a chapter", () => sheetOpen(sheet.hidden))
  const jumpCount = el(jump, "span", "st-jump-n")
  const jumpName = el(jump, "span", "st-jump-name")
  jump.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>')
  const sheet = el(host, "div", "st-sheet")
  sheet.hidden = true
  let light = false,
    motion = true,
    marks = [],
    items = [],
    listed = [],
    stamp = "",
    now = -1,
    W = 0,
    H = 0,
    g,
    raf = 0,
    top = 0, // how far the page is scrolled
    moved = true, // the page may have moved since the last picture
    tints = [], // the colors along each stretch, kept until the page moves
    keep = null, // the people in view, or null for the whole tree
    narrowed = false // a group or a line is chosen
  const parts = [],
    time = clock()
  // The strand has a narrow canvas of its own, so nothing is drawn behind the words.
  const HALF = 48
  const fibers = Array.from({ length: 16 }, (_, k) => ({
    r: (seed(k + 3) * 2 - 1) * 0.8,
    f: 0.0065 + seed(k + 40) * 0.006,
    p: seed(k + 90) * 7,
    width: 0.45 + seed(k + 11) ** 3 * 1.5,
  }))

  // A paragraph is read as runs of plain words and names, then cut at the sentences that have
  // evidence attached. A sentence that has been rewritten since simply shows without any.
  function words(host, text, claims) {
    const p = el(host, "p", ""),
      bits = []
    let at = 0,
      plain = ""
    const add = (copy, n) => {
      if (copy) bits.push({ from: plain.length, copy, n })
      plain += copy
    }
    for (const m of text.matchAll(/\[(\d+)\|(.*?)\]/g)) {
      add(text.slice(at, m.index))
      add(m[2], +m[1])
      at = m.index + m[0].length
    }
    add(text.slice(at))
    const put = (box, from, to) => {
      for (const b of bits) {
        const copy = b.copy.slice(Math.max(0, from - b.from), Math.max(0, to - b.from))
        if (!copy) continue
        const person = b.n && model.get(b.n)
        if (person) button(box, "st-name", "Open " + person.brief, () => onPerson(person.n), copy).dataset.line = person.branch ?? "n"
        else box.append(copy)
      }
    }
    const found = Object.entries(claims || {})
      .map(([says, c]) => [model.view.tell(says), c])
      .map(([says, c]) => ({ ...c, from: plain.indexOf(says), size: says.length, key: JSON.stringify([c.is, c.by, c.see]) }))
      .filter((c) => c.from >= 0)
      .sort((a, b) => a.from - b.from)
    let done = 0
    for (let i = 0; i < found.length; i++) {
      const c = found[i]
      if (c.from < done) continue
      put(p, done, c.from)
      // Sentences in a row that rest on the same record share one link, at the end of the run.
      while (found[i + 1]?.key === c.key && !plain.slice(c.from + c.size, found[i + 1].from).trim()) c.size = found[++i].from + found[i].size - c.from
      done = c.from + c.size
      const run = el(p, "span", "st-run")
      run.dataset.is = c.is
      put(el(run, "span", "st-say"), c.from, done)
      if (sources(run, c) && plain[done] === " ") done++
    }
    put(p, done, plain.length)
  }
  function sources(run, c) {
    const see = (c.see || []).map(([id, label]) => [model.recordById.get(id), label]).filter(([r]) => r),
      tag = c.by || TAG[c.is]
    if (!see.length && !tag) return false
    const box = el(run, "span", "st-src")
    // Ordinary spaces, widened by the style, so nothing is indented when the line turns.
    if (tag) {
      box.append(" ")
      el(box, "span", "st-tag", tag)
    }
    for (const [r, label] of see) {
      box.append(" ")
      const b = button(box, "st-see", label + ". Open the record: " + r.title, () => onRecord(r))
      b.innerHTML = page
      el(b, "span", "", label)
    }
    box.append(" ")
    return true
  }
  function key(host) {
    const box = el(host, "div", "st-key")
    const row = (is, sample, means) => {
      const line = el(box, "p", "")
      line.dataset.is = is
      el(line, "span", "st-say", sample)
      line.append(" " + means)
    }
    row("record", "Plain words", "are in a record.")
    row("likely", "Quieter words", "are probable. No record here says so outright.")
    row("account", "Slanted words", "come from a family account or a shared tree.")
    const line = el(box, "p", "st-key-see")
    line.innerHTML = page
    line.append("opens the record behind the words before it.")
  }
  function personCard(host, n) {
    const p = model.get(n)
    if (!p) return
    const b = button(host, "st-person", "Open " + p.brief, () => onPerson(n))
    b.dataset.line = p.branch ?? "n"
    if (p.photo) {
      const im = el(b, "img", "")
      im.src = small(p.photo)
      im.alt = ""
      im.loading = "lazy"
    }
    const t = el(b, "span", "")
    el(t, "strong", "", p.short)
    el(t, "small", "", p.relation + (p.years ? ", " + p.years : ""))
  }
  function figure(host, d, note) {
    const box = el(host, "figure", "st-figure")
    if (d.images.length) {
      const b = button(box, "st-picture", "Open: " + d.title, () => onRecord(d))
      const show = (a) => {
        b.replaceChildren()
        box.classList.toggle("st-strip", a > 3)
        box.classList.toggle("st-wide", a > 1.25)
        if (a > 3) strips(b, d.images[0], a, 3.6, 4)
        else {
          const im = el(b, "img", "")
          im.alt = (d.kind === "Photo" ? "Photograph: " : "Scan: ") + d.title
          im.src = src(d.images[0])
          im.style.aspectRatio = String(a)
        }
      }
      if (shapes.has(d.images[0])) show(shapes.get(d.images[0]))
      else {
        const im = el(b, "img", "")
        im.loading = "lazy"
        im.alt = d.title
        im.onload = () => {
          shapes.set(d.images[0], im.naturalWidth / im.naturalHeight)
          show(im.naturalWidth / im.naturalHeight)
          measure()
        }
        im.src = src(d.images[0])
      }
    } else if (d.transcript) el(box, "blockquote", "st-quote", quoteOf(d, 330))
    else if (d.says) el(box, "blockquote", "st-quote st-told", quoteOf({ transcript: d.says }, 260))
    const cap = el(box, "figcaption", "")
    if (note) el(cap, "p", "st-note", note)
    button(cap, "st-open", "Open: " + d.title, () => onRecord(d), d.title + "\u00a0↗")
    el(cap, "small", "", [kindLabel(d), d.year].filter(Boolean).join(", "))
  }
  function evidence(host) {
    const all = model.everyone,
      most = Math.max(...Object.values(all.status).map((ids) => ids.length)),
      box = el(host, "div", "st-bars")
    for (const [k, ids] of Object.entries(all.status)) {
      const row = button(box, "", k + ", " + ids.length + " people. See who they are", () => onPeople(EVIDENCE[k].group))
      row.disabled = !ids.length
      el(row, "span", "", k)
      const bar = el(row, "i", "")
      bar.style.width = (ids.length / most) * 100 + "%"
      bar.dataset.status = k
      el(row, "b", "", String(ids.length))
    }
    el(host, "p", "st-counted", "Each of the " + all.total + " " + model.view.nouns + " is counted once. Choose a row to see who is in it.")
  }
  function chapter(c, place) {
    const held = evidenceFor.chapters[c.key] || {},
      // A picture and caption chosen for this chapter lapse when the chapter is given another record.
      pick = held.picture && (held.picture.own || null) === (c.record?.id || null) && model.recordById.has(held.picture.rec) ? held.picture : null,
      s = el(column, "section", "st-chapter")
    s.dataset.at = "c" + c.key
    s.dataset.line = c.branch ?? "n"
    const head = el(s, "header", "")
    const eye = el(head, "div", "vx-eye")
    el(eye, "span", "", c.when || "The evidence")
    const h = el(head, "h2", "", c.title)
    h.tabIndex = -1
    const body = el(s, "div", "st-body")
    const copy = el(body, "div", "st-copy")
    c.text.forEach((t) => words(copy, t, held.claims))
    if (c.i === 0) families(copy)
    if (c.bars) evidence(copy)
    if (!place || c.bars) key(copy)
    if (c.people.length) {
      const row = el(copy, "div", "st-people")
      c.people.slice(0, 6).forEach((n) => personCard(row, n))
    }
    const trip = c.focus && model.journeys.find((j) => j.ocean && j.people.includes(c.focus))
    if (trip) {
      const box = el(copy, "div", "vx-links")
      button(box, "vx-jump", "See the journey on the map", () => onMap(trip), trip.as(c.focus).from.label + " → " + trip.as(c.focus).to.label + "  ↗")
    }
    const shown = pick ? model.recordById.get(pick.rec) : c.record
    if (shown) figure(body, shown, captionOf(pick?.caption, c.year, shown.year))
    else {
      const p = c.people.map((n) => model.get(n)).find((p) => p?.photo)
      const photo = p && model.records[p.raw.photo.r]
      if (photo) figure(body, photo)
      else body.classList.add("st-alone")
    }
    marks.push({ node: h, branch: c.branch, big: true, i: c.i, title: c.title, when: c.when })
    parts.push(s)
  }
  function families(host) {
    if (!model.view.plain && !model.view.same) el(host, "p", "st-counted", "The lines you come down from:")
    const box = el(host, "div", "st-families")
    model.families.forEach((f, i) => {
      const head = model.view.heads[i]
      if (!head) return
      const line = [...model.people.values()].filter((p) => p.branch === i),
        first = line.map((p) => p.born).filter(Boolean),
        total = model.tally(line.map((p) => p.n)).total,
        shown = narrowed ? model.tally(line.map((p) => p.n).filter((n) => keep.has(n))).total + " of " + total : total
      const b = button(box, "", "Open " + model.get(head)?.brief, () => onPerson(head))
      b.dataset.line = i
      el(b, "strong", "", f)
      el(b, "small", "", shown + " people")
      if (first.length) el(b, "small", "", "Back to " + Math.min(...first))
    })
  }
  function shorts(list) {
    const s = el(column, "section", "st-shorts")
    s.dataset.at = "shorts"
    const head = el(s, "header", "")
    const h = el(head, "h2", "", narrowed ? "Stories from these people" : "Short stories")
    h.tabIndex = -1
    el(head, "p", "", list.length + (list.length === 1 ? " story" : " stories") + " from the records, oldest first.")
    marks.push({ node: h, branch: null, big: true, i: model.chapters.length, title: "Short stories", when: list[0]?.year ? "From " + list[0].year : "" })
    let period = ""
    for (const d of list) {
      const p = d.year ? Math.floor(d.year / 100) * 100 + "s" : "Undated"
      if (p !== period) {
        period = p
        el(s, "h3", "st-period", p)
      }
      const b = button(s, "st-item", "Read: " + d.title, () => onRecord(d))
      b.dataset.at = "r" + d.id
      b.dataset.line = d.branch ?? "n"
      b.dataset.year = d.year ?? ""
      el(b, "span", "st-year", d.year ? String(d.year) : "")
      const t = el(b, "span", "st-item-text")
      el(t, "strong", "", d.title)
      el(t, "span", "", quoteOf({ transcript: d.says }, 190))
      if (d.name) el(t, "small", "", d.name + (d.people.length > 1 ? " and " + (d.people.length - 1) + " more" : ""))
      if (d.images.length) {
        const im = el(b, "img", "")
        im.loading = "lazy"
        im.alt = ""
        im.src = src(d.images[0])
      }
      marks.push({ node: b, branch: d.branch, big: false, year: d.year })
    }
  }
  function build() {
    column.replaceChildren()
    marks = []
    tints = []
    parts.length = 0
    const inGroup = (ids) => !keep || ids.some((n) => keep.has(n))
    const chapters = model.chapters.filter((c) => !keep || (!narrowed && !c.people.length) || inGroup([...c.people, ...(c.record?.people || [])]))
    listed = model.stories.filter((d) => inGroup(d.people))
    chapters.forEach(chapter)
    if (listed.length) shorts(listed)
    if (!marks.length) el(column, "p", "st-none", "No stories have been written for these people yet.")
    items = marks.filter((m) => m.big)
    for (const box of [rail, sheet]) {
      box.replaceChildren()
      items.forEach((m, i) => {
        const b = button(box, "", (m.when ? m.when + ": " : "") + m.title, () => {
          sheetOpen(false)
          to(m.node, 70)
        })
        b.dataset.line = m.branch ?? "n"
        el(b, "span", "", m.title)
        if (m.when) el(b, "small", "", m.when)
        b.dataset.i = i
      })
    }
    jump.hidden = items.length < 2
    now = -1
  }
  function sheetOpen(on) {
    sheet.hidden = !on
    jump.setAttribute("aria-expanded", String(on))
    if (on) (sheet.querySelector('[aria-current="true"]') || sheet.firstChild)?.scrollIntoView({ block: "center" })
  }
  function to(node, above = 90, quick) {
    const y = node.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - above
    scroller.scrollTo({ top: y, behavior: quick || reducedMotion.matches || !motion ? "auto" : "smooth" })
  }
  function measure() {
    if (host.hidden) return
    if (mine >= 0) settle()
    const box = scroller.getBoundingClientRect()
    for (const m of marks) {
      const r = m.node.getBoundingClientRect()
      m.y = r.top - box.top + scroller.scrollTop + Math.min(m.big ? 34 : 30, r.height / 2)
    }
    const c = column.getBoundingClientRect()
    thread.style.left = c.left - box.left - (W < 700 ? 20 : 58) - HALF + "px"
    stir()
  }
  function spy() {
    const line = top + H * 0.42
    let i = 0
    items.forEach((m, k) => {
      if (m.y <= line) i = k
    })
    if (i === now || !items[i]) return
    now = i
    // Read before anything is written, so the page is not laid out twice.
    const on = rail.children[i],
      place = on && rail.scrollHeight > rail.clientHeight ? on.offsetTop - rail.clientHeight / 2 : null
    setText(jumpCount, i + 1 + " / " + items.length)
    setText(jumpName, items[i].title)
    for (const box of [rail, sheet]) [...box.children].forEach((b, k) => b.setAttribute("aria-current", String(k === i)))
    if (place != null) rail.scrollTo({ top: place, behavior: "smooth" })
  }
  function queue() {
    if (!raf && !host.hidden && !document.hidden) raf = requestAnimationFrame(paint)
  }
  // The colors along a stretch: bright as far as it has been read, faint after that.
  function tintsOf(i, y0, y1, read) {
    const had = tints[i]
    if (had && had.y0 === y0 && had.y1 === y1 && had.light === light) return had
    const ca = colorOf(marks[i]),
      cb = colorOf(marks[i + 1]),
      size = y1 - y0
    const tint = (alpha) => {
      const f = g.createLinearGradient(0, y0, 0, y1)
      const stop = (u) => {
        const yy = y0 + size * u,
          v = yy < read ? 1 : bound(1 - (yy - read) / (H * 0.16), 0.2, 1)
        return Math.round(alpha * v * 255).toString(16).padStart(2, "0")
      }
      f.addColorStop(0, ca + stop(0))
      const mid = bound((read - y0) / size, 0.02, 0.96)
      f.addColorStop(mid, (mid < 0.5 ? ca : cb) + stop(mid))
      f.addColorStop(Math.min(0.98, mid + (H * 0.16) / size), (mid < 0.5 ? ca : cb) + stop(Math.min(1, mid + (H * 0.16) / size)))
      f.addColorStop(1, cb + stop(1))
      return f
    }
    return (tints[i] = { y0, y1, light, soft: tint(0.07), firm: tint(0.62) })
  }
  const colorOf = (m) => (light ? lineColor(m, true) : tones[m.branch] || tones.null)
  function paint(t) {
    raf = 0
    if (host.hidden || !W || !g || document.hidden) return
    // The threads sway and a light goes down them for as long as the page is open.
    const alive = motion && !reducedMotion.matches
    if (!moved && !time.due(t)) return alive ? queue() : undefined
    time.beat(t, !alive)
    if (moved) {
      top = scroller.scrollTop
      spy()
      moved = false
    }
    const gx = HALF,
      narrow = W < 700,
      wide = narrow ? 9 : 25,
      strands = narrow ? 9 : 16,
      read = H * 0.6,
      sway = time.t * 0.35
    // The light takes about twenty seconds from the top of the page to the bottom.
    const way = time.turns(0.05),
      ly = way * (H + 60) - 30
    let lamp = null
    g.clearRect(0, 0, HALF * 2, H)
    g.save()
    if (!light) g.globalCompositeOperation = "lighter"
    for (let i = 0; i < marks.length - 1; i++) {
      const y0 = marks[i].y - top,
        y1 = marks[i + 1].y - top
      if (y1 < -30 || y0 > H + 30) continue
      if (ly >= y0 && ly < y1) lamp = ly - y0 < y1 - ly ? marks[i] : marks[i + 1]
      const size = y1 - y0,
        swell = Math.min(1, size / 420),
        from = Math.max(y0, -20),
        till = Math.min(y1, H + 20),
        { soft, firm } = tintsOf(i, y0, y1, read)
      for (let k = 0; k < strands; k++) {
        const { r, f, p, width } = fibers[k]
        g.beginPath()
        for (let y = from; y < till + 9; y += 9) {
          const yy = Math.min(y, till),
            env = Math.sin(Math.PI * bound((yy - y0) / size, 0, 1)) ** 0.8 * swell
          g.lineTo(gx + env * wide * (r + 0.62 * Math.sin((yy + top) * f + p + sway)), yy)
        }
        if (k % 4 === 0) {
          g.strokeStyle = soft
          g.lineWidth = 9
          g.stroke()
        }
        g.strokeStyle = firm
        g.lineWidth = width
        g.stroke()
      }
    }
    if (lamp && alive) {
      // It comes up at the first mark and dies away at the last, wherever those stand.
      const there = Math.min(1, way * 8, (1 - way) * 8, (ly - marks[0].y + top) / 90, (marks.at(-1).y - top - ly) / 90) * (ly < read ? 1 : bound(1 - (ly - read) / (H * 0.16), 0.3, 1)),
        c = colorOf(lamp)
      shine(g, gx, ly, narrow ? 20 : 40, c, 0.34 * there)
      shine(g, gx, ly, 9, light ? c : "#ffffff", 0.3 * there)
    }
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i],
        y = m.y - top
      if (y < -20 || y > H + 20) continue
      const c = colorOf(m),
        lit = y < read
      shine(g, gx, y, m.big ? 26 : 12, c, (lit ? 0.9 : 0.35) * (0.88 + 0.12 * Math.sin(time.t * 0.8 + i * 1.7)))
      g.globalAlpha = 1
      g.fillStyle = light ? c : lit ? "#fff" : c
      g.beginPath()
      g.arc(gx, y, m.big ? 3.6 : 2, 0, 7)
      g.fill()
      if (m.big) {
        g.strokeStyle = c
        g.lineWidth = 1
        g.beginPath()
        g.arc(gx, y, 8, 0, 7)
        g.stroke()
      }
    }
    g.restore()
    if (alive && marks.length) queue()
  }
  function stir() {
    moved = true
    queue()
  }
  const tones = { ...branchColors, null: "#c3cbd9" }
  // Opening the side panel narrows the page and rewraps the words. The line being read stays put.
  let held = null
  function hold() {
    if (host.hidden || W !== host.clientWidth || H !== host.clientHeight) return
    if (mine >= 0) scroller.style.overflowAnchor = ""
    mine = -1
    const box = scroller.getBoundingClientRect(),
      c = column.getBoundingClientRect(),
      node = document.elementFromPoint(c.left + Math.min(60, c.width / 2), box.top + H * 0.42)
    held = node && node !== column && column.contains(node) && !node.matches("section") ? { node, top: node.getBoundingClientRect().top - box.top } : null
  }
  // The same line in words that survive a rebuild: its chapter or story, and where it stands in it.
  function placeOf() {
    const box = held?.node.isConnected && held.node.closest("[data-at]")
    return box && { at: box.dataset.at, step: box === held.node ? -1 : [...box.querySelectorAll("*")].indexOf(held.node), top: held.top }
  }
  function find(line) {
    const box = line && [...column.querySelectorAll("[data-at]")].find((n) => n.dataset.at === line.at)
    held = box ? { node: box.querySelectorAll("*")[line.step] || box, top: line.top } : null
  }
  // Moves made here are not the reader's, so they do not choose a new line to hold.
  // Until the reader scrolls, that line also stays put while pictures above it load.
  let mine = -1
  function settle() {
    if (!held?.node.isConnected) return
    scroller.style.overflowAnchor = "none"
    scroller.scrollTop += held.node.getBoundingClientRect().top - scroller.getBoundingClientRect().top - held.top
    mine = scroller.scrollTop
  }
  scroller.addEventListener("scroll", () => (Math.abs(scroller.scrollTop - mine) > 1 && hold(), stir()), { passive: true })
  new ResizeObserver(measure).observe(column)
  new ResizeObserver(() => !host.hidden && size()).observe(host)
  document.addEventListener("visibilitychange", queue)
  function size() {
    if (!host.clientWidth) return
    if (W !== host.clientWidth || H !== host.clientHeight) {
      W = host.clientWidth
      H = host.clientHeight
      g = surface2d(thread, HALF * 2, H)
      tints = []
      settle()
    }
    measure()
  }
  // The name or link that was pressed to leave the page stays where it is while the words
  // around it rewrap, and gets the keyboard back on return.
  let left = null,
    open = false
  column.addEventListener(
    "click",
    (e) => {
      left = e.target.closest("button")
      if (left) held = { node: left, top: left.getBoundingClientRect().top - scroller.getBoundingClientRect().top }
      mine = scroller.scrollTop
    },
    true,
  )
  return {
    update(state) {
      light = state.light
      motion = state.motion
      if (host.hidden) {
        cancelAnimationFrame(raf)
        raf = 0
        sheetOpen(false)
        return
      }
      const key = state.filter
      if (key !== stamp) {
        // A group starts at its first chapter. Going back to everyone keeps the place.
        const line = stamp && !state.narrowed ? placeOf() : null
        stamp = key
        keep = state.members
        narrowed = state.narrowed
        build()
        find(line)
        if (held) settle()
        else scroller.scrollTop = 0
      }
      size()
      stir()
      if (open && !state.details && left?.isConnected && (document.activeElement === document.body || !document.activeElement)) left.focus({ preventScroll: true })
      open = !!state.details
    },
    // For the trail in context.js. The line that was pressed or read says more than a distance
    // from the top, which changes when the window, the side panel or the group does.
    where: () => ({ top: scroller.scrollTop, line: placeOf() || null }),
    place(spot) {
      find(spot.line)
      if (held) settle()
      else scroller.scrollTop = spot.top
      stir()
    },
    toYear(year) {
      const near = marks.filter((m) => m.year).sort((a, b) => Math.abs(a.year - year) - Math.abs(b.year - year))[0]
      if (near) to(near.node, H * 0.36, true)
    },
    escape() {
      if (sheet.hidden) return false
      sheetOpen(false)
      return true
    },
    closeSheet: (target) => !sheet.hidden && !sheet.contains(target) && !jump.contains(target) && sheetOpen(false),
  }
}
