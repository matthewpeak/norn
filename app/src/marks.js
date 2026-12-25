// The kinds of event, told apart by shape alone. The color is the family's own. A mark stands on the
// life it touches, and the same shape stands beside the words of the chosen event.
//   birth    a light with a ring around it      service   a diamond
//   death    a bar across the thread            property  a square
//   marriage two lights joined by an arc        record    a short stroke
//   move     an arrowhead along the years       story     a point
// An event that nobody in the family is known to be part of has only the outline of its shape.
import { surface2d } from "./shared.js"

const round = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`
// The solid parts and the lines of each, as paths around 0,0, about ten units across.
export const SHAPES = {
  birth: { solid: round(0, 0, 2.1), line: round(0, 0, 5) },
  death: { solid: "M-1.25 -6h2.5v12h-2.5z" },
  marriage: { solid: round(-4.4, 2.6, 2.1) + round(4.4, 2.6, 2.1), line: "M-4.4 2.6C-3.4 -5.4 3.4 -5.4 4.4 2.6" },
  move: { line: "M-2.6 -4.6L2.4 0L-2.6 4.6" },
  service: { solid: "M0 -5.2L5.2 0L0 5.2L-5.2 0z" },
  property: { solid: "M-3.7 -3.7h7.4v7.4h-7.4z" },
  record: { solid: "M-0.9 -4h1.8v8h-1.8z" },
  story: { solid: round(0, 0, 2.6) },
}
// One sheet holds every mark, a row for each color and a column for each kind, and all of a row is
// drawn at once. Drawing from many small sheets, or onto a new one, costs far more than the mark.
const HALF = 10,
  CELL = HALF * 4,
  ROWS = 12,
  KINDS = Object.keys(SHAPES),
  rows = new Map()
let sheet, pen, fine
// paper: the page, as a thin edge that keeps a mark clear of the threads it stands on.
function rowOf({ color, paper, hollow }) {
  const key = color + paper + !!hollow
  if (rows.has(key)) return rows.get(key)
  if (!sheet || rows.size === ROWS) {
    sheet ??= document.createElement("canvas")
    pen = surface2d(sheet, CELL * KINDS.length, CELL * ROWS)
    pen.lineJoin = pen.lineCap = "round"
    fine = sheet.width / (CELL * KINDS.length)
    rows.clear()
  }
  const row = rows.size
  rows.set(key, row)
  KINDS.forEach((kind, column) => {
    const [solid, line] = ["solid", "line"].map((part) => SHAPES[kind][part] && new Path2D(SHAPES[kind][part]))
    pen.save()
    pen.translate((column + 0.5) * CELL, (row + 0.5) * CELL)
    pen.scale(2, 2)
    pen.strokeStyle = paper
    pen.lineWidth = 3
    if (solid) pen.stroke(solid)
    pen.lineWidth = 4.6
    if (line) pen.stroke(line)
    pen.strokeStyle = color
    pen.fillStyle = hollow ? paper : color
    if (solid) pen.fill(solid)
    pen.lineWidth = 1.1
    if (solid && hollow) pen.stroke(solid)
    pen.lineWidth = hollow ? 1.1 : 1.7
    if (line) pen.stroke(line)
    pen.restore()
  })
  return row
}
export const prepare = (looks) => looks.forEach(rowOf)
// size 1 is about ten pixels.
export function mark(c, look, x, y, size, weight) {
  const row = rowOf(look),
    column = Math.max(0, KINDS.indexOf(look.kind)),
    r = HALF * size
  c.globalAlpha = weight
  c.drawImage(sheet, column * CELL * fine, row * CELL * fine, CELL * fine, CELL * fine, x - r, y - r, 2 * r, 2 * r)
  c.globalAlpha = 1
}
// The same shape beside words, as part of the page.
export function glyph(host) {
  host.insertAdjacentHTML("afterbegin", '<svg class="tl-glyph" viewBox="-10 -10 20 20" aria-hidden="true"><path/><path/></svg>')
  const node = host.firstElementChild,
    [solid, line] = node.children
  let last = null
  return {
    show(kind, hollow) {
      if (last === kind + !!hollow) return
      last = kind + !!hollow
      node.classList.toggle("off", !kind)
      if (!kind) return
      node.classList.toggle("hollow", !!hollow)
      solid.setAttribute("d", SHAPES[kind].solid || "")
      line.setAttribute("d", SHAPES[kind].line || "")
    },
  }
}
// The two who married, joined over the years where their lives run.
export function bond(c, x, y0, y1, color, weight) {
  const bow = Math.min(15, 5 + Math.abs(y1 - y0) * 0.22)
  c.globalAlpha = weight
  c.strokeStyle = color
  c.lineWidth = 1.7
  c.beginPath()
  c.moveTo(x, y0)
  c.bezierCurveTo(x - bow, y0, x - bow, y1, x, y1)
  c.stroke()
  c.lineWidth = 1
  c.globalAlpha = 1
}
