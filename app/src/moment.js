// What there is to see of an event: a detail of its document, a photograph, words that somebody
// wrote down, or the place. Nothing is imitated. The details are those chosen for Story and for the
// proofs of the family ties, content/story.json and content/evidence.json.
import chosen from "../content/story.json"
import proofs from "../content/evidence.json"
import { aspectOf } from "./cuts.js"
import { shapes, small, src } from "./covers.js"
import { atHome } from "./settings.js"
import { shine } from "./pulse.js"
import { el, button, release, surface2d } from "./shared.js"

const pieces = new Map(),
  sayings = new Map()
for (const { cover, details = [] } of Object.values(chosen.chapters || {}))
  for (const x of [cover, cover?.pair, ...details].filter(Boolean)) {
    const cut = x.cut || (x.box ? x : null)
    if (cut && !pieces.has(cut.rec)) pieces.set(cut.rec, cut)
    if (x.words && x.words.length > 24 && !sayings.has(x.rec)) sayings.set(x.rec, { words: x.words, by: x.by || x.note || "" })
  }
for (const [rec, { size, passages }] of Object.entries(proofs.records || {})) {
  const p = passages.find((p) => p.outline?.length)
  if (!p || pieces.has(rec)) continue
  const xs = p.outline.map((o) => o[0]),
    ys = p.outline.map((o) => o[1])
  pieces.set(rec, { rec, page: p.page, size, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], reads: p.words?.join(" ") || "" })
}

// { kind: "piece" | "photo" | "scan" | "words" | "place", … } or null. An event nobody in the family
// is known to be part of shows nothing here, and one of the many small ones only a chosen detail.
const known = new Map()
export function momentOf(model, e) {
  if (!known.has(model)) known.clear(), known.set(model, new Map())
  const all = known.get(model)
  if (!all.has(e.id)) all.set(e.id, find(model, e))
  return all.get(e.id)
}
function find(model, e) {
  if (e.doubt) return null
  const papers = [...e.records, ...e.tells],
    cut = papers.find((r) => pieces.has(r.id) && r.images[pieces.get(r.id).page || 0])
  if (cut) return { kind: "piece", record: cut, cut: pieces.get(cut.id) }
  if (!e.major) return null
  const whose = e.kind === "birth" ? [] : e.who.length ? e.who : e.people,
    n = whose.find((n) => model.get(n).photo && model.get(n).status !== "Living")
  if (n) return { kind: "photo", n, file: model.get(n).photo }
  const scan = papers.find((r) => r.images.length)
  if (scan) return { kind: "scan", record: scan, file: scan.images[0] }
  const said = papers.find((r) => sayings.has(r.id))
  if (said) return { kind: "words", record: said, ...sayings.get(said.id) }
  const place = e.place && model.places.find((p) => p.name === e.place)
  return place ? { kind: "place", place, record: papers[0] || null } : null
}

const PLACE = 1.5 // the proportions of a map
// How large it stands in the room it is given.
export function sizeOf(m, room, near) {
  const a = m.kind === "piece" ? aspectOf(near && m.cut.tight ? { ...m.cut, box: m.cut.tight } : m.cut) : m.kind === "words" ? 2.6 : m.kind === "place" ? PLACE : shapes.get(m.file) || (m.kind === "photo" ? 0.74 : 1.2),
    w = Math.min(room.w, room.h * a)
  return { w: Math.round(w), h: Math.round(w / a) }
}

// ---------- ready ahead of time ----------
// Each picture is cut to the size it is shown at while nothing moves, for the events on either side
// of the open one, so that showing it costs a frame next to nothing. The last few are kept.
const KEEP = 5,
  kept = new Map()
