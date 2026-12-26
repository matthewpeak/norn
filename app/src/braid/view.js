// The braid: everything a visitor reads and touches. plan.js and lives.js say where everyone stands,
// silk.js draws what joins them, and this file sets the words, answers the hand, and carries the names
// along while one picture turns into the next.
//
// mountBraid(host, options) -> the calls app.js and passage.js use: see the end of this file.
//   options   THREE, kin (src/braid/kin.js), initial (the first state), and what the page is told:
//             onChoose(id)   someone was pressed. The page selects them and calls update()
//             onProfile(id)  they were pressed again, or Profile was
//             onYear(year)   the year cursor of Lifetimes was moved
//             onTrace(id)    the folded middle of the way was pressed: the whole line is asked for
//             onBackground() open ground was pressed      onMoved(away)  the picture was zoomed or not
//             onLost()       the graphics were taken away
//             nameApart(ids) names for people who share one, as tellApart gives them
//             eventIn(year, ids) what happened to one of these people in a year: { id, headline } or null
//
// A person's label is one element from the moment they come into the picture until they leave it, so
// the keyboard's place is kept and a name can be followed by eye.
import { clock } from "../pulse.js"
import { panZoom } from "../gestures.js"
import { bound, coarse, el, reducedMotion, setText, sharpness } from "../shared.js"
import { onEase } from "../ease.js"
import { planBraid, planTrace } from "./plan.js"
import { planLives, tellBest, tellYear } from "./lives.js"
import { mountSilk } from "./silk.js"
import { mountLines } from "./lines.js"
import { block, halves, onCurve, rowsOf, scale, seat, width } from "./words.js"

const TIME = { point: 170, unfold: 640, trace: 760, lives: 980, fit: 420, year: 200 }
const SURE = ["Records disagree", "Shared tree only", "Probable link", "Confirmed link"]
// Why someone has no row in Lifetimes, in the order it is told.
const APART = { living: "Living", birth: "Birth year not known", death: "Death year not known", dates: "No dates known", room: "No room here" }
const smooth = (t) => t * t * (3 - 2 * t)
const lerp = (a, b, t) => a + (b - a) * t
const part = (t, a, b) => bound((t - a) / (b - a), 0, 1)
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1)

