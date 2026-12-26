// How large the words are and where each name stands beside its point of light. Everything is worked
// out from one table of letter widths, so nothing on the page is measured while the picture moves.
import { bound } from "../shared.js"

const table = new Map()
let pen
// The width of a text set at this size, in the app's own typeface.
export function width(text, size, strong = true) {
  const key = (strong ? "+" : "-") + text
  if (!table.has(key)) {
    pen ??= document.createElement("canvas").getContext("2d")
    pen.font = (strong ? 500 : 400) + ' 100px "Helvetica Neue", Arial, sans-serif'
    // The figures of small words are all as wide as a 0, whatever the typeface makes of them elsewhere.
    table.set(key, pen.measureText(strong ? text : text.replace(/\d/g, "0")).width / 100 - 0.01 * text.length)
  }
  return table.get(key) * size
}
// How many lines a sentence takes in this width.
export function rowsOf(text, size, room) {
  let rows = 1,
    x = 0
  for (const word of text.split(" ")) {
    const w = width(word, size, false)
    if (x && x + w > room) {
      rows++
      x = 0
    }
    x += w + size * 0.27
  }
  return rows
}
// A name on two lines, parted where the two come out most alike.
export function halves(name) {
  const w = name.split(" ")
  let best = [name],
    least = Infinity
  for (let i = 1; i < w.length; i++) {
    const two = [w.slice(0, i).join(" "), w.slice(i).join(" ")],
      wide = Math.max(width(two[0], 1), width(two[1], 1))
    if (wide < least) [least, best] = [wide, two]
  }
  return best
}

// One size for each generation, from the start of the picture outward. Everything else follows from it.
//   form   the shape of the page: src/device.js
export function scale(w, h, form, way) {
  // bar: the height of the strip. sub: of the words over the columns.
  const bars = (head, k = 1) => ({ bar: form === "short" ? 36 : Math.round(44 * bound(k, 1, 1.35)), sub: Math.round(head * 1.3 + 14), head })
  if (way === "down") {
    const k = form === "phone" ? bound(w / 390, 0.92, 1.12) : bound(w / 834, 0.9, 1.15)
    return { names: (form === "phone" ? [19, 16, 14, 13] : [23, 19, 17, 14]).map((s) => s * k), small: (form === "phone" ? 11.5 : 12) * k, ...bars(11.5), pad: form === "phone" ? 14 : 24, inline: false }
  }
  if (h < 330) return { names: [16, 14, 13, 13], small: 11.5, ...bars(11), pad: 16, inline: true }
  const k = bound(Math.min(w / 1440, h / 590), 0.86, 1.6)
  return { names: [22, 18, 16, 15].map((s) => s * k), small: Math.max(11.5, 12.5 * k), ...bars(Math.max(11.5, 12.5 * k), k), pad: bound(w * 0.02, 16, 44), inline: false }
}
const LEAD = 1.2 // the height of a line of text, for its size

// The words of one person as a block.
//   size, small  of the name and of what stands under it      room    the widest the name may be
//   two          the name on two lines                       inline  the years beside the name
//   told, sure   the relationship stands under the years for good, and how firm the link is
export function block(p, { size, small, side, room = Infinity, inline = false, two = false, told = false, sure = false, quiet = false, plain = false, aside = false }) {
  const years = quiet || plain ? "" : p.years,
    lines = two || width(p.short, size) > room + 1 ? halves(p.short) : [p.short],
    after = aside ? p.years : "", // the years behind the name, where there is no height for them under it
    name = Math.max(...lines.map((l) => width(l, size))) + (after ? small * 0.6 + width(after, small, false) + 4 : 0),
    // Dates that are only roughly known take more words, and part where the life does.
    cut = !inline && width(years, small, false) > room + 1 ? years.indexOf(" – ") : -1,
    dates = cut > 0 ? [years.slice(0, cut + 2), years.slice(cut + 3)] : [years],
    kin = p.relation || "",
    part = told && width(kin, small, false) > room + 1 ? kin.indexOf("great-") + 6 : 0,
    ties = part > 6 ? [kin.slice(0, part), kin.slice(part)] : [kin],
    under = [dates, told ? [...ties, sure ? p.sure : ""] : ties].map((all) => Math.max(...all.map((t) => width(t, small, false)))),
    bare = !years, // nothing stands under the name, so the relationship goes beside it
    row = !told && (inline || bare),
    rows = (years ? dates.length : 0) + (told ? ties.length : 0) + (sure && p.sure ? 1 : 0)
  return {
    ...{ lines, after, years, dates, ties, size, row, told, quiet, sure: sure ? p.sure : "" },
    w: Math.ceil(row ? name : Math.max(name, side === "right" || side === "left" ? 0 : under[0], told ? under[1] : 0)) + 1,
    // What it takes at rest, what it takes with the relationship in it, and with its years beside it.
    run: Math.ceil(name + size * 0.6 + under[0]),
    rest: Math.ceil(row ? name : Math.max(name, under[0], told ? under[1] : 0)) + 1,
    full: Math.ceil(row ? name + (inline ? Math.max(...under) + size * 0.5 : 0) : Math.max(name, ...under)),
    h: Math.round(lines.length * size * LEAD + (row ? 0 : small * 1.32 * rows)),
  }
}
// The place of a block's top left corner, counted from the point: in the room that is kept for it, and
// as near to the point as it goes.
export function seat(b, side, p, r) {
  const x = Math.max(r.x0, Math.min(r.x1 - b.w, p.x - b.w / 2)),
    y = Math.max(r.y0, Math.min(r.y1 - b.h, p.y - b.h / 2))
  if (side === "above") return { x: x - p.x, y: r.y1 - b.h - p.y, align: "center" }
  if (side === "below") return { x: x - p.x, y: r.y0 - p.y, align: "center" }
  if (side === "left") return { x: r.x1 - b.w - p.x, y: y - p.y, align: "end" }
  return { x: r.x0 - p.x, y: y - p.y, align: "start" }
}
// A place along a ribbon, from child to parent.
export const onCurve = (p, t) => {
  const u = 1 - t,
    [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
  return [0, 1].map((i) => a * p[0][i] + b * p[1][i] + c * p[2][i] + d * p[3][i])
}
