// The whole family from far away: every known line as one thread, and all of them wound into one cord.
// whole.js says where they run, all.js draws them, and this file has the names, the hand and the way
// from here to the braid and back.
//
// mountFar(host, options) -> the calls app.js and passage.js use, as the braid has them
//   options   THREE, kin, initial, and what the page is told:
//             onChoose(id)   someone was pressed, or looked at from so near that the braid takes over
//             onBackground() onMoved(away) onLost()
//             onThere()      the picture has arrived and covers the braid
//             nameApart(ids) names for people who share one
//             braid()        the braid as it is mounted beside this: lanes(), names(), where(), ready()
//             onHides()      whether this picture hides the braid has changed: see hides()
//   go(on, meet, ms)   comes in from the braid, or leaves for it. meet: where someone stands there and
//             somebody beside them, { id, x, y, other, bx, by }: see meetingPlace() in app.js. ms 0: at once.
import { clock } from "../pulse.js"
import { panZoom } from "../gestures.js"
import { bound, coarse, el, reducedMotion, setText, sharpness } from "../shared.js"
import { onEase } from "../ease.js"
import { planAll } from "./whole.js"
import { mountAll } from "./all.js"
import { planDive, come, soft, END, OPENS, OVER } from "./dive.js"
import { halves, width } from "./words.js"

const CLOSEST = 7 // nearer than this the braid takes over
const AIR = 7 // pixels between two names
const smooth = (t) => t * t * (3 - 2 * t)
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1)

