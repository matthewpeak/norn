// Pieces cut from scans and photographs, so that the telling words can be read, and the contents of
// Story, which are made of them. Which piece, and why that one, is in content/story.json. A piece is
// the scan itself behind a window: nothing is redrawn, and its room is known before it has loaded.
import { el, button } from "./shared.js"
import { src } from "./covers.js"

const percent = (v) => +(v * 100).toFixed(3) + "%"
// The window onto the picture: its proportions, and how large and how far along the picture lies in it.
function windowOf([l, t, r, b], [w, h], end = "") {
  return {
    ["--a" + end]: +((w * (r - l)) / (h * (b - t))).toFixed(4),
    ["--iw" + end]: percent(1 / (r - l)),
    ["--ih" + end]: percent(1 / (b - t)),
    ["--ix" + end]: percent(-l / (r - l)),
    ["--iy" + end]: percent(-t / (b - t)),
  }
}
export const aspectOf = (c) => (c.size[0] * (c.box[2] - c.box[0])) / (c.size[1] * (c.box[3] - c.box[1]))
// Gives null when the record or its picture is no longer there.
export function cutOut(host, model, c, near) {
  const r = c && model.recordById.get(c.rec),
    file = r?.images[c.page || 0]
  if (!file) return null
  const box = el(host, "span", near ? "ct ct-near" : "ct"),
    im = el(box, "img", "")
  for (const [k, v] of Object.entries({ ...windowOf(c.box, c.size), ...(c.tight ? windowOf(c.tight, c.size, "2") : {}) })) box.style.setProperty(k, v)
  im.alt = c.reads ? "Cut from the " + (r.kind === "Photo" ? "photograph" : "scan") + ": " + c.reads : r.title
  im.decoding = "async"
  im.loading = "lazy"
  im.draggable = false
  // A picture that has been replaced by one of another shape would show the wrong place.
  im.onload = () => Math.abs((im.naturalWidth / im.naturalHeight) * (c.size[1] / c.size[0]) - 1) > 0.02 && box.classList.add("ct-off")
  im.src = src(file)
  box.dataset.file = file
  box.cut = c
  return box
}

// ---------- the contents ----------
// What a chapter shows when nobody has chosen a piece for it: its picture, else its title alone.
function usual(c, pick) {
  const r = pick ? pick.rec : c.record
  return { wide: r?.images?.length ? 4 : 5 }
}
// Chapters keep their order and share out the twelve columns of a row as they need them. On a page
// for two, such as an iPad held upright, none is narrower than nearly half.
const COLUMNS = 12
function rowsOf(list, two) {
  const rows = []
  let row = null
  for (const it of list) {
    const wide = Math.min(COLUMNS, two ? Math.max(5.4, it.view.wide) : it.view.wide)
    if (!row || row.sum + wide > COLUMNS + (two ? 1.5 : 0.6)) rows.push((row = { sum: 0, items: [] }))
    row.items.push({ ...it, wide })
    row.sum += wide
  }
  return rows
}
// How many chapters stand side by side at most.
export const columnsFor = (width) => (width < 640 ? 1 : width < 1000 ? 2 : 3)
export function contents(host, model, chapters, held, { width, onOpen, namesIn }) {
  const section = el(host, "section", "tc"),
    columns = columnsFor(width),
    list = chapters.map((c) => ({ c, view: held(c).cover || usual(c, held(c).picture) }))
  section.setAttribute("aria-label", "Contents")
  section.dataset.at = "contents"
  section.dataset.columns = columns
  const head = el(section, "h2", "tc-head", "Contents")
  head.tabIndex = -1
  for (const row of columns === 1 ? list.map((it) => ({ sum: 1, items: [{ ...it, wide: it.view.wide }] })) : rowsOf(list, columns === 2)) {
    const line = el(section, "div", "tc-row"),
      whole = row.sum < COLUMNS * 0.66 ? COLUMNS : row.sum
    if (columns > 1) line.style.gridTemplateColumns = row.items.map((it) => "minmax(0, " + it.wide + "fr)").join(" ") + (whole > row.sum ? " " + (whole - row.sum) + "fr" : "")
    for (const { c, view, wide } of row.items) entry(line, c, view, wide, columns === 1 || (width * wide) / whole < 460)
  }
  // near: there is only room for the closer cut.
  function entry(line, c, view, wide, near) {
    // One of the chapter's own sentences, the first when no other was chosen.
    const plain = c.text.map((t) => t.replace(/\[\d+\|(.*?)\]/g, "$1")).join(" "),
      wanted = view.opening && model.view.tell(view.opening),
      opening = wanted && plain.includes(wanted) ? wanted : first(plain),
      b = button(line, "tc-item", [c.title, c.when, opening].filter(Boolean).join(". "), () => onOpen(c, b))
    b.dataset.at = "t" + c.key
    b.dataset.line = c.branch ?? "n"
    b.dataset.size = wide >= 7 ? "l" : wide >= 5 ? "m" : "s"
    const top = el(b, "span", "tc-top")
    let shape = "type"
    if (view.cut) {
      const one = cutOut(top, model, view.cut, near),
        two = one && view.pair && cutOut(top, model, view.pair, near)
      if (one) shape = aspectOf(view.cut) < 1.15 && !two ? "tall" : "flat"
      if (two) top.classList.add(aspectOf(view.pair) < 1.3 ? "tc-pair" : "tc-stack")
      b.dataset.photo = +(model.recordById.get(view.cut.rec)?.kind === "Photo")
    }
    if (shape === "type" && view.words) {
      const q = el(top, "span", "tc-words", view.words)
      q.dataset.long = view.words.length < 16 ? "word" : view.words.length < 45 ? "line" : "lines"
      if (view.by) el(top, "span", "tc-by", view.by)
    } else if (shape === "type") b.classList.add("tc-bare")
    b.dataset.shape = shape
    const text = el(b, "span", "tc-text")
    el(text, "span", "tc-when", c.when)
    el(text, "span", "tc-title", c.title)
    el(text, "span", "tc-open", opening)
    const names = namesIn(c)
    if (names) el(text, "span", "tc-who", names)
  }
  return section
}
// "Dr. Marsh" and "p. 12" do not end a sentence, and neither does an initial.
function first(text) {
  for (const m of text.matchAll(/[.?!]["”’]?(?=\s+[“"A-Z]|$)/g)) {
    const end = m.index + m[0].length
    if (!/(?:^|\s)(?:\p{Lu}|Dr|Mr|Mrs|St|Jr|Sr|Co|No|Capt|Col|p|pp)\.$/u.test(text.slice(0, end))) return text.slice(0, end)
  }
  return text
}