// Keeps a finger with the element it went down on. The browser throws when that finger has gone already.
const hold = (from, n, id) => {
  try {
    from.setPointerCapture.call(n, id)
  } catch {}
}
export function mountBraid(host, options) {
  const { kin } = options,
    root = kin.root
  const stage = el(host, "div", "br"),
    canvas = el(stage, "canvas", "br-silk"),
    heads = el(stage, "div", "br-heads"),
    chart = el(stage, "div", "br-chart"),
    path = el(el(stage, "nav", "br-people br-path"), "ol", ""),
    list = el(stage, "ul", "br-people"),
    hint = el(stage, "div", "br-hint"),
    strip = el(stage, "div", "br-strip"),
    said = el(stage, "p", "br-said")
  canvas.setAttribute("aria-hidden", "true")
  heads.setAttribute("aria-hidden", "true")
  path.parentNode.setAttribute("aria-label", "Path")
  list.setAttribute("aria-label", "Family tree")
  let silk = mountSilk(canvas, { THREE: options.THREE, coarse: coarse.matches, onLost: () => options.onLost?.() })
  silk ||= mountLines(canvas)

  const state = { selectedId: null, year: null, branch: null, lives: false, trace: false, open: false, light: false, dates: true, motion: true, link: null, members: null, path: null }
  let W = 0,
    H = 0,
    dpr = 1,
    visible = false,
    seen = true,
    covered = false,
    dead = false,
    raf = 0,
    stale = false,
    due = false, // the picture was changed while nobody could see it
    sized = ""
  let now = null, // the present picture: see compose()
    came = 0, // and when it came. A click that began before then was meant for what stood there before.
    flow = null, // { done, ms }: names on their way to it, by the time between two drawings, as the silk
    pointed = null,
    cam = { x: 0, y: 0, k: 1 }
  const labels = new Map(), // id to label: see setLabels()
    time = options.time || clock(),
    still = () => reducedMotion.matches || !state.motion

  // ---------- the family, as this picture needs it
  let below = null // each person's child on the way to the start
  function childOf(id) {
    if (!below) {
      below = new Map()
      const queue = [root]
      for (const q of queue) for (const k of kin.parents(q)) if (k != null && !below.has(k) && k !== root) below.set(k, q) && queue.push(k)
    }
    return below.get(id) ?? null
  }
  function wayTo(id) {
    const out = []
    for (let k = id; k != null; k = childOf(k)) out.unshift(k)
    return out[0] === root ? out : [root]
  }
  const known = (id) => kin.parents(id).filter((k) => k != null)
  const chosen = () => (state.selectedId != null && state.selectedId !== root && childOf(state.selectedId) != null ? state.selectedId : null)
  function outermost(id, deep, out = []) {
    const up = deep > 1 ? known(id) : []
    if (!up.length) out.push(id)
    for (const k of up) outermost(k, deep - 1, out)
    return out
  }

  // ---------- one picture
  function shape() {
    const form = host.closest("[data-form]")?.dataset.form || (W < 620 ? "phone" : H > W ? "upright" : "desk"),
      way = form === "phone" || form === "upright" ? "down" : "across"
    return { form, way, ...scale(W, H, form, way) }
  }
  function compose() {
    const s = shape(),
      id = chosen()
    const braid = () => (state.trace && id != null ? trace(s, id) : tree(s))
    if (!state.lives) {
      lived = null
      return braid()
    }
    // The lives are those of the people who were in the picture. Choosing one of them changes nobody's
    // place. On a phone the first picture is small, so their parents come too.
    if (!lived || (id != null && !lived.ids.includes(id)) || lived.trace !== (state.trace && id) || lived.members !== state.members) {
      const from = braid(),
        ids = from.people.map((p) => p.id).filter((k) => !from.group || state.members.has(k) || k === root)
      if (!from.group && from.kind === "braid" && from.base === root && s.way === "down" && from.columns.length < 4) ids.push(...outermost(root, 4).filter((k) => !ids.includes(k)))
      lived = { ids, base: from.base, trace: state.trace && id, members: state.members, from: from.silk }
    }
    return lives(s, lived.ids)
  }
  const apart = (ids) => options.nameApart?.(ids.filter((k) => kin.person(k).years)) || null
  // With a group chosen: how many of it lie beyond the last people of the picture.
  function beyond(id) {
    if (!state.members) return 0
    const seen = new Set(),
      up = (k) => known(k).forEach((q) => !seen.has(q) && (seen.add(q), up(q)))
    up(id)
    return new Set([...seen].filter((k) => state.members.has(k)).map((k) => kin.same(k)[0])).size
  }
  function wordsOf(p, names) {
    const own = names?.get(p.id)
    return { short: own?.name || p.short, years: own?.years || (state.dates ? p.years : ""), relation: p.relation, sure: p.living ? "" : SURE[p.sure] }
  }
  // How many of the group are further back than someone who is named: after the years where there is
  // room for it, else in their place; under them down the page.
  function counted(b, count, small, s, left, side) {
    if (!count) return b
    const c = withCount(b, count, small, s, left, side)
    // The count belongs to the name: a press on it means the same person.
    return { ...c, full: Math.max(c.full, c.rest, c.row ? c.run : 0) }
  }
  function withCount(b, count, small, s, left, side) {
    if (s.way === "down") return { ...b, row: false, more: count + " more", h: b.h + Math.round(small * 1.32), rest: Math.max(b.rest, Math.ceil(width(count + " more", small, false))) }
    if (side !== "right") return b
    const says = count + " further back",
      long = "  ·  " + says,
      full = width(b.years, small, false) + width(long, small, false)
    if (b.years && !b.row && !b.told && b.dates.length === 1 && left + full < W - 6) return { ...b, more: long, rest: Math.max(b.rest, Math.ceil(full)) }
    const beside = b.row && s.inline ? b.w + b.size * 0.6 : 0, // where a row has its years
      text = left + beside + width(says, small, false) < W - 6 ? says : count + " more",
      wide = width(text, small, false)
    if ((b.years && !b.told) || beside) return { ...b, years: text, dates: [text], run: Math.ceil(b.w + b.size * 0.6 + wide), rest: Math.max(b.w, Math.ceil(wide)) }
    return { ...b, row: false, more: text, h: b.h + Math.round(small * 1.32), rest: Math.max(b.rest, Math.ceil(wide)) }
  }
  // The picture as plan.js gives it, with a block of words for everyone it leaves room for.
  function dress(s, picture, sizeOf) {
    const names = apart(picture.people.map((p) => p.id)),
      out = []
    for (const p of picture.people) {
      if (p.quiet) continue
      const { room, side } = p,
        set = sizeOf(p),
        tight = s.way === "across" && (side === "above" || side === "below") && !set.quiet && !set.told && width(wordsOf(kin.person(p.id), names).short, set.size) > room.x1 - room.x0 + 1,
        words = set.count ? { short: p.count + " further back", years: "", relation: "" } : wordsOf(kin.person(p.id), names),
        plainly = block(words, { small: s.small, side, room: room.x1 - room.x0, ...set, ...(tight && { plain: true, room: width(wordsOf(kin.person(p.id), names).short, set.size) < (room.x1 - room.x0) * 1.35 ? Infinity : room.x1 - room.x0 }), ...(set.count && { quiet: true, room: Infinity }) }),
        b = counted(plainly, set.count ? 0 : p.count, set.small || s.small, s, p.x + seat(plainly, side, p, room).x, side),
        L = { id: p.id, p, b, ...seat(b, side, p, room), small: set.small || s.small, set, words, side, count: !!set.count }
      if (side === "right" && s.way === "across") L.y = Math.min(L.y, H - 4 - b.h - p.y)
      // The silk of the one the tree starts with begins a little before their point.
      if (!p.gen && side === "left") L.x = Math.min(L.x, -b.w - picture.tail - 7)
      if (!p.gen && side === "above" && !b.quiet) L.y = Math.min(L.y, -b.h - picture.tail - 3)
      // Years beside a name between two ribbons: both end a little past the point, where it is still open.
      if (b.row && b.years && side !== "right") L.x = Math.min(room.x1 - p.x, b.size * 1.9) - b.run
      out.push(L)
    }
    // Beside a point near the edge of a narrow page there may be too little room. Where the silk leaves
    // the inner side open, the name hangs there.
    const narrow = (L) => (L.p.side === "left" || L.p.side === "right") && L.p.id !== picture.base && !L.count && L.b.rest > L.p.room.x1 - L.p.room.x0 + 3
    if (s.way === "down") {
      const rows = out.filter(narrow).map((L) => L.p.gen)
      for (const L of out) {
        const { p } = L,
          { room, side } = p
        if (!narrow(L)) continue
        const inner = block(wordsOf(kin.person(p.id), names), { small: s.small, side, ...sizeOf(p), room: W * 0.36, two: rows.filter((g) => g === p.gen).length > 1 }),
          x = side === "right" ? p.x - room.x0 - inner.rest : p.x - room.x1,
          y = -inner.size * 0.62
        if (p.x + x > 3 && p.x + x + inner.rest < W - 3 && open(p.x + x, p.y + y, inner.rest, inner.h, { labels: out.filter((q) => q !== L), edges: picture.edges }, 3)) Object.assign(L, { b: { ...inner, w: inner.rest }, x, y, align: side === "right" ? "end" : "start" })
      }
    }
    unclash(out, (L, more, side, room) => {
      const plainly = block(L.words, { small: L.small, side, room: room.x1 - room.x0, ...L.set, ...more }),
        b = counted(plainly, L.count || !L.p.count ? 0 : L.p.count, L.small, s, L.p.x + seat(plainly, side, L.p, room).x, side)
      return { b, ...seat(b, side, L.p, room), side }
    }, picture.crowded ? picture.edges : [], picture.crowded || 1, picture.corner)
    return { ...picture, points: new Map(picture.people.map((p) => [p.id, p])), ids: picture.people.map((p) => p.id), labels: out, s }
  }
  // In a deep picture names stand close. One that meets another, or the edge of the page, tries a
  // shorter form, then the other side of its silk, then both.
  const reach = (b) => (b.row ? (b.years ? b.run : b.w) : b.rest)
  // Where a name with all that stands under it begins: years can be wider than the name they are centered under.
  const edge = (n) => n.p.x + n.x - (n.align === "center" && !n.b.row ? Math.max(0, n.b.rest - n.b.w) / 2 : 0)
  function unclash(all, redo, edges, top, corner = { w: 0, h: 0 }) {
    const hits = (L, at = L) => {
      const l = edge({ ...at, p: L.p }),
        t = L.p.y + at.y,
        wide = reach(at.b)
      if (l < 3 || t < top || l + wide > W - 3 || t + at.b.h > H - 3 || (l < corner.w && t < corner.h)) return "page"
      // In a group a name may not stand on somebody else's light: a press there would mean them.
      if (edges.length && all.some((q) => q !== L && q.p.x > l - 3 && q.p.x < l + wide + 3 && q.p.y > t - 2 && q.p.y < t + at.b.h + 2)) return "name"
      if (all.some((q) => q !== L && edge(q) < l + wide + 5 && edge(q) + reach(q.b) + 5 > l && !q.mute && q.p.y + q.y < t + at.b.h - 1 && q.p.y + q.y + q.b.h - 1 > t)) return "name"
      return open(l, t, wide, at.b.h, { labels: [], edges }, 1) ? "" : "silk"
    }
    // The chosen one once more at the end, when others may have made way.
    for (const L of [...all, ...all.filter((q) => q.p.chosen)]) {
      if (!hits(L)) continue
      let found = false
      const { room, side } = L.p,
        turned = side === "above" || side === "below",
        over = { x0: room.x0, x1: room.x1, y0: 2 * L.p.y - room.y1, y1: 2 * L.p.y - room.y0 },
        other = side === "above" ? "below" : "above",
        ways = turned ? [[{ plain: true }, side, room], [{}, other, over], [{ plain: true }, other, over], [{ plain: true, two: true }, side, room], [{ plain: true, two: true }, other, over]] : [[{ two: true }, side, room], [{ two: true, size: L.b.size * bound((room.x1 - room.x0) / L.b.rest, 0.72, 0.9) }, side, room], [{ plain: true }, side, room], [{ two: true, plain: true }, side, room]]
      // The chosen one keeps their years.
      if (L.b.told && L.words.years && L.b.lines.length === 1) ways.splice(turned ? 0 : 1, 0, [{ plain: true, aside: true }, side, room], [{ plain: true, aside: true, size: L.b.size * 0.92 }, side, room])
      // A relationship on two lines may have room for one a little further out.
      if (L.set.two && L.b.told && L.b.ties.length > 1) ways.unshift([{}, side, { ...room, x0: room.x0 - 34, x1: room.x1 + 34 }])
      // Past the words in the corner. And the chosen one, who is always named, a little smaller and with less said.
      if (turned && corner.w) ways.push([{}, side, { ...room, x0: corner.w + 5, x1: Math.max(room.x1, corner.w + 5 + L.b.w) }], [{ plain: true }, side, { ...room, x0: corner.w + 5, x1: Math.max(room.x1, corner.w + 5 + L.b.w) }])
      if (L.p.chosen) {
        const bare = { told: false, sure: false, plain: true },
          back = { ...room, x0: L.p.x - 160, x1: L.p.x + 8 } // over the silk it comes from, which lies lower
        ways.push([{ ...bare, plain: false }, side, room], [bare, side, room])
        if (turned) for (const k of [1, 0.8]) for (const x of [0, 15]) ways.push([{ ...bare, size: L.b.size * k }, side, { ...back, x1: back.x1 + x }])
        ways.push([{ ...bare, size: L.b.size * 0.8 }, side, { ...room, x0: room.x0 - 30, x1: room.x1 + 30 }])
      }
      // Before a name lies on another, the relationship waits until someone points at it.
      if (L.b.told) ways.push([{ told: false, sure: false }, side, room], [{ told: false, sure: false, plain: true }, side, room])
      for (const [more, where, place] of ways) {
        const at = redo(L, more, where, place)
        if (hits(L, at)) continue
        Object.assign(L, at)
        found = true
        break
      }
      // Nowhere to stand: the light stays, and pointing at it says the name.
      if (!found && L.p.gen && !L.p.chosen && top === 1 && edges.length && hits(L) !== "silk") L.mute = true
    }
  }
  function tree(s) {
    if (state.members) return grove(s)
    const id = chosen(),
      // While a tie is pointed out, both of its people are in the picture.
      at = state.link && !now?.points.has(state.link[1]) ? state.link[0] : (id ?? root),
      gens = s.way === "across" ? (W < 640 ? 2 : 3) : s.form === "upright" && W > 700 && H > 620 ? 3 : 2,
      // Where the picture opens: with the chosen one, or their child when nobody is known beyond them.
      opens = at === root ? root : planBraid(kin, { focus: at, frame: { w: 1e4, h: 1e4, way: s.way, gens, left: 0, right: 0, top: 0, bottom: 0, row: 9, name: 9 } }).base,
      tips = outermost(opens, (opens === root ? gens : 2) + 1).map(kin.person),
      last = s.names[3],
      // Where the rows leave no height for a second line, the years stand beside the last names.
      inline = s.inline && (tips.length > 4 || tips.length * (last * 1.2 + s.small * 1.32 + 6) > H - s.sub - 6),
      alone = id != null && !known(id).length, // the chosen one stands at the far end, with more to say
      names = apart(tips.map((p) => p.id)),
      down = s.way === "down",
      cell = (W - 2 * s.pad) / tips.length,
      sizes = tips.map((p) => (p.id === id ? (down ? Math.min(s.names[0], (cell - 6) / Math.max(...halves(p.short).map((t) => width(t, 1)))) : s.names[0]) : last)),
      blocks = tips.map((p, i) => block(wordsOf(p, names), { size: sizes[i], small: s.small, side: down ? "below" : "right", two: down, inline, room: down ? cell - 6 : 250 })),
      plain = blocks.filter((b, i) => tips[i].id !== id || tips.length === 1),
      wide = Math.max(...(down ? plain.map((b) => b.w) : blocks.map((b) => b.full))),
      // Four long names in a row on a phone are set a little smaller, all alike.
      fit = down ? bound((cell - 5) / wide, 0.84, 1) : 1,
      row = inline ? last * 1.35 : Math.max(...plain.map((b) => b.h)) + 6,
      top = (id != null ? s.bar : 0) + (down ? s.sub * 0.6 : s.sub),
      name = Math.min(wide * fit, down ? cell : 250),
      // Two or three people at the far end do not need the whole page between them.
      few = tips.length < 4 && opens !== root,
      free = !few || down ? 0 : Math.max(0, (H - top) / tips.length - 9.5 * last) * tips.length * 0.5
    const picture = planBraid(kin, {
      focus: at,
      frame: {
        ...{ w: W, h: H, way: s.way, gens, row, name, line: s.small * 1.75 },
        right: s.pad + (few && !down ? W * 0.06 : 0),
        top: top + free,
        bottom: down ? s.head * 1.3 + (alone ? s.small * 3.3 : 0) + 12 : 6 + free,
        // The start has its name on its outer side, and needs all of it.
        left: s.pad + (down || opens !== root ? 0 : begin(s, name)),
      },
    })
    const base = picture.columns[0]?.gen ?? 0,
      way = base ? string(s, picture, base) : null
    // Down the page a generation with one very long name is set a little smaller, all of it.
    const close = new Map()
    if (down)
      for (const p of picture.people)
        if (p.gen >= base && !p.quiet && !p.chosen) {
          const d = bound(p.gen - base, 0, 3),
            most = Math.max(...halves(wordsOf(kin.person(p.id), names).short).map((t) => width(t, s.names[d])))
          close.set(p.gen, Math.min(close.get(p.gen) ?? 1, bound(((p.side === "below" ? cell - 6 : p.room.x1 - p.room.x0) + 2) / most, 0.84, 1)))
        }
    const out = dress(s, picture, (p) => {
      if (p.gen < base) return { size: way.size, quiet: true, room: Infinity }
      const outer = !picture.edges.some((e) => e.from === p.id)
      if (inline) return { size: outer ? last : s.names[bound(p.gen - base, 0, 3)], inline: true }
      // The chosen one has the largest name, wherever they stand.
      if (p.chosen) return { size: outer ? sizes[tips.findIndex((t) => t.id === p.id)] ?? s.names[0] : s.names[0], told: s.form !== "short", sure: s.form === "phone", two: down && outer }
      const d = bound(p.gen - base, id != null ? 1 : 0, 3)
      return { size: outer && d > 1 ? last * fit : s.names[d] * (close.get(p.gen) ?? 1), two: down && outer }
    })
    return { ...out, kind: "braid", chosen: id, fold: way?.fold, first: base, silk: picture }
  }
  // How much more room the name at the start needs than plan.js guesses from its letters.
  function begin(s, name) {
    const { short } = kin.person(root)
    return Math.max(0, width(short, s.names[0]) + 6 - bound(short.length * name * 0.082, 48, name))
  }
  // The way back to the start is the strip itself: its names stand in one line at the top, strung on a
  // thin thread that then sweeps down into the branch. The middle of a long way is folded away.
  function string(s, picture, base, told = () => true) {
    const names = apart(picture.people.map((p) => p.id))
    const all = picture.people.filter((p) => p.gen < base).sort((a, b) => a.gen - b.gen),
      way = all.filter((p) => told(p.id)), // who may be named
      foot = picture.people.find((p) => p.id === picture.base),
      down = s.way === "down",
      size = s.small + 1.5,
      gap = 22,
      y = s.bar - 9,
      wide = way.map((p) => width(wordsOf(kin.person(p.id), names).short, size)),
      limit = foot.x - (down ? 20 : 60)
    if (down) {
      // The thread takes less height than plan.js keeps for it, and the branch gets the rest.
      const from = foot.y,
        end = Math.max(...picture.people.map((p) => p.y)),
        to = y + bound((H - y) * 0.14, 46, 110),
        k = end > from ? (end - to) / (end - from) : 1,
        move = (v) => to + (v - from) * k
      for (const p of picture.people)
        if (p.gen >= base) {
          const by = move(p.y) - p.y
          p.y += by
          p.room = { ...p.room, y0: p.room.y0 + by, y1: p.room.y1 + by }
        }
      for (const e of picture.edges) if (!e.thin) e.path = e.path.map(([x, v]) => [x, move(v)])
      for (const c of picture.columns) c.at = move(c.at)
    }
    // Everyone if they fit, else the first and as many of the last as do.
    let named = way.length,
      at = null
    const lay = () => {
      let x = s.pad
      at = way.map(() => null)
      way.forEach((p, i) => {
        if (i && i < way.length - named + 1) {
          if (i === 1) at.fold = (x += 14) && x - 7
          if (i === way.length - named) x += gap
          return
        }
        at[i] = x + wide[i] / 2
        x += wide[i] + gap
      })
      return at.at(-1)
    }
    while (lay() > limit && named > 2) named--
    way.forEach((p, i) => {
      const x = at[i] ?? at.fold - 5 + (10 * i) / way.length
      p.quiet = at[i] == null
      p.x = Math.min(x, limit)
      p.room = { x0: x - wide[i] / 2 - 1, x1: x + wide[i] / 2 + 1, y0: 0, y1: y - 6 }
    })
    // Anyone who is not to be named lies on the thread between those who are.
    all.forEach((p, i) => {
      if (!way.includes(p)) {
        const next = all.slice(i).find((q) => way.includes(q)),
          before = all[i - 1]
        p.quiet = true
        p.x = next ? (before.x + next.x) / 2 : Math.min(before.x + 9, limit)
        p.room = { x0: p.x, x1: p.x, y0: 0, y1: y - 6 }
      }
      p.y = y
      p.side = "above"
    })
    const spots = new Map(picture.people.map((p) => [p.id, p]))
    for (const e of picture.edges) {
      if (!e.thin) continue
      const a = spots.get(e.from),
        b = spots.get(e.to),
        d = b.x - a.x
      e.path =
        b !== foot
          ? [0, 1 / 3, 2 / 3, 1].map((t) => [a.x + d * t, y])
          : down
            ? [[a.x, y], [a.x + d * 0.8, y], [b.x, y + (b.y - y) * 0.3], [b.x, b.y]]
            : [[a.x, y], [a.x + d * 0.82, y], [b.x - d * 0.82, b.y], [b.x, b.y]]
    }
    return { size, fold: at.fold == null ? null : { x: at.fold, count: way.length - named } }
  }
  // ---------- a group
  // Only its own people have a name and a light, each in their own place. The silk that leads to them
  // is there, quiet and without names, and nobody else is. So the picture is the family pruned to the
  // ways that lead to one of them, as far back as the page has rows for. Whoever is further on is
  // counted at the end of the way, and pressing that count opens the picture there.
  let grown = null // { members, kin, on, cut }: the pruned family of the present group. cut: where ways end for now
  let deeper = null // the end of a way that was opened
  function pruned() {
    if (grown?.members === state.members) return grown
    const on = new Set([...state.members].filter((k) => k === root || childOf(k) != null).flatMap(wayTo))
    deeper = null
    return (grown = { members: state.members, on, up: (id) => known(id).filter((k) => on.has(k) && childOf(k) === id) })
  }
  // How far each way goes: the one that has shown nobody yet, nearest to the start, goes on first, for
  // as long as there are rows. gives the family up to there, and how many generations that is.
  function grow(from, rows, most) {
    const { up } = pruned(),
      ends = new Map([[from, 0]]),
      inside = new Set()
    let within = 0 // people of the group along the ways, whose names need room between the rows too
    for (;;) {
      let best = null,
        worth = Infinity
      for (const [k, far] of ends) {
        const more = up(k)
        const own = state.members.has(k) && k !== root
        if (!more.length || far >= most || ends.size - 1 + more.length + (within + own) * 0.55 > rows) continue
        const w = far + (own ? 100 : 0) + (more.length - 1) * 0.5
        if (w < worth) [worth, best] = [w, k]
      }
      if (best == null) break
      const far = ends.get(best)
      ends.delete(best)
      inside.add(best)
      if (state.members.has(best) && best !== root) within++
      for (const k of up(best)) ends.set(k, far + 1)
    }
    return { deep: Math.max(1, ...ends.values()), kin: { ...kin, parents: (id) => kin.parents(id).map((k) => (inside.has(id) && up(id).includes(k) ? k : null)) } }
  }
  // The same with the way to where it begins.
  function withWay(own, from) {
    const way = new Set(wayTo(from))
    return { ...own, parents: (id) => (id !== from && way.has(id) ? kin.parents(id).map((k) => (way.has(k) && childOf(k) === id ? k : null)) : own.parents(id)) }
  }
  function grove(s) {
    const { on } = pruned(),
      down = s.way === "down",
      member = (k) => state.members.has(k),
      id = chosen(),
      phone = s.form === "phone",
      // Down the page the last names stand on different levels, so their columns can be close.
      last = phone ? 12.5 : s.names[3] * (down ? 0.94 : 1),
      small = phone ? 11 : s.small,
      row = down ? last * 2.4 + small * 1.32 + 6 : s.inline ? last * 1.3 : last * 1.2 + s.small * 1.32 + 5,
      all = [...on].filter(member).map(kin.person),
      names = apart(all.map((p) => p.id)),
      wide = Math.max(60, ...all.map((p) => block(wordsOf(p, names), { size: last, small: s.small, side: down ? "below" : "right", two: down, inline: s.inline, room: 230 }).full)),
      cell = down ? (phone ? 60 : 78) : Math.min(wide + 6, 240)
    const draw = (from) => {
      const first = from === root,
        top = (first ? 0 : s.bar) + (down ? s.sub * 0.6 : 14),
        bottom = down ? 12 + s.small * 1.3 : 8,
        name = down ? cell : Math.min(cell, 160),
        tree = grow(from, Math.max(1, Math.floor(down ? (W - 2 * s.pad) / cell : (H - top - bottom) / row)), down ? Math.max(3, Math.floor((H - top) / 74)) : Math.max(3, Math.floor((W - name - 120) / 74)))
      return planBraid(first ? tree.kin : withWay(tree.kin, from), {
        focus: from,
        frame: { w: W, h: H, way: s.way, gens: tree.deep, beyond: tree.deep, left: s.pad + (down || !first ? 0 : begin(s, name)), right: s.pad, top, bottom, row, name, line: s.small * 1.75 },
      })
    }
    let picture = draw(deeper ?? root)
    if (id != null && on.has(id) && !picture.people.some((p) => p.id === id)) {
      // Someone found by Search: from the last person on the way to them with room for all beyond.
      deeper = wayTo(id).at(-2) ?? root
      picture = draw(deeper)
    }
    const base = picture.people.find((p) => p.id === picture.base).gen,
      way = base ? string(s, picture, base, (k) => k === root || member(k)) : null
    for (const p of picture.people) {
      const outer = !picture.edges.some((e) => e.from === p.id)
      p.chosen = p.id === id
      p.count = outer ? beyond(p.id) : 0
      p.ends = !known(p.id).length
      p.more = outer && !p.ends
      p.quiet = !(member(p.id) || p.id === root || p.count || p.id === id)
    }
    picture.crowded = 1
    // What stands in the upper left corner about the chosen one.
    if (id != null && !base && !down) {
      const p = kin.person(id),
        size = s.small + 1.5
      picture.corner = { w: s.pad + (p.living ? 0 : width([s.form === "short" && p.relation, SURE[p.sure]].filter(Boolean).join("  ·  "), size, false) + 26) + width("Profile", size) + 8, h: s.bar - 6 }
    }
    const out = dress(s, picture, (p) => {
      if (p.gen < base) return { size: way.size, quiet: true, room: Infinity }
      const outer = !picture.edges.some((e) => e.from === p.id)
      if (p.id === root) return { size: s.names[0] }
      if (!member(p.id) && p.id !== id) return { size: small + 1, count: true, two: down }
      if (p.chosen) return { size: s.names[down ? 1 : 0], told: s.form !== "short", two: down && outer }
      return { size: last, small, two: down && outer, inline: s.inline && outer, plain: s.inline && !outer }
    })
    return { ...out, columns: [], kind: "braid", group: true, chosen: id, fold: way?.fold, first: base, silk: picture }
  }
  function trace(s, id) {
    const across = s.way === "across",
      size = across ? s.names[2] : s.names[1],
      people = wayTo(id).map(kin.person),
      wide = Math.max(...people.map((p) => width(p.short, size))),
      frame = { w: W, h: H, way: s.way, gens: people.length, left: s.pad, right: s.pad, top: s.bar, bottom: 14, row: size * 1.2 + s.small * 1.32, name: Math.min(wide * 1.05, across ? 190 : W * 0.38) },
      picture = Object.assign(planTrace(kin, { id, frame }), { crowded: s.bar - 6 }),
      // On a phone held sideways the strip above says what the chosen one is, and needs the height.
      out = dress(s, picture, (p) => ({ size: size * (p.chosen ? 1.2 : 1), strong: p.chosen, told: !(p.chosen && s.form === "short"), inline: false }))
    return { ...out, kind: "trace", chosen: id, silk: picture }
  }

  // ---------- Lifetimes
  let lived = null // { ids, base, trace }: whose lives are shown, and whose parents and grandparents they are
  function lives(s, ids) {
    const phone = s.form === "phone",
      short = s.form === "short",
      names = apart(ids),
      dated = ids.map(kin.person).filter((p) => p.born && p.died),
      size = phone ? 14 : short ? 12 : s.names[3],
      small = short ? 11 : s.small,
      text = phone ? 15 : short ? 13 : s.names[1] * 0.98,
      called = (p) => wordsOf(p, names).short,
      wide = Math.max(60, ...dated.map((p) => width(called(p), size))),
      years = Math.max(0, ...dated.map((p) => width(p.years, small, false))),
      tab = phone ? 0 : wide + 18,
      name = phone ? Math.max(wide, years) : tab + years,
      best = tellBest(kin, ids, chosen(), lived.base),
      // What is said of the year takes the lines it needs, and never less than is usual for the page.
      room = W - 2 * s.pad - (chosen() != null && !state.open ? 74 : 0),
      lines = short ? 1 : Math.max(phone ? 2 : 1, rowsOf(best.words, text, Math.min(room, 900))),
      saying = Math.round(text * 1.32 * lines),
      top = (short ? 4 : 12) + saying + Math.round(text * (phone ? 1.75 : 1.4)) + (short ? 0 : 8)
    // Those without a row stand under the calendar, in words.
    const apartFrom = planLives(kin, { ids, frame: { w: W, h: 1e4, left: 0, right: 0, top: 0, bottom: 0, name, row: 9 } }).left,
      // On a phone on its side they stand at the end of the first line instead.
      print = (left) => {
        if (!short) return footer(s, small, called, left, s.pad, null)
        const all = footer(s, small, called, left, s.pad, 6)
        return footer(s, small, called, left, Math.max(W * 0.5, W - s.pad - all.w - (chosen() != null && !state.open ? 70 : 0)), 6)
      },
      foot = print(apartFrom)
    let bottom = short ? small + 10 : 12 + small * 1.6 + foot.h + (phone ? 4 : 10)
    // A few lives do not need the whole height: the calendar follows close under them.
    const some = ids.length - apartFrom.length,
      most = phone ? 64 : 58,
      spare = Math.max(0, H - top - bottom - (some + 1.8) * most)
    bottom += spare
    const plan = planLives(kin, { ids, frame: { w: W, h: H, left: s.pad, right: s.pad + 8, top, bottom, name, row: Math.max(phone ? size + small + 4 : size + 6, most / 1.45) } }),
      // Where there is no height for all of them the small print grows by those who gave up their row.
      more = plan.left.length === apartFrom.length ? foot : print(plan.left),
      calendar = H - bottom + 6,
      two = phone && plan.pitch >= size + small + 3
    const labels = plan.rows.map((r) => {
      const p = kin.person(r.id),
        b = block({ ...wordsOf(p, names), years: phone && !two ? "" : p.years }, { size: two || !phone ? size : Math.min(size, plan.pitch * 0.84), small, side: "right", inline: !phone })
      return { id: r.id, p: { x: r.x0, y: r.y }, b, x: s.pad - r.x0, y: -b.h / 2, small, align: "start", tab }
    })
    for (const f of more.people) labels.push({ id: f.id, p: { x: f.x, y: 0 }, loose: true, b: block({ short: f.words, years: "", relation: "" }, { size: small + 0.5, small, side: "right", quiet: true }), x: 0, y: short ? f.y : calendar + small * 1.6 + 6 + f.y, small, align: "start" })
    return {
      ...{ s, kind: "lives", ids, plan, chosen: chosen(), base: lived.base, columns: [], edges: [], people: [] },
      points: new Map(plan.rows.map((r) => [r.id, { id: r.id, x: r.x0, y: r.y }])),
      labels,
      words: more.words.map((t) => ({ ...t, y: short ? t.y : calendar + small * 1.6 + 6 + t.y })),
      silk: plan,
      ...{ best, text, saying, lines, top, calendar, small, short, end: short ? more.x - 24 : W - s.pad },
    }
  }
  // The small print: why these people have no row, and their names, set in lines.
  function footer(s, small, called, left, x0, y0) {
    const size = small + 0.5,
      line = small * 1.55,
      people = [],
      words = []
    let x = x0,
      y = y0 ?? 0
    const room = (w) => {
      if (x + w > W - s.pad && x > x0) {
        x = x0
        y += line
      }
    }
    for (const why of Object.keys(APART)) {
      const all = left.filter((p) => p.why === why)
      if (!all.length) continue
      const w = width(APART[why], size, false)
      if (x > x0) x += 14
      room(w + 60)
      words.push({ x, y, text: APART[why], size })
      x += w + 8
      all.forEach((p, i) => {
        const said = called(kin.person(p.id)),
          own = width(said, size)
        room(own)
        people.push({ id: p.id, x, y, words: said })
        x += own + 11
      })
    }
    return { people, words, w: x - x0, x: left.length ? x0 : W - s.pad, h: left.length ? y - (y0 ?? 0) + line : 0 }
  }

  // ---------- the year
  // cursor: the year it stands on, and whether that was chosen here (own) or is the one most worth seeing.
  const cursor = { year: null, own: false, best: null, x: 0, held: null }
  const axis = el(chart, "div", "br-axis"),
    scrub = el(chart, "div", "br-scrub"),
    hand = el(chart, "div", "br-cursor"),
    figure = el(hand, "b", ""),
    ages = el(hand, "div", "br-ages")
  hand.setAttribute("role", "slider")
  hand.setAttribute("aria-label", "Year")
  hand.tabIndex = 0
  function setLives() {
    chart.inert = now.kind !== "lives"
    chart.hidden = said.hidden = now.kind !== "lives"
    if (now.kind !== "lives") return
    const { s, plan, text, saying, top, calendar, small, words } = now,
      { from, to, ticks } = plan.axis
    axis.replaceChildren()
    for (const t of ticks) {
      const n = el(axis, "span", "", String(t.year))
      n.style.left = Math.round(Math.min(t.x, W - s.pad - 14)) + "px"
      n.style.top = Math.round(calendar) + "px"
    }
    for (const w of words) {
      const n = el(axis, "em", "", w.text)
      n.style.left = w.x.toFixed(1) + "px"
      n.style.top = w.y.toFixed(1) + "px"
      n.style.fontSize = w.size + "px"
    }
    axis.style.fontSize = small + "px"
    said.style.cssText = "left:" + s.pad + "px;top:" + (now.short ? 4 : 12) + "px;font-size:" + text.toFixed(1) + "px;max-width:" + Math.round(Math.min(now.end - s.pad - (now.chosen != null && !state.open ? 70 : 0), 900)) + "px"
    const high = (now.short ? 4 : 12) + saying + (s.form === "phone" ? 4 : 0)
    hand.style.top = high + "px"
    hand.style.height = Math.round(calendar - high - 2) + "px"
    figure.style.fontSize = (text * (now.s.form === "desk" ? 1.12 : 1.2)).toFixed(1) + "px"
    ages.style.fontSize = Math.min(small, plan.pitch * 0.8).toFixed(1) + "px"
    const x0 = plan.at(from)
    scrub.style.cssText = "left:" + Math.round(x0 - 14) + "px;width:" + Math.round(plan.at(to) - x0 + 28) + "px;top:" + high + "px;height:" + Math.round(calendar + small * 1.4 - high) + "px"
    hand.setAttribute("aria-valuemin", from)
    hand.setAttribute("aria-valuemax", to)
    ages.replaceChildren()
    now.age = new Map(
      plan.rows.map((r) => {
        const n = el(ages, "span", "")
        n.style.top = Math.round(r.y - high) + "px"
        return [r.id, n]
      }),
    )
    now.close = plan.pitch < 23
    ages.classList.toggle("tight", now.close)
    cursor.best = now.best
    if (cursor.seek && cursor.best.year != null) {
      cursor.year = cursor.best.year
      state.year = null
    } else if (state.year != null) cursor.year = state.year
    else if (!cursor.own || cursor.year == null) cursor.year = cursor.best.year ?? Math.round((from + to) / 2)
    cursor.seek = false
    standOn(cursor.year)
    // The page's own year control is the same year.
    if (state.year == null && cursor.year != null) tellPage(cursor.year)
  }
  let asked = 0
  function tellPage(year) {
    state.year = year
    cancelAnimationFrame(asked)
    asked = requestAnimationFrame(() => !dead && options.onYear?.(year))
  }
  // Puts the cursor on a year. x: where the hand is, while it holds the cursor; else the year's own place.
  let stood = null
  function standOn(year, x = null, ms = TIME.year) {
    const { plan } = now,
      { from, to } = plan.axis,
      y = bound(year, from, to)
    cursor.year = year
    cursor.x = x ?? plan.at(y)
    if (x == null) hand.classList.add("glide")
    hand.style.transform = "translate3d(" + cursor.x.toFixed(2) + "px,0,0)"
    ages.classList.toggle("back", cursor.x > W - 52)
    // The year itself stays on the page at the very end of the calendar.
    const half = width(String(year), now.text * 1.2) / 2 + 5
    figure.style.left = (bound(cursor.x, half, W - half) - cursor.x).toFixed(1) + "px"
    if (stood !== year || x == null) {
      stood = year
      const told = tellYear(kin, now.ids, year, now.base),
        words = year === cursor.best?.year ? cursor.best.words : told.words,
        alive = new Map(told.alive.map((a) => [a.id, a]))
      setText(figure, String(year))
      const event = now.s.form === "desk" && options.eventIn?.(year, now.plan.rows.map((r) => r.id))
      setText(said, words)
      // A longer sentence than there is room for is set a little smaller.
      said.style.fontSize = (now.text * (rowsOf(words, now.text, parseFloat(said.style.maxWidth)) > now.lines ? 0.88 : 1)).toFixed(1) + "px"
      if (event) el(said, "span", "", event.headline)
      hand.setAttribute("aria-valuenow", year)
      hand.setAttribute("aria-valuetext", year + ". " + words)
      for (const [id, n] of now.age) {
        const a = alive.get(id)
        setText(n, a ? (a.about ? "about " : "") + a.age : "")
        labels.get(id)?.li.classList.toggle("gone", !a)
      }
      now.gone = now.plan.rows.filter((r) => !alive.has(r.id)).map((r) => r.id)
    }
    silk.shade({ dark: now.gone, year, at: cursor.x }, still() ? 0 : ms)
    refresh()
  }
  const drag = (e) => {
    hand.classList.remove("glide")
    const x = bound(e.clientX - chart.getBoundingClientRect().left, now.plan.at(now.plan.axis.from), now.plan.at(now.plan.axis.to)),
      year = now.plan.yearAt(x)
    cursor.own = true
    standOn(year, x, 120)
    if (state.year !== year) tellPage(year)
  }
  for (const n of [scrub, hand]) {
    n.addEventListener("pointerdown", (e) => {
      if (e.button || cursor.held) return
      cursor.held = { n, id: e.pointerId }
      hold(n, n, e.pointerId)
      hand.classList.add("held")
      drag(e)
    })
    n.addEventListener("pointermove", (e) => cursor.held?.n === n && cursor.held.id === e.pointerId && drag(e))
    for (const k of ["pointerup", "pointercancel", "lostpointercapture"])
      n.addEventListener(k, () => {
        if (!cursor.held) return
        cursor.held = null
        hand.classList.remove("held")
        if (now.kind === "lives") standOn(cursor.year)
      })
  }
  hand.addEventListener("keydown", (e) => {
    const { from, to } = now.plan.axis,
      by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10, Home: -1e5, End: 1e5 }[e.key]
    if (!by || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    e.stopPropagation()
    cursor.own = true
    const year = bound(cursor.year + by * (e.shiftKey && Math.abs(by) === 1 ? 10 : 1), from, to)
    standOn(year)
    tellPage(year)
  })

  // ---------- names
  // A label: li, point, name (elements); at: its place from the person's point, its size against the
  // one it is set in, and how much of it is there; from and to: where it comes from and goes.
  function newLabel(id) {
    const li = document.createElement("li"),
      point = el(li, "i", "br-point"),
      name = el(li, "button", "br-name"),
      p = kin.person(id)
    name.type = "button"
    name.tabIndex = -1
    name.dataset.id = id
    li.className = "br-person"
    if (p.family != null) li.dataset.line = p.family
    name.addEventListener("focus", () => {
      stand(id)
      if (name.matches(":focus-visible")) pointAt(id)
    })
    name.addEventListener("blur", () => pointed === id && !hovering && pointAt(null))
    // A finger or a mouse is answered by onTap, and its click may land on whoever has come to stand there
    // since. On a busy page that click is late, but it still bears the time of the tap. What is left is
    // the keyboard, or a screen reader.
    name.addEventListener("click", (e) => performance.now() - tapped.at > 500 && e.timeStamp - tapped.time > 500 && e.timeStamp > came && (e.stopPropagation(), press(id)))
    return { id, li, point, name, words: "", at: null, from: null, to: null, going: false }
  }
  function write(L, n) {
    const { b } = n,
      p = kin.person(n.id),
      key = [b.lines.join("|"), b.after, b.dates.join("|"), b.ties.join("|"), b.row, b.told, b.sure, n.align, b.size.toFixed(1), n.tab, b.more].join("~")
    if (L.words === key) return
    L.words = key
    L.name.replaceChildren()
    const text = el(L.name, "span", "br-text")
    b.lines.forEach((t) => el(text, "span", "", t))
    if (b.after) {
      text.lastChild.append(" ")
      el(text.lastChild, "span", "br-after", b.after).style.fontSize = n.small.toFixed(2) + "px"
    }
    const small = el(L.name, "small", "")
    const years = el(small, "span", "br-years")
    const rel = el(small, "span", "br-rel")
    stack(years, b.dates)
    stack(rel, b.ties)
    if (b.sure) el(small, "span", "br-rel", b.sure)
    if (b.more) el(small, "span", "br-more", b.more)
    L.name.className = "br-name br-" + n.align + (b.row ? " br-row" : "") + (b.years || b.more ? "" : " br-bare") + (b.told ? " br-told" : "")
    L.name.style.fontSize = b.size.toFixed(2) + "px"
    small.style.fontSize = n.small.toFixed(2) + "px"
    small.style.marginLeft = n.tab ? "0" : ""
    text.style.width = n.tab ? n.tab.toFixed(1) + "px" : ""
    L.name.style.width = b.w + "px"
  }
  const stack = (node, lines) => lines.forEach((t, i) => node.append(...(i ? [document.createElement("br"), t] : [t])))
  // What a screen reader says of someone here.
  function spoken(id) {
    const p = kin.person(id),
      kid = childOf(id),
      mother = kid != null && kin.parents(kid)[1] === id
    return [
      p.short,
      p.relation && p.relation !== p.short ? lower(p.relation) : "",
      p.years.replace("–", " to "),
      kid != null && kid !== root ? (mother ? "mother" : "father") + " of " + kin.person(kid).short : "",
      p.living ? "" : lower(SURE[p.sure]),
    ]
      .filter(Boolean)
      .join(", ")
  }
  // The order of the list is the order of the tree: each person, then the father's side, then the mother's.
  function inOrder(ids) {
    const all = new Set(ids),
      out = [],
      visit = (id) => {
        if (all.delete(id)) out.push(id)
        for (const k of known(id)) if (all.size && ways.has(k)) visit(k)
      },
      ways = new Set(ids.flatMap(wayTo))
    visit(root)
    return [...out, ...all]
  }
  function setLabels(ms) {
    const next = new Map(now.labels.map((n) => [n.id, n]))
    for (const L of labels.values()) if (!next.has(L.id)) leave(L, ms)
    const last = [null, null]
    for (const id of inOrder([...next.keys()])) {
      const n = next.get(id)
      let L = labels.get(id)
      if (!L) labels.set(id, (L = newLabel(id)))
      const old = L.at && { ...L.at, size: L.at.k * L.size }
      write(L, n)
      const inWay = !!n.b.quiet && !n.loose && !n.count
      L.name.setAttribute("aria-label", n.count ? "Open this way: " + n.b.lines[0] : inWay ? "Back to " + kin.person(id).short : spoken(id))
      if (inWay || n.count) L.name.removeAttribute("aria-pressed")
      else L.name.setAttribute("aria-pressed", String(id === now.chosen))
      L.li.classList.toggle("chosen", id === now.chosen)
      L.li.classList.toggle("way", !!n.b.quiet && !n.count)
      L.li.classList.toggle("loose", !!n.loose)
      L.li.classList.toggle("count", !!n.count)
      L.li.classList.toggle("mute", !!n.mute)
      L.count = !!n.count
      if (now.kind !== "lives" || n.loose) L.li.classList.remove("gone")
      L.size = n.b.size
      L.to = { x: n.x, y: n.y, k: 1, a: 1 }
      L.at = old ? { x: old.x, y: old.y, k: old.size / L.size, a: old.a } : { ...L.to, a: 0 }
      L.from = { ...L.at }
      // Someone without a row in Lifetimes has no silk there, and goes to their place in the small print.
      L.loose = !!n.loose
      L.start = L.last || [n.p.x, n.p.y]
      L.goal = [n.p.x, n.p.y]
      L.box = n
      L.going = false
      L.li.inert = false
      // Someone new goes in where they belong. Nobody who stays is moved, so the focus stays with them.
      // Someone on the way back stands in the landmark Path, everyone else in the tree.
      const inPath = !!n.b.quiet && !n.loose && !n.count,
        into = inPath ? path : list,
        spot = last[+inPath] ? last[+inPath].nextSibling : into.firstChild
      if (L.li.parentNode !== into || (spot !== L.li && !L.li.contains(document.activeElement))) {
        const held = L.li.contains(document.activeElement)
        into.insertBefore(L.li, spot)
        if (held) L.name.focus({ preventScroll: true })
      }
      last[+inPath] = L.li
    }
    path.parentNode.hidden = !path.children.length
    const held = labels.get(+document.activeElement?.dataset?.id)
    if (!held || held.going) stand(standing != null && next.has(standing) ? standing : (now.chosen ?? now.ids[0]))
  }
  function leave(L, ms) {
    L.going = true
    L.li.inert = true
    L.from = { ...L.at }
    L.to = { ...L.at, a: 0 }
    if (!ms) drop(L)
  }
  function drop(L) {
    L.li.remove()
    labels.delete(L.id)
  }
  // One name at a time is in the order of the Tab key; the arrow keys go on from there.
  let standing = null
  function stand(id) {
    if (labels.has(standing)) labels.get(standing).name.tabIndex = -1
    standing = id
    if (labels.has(id)) labels.get(id).name.tabIndex = 0
  }

  let arriving = [], // what comes up while the present change goes on
    leaving = false // the calendar is on its way out
  // Puts every name beside its point. While the picture changes that is wherever the silk has it.
  function follow() {
    const u = flow ? Math.min(1, flow.done / flow.ms) : 1,
      e = smooth(u),
      // Into Lifetimes a name rides on its silk first and goes to its place in the margin as the silk
      // comes to lie level. On the way back it joins its silk early.
      off = smooth(flow?.way === "in" ? part(u, 0.36, 1) : flow?.way === "out" ? part(u, 0, 0.62) : u),
      { x, y, k } = cam,
      snap = (v) => Math.round(v * dpr) / dpr
    for (const L of [...labels.values()]) {
      const { from, to, at } = L,
        p = u === 1 && !L.going ? L.goal : L.loose ? [lerp(L.start[0], L.goal[0], e), lerp(L.start[1], L.goal[1], e)] : silk.pointAt(L.id) || L.goal
      L.last = p
      at.x = lerp(from.x, to.x, off)
      at.y = lerp(from.y, to.y, off)
      at.k = lerp(from.k, to.k, off)
      at.a = L.loose && flow?.way === "in" ? 1 - 0.8 * Math.sin(Math.PI * u) : to.a > from.a ? lerp(from.a, to.a, part(u, from.a ? 0 : 0.6, 1)) : lerp(from.a, to.a, part(u, 0, 0.18))
      if (u === 1 && L.going) {
        drop(L)
        continue
      }
      const px = x + k * p[0],
        py = y + k * p[1]
      L.li.style.opacity = at.a > 0.995 ? "" : at.a.toFixed(3)
      L.point.style.transform = "translate(" + px.toFixed(2) + "px," + py.toFixed(2) + "px)"
      // Silk seen closer is wider, so the names stand off by as much.
      const wider = (k - 1) * (L.box?.clear || 0),
        nx = px + at.x + (L.box?.side === "right" ? wider : L.box?.side === "left" ? -wider : 0),
        ny = py + at.y + (L.box?.side === "below" ? wider : L.box?.side === "above" ? -wider : 0)
      L.name.style.transform = u < 1 ? "translate(" + nx.toFixed(2) + "px," + ny.toFixed(2) + "px) scale(" + at.k.toFixed(4) + ")" : "translate(" + snap(nx) + "px," + snap(ny) + "px)"
    }
    // On that ride the years and the points of light stay behind, and come up when it is nearly over.
    stage.classList.toggle("riding", u < 0.74 && !!flow?.way)
    // What is written around the picture belongs to its end, and comes up with it.
    for (const n of arriving) n.style.opacity = u === 1 ? "" : part(u, 0.52, 0.96).toFixed(3)
    if (flow?.way === "out" || leaving) {
      leaving = u < 0.2
      chart.style.opacity = said.style.opacity = leaving ? (1 - u / 0.2).toFixed(3) : ""
      chart.hidden = said.hidden = !leaving && now.kind !== "lives"
    }
    if (u === 1) flow = null
  }

  // ---------- the words around the picture
  function setHeads() {
    heads.replaceChildren()
    const { s, columns } = now
    if (now.kind !== "braid") return
    const down = s.way === "down",
      middle = now.points.get(now.base).x,
      lift = Math.max(0, ...now.labels.map((n) => (n.align === "start" || n.align === "end" ? n.b.h / 2 : 0))) + s.head * 0.8 + 4
    columns.forEach((c, i) => {
      // The chosen person's own name says it already.
      if (!i && (now.first || c.words === kin.person(root).short)) return
      const wide = width(c.words, s.head, false),
        outer = i && i === columns.length - 1
      let x, y
      if (!down) {
        // The last names begin beside their points, and so does the word above them.
        x = bound(outer ? c.at + now.tail + 6 : i ? c.at - wide / 2 : c.at - wide, s.pad, W - s.pad - wide)
        y = (now.chosen != null ? s.bar : 0) + 10 + s.head * 0.65
        if (!open(x, y - s.head * 0.5, wide, s.head)) return
      } else {
        // Down the page the words stand on the middle line: level with their people, or just above
        // them, or under the last names.
        x = middle - wide / 2
        const under = Math.max(...now.labels.map((n) => (n.p.gen === c.gen ? n.p.y + n.y + n.b.h : 0))) + s.head,
          row = now.people.filter((p) => p.gen === c.gen),
          free = (v) => open(x - 7, v - s.head * 0.6, wide + 14, s.head * 1.2)
        y = !i ? 8 + s.head * 0.65 : [c.at, ...(outer ? (under + s.head * 0.7 < H ? [under] : []) : [c.at - lift])].find(free)
        if (y == null && row.length === 2) (y = c.at), (x = (row[0].x + row[1].x - wide) / 2)
        if (y == null || (row.length === 2 && !open(x - 4, y - 5, wide + 8, 10))) return
      }
      const n = el(heads, "span", "", c.words)
      n.style.fontSize = s.head + "px"
      n.style.left = Math.round(x) + "px"
      n.style.top = Math.round(y - s.head * 0.65) + "px"
    })
  }
  // Someone who joins the family far back is told how many generations lie between, on the way there.
  function setGap() {
    const { s, columns } = now
    if (!kin.gap || now.kind !== "braid" || now.first || columns.length < 2) return
    const wide = width(kin.gap, s.head, false),
      n = el(heads, "span", "", kin.gap)
    n.style.fontSize = s.head + "px"
    if (s.way === "across") {
      n.style.left = Math.round((columns[0].at + columns[1].at - wide) / 2) + "px"
      n.style.top = "10px"
    } else {
      // Under the words over the first row, or over them where a name stands there.
      const x = now.points.get(now.base).x - wide / 2,
        y = heads.children.length ? parseFloat(heads.firstChild.style.top) : columns[1].at - s.head,
        spot = [y + s.head * 1.5, y - s.head * 1.5].find((v) => open(x - 4, v, wide + 8, s.head * 1.2))
      if (spot == null) return n.remove()
      n.style.left = Math.round(x) + "px"
      n.style.top = Math.round(spot) + "px"
    }
  }
  // Whether nothing is drawn or written in a box of the picture.
  function open(l, t, w, h, { labels, edges } = now, air = 6) {
    for (const { p, x, y, b } of labels) if (p.x + x < l + w && p.x + x + (b.row ? reach(b) : b.w) > l && p.y + y < t + h && p.y + y + b.h > t) return false
    for (const e of edges)
      for (let i = 0; i <= 24; i++) {
        const [x, y] = onCurve(e.path, i / 24)
        if (x > l - air && x < l + w + air && y > t - air && y < t + h + air) return false
      }
    return true
  }
  let stripped = ""
  function setStrip() {
    const { s, chosen: id, fold } = now,
      key = [id, state.open, fold?.x, W, now.kind, s.form, now.group && now.first].join("|")
    if (key === stripped) return false
    stripped = key
    const held = strip.contains(document.activeElement)
    strip.replaceChildren()
    if (fold) {
      const b = el(strip, "button", "br-fold", "…")
      b.type = "button"
      b.style.left = fold.x + "px"
      b.style.top = s.bar - 15 - (s.small + 1.5) * 0.6 - 21 + "px"
      b.setAttribute("aria-label", "Show the " + fold.count + " people between")
      b.onclick = () => options.onTrace?.(id)
    }
    if (id != null && !state.open) {
      const p = kin.person(id)
      // On a phone these words stand with the name instead. On its side there is more room up here.
      const words = s.form === "phone" || p.living || (s.form === "short" && now.kind === "lives") ? [] : [s.form === "short" && p.relation, SURE[p.sure]].filter(Boolean)
      if (words.length) el(strip, "span", "br-sure", words.join("  ·  "))
      const b = el(strip, "button", "br-profile", "Profile")
      b.type = "button"
      b.setAttribute("aria-label", "Profile of " + p.short)
      b.onclick = () => options.onProfile?.(id)
    }
    strip.style.height = (s.form === "short" && now.kind === "lives" ? 26 : s.bar) + "px"
    strip.style.fontSize = s.small + 1.5 + "px"
    strip.style.paddingInline = s.pad + "px"
    // In a whole group the last names reach the upper right corner. The upper left one is always free.
    strip.classList.toggle("start", !!now.group && !now.first && s.way === "across")
    if (held && !strip.contains(document.activeElement)) (strip.querySelector(".br-profile") || labels.get(id)?.name)?.focus({ preventScroll: true })
  }

  // ---------- light and dark
  // Everyone from here back to the start, as far as they are in the picture.
  const homeward = (id) => new Set(wayTo(id))
  function mood() {
    if (pointed != null) return homeward(pointed)
    if (now.group && state.branch == null) return new Set(now.ids.filter((k) => state.members.has(k)).concat(root))
    if (state.branch == null || now.kind === "trace") return null
    return new Set(now.ids.filter((k) => kin.person(k).family === state.branch || known(k).some((q) => now.points.has(q) && outermost(q, 4).some((o) => kin.person(o).family === state.branch))))
  }
  function light(ms = TIME.point) {
    if (!now) return
    const lit = mood()
    silk.light(lit && [...lit], still() ? 0 : ms)
    stage.classList.toggle("pointing", pointed != null)
    for (const L of labels.values()) {
      L.li.classList.toggle("dim", !!lit && !lit.has(L.id) && !(now.group && pointed == null))
      L.li.classList.toggle("here", L.id === pointed)
    }
    refresh()
  }
  const unborn = (id) => {
    if (state.year == null || now.kind === "lives") return false
    const p = kin.person(id)
    return (p.lit ?? p.born ?? -1e4) > state.year
  }
  function shade(ms = TIME.year) {
    if (!now) return
    if (now.kind === "lives") return
    const held = labels.get(+document.activeElement?.dataset?.id),
      dark = now.ids.filter((k) => unborn(k) || (state.path && !now.group && !state.path.has(k)))
    for (const n of now.labels) {
      const L = labels.get(n.id),
        gone = unborn(n.id),
        back = !!n.b.quiet || n.id === root, // the way back stays readable and in reach, and so does the start
        out = !!state.path && !now.group && !state.path.has(n.id)
      L?.li.classList.toggle("later", gone && !back)
      L?.li.classList.toggle("yet", gone && n.id === root)
      L?.li.classList.toggle("out", out && !gone && !back)
      if (L) L.name.disabled = gone && !back
    }
    // Whoever goes dark with the focus on them hands it to the start.
    if (held?.name.disabled) labels.get(root)?.name.focus({ preventScroll: true })
    silk.shade({ dark, year: state.year, at: null }, still() ? 0 : ms)
    refresh()
  }
  function link() {
    for (const L of labels.values()) L.li.classList.toggle("linked", !!state.link?.includes(L.id))
  }
  let hovering = false
  function pointAt(id) {
    if (id === pointed) return
    pointed = id
    light()
    // Silk that carries no name still says whose it is.
    const p = id != null && (!labels.has(id) || labels.get(id).box?.mute) && now.points.get(id)
    hint.classList.toggle("on", !!p)
    if (!p) return
    const { short, relation } = kin.person(id),
      x = cam.x + cam.k * p.x,
      wide = width(short, 14)
    hint.replaceChildren()
    el(hint, "span", "", short)
    if (relation) el(hint, "small", "", relation)
    hint.style.transform = "translate(" + Math.round(bound(x, wide / 2 + 8, W - wide / 2 - 8)) + "px," + Math.round(cam.y + cam.k * p.y - (silk.girth?.(id) || 6) - 10) + "px) translate(-50%,-100%)"
  }

  // ---------- the hand
  stage.setPointerCapture = (id) => hold(Element.prototype, stage, id)
  const tapped = { at: -1e4, time: -1e4, x: 0, y: 0, id: null }
  function pick(x, y, finger) {
    const air = finger ? 11 : 4
    let best = null,
      near = Infinity,
      least = Infinity
    for (const L of labels.values()) {
      if (L.going || L.box?.mute || L.li.classList.contains("later")) continue
      const px = cam.x + cam.k * L.goal[0],
        py = cam.y + cam.k * L.goal[1],
        { b, align, tab } = L.box,
        // As wide as the words are that can be seen. The relationship comes up only under a mouse.
        wide = Math.max(!finger && L.id === pointed ? b.full : reach(b), tab ? tab + b.run - b.w : 0), // in Lifetimes the years stand in a column
        more = b.row ? 0 : Math.max(0, wide - b.w), // what stands under the name can be wider than it
        l = px + L.to.x - (align === "center" ? more / 2 : align === "end" ? more : 0),
        t = py + L.to.y,
        dx = Math.max(l - x, 0, x - l - wide),
        dy = Math.max(t - y, 0, y - t - b.h),
        d = Math.min(Math.hypot(dx, dy), Math.max(0, Math.hypot(px - x, py - y) - 6))
      // Where two reach the same spot, the one whose words are nearer to it.
      const off = Math.hypot(x - l - wide / 2, y - t - b.h / 2)
      if (d < near || (d === near && off < least)) [near, best, least] = [d, L.id, off]
    }
    if (near <= air) return best
    const hit = silk.hit((x - cam.x) / cam.k, (y - cam.y) / cam.k, (finger ? 16 : 9) / cam.k)
    const own = labels.get(hit)
    return hit != null && (own && !own.box?.mute ? !own.li.classList.contains("later") : (own || !finger) && now.points.has(hit)) ? hit : near < (finger ? 24 : 8) ? best : null
  }
  function press(id) {
    tapped.id = id
    // In a group, the count at the end of a way opens the picture there, and the start closes it again.
    if (labels.get(id)?.count || (id === root && deeper != null)) {
      tapped.id = null
      deeper = id === root ? null : id
      pointed = null
      recompose(TIME.unfold)
      if (id !== root || now.chosen == null) return
    }
    if (id === (now.chosen ?? root)) return options.onProfile?.(id)
    // With more of the group behind them, the picture opens there, as it does for anyone chosen.
    if (now.group && labels.get(id)?.box?.p.count) deeper = id
    options.onChoose?.(id)
  }
  // Closer in, somebody is always in sight. When the hand rests with no name on the page, the nearest
  // person comes in from the side they are on.
  let alone = 0
  function company() {
    if (!visible || dead || flow || cam.k < 1.6) return
    if (pad.busy) return (alone = setTimeout(company, 160))
    let near = null,
      least = Infinity
    for (const L of labels.values()) {
      if (L.going || !L.goal || L.li.classList.contains("later")) continue
      const l = cam.x + cam.k * L.goal[0] + L.to.x,
        t = cam.y + cam.k * L.goal[1] + L.to.y,
        { full, h } = L.box.b,
        // How far the picture has to move for the whole name to be on the page.
        dx = l < 24 ? 24 - l : l + full > W - 24 ? W - 24 - l - full : 0,
        dy = t < 24 ? 24 - t : t + h > H - 24 ? H - 24 - t - h : 0,
        d = Math.hypot(dx, dy)
      if (d < least) [least, near] = [d, { k: cam.k, x: cam.x + dx, y: cam.y + dy }]
    }
    if (near && least > 0.5) pad.fly(near, 420)
  }
  const pad = panZoom(stage, {
    enabled: (e) => !(e?.target?.closest && e.target.closest(".br-strip, .br-chart")),
    limits: () => (now?.kind === "lives" ? [1, 1] : [1, 3.2]),
    settle: (t, why) => {
      if (why === "drag" && t.k < 0.88) options.onOut?.() // two fingers go on from the whole braid to the whole family
      const k = Math.max(1, t.k)
      return { k, x: bound(t.x, W - W * k, 0), y: bound(t.y, H - H * k, 0) }
    },
    onChange(t) {
      const was = cam.k > 1.01
      cam = t
      clearTimeout(alone)
      if (t.k > 1.6) alone = setTimeout(company, 240)
      silk.look?.(t.x, t.y, t.k)
      stage.classList.toggle("near", t.k > 1.01)
      if (was !== t.k > 1.01) options.onMoved?.(t.k > 1.01)
      refresh()
    },
    onTap(x, y, e) {
      // A second tap in the same place means the same person, who may have moved off from under it: their profile.
      // A slow one means that only where nobody else has come to stand meanwhile.
      const near = tapped.id != null && Math.hypot(x - tapped.x, y - tapped.y) < 32,
        after = e.timeStamp - tapped.time,
        id = near && after < 420 ? null : pick(x, y, e.pointerType !== "mouse")
      Object.assign(tapped, { at: performance.now(), time: e.timeStamp, x, y })
      if (near && id == null && after < 1000) return options.onProfile?.(tapped.id)
      tapped.id = null
      if (id == null) options.onBackground?.()
      else press(id)
    },
    // The second tap may come after the person has moved off from under the finger.
    onDoubleTap(x, y) {
      const { id } = tapped
      tapped.at = performance.now()
      if (id != null) return options.onProfile?.(id)
      if (cam.k > 1.6) resetCamera()
      else pad.zoomBy(2, 320, x, y)
    },
  })
  stage.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || e.buttons || !now) return
    const over = e.target.closest(".br-strip"),
      box = stage.getBoundingClientRect(),
      id = over ? null : pick(e.clientX - box.left, e.clientY - box.top, false)
    hovering = id != null
    stage.style.cursor = id != null ? "pointer" : ""
    pointAt(id)
  })
  stage.addEventListener("pointerleave", () => {
    hovering = false
    pointAt(null)
  })

  // ---------- the keyboard: from a child to a parent, across to the other parent, and back
  const taken = new Map() // the parent someone was last left for
  let awaited = null // who gets the focus once the picture shows them
  function walk(dx, dy) {
    if (!now) return
    const at = labels.has(standing) && !labels.get(standing).going ? standing : (now.chosen ?? root),
      go = (id) => {
        const L = labels.get(id)
        if (!L || L.going) return false
        if (L.name.disabled) return true // not born yet in this year
        L.name.focus({ preventScroll: true })
        pointAt(id)
        return true
      }
    if (!document.activeElement?.closest?.(".br-person")) return go(labels.get(at)?.name.disabled ? root : at)
    if (now.kind === "trace") {
      const i = now.ids.indexOf(at) + (dx + dy > 0 ? 1 : -1)
      return go(now.ids[i])
    }
    if (now.kind === "lives") {
      const rows = now.labels.map((n) => n.id)
      return dy ? go(rows[rows.indexOf(at) + dy]) : null
    }
    const across = now.s.way === "across",
      on = across ? dx : dy,
      side = across ? dy : dx
    if (on > 0) {
      const up = known(at),
        to = up.includes(taken.get(at)) ? taken.get(at) : up[0]
      if (to == null || go(to)) return
      awaited = to
      return options.onChoose?.(at)
    }
    if (on < 0) {
      const kid = childOf(at)
      if (kid == null) return
      taken.set(kid, at)
      if (go(kid)) return
      awaited = kid
      return options.onChoose?.(kid)
    }
    const own = now.points.get(at),
      row = [...now.points.values()].filter((p) => p.gen === own.gen).sort((a, b) => (across ? a.y - b.y : a.x - b.x))
    go(row[row.indexOf(own) + side]?.id)
  }
  const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  for (const n of [list, path]) n.addEventListener("keydown", (e) => {
    if (!KEYS[e.key] || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    e.stopPropagation()
    walk(...KEYS[e.key])
  })

  // ---------- drawing
  function queue() {
    if (visible && seen && !covered && !dead && !raf && !document.hidden) raf = requestAnimationFrame(frame)
  }
  function refresh() {
    stale = true
    queue()
  }
  function frame(t) {
    raf = 0
    if (!visible || !seen || covered || dead || document.hidden) return
    const drifting = !still(),
      moving = !!flow || silk.moving()
    if (!moving && !stale && !time.due(t)) return drifting ? queue() : undefined
    time.beat(t, !drifting)
    render(moving || stale, t)
    if (drifting || flow || silk.moving()) queue()
  }
  let drawn = 0 // when that was, by the page's own time
  function render(words = true, t = performance.now()) {
    if (!visible || dead) return
    stale = false
    if (flow) flow.done += Math.max(0, t - drawn)
    drawn = t
    // The silk first: it says where everyone's point is in this very frame.
    silk.draw(time.t, t)
    if (words) follow()
  }
  let shown = "" // what the present picture was made for: coming back to the same one leaves a close look as it was
  // Goes to the picture that belongs to the present state.
  function recompose(ms) {
    if (!visible) return (due = true)
    due = false
    if (still()) ms = 0
    const was = now?.kind
    now = compose()
    came = performance.now()
    const made = [W, H, state.selectedId, state.trace, state.lives, state.dates, state.link, deeper, state.members && [...state.members].join("-")].join()
    const stay = made === shown
    shown = made
    stage.dataset.kind = now.kind
    stage.dataset.way = now.s.way
    // Pressing again stops the names where they are, and they go on from there.
    // Lives that come first of all are made of the silk their braid would have had.
    if (!was && now.kind === "lives") silk.show(lived.from, 0)
    silk.show(now.silk, ms)
    // How far a name keeps from its silk in a close look: by the silk of this picture, not of the last.
    for (const n of now.labels) n.clear = n.side === "right" && now.s.way === "across" ? now.tail : silk.girth?.(n.id) || 8
    setLabels(ms)
    setHeads()
    setGap()
    const written = setStrip() !== false
    setLives()
    for (const n of arriving) n.style.opacity = ""
    arriving = ms ? [heads, ...(written ? [strip] : []), ...(now.kind === "lives" && was !== "lives" ? [chart, said] : [])] : []
    leaving = ms > 0 && was === "lives" && now.kind !== "lives"
    if (!leaving && now.kind !== "lives") chart.style.opacity = said.style.opacity = ""
    if (cam.k !== 1 && !stay) pad.fly({ x: 0, y: 0, k: 1 }, ms)
    flow = ms ? { done: 0, ms, way: was === now.kind ? "" : now.kind === "lives" ? "in" : was === "lives" ? "out" : "" } : null
    link()
    shade(ms)
    light(ms)
    if (awaited != null) {
      if (labels.has(awaited)) labels.get(awaited).name.focus({ preventScroll: true })
      awaited = null
    }
    if (ms) queue()
    else render()
  }
  function update(patch, ms) {
    if (dead) return
    const was = { ...state }
    Object.assign(state, patch)
    const changed = (...keys) => keys.some((k) => was[k] !== state[k])
    if (changed("light")) {
      stage.classList.toggle("br-day", !!state.light)
      silk.theme(!!state.light)
    }
    if (changed("motion")) silk.still(still())
    if (changed("lives")) Object.assign(cursor, { year: null, own: false })
    // Choosing someone in Lifetimes asks what is worth knowing about them, so the cursor goes there.
    else if (patch.seek && changed("selectedId") && state.lives && chosen() != null) cursor.seek = true
    if (changed("selectedId", "trace", "lives")) {
      pointed = null
    }
    const time_ = ms === 0 ? 0 : changed("lives") ? TIME.lives : changed("trace") ? TIME.trace : TIME.unfold
    if (!now || changed("selectedId", "trace", "lives", "dates", "link", "members")) return recompose(time_)
    if (!visible) return (due = true)
    if (changed("open")) setStrip()
    if (changed("year") && now.kind === "lives") standOn(state.year ?? cursor.best?.year ?? cursor.year)
    if (changed("year", "path")) shade()
    if (changed("branch")) light(TIME.year)
    refresh()
  }
  let last = 0
  function resize() {
    const same = visible && W === stage.clientWidth && H === stage.clientHeight && dpr === sharpness(W, H)
    if (same) return
    const back = !visible
    visible = !!(stage.clientWidth && stage.clientHeight)
    if (!visible) {
      cancelAnimationFrame(raf)
      raf = 0
      return
    }
    W = stage.clientWidth
    H = stage.clientHeight
    dpr = sharpness(W, H)
    const key = [W, H, dpr].join()
    stage.classList.toggle("still", still())
    if (sized !== key) {
      sized = key
      silk.size(W, H, dpr)
    } else if (!due) return refresh()
    // A panel that opens moves the picture over. A window being pulled gets each size at once.
    const quick = performance.now() - last < 250
    last = performance.now()
    recompose(back || quick ? 0 : TIME.fit)
  }

  // ---------- the calls of the page
  function resetCamera(ms = 420) {
    if (cam.k !== 1) pad.fly({ x: 0, y: 0, k: 1 }, ms)
  }
  const spot = (p) => [cam.x + cam.k * p[0], cam.y + cam.k * p[1]]
  // The silk between a child and a parent that is being pointed out, from the child.
  function thread() {
    const [child, parent] = state.link || [],
      e = now?.edges.find((q) => q.from === child && q.to === parent)
    return e ? Array.from({ length: 25 }, (_, i) => spot(onCurve(e.path, i / 24))) : null
  }
  function carry(coming) {
    if (coming) {
      if (!visible) resize()
      if (flow || silk.moving()) recompose(0)
    } else {
      cancelAnimationFrame(raf)
      raf = 0
    }
    if (!visible || !now) return null
    const id = now.chosen ?? root,
      box = stage.getBoundingClientRect(),
      line = []
    for (const k of wayTo(id)) {
      const e = now.edges.find((q) => q.to === k)
      if (e) for (let i = line.length ? 1 : 0; i <= 16; i++) line.push(spot(onCurve(e.path, i / 16)))
    }
    return {
      id,
      line: line.length > 1 ? line.map(([x, y]) => [box.left + x, box.top + y]) : null,
      name: labels.get(id)?.name || null,
      land() {
        queue()
      },
    }
  }
  // Only the silk gets other pixels. Whatever is on its way goes on.
  const unease = onEase(() => {
    if (!visible) return
    dpr = sharpness(W, H)
    sized = [W, H, dpr].join()
    silk.size(W, H, dpr)
    if (now) render() // at once: a surface of a new size is empty
  })
  const resizer = new ResizeObserver(resize),
    watcher = new IntersectionObserver((items) => {
      if (!items.length) return
      seen = items.at(-1).isIntersecting
      if (seen) queue()
    }),
    resume = () => document.hidden || queue(),
    calm = () => {
      silk.still(still())
      if (still() && flow) recompose(0)
      queue()
    }
  document.addEventListener("visibilitychange", resume)
  reducedMotion.addEventListener("change", calm)
  resizer.observe(stage)
  watcher.observe(stage)
  Object.assign(state, options.initial)
  silk.still(still()) // once it is known whether anything may move
  stage.classList.toggle("br-day", !!state.light)
  silk.theme(!!state.light)
  resize()
  return (stage.braid = {
    // The same calls are on the element, for the checks in tools/.
    update,
    resetCamera,
    thread,
    carry,
    pick, // whom a press there means
    turn: (dx, dy) => walk(Math.sign(dx), Math.sign(dy)),
    zoom: (factor) => pad.zoomBy(factor, 300),
    // Who is in the picture, and the years of the calendar in Lifetimes.
    people: () => now?.ids || [],
    years: () => (now?.kind === "lives" ? [now.plan.axis.from, now.plan.axis.to] : null),
    where: () => ({ ...cam, deeper }),
    // For the way to the whole family and back: whom the picture is around, the silk, and every name
    // with the place it has.
    around: () => now?.chosen ?? root,
    unpoint: () => pointAt(null),
    lanes: () => (now?.kind === "lives" ? null : (silk.lanes?.() ?? null)),
    names: () => [...labels.values()].filter((L) => !L.going && !L.li.classList.contains("later")).map((L) => ({ id: L.id, name: L.name, point: L.point, x: L.goal[0], y: L.goal[1], dx: L.to.x, dy: L.to.y, w: L.box.b.w, size: L.size })),
    place(to) {
      if (state.members && (to?.deeper ?? null) !== deeper) {
        deeper = to?.deeper ?? null
        recompose(0)
      }
      if (Number.isFinite(to?.k)) pad.set({ x: to.x, y: to.y, k: to.k })
    },
    // Kept when the silk can be drawn at once. Asks for no size and no picture, so it works out of sight.
    ready: () => silk.ready?.() ?? Promise.resolve(),
    // Nothing is drawn behind an open record.
    cover(on) {
      covered = on
      if (!on) queue()
    },
    // Out of sight for a while: the drawing surface is given back, and made again on return.
    rest() {
      if (visible || dead || !sized) return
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
      watcher.disconnect()
      document.removeEventListener("visibilitychange", resume)
      reducedMotion.removeEventListener("change", calm)
      silk.dispose()
      stage.remove()
    },
  })
}
