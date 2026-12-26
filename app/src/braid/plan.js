// Where everyone stands in the braid, and the course of every ribbon. Only arithmetic: no page, no
// color, no time. src/braid/kin.js gives the family, view.js the frame.
//
//   A line runs from the start of the tree to each of the outermost people. An edge is the stretch
//   from a child to one parent and is named by the parent. All lines that share an edge run along it
//   together. That is all there is, so nothing can cross except the lines of one edge.
//
// THE COMPOSITION. Along the picture the generations stand at equal distances. Across it the
// outermost people get rows of equal height, and every child stands midway between the parents. A
// branch that ends early takes one row like any other, so the rest spread over the whole height.
// Every ribbon leaves and arrives along the picture, never at an angle.
//   base   the person the picture opens from: the chosen one. When so little is known beyond them
//          that it would be a single thread, it is their child or grandchild, so that nobody is
//          ever shown alone. Everyone known beyond the chosen one is still there.
//   way    the people between the start of the tree and the base. They hang on one thin thread along
//          the near edge, which then sweeps into the base.
//
// frame = { w, h, left, right, top, bottom, way: "across" | "down", gens, row, name }, in CSS pixels
//   left, right, top, bottom   how much to keep clear at each edge
//   gens                       generations beyond the start in the first picture. Beyond anyone else it is
//                              at most "beyond", else 2. Fewer are drawn when the names would not fit.
//   row, name                  the least height and width that one name with its years needs
//   line                       the least height of one name alone, on the way back. Else 22.
// frameFor(w, h) gives one that suits a size, for checks and as a first guess.
//
// WHAT COMES BACK
//   way, focus      as asked for; focus is who is chosen
//   base            see above
//   route           [root … focus], every generation
//   columns         [{ gen, at, words }]: at is x across, y down. None in a trace, where the words
//                   stand under each name instead.
//   people          [{ id, gen, x, y, side, room, chosen, onRoute, more, ends, twin, quiet }]
//     side    "above" | "below" | "left" | "right": where the name goes, seen from the point
//     room    { x0, y0, x1, y1 }: the name must stay inside it. Rooms never meet. Set the name as near
//             to the point as it goes, centered on it where the side allows.
//     more    someone further back is known, and is not in this picture
//     ends    no parent is known
//     twin    another place of the same person, or null
//     quiet   the way is too long to name this one here
//   edges           [{ key, from, to, path, lanes, thin }]
//     path    a cubic, from child to parent
//     lanes   [{ line, family, shade, sure }] from the first row to the last. shade -1 to 1 tells the
//             lines of one family apart: a line keeps its side of the branch from picture to picture.
//     thin    part of the way back
//   tail            how far silk may run on beyond someone with more, before their name begins
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const LEVEL = 0.52 // how long a ribbon runs level before it arrives at a parent, as a part of the step
const OPEN = 0.22 // and after it leaves a child: less, so that a fork opens right at the person
const BEYOND = 2 // generations beyond someone who was chosen
const TAIL = 20

export function frameFor(w, h) {
  const way = w > h ? "across" : "down",
    small = Math.min(w, h) < 500
  if (way === "across") return { w, h, way, gens: 3, left: small ? 60 : 40, right: small ? 60 : 32, top: small ? 58 : 118, bottom: small ? 66 : 132, row: small ? 26 : 46, name: small ? 132 : Math.round(clamp(w * 0.12, 150, 210)) }
  return { w, h, way, gens: small ? 2 : 3, left: 12, right: 12, top: small ? 122 : 128, bottom: small ? 168 : 150, row: small ? 46 : 50, name: small ? 84 : 92 }
}
// Half the width kept clear for the silk of an edge with so many lines.
export const girth = (lanes, frame, thin = false) => (thin ? 4 : 5 + 2.2 * Math.min(lanes, 6)) * clamp(Math.min(frame.w, frame.h) / 900, 0.72, 1.5)

