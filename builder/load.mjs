// Reads a family folder and works out who stands where in the tree. Finds no fault: check.mjs does.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { readGedcom } from "./gedcom.mjs"

export const DEPTH = 16 // generations the fan can draw
export class Unreadable extends Error {}
function json(path) {
  const text = readFileSync(path, "utf8")
  try {
    return JSON.parse(text)
  } catch (e) {
    const at = /position (\d+)/.exec(e.message)?.[1],
      line = at ? text.slice(0, +at).split("\n").length : /line (\d+)/.exec(e.message)?.[1]
    throw new Unreadable(path + " is not valid JSON" + (line ? ", near line " + line : "") + ". Look for a missing comma or quotation mark, or a comma after the last item.")
  }
}
const without = (o) => (o && !Array.isArray(o) && "about" in o ? (({ about, ...rest }) => rest)(o) : o)
export function loadFamily(folder) {
  if (!existsSync(folder)) throw new Unreadable("There is no folder " + folder + ".")
  const twice = []
  const read = (name, none) => {
    const file = join(folder, name + ".json"),
      dir = join(folder, name)
    if (Array.isArray(none)) return existsSync(file) ? json(file) : none
    let out = existsSync(file) ? without(json(file)) : {}
    if (existsSync(dir) && statSync(dir).isDirectory())
      for (const f of readdirSync(dir).filter((f) => f.endsWith(".json")).sort())
        for (const [k, v] of Object.entries(without(json(join(dir, f))))) {
          if (k in out) twice.push([name + "/" + f, k])
          out[k] = v
        }
    return out
  }
  const people = existsSync(join(folder, "tree.ged")) ? readGedcom(readFileSync(join(folder, "tree.ged"), "utf8")) : {}
  for (const [id, p] of Object.entries(read("people"))) {
    const old = people[id]
    people[id] = old ? { ...old, ...p, born: { ...old.born, ...p.born }, died: { ...old.died, ...p.died } } : p
    if (old) for (const k of ["born", "died"]) if (!Object.keys(people[id][k]).length) delete people[id][k]
  }
  const family = {
    folder,
    twice,
    settings: read("settings"),
    people,
    records: read("records"),
    places: read("places"),
    chapters: read("story").chapters || [],
    events: read("events", []),
    accounts: read("accounts", []),
    groups: read("groups", []),
    viewpoint: read("viewpoint", []),
  }
  return Object.assign(family, seat(family))
}
export const yearOf = (d) => +(/\b(\d{4})\b/.exec(d || "")?.[1] || 0) || null
// Someone is taken as living unless there is a reason to think otherwise.
export function livingIn(family, now = new Date().getFullYear()) {
  const span = family.settings.livingYears || 110,
    memo = new Map(),
    children = new Map()
  for (const [id, p] of Object.entries(family.people)) for (const k of [p.father, p.mother]) if (k) children.set(k, [...(children.get(k) || []), id])
  // The latest year someone can have been born, going by their own dates or their children's.
  const birth = (id, seen = new Set()) => {
    const p = family.people[id]
    if (!p || seen.has(id)) return null
    seen.add(id)
    const own = yearOf(p.born?.date)
    if (own) return own
    const kids = (children.get(id) || []).map((c) => birth(c, seen)).filter(Boolean)
    return kids.length ? Math.min(...kids) - 15 : null
  }
  return (id) => {
    if (!memo.has(id)) {
      const p = family.people[id]
      let is = !!p.living
      if (!p.living && !p.dead && !p.died && !p.buried) {
        const born = birth(id)
        is = born == null ? (family.numbers.get(id)?.[0] || 0) < 16 : now - born < span
      }
      memo.set(id, is)
    }
    return memo.get(id)
  }
}
// Numbers by the usual rule for ancestors: the root 1, a father twice his child, a mother one more.
function seat({ settings, people }) {
  const at = new Map(),
    numbers = new Map(),
    loops = [],
    tooFar = new Set()
  const visit = (id, n, below) => {
    if (!people[id]) return
    if (below.includes(id)) return void loops.push([...below.slice(below.indexOf(id)), id])
    if (n >= 2 ** DEPTH) return void tooFar.add(id)
    at.set(n, id)
    numbers.set(id, [...(numbers.get(id) || []), n])
    visit(people[id].father, 2 * n, [...below, id])
    visit(people[id].mother, 2 * n + 1, [...below, id])
  }
  visit(settings.root, 1, [])
  return { at: new Map([...at].sort((a, b) => a[0] - b[0])), numbers, loops, tooFar }
}
export function sizeOf(path) {
  const b = readFileSync(path)
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)]
  if (b.readUInt16BE(0) === 0xffd8) {
    let turned = false
    for (let i = 2; i < b.length - 9; ) {
      if (b[i] !== 0xff) i++
      else {
        const t = b[i + 1]
        if (t === 0xe1 && b.toString("latin1", i + 4, i + 8) === "Exif") {
          const t0 = i + 10,
            little = b.toString("latin1", t0, t0 + 2) === "II",
            u16 = (o) => (little ? b.readUInt16LE(o) : b.readUInt16BE(o)),
            first = t0 + (little ? b.readUInt32LE(t0 + 4) : b.readUInt32BE(t0 + 4))
          for (let k = 0, c = u16(first); k < c; k++) if (u16(first + 2 + 12 * k) === 0x0112) turned = u16(first + 10 + 12 * k) > 4
        }
        if (t >= 0xc0 && t <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(t)) {
          const h = b.readUInt16BE(i + 5),
            w = b.readUInt16BE(i + 7)
          return turned ? [h, w] : [w, h]
        }
        i += t === 0xff ? 1 : t === 0x01 || (t >= 0xd0 && t <= 0xd9) ? 2 : 2 + b.readUInt16BE(i + 2)
      }
    }
  }
  if (b.toString("latin1", 8, 12) === "WEBP") {
    const k = b.toString("latin1", 12, 16)
    if (k === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]
    if (k === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
    if (k === "VP8L") return [1 + (b.readUInt32LE(21) & 0x3fff), 1 + ((b.readUInt32LE(21) >> 14) & 0x3fff)]
  }
  return null
}