// ---------- from the contents to the page it was cut from ----------
// The piece that was pressed goes to its own place in the chapter, where the rest of the sheet is.
// Which part of the picture a window shows now: the closer cut has other proportions.
function partOf(ct) {
  const { box, tight, size } = ct.cut,
    a = ct.offsetWidth / ct.offsetHeight,
    far = (b) => Math.abs((size[0] * (b[2] - b[0])) / (size[1] * (b[3] - b[1])) - a)
  return tight && far(tight) < far(box) ? tight : box
}
// Where a part of a picture stands on the page, when another part of it fills this space.
const within = (r, [l, t, x, b], [L, T, X, B]) => {
  const w = r.width / (X - L),
    h = r.height / (B - T)
  return { left: r.left + (l - L) * w, top: r.top + (t - T) * h, width: (x - l) * w, height: (b - t) * h }
}
export function placeIn(chapter, cut) {
  const part = partOf(cut)
  for (const n of chapter.querySelectorAll(".ct, .st-picture img"))
    if (n.dataset.file === cut.dataset.file) return within(n.getBoundingClientRect(), part, n.cut ? partOf(n) : [0, 0, 1, 1])
  return null
}
export function flight(host, cut, from) {
  const piece = cut.cloneNode(true),
    base = host.getBoundingClientRect()
  piece.classList.add("ct-fly")
  Object.assign(piece.style, { left: from.left - base.left + "px", top: from.top - base.top + "px", width: from.width + "px", height: from.height + "px" })
  piece.querySelector("img").loading = "eager"
  host.append(piece)
  return {
    // Gives a promise for its arrival. It fades on the way when its place is not on screen.
    to(there, time) {
      const near = there && there.top < base.bottom && there.top + there.height > base.top,
        end = near ? { transform: `translate(${there.left - from.left}px, ${there.top - from.top}px) scale(${there.width / from.width}, ${there.height / from.height})` } : { opacity: 0 }
      return piece.animate([{ transform: "none", opacity: 1 }, end], { duration: near ? time : time / 2, easing: "cubic-bezier(.3,.05,.15,1)", fill: "forwards" }).finished.catch(() => {})
    },
    gone: () => piece.remove(),
  }
}
