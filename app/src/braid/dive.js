// The way from the whole family to one person, and back: one body of silk. Every thread has a place in
// the far picture and one in the braid's, and this file says which, and when each sets off. Only
// arithmetic; all.js has the chip do it, and far.js runs the clock.
//
// Time here runs from 0, the far picture, to END, the braid. Back out is the same way from its end.
//
//   planDive({ plan, kin, chosen, silk, lines }) -> null when the braid has nothing to hand over, else
//     ways     for each thread in each cord eight numbers:
//              its kind, 0 passes by, 1 lies in the braid (1.25: the last that does), 2 leads on beyond it; the lane it lies in, its
//              middle there and half its width, in half lanes; then
//              1: where on the lane it lies at its far end and its near one, 0 to 1, and when each sets off
//              2: where the lane ends in the far plan, x and y, and the same two times
//              0: to which side it goes, -1 or 1
//     fibers   for each fiber of each lane [thread in cord, order, ...eight numbers from silk.js]
//     path     the course of the chosen line in the far plan, across, at even steps along from path0
//     late     id to when that person's place sets off
//     spot     id to where they stand in the braid
import { bound } from "../shared.js"

export const END = 1.5,
  SPAN = 0.62, // how long each thread is on its way
  OPENS = 0.32, // when the first one sets off
  OVER = [1.17, 1.44] // while the one picture gives way to the other, which by then are the same
export const PATH = 33
export const soft = (t) => ((t = bound(t, 0, 1)), t * t * (3 - 2 * t))
export const come = (late, t) => soft((t - late) / SPAN)