// ---------- the family as a tree of places ----------
const trees = new WeakMap()
// Who leads to whom. A person with two places is reached by the nearer one first.
function treeOf(kin) {
  let tree = trees.get(kin)
  if (tree) return tree
  const child = new Map([[kin.root, null]]),
    slot = new Map([[kin.root, [0, 1]]]) // [which of so many, in that generation]
  for (let row = [kin.root]; row.length; ) {
    const next = []
    for (const id of row)
      kin.parents(id).forEach((p, side) => {
        if (p == null || child.has(p)) return
        child.set(p, id)
        const [i, n] = slot.get(id)
        slot.set(p, [2 * i + side, 2 * n])
        next.push(p)
      })
    row = next
  }
  trees.set(kin, (tree = { child, slot }))
  return tree
}
// From the start of the tree to someone, both included. Null for someone who is not in it.
export function routeTo(kin, id) {
  const { child } = treeOf(kin)
  if (!child.has(id)) return null
  const out = []
  for (let k = id; k != null; k = child.get(k)) out.unshift(k)
  return out
}
const parentsOf = (kin, id) => kin.parents(id).filter((p) => p != null)

// spot: [which of so many] among all the places this many steps from the one it begins with.
function branchFrom(kin, id, gens, spot = [0, 1]) {
  const node = { id, spot, far: 0, kids: [] }
  if (gens > 0)
    kin.parents(id).forEach((p, side) => p != null && node.kids.push(branchFrom(kin, p, gens - 1, [2 * spot[0] + side, 2 * spot[1]])))
  node.leaves = node.kids.length ? node.kids.flatMap((k) => k.leaves) : [node]
  for (const k of node.kids) node.far = Math.max(node.far, k.far + 1)
  return node
}

function baseFor(kin, route, gens) {
  const beyond = branchFrom(kin, route.at(-1), gens).far
  let base = route.at(-1)
  for (let k = 0; k + beyond <= gens && k < route.length; k++) {
    base = route.at(-1 - k)
    if (branchFrom(kin, base, gens).leaves.length > 1) break
  }
  return base
}

// ---------- the lines ----------
// A line is told by its outermost person, as this picture reaches them: someone with two places in the
// tree may be drawn at the other one. shade is where it stands among the lines of its family that the
// picture could hold, from -1, the first, to 1. A line that ends at the very start of the tree, where
// nobody has a family yet, is on the first line of its side.
function lanesOf(kin, leaves, to, base) {
  const [b, all] = treeOf(kin).slot.get(base) || [0, 1],
    { sure } = kin.person(to)
  return leaves.map((leaf) => {
    const n = all * leaf.spot[1],
      at = (b * leaf.spot[1] + leaf.spot[0] + 0.5) / n, // 0 to 1 over the whole generation
      parts = Math.max(4, all) // the family, or the branch when that is smaller
    return {
      line: leaf.id,
      family: kin.person(leaf.id).family ?? Math.min(3, Math.floor(4 * (at - 0.5 / n))),
      shade: n < parts ? 0 : 2 * ((at * parts) % 1) - 1,
      sure,
    }
  })
}
const twinOf = (kin, id) => kin.same(id).find((k) => k !== id) ?? null

