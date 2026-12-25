// The reading view: a cover with the signatures of the four lines, the contents, the chapters and the
// short stories, on one long page. A thread of light runs beside the words, takes the colour of the
// family line each chapter belongs to, and brightens as far as you have read.
import { el, button, lineColor, seed, bound, reducedMotion, setText, surface2d } from "./shared.js"
import { clock, shine } from "./pulse.js"
import { EVIDENCE } from "./data.js"
import { branchColors } from "./settings.js"
import { LINKS } from "./links.js"
import { src, small, strips, shapes, kindLabel } from "./covers.js"
import { cutOut, contents, columnsFor, flight, placeIn } from "./cuts.js"
import { mountHands, handOf, said } from "./hands.js"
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
const century = (d) => (d.year ? Math.floor(d.year / 100) * 100 : 0)
export function mountStory(host, model, { onPerson, onRecord, onMap, onPeople, onLine, onHere }) {
  const thread = el(host, "canvas", "st-thread")
  thread.setAttribute("aria-hidden", "true")
  const scroller = el(host, "div", "st-scroll")
  scroller.tabIndex = -1
  // The cover and the contents have the whole width. The column of words begins after them.
  const book = el(scroller, "div", "st-book")
  const front = el(book, "div", "st-front")
  const layout = el(book, "div", "st-layout")
  const column = el(layout, "div", "st-column")
  const bar = el(host, "div", "st-bar")
  const home = button(bar, "st-home", "Contents", () => toContents(), "Contents")
  const jump = button(bar, "st-jump", "Choose a chapter", () => sheetOpen(sheet.hidden))
  const jumpCount = el(jump, "span", "st-jump-n")
  const jumpName = el(jump, "span", "st-jump-name")
  jump.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>')
  const back = button(bar, "st-back", "Back to where you were", () => comeBack())
  back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7 4 12l5 5M4.5 12H14a6 6 0 0 1 6 6"/></svg>'
  const backName = el(back, "span", "")
  back.hidden = true
  const sheet = el(host, "div", "st-sheet")
  sheet.hidden = true
  let light = false,
    motion = true,
    marks = [], // the headings and the short stories beside the thread, and where each stands
    items = [], // what the list of chapters offers
    entries = [], // the chapters in the contents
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
    narrowed = false, // a group or a line is chosen
    only = null, // one person, whose short stories are the only ones shown
    chosen = null, // the person selected in the rest of the app
    columns = 0, // how the contents are laid out now
    came = null, // where the reader was before the last jump, and what that place is called
    wanted = "", // the part of the page to stand at after it has been built again
    told = "" // what was last reported to onHere
  const time = clock(),
    hands = mountHands(scroller)
  // The strand has a canvas of its own in the margin, so nothing is drawn behind the words. In the
  // contents it is four threads, one for each line, and they come together at the first chapter.
  const HALF = 48
  let lane = { x: 0, front: 0, wide: 0 } // where it runs beside the chapters, and in the contents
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
    return p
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
  function person(host, n) {
    const p = model.get(n)
    if (!p) return
    const b = button(host, "st-person", "Open " + p.brief, () => onPerson(n))
    b.dataset.line = p.branch ?? "n"
    if (p.photo) {
      const im = el(b, "img", "")
      im.alt = ""
      im.loading = "lazy"
      im.decoding = "async"
      im.src = small(p.photo)
    }
    const t = el(b, "span", "")
    el(t, "strong", "", p.short)
    el(t, "small", "", p.relation + (p.years ? ", " + p.years : ""))
  }
  // The proportions of a picture are known from content/story.json, or from an earlier visit, so its
  // room is kept before it loads. Without them it gets a sheet of paper's, and is fitted into that.
  const shapeOf = (d, page = 0) => {
    const size = evidenceFor.sizes?.[d.images[page]]
    return shapes.get(d.images[page]) || (size && size[0] / size[1]) || 0
  }
  function figure(host, d, note, page = 0) {
    const box = el(host, "figure", "st-figure"),
      file = d.images[page] || d.images[0]
    if (file) {
      const b = button(box, "st-picture", "Open: " + d.title, () => onRecord(d)),
        a = shapeOf(d, page)
      box.classList.toggle("st-strip", a > 3)
      if (a > 3) strips(b, file, a, 3.6, 4)
      else {
        const im = el(b, "img", "")
        im.alt = (d.kind === "Photo" ? "Photograph: " : "Scan: ") + d.title
        im.loading = "lazy"
        im.decoding = "async"
        im.dataset.file = file
        im.style.setProperty("--a", String(+(a || 0.8).toFixed(4)))
        im.onload = () => shapes.set(file, im.naturalWidth / im.naturalHeight)
        im.src = src(file)
      }
    } else el(box, "blockquote", "st-quote", quoteOf(d, 330)).dataset.long = d.transcript.length < 40 ? "line" : "lines"
    const cap = el(box, "figcaption", "")
    if (note) el(cap, "p", "st-note", note)
    button(cap, "st-open", "Open: " + d.title, () => onRecord(d), d.title + "\u00a0↗")
    el(cap, "small", "", [kindLabel(d), d.year].filter(Boolean).join(", "))
    if (d.doubt) el(cap, "small", "st-doubt", LINKS.possible.label)
    return box
  }
  // Something the family data holds and the chapter does not say, beside the document it stands in.
  function detail(host, d) {
    const r = model.recordById.get(d.cut?.rec || d.rec)
    if ((d.cut || d.rec) && !r) return
    const box = el(host, "div", "st-detail")
    if (d.cut) {
      const b = button(box, "st-cut", "Open the record: " + r.title, () => onRecord(r))
      if (!cutOut(b, model, d.cut)) b.remove()
      box.classList.toggle("st-small", !!d.small)
    }
    if (d.words) el(box, "blockquote", "st-said", "“" + d.words + "”")
    if (d.note) {
      const p = el(box, "p", "st-note", d.note)
      if (d.words) {
        p.append(" ")
        const b = button(p, "st-see", "Open the record: " + r.title, () => onRecord(r))
        b.innerHTML = page
        el(b, "span", "", r.title)
      }
    }
    if (d.text) words(box, d.text, { [d.text]: d })
  }
  // What the sources agree on, that they differ, and one tap away what each of them says.
  function differing(host, x) {
    const box = el(host, "div", "st-differ")
    const list = el(box, "ul", "")
    list.hidden = true
    const b = button(box, "", x.summary + ". " + x.differs + " See each account", () => {
      list.hidden = !list.hidden
      b.setAttribute("aria-expanded", String(!list.hidden))
    })
    b.append(x.summary + " · ")
    el(b, "span", "", x.differs)
    b.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>')
    b.setAttribute("aria-expanded", "false")
    box.prepend(b)
    for (const a of x.accounts) {
      const li = el(list, "li", "", a.says)
      el(li, "span", "st-by", " " + a.by)
      if (a.record) {
        li.append(" ")
        const o = button(li, "st-see", "Open the record: " + a.record.title, () => onRecord(a.record))
        o.innerHTML = page
        el(o, "span", "", kindLabel(a.record) + (a.record.year ? ", " + a.record.year : ""))
      }
    }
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
  const heldBy = (c) => evidenceFor.chapters?.[c.key] || {}
  // Who is in the names "back" and "front" of a group picture, over and under the people themselves.
  function plate(host, d, names) {
    const box = figure(el(host, "div", "st-plate"), d),
      row = (list) => {
        const line = el(box, "p", "st-row")
        for (const [name, x] of list || []) el(line, "span", "", name).style.left = x * 100 + "%"
        return line
      }
    box.prepend(row(names.back))
    box.querySelector(".st-picture").after(row(names.front))
  }
  function chapter(c) {
    const held = heldBy(c),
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
    let shown = pick ? model.recordById.get(pick.rec) : c.record
    if (!shown) {
      const p = c.people.map((n) => model.get(n)).find((p) => p?.photo)
      shown = (p && model.records[p.raw.photo.r]) || null
    }
    // A record with neither a picture nor words of its own has nothing to show here. The sentences
    // lead to it.
    if (shown && !shown.images.length && !shown.transcript) shown = null
    const at = pick?.page || 0,
      a = shown?.images.length ? shapeOf(shown, at) || 0.8 : 0,
      whole = held.names && shown && shown === c.record
    if (whole) plate(s, shown, held.names)
    const body = el(s, "div", "st-body")
    body.classList.add(whole || !shown ? "st-alone" : a > 2.15 ? "st-broad" : "st-beside")
    // Nothing to look at: the first words are set large.
    body.classList.toggle("st-type", !shown && !c.bars)
    const copy = el(body, "div", "st-copy")
    const cited = new Set(Object.values(held.claims || {}).flatMap((x) => (x.see || []).map(([id]) => id)))
    let differ = (c.focus && model.everyAccount?.(c.focus)) || []
    differ = differ.filter((x) => x.accounts.some((k) => k.record && cited.has(k.record.id)))
    c.text.forEach((t) => {
      const p = words(copy, t, held.claims),
        plain = t.replace(/\[\d+\|(.*?)\]/g, "$1"),
        holds = (says) => plain.includes(model.view.tell(says))
      for (const x of differ) {
        const ids = x.accounts.map((k) => k.record?.id)
        if (Object.entries(held.claims || {}).some(([says, k]) => holds(says) && k.see?.some(([id]) => ids.includes(id)))) {
          differing(copy, x)
          differ = differ.filter((o) => o !== x)
        }
      }
      for (const d of held.details || []) if (holds(d.after)) detail(copy, d)
      return p
    })
    if (c.bars) {
      evidence(copy)
      key(copy)
    }
    const trip = c.focus && model.journeys.find((j) => j.ocean && j.people.includes(c.focus))
    if (trip) {
      const box = el(copy, "div", "vx-links")
      button(box, "vx-jump", "See the journey on the map", () => onMap(trip), trip.as(c.focus).from.label + " → " + trip.as(c.focus).to.label + "  ↗")
    }
    const cast = ofView(c.people)
    if (cast.length) {
      const row = el(copy, "div", "st-people")
      cast.slice(0, 6).forEach((n) => person(row, n))
    }
    if (shown && !whole) {
      const f = figure(body, shown, captionOf(pick?.caption, c.year, shown.year), at)
      if (a > 2.15) body.prepend(f)
    }
    marks.push({ node: h, branch: c.branch, big: true })
    items.push({ node: h, branch: c.branch, title: c.title, when: c.when, part: s })
  }
  // The first page: the title, the opening words, and the four lines, each with a signature.
  function cover(c) {
    const s = el(front, "section", "st-cover")
    s.dataset.at = "c" + c.key
    s.dataset.line = "n"
    const copy = el(s, "div", "st-copy")
    const eye = el(copy, "div", "vx-eye")
    el(eye, "span", "", c.when)
    const h = el(copy, "h2", "", c.title)
    h.tabIndex = -1
    c.text.forEach((t) => words(copy, t, heldBy(c).claims))
    const box = families(s)
    if (box.querySelector(".st-hand") && said.title) {
      const note = el(box, "div", "st-signed")
      el(note, "p", "", said.title)
      el(note, "p", "", said.says)
    }
    items.push({ node: h, branch: null, title: c.title, when: c.when, part: s })
  }
  function families(host) {
    const box = el(host, "div", "st-families")
    if (!model.view.plain && !model.view.same) el(box, "p", "st-counted", "The lines you come down from:")
    model.families.forEach((f, i) => {
      const head = model.view.heads[i]
      if (!head) return
      const line = [...model.people.values()].filter((p) => p.branch === i),
        born = line.map((p) => p.born).filter(Boolean),
        total = model.tally(line.map((p) => p.n)).total,
        row = el(box, "div", "st-line"),
        hand = handOf(model, i)
      row.dataset.line = i
      const b = button(row, "st-family", "Open " + model.get(head)?.brief, () => onPerson(head))
      el(b, "strong", "", f)
      el(b, "small", "", total + " people")
      if (born.length) el(b, "small", "", "Back to " + Math.min(...born))
      if (!hand) return
      const by = hand.person,
        ink = button(row, "st-hand", "The signature of " + by.brief + ". " + [hand.trade, hand.place].filter(Boolean).join(", ") + ". Open the record: " + hand.record.title, () => onRecord(hand.record))
      hands.add(ink, hand)
      el(ink, "span", "st-trade", [hand.trade, hand.place].filter(Boolean).join(", "))
    })
    return box
  }
  const preview = (d) => {
    const it = model.eventOf?.(d),
      x = (it && model.accountsOf?.(it)) || d.people.flatMap((n) => model.everyAccount?.(n) || []).find((x) => x.accounts.some((a) => a.record === d))
    return d.doubt ? LINKS.possible.label : x ? x.summary + " · " + x.differs : ""
  }
  function shorts(list, all) {
    const s = el(column, "section", "st-shorts")
    s.dataset.at = "shorts"
    const head = el(s, "header", "")
    const h = el(head, "h2", "", narrowed ? "Stories from these people" : "Short stories")
    h.tabIndex = -1
    el(head, "p", "", list.length + (list.length === 1 ? " story" : " stories") + " from the records, oldest first.")
    narrowing(head, all)
    marks.push({ node: h, branch: null, big: true })
    items.push({ node: h, branch: null, title: "Short stories", when: list[0]?.year ? "From " + list[0].year : "", part: s })
    const ages = [...new Set(list.map(century))]
    for (const age of ages) {
      const these = list.filter((d) => century(d) === age),
        part = el(s, "section", "st-age"),
        name = age ? age + "s" : "Undated",
        // Each heading stands beside the others, and stays in view while its stories are read.
        line = el(part, "div", "st-ages")
      part.dataset.at = "y" + age
      part.setAttribute("aria-label", name)
      for (const a of ages) {
        const word = a ? a + "s" : "Undated"
        if (a === age) {
          const here = el(line, "h3", "st-period", word)
          el(here, "small", "", " " + these.length + (these.length === 1 ? " story" : " stories"))
        } else button(line, "st-period", "Go to the " + word, () => leap(column.querySelector('[data-at="y' + a + '"]'), 0), word)
      }
      these.forEach((d) => story(part, d))
    }
  }
  function story(host, d) {
    const it = el(host, "article", "st-item")
    it.dataset.at = "r" + d.id
    it.dataset.line = d.doubt ? "n" : (d.branch ?? "n")
    const b = button(it, "st-read", "Read: " + d.title, () => onRecord(d))
    el(b, "span", "st-year", d.year ? String(d.year) : "")
    const t = el(b, "span", "st-item-text")
    el(t, "strong", "", d.title)
    el(t, "span", "", quoteOf({ transcript: d.says }, 190))
    const said = preview(d)
    if (said) el(t, "em", "", said)
    if (d.images.length) {
      const im = el(b, "img", "")
      im.loading = "lazy"
      im.decoding = "async"
      im.alt = ""
      im.src = small(d.images[0])
    }
    const about = ofView(d.people),
      who = model.get(about.includes(d.personId) ? d.personId : about[0])
    if (who) {
      button(it, "st-who", "Open " + who.brief, () => onPerson(who.n), who.brief)
      if (about.length > 1) el(it, "small", "st-more", "and " + (about.length - 1) + " more")
    }
    marks.push({ node: it, branch: d.doubt ? null : d.branch, big: false, year: d.year })
  }
  // The family is the filter of the whole app. The person is whoever is selected in it.
  function narrowing(host, all) {
    const box = el(host, "div", "st-narrow")
    box.setAttribute("role", "group")
    box.setAttribute("aria-label", "Whose short stories")
    const pick = (words, label, on, act, line) => {
      const b = button(box, "", label, act, words)
      b.setAttribute("aria-pressed", String(on))
      if (line != null) b.dataset.line = line
      return b
    }
    const free = filter.branch == null && !only
    pick("Everyone", "Show everyone's stories", free, () => {
      if (free) return
      only = null
      wanted = "shorts"
      if (filter.branch != null) onLine(filter.branch)
      else rebuild()
    })
    model.families.forEach((f, i) => {
      if (!f) return
      pick(f, "Show only the " + f + " line", filter.branch === i, () => {
        only = null
        wanted = "shorts"
        onLine(i)
      }, i)
    })
    for (const n of new Set([only, chosen])) {
      const one = n && model.get(n),
        theirs = one ? all.filter((d) => holdsPerson(d, n)).length : 0
      if (!theirs) continue
      const b = pick(one.brief, "Show only stories about " + one.brief + ", " + theirs, only === n, () => {
        only = only === n ? null : n
        wanted = "shorts"
        rebuild()
      }, one.branch ?? "n")
      el(b, "small", "", " " + theirs)
    }
  }
  function renarrow() {
    const old = column.querySelector(".st-narrow"),
      host = old?.parentElement
    if (!old) return
    old.remove()
    narrowing(host, listed)
  }
  const holdsPerson = (d, n) => d.people.some((k) => model.placesOf(n).includes(k))
  // A group or a line names only its own people.
  const ofView = (ids) => (narrowed ? ids.filter((n) => keep.has(n)) : ids)
  const namesIn = (c) => {
    // As the chapter calls them, when it gives the whole name.
    const called = new Map(c.text.flatMap((t) => [...t.matchAll(/\[(\d+)\|(.*?)\]/g)].map((m) => [+m[1], m[2]])).filter((x) => x[1].includes(" ")))
    const names = [...new Set(ofView(c.people).map((n) => called.get(n) || model.get(n)?.short).filter(Boolean))]
    return names.slice(0, 3).join(", ") + (names.length > 3 ? " and " + (names.length - 3) + " more" : "")
  }
  function build() {
    hands.clear()
    front.replaceChildren()
    column.replaceChildren()
    marks = []
    items = []
    entries = []
    tints = []
    const inGroup = (ids) => !keep || ids.some((n) => keep.has(n))
    const all = model.chapters.filter((c) => !keep || (!narrowed && !c.people.length) || inGroup([...c.people, ...(c.record?.people || [])]))
    const open = all[0]?.i === 0 && !all[0].people.length ? all[0] : null,
      chapters = open ? all.slice(1) : all
    listed = model.stories.filter((d) => inGroup(d.people))
    if (open) cover(open)
    if (chapters.length > 1) layContents(chapters)
    chapters.forEach(chapter)
    if (only && !listed.some((d) => holdsPerson(d, only))) only = null
    const list = only ? listed.filter((d) => holdsPerson(d, only)) : listed
    if (list.length) shorts(list, listed)
    if (!marks.length) el(column, "p", "st-none", "No stories have been written for these people yet.")
    home.hidden = !entries.length
    sheet.replaceChildren()
    if (entries.length) button(sheet, "st-first", "Contents", () => (sheetOpen(false), toContents()), "Contents")
    items.forEach((m, i) => {
      const b = button(sheet, "", (m.when ? m.when + ": " : "") + m.title, () => {
        sheetOpen(false)
        leap(m.node, 70)
      })
      b.dataset.line = m.branch ?? "n"
      el(b, "span", "", m.title)
      if (m.when) el(b, "small", "", m.when)
      m.entry = b
    })
    jump.hidden = items.length < 2
    now = -2
  }
  function layContents(chapters) {
    front.querySelector(".tc")?.remove()
    columns = columnsFor(host.clientWidth)
    const list = contents(front, model, chapters, heldBy, { width: host.clientWidth, namesIn, onOpen: (c, b) => openChapter(c, b) })
    entries = [...list.querySelectorAll(".tc-item")]
    key(list)
    // The width has changed, and the same chapters are set in as many columns as there is room for.
    relay = () => {
      const line = placeOf()
      layContents(chapters)
      find(line)
    }
  }
  let relay = () => {}
  // Built again for a reason of its own, with the reader kept where they were.
  function rebuild() {
    const line = wanted ? null : placeOf()
    build()
    find(line)
    arrive()
    settle()
    measure()
  }
  function arrive() {
    if (wanted) {
      const part = column.querySelector('[data-at="' + wanted + '"]')
      if (part) held = { node: part.querySelector("h2") || part, top: 70 }
      wanted = ""
    }
  }
  function sheetOpen(on) {
    sheet.hidden = !on
    jump.setAttribute("aria-expanded", String(on))
    if (on) (sheet.querySelector('[aria-current="true"]') || sheet.firstChild)?.scrollIntoView({ block: "center" })
  }
  const calm = () => reducedMotion.matches || !motion
  function to(node, above = 90, quick) {
    const y = node.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - above
    scroller.scrollTo({ top: y, behavior: quick || calm() ? "auto" : "smooth" })
  }

  // ---------- jumps, and the way back from them ----------
  // What the place on screen is called, for the button that leads back to it.
  function nameHere() {
    const at = placeOf()?.at || ""
    if (at === "contents" || at[0] === "t") return "Contents"
    if (at[0] === "r") {
      const d = model.recordById.get(at.slice(1))
      return [d?.year, d?.title].filter(Boolean).join(", ")
    }
    return items[now]?.title || (entries.length ? "Contents" : "")
  }
  // The line being read, and not the button that was pressed, is where the reader was.
  function remember() {
    hold(true)
    const line = placeOf()
    came = line && { line, name: nameHere() }
  }
  function showBack() {
    back.hidden = !came?.name
    if (back.hidden) return
    setText(backName, came.name)
    back.setAttribute("aria-label", "Back to where you were: " + came.name)
  }
  let landing = null
  // A short way is scrolled. A long one is a turn of the page, so nothing on the way has to load.
  function leap(node, above, { focus = true, forget = false } = {}) {
    if (!node) return
    if (forget) came = null
    else remember()
    showBack()
    landing?.()
    const far = Math.abs(node.getBoundingClientRect().top - scroller.getBoundingClientRect().top - above) > H * 2.2
    if (!far || calm()) to(node, above)
    else {
      to(node, above, true)
      scroller.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" })
    }
    held = null
    const name = node.matches("h2") ? node : node.querySelector("h2, h3, .st-read")
    if (focus && name) {
      if (name.tabIndex < 0 || name.matches("h3")) name.tabIndex = -1
      name.focus({ preventScroll: true })
    }
    stir()
  }
  function comeBack() {
    const { line } = came || {}
    came = null
    showBack()
    if (!line) return
    landing?.()
    find(line)
    if (!held) return
    const { node, top: from } = held,
      far = Math.abs(node.getBoundingClientRect().top - scroller.getBoundingClientRect().top - from) > H * 2.2
    if (far || calm()) {
      settle()
      if (!calm()) scroller.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" })
    } else to(node, from)
    ;(node.matches("button") ? node : node.closest(".st-item")?.firstChild)?.focus({ preventScroll: true })
    stir()
  }
  let shelf = null // where the contents were left
  function toContents() {
    const list = front.querySelector(".tc")
    if (!list) return
    const spot = shelf
    remember()
    showBack()
    landing?.()
    find(spot)
    if (held) settle()
    else to(list, 20, true)
    if (!calm()) scroller.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" })
    ;(held?.node.closest(".tc-item") || list.querySelector("h2")).focus({ preventScroll: true })
    stir()
  }
  // The piece that was pressed travels to its own place on the page it was cut from.
  function openChapter(c, b) {
    const it = items.find((m) => m.part.dataset.at === "c" + c.key),
      cut = b.querySelector(".ct")
    if (!it) return
    held = { node: b, top: b.getBoundingClientRect().top - scroller.getBoundingClientRect().top }
    shelf = placeOf()
    if (!cut || calm()) return leap(it.node, 70)
    const from = cut.getBoundingClientRect(),
      piece = flight(host, cut, from)
    came = { line: shelf, name: "Contents" }
    showBack()
    to(it.node, 70, true)
    held = null
    it.node.focus({ preventScroll: true })
    const there = placeIn(it.part, cut),
      fade = scroller.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], { duration: 560, easing: "ease-out" })
    let over = false
    const done = () => {
      if (over) return
      over = true
      fade.finish()
      piece.gone()
      for (const k of ["wheel", "pointerdown", "keydown"]) removeEventListener(k, done, true)
      landing = null
    }
    landing = done
    for (const k of ["wheel", "pointerdown", "keydown"]) addEventListener(k, done, { capture: true, passive: true })
    piece.to(there, 560).then(done)
    stir()
  }
  function measure() {
    if (host.hidden) return
    if (mine >= 0) settle()
    const box = scroller.getBoundingClientRect()
    for (const m of marks) {
      const r = m.node.getBoundingClientRect()
      m.y = r.top - box.top + scroller.scrollTop + Math.min(m.big ? 34 : 30, r.height / 2)
    }
    for (const m of items) m.y = m.node.getBoundingClientRect().top - box.top + scroller.scrollTop
    const c = column.getBoundingClientRect(),
      start = entries.length ? front.querySelector(".tc").getBoundingClientRect().top - box.top + scroller.scrollTop : -1
    frontAt = { contents: start, end: c.top - box.top + scroller.scrollTop }
    const x = c.left - box.left - (W < 700 ? 20 : 58),
      wide = Math.ceil(x + HALF)
    if (wide !== lane.wide) {
      thread.style.width = wide + "px"
      g = surface2d(thread, wide, H)
      tints = []
    }
    lane = { x, wide, front: Math.max(8, (c.left - box.left - parseFloat(getComputedStyle(layout).paddingLeft)) * 0.42) }
    stir()
  }
  let frontAt = { contents: -1, end: 0 }
  // What is being read: a chapter by its place in the list, or -1 in the contents.
  function spy() {
    const line = top + H * 0.42
    let i = 0
    items.forEach((m, k) => {
      if (m.y <= line) i = k
    })
    const shelfOpen = frontAt.contents >= 0 && line >= frontAt.contents && line < frontAt.end
    if (shelfOpen) i = -1
    if (i === now || !(items[i] || i === -1)) return report()
    now = i
    report()
    setText(jumpCount, i < 0 ? "" : i + 1 + " / " + items.length)
    setText(jumpName, i < 0 ? "Chapters" : items[i].title)
    jump.setAttribute("aria-label", "Choose a chapter. " + (i < 0 ? "Contents" : items[i].title))
    home.setAttribute("aria-current", String(i < 0))
    items.forEach((m, k) => m.entry.setAttribute("aria-current", String(k === i)))
  }
  // The period of what is being read, for the date at the foot of the page.
  const here = () => {
    const it = items[now]
    if (!it) return ""
    if (it !== items.at(-1) || !it.part.matches(".st-shorts")) return it.when
    const line = top + H * 0.42
    return String(marks.findLast((m) => m.year && m.y <= line)?.year || "")
  }
  function report() {
    if (!onHere) return
    const word = here()
    if (word !== told) onHere((told = word))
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
    const gx = lane.x,
      narrow = W < 700,
      wide = narrow ? 9 : 25,
      strands = narrow ? 9 : 16,
      read = H * 0.6,
      sway = time.t * 0.35
    // The light takes about twenty seconds from the top of the page to the bottom.
    const way = time.turns(0.05),
      ly = way * (H + 60) - 30
    let lamp = null
    g.clearRect(0, 0, lane.wide, H)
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
    const top0 = frontAt.contents - top,
      end0 = marks.length ? marks[0].y - top : 0
    if (entries.length && end0 > -20 && top0 < H) {
      const bend = Math.min(420, H * 0.55)
      for (let k = 0; k < 8; k++) {
        const { f, p, width } = fibers[k],
          line = k % 4
        g.beginPath()
        for (let y = Math.max(top0, -20), till = Math.min(end0, H + 20); y < till + 11; y += 11) {
          const yy = Math.min(y, till),
            u = bound((yy - end0 + bend) / bend, 0, 1),
            near = u * u * (3 - 2 * u),
            away = (line - 1.5) * (narrow ? 2.6 : 7) + (narrow ? 1.6 : 4.5) * Math.sin((yy + top) * f * 0.7 + p + sway)
          g.lineTo(lane.front + (gx - lane.front) * near + away * (1 - near), yy)
        }
        // They come up out of nothing below the cover.
        const fade = g.createLinearGradient(0, top0, 0, top0 + 260),
          c = light ? lineColor({ branch: line }, true) : tones[line]
        fade.addColorStop(0, c + "00")
        fade.addColorStop(1, c + (light ? "b0" : "8c"))
        g.strokeStyle = fade
        g.lineWidth = 0.5 + width * 0.7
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
  let held = null,
    resting = 0
  // Finding the line under the eye takes a millisecond, so it waits until the page comes to rest.
  function scrolled() {
    if (Math.abs(scroller.scrollTop - mine) > 1) {
      if (mine >= 0) scroller.style.overflowAnchor = ""
      mine = -1
      held = null
      clearTimeout(resting)
      resting = setTimeout(() => !held && hold(), 90)
    }
    stir()
  }
  function hold(anyway) {
    if (!anyway && (host.hidden || W !== host.clientWidth || H !== scroller.clientHeight)) return
    if (mine >= 0) scroller.style.overflowAnchor = ""
    mine = -1
    const box = scroller.getBoundingClientRect(),
      c = column.getBoundingClientRect(),
      y = box.top + H * 0.42
    let node = null
    if (c.top <= y) {
      node = document.elementFromPoint(c.left + Math.min(60, c.width / 2), y)
      if (!node || node === column || !column.contains(node) || node.matches("section")) node = null
    } else {
      // In the contents the reader is at a row. Its first chapter stands for it.
      node = entries.find((n) => n.getBoundingClientRect().bottom > y) || null
      if (!node || node.getBoundingClientRect().top > box.bottom) node = front.querySelector(".st-cover h2")
    }
    held = node ? { node, top: node.getBoundingClientRect().top - box.top } : null
  }
  // The same line in words that survive a rebuild: its chapter or story, and where it stands in it.
  function placeOf() {
    if (!held && !host.hidden) hold(true)
    const box = held?.node.isConnected && held.node.closest("[data-at]")
    return box && { at: box.dataset.at, step: box === held.node ? -1 : [...box.querySelectorAll("*")].indexOf(held.node), top: held.top }
  }
  function find(line) {
    const box = line && [...book.querySelectorAll("[data-at]")].find((n) => n.dataset.at === line.at)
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
  scroller.addEventListener("scroll", scrolled, { passive: true })
  new ResizeObserver(measure).observe(book)
  new ResizeObserver(() => !host.hidden && size()).observe(host)
  document.addEventListener("visibilitychange", queue)
  function size() {
    if (!host.clientWidth) return
    if (W !== host.clientWidth || H !== scroller.clientHeight) {
      W = host.clientWidth
      H = scroller.clientHeight
      lane.wide = 0
      hands.again()
      if (entries.length && columns !== columnsFor(W)) relay()
      settle()
    }
    measure()
  }
  // The name or link that was pressed to leave the page stays where it is while the words
  // around it rewrap, and gets the keyboard back on return.
  let left = null,
    open = false,
    filter = { branch: null }
  book.addEventListener(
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
        hands.stop()
        landing?.()
        sheetOpen(false)
        return
      }
      hands.update(state)
      filter = { branch: state.branch ?? null }
      const one = state.touched && state.id > 0 ? state.id : null
      // Someone who has just been selected can be offered in Short stories. Nothing above changes.
      const offer = one !== chosen && stamp
      chosen = one
      const key = state.filter
      if (key === stamp && offer) renarrow()
      if (key !== stamp) {
        // A group starts at its first chapter. Going back to everyone keeps the place.
        const line = stamp && !state.narrowed ? placeOf() : null
        stamp = key
        keep = state.members
        narrowed = state.narrowed
        build()
        find(line)
        arrive()
        came = null
        showBack()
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
    where: () => ({ top: scroller.scrollTop, line: placeOf() || null, came, only }),
    here,
    place(spot) {
      came = spot.came || null
      showBack()
      if ((spot.only || null) !== only) {
        only = spot.only || null
        build()
      }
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