export function planDive({ plan, kin, chosen, silk, lines }) {
  if (!silk?.lanes.length) return null
  const down = plan.way === "down",
    of = new Map(), // whose lanes
    behind = new Map() // child to parents in the braid's picture
  silk.lanes.forEach((l, i) => {
    if (!of.has(l.person)) of.set(l.person, [])
    of.get(l.person).push({ ...l, i })
    if (!behind.has(l.child)) behind.set(l.child, new Set())
    behind.get(l.child).add(l.person)
  })
  // Someone with two places in the tree stands in the far picture at one of them.
  const here = (id) => (of.has(id) || behind.has(id) ? id : (kin.same(id).find((k) => of.has(k) || behind.has(k)) ?? id)),
    who = here(chosen)

  // When each sets off: the chosen person first, then outward, one generation after the other. The way
  // back to the start goes before them, so that it is hardly ever off the page, and all of it at once:
  // seen this close its places are far apart, and a small difference in time would bend it into a hook.
  const child = new Map(silk.lanes.map((l) => [l.person, l.child])),
    late = new Map(),
    chain = [who]
  while (child.get(chain.at(-1)) != null) chain.push(child.get(chain.at(-1)))
  const queue = chain.map((id, i) => (late.set(id, i ? 0.05 : OPENS), id))
  for (const id of queue)
    for (const next of behind.get(id) || [])
      if (!late.has(next)) {
        late.set(next, Math.max(OPENS, late.get(id)) + 0.085)
        queue.push(next)
      }
  const most = Math.max(...late.values()) - OPENS,
    pace = most > 0 ? Math.min(1, (OVER[0] - 0.02 - SPAN - OPENS) / most) : 1
  for (const [id, t] of late) if (t > OPENS) late.set(id, OPENS + (t - OPENS) * pace)

  // ---------- each thread
  const total = plan.threads.reduce((n, t) => n + t.on.length, 0),
    ways = new Float32Array(total * 8),
    inLane = silk.lanes.map(() => []), // the threads that share a lane, first to last
    kept = new Set(), // cords with silk that goes on into the braid
    starts = []
  let k = 0
  const course = plan.threads.map((t) => {
    starts.push(k)
    k += t.on.length
    const ids = t.on.map(({ cord }) => here(plan.cords[cord].id)),
      tip = ids.findIndex((id) => of.has(id))
    // It has to come in at the outer end of the picture. One that joins on the way back passes by.
    if (tip < 0 || behind.has(ids[tip])) return null
    const line = (of.get(ids[tip]).find((l) => l.line === ids[tip]) || of.get(ids[tip])[0]).line
    return { ids, tip, line }
  })
  course.forEach((c, ti) => {
    if (!c) return
    const { ids, tip, line } = c
    const lie = (j, lane, mid, half, t0, t1, a, b) => ways.set([j === tip ? 1.25 : 1, lane, mid, half, t0, t1, a, b], (starts[ti] + j) * 8)
    let last = 0,
      then = OPENS
    for (let j = tip; j < ids.length; ) {
      const lane = of.get(ids[j])?.find((l) => l.line === line),
        // The way back leaves people out who are here. Their cords share the one stretch there. The one
        // cord that ends at the start lies on the first stretch as well, so it comes undone and is not lost.
        till = lane ? ids.indexOf(here(lane.child), j + 1) : -1,
        n = till < 0 ? 1 : till - j + (till === ids.length - 1 ? 1 : 0),
        [a, b] = lane ? [late.get(ids[j]) ?? OPENS, late.get(lane.child) ?? OPENS] : [then, then],
        full = lane ? (j === tip ? 1 : lane.end) : 0,
        parts = []
      if (lane) last = lane.i
      for (let i = 0; i < n; i++) {
        kept.add(plan.threads[ti].on[j + i].cord)
        parts.push(starts[ti] + j + i)
        lie(j + i, last, 0, 1, full * (1 - i / n), full * (1 - (i + 1) / n), a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n)
      }
      if (lane) inLane[lane.i].push({ parts, ti })
      then = b
      j += n
    }
    const at = plan.places.get(plan.cords[plan.threads[ti].on[tip].cord].id),
      own = late.get(ids[tip]) ?? OPENS,
      lane = ways[(starts[ti] + tip) * 8 + 1]
    for (let j = 0; j < tip; j++) ways.set([2, lane, 0, 1, at.x, at.y, own, own], (starts[ti] + j) * 8)
  })
  // Side by side in their lane, in the order in which they come from the far picture.
  inLane.forEach((set) => {
    set.sort((a, b) => (down ? b.ti - a.ti : a.ti - b.ti))
    set.forEach(({ parts }, i) => parts.forEach((k) => ways.set([((i + 0.5) / set.length) * 2 - 1, 1 / set.length], k * 8 + 2)))
  })
  course.forEach((c, ti) => {
    if (!c) return
    // The one cord, and what leads on beyond the picture, keep the place that the thread has next to them.
    const from = (j) => ways.slice((starts[ti] + j) * 8 + 2, (starts[ti] + j) * 8 + 4)
    for (let j = 0; j < c.tip; j++) ways.set(from(c.tip), (starts[ti] + j) * 8 + 2)
    if (!of.has(c.ids.at(-1))) ways.set(from(c.ids.length - 2), (starts[ti] + c.ids.length - 1) * 8 + 2)
  })
  // Everybody else goes to the side on which they join the threads that stay.
  const v = (cord) => plan.places.get(plan.cords[cord].id)[down ? "x" : "y"],
    stays = new Map([...kept].map((cord) => [plan.cords[cord].child, cord]))
  plan.threads.forEach((t, ti) => {
    if (course[ti]) return
    const at = t.on.findIndex(({ cord }) => kept.has(cord)),
      own = at > 0 ? t.on[at - 1].cord : t.on[0].cord,
      beside = at < 0 ? null : (stays.get(plan.cords[t.on[at].cord].id) ?? t.on[at].cord),
      side = beside == null ? (ti * 2 < plan.threads.length ? -1 : 1) : v(own) < v(beside) || (v(own) === v(beside) && ti % 2) ? -1 : 1
    for (let j = 0; j < t.on.length; j++) ways.set([0, 0, 0, 0, side, 0, 0, 0], (starts[ti] + j) * 8)
  })

  // ---------- each fiber of the braid belongs to one of the threads
  const fibers = []
  silk.lanes.forEach((l, i) => {
    const set = inLane[i],
      b = l.bundle,
      most = Math.max(l.known.share, l.led.share)
    if (set.length)
      for (let f = 0; f < silk.fibers; f++) {
        if (b[f * 8 + 7] > most) continue
        for (const part of set[bound(Math.floor(((b[f * 8] + 1) / 2) * set.length), 0, set.length - 1)].parts) fibers.push([part, f / silk.fibers, ...b.subarray(f * 8, f * 8 + 8)])
      }
  })

  // ---------- the course of the chosen line
  const cordOf = new Map(plan.cords.map((c, i) => [c.id, i])),
    points = []
  for (let id = plan.places.has(chosen) ? chosen : kin.root; id != null; id = plan.cords[cordOf.get(id)].child) points.push(...lines[cordOf.get(id)].map((p) => (down ? [p[1], p[0]] : p)))
  points.sort((a, b) => a[0] - b[0])
  const u0 = points[0][0],
    step = Math.max(1e-3, points.at(-1)[0] - u0) / (PATH - 1),
    path = []
  for (let i = 0, j = 0; i < PATH; i++) {
    const u = u0 + step * i
    while (j < points.length - 2 && points[j + 1][0] < u) j++
    const [a, b] = [points[j], points[j + 1] || points[j]],
      f = bound((u - a[0]) / (b[0] - a[0] || 1), 0, 1)
    path.push(a[1] + (b[1] - a[1]) * f)
  }
  return { silk, ways, fibers, path, path0: u0, step, late: (id) => late.get(here(id)) ?? null, spot: (id) => silk.spots.get(here(id)) ?? null, chosen, kept }
}
