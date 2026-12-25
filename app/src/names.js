// The names in Current: who is named, where each name sits, and how it stays put.
// "plan" does the thinking, only when something changed. "follow" runs in every frame and
// only moves what was planned, so a name keeps its place beside its anchor while the tree turns.
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const NEAR = 2 // root, parents, grandparents
const PLAIN = "#dbe8ff"
const KEEP = 1e6

// Pixel sizes come from one table of letter widths, so planning never measures text.
const letters = (() => {
  let table
  return (text, size) => {
    if (!table) {
      const g = document.createElement("canvas").getContext("2d")
      g.font = "500 100px Helvetica Neue, Arial, sans-serif"
      table = Object.create(null)
      const wide = (c) => (table[c] = g.measureText(c).width / 100)
      for (const c of " abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789–.,'’“”-") wide(c)
      table.of = wide
    }
    let sum = 0
    for (const c of text) sum += table[c] ?? table.of(c)
    return sum * size
  }
})()

/* family   nodes, byId from indexFamily, and at(node, open) for the anchor of each
   layers   two elements: pins below, tags above
   hooks    goal(read) calls read with the camera where the current move will end
            apart(ids) says what tells people with the same name apart
            pick(id) opens a person */
export function mountNames({ nodes, byId, depth }, at, colors, layers, hooks) {
  const total = nodes.length,
    order = new Map(nodes.map((n, i) => [n.id, i]))
  const woven = new Float32Array(total * 3),
    spread = new Float32Array(total * 3),
    X = new Float32Array(total),
    Y = new Float32Array(total)
  nodes.forEach((n, i) => {
    woven.set(at(n, 0), i * 3)
    spread.set(at(n, 1), i * 3)
  })
  const births = nodes.map((n) => n.birth).sort((a, b) => a - b)
  const deep = Math.max(NEAR + 1, Math.ceil(depth / 2))
  const colorOf = (n) => (n.d < 2 ? PLAIN : colors[n.b])
  const labels = new Map(), // id to label, in the order they were placed
    gone = new Set() // names that left while a hand turned the tree. They wait until it rests.
  let rank = new Map(),
    middle = [[], [], [], []],
    distant = [[], [], [], []]
  let busy = false,
    raf = 0,
    timer = 0,
    clock = 0,
    moved = 0,
    planned = 0,
    pending = false,
    dead = false
  let S = null // the live settings of this frame, see follow()
  const last = new Float64Array(19)
  let lastKeys = []

  function rate(ids) {
    rank = new Map(ids.map((id, i) => [id, i]))
    const score = (n) => rank.get(n.id) ?? KEEP + n.id
    const sort = (test) => [0, 1, 2, 3].map((b) => nodes.filter((n) => n.b === b && test(n.d)).sort((p, q) => score(p) - score(q)))
    middle = sort((d) => d > NEAR && d < deep)
    distant = sort((d) => d >= deep)
  }

  // ---------- where people are on screen
  function spot(i, s, out) {
    const k = i * 3,
      e = s.e,
      o = s.open
    const x = woven[k] + (spread[k] - woven[k]) * o,
      y = woven[k + 1] + (spread[k + 1] - woven[k + 1]) * o,
      z = woven[k + 2] + (spread[k + 2] - woven[k + 2]) * o
    out[0] = s.w * 0.5 + e[0] * x + e[4] * y + e[8] * z + e[12]
    out[1] = s.h * 0.5 - (e[1] * x + e[5] * y + e[9] * z + e[13])
    out[2] = e[2] * x + e[6] * y + e[10] * z + e[14]
    const at = s.focus > 0 ? s.line.indexOf(nodes[i].id) : -1
    if (at >= 0) {
      const p = s.lifted(at, s.length)
      for (let j = 0; j < 3; j++) out[j] += (p[j] - out[j]) * s.focus
    }
    return out
  }
  const pt = [0, 0, 0]
  // A traced line keeps the names of the people still to be born in the chosen year, only fainter.
  const shown = (n) => (n.birth <= S.year || (S.fixed && !S.showYear && S.line.includes(n.id))) && S.wanted(n)

  // ---------- sizes and words
  function measure(L, s, apart) {
    const n = L.n,
      chosen = n.id === s.id && s.selected === n.key
    const roomy = s.w > 470
    // A traced line on a phone has the names on both sides of it: as much of a name as one side can hold.
    const beside = s.fixed && !roomy
    const full = beside ? letters(n.name, s.size) * (chosen ? 1.045 : 1) + 14 < s.w * 0.405 - 17 : (s.fixed || s.zoom > 1.21 || chosen) && (roomy ? n.name.length <= 23 : chosen && n.name.length <= 28)
    let text = full ? n.name : n.short
    if (apart && !(full && apart.name.length < text.length)) text = apart.name
    let years = s.dates && n.years && (beside ? ((s.h - 80) * 2) / Math.max(1, s.line.length - 1) > 46 : s.fixed ? s.h > 340 : chosen || (roomy && (s.zoom > 1.21 || (n.d === NEAR && s.w >= 850)))) ? n.years : ""
    if (apart?.years) years = apart.years
    years = n.note || years
    const size = s.size,
      most = Math.max(52, Math.min(s.w * 0.66, s.w - 40) - 18)
    let wide = letters(text, size) * (chosen ? 1.045 : 1)
    if (wide > most) {
      const chars = [...text]
      while (chars.length > 1 && letters(chars.join("") + "…", size) > most) chars.pop()
      text = chars.join("").trim() + "…"
      wide = letters(text, size)
    }
    wide = Math.max(wide, years ? letters(years, 12) * 1.03 : 0)
    return {
      text,
      years,
      chosen,
      w: Math.ceil(wide) + (beside ? 14 : chosen ? 25 : 18),
      h: Math.max(24, Math.ceil(size * 1.18 + (chosen ? 14 : 10) + (years ? 16 : 0))),
    }
  }

  // ---------- geometry of one arrangement
  const hits = (ax, ay, aw, ah, bx, by, bw, bh, pad) => Math.abs(ax - bx) < (aw + bw) * 0.5 + pad && Math.abs(ay - by) < (ah + bh) * 0.5 + pad
  const side = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
  const crossed = (a, b) =>
    side(a.x, a.y, a.ex, a.ey, b.x, b.y) * side(a.x, a.y, a.ex, a.ey, b.ex, b.ey) < 0 &&
    side(b.x, b.y, b.ex, b.ey, a.x, a.y) * side(b.x, b.y, b.ex, b.ey, a.ex, a.ey) < 0
  // Whether the line from an anchor to its name touches a box.
  function through(l, cx, cy, w, h) {
    const x = l.x - cx,
      y = l.y - cy,
      dx = l.ex - l.x || 1e-6,
      dy = l.ey - l.y || 1e-6
    const a = (-w * 0.5 - x) / dx,
      b = (w * 0.5 - x) / dx,
      c = (-h * 0.5 - y) / dy,
      d = (h * 0.5 - y) / dy
    return Math.max(0, Math.min(a, b), Math.min(c, d)) < Math.min(1, Math.max(a, b), Math.max(c, d))
  }
  // Where the leader meets the box: straight up or down when it can, else the nearest point.
  function meet(l, bx, by, w, h) {
    l.ex = clamp(l.x, bx - w * 0.5 + 6, bx + w * 0.5 - 6)
    l.ey = clamp(l.y, by - h * 0.5, by + h * 0.5)
    if (Math.abs(l.y - by) <= h * 0.5) l.ex = clamp(l.x, bx - w * 0.5, bx + w * 0.5)
    return l
  }

  // ---------- planning
  // Decides who is named and where, for the picture the camera is heading for.
  //   fresh   choose from the top of the list. Otherwise people already named come first.
  //   locked  the hand is still on the tree: leave every visible name exactly where it is.
  function plan(s, fresh, locked) {
    planned = performance.now()
    if (!locked) gone.clear()
    const thin = s.w < 565,
      EDGE = Math.min(18, s.h * 0.05), // the picture fades out at the top and bottom
      margin = thin ? 5 : 12,
      top = s.open > 0.6 && !s.fixed && s.w > 620 ? 24 : EDGE
    const inView = (i) => X[i] > 2 && X[i] < s.w - 2 && Y[i] > 14 && Y[i] < s.h - 14
    for (let i = 0; i < total; i++)
      if (shown(nodes[i])) {
        spot(i, s, pt)
        X[i] = pt[0]
        Y[i] = pt[1]
      } else X[i] = -1e4
    const blocks = []
    if (s.showYear && !s.fixed) {
      const w = thin ? Math.max(154, s.w * 0.4) : s.w * 0.32
      blocks.push({ bx: w * 0.5, by: s.h * 0.48, w, h: Math.max(141, s.w * 0.205) })
    }
    const placed = [],
      done = new Set()
    let budget = 70 // places looked for without success, so a crowded picture costs no more than an empty one
    // The names a visitor looks for first. Nobody else's name may cover their anchors.
    const guard = []
    const chosen = byId[s.id]
    if (s.fixed) for (const id of s.line) guard.push(order.get(id))
    else {
      for (const id of [s.id, 1, 2, 3, 4, 5, 6, 7]) if (byId[id]) guard.push(order.get(id))
      for (const row of distant) if (row[0] && rank.has(row[0].id)) guard.push(order.get(row[0].id))
    }
    const old = new Map(labels)

    function fits(i, box, bx, by, strict, among) {
      const x = X[i],
        y = Y[i],
        { w, h } = box
      if (bx - w * 0.5 < margin - 1 || bx + w * 0.5 > s.w - margin + 1 || by - h * 0.5 < top - 1 || by + h * 0.5 > s.h - EDGE - 3) return false
      if (Math.abs(bx - x) < w * 0.5 + 4 && Math.abs(by - y) < h * 0.5 + 6) return false
      for (const r of blocks) if (hits(bx, by, w, h, r.bx, r.by, r.w, r.h, 4)) return false
      for (const r of among) if (hits(bx, by, w, h, r.bx, r.by, r.w, r.h, 4)) return false
      if (!strict) return true
      const mine = meet({ x, y }, bx, by, w, h)
      for (const r of among) {
        if (hits(bx, by, w, h, r.x, r.y, 8, 8, 2) || through(r, bx, by, w + 4, h + 4)) return false
        if (through(mine, r.bx, r.by, r.w + 4, r.h + 4) || through(mine, r.x, r.y, 13, 13) || through(r, x, y, 13, 13) || crossed(mine, r)) return false
      }
      return true
    }
    function seat(i, box, had, forced) {
      const x = X[i],
        y = Y[i],
        { w, h } = box,
        n = nodes[i]
      // Under a hand a name never changes place. One that meets another steps out in move().
      if (had && locked) return [x + had.dx, y + had.dy]
      // Already named: the place beside the anchor stays the same for as long as it works.
      if (had?.on && !fresh && fits(i, box, x + had.dx, y + had.dy, true, placed)) return [x + had.dx, y + had.dy]
      const tries = []
      const offer = (dx, dy, cost = 0) => tries.push([x + dx, y + dy, cost])
      const out = x < s.w * 0.5 ? -1 : 1,
        way = y < s.h * 0.51 ? -1 : 1
      if (had?.on) offer(had.dx, had.dy, -26)
      if (s.fixed) {
        const alt = s.line.indexOf(n.id) % 2 ? 1 : -1
        offer(0, alt * (31 + h / 2), -80)
        offer(0, -alt * (30 + h / 2), -49)
      }
      const reach = h * 0.5 + (thin ? 14 : 26)
      for (const v of [way, -way]) {
        const c = v === way ? -9 : 0
        for (const more of [0, 16, 36, 60]) {
          offer(0, v * (reach + more), c + more * 0.2)
          offer(out * w * 0.3, v * (reach + more + 4), c + 3 + more * 0.2)
          offer(-out * w * 0.3, v * (reach + more + 4), c + 3 + more * 0.2)
        }
        offer(out * (w * 0.5 + 13), v * 13)
        offer(-out * (w * 0.5 + 14), v * 19)
        offer(out * (w * 0.5 + 24), v * 34)
        offer(-out * (w * 0.5 + 24), v * 34)
      }
      const far = s.fixed ? 170 : (thin ? 74 : 112) + (forced ? 40 : 0)
      for (const strict of forced ? [true, false] : [true]) {
        let best = null,
          low = 1e9
        for (const [tx, ty, cost] of tries) {
          const bx = clamp(tx, w * 0.5 + margin, s.w - w * 0.5 - margin),
            by = clamp(ty, h * 0.5 + top, s.h - h * 0.5 - EDGE - 4)
          const len = Math.hypot(bx - x, by - y)
          let c = len + cost
          if (c >= low || len > far + w * 0.25) continue
          if (!fits(i, box, bx, by, strict, placed)) continue
          for (const j of guard) if (j !== i && !done.has(nodes[j].id) && hits(bx, by, w, h, X[j], Y[j], 6, 6, 4)) c += 30
          if (c < low) {
            low = c
            best = [bx, by]
          }
        }
        if (best) return best
      }
      return null
    }
    // Names one person, if there is a clear place. People who share a name get longer names.
    function add(id, forced) {
      const i = order.get(id)
      if (i == null || done.has(id) || (locked && gone.has(id)) || !shown(nodes[i]) || !inView(i)) return false
      const n = nodes[i],
        gap = s.fixed ? 0 : forced ? 10 : thin ? 15 : 21
      for (const r of placed) if (Math.abs(r.x - X[i]) < gap && Math.abs(r.y - Y[i]) < gap && Math.hypot(r.x - X[i], r.y - Y[i]) < gap) return false
      if (!forced && budget <= 0) return false
      const mine = { i, id, n, x: X[i], y: Y[i] }
      const alike = placed.filter((r) => r.n.short === n.short)
      let grown = null
      if (alike.length) {
        // One person can hold two places in the tree. Naming them once is enough.
        if (!forced && alike.some((r) => r.n.name === n.name && r.n.years === n.years)) return false
        const say = hooks.apart([...alike.map((r) => r.n.key), n.key])
        mine.apart = say.get(n.key)
        grown = []
        for (const r of alike) {
          const g = { ...r, ...measure(r, s, say.get(r.n.key)), apart: say.get(r.n.key) }
          const rest = placed.filter((q) => q !== r)
          if ((g.w !== r.w || g.h !== r.h) && !fits(r.i, g, r.bx, r.by, !r.loose, rest)) {
            placed.splice(placed.indexOf(r), 1)
            const p = locked ? null : seat(r.i, g, null, r.forced)
            placed.push(r)
            if (!p) {
              if (forced) continue
              return false
            }
            g.bx = p[0]
            g.by = p[1]
          }
          grown.push([r, g])
        }
      }
      const before = grown?.map(([r]) => ({ ...r }))
      grown?.forEach(([r, g]) => meet(Object.assign(r, g), r.bx, r.by, r.w, r.h))
      Object.assign(mine, measure(mine, s, mine.apart))
      const p = seat(i, mine, old.get(id), forced)
      if (!p) {
        budget--
        grown?.forEach(([r], k) => Object.assign(r, before[k]))
        return false
      }
      mine.bx = p[0]
      mine.by = p[1]
      mine.forced = forced
      meet(mine, p[0], p[1], mine.w, mine.h)
      placed.push(mine)
      done.add(id)
      return true
    }

    // A traced line on a phone is laid out as a whole: each name at the height of its anchor, in turn
    // on the left and the right. If there is no room for all, some in between give way, never an end.
    function alongside() {
      const all = s.line.filter((id) => order.has(id) && shown(byId[id])).map((id) => ({ i: order.get(id), id, n: byId[id], x: X[order.get(id)], y: Y[order.get(id)], forced: true }))
      if (!all.length) return
      for (let kept = all.length; ; kept--) {
        const row = kept === all.length ? all : Array.from({ length: kept }, (_, k) => all[Math.round((k * (all.length - 1)) / (kept - 1))])
        let fit = true
        row.forEach((r, k) => {
          const alike = row.filter((q) => q.n.short === r.n.short)
          r.apart = alike.length > 1 ? hooks.apart(alike.map((q) => q.n.key)).get(r.n.key) : undefined
          Object.assign(r, measure(r, s, r.apart))
          r.bx = clamp(r.x + (k % 2 ? 1 : -1) * (r.w * 0.5 + 12), r.w * 0.5 + margin, s.w - margin - r.w * 0.5)
          r.by = Math.min(s.h - EDGE - 4 - r.h * 0.5, Math.max(r.y, top + r.h * 0.5))
          // Clear of the names below it, on its own side and where the line swings under the other.
          for (const q of row.slice(0, k)) if (Math.abs(q.bx - r.bx) < (q.w + r.w) * 0.5 + 2) r.by = Math.min(r.by, q.by - (q.h + r.h) * 0.5 - 2)
          fit &&= r.by >= top + r.h * 0.5
        })
        if (!fit && kept > 2) continue
        for (const r of row) placed.push(meet(r, r.bx, r.by, r.w, r.h))
        return
      }
    }
    if (s.fixed && thin) alongside()
    // Both ends first: nobody between them may take their place.
    else if (s.fixed) for (const id of [s.line.at(-1), s.line[0], ...s.line.slice(1, -1).reverse()]) add(id, true)
    else {
      const extra = s.zoom > 1.02 ? Math.round((s.zoom - 1) * 11) : 0
      const room = s.showYear ? Math.max(4, Math.round(s.w / 112)) : Math.max(5, Math.round((s.w * s.h) / 9000))
      const limit = Math.min(s.count + extra, room + extra)
      const picked = s.selected === chosen.key && s.id !== 1
      if (locked) for (const L of labels.values()) add(L.id, true)
      if (s.link) for (const id of s.link) add(id, true)
      if (picked) add(s.id, true)
      // Grandparents before parents: when there is room for only a few, one name for each family helps most.
      const close = s.grouped ? [1, 4, 5, 6, 7] : placed.length + 5 > limit ? [4, 5, 6, 7] : [1, 4, 5, 6, 7, 2, 3]
      for (const id of close) if (placed.length < limit) add(id, true)
      if (extra) for (const id of [s.id * 2, s.id * 2 + 1, s.id >> 1, s.id ^ 1]) if (id > 1 && placed.length < limit) add(id)
      // Take turns between the families, and prefer a generation nobody on screen speaks for yet.
      const kept = (n) => !fresh && old.get(n.id)?.on
      const line = new Set(picked ? s.line : [])
      const queues = (rows, loose) =>
        rows.map((row) => {
          const list = row.filter((n) => !done.has(n.id) && (loose || rank.has(n.id) || line.has(n.id)) && inView(order.get(n.id)))
          return fresh && !line.size ? list : list.sort((a, b) => (kept(b) ? 2 : 0) + line.has(b.id) - (kept(a) ? 2 : 0) - line.has(a.id))
        })
      const wave = (rows, quota, tries, skip) => {
        let left = quota
        for (let round = 0; left > 0 && rows.some((r) => r.length); round++)
          for (let b = 0; b < 4 && left > 0; b++) {
            if (!round && skip?.has(b)) continue
            for (let t = 0; t < tries && rows[b].length; t++) {
              let at = 0
              if (!kept(rows[b][0]) && !line.has(rows[b][0].id)) {
                const free = (n) => !placed.some((r) => r.n.d === n.d)
                while (at < 5 && at < rows[b].length && !free(rows[b][at])) at++
                if (at === 5 || at === rows[b].length) at = 0
              }
              const [n] = rows[b].splice(at, 1)
              if (add(n.id)) {
                left--
                break
              }
            }
          }
        return left
      }
      const has = (test) => placed.filter((r) => test(r.n.d))
      const rest = Math.max(0, limit - has((d) => d <= NEAR).length)
      const share = Math.ceil(rest / 2),
        far = has((d) => d >= deep),
        mid = has((d) => d > NEAR && d < deep)
      if (limit > placed.length) {
        wave(queues(distant), Math.min(limit - placed.length, share - far.length), 9, new Set(far.map((r) => r.n.b)))
        wave(queues(middle), Math.min(limit - placed.length, rest - share - mid.length), 9, new Set(mid.map((r) => r.n.b)))
        // Slots nobody could fill go to whoever is next, in either part of the tree.
        for (const loose of [false, true]) {
          if (placed.length >= limit || budget <= 0) break
          const all = queues(distant, loose).map((row, b) => {
            const other = queues(middle, loose)[b],
              mix = []
            for (let i = 0; i < Math.max(row.length, other.length); i++) mix.push(...[row[i], other[i]].filter(Boolean))
            return mix.slice(0, 26)
          })
          wave(all, limit - placed.length, 26)
        }
        for (const id of [2, 3]) if (s.grouped && placed.length < limit) add(id)
      }
    }
    commit(placed, s, locked)
  }

  function commit(placed, s, locked) {
    const names = new Set(placed.map((r) => r.id)),
      before = new Map(labels)
    for (const [id, L] of before) {
      if (names.has(id)) continue
      drop(L)
      if (locked) gone.add(id)
    }
    labels.clear()
    for (const r of placed) {
      let L = before.get(r.id)
      const dx = r.bx - r.x,
        dy = r.by - r.y
      if (!L) {
        L = { id: r.id, i: r.i, n: r.n, ox: dx, oy: dy, x: 1e9, y: 1e9, px: 1e9, py: 1e9, on: true, lx: 1e9, ly: 1e9 }
        build(L)
      } else if (!L.on || s.still) {
        L.ox = dx
        L.oy = dy
      }
      Object.assign(L, { dx, dy, w: r.w, h: r.h, on: true })
      dress(L, r)
      labels.set(L.id, L)
    }
  }
  // ---------- the elements
  function build(L) {
    const { n } = L,
      hue = colorOf(n)
    const tag = document.createElement("button")
    tag.type = "button"
    tag.dataset.id = n.id
    tag.setAttribute("aria-label", "Select " + n.name + (n.note || n.years ? ", " + (n.note || n.years) : ""))
    tag.onclick = () => hooks.pick(n.id)
    if (n.d >= 2) tag.dataset.line = n.b
    tag.style.setProperty("--key", hue)
    const pin = document.createElement("div")
    pin.dataset.id = n.id
    if (n.d >= 2) pin.dataset.line = n.b
    pin.style.setProperty("--key", hue)
    pin.append(document.createElement("i"), document.createElement("b"))
    let next = null
    for (const t of layers.tags.children)
      if (+t.dataset.id > n.id) {
        next = t
        break
      }
    layers.tags.insertBefore(tag, next)
    layers.pins.append(pin)
    L.tag = tag
    L.pin = pin
  }
  function dress(L, r) {
    const words = r.text + "|" + r.years
    if (L.words !== words) {
      L.words = words
      L.tag.textContent = r.text
      if (r.years) {
        const small = document.createElement("small")
        small.textContent = r.years
        L.tag.append(small)
      }
      if (r.text.endsWith("…")) L.tag.setAttribute("data-tooltip", L.n.name)
      else L.tag.removeAttribute("data-tooltip")
    }
    if (L.tw !== r.w || L.th !== r.h) {
      L.tag.style.width = r.w + "px"
      L.tag.style.height = r.h + "px"
      L.tw = r.w
      L.th = r.h
    }
    L.chosen = r.chosen
    look(L)
  }
  function look(L) {
    const face = (L.chosen ? " chosen" : "") + (L.on ? "" : " off") + (S?.link?.includes(L.id) ? " linked" : "") + (S && L.n.birth > S.year ? " later" : "")
    if (L.face === face) return
    L.face = face
    L.tag.className = "pc-person" + face
    L.pin.className = "pc-pin" + face
    L.tag.setAttribute("aria-pressed", String(!!L.chosen))
  }
  function drop(L) {
    L.on = false
    look(L)
    L.tag.inert = true
    setTimeout(() => {
      L.tag.remove()
      L.pin.remove()
    }, 170)
  }

  // ---------- every frame
  function move(s, going) {
    const now = performance.now(),
      pull = s.still ? 1 : 1 - Math.exp(-Math.min(60, now - clock) / 70)
    clock = now
    busy = false
    // Along another line the same person stands elsewhere. The name goes there from where it is.
    const other = s.focus > 0.5 && lead !== s.id && !s.still
    lead = s.id
    const visible = []
    for (const L of labels.values()) {
      spot(L.i, s, pt)
      if (other && L.on && L.x < 1e8) {
        L.ox = L.x - pt[0]
        L.oy = L.y - pt[1]
      }
      L.ox += (L.dx - L.ox) * pull
      L.oy += (L.dy - L.oy) * pull
      if (Math.abs(L.dx - L.ox) + Math.abs(L.dy - L.oy) < 0.4) {
        L.ox = L.dx
        L.oy = L.dy
      } else busy = true
      const x = pt[0],
        y = pt[1],
        bx = x + L.ox,
        by = y + L.oy
      // On the way to the planned picture two names may meet. The less important one steps out until it is over.
      if (going || busy) {
        let clear = bx - L.w * 0.5 > -1 && bx + L.w * 0.5 < s.w + 1 && by - L.h * 0.5 > -1 && by + L.h * 0.5 < s.h + 1
        if (clear) for (const o of visible) if (hits(bx, by, L.w, L.h, o.bx, o.by, o.w, o.h, 1)) clear = false
        if (!clear && L.on) {
          L.on = false
          look(L)
        }
      } else if (!L.on) {
        L.on = true
        look(L)
      }
      if (L.on) {
        L.bx = bx
        L.by = by
        visible.push(L)
      }
      if (Math.abs(x - L.px) + Math.abs(y - L.py) > 0.04) {
        L.px = x
        L.py = y
        L.pin.style.transform = "translate(" + x.toFixed(2) + "px," + y.toFixed(2) + "px)"
      }
      if (Math.abs(bx - L.x) + Math.abs(by - L.y) > 0.04) {
        L.x = bx
        L.y = by
        L.tag.style.transform = "translate(" + (bx - L.w * 0.5).toFixed(2) + "px," + (by - L.h * 0.5).toFixed(2) + "px)"
      }
      if (L.lx !== L.ox || L.ly !== L.oy || L.lw !== L.w || L.lh !== L.h) {
        L.lx = L.ox
        L.ly = L.oy
        L.lw = L.w
        L.lh = L.h
        const m = meet({ x: 0, y: 0 }, L.ox, L.oy, L.w, L.h)
        L.pin.firstChild.style.transform = "rotate(" + Math.atan2(m.ey, m.ex).toFixed(4) + "rad) scaleX(" + Math.hypot(m.ex, m.ey).toFixed(2) + ")"
      }
    }
  }
  const same = (keys) => keys.length === lastKeys.length && keys.every((k, i) => k === lastKeys[i])
  // s: matrix e, open, focus, zoom, w, h, year, line, length (of the line as it is spread out), link, id, selected, count, dates, showYear, grouped,
  //    size, still (no motion wanted), move (the running camera move or null), home (camera at rest position)
  function follow(s) {
    if (dead) return
    S = s
    s.fixed = s.focus > 0.55
    let changed = false
    for (let k = 0; k < 16; k++) if (last[k] !== s.e[k]) (changed = true), (last[k] = s.e[k])
    if (last[16] !== s.open || last[17] !== s.focus) (changed = true), (last[16] = s.open), (last[17] = s.focus)
    const now = performance.now()
    if (changed) moved = now
    const born = count(s.year)
    const keys = [s.link, s.id, s.selected, s.trace, s.separated, s.branch, s.count, s.dates, s.showYear, s.w, s.h, s.rating]
    if (s.rating !== lastKeys[11]) rate(s.rating || [])
    if (!same(keys)) {
      lastKeys = keys
      lastMove = s.move
      lastBorn = born
      ahead(true)
    } else if (s.move !== lastMove) {
      lastMove = s.move
      if (s.move) ahead(s.home)
    } else if (born !== lastBorn) {
      // While the years play, people are born in most frames. Three times a second is enough to name them.
      if (now - planned > 330) {
        lastBorn = born
        ahead(!s.showYear) // names already up stay up while their share of the slots lasts
      } else wake()
      for (const L of labels.values())
        if (L.on && !shown(L.n)) {
          labels.delete(L.id)
          drop(L)
        }
    } else if (changed && !s.move && now - planned > 300 && !soon)
      // Under a finger the names are chosen again beside the frame, not in it, so the picture keeps up.
      soon = setTimeout(() => {
        soon = 0
        if (!dead && S) plan(S, false, true)
      })
    move(s, !!s.move || now - moved < 120)
    if (now - moved < 120 || s.move) wake()
    else if (busy) glide()
  }
  let lead = 0, // whose line the names stood along in the last frame
    soon = 0,
    lastMove = null,
    lastBorn = -1
  function count(year) {
    let lo = 0,
      hi = total
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (births[m] <= year) lo = m + 1
      else hi = m
    }
    return lo
  }
  function ahead(fresh) {
    const now = S
    hooks.goal((s) => {
      S = s
      s.fixed = s.focus > 0.55
      plan(s, fresh, false)
    })
    S = now
  }
  // After the last frame of a move: settle into the best arrangement, then stop.
  function wake() {
    if (pending || dead) return
    pending = true
    timer = setTimeout(rest, 140)
  }
  function rest() {
    pending = false
    if (dead || !S) return
    const now = performance.now()
    if (hooks.moving() || now - moved < 120) return wake()
    const born = count(S.year)
    if (lastBorn !== born) {
      lastBorn = born
      plan(S, !S.showYear, false)
    } else plan(S, S.home, false)
    glide()
  }
  function glide() {
    if (!raf && !dead) raf = requestAnimationFrame(step)
  }
  function step() {
    raf = 0
    if (dead || document.hidden) return
    move(S, false)
    if (busy) glide()
  }
  // Puts every name in its seat at once.
  function settle() {
    for (const L of labels.values()) {
      L.ox = L.dx
      L.oy = L.dy
    }
    if (S) move(S, false)
  }
  return {
    follow,
    settle,
    has: (id) => !!labels.get(id)?.on,
    // The person whose anchor is nearest to a point, for hover and for a tap beside a name.
    near(x, y, reach) {
      let id = null
      if (S)
        for (let i = 0; i < total; i++) {
          const n = nodes[i]
          if (!shown(n) || (S.fixed && !S.line.includes(n.id))) continue
          spot(i, S, pt)
          const d = Math.hypot(pt[0] - x, pt[1] - y)
          if (d < reach) {
            reach = d
            id = n.id
          }
        }
      return id
    },
    spot: (id, s) => spot(order.get(id), s, [0, 0, 0]),
    destroy() {
      dead = true
      cancelAnimationFrame(raf)
      clearTimeout(timer)
      clearTimeout(soon)
      labels.clear()
    },
  }
}
