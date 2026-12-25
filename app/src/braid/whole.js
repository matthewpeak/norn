// The whole family as one river: every outermost known ancestor is a thread that runs through each
// generation down to the start. Where two parents meet, their threads go on together, so a cord is as
// thick as the number of lines in it. Only arithmetic: src/braid/all.js draws it.
//
//   planAll(kin, { frame }) -> { way, cords, threads, places, gens, steps, unit }
//     frame    { w, h, left, right, top, bottom, way }: room to keep clear, for the names at both ends
//     cords    one for each person, from them to their child. That of the first person is the one all
//              lines have wound themselves into; it ends in their own point, at "start".
//              { id, child, gen, n, r, from: [x, y], to: [x, y], side: [across, depth], sure, seed, at }
//              n: the threads in it. r: half its width. side: where it lies in the child's cord as it joins.
//     threads  [{ leaf, family, shade, on: [{ cord, a: [x, z], b: [x, z] }] }] from the far end to the start.
//              a and b: its place in the cord at its two ends, as parts of r, before the cord turns.
//     places   id to { x, y, r, n, gen, ends }
const TIGHT = 0.6 // how fast a cord grows with its threads: 0.5 would keep every thread as thick as it is alone

export const thick = (n, unit) => unit * n ** TIGHT
export function planAll(kin, { frame }) {
  const down = frame.way === "down",
    seen = new Set()
  // Each person once, by the nearer way, as everywhere in the braid.
  function grow(id, gen) {
    seen.add(id)
    const node = { id, gen, kids: [], n: 0, rows: [0, 0] }
    for (const p of kin.parents(id)) if (p != null && !seen.has(p)) node.kids.push(grow(p, gen + 1))
    node.n = node.kids.reduce((s, k) => s + k.n, 0) || 1
    return node
  }
  const tree = grow(kin.root, 0)
  const all = [],
    walk = (node, f) => (f(node), node.kids.forEach((k) => walk(k, f)))
  walk(tree, (q) => all.push(q))
  const gens = Math.max(...all.map((q) => q.gen)),
    u0 = down ? frame.top : frame.left,
    u1 = down ? frame.h - frame.bottom : frame.w - frame.right,
    v0 = down ? frame.left : frame.top,
    v1 = down ? frame.w - frame.right : frame.h - frame.bottom
  // Every branch lies as close to the next one as they can both be at every generation, and no closer.
  // So a line that ends early leaves its place to those that go on, and the page is full of threads.
  // low and high: how far a branch reaches to both sides of its own person, for each generation.
  const AIR = 1,
    apart = (a, b, g) => AIR + (kin.person(a.id).family !== kin.person(b.id).family ? 1.6 : 0) + 0.16 * Math.max(0, 7 - g) // two families, and thick cords, a little more
  function pack(q) {
    q.kids.forEach(pack)
    const [a, b] = q.kids
    q.low = []
    q.high = []
    q.low[q.gen] = q.high[q.gen] = 0
    if (!a) return
    let gap = 0
    if (b) for (let g = q.gen + 1; g < Math.min(a.high.length, b.low.length); g++) gap = Math.max(gap, a.high[g] - b.low[g] + apart(a, b, g))
    // A person stands in the middle of the lines behind them, so the larger stream bends the least.
    const part = b ? b.n ** 0.8 / (a.n ** 0.8 + b.n ** 0.8) : 0
    a.by = -gap * part
    if (b) b.by = gap * (1 - part)
    for (const k of q.kids)
      for (let g = k.gen; g < k.low.length; g++) {
        q.low[g] = Math.min(q.low[g] ?? Infinity, k.low[g] + k.by)
        q.high[g] = Math.max(q.high[g] ?? -Infinity, k.high[g] + k.by)
      }
  }
  pack(tree)
  const least = Math.min(...tree.low),
    most = Math.max(...tree.high),
    cell = (v1 - v0) / (most - least + 1),
    unit = Math.min(cell * 0.28, (v1 - v0) / 640, 1.7),
    // The one cord takes the first stretch. The generations next to it have the thick cords and the
    // wide sweeps, so they get more room than those far out.
    trunk = (u1 - u0) * (down ? 0.18 : 0.17),
    along = (g) => u0 + trunk + (u1 - u0 - trunk) * (g / gens) ** (down ? 0.6 : 0.72)
  function seat(q, v) {
    q.v = v
    q.u = along(q.gen)
    // Lines of one generation do not all break off at the same place.
    if (!q.kids.length) q.u = Math.min(u1, q.u + (chance(q.id) - 0.62) * 0.9 * (along(q.gen) - along(q.gen - 1)))
    q.r = thick(q.n, unit)
    for (const k of q.kids) seat(k, v + k.by * cell)
  }
  seat(tree, v0 + (0.5 - least) * cell)
  const xy = (u, v) => (down ? [v, u] : [u, v]),
    start = xy(u0, tree.v)

  // ---------- how the threads lie in each cord
  const cords = [],
    threads = []
  // Which place a thread has in a cord is the same at every size of the page, so it is worked out once.
  const packed = packs.get(kin) || new Map()
  packs.set(kin, packed)
  // Gives the threads of a cord and where they lie at its lower end, as parts of its radius.
  function lay(q) {
    let set
    if (!q.kids.length) {
      const t = { leaf: q.id, family: kin.person(q.id).family ?? 0, shade: 0, on: [] }
      threads.push(t)
      set = [{ t, x: 0, z: 0 }]
    } else {
      const parts = q.kids.map(lay)
      set = parts.flatMap((p, i) => {
        const k = q.kids[i],
          [x] = k.side
        return p.map(({ t, x: a, z }) => ({ t, x: (x + a * k.r) / q.r, z: (z * k.r) / q.r }))
      })
    }
    const from = set.map((s) => [s.x, s.z]),
      to = packed.get(q.id) || settle(from),
      cord = cords.length
    cords.push({ id: q.id, child: q.child?.id ?? null, gen: q.gen, n: q.n, r: q.r, from: xy(q.u, q.v), to: q.child ? xy(q.child.u, q.child.v) : start, side: q.side || [0, 0], sure: kin.person(q.id).sure, seed: cord, ends: !q.kids.length })
    packed.set(q.id, to)
    return set.map((s, i) => (s.t.on.push({ cord, a: from[i], b: to[i] }), { t: s.t, x: to[i][0], z: to[i][1] }))
  }
  walk(tree, (q) => {
    const [f, m] = q.kids
    q.kids.forEach((k) => (k.child = q))
    if (!f) return
    if (!m) return (f.side = [0, 0])
    const reach = (f.r + m.r) * 0.96,
      part = m.n / (f.n + m.n)
    f.side = [-reach * part, 0]
    m.side = [reach * (1 - part), 0]
  })
  lay(tree)
  const rows = [0, 1, 2, 3].map((f) => threads.filter((t) => t.family === f))
  for (const set of rows) set.forEach((t, i) => (t.shade = set.length > 1 ? (2 * i) / (set.length - 1) - 1 : 0))
  return { way: frame.way, gens, unit, cell, start, steps: Array.from({ length: gens + 1 }, (_, g) => along(g)), cords, threads, places: new Map(all.map((q) => [q.id, { id: q.id, x: xy(q.u, q.v)[0], y: xy(q.u, q.v)[1], r: q.r, n: q.n, gen: q.gen, ends: !q.kids.length }])) }
}
const packs = new WeakMap()
const chance = (n) => {
  const a = Math.sin(n * 12.9898 + 78.233) * 43758.5453
  return a - Math.floor(a)
}
// Two bundles lying side by side draw together into one round cord, everyone staying near their neighbors.
function settle(from) {
  const n = from.length
  if (n === 1) return [[0, 0]]
  const p = from.map((q) => [...q]),
    gap = 1.9 / Math.sqrt(n)
  for (let round = 0; round < 26; round++) {
    for (const q of p) {
      q[0] *= 0.93
      q[1] *= 0.97
    }
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const x = p[j][0] - p[i][0],
          z = p[j][1] - p[i][1],
          d2 = x * x + z * z
        if (d2 >= gap * gap) continue
        const d = Math.sqrt(d2) || 1e-6,
          k = ((gap - d) / d) * 0.5,
          // Two that lie on the same spot part in depth.
          dz = d2 < 1e-9 ? gap * (i % 2 ? 0.5 : -0.5) : z * k
        p[i][0] -= x * k
        p[i][1] -= dz
        p[j][0] += x * k
        p[j][1] += dz
      }
  }
  const far = Math.max(...p.map((q) => Math.hypot(...q)), 0.3)
  return p.map((q) => [(q[0] / far) * 0.93, (q[1] / far) * 0.93])
}