// ---------- the picture ----------
export function planBraid(kin, { focus = kin.root, frame }) {
  const route = routeTo(kin, focus) || [kin.root]
  focus = route.at(-1)
  const beyond = frame.beyond ?? BEYOND,
    base = route.length > 1 ? baseFor(kin, route, Math.min(beyond, frame.gens)) : focus,
    way = route.slice(0, route.indexOf(base)),
    down = frame.way === "down"
  // u runs along the generations, v across them.
  const u0 = down ? frame.top : frame.left,
    u1 = down ? frame.h - frame.bottom : frame.w - frame.right,
    v0 = down ? frame.left : frame.top,
    v1 = down ? frame.w - frame.right : frame.h - frame.bottom,
    U = u1 - u0,
    V = v1 - v0
  let gens = way.length ? Math.min(beyond, frame.gens) : frame.gens,
    tree = branchFrom(kin, base, gens)
  while (gens > 1 && tree.leaves.length * (down ? frame.name : frame.row) > V) tree = branchFrom(kin, base, --gens)
  const cell = V / tree.leaves.length
  tree.leaves.forEach((leaf, i) => {
    leaf.v = v0 + (i + 0.5) * cell
    leaf.span = [v0 + i * cell, v0 + (i + 1) * cell]
  })
  const settle = (node) => {
    if (!node.kids.length) return
    node.kids.forEach(settle)
    node.v = node.kids.reduce((sum, k) => sum + k.v, 0) / node.kids.length
    node.span = [node.kids[0].span[0], node.kids.at(-1).span[1]]
  }
  settle(tree)

  // ---------- along the picture
  const line = frame.line || 22,
    lanes = tree.leaves.length,
    big = frame.row * 1.35, // the name of the one the picture opens from is larger
    near = girth(lanes, frame) + 8,
    steps = Math.max(1, tree.far)
  const edgeOf = (a, b) => (down ? [b, a] : [a, b]), // [u, v] to [x, y]
    people = [],
    edges = []
  let ub, // where the base stands
    chain = [],
    turn = 0 // the length of the sweep from the way into the base
  if (!way.length) {
    const own = kin.person(base).short.length
    ub = u0 + (down ? big + near : clamp(own * frame.name * 0.082, 48, frame.name) + near)
  } else if (down) {
    turn = clamp(U * 0.14, 54, 130)
    chain = hang(way.length, U * 0.3, line)
    ub = u0 + chain[0].room / 2 + chain.at(-1).at + turn
  } else {
    turn = clamp((tree.v - v0) * 0.48, 36, 190)
    chain = hang(way.length, tree.v - v0 - turn, line)
    turn = Math.min(turn, tree.v - v0 - chain[0].room / 2 - chain.at(-1).at) // a very long way takes some of the sweep
    ub = u0 + clamp(U * 0.21, frame.name * 0.95, 460)
  }
  const last = u1 - (down ? frame.row * (frame.row < 50 ? 1.25 : 1.1) : frame.name) - TAIL - 6,
    step = Math.min((last - ub) / steps, way.length && steps < 2 ? U * (down ? 0.4 : 0.36) : Infinity)
  if (way.length && !down) ub += (last - ub - step * steps) / 2

  // ---------- the people of the branch
  const gen0 = way.length,
    columns = new Map()
  const reach = (from, to, room, near = OPEN, far = LEVEL) => {
    // How far along a ribbon goes from one end before it has moved this much across.
    const d = Math.abs(to.v - from.v)
    if (d <= room) return step
    for (let t = 0.02; t < 1; t += 0.02) if (d * t * t * (3 - 2 * t) > room) return step * along(t - 0.02, near, far)
    return step
  }
  function place(node, far, child) {
    const u = ub + far * step,
      { v } = node,
      p = kin.person(node.id),
      gen = gen0 + far,
      outer = !node.kids.length,
      out = { id: node.id, gen, ...at(u, v), chosen: route.length > 1 && node.id === focus, onRoute: route.includes(node.id) }
    out.ends = !parentsOf(kin, node.id).length
    out.more = outer && !out.ends
    out.twin = twinOf(kin, node.id)
    out.quiet = false
    if (!columns.has(gen)) columns.set(gen, [])
    columns.get(gen).push({ id: node.id, u })
    const size = out.chosen || node === tree ? big : frame.row,
      g = girth(node.leaves.length, frame) + 7,
      first = node.kids[0],
      final = node.kids.at(-1)
    if (outer && node !== tree) {
      const h = Math.min(cell - 6, size * 1.5),
        ru = u + TAIL + 6
      out.side = down ? "below" : "right"
      out.room = down ? box(ru, Math.min(u1, ru + size * 1.6), v - cell / 2 + 3, v + cell / 2 - 3) : box(ru, Math.min(u1, ru + frame.name * 1.7), v - h / 2, v + h / 2)
    } else if (node === tree && !way.length) {
      out.side = down ? "above" : "left"
      out.room = down ? box(u0, u - near + 2, v - Math.min(V / 2, frame.name * 1.4), v + Math.min(V / 2, frame.name * 1.4)) : box(u0, u - near + 2, v - big / 2, v + big / 2)
    } else {
      // The name goes where neither ribbon does: on the side away from the child, and no further along
      // than the ribbon to the parent on that side allows.
      const before = child ? v < child.v - 0.5 || (Math.abs(v - child.v) <= 0.5 && !down) : false,
        toward = before ? first : final,
        clear = toward ? reach(node, toward, 5) : step
      if (down) {
        // Level with the point, and mostly over it.
        const low = Math.min(clear, size * 0.5),
          out0 = before ? v - g - node.span[0] - 2 : node.span[1] - 2 - v - g,
          all = tree.leaves.map((l) => l.v).filter((w) => (before ? w > v + 1 : w < v - 1)),
          next = before ? Math.min(...all) - g : Math.max(...all) + g // the nearest ribbon on the other side
        out.side = before ? "left" : "right"
        out.room = before ? box(u + low - size * 1.25, u + low, v - g - out0, v - g) : box(u + low - size * 1.25, u + low, v + g, v + g + out0)
        if (child && out0 < frame.name * 0.75 && all.length && Math.abs(next - v) - g > out0) {
          // Too narrow at the edge of the picture. The other side is free from the point downward.
          const high = Math.min(reach(node, child, 5, LEVEL, OPEN), size * 0.35)
          out.side = before ? "right" : "left"
          out.room = before ? box(u - high, u + size * 0.95, v + g, next) : box(u - high, u + size * 0.95, next, v - g)
        }
      } else {
        const right = u + Math.min(clear, step * 0.46),
          left = Math.max(node === tree ? u0 : u - step * 0.62, right - frame.name * 1.7),
          free = Math.max(node.span[1] - v, v - node.span[0]) - g - 3
        out.side = before ? "above" : "below"
        const h = Math.min(free, size * 1.15)
        out.room = before ? box(left, right, v - g - h, v - g) : box(left, right, v + g, v + g + h)
      }
    }
    people.push(out)
    for (const k of node.kids) {
      edges.push({
        ...{ key: k.id, from: node.id, to: k.id },
        path: [at(u, v), at(u + step * OPEN, v), at(u + step * (1 - LEVEL), k.v), at(u + step, k.v)].map(xy),
        ...{ lanes: lanesOf(kin, k.leaves, k.id, base), thin: false },
      })
      place(k, far + 1, node)
    }
  }
  const at = (u, v) => (down ? { x: v, y: u } : { x: u, y: v }),
    xy = (p) => [p.x, p.y],
    box = (a, b, c, d) => (down ? { x0: c, y0: a, x1: d, y1: b } : { x0: a, y0: c, x1: b, y1: d })

  // ---------- the way back, on its thread
  // It hangs from the top corner in both compositions, so the names stand under one another.
  const bx = down ? tree.v : ub,
    by = down ? ub : tree.v,
    x = frame.left + 7
  const y = down ? frame.top + chain[0]?.room / 2 : by - turn - (chain.at(-1)?.at ?? 0)
  way.forEach((id, i) => {
    const here = chain[i],
      py = y + here.at,
      next = way[i + 1] ?? base,
      straight = i + 1 < way.length,
      ny = straight ? y + chain[i + 1].at : by,
      nx = straight ? x : bx,
      d = ny - py,
      path = straight || down ? [[x, py], [x, py + d * (straight ? 0.34 : 0.6)], [nx, ny - d * (straight ? 0.34 : 0.6)], [nx, ny]] : [[x, py], [x, py + d * 0.72], [nx - (nx - x) * 0.66, ny], [nx, ny]]
    // Where the thread leaves the edge it passes under the last name, which keeps clear of it.
    let low = here.room / 2
    for (let t = 0.02; !straight && t < 1; t += 0.02)
      if (bend(path, 0, t) > x + 7) {
        low = Math.min(low, bend(path, 1, t) - py)
        break
      }
    people.push({
      ...{ id, gen: i, x, y: py, side: "right", chosen: false, onRoute: true, more: false, ends: false, twin: twinOf(kin, id), quiet: here.quiet },
      room: { x0: x + 13, y0: py - here.room / 2, x1: Math.min(down ? bx : bx + step * 0.25, x + 13 + frame.name * 1.9), y1: py + low },
    })
    edges.push({ key: next, from: id, to: next, path, lanes: lanesOf(kin, tree.leaves, next, base), thin: true })
  })
  place(tree, 0, null)
  people.sort((a, b) => a.gen - b.gen || (down ? a.x - b.x : a.y - b.y))
  // Two names that both hang between their two ribbons share the space there.
  if (down)
    people.forEach((a, i) => {
      const b = people[i + 1]
      if (b?.gen !== a.gen || a.side !== "right" || b.side !== "left" || a.room.x1 <= b.room.x0) return
      const mid = (a.room.x0 + b.room.x1) / 2
      a.room.x1 = Math.min(a.room.x1, mid - 3)
      b.room.x0 = Math.max(b.room.x0, mid + 3)
    })
  return {
    ...{ way: frame.way, focus, base, route, people, edges, tail: TAIL },
    columns: [...columns].map(([gen, all]) => ({ gen, at: all[0].u, words: wordsFor(kin, gen, all.map((a) => a.id), gen === gen0 && gen > 0) })),
  }
}
// How far along the picture a ribbon is at t.
const along = (t, near, far) => 3 * (1 - t) ** 2 * t * near + 3 * (1 - t) * t * t * (1 - far) + t ** 3
const bend = (p, a, t) => p[0][a] * (1 - t) ** 3 + 3 * p[1][a] * (1 - t) ** 2 * t + 3 * p[2][a] * (1 - t) * t * t + p[3][a] * t ** 3
const wordsFor = (kin, gen, ids, alone) => (alone ? kin.person(ids[0]).relation : kin.words(gen, ids))

