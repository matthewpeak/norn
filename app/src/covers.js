// Covers are made only from what is in the record: the scan or photograph itself, or, when there
// is no picture, the record's own title, year and words set in type. Nothing is imitated.
import { el } from "./shared.js"

export const shapes = new Map()
export const src = (file) => "img/" + encodeURIComponent(file)
// Small copies for browsing. The full scan loads when a record is opened. A picture that is small
// already has none: data.json lists those as "plain".
const missing = new Set()
export const plain = (files = []) => files.forEach((f) => missing.add(f))
export const small = (file) => (missing.has(file) ? src(file) : "img/s/" + encodeURIComponent(file.replace(/\.[a-z]+$/i, "")) + ".webp")
const cover = small
const clip = (text, size) => {
  if (text.length <= size) return text
  const cut = text.slice(0, size)
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), size * 0.7)).replace(/[\s,;:.“"(]+$/, "") + "…"
}
const firstWords = (d, size) => {
  if (d.transcript) return { quote: true, text: clip(d.transcript.replace(/\s+/g, " ").trim(), size) }
  return { quote: false, text: clip(d.says.replace(/\s+/g, " ").trim(), size) }
}
export const kindLabel = (d) => (d.kind === "Other" ? "Record" : d.kind)
// Long, thin scans are cut into equal parts and stacked, so the whole row can be read.
export function strips(host, file, aspect, per = 0, most = 6, pick = src) {
  // On a card the parts may fill about three quarters of its width in height, and no more.
  const parts = per ? Math.max(1, Math.min(most, Math.round(aspect / per))) : Math.max(1, Math.floor(Math.sqrt(0.82 * aspect)))
  const box = el(host, "span", "cv-strips")
  for (let i = 0; i < parts; i++) {
    const part = el(box, "span", "cv-strip")
    part.style.aspectRatio = String(aspect / parts)
    part.style.backgroundImage = 'url("' + pick(file) + '")'
    part.style.backgroundSize = parts * 100 + "% 100%"
    part.style.backgroundPosition = (parts > 1 ? (i / (parts - 1)) * 100 : 0) + "% 0"
  }
  return box
}
export function renderCover(host, d, { eager = false, onShape } = {}) {
  host.replaceChildren()
  host.dataset.tone = d.branch ?? "n"
  const shape = (aspect, kind) => {
    host.className = host.className.replace(/\bcv-(type|print|mount|wait)\b/g, "").trim() + " cv-" + kind
    host.style.setProperty("--a", String(aspect))
    host.style.setProperty("--wf", String(aspect < 0.75 ? aspect / 0.75 : Math.min(1.5, Math.sqrt(aspect / 0.75) * 1.02)))
    host.style.setProperty("--fw", String(aspect < 1 ? aspect : 1))
    onShape?.(aspect, kind)
  }
  if (!d.images.length) {
    const words = firstWords(d, d.title.length > 60 ? 150 : 210)
    shape(0.75, "type")
    const inside = el(host, "span", "cv-in")
    const top = el(inside, "span", "cv-top")
    el(top, "span", "", kindLabel(d))
    if (d.year) el(top, "span", "", String(d.year))
    const title = el(inside, "span", "cv-title", d.title)
    title.style.setProperty("--ts", d.title.length > 70 ? "7.4cqw" : d.title.length > 46 ? "8.6cqw" : d.title.length > 28 ? "10.2cqw" : "12cqw")
    el(inside, "span", "cv-words" + (words.quote ? " cv-quote" : ""), words.text)
    if (d.name) el(inside, "span", "cv-who", d.name + (d.people.length > 1 ? " and " + (d.people.length - 1) + " more" : ""))
    return
  }
  const file = d.images[0]
  const place = (aspect) => {
    if (aspect > 2.15) {
      shape(0.75, "mount")
      const inside = el(host, "span", "cv-in")
      strips(inside, file, aspect, 0, 6, cover)
      const label = el(inside, "span", "cv-label")
      el(label, "span", "cv-kind", [kindLabel(d), d.year].filter(Boolean).join("  ·  "))
      el(label, "span", "cv-title", clip(d.title, 74))
      if (d.name) el(label, "span", "cv-who", d.name)
    } else {
      shape(aspect, "print")
      const im = el(host, "img", "cv-img")
      im.alt = ""
      im.decoding = "async"
      im.draggable = false
      im.src = cover(file)
    }
    if (d.images.length > 1) el(host, "span", "cv-pages", d.images.length + " pages")
  }
  if (shapes.has(file)) return place(shapes.get(file))
  shape(0.75, "wait")
  el(el(host, "span", "cv-in"), "span", "cv-title", d.title)
  const probe = el(host, "img", "cv-probe")
  probe.alt = ""
  if (!eager) probe.loading = "lazy"
  probe.onload = () => {
    if (!probe.isConnected) return
    shapes.set(file, probe.naturalWidth / probe.naturalHeight)
    host.replaceChildren()
    place(shapes.get(file))
  }
  probe.onerror = () => {
    if (!missing.has(file)) {
      missing.add(file)
      probe.src = src(file)
    } else renderCover(host, { ...d, images: [] }, { onShape })
  }
  probe.src = cover(file)
}