export const keyOf = (m, { w, near, light, tone }) => [m.kind, m.record?.id || m.n || m.place.name, w, near, light, m.kind === "place" && tone].join("|")
// Gives a promise for { node, aspect }, or for null when there is nothing to show after all.
export function makeMoment(m, how) {
  const key = keyOf(m, how)
  let it = kept.get(key)
  if (it) kept.delete(key)
  else it = (m.kind === "words" ? Promise.resolve(wordsOf(m)) : m.kind === "place" ? drawPlace(m.place, how) : drawPicture(m, how)).catch(() => (kept.delete(key), null))
  kept.set(key, it)
  if (kept.size > KEEP) {
    const [old, gone] = kept.entries().next().value
    kept.delete(old)
    gone.then((x) => x?.sheet && !x.node.isConnected && release(x.sheet))
  }
  return it
}
function wordsOf(m) {
  const node = document.createElement("span")
  el(node, "span", "mo-words", m.words)
  if (m.by) el(node, "small", "", m.by)
  return { node, aspect: 0 }
}
// The picture, read apart from the page where the browser can do that.
async function read(file) {
  try {
    const r = await fetch(file)
    if (r.ok) return await createImageBitmap(await r.blob())
  } catch {}
  const im = new Image()
  im.src = file
  await im.decode()
  return im
}
async function drawPicture(m, { w, near }) {
  const file = m.kind === "piece" ? m.record.images[m.cut.page || 0] : m.file,
    im = await (m.kind === "scan" ? read(small(file)).catch(() => read(src(file))) : read(src(file))),
    W = im.naturalWidth || im.width,
    H = im.naturalHeight || im.height,
    [l, t, r, b] = m.kind === "piece" ? (near && m.cut.tight) || m.cut.box : [0, 0, 1, 1]
  shapes.set(file, W / H)
  // A picture that has been replaced by one of another shape would show the wrong place.
  if (m.kind === "piece" && Math.abs((W / H) * (m.cut.size[1] / m.cut.size[0]) - 1) > 0.02) return null
  const aspect = (W * (r - l)) / (H * (b - t)),
    sheet = document.createElement("canvas"),
    g = surface2d(sheet, w, w / aspect)
  g.imageSmoothingQuality = "high"
  g.drawImage(im, l * W, t * H, (r - l) * W, (b - t) * H, 0, 0, w, w / aspect)
  im.close?.()
  return { node: sheet, sheet, aspect }
}
// The button around it, which opens the record or the person.
export function frameMoment(host, model, m, node, { onRecord, onPerson }) {
  const who = m.n != null ? model.get(m.n) : null,
    box = button(host, "mo mo-" + m.kind, who ? "Photograph of " + who.brief : m.record ? "Open " + m.record.title : m.place.name, () => (m.record ? onRecord(m.record) : who && onPerson(m.n)))
  if (!m.record && !who) box.disabled = true
  box.append(node)
  return box
}

// ---------- the place ----------
// The coasts and borders around it as plain lines, and a light where it is.
let borders
// The lines of a map, each with the box it lies in. In short steps, so that no frame waits for it.
async function linesOf(topology) {
  const { scale, translate } = topology.transform,
    out = []
  let since = performance.now()
  for (const arc of topology.arcs) {
    let x = 0,
      y = 0,
      [l, b, r, t] = [999, 999, -999, -999]
    const line = arc.map(([a, d]) => {
      const at = [translate[0] + (x += a) * scale[0], translate[1] + (y += d) * scale[1]]
      l = Math.min(l, at[0])
      r = Math.max(r, at[0])
      b = Math.min(b, at[1])
      t = Math.max(t, at[1])
      return at
    })
    out.push({ line, l, b, r, t })
    if (performance.now() - since > 3) {
      await new Promise((go) => setTimeout(go, 12))
      since = performance.now()
    }
  }
  return out
}
const load = (file) => fetch(file).then((r) => (r.ok ? r.json() : Promise.reject(new Error(file + " " + r.status))))
const land = () =>
  (borders ??= Promise.all([load("countries-50m.json").then(linesOf), load("states-10m.json").then(linesOf, () => [])]).catch((e) => {
    borders = null
    throw e
  }))
async function drawPlace(place, { w, light, tone }) {
  const [world, states] = await land(),
    node = document.createElement("span"),
    sheet = el(node, "canvas", ""),
    [lon, lat] = place.xy,
    h = w / PLACE
  el(node, "span", "mo-label", place.label)
  const g = surface2d(sheet, w, h),
    across = atHome(place.xy) ? 12 : 9, // degrees
    each = w / across,
    tall = each / Math.cos((lat * Math.PI) / 180),
    X = (x) => w / 2 + (x - lon) * each,
    Y = (y) => h / 2 - (y - lat) * tall
  g.lineJoin = "round"
  const draw = (list, ink) => {
    g.strokeStyle = ink
    g.beginPath()
    for (const { line, l, b, r, t } of list) {
      if (l > lon + across || r < lon - across || b > lat + across || t < lat - across) continue
      line.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](X(x), Y(y)))
    }
    g.stroke()
  }
  draw(states, light ? "#24273166" : "#c8d4ee70")
  draw(world, light ? "#242731b0" : "#dbe5fab8")
  shine(g, w / 2, h / 2, 26, tone, 1)
  g.globalAlpha = 1
  g.fillStyle = light ? tone : "#fff"
  g.beginPath()
  g.arc(w / 2, h / 2, 3.2, 0, Math.PI * 2)
  g.fill()
  return { node, sheet, aspect: PLACE }
}