// The people of the way, one under the other in the height there is. Every one has a point. When not
// all of them can be named, the first one and those nearest the branch are.
function hang(n, height, line) {
  const roomy = Math.min(40, height / n)
  if (roomy >= line) return Array.from({ length: n }, (_, i) => ({ at: i * roomy, room: roomy, quiet: false }))
  const bead = clamp((height - 2 * line) / Math.max(1, n - 2), 4, 9),
    named = clamp(Math.floor((height - line - bead * (n - 1)) / (line - bead)), 0, n - 2)
  const out = []
  let at = 0
  for (let i = 0; i < n; i++) {
    const quiet = i > 0 && i < n - named,
      before = i > 0 && !out[i - 1].quiet
    if (i) at += quiet && !before ? bead : (line + (quiet || !before ? bead : line)) / 2
    out.push({ at, room: quiet ? 0 : line, quiet })
  }
  return out
}

// ---------- one line alone ----------
// Everyone stands at a crest or a foot of the line, so the ribbon is level where it meets them, and
// names have the way from one neighbor to the next to themselves. No two bends are alike: how far it
// is to the next person, how high a crest stands and how slowly the ribbon leaves it come from who is
// on the line. So a line looks drawn by hand, and always runs the same way.
function courseOf(route, { step, swell, most, loose, side }) {
  const n = route.length
  // A number from 0 to 1 that belongs to a person; kind tells several of them apart.
  const chance = (i, kind) => {
    let x = 2166136261
    for (const c of kind + ":" + route[i]) x = Math.imul(x ^ c.charCodeAt(0), 16777619)
    x = Math.imul(x ^ (x >>> 15), 2246822519)
    return ((x ^ (x >>> 13)) >>> 0) / 4294967296
  }
  // Long and short in turn, so that two steps together stay near twice the usual one.
  const steps = route.slice(1).map((_, i) => 1 + loose * ((i % 2 ? 0.1 : -0.1) + 0.3 * (chance(i + 1, "step") - 0.5))),
    part = (step * (n - 1)) / (steps.reduce((a, b) => a + b, 0) || 1),
    along = [0]
  for (const s of steps) along.push(along.at(-1) + s * part)
  // The whole line lies on one slow swell of its own.
  const lean = chance(n - 1, "lean") < 0.5 ? -0.62 : 0.62,
    late = 0.15 + 0.35 * chance(n - 1, "late"),
    way = (i) => ((n - 1 - i) % 2 ? -side : side) // side: which way the chosen one stands from the middle
  const across = route.map((_, i) => clamp(swell * (way(i) * (0.5 + 0.95 * chance(i, "deep")) + lean * Math.sin(2 * Math.PI * ((0.8 * i) / Math.max(1, n - 1) + late))), -most, most))
  // From one to the next there is always a clear bend.
  for (let i = 1; i < n; i++) if ((across[i] - across[i - 1]) * way(i) < 0.75 * swell) across[i] = across[i - 1] + way(i) * 0.75 * swell
  return { along, across, level: route.map((_, i) => 0.42 + 0.2 * chance(i, "level")) }
}
export function planTrace(kin, { id, frame }) {
  const route = routeTo(kin, id) || [kin.root],
    down = frame.way === "down",
    n = route.length,
    x0 = frame.left,
    x1 = frame.w - frame.right,
    y0 = frame.top,
    y1 = frame.h - frame.bottom,
    focus = route.at(-1)
  const u0 = down ? y0 + frame.row * 0.6 : x0 + frame.name * 0.5,
    u1 = down ? y1 - frame.row * 0.6 : x1 - frame.name * 0.5,
    v0 = down ? x0 : y0,
    v1 = down ? x1 : y1,
    mid = (v0 + v1) / 2,
    step = n > 1 ? Math.min((u1 - u0) / (n - 1), (u1 - u0) * 0.46) : 0,
    start = (u0 + u1 - step * (n - 1)) / 2,
    // Enough of a wave to look alive, and not so much that it hides which way it goes.
    need = down ? frame.name * 1.15 : frame.row * 1.5,
    most = Math.max(5, (v1 - v0) / 2 - need - 20),
    swell = clamp(Math.min(step * 0.42, (v1 - v0) * 0.15), 5, most),
    g = girth(1, frame) + 8,
    // Where names just fit, everyone stands at the same distance.
    loose = clamp(((2 * step - 10) / (down ? frame.row * 2.4 : frame.name) - 1) / 0.3, 0, 1),
    { along, across, level } = courseOf(route, { step, swell, most, loose, side: down ? 1 : -1 })
  const at = (u, v) => (down ? [v, u] : [u, v])
  const people = [],
    edges = []
  route.forEach((k, i) => {
    const first = (n - 1 - i) % 2 === 0, // the chosen one stands on the near side: above, or on the right
      side = down ? (first ? "right" : "left") : first ? "above" : "below",
      dir = side === "above" || side === "left" ? -1 : 1,
      u = start + along[i],
      v = n > 1 ? mid + across[i] : mid,
      [x, y] = at(u, v)
    const near = v + dir * g,
      far = down ? (dir < 0 ? v0 : v1) : clamp(near + dir * frame.row * 2.2, v0, v1),
      ends = !parentsOf(kin, k).length
    const a = i ? start + along[i - 1] + 5 : down ? y0 : x0,
      b = i < n - 1 ? start + along[i + 1] - 5 : down ? y1 : x1,
      half = Math.min(b - a, down ? frame.row * 2.4 : frame.name * 2) / 2,
      c = clamp(u, a + half, b - half),
      [n0, n1] = near < far ? [near, far] : [far, near]
    people.push({
      ...{ id: k, gen: i, x, y, side, chosen: k === focus && n > 1, onRoute: true, more: i === n - 1 && !ends, ends, twin: twinOf(kin, k), quiet: false },
      room: down ? { x0: n0, y0: c - half, x1: n1, y1: c + half } : { x0: c - half, y0: n0, x1: c + half, y1: n1 },
    })
    if (!i) return
    const [px, py] = edges.length ? edges.at(-1).path[3] : [people[0].x, people[0].y],
      pu = down ? py : px,
      pv = down ? px : py,
      reach = u - pu
    edges.push({ key: k, from: route[i - 1], to: k, path: [at(pu, pv), at(pu + reach * level[i - 1], pv), at(u - reach * level[i], v), at(u, v)], lanes: lanesOf(kin, [{ id: focus, spot: [0, 1] }], k, focus), thin: false })
  })
  return { way: frame.way, focus, base: focus, route, columns: [], people, edges, tail: TAIL }
}