export function mountFar(host, options) {
  const { kin } = options,
    root = kin.root
  const stage = el(host, "div", "far"),
    canvas = el(stage, "canvas", "far-silk"),
    list = el(stage, "ul", "far-people")
  stage.hidden = true
  canvas.setAttribute("aria-hidden", "true")
  list.setAttribute("aria-label", "Every known line of the family")
  const silk = mountAll(canvas, { THREE: options.THREE, coarse: coarse.matches, onLost: () => options.onLost?.() })
  if (!silk) {
    stage.remove()
    return null
  }
  const state = { selectedId: null, year: null, branch: null, members: null, path: null, light: false, motion: true }
  let plan = null,
    W = 0,
    H = 0,
    dpr = 1,
    on = false,
    covered = false,
    dead = false,
    raf = 0,
    stale = false,
    sized = "",
    cam = { x: 0, y: 0, k: 1 },
    pointed = null,
    trip = null // on the way here or to the braid: see go()
  const time = options.time || clock(),
    still = () => reducedMotion.matches || !state.motion

  // ---------- who is where
  let order = [], // everyone, those who deserve a name first
    through = new Map(), // id to the numbers of the threads that run through that person
    lines = [], // for each cord its course in a few points, to find what is under the hand
    child = new Map(),
    first = new Set(), // who has a name from far away
    taken = null // how much silk there is up to each place of a grid, for names that keep off it
  const CELL = 5
  function compose() {
    const down = H > W,
      small = Math.min(W, H) < 500,
      pad = small ? 14 : bound(W * 0.02, 16, 40),
      sizes = sizesFor(small),
      name = width(kin.person(root).short, sizes[0])
    // The names of the farthest ancestors stand beyond their threads and need their room there.
    const beyond = farthestIn(),
      wide = Math.max(60, ...beyond.map((id) => Math.max(width(kin.person(id).short, sizes[3]), width(kin.person(id).years, Math.max(11.5, sizes[3] * 0.8), false))))
    plan = planAll(kin, { frame: down ? { w: W, h: H, way: "down", left: pad, right: pad, top: sizes[0] * 1.2 + 22, bottom: small ? 44 : 50 } : { w: W, h: H, way: "across", left: pad + name + 12, right: Math.min(W * 0.2, wide + 22), top: 10, bottom: 10 } })
    Object.assign(plan, { down, small, sizes, pad })
    marks.clear() // the words fit the shape of the page
    child = new Map(plan.cords.map((c) => [c.id, c.child]))
    through = new Map()
    plan.threads.forEach((t, i) => t.on.forEach(({ cord }) => {
      const id = plan.cords[cord].id
      if (!through.has(id)) through.set(id, [])
      through.get(id).push(i)
    }))
    lines = plan.cords.map((c) => {
      const [dx, dy] = [c.to[0] - c.from[0], c.to[1] - c.from[1]],
        lead = down ? [0, dy] : [dx, 0]
      return Array.from({ length: 13 }, (_, i) => {
        const s = i / 12,
          q = 1 - s
        return [0, 1].map((a) => c.from[a] * (q ** 3 + 3 * q * q * s) + c.to[a] * (s ** 3 + 3 * q * s * s) + lead[a] * 0.5 * (3 * q * q * s - 3 * q * s * s))
      })
    })
    const all = [...plan.places.values()]
    first = new Set([root, ...all.filter((q) => q.gen < 3).map((q) => q.id), ...beyond])
    order = all.sort((a, b) => first.has(b.id) - first.has(a.id) || a.gen - b.gen || b.n - a.n).map((q) => q.id)
  }
  // Silk in the way of names. With a group chosen only the threads that are lit count.
  function survey() {
    const ways =
      state.members &&
      new Set(
        plan.threads.flatMap((t) => {
          const on = t.on.map(({ cord }) => plan.cords[cord].id),
            from = on.findIndex((id) => state.members.has(id))
          return from < 0 ? [] : on.slice(from)
        }),
      )
    const cols = Math.ceil(W / CELL) + 1,
      rows = Math.ceil(H / CELL) + 1,
      full = new Float32Array(cols * rows)
    lines.forEach((l, i) => {
      if (ways && !ways.has(plan.cords[i].id)) return
      const r = Math.max(1, plan.cords[i].r)
      for (let j = 0; j < 12; j++)
        for (let u = 0; u < 1; u += 0.1) {
          const x = l[j][0] + (l[j + 1][0] - l[j][0]) * u,
            y = l[j][1] + (l[j + 1][1] - l[j][1]) * u
          for (let a = Math.floor((x - r) / CELL); a <= (x + r) / CELL; a++) for (let b = Math.floor((y - r) / CELL); b <= (y + r) / CELL; b++) if (a >= 0 && b >= 0 && a < cols && b < rows) full[b * cols + a] = 1
        }
    })
    const sum = new Float32Array((cols + 1) * (rows + 1))
    for (let b = 0; b < rows; b++) for (let a = 0; a < cols; a++) sum[(b + 1) * (cols + 1) + a + 1] = full[b * cols + a] + sum[b * (cols + 1) + a + 1] + sum[(b + 1) * (cols + 1) + a] - sum[b * (cols + 1) + a]
    taken = (x0, y0, x1, y1) => {
      const c = (v, m) => bound(Math.round(v / CELL), 0, m),
        [a, b, d, e] = [c(x0, cols), c(y0, rows), c(x1, cols), c(y1, rows)]
      return (sum[e * (cols + 1) + d] - sum[b * (cols + 1) + d] - sum[e * (cols + 1) + a] + sum[b * (cols + 1) + a]) / Math.max(1, (d - a) * (e - b))
    }
  }
  // The farthest known ancestor of each family who has a year.
  function farthestIn() {
    const best = new Map()
    let row = [root]
    const seen = new Set(row)
    for (let gen = 0; row.length; gen++) {
      for (const id of row) {
        const p = kin.person(id),
          old = best.get(p.family)
        if (gen > 2 && p.family != null && p.born && (!old || gen > old.gen || p.sure > old.sure)) best.set(p.family, { id, gen, sure: p.sure })
      }
      row = row.flatMap((id) => kin.parents(id).filter((k) => k != null && !seen.has(k) && seen.add(k)))
    }
    return [...best.values()].map((b) => b.id)
  }
  const sizesFor = (small) => (small ? [18, 15, 13, 12] : [22, 18, 16, 14]).map((s) => s * (small ? 1 : bound(Math.min(W / 1440, H / 590), 0.86, 1.5)))
  const place = (id) => (id === root ? { ...plan.places.get(id), x: plan.start[0], y: plan.start[1], r: 3 } : plan.places.get(id))

  // ---------- names
  const labels = new Map(), // id to { id, li, point, name, x, y (from the point), w, h }
    marks = new Map() // what is written for someone, and how much room it takes
  const unborn = (id) => {
    const p = kin.person(id)
    return state.year != null && (p.lit ?? p.born ?? -1e4) > state.year
  }
  const allowed = (id) => (id === root || !unborn(id)) && (!state.members || state.members.has(id) || id === root) && (state.branch == null || id === root || kin.person(id).family === state.branch || (kin.person(id).family == null && through.get(id)?.some((i) => plan.threads[i].family === state.branch)))
  function mark(id, gen, told) {
    const key = id + (told ? "+" : ""),
      size = plan.sizes[Math.min(gen, 3)]
    let m = marks.get(key)
    if (!m || m.size !== size) {
      const p = kin.person(id),
        small = Math.max(11.5, size * 0.8),
        lines = plan.small && plan.down && gen > 1 ? halves(p.short) : [p.short],
        // Four grandparents in a row on a phone have room for their names and no more.
        under = [plan.small && plan.down && !told ? (gen === 2 ? "" : p.years.split(" – ")[0]) : p.years, told && id !== root ? p.relation : ""].filter(Boolean)
      marks.set(key, (m = { size, small, lines, under, w: Math.max(...lines.map((t) => width(t, size)), ...under.map((t) => width(t, small, false) + 0.012 * small * t.length)) + 3, h: lines.length * size * 1.2 + under.length * small * 1.32 }))
    }
    return m
  }
  // Chooses who is named at this distance, and on which side of their place. A name keeps its side for
  // as long as it can, so nothing jumps while the picture is moved.
  function choose(ahead = []) {
    const boxes = [],
      out = new Map(),
      close = cam.k > 1.18,
      most = close ? (plan.small ? 14 : bound(Math.round((W * H) / 26000), 16, 60)) : state.members && plan.small ? 8 : 99, // on a phone seven of a group, and the start
      want = [pointed, state.selectedId].filter((id) => id != null && plan.places.has(id)),
      shown = [...labels.keys()].filter((id) => !first.has(id))
    for (const id of new Set([...want, ...ahead, ...order.filter((id) => first.has(id)), ...shown, ...order])) {
      if (out.size >= most) break
      const must = want.includes(id)
      if (!must && !allowed(id)) continue
      if (!must && !close && !first.has(id) && !state.members?.has(id)) continue
      const q = place(id),
        x = cam.x + q.x * cam.k,
        y = cam.y + q.y * cam.k
      if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue
      const m = mark(id, q.gen, must),
        away = q.r * cam.k + (q.gen ? 7 : 10),
        kid = child.get(id) == null ? null : plan.places.get(child.get(id)),
        before = kid ? (plan.down ? q.x < kid.x : q.y < kid.y) : true,
        spots = {
          right: [away, -m.h / 2],
          left: [-away - m.w, -m.h / 2],
          above: [-m.w / 2, -away - m.h],
          below: [-m.w / 2, away],
        },
        sides = id === root ? [plan.down ? "above" : "left"] : q.ends ? (plan.down ? ["below", "right", "left"] : ["right", "above", "below"]) : plan.down ? [...(before ? ["left", "right"] : ["right", "left"]), ...(first.has(id) ? ["below", "above"] : [])] : before ? ["above", "below"] : ["below", "above"],
        old = labels.get(id)?.side
      let best = null
      for (const side of old && sides.includes(old) ? [old, ...sides] : sides) {
        let [dx, dy] = spots[side]
        // A name near the edge of the page moves in until it is whole.
        const l = bound(x + dx, 4, Math.max(4, W - m.w - 6)),
          t = bound(y + dy, 2, Math.max(2, H - m.h - 2))
        if (Math.abs(l - x - dx) > (must ? 400 : m.w * 0.62) || Math.abs(t - y - dy) > (must ? 200 : 10)) continue
        if (boxes.some((b) => l < b[2] + AIR && l + m.w > b[0] - AIR && t < b[3] + 3 && t + m.h > b[1] - 3)) continue
        const silkHere = taken((l - cam.x) / cam.k, (t - cam.y) / cam.k, (l + m.w - cam.x) / cam.k, (t + m.h - cam.y) / cam.k)
        if (!must && silkHere > (state.members ? (id === root ? 2 : plan.small ? 0.22 : 0.34) : id === root ? 2 : first.has(id) ? 0.8 : 0.3)) continue
        const cost = silkHere + (must ? (Math.abs(l - x - dx) + Math.abs(t - y - dy)) / 60 : 0) - (side === old ? 0.12 : 0)
        if (!best || cost < best.cost - 0.05) best = { side, l, t, cost, dx: l - x, dy: t - y, m }
      }
      if (!best) continue
      boxes.push([best.l, best.t, best.l + m.w, best.t + m.h])
      out.set(id, best)
    }
    // A grandparent who found no room chooses first the next time, and the others make way.
    const missed = close ? [] : order.filter((id) => first.has(id) && plan.places.get(id).gen < 3 && !out.has(id) && allowed(id) && !ahead.includes(id))
    if (missed.length && ahead.length < 4) {
      const again = choose([...missed, ...ahead])
      if (again.size > out.size) return again
    }
    return out
  }
  function newLabel(id) {
    const li = el(list, "li", "far-person"),
      point = el(li, "i", "far-point"),
      name = el(li, "button", "far-name"),
      p = kin.person(id)
    name.type = "button"
    name.dataset.id = id
    if (p.family != null) li.dataset.line = p.family
    name.setAttribute("aria-label", [p.short, p.relation && p.relation !== p.short ? lower(p.relation) : "", p.years.replace("–", " to ")].filter(Boolean).join(", ") + ". Open the braid here")
    name.addEventListener("focus", () => name.matches(":focus-visible") && pointAt(id))
    name.addEventListener("blur", () => pointed === id && pointAt(null))
    name.addEventListener("click", () => performance.now() - tapped > 500 && options.onChoose?.(id))
    return { id, li, point, name, words: "", side: null }
  }
  function setNames() {
    const next = choose()
    for (const [id, L] of labels)
      if (!next.has(id)) {
        if (L.name === document.activeElement) continue
        labels.delete(id)
        L.li.classList.add("gone")
        setTimeout(() => L.li.remove(), still() ? 0 : 200)
      }
    for (const [id, n] of next) {
      let L = labels.get(id)
      if (!L) {
        labels.set(id, (L = newLabel(id)))
        if (!still()) L.li.classList.add("new")
        requestAnimationFrame(() => L.li.classList.remove("new"))
      }
      const words = n.m.lines.join("|") + "|" + n.m.under.join("|") + n.m.size
      if (words !== L.words) {
        L.words = words
        L.name.replaceChildren()
        for (const t of n.m.lines) el(L.name, "span", "", t)
        for (const t of n.m.under) el(L.name, "small", "", t).style.fontSize = n.m.small + "px"
        L.name.style.fontSize = n.m.size + "px"
      }
      L.side = n.side
      L.name.className = "far-name far-" + n.side
      L.name.setAttribute("aria-pressed", String(id === state.selectedId))
      L.li.classList.toggle("chosen", id === state.selectedId || id === pointed)
      Object.assign(L, { dx: n.dx, dy: n.dy })
    }
  }
  function follow() {
    for (const L of labels.values()) {
      const q = place(L.id),
        x = cam.x + q.x * cam.k,
        y = cam.y + q.y * cam.k
      L.point.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px)"
      L.name.style.transform = "translate(" + Math.round(x + L.dx) + "px," + Math.round(y + L.dy) + "px)"
    }
  }

  // ---------- light and dark
  let lit = ""
  function mood(ms = 170) {
    if (!plan) return
    const who = pointed ?? state.selectedId,
      line = who != null && who !== root ? through.get(who) : null,
      key = [who, state.branch, state.members ? [...state.members].length + "" + [...state.members][0] : ""].join("|")
    if (key === lit) return
    lit = key
    const some = line ? new Set(line) : state.branch != null ? new Set(plan.threads.flatMap((t, i) => (t.family === state.branch ? [i] : []))) : null,
      // A group lights each thread from the farthest of its people to the start.
      reach = state.members && plan.threads.map((t) => Math.max(-9, ...t.on.map(({ cord }) => plan.cords[cord]).filter((c) => state.members.has(c.id)).map((c) => c.gen)))
    silk.light(some, reach || null, still() ? 0 : ms)
    refresh()
  }
  function shade(ms = 200) {
    if (!plan) return
    silk.shade(unborn, still() ? 0 : ms)
    refresh()
  }
  function pointAt(id) {
    if (id === pointed) return
    pointed = id
    stage.style.cursor = id != null ? "pointer" : ""
    mood()
    fresh = 0
    refresh()
  }

  // ---------- the hand
  let tapped = -1e4,
    hand = null // where it was last
  function pick(x, y, finger) {
    for (const L of labels.values()) {
      const q = place(L.id),
        l = cam.x + q.x * cam.k + L.dx,
        t = cam.y + q.y * cam.k + L.dy,
        m = mark(L.id, q.gen, L.id === pointed || L.id === state.selectedId),
        air = finger ? 9 : 3
      if (x > l - air && x < l + m.w + air && y > t - air && y < t + m.h + air) return L.id
    }
    const px = (x - cam.x) / cam.k,
      py = (y - cam.y) / cam.k
    let best = null,
      near = (finger ? 20 : 9) / cam.k
    lines.forEach((l, i) => {
      const c = plan.cords[i]
      if (px < Math.min(c.from[0], c.to[0]) - 40 || px > Math.max(c.from[0], c.to[0]) + 40 || py < Math.min(c.from[1], c.to[1]) - 40 || py > Math.max(c.from[1], c.to[1]) + 40) return
      for (let j = 0; j < 12; j++) {
        const [ax, ay] = l[j],
          [bx, by] = l[j + 1],
          u = bound(((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1), 0, 1),
          d = Math.hypot(px - ax - (bx - ax) * u, py - ay - (by - ay) * u) - c.r
        // Past the middle of the way it is the child who is nearer.
        if (d < near) [near, best] = [d, (j + u) / 12 > 0.7 && c.child != null ? c.child : c.id]
      }
    })
    return best != null && allowed(best) ? best : null
  }
  const pad = panZoom(stage, {
    enabled: () => !trip,
    limits: () => [1, CLOSEST],
    settle: (t) => {
      const k = Math.max(1, t.k)
      return { k, x: bound(t.x, W - W * k, 0), y: bound(t.y, H - H * k, 0) }
    },
    onChange(t, why) {
      const was = cam.k > 1.01
      cam = t
      if (was !== t.k > 1.01) options.onMoved?.(t.k > 1.01)
      if (t.k > CLOSEST * 0.985 && why !== "fly" && why !== "set" && !trip) {
        // As near as this picture goes. The braid shows the person under the hand from here on.
        const [x, y] = hand || [W / 2, H / 2]
        const id = pick(x, y, true) ?? nearest(x, y)
        if (id != null) options.onChoose?.(id)
      }
      refresh()
    },
    onTap(x, y, e) {
      tapped = performance.now()
      const id = pick(x, y, e.pointerType !== "mouse")
      if (id == null) return options.onBackground?.()
      options.onChoose?.(id)
    },
    onDoubleTap(x, y) {
      cam.k > 3.4 ? resetCamera() : pad.zoomBy(2.2, 340, x, y)
    },
  })
  function nearest(x, y) {
    let best = null,
      near = Infinity
    for (const q of plan.places.values()) {
      const d = Math.hypot(cam.x + q.x * cam.k - x, cam.y + q.y * cam.k - y)
      if (d < near && allowed(q.id)) [near, best] = [d, q.id]
    }
    return best
  }
  // On the way the names can be pressed as well.
  stage.addEventListener("pointerdown", (e) => {
    if (!trip?.names || e.button) return
    const [x, y] = [e.clientX, e.clientY],
      hit = trip.names.find(({ id, name }) => {
        if (id === trip.id && trip.way > 0) return false
        const b = name.getBoundingClientRect()
        return +getComputedStyle(name).opacity > 0.4 && x > b.left - 6 && x < b.right + 6 && y > b.top - 6 && y < b.bottom + 6
      })
    if (hit) options.onChoose?.(hit.id)
  })
  stage.addEventListener("pointermove", (e) => {
    const box = stage.getBoundingClientRect(),
      [x, y] = [e.clientX - box.left, e.clientY - box.top]
    hand = [x, y]
    if (e.pointerType !== "mouse" || e.buttons || trip || !plan) return
    pointAt(pick(x, y, false))
  })
  stage.addEventListener("pointerleave", () => ((hand = null), pointAt(null)))

  // ---------- drawing
  function queue() {
    if (on && !covered && !dead && !raf && !document.hidden) raf = requestAnimationFrame(frame)
  }
  const refresh = () => ((stale = true), queue())
  let fresh = 0 // when it was last decided who is named
  function frame(t) {
    raf = 0
    if (!on || covered || dead || document.hidden) return
    const drifting = !still(),
      moving = !!trip || silk.moving() || pad.busy
    if (!moving && !stale && !time.due(t)) return drifting ? queue() : undefined
    time.beat(t, !drifting)
    render(t, moving || stale)
    if (drifting || trip || silk.moving() || pad.busy) queue()
  }
  function render(t = performance.now(), words = true) {
    stale = false
    if (trip) travel(t)
    if (!on) return
    if (words && !(trip && trip.t > 0.3)) {
      if (!trip && t - fresh > (pad.busy ? 140 : 0)) {
        fresh = t
        setNames()
      }
      follow()
    }
    if (trip?.d && trip.t >= OVER[1]) return // the braid covers it
    silk.look(cam.x, cam.y, cam.k)
    silk.draw(time.t, t)
  }

  // ---------- the way from the braid and to it
  // The camera that puts someone where they stand in the braid, and their neighbor as far from them.
  function meeting(m) {
    const a = m && plan.places.has(m.id) ? place(m.id) : null
    if (!a) return { x: -W * 0.5, y: -H * 0.5, k: 2 }
    const b = m.other != null && plan.places.has(m.other) ? place(m.other) : null,
      k = b ? bound(Math.hypot(m.bx - m.x, m.by - m.y) / Math.max(8, Math.hypot(b.x - a.x, b.y - a.y)), 1.3, 9) : 3
    return { k, x: m.x - a.x * k, y: m.y - a.y * k }
  }
  // The way there and back is one film, dive.js, and trip.t is where it stands: 0 is this picture, END the
  // braid. It can be turned round at any moment and goes on from where every thread is. The names on
  // the way are the braid's own, so whoever is chosen has one name from the first picture to the last.
  //   trip    { d: the plan, t, v: how fast it runs, way: 1 to the braid and -1 back, cams: this picture's
  //             camera and the one that sees someone as large as the braid does, there: the braid's own,
  //             id, place, spot: who is chosen, and where they stand in the two, names, silk, able }
  //           or, without a plan, { fade: ms, t: 0 to 1, way } for one picture that fades into the other
  const BACK = END / 1.3,
    WARM = 0.1 // so long before it is seen the braid is drawn again
  const seenAt = (c, p) => [c.x + p.x * c.k, c.y + p.y * c.k]
  const between = (a, b, t) => a + (b - a) * t
  function flight(t) {
    const { cams, place: q, spot, bend } = trip,
      u = bound((t - 0.1) / 1.02, 0, 1),
      e = u * u * u * (u * (u * 6 - 15) + 10), // soft at both ends and fast between them
      k = cams[0].k * (cams[1].k / cams[0].k) ** e,
      [ax, ay] = seenAt(cams[0], q),
      off = Math.sin(Math.PI * e) * bend,
      x = between(ax, spot[0], e) - (spot[1] - ay) * off,
      y = between(ay, spot[1], e) + (spot[0] - ax) * off
    return { k, x: x - q.x * k, y: y - q.y * k }
  }
  function travel(t) {
    const gap = Math.min(50, Math.max(0, t - (trip.last ?? t))),
      was = trip.t
    trip.last = t
    if (!trip.d) {
      trip.t = bound(trip.t + (trip.way * gap) / trip.fade, 0, 1)
      stage.style.opacity = (1 - trip.t).toFixed(3)
      if (trip.t === (trip.way > 0 ? 1 : 0)) arrive()
      return
    }
    trip.v += ((trip.way > 0 ? 1 : -BACK) * (trip.then ? 1.9 : 1) - trip.v) * (1 - Math.exp(-gap / 60))
    trip.t = bound(trip.t + (trip.v * gap) / 1000, 0, END)
    // It waits just before the braid takes over until that one can be drawn.
    if (trip.way > 0 && !trip.able) trip.t = Math.min(trip.t, OVER[0] - 0.02)
    if (was < OVER[0] - WARM !== trip.t < OVER[0] - WARM) options.onHides?.()
    if (trip.way > 0 ? trip.t >= END : trip.t <= 0) return arrive()
    show()
  }
  // Everything as it is at trip.t.
  function show() {
    const { t, d, there, run, id } = trip,
      down = plan.down
    cam = flight(t)
    trip.silk.style.opacity = soft((t - OVER[0]) / (OVER[1] - OVER[0])).toFixed(3)
    list.style.opacity = (1 - soft(t / 0.22)).toFixed(3)
    const who = seenAt(cam, trip.place),
      runs = soft(t / 0.38)
    silk.at(t, {
      hushed: soft(t / 0.22),
      pulse: [run * (1 - runs), Math.max(26, run * 0.09), 1.2 * soft(t / 0.05) * (1 - soft((t - 0.22) / 0.14)), 0],
      near: soft((t - 0.6) / 0.5),
      there: [there.x, there.y, there.k],
      opening: [d.path0, 1 / d.step, who[down ? 1 : 0], +down],
    })
    for (const n of trip.names) {
      const e = come(n.late, t),
        a = seenAt(cam, n.place),
        x = between(a[0], n.at[0], e),
        y = between(a[1], n.at[1], e),
        k = n.far ? between(n.far.k, 1, e) : 1,
        // A name that was there from the start keeps its middle over its place on the way.
        at = n.far ? x + between(n.far.x, n.dx + n.w / 2, e) - (k * n.w) / 2 : x + n.dx,
        l = n.id === id ? Math.min(at, W - k * n.w - 6) : at, // the chosen name never leaves the page
        o = n.far ? y + between(n.far.y, n.dy, e) : y + n.dy,
        // Only the chosen name passes over its silk to the other side in full light.
        there1 = !n.far ? soft((e - 0.5) / 0.45) : n.id === id || n.dy > 0 === n.far.y > 0 ? 1 : 1 - 0.85 * Math.sin(Math.PI * e)
      n.name.style.scale = k.toFixed(4)
      n.name.style.translate = (l - k * (n.at[0] + n.dx)).toFixed(2) + "px " + (o - k * (n.at[1] + n.dy)).toFixed(2) + "px"
      n.point.style.translate = (x - n.at[0]).toFixed(2) + "px " + (y - n.at[1]).toFixed(2) + "px"
      n.name.style.opacity = n.point.style.opacity = there1 > 0.995 ? "" : there1.toFixed(3)
    }
  }
  function arrive() {
    const { way, cams, names = [], silk: ribbons, then } = trip
    trip = null
    stage.style.opacity = list.style.opacity = ""
    if (ribbons) ribbons.style.opacity = ""
    for (const n of names) for (const node of [n.name, n.point]) for (const key of ["scale", "translate", "opacity"]) node.style[key] = ""
    for (const L of labels.values()) L.li.style.visibility = ""
    silk.dive(null)
    host.classList.remove("flying")
    if (way < 0) {
      pad.set({ ...(cams?.[0] || { x: 0, y: 0, k: 1 }) })
      options.onHides?.()
      if (!then) options.onThere?.()
      fresh = 0
      refresh()
    } else {
      on = false
      stage.hidden = true
      cam = { x: 0, y: 0, k: 1 }
      pad.set(cam)
      options.onHides?.()
    }
    then?.(way < 0)
  }
  // Someone else is wanted: to the nearer end of the way first, faster, and then on to them.
  function hurry(then) {
    trip.then = then
    trip.way = trip.t < 0.5 ? -1 : 1
    queue()
  }
  let asked = 0
  async function go(coming, meet, ms = 1) {
    const mine = ++asked
    if (!coming && !on) return
    if (trip && (coming || !trip.d || trip.id === meet?.id)) {
      // Turned round on the way.
      trip.way = coming ? -1 : 1
      trip.then = null
      return queue()
    }
    if (coming) {
      // The braid stays until everything is there: the programs, the plan, the numbers and one picture
      // that nobody sees, each in a moment of its own, so that no frame of the way here is held up.
      await silk.ready()
      if (!(await prepare(() => !dead && mine === asked))) return
      on = true
      stage.hidden = false
      resize()
      if (!W) return
      cam = { x: 0, y: 0, k: 1 }
    }
    if (trip) arrive()
    if (!coming && !on) return
    pointed = null
    mood(0)
    pad.stop()
    const way = coming ? -1 : 1,
      braid = options.braid?.()
    if (!ms) {
      trip = { way }
      return arrive()
    }
    if (coming) braid?.unpoint() // or only the line of the name with the focus would be bright
    const id = meet && plan.places.has(meet.id) ? meet.id : root,
      d = still() || !braid ? null : planDive({ plan, kin, chosen: id, silk: braid.lanes(), lines }),
      ribbons = host.querySelector(".br-silk")
    if (!d || !meet || !ribbons) trip = { fade: 150, t: coming ? 1 : 0, way }
    else {
      setNames() // whoever was chosen has a name from the first picture on
      const there = braid.where(),
        spot = seenAt(there, meet),
        q = place(id)
      trip = { d, t: coming ? END : 0, v: coming ? -BACK : 1, way, id: meet.id, place: q, spot, there, silk: ribbons, run: silk.run(id), cams: [{ ...cam }, meeting(meet)], able: coming, bend: spot[1] > seenAt(cam, q)[1] ? -0.14 : 0.14 }
      trip.names = braid.names().map((n) => {
        const p = plan.places.has(n.id) ? n.id : kin.same(n.id).find((k) => plan.places.has(k)),
          L = labels.get(p ?? n.id),
          m = L && mark(p, plan.places.get(p).gen, L.words && [id, state.selectedId].includes(p))
        if (L) L.li.style.visibility = "hidden"
        return { ...n, at: seenAt(there, n), place: place(p ?? id), late: d.late(n.id) ?? OPENS, far: L && { k: m.size / n.size, x: L.dx + m.w / 2, y: L.dy } }
      })
      silk.dive(d)
      host.classList.add("flying")
      if (!coming) braid.ready().then(() => trip && (trip.able = true))
      show()
    }
    fresh = 0
    options.onHides?.()
    refresh()
  }

  const pause = () => new Promise((go) => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 60 }) : setTimeout(go, 16)))
  async function prepare(wanted) {
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h) return wanted()
    for (const step of measured(w, h)) {
      await pause()
      if (!wanted()) return false
      step()
    }
    return true
  }
  // What a new size of the page asks for, in steps. Nothing for a size that is there already.
  function measured(w, h) {
    const d = sharpness(w, h),
      key = [w, h, d].join()
    if (key === sized) return []
    const anew = !plan || plan.w !== w || plan.h !== h,
      steps = [() => (([W, H, dpr] = [w, h, d]), silk.size(W, H, dpr))]
    if (anew) steps.push(() => (compose(), Object.assign(plan, { w, h })), () => silk.show(plan), survey)
    steps.push(() => {
      if (anew) {
        lit = ""
        mood(0)
        shade(0)
      }
      sized = key
      silk.look(cam.x, cam.y, cam.k)
      silk.draw(time.t)
    })
    return steps
  }

  // ---------- the calls of the page
  function resize() {
    if (!on && !stage.clientWidth) return
    const w = stage.clientWidth,
      h = stage.clientHeight
    if (!w || !h) return
    const steps = measured(w, h)
    if (!steps.length) return
    const anew = !plan || plan.w !== w || plan.h !== h
    if (trip && anew) arrive()
    if (!on && !stage.clientWidth) return
    for (const step of steps) step()
    if (anew) {
      if (!trip) {
        cam = { x: 0, y: 0, k: 1 }
        pad.set(cam)
      }
      fresh = 0
    }
    if (on && !covered) render()
  }
  const unease = onEase(() => on && resize())
  const resizer = new ResizeObserver(resize)
  resizer.observe(stage)
  const resume = () => document.hidden || queue()
  document.addEventListener("visibilitychange", resume)
  function resetCamera(ms = 420) {
    if (cam.k !== 1) pad.fly({ x: 0, y: 0, k: 1 }, ms)
  }
  function update(patch) {
    const was = { ...state }
    Object.assign(state, patch)
    const changed = (...keys) => keys.some((k) => was[k] !== state[k])
    if (changed("light")) {
      stage.classList.toggle("far-day", !!state.light)
      silk.theme(!!state.light)
    }
    if (changed("motion")) silk.still(still())
    if (!plan) return
    if (changed("members")) survey()
    if (changed("selectedId", "branch", "members")) mood()
    if (changed("year")) shade()
    if (changed("selectedId", "branch", "members", "year")) fresh = 0
    refresh()
  }
  silk.still(still())
  Object.assign(state, options.initial)
  stage.classList.toggle("far-day", !!state.light)
  silk.theme(!!state.light)
  return (stage.far = {
    // The same calls are on the element, for the checks in tools/.
    go,
    // Whether nothing of the braid can be seen, so that it need not be drawn.
    hides: () => on && (trip ? !!trip.d && trip.t < OVER[0] - WARM : true),
    flying: () => !!trip,
    // Whom the braid at the other end of the way is around, while it is being shown.
    about: () => trip?.id ?? null,
    hurry,
    // Resolves when the first picture can be shown at once.
    prepare: () => silk.ready().then(() => prepare(() => !dead)),
    // Where someone stands on the page, and how the way to them is getting on.
    spot: (id) => (plan?.places.has(id) ? seenAt(cam, place(id)) : null),
    trip: () => trip,
    update,
    resetCamera,
    ready: silk.ready,
    shown: () => on,
    people: () => (plan ? [...plan.places.keys()] : []),
    zoom: (factor) => pad.zoomBy(factor, 300),
    turn: (dx, dy) => pad.fly({ k: cam.k, x: cam.x - dx * 90, y: cam.y - dy * 90 }, 220),
    where: () => ({ ...cam }),
    place(to) {
      if (Number.isFinite(to?.k) && !trip) pad.set(to)
    },
    carry: () => null, // nobody here stands for the one who is followed from view to view
    cover(yes) {
      covered = yes
      if (!yes) queue()
    },
    rest() {
      if (on || dead || !sized) return
      sized = ""
      silk.rest()
    },
    destroy() {
      if (dead) return
      dead = true
      cancelAnimationFrame(raf)
      pad.stop()
      unease()
      resizer.disconnect()
      if (trip) arrive()
      host.classList.remove("flying")
      document.removeEventListener("visibilitychange", resume)
      silk.dispose()
      stage.remove()
    },
  })
}
