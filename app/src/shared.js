import { tones } from "./settings.js"
import { ease } from "./ease.js"
// Small view helpers. All listeners belong to elements inside the mount.
export function el(host, tag, cls, copy) {
  const n = document.createElement(tag)
  n.className = cls
  if (copy != null) n.textContent = copy
  host.append(n)
  return n
}
export function button(host, cls, label, handler, copy) {
  const b = el(host, "button", cls, copy)
  b.type = "button"
  b.setAttribute("aria-label", label)
  b.onclick = handler
  return b
}
export function controls(host, noun, step) {
  const group = el(host, "div", "vx-buttons")
  const prev = button(group, "vx-prev", "Previous " + noun, () => step(-1))
  const next = button(group, "vx-next", "Next " + noun, () => step(1))
  return { group, prev, next }
}
export const bound = (v, min, max) => Math.min(max, Math.max(min, v))
export const coarse = matchMedia("(pointer: coarse)")
// How many pixels a drawing surface gets for each point on the page. Phones and iPads share one
// small pot of memory between all the surfaces of a page, so there a large one is a little softer.
// whole: at full sharpness even on a chip that cannot keep up. See ease.js.
export function sharpness(w, h, low = 1.5, whole = false) {
  const s = bound(window.devicePixelRatio || 1, low, 2)
  return Math.max(0.75, (whole ? 1 : ease.k) * (coarse.matches ? Math.min(s, Math.max(1, Math.sqrt(4.2e6 / Math.max(1, w * h)))) : s))
}
// Gives a surface's memory back at once. Safari otherwise keeps it until much later.
export function release(...surfaces) {
  for (const c of surfaces) if (c) c.width = c.height = 1
}
export function surface2d(canvas, w, h) {
  const s = sharpness(w, h)
  canvas.width = Math.round(w * s)
  canvas.height = Math.round(h * s)
  const ctx = canvas.getContext("2d")
  ctx.setTransform(s, 0, 0, s, 0, 0)
  return ctx
}
export function halo(g, x, y, r, c, weight = 1) {
  const grad = g.createRadialGradient(x, y, 0, x, y, r)
  grad.addColorStop(0, c)
  grad.addColorStop(0.2, c + "72")
  grad.addColorStop(1, c + "00")
  g.save()
  g.globalAlpha = weight
  g.fillStyle = grad
  g.fillRect(x - r, y - r, 2 * r, 2 * r)
  g.restore()
}
// The two ends of the short colored stroke that stands before an eyebrow, on the page.
export function dashOf(eye) {
  const box = eye.getBoundingClientRect(),
    y = box.top + box.height / 2
  return box.width ? [[box.left, y], [box.left + 1.86 * parseFloat(getComputedStyle(eye).fontSize), y]] : []
}
export const wrap = (n, size) => ((n % size) + size) % size
export function setText(node, t) {
  if (node.textContent !== t) node.textContent = t
}
// A record or an event whose subject is not known to be in the family has no family's color.
export const lineColor = (entry, light) =>
  light ? tones[entry?.doubt === true ? null : entry?.branch]?.day || "#4b5261" : entry?.color || "#c3cbd9"
export const seed = (k) => {
  let t = Math.sin(k * 456.128 + 0.139) * 46173.1
  return t - Math.floor(t)
}
export function openContext(parent, title, onClick) {
  const box = el(parent, "div", "vx-info")
  const eyebrow = el(box, "div", "vx-eye")
  const name = button(box, "vx-name", title, onClick)
  const sub = el(box, "div", "vx-place")
  return { box, eyebrow, name, sub }
}

export const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
export const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";")
