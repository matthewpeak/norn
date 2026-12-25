// The silk of the braid: hundreds of fine fibers to a ribbon, how ribbons wind around one another and
// part at a person, and how they are drawn through the air from one picture to the next.
//
// The page works out only the course of each length, a few dozen points, and only when the picture
// changes. The graphics chip does the rest: it keeps two courses for each length, the one it comes from
// and the one it goes to, and every fiber finds its own place between them. See commission/BRAID-PLAN.md.
import { tones as lineTones } from "../settings.js"
import { shaders } from "./silk-shaders.js"

const PI = Math.PI,
  TAU = PI * 2
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const lerp = (a, b, t) => a + (b - a) * t
const ease = (from, to, x) => {
  const k = clamp((x - from) / (to - from), 0, 1)
  return k * k * (3 - 2 * k)
}
// From 0 to 1 at an even pace, but setting off and coming to rest softly, each over this part of the way.
const swirl = (t, soft) => {
  const ramp = (x) => soft * (x * x * x - (x * x * x * x) / 2)
  return (t < soft ? ramp(t / soft) : t > 1 - soft ? 1 - soft - ramp((1 - t) / soft) : t - soft / 2) / (1 - soft)
}
const noise = (i) => {
  const a = Math.sin(i * 127.1 + 311.7) * 43758.5453
  return a - Math.floor(a)
}
const linear = (hex) =>
  [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })

const CAP = 160, // the most lengths there can be at once, those still leaving counted
  WIDE = 5, // texels to each point of a course
  FACTS = 7, // texels of facts about each length
  LAG = 0.42, // how much later the far end of a line sets off than its start, as a part of the whole flow
  THREAD = 3, // pixels: how wide the way back is, however many lines share it
  LEAVE = 0.22, // how long a ribbon stays level when it leaves someone, as a part of the way
  SHARP = 0.4 // how much of a length the point takes in which moving silk ends

// The numbers kept for each point of a course.
const X = 0, // where the middle of the lane is
  Y = 1,
  TX = 2, // which way it runs
  TY = 3,
  Z = 4, // how near it is
  PLACE = 5, // where it lies in its ribbon, in half lanes from the middle
  BEND = 6, // how far the ribbon is from flat
  ROLL = 7, // how far it has turned over
  W = 8,
  END = 9, // 0 where the silk is whole, to 1 where its last fiber stops
  FRAY = 10,
  LATE = 11, // how far along the whole line, 0 to 1: later points set off later
  RUN = 12, // the same in pixels, for what is spread evenly along the silk
  CALM = 13,
  VX = 14, // the speed it already has, in the course it comes from
  VY = 15,
  SIDE = 16, // how far the lane lies to the side of what it turns around. Z is how far before or behind it
  FREE = 17, // how freely it turns there: 0 at people, where it lies still, to 1, or -1 the other way round
  SWING = 18, // how far the whole ribbon may sway, in pixels
  ALONG = 19 // the way from the last person who holds it, in pixels: the same for all that lie side by side

export function mountSilk(canvas, { THREE: T, coarse = false, onLost, ground = ["#06070a", "#f9f8f5"] }) {
  const S = coarse ? 45 : 61, // points along each length, closest together where it bends most
    FIBERS = coarse ? 72 : 112, // in each lane
    MOST = CAP * FIBERS
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" })
  if (!gl) return null
  const deep = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"))
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: false, antialias: false })
  renderer.autoClear = false
  renderer.debug.checkShaderErrors = false // asking for them would wait for the compiler
  renderer.sortObjects = false
  renderer.setPixelRatio(1)

  // ---------- what the chip is given
  const surface = (type, more) => new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false, ...more })
  const plate = surface(deep ? 1016 : 1009),
    cover = surface(1009),
    glow = [0, 1, 2].map(() => surface(deep ? 1016 : 1009))
  const Texture = plate.texture.constructor
  function numbers(width, height) {
    const t = new Texture(),
      data = new Float32Array(width * height * 4)
    Object.assign(t, { isDataTexture: true, image: { data, width, height }, format: 1023, type: 1015, internalFormat: "RGBA32F", minFilter: 1003, magFilter: 1003, generateMipmaps: false, flipY: false, unpackAlignment: 1 })
    t.needsUpdate = true
    return t
  }
  const course = numbers(S * WIDE, CAP * 2),
    facts = numbers(FACTS, CAP)
  const U = {
    course: { value: course },
    facts: { value: facts },
    cover: { value: cover.texture },
    res: { value: new T.Vector2(1, 1) },
    page: { value: new T.Vector2(1, 1) },
    look: { value: [0, 0, 1] },
    pixel: { value: 1 },
    tick: { value: 0 },
    flow: { value: 1 },
    push: { value: 0 },
    deepest: { value: 40 },
    skirt: { value: 12 },
    fine: { value: 1 },
    day: { value: 0 },
    cursor: { value: [0, 0] },
    dawn: { value: 1 },
    alive: { value: 1 },
    tone: { value: lineTones.flatMap((t) => t.weave).flatMap(linear) },
    ink: { value: lineTones.flatMap((t) => [t.day, t.fan[0], t.weave[2]]).flatMap(linear) },
  }
  const texts = shaders({ S, CAP, WIDE, LAG, SHARP, FIBERS })
  const made = []
  function mesh(geometry, [vertexShader, fragmentShader], more = {}) {
    const material = new T.ShaderMaterial({ uniforms: { ...U, ...more.uniforms }, vertexShader, fragmentShader, depthTest: false, depthWrite: false, side: T.DoubleSide, transparent: true, ...more.blend })
    material.forceSinglePass = true
    const m = new T.Mesh(geometry, material),
      scene = new T.Scene()
    m.frustumCulled = false
    scene.add(m)
    made.push(m)
    return { m, scene, material }
  }
  // Light and what it covers, both already weighed: one over the other.
  const OVER = { blending: 5, blendEquation: 100, blendSrc: 201, blendDst: 205, blendSrcAlpha: 201, blendDstAlpha: 205 },
    NEAREST = { blending: 5, blendEquation: 104, blendSrc: 201, blendDst: 201 },
    ADD = { blending: 5, blendEquation: 100, blendSrc: 201, blendDst: 201 },
    PLAIN = { blending: 0, transparent: false }
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)

  // A strip along a length: S points, and across it as many as are asked for.
  function strip(across) {
    const g = new T.BufferGeometry(),
      n = across.length,
      p = new Float32Array(S * n * 3),
      index = []
    for (let j = 0; j < S; j++)
      for (let c = 0; c < n; c++) {
        p.set([j, across[c], 0], (j * n + c) * 3)
        if (j && c) {
          const a = (j - 1) * n + c - 1,
            z = j * n + c - 1
          index.push(a, a + 1, z + 1, a, z + 1, z)
        }
      }
    g.setAttribute("position", new T.Float32BufferAttribute(p, 3))
    g.setIndex(index)
    // This cut of Three leaves out the instanced classes, but its renderer knows them by these marks.
    return Object.assign(g, { isInstancedBufferGeometry: true, instanceCount: 0 })
  }
  const each = (n, size) => Object.assign(new T.Float32BufferAttribute(new Float32Array(n * size), size), { isInstancedBufferAttribute: true, meshPerAttribute: 1 })
  const sheet = strip([-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1]),
    shape = strip([-2, -1, -0.5, 0, 0.5, 1, 2]),
    thread = strip([-1, 1])
  const row = each(CAP, 1),
    who = each(MOST, 2),
    own = each(MOST, 4),
    feel = each(MOST, 4)
  sheet.setAttribute("row", row)
  shape.setAttribute("row", row)
  thread.setAttribute("who", who)
  thread.setAttribute("own", own)
  thread.setAttribute("feel", feel)
  const veil = mesh(sheet, texts.veil, { blend: OVER }),
    outline = mesh(shape, texts.outline, { blend: NEAREST }),
    fibers = mesh(thread, texts.fibers, { blend: OVER })
  const flat = new T.PlaneGeometry(2, 2)
  const from = { value: null },
    texel = { value: new T.Vector2() },
    amount = { value: 1 }
  const down = mesh(flat, texts.down, { blend: PLAIN, uniforms: { from, texel } }),
    up = mesh(flat, texts.up, { blend: ADD, uniforms: { from, texel, amount } }),
    last = mesh(flat, texts.last, { blend: PLAIN, uniforms: { plate: { value: plate.texture }, bloom: { value: glow[0].texture }, ground: { value: ground.flatMap(linear) } } })

  // ---------- the fibers of a lane: fixed by its seed, so the same silk always looks the same
  const bundles = new Map()
  function bundle(seed) {
    let b = bundles.get(seed)
    if (b) return b
    const list = []
    for (let i = 0; i < FIBERS; i++) {
      const n = seed * 613.7 + i * 3.171,
        rare = noise(n + 0.3)
      // Spread evenly with a little chance, then drawn together into skeins with dark between them.
      let u = ((i + 0.15 + 0.7 * noise(n)) / FIBERS) * 2 - 1
      u += 0.055 * Math.sin(u * (17 + 5 * noise(seed)) + seed * 2.4)
      const rim = i === 0 || i === FIBERS - 1,
        stray = !rim && noise(n + 0.7) > 0.955
      if (rim) u = i ? 1 : -1
      if (stray) u *= 1.12
      const light = rim ? 0.8 : stray ? 0.25 : 0.1 + 0.42 * rare + 1.5 * rare ** 9
      list.push([u, (noise(n + 0.5) * 2 - 1) * (rim ? 0 : 1), light, rim ? 0.95 : 0.42 + 0.75 * noise(n + 0.9) ** 3, noise(n + 1.1) * TAU, noise(n + 1.3) * TAU, rim ? 0 : 0.35 + noise(n + 1.7), noise(n + 1.9)])
    }
    list.sort((p, q) => p[2] - q[2])
    bundles.set(seed, (b = Float32Array.from(list.flat())))
    return b
  }

  // ---------- the course of every length of a picture
  let w = 1,
    h = 1,
    dpr = 1

  // Points spread evenly along a cubic, with the direction at each. The silk may begin a little before
  // the path and run on a little after it, straight ahead.
  const fineX = new Float64Array(257),
    fineY = new Float64Array(257),
    fineL = new Float64Array(257)
  function walk([p, a, b, q], lead, tail, parts) {
    // A ribbon leaves a child sooner than it comes to rest at a parent, so the fork opens at the name.
    const level = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) * LEAVE,
      far = Math.hypot(a[0] - p[0], a[1] - p[1])
    if (parts && far > level) a = [lerp(p[0], a[0], level / far), lerp(p[1], a[1], level / far)]
    const out = new Float32Array(FINE * WIDE * 4)
    for (let i = 0; i <= 256; i++) {
      const t = i / 256,
        m = 1 - t
      fineX[i] = m * m * m * p[0] + 3 * m * m * t * a[0] + 3 * m * t * t * b[0] + t * t * t * q[0]
      fineY[i] = m * m * m * p[1] + 3 * m * m * t * a[1] + 3 * m * t * t * b[1] + t * t * t * q[1]
      fineL[i] = i ? fineL[i - 1] + Math.hypot(fineX[i] - fineX[i - 1], fineY[i] - fineY[i - 1]) : 0
    }
    const long = fineL[256]
    let k = 0
    for (let j = 0; j < FINE; j++) {
      const s = (j / (FINE - 1)) * (lead + long + tail) - lead,
        o = j * WIDE * 4
      while (k < 255 && fineL[k + 1] < s) k++
      const f = clamp((s - fineL[k]) / Math.max(1e-6, fineL[k + 1] - fineL[k]), 0, 1),
        t = (k + f) / 256,
        m = 1 - t
      let dx = m * m * (a[0] - p[0]) + 2 * m * t * (b[0] - a[0]) + t * t * (q[0] - b[0]),
        dy = m * m * (a[1] - p[1]) + 2 * m * t * (b[1] - a[1]) + t * t * (q[1] - b[1])
      if (Math.hypot(dx, dy) < 1e-6) {
        dx = q[0] - p[0]
        dy = q[1] - p[1]
      }
      const len = Math.hypot(dx, dy) || 1,
        past = Math.min(0, s) + Math.max(0, s - long)
      out[o + TX] = dx / len
      out[o + TY] = dy / len
      out[o + X] = lerp(fineX[k], fineX[k + 1], f) + (dx / len) * past
      out[o + Y] = lerp(fineY[k], fineY[k + 1], f) + (dy / len) * past
    }
    return { out, long }
  }

  // Of FINE points at even distances, S are kept, closer together the more the silk bends there: the
  // middle of it, or one of its edges. end: where on the way someone's point is, 0 to 1.
  const FINE = 161,
    need = new Float64Array(FINE)
  function spaced(c, end) {
    const N = WIDE * 4,
      step = Math.max(0.01, Math.hypot(c[N] - c[0], c[N + 1] - c[1])),
      at = (j, side) => {
        const o = j * N,
          r = side * c[o + W] * 0.5 * Math.cos(c[o + ROLL])
        return [c[o + X] - c[o + TY] * r, c[o + Y] + c[o + TX] * r]
      }
    for (let j = 1; j < FINE - 1; j++) {
      let bent = 0
      for (let side = -1; side < 2; side++) {
        const [a, b] = at(j - 1, side),
          [x, y] = at(j, side),
          [u, v] = at(j + 1, side)
        bent = Math.max(bent, Math.hypot(a + u - 2 * x, b + v - 2 * y))
      }
      need[j] = Math.sqrt(bent) / step
    }
    need[0] = need[1]
    need[FINE - 1] = need[FINE - 2]
    let mean = 0
    for (let j = 0; j < FINE; j++) mean += need[j] / FINE
    // Spread a little, and never so little that a long straight stretch has hardly a point.
    const sum = [0]
    for (let j = 1; j < FINE; j++) {
      let near = 0
      for (let i = -4; i <= 4; i++) near += need[clamp(j + i, 0, FINE - 1)] / 9
      sum.push(sum[j - 1] + near + 0.5 * mean + 1e-6)
    }
    const course = new Float32Array(S * N),
      place = (end * (FINE - 1)) | 0,
      till = lerp(sum[place], sum[Math.min(FINE - 1, place + 1)], end * (FINE - 1) - place)
    for (let j = 0, k = 0; j < S; j++) {
      const want = (j / (S - 1)) * sum[FINE - 1]
      while (k < FINE - 2 && sum[k + 1] < want) k++
      const f = clamp((want - sum[k]) / (sum[k + 1] - sum[k]), 0, 1)
      for (let i = 0; i < N; i++) course[j * N + i] = lerp(c[k * N + i], c[(k + 1) * N + i], f)
    }
    return { course, end: till / sum[FINE - 1] }
  }

  // Where in its round each stretch is, so that no two turn in step. It belongs to the person.
  const phaseOf = (id) => TAU * noise([...String(id)].reduce((sum, c) => sum * 7.3 + c.charCodeAt(0), 1) % 977)

  // How wide one lane lies between two people and at a person, where so many run together. At a person
  // all of them stay inside the width that plan.js keeps clear.
  let unit = 44,
    scale = 1
  const wideOf = (n, thin) => (thin ? THREAD / n : unit * n ** -0.2),
    knotOf = (n, thin) => (thin ? THREAD : 1.86 * (5 + 2.2 * Math.min(n, 6)) * scale) / n
  // What is known of a link shows in how much silk there is: part of the fibers, gaps in them, and
  // whether light still catches on them.
  const KNOWN = [
    { share: 0.3, gap: 1, lit: 0.12, wide: 0.7 }, // the records disagree
    { share: 0.42, gap: 1, lit: 0.8, wide: 0.8 }, // only a shared tree says so
    { share: 0.72, gap: 0, lit: 1, wide: 0.66 }, // probable
    { share: 1, gap: 0, lit: 1, wide: 1 }, // confirmed
  ]

  function weave(picture) {
    const out = new Map(),
      edges = new Map(picture.edges.map((e) => [e.to, e])),
      ahead = new Map(),
      people = new Map((picture.people || []).map((p) => [p.id, p]))
    for (const e of picture.edges) ahead.set(e.from, [...(ahead.get(e.from) || []), e])
    const nextOf = (e, line) => ahead.get(e.to)?.find((n) => n.lanes.some((l) => l.line === line))
    // Where each line ends decides its order across a ribbon, so that none has to cross at a person.
    const down = picture.way === "down",
      tip = new Map()
    for (const e of picture.edges) for (const l of e.lanes) if (!nextOf(e, l.line)) tip.set(l.line, down ? -e.path[3][0] : e.path[3][1])
    const order = (lanes) => [...lanes].sort((a, b) => tip.get(a.line) - tip.get(b.line))
    // A ribbon is never wider than its row has room for.
    scale = clamp(Math.min(w, h) / 900, 0.72, 1.5)
    const rows = [...tip.values()].sort((a, b) => a - b)
    unit = (rows.length > 1 ? 44 : 54) * scale
    for (let i = 1; i < rows.length; i++) unit = Math.min(unit, Math.max(12, (rows[i] - rows[i - 1]) * 0.6))
    // Nor wide for the way it has to go, so that many generations make slim ribbons and not crumpled ones.
    const along = down ? 1 : 0
    for (const e of picture.edges) if (!e.thin) unit = Math.min(unit, Math.max(8, Math.abs(e.path[3][along] - e.path[0][along]) * 0.2))
    // The lanes of an edge, in the groups that part at the next fork.
    function groups(e, lanes) {
      let now = lanes.map((l) => nextOf(e, l.line))
      while (now.some(Boolean) && now.every((n) => n === now[0])) now = lanes.map((l) => nextOf(now[0], l.line))
      const parts = new Map()
      lanes.forEach((l, i) => parts.set(now[i], [...(parts.get(now[i]) || []), l]))
      return [...parts.values()]
    }
    const starts = [...ahead.keys()].filter((id) => !edges.has(id))
    // From the start outward, so that each length can take up what the one before it hands on.
    const queue = starts.flatMap((id) => ahead.get(id).map((e) => [e, 0]))
    const handed = new Map()
    let deepest = 1,
      twists = 0
    for (let q = 0; q < queue.length; q++) {
      const [e, d] = queue[q]
      deepest = Math.max(deepest, d + 1)
      for (const n of ahead.get(e.to) || []) queue.push([n, d + 1])
    }
    // Silk goes through people who are there without a name, and have one parent here, in one weave:
    // such stretches are joined to a run, and it widens, winds and rests as one.
    const single = picture.edges.every((e) => e.lanes.length === 1), // one line, with the whole picture to itself
      reach = picture.tail ?? 20,
      through = (id) => edges.has(id) && people.get(id)?.quiet && ahead.get(id)?.length === 1 && !edges.get(id).thin && !ahead.get(id)[0].thin,
      walked = new Map(),
      runs = new Map()
    for (const [e, d] of queue) walked.set(e, walk(e.path, d ? 0 : e.thin ? 6 : reach, ahead.has(e.to) ? 0 : reach, ahead.get(e.from).length > 1))
    for (const [e] of queue) {
      if (runs.has(e)) continue
      const run = { all: 0, first: e, last: e, rolls: new Map() }
      for (let o = e; o; o = through(o.to) ? ahead.get(o.to)[0] : null) {
        runs.set(o, { run, from: run.all })
        run.all += walked.get(o).long
        run.last = o
      }
      // All lanes together are never wide for the way they go.
      const n = e.lanes.length
      run.wide = e.thin ? wideOf(n, true) : Math.min(wideOf(n), (0.34 * run.all) / n)
      if (n === 1) Object.assign(run, { lean: 0.16 * (noise(++twists * 7.3) - 0.5), way: twists % 2 ? -1 : 1 })
      // Where one lane alone goes on through someone, its twist travels through them too. Everywhere
      // else the silk is held at people, so that it always leaves them in the same order.
      const alone = (e) => e?.lanes.length === 1 && !e.thin,
        before = edges.get(e.from),
        after = ahead.get(run.last.to) || []
      run.held = [!(alone(e) && ahead.get(e.from).length === 1 && alone(before)), !(alone(e) && after.length === 1 && alone(after[0]))]
      if (!run.held[0] && before) Object.assign(run, { way: runs.get(before).run.way, phase: runs.get(before).run.phase })
      run.phase ??= phaseOf(run.last.to)
      run.swing = e.thin ? Math.min(6 * scale, 0.03 * run.all) : single ? Math.min(34 * scale, 0.09 * run.all) : Math.min(23 * scale, 0.05 * run.all)
    }
    // How narrow the silk lies at each person, and where each line lies there.
    // A picture of many lanes has slim ones, and slim silk needs fewer fibers.
    const fibers = Math.min(1, Math.max(0.5, 27 / picture.edges.reduce((sum, e) => sum + (e.thin ? 0 : e.lanes.length), 0)))
    const knots = new Map(),
      places = new Map()
    const settle = (id, lanes, thin) => {
      const n = lanes.length,
        near = [edges.get(id), ...(ahead.get(id) || [])].filter((e) => e && !e.thin === !thin),
        k = Math.min(knotOf(n, thin), ...near.map((e) => 1.2 * runs.get(e).run.wide))
      knots.set(id, k)
      places.set(id, new Map(order(lanes).map((l, i) => [l.line, (i - (n - 1) / 2) * k])))
    }
    for (const id of starts) {
      const es = ahead.get(id)
      settle(
        id,
        es.flatMap((e) => e.lanes),
        es.every((e) => e.thin),
      )
    }
    for (const e of picture.edges) settle(e.to, e.lanes, e.thin)
    for (const [e, d] of queue) {
      const lanes = order(e.lanes),
        n = lanes.length,
        parts = groups(e, lanes),
        last = !ahead.has(e.to),
        person = people.get(e.to),
        { run, from: gone0 } = runs.get(e),
        fades = !ahead.has(run.last.to),
        { wide } = run,
        known = KNOWN[lanes[0].sure] || KNOWN[3],
        led = e === run.first ? known : KNOWN[edges.get(e.from).lanes[0].sure] || KNOWN[3],
        k0 = knots.get(run.first.from),
        k1 = knots.get(run.last.to) * (fades ? 0.7 : 1)
      const lead = d ? 0 : e.thin ? 6 : reach,
        tail = last ? reach : 0
      const thinning = 24 * scale // how far before someone it begins to thin out, where it ends beyond them
      const { out: base, long } = walked.get(e),
        all = lead + long + tail,
        begin = lead / all,
        nx = -base[TY], // across the way it sets off
        ny = base[TX],
        point = Math.max(44, unit * 1.5),
        end = (lead + long) / all
      const turns = parts.length > 1 ? (e.thin ? 0 : Math.max(1, Math.round(run.all / (wide * Math.max(16, 4 * n))))) : 0,
        overs = n === 1 ? Math.max(1, Math.round(run.all / (wide * 14))) : 0,
        { lean, way } = run,
        // Ribbons swing no further out than makes a round fold on a steep way.
        swing = turns ? (0.44 * run.all) / (TAU * turns) : 0
      for (const part of parts) {
        const m = part.length,
          first = lanes.indexOf(part[0]),
          middle = first + (m - 1) / 2 - (n - 1) / 2, // of this ribbon, in lanes from the middle
          pivot = parts.length === 2 ? (parts[0].length - parts[1].length) / 4 : 0
        part.forEach((lane, i) => {
          const c = base.slice(),
            slot = i - (m - 1) / 2,
            before = handed.get(e.from + ":" + lane.line) || { run: 0, roll: 0 },
            hand = e === run.first ? places.get(e.from).get(lane.line) - (first + i - (n - 1) / 2) * k0 : 0
          if (e === run.first) run.rolls.set(lane.line, before.roll)
          const roll0 = run.rolls.get(lane.line),
            rolled = (t) => (turns ? TAU * turns * swirl(t, 0.3) : overs ? way * PI * overs * swirl(clamp(t + lean * Math.sin(PI * t), 0, 1), 0.44) : 0)
          for (let j = 0; j < FINE; j++) {
            const o = j * WIDE * 4,
              s = j / (FINE - 1),
              here1 = clamp((s - begin) / (end - begin), 0, 1),
              t = (gone0 + here1 * long) / run.all, // on the whole run
              early = begin ? clamp(1 - s / begin, 0, 1) : 0,
              past = tail ? clamp(1 - ((1 - s) * all) / (tail + thinning), 0, 1) : 0,
              // The silk begins and ends in a point, and starts to narrow a little inside.
              tip = (begin ? 1 - 0.9 * ease(0, 1, 1 - (s * all) / point) : 1) * (tail && !person?.ends ? 1 - 0.35 * past : 1)
            const open = ease(0.05, 0.56, t) * (fades ? ease(0.08, 0.5, 1 - t) : ease(0, 0.42, 1 - t)),
              knot = lerp(k0, k1, ease(0.3, 0.7, t)) * tip
            const away = hand * (1 - ease(0, 0.62, here1))
            // Two ribbons that part open no wider than the space there is between them by then.
            const gone = Math.sign(hand) * (nx * (c[o + X] - e.path[0][0]) + ny * (c[o + Y] - e.path[0][1])),
              space = ((2 * (Math.max(0, gone) + Math.abs(away))) / n) * (1 - 0.3 * ease(0, 0.12, t)),
              room = hand ? lerp(Math.max(space, k0 * 0.62), 2 * wide, ease(0.4, 0.9, here1)) : 1e4,
              width = Math.min(lerp(knot, wide * lerp(led.wide, known.wide, ease(0, 0.35, here1)), open), room),
              around = turns ? rolled(t) : 0, // it comes to rest at the people, where the lanes lie side by side
              free = ease(0.02, 0.24, t) * ease(0.02, 0.24, 1 - t)
            const far = (middle - pivot) * width,
              apart = Math.sign(far) * Math.min(Math.abs(far), lerp(Math.abs(far), swing, open)),
              roll = roll0 + rolled(t) - (turns ? PI * 0.4 * free : 0),
              beside = apart * Math.cos(around) + slot * width * Math.cos(roll),
              off = away * tip + pivot * width + beside
            c[o + X] -= c[o + TY] * off
            c[o + Y] += c[o + TX] * off
            c[o + Z] = apart * Math.sin(around) + slot * width * Math.sin(roll)
            c[o + PLACE] = 2 * slot
            c[o + BEND] = ease(0, 0.4, t) * ease(0, 0.4, 1 - t) // flat at the people, where ribbons meet
            c[o + ROLL] = roll
            c[o + W] = width
            c[o + END] = Math.max(early, past)
            c[o + FRAY] = person?.ends ? past * past : 0
            c[o + LATE] = (d + here1) / deepest
            c[o + RUN] = before.run + s * all - lead
            c[o + CALM] = 0
            c[o + SIDE] = beside
            c[o + FREE] = e.thin ? 0 : (overs ? way : 1) * (run.held[0] ? ease(0.03, 0.27, t) : 1) * (run.held[1] ? ease(0.03, 0.27, 1 - t) : 1)
            c[o + SWING] = run.swing * Math.sin(PI * t) ** 2
            c[o + ALONG] = gone0 + here1 * long
          }
          const key = e.to + ":" + lane.line
          handed.set(key, { run: before.run + long, roll: roll0 + rolled((gone0 + long) / run.all) })
          out.set(key, { key, person: e.to, child: e.from, line: lane.line, next: nextOf(e, lane.line)?.to ?? null, family: lane.family, shade: lane.shade, sure: lane.sure ?? 3, thin: e.thin ? n : 0, phase: run.phase, ...spaced(c, end), known: { ...known, share: known.share * fibers } })
        })
      }
    }
    // Everyone's own point, and half the width of the silk there.
    const spots = new Map()
    for (const e of picture.edges) for (const [id, p] of [[e.from, e.path[0]], [e.to, e.path[3]]]) spots.set(id, { x: p[0], y: p[1], late: 0, girth: (knots.get(id) * places.get(id).size) / 2 })
    for (const p of people.values()) if (through(p.id) && spots.has(p.id)) spots.get(p.id).girth = Math.max(spots.get(p.id).girth, 0.36 * unit)
    for (const l of out.values()) spots.get(l.person).late = l.course[(S - 1) * WIDE * 4 + LATE]
    return { lengths: out, spots, chains: chainsOf(out.values()) }
  }
  // Everyone a line passes, by the line.
  function chainsOf(lengths) {
    const all = new Map()
    for (const l of lengths) {
      if (!all.has(l.line)) all.set(l.line, new Set())
      all.get(l.line).add(l.person)
    }
    return all
  }
  // Lives: each person's silk lies level, from the first year to the last.
  function level(row, thick) {
    const c = new Float32Array(FINE * WIDE * 4),
      long = Math.max(1, row.x1 - row.x0),
      fade = Math.min(0.45, (34 * scale) / long),
      point = Math.min(long * 0.4, 30 * scale),
      turns = Math.max(1, Math.round(long / (210 * scale))),
      sets = row.y * 0.7 // no two lives turn over at the same place
    for (let j = 0; j < FINE; j++) {
      const o = j * WIDE * 4,
        s = j / (FINE - 1),
        first = clamp((s * long) / point, 0, 1),
        final = clamp(((1 - s) * long) / point, 0, 1)
      // Each end gathers to a fine point, unless the year is not exact: there it frays.
      const near = (row.fromAbout ? 0.55 + 0.45 * first : 1 - (1 - first) ** 2.4) * (row.toAbout ? 0.55 + 0.45 * final : 1 - (1 - final) ** 2.4),
        frays = Math.max(row.fromAbout ? clamp(1 - s / fade, 0, 1) : 0, row.toAbout ? clamp(1 - (1 - s) / fade, 0, 1) : 0)
      c[o + X] = lerp(row.x0, row.x1, s)
      c[o + Y] = row.y
      c[o + TX] = 1
      c[o + BEND] = 0.7
      c[o + ROLL] = PI * turns * s + 0.5 * Math.sin(sets) - 0.5 + 0.35 * Math.sin(s * TAU + sets)
      c[o + W] = thick * (0.05 + 0.95 * near)
      c[o + END] = frays
      c[o + FRAY] = frays * frays * 0.6
      c[o + LATE] = s * 0.6
      c[o + RUN] = s * long
      c[o + CALM] = 1
      c[o + FREE] = 1
      c[o + ALONG] = s * long
    }
    return spaced(c, 1).course
  }
  function lay(picture) {
    scale = clamp(Math.min(w, h) / 900, 0.72, 1.5)
    const spots = new Map(),
      rows = new Map()
    let apart = 40 * scale
    picture.rows.forEach((r, i) => i && (apart = Math.min(apart, Math.abs(r.y - picture.rows[i - 1].y))))
    const thick = clamp(apart * 0.4, 6, 17 * scale)
    for (const r of picture.rows) {
      rows.set(r.id, { ...r, course: level(r, thick) })
      spots.set(r.id, { x: r.x0, y: r.y, late: 0, girth: thick / 2 })
    }
    return { rows, spots }
  }

  // ---------- from one picture to the next
  // Every length keeps a course it comes from and one it goes to, how much of itself is drawn out
  // (tail and tip, along it), and how much of it is there (part).
  const STRIDE = WIDE * 4,
    FULL = 1 + SHARP, // where the tip is when all of it is out, and the tail likewise
    BACK = -SHARP
  let list = [], // every length on screen; those on their way out too
    points = new Map(), // where everyone's point comes from and goes to
    time = 0, // milliseconds that were on screen
    before = null,
    flow = 1, // how far the present flow has come
    span = 0,
    lying = 0 // 1 when the picture is one of lives
  let motionless = false
  const step = (late) => {
    const k = clamp(flow * (1 + LAG) - LAG * late, 0, 1)
    return k * k * (3 - 2 * k)
  }
  const glide = () => flow * (1 - flow) ** 3 * span // what is left of a speed the silk already had
  // The same place that the chip works out in spine(), for one point of a course. Kept in here[].
  const here = new Float64Array(STRIDE)
  function pointOn(l, j) {
    const o = j * STRIDE,
      { a, b } = l
    if (flow >= 1) {
      for (let c = 0; c < STRIDE; c++) here[c] = b[o + c]
      return here
    }
    const k = step(b[o + LATE]),
      t = j / (S - 1)
    for (let c = 0; c < STRIDE; c++) here[c] = lerp(a[o + c], b[o + c], k)
    const len = Math.hypot(here[TX], here[TY]) || 1
    here[TX] /= len
    here[TY] /= len
    const { sway, hush } = l.now,
      far = Math.min(sway, 0.16 * Math.hypot(b[o + X] - a[o + X], b[o + Y] - a[o + Y])),
      air = 4 * k * (1 - k) * Math.sin(PI * t) ** 2 * (1 - hush),
      wave = far * air * Math.sin(t * 5 + b[o + LATE] * 6 - k * 6)
    here[X] += -here[TY] * wave + a[o + VX] * glide()
    here[Y] += here[TX] * wave + a[o + VY] * glide()
    here[ROLL] += 0.8 * air
    if (hush) {
      const e = l.now.ends,
        q = 1 - t,
        h0 = q * q * (1 + 2 * t),
        h1 = t * t * (3 - 2 * t),
        g0 = t * q * q,
        g1 = -t * t * q,
        x = h0 * e[0] + h1 * e[2] + g0 * e[4] + g1 * e[6],
        y = h0 * e[1] + h1 * e[3] + g0 * e[5] + g1 * e[7]
      let u = 6 * t * q * (e[2] - e[0]) + q * (1 - 3 * t) * e[4] + t * (3 * t - 2) * e[6],
        v = 6 * t * q * (e[3] - e[1]) + q * (1 - 3 * t) * e[5] + t * (3 * t - 2) * e[7]
      const long = Math.hypot(u, v) || 1
      here[X] = lerp(here[X], x, hush)
      here[Y] = lerp(here[Y], y, hush)
      u = lerp(here[TX], u / long, hush)
      v = lerp(here[TY], v / long, hush)
      const one = Math.hypot(u, v) || 1
      here[TX] = u / one
      here[TY] = v / one
      for (const c of [Z, FREE, SWING]) here[c] *= 1 - hush
      here[W] = lerp(here[W], Math.min(a[o + W], b[o + W]), hush * ease(0, 0.6, flow))
    }
    return here
  }
  // The same point as it lies in this very moment: the quiet motion that stirred() adds on the chip.
  let tick = 0
  function stirredOn(l, j) {
    const q = pointOn(l, j),
      { phase } = l.now,
      much = U.alive.value,
      free = q[FREE] * much,
      turn = tick * 0.42 + phase + 0.8 * Math.sin(tick * 0.11 + phase * 2),
      e = Math.abs(free),
      re = 1 - e + e * Math.cos(turn),
      im = free * Math.sin(turn),
      x = q[ALONG],
      sway = 0.55 * Math.sin(x * 0.0105 + tick * 0.47 + phase) + 0.34 * Math.sin(x * 0.0193 + tick * 0.73 + phase * 2) + 0.38 * Math.sin(x * 0.0061 - tick * 0.29 + phase * 3),
      off = re * q[SIDE] - im * q[Z] - q[SIDE] + q[SWING] * much * sway
    q[X] -= q[TY] * off
    q[Y] += q[TX] * off
    q[W] *= Math.hypot(re, im)
    return q
  }
  // Silk that becomes the thin way back, or comes from it, lets go of its weave at once and goes as one
  // smooth curve between the two people it joins: ends holds both, and which way it runs there.
  function calmed(l) {
    const n = l.now
    n.hush = 0
    if (!l.thinning || flow >= 1) return
    const e = n.ends,
      first = pointOn(l, 0)
    e[0] = first[X]
    e[1] = first[Y]
    e[4] = first[TX]
    e[5] = first[TY]
    const last = pointOn(l, S - 1)
    e[2] = last[X]
    e[3] = last[Y]
    e[6] = last[TX]
    e[7] = last[TY]
    const long = Math.hypot(e[2] - e[0], e[3] - e[1])
    for (let c = 4; c < 8; c++) e[c] *= long
    n.hush = l.thinning > 0 ? ease(0, 0.34, flow) * ease(0, 0.2, 1 - flow) : ease(0, 0.16, flow) * ease(0, 0.6, 1 - flow)
  }
  // Holds every length where it is now, with the speed it has, so that a new flow can begin from there.
  function hold() {
    if (flow >= 1) {
      list = list.filter((l) => !l.gone)
      for (const l of list) {
        l.a.set(l.b)
        for (let o = 0; o < l.a.length; o += STRIDE) l.a[o + VX] = l.a[o + VY] = 0
      }
      for (const p of points.values()) Object.assign(p, { ax: p.bx, ay: p.by, vx: 0, vy: 0 })
    } else {
      const was = flow,
        gap = Math.min(8, was * span),
        ago = was - gap / span
      for (const [id, p] of points) {
        const [x, y] = pointAt(id)
        flow = ago
        const [u, v] = pointAt(id)
        flow = was
        p.held = { ax: x, ay: y, vx: gap && (x - u) / gap, vy: gap && (y - v) / gap }
      }
      for (const p of points.values()) Object.assign(p, p.held, { tip: null })
      for (const l of list) {
        const now = new Float32Array(l.a.length)
        for (let j = 0; j < S; j++) now.set(pointOn(l, j), j * STRIDE)
        flow = ago
        for (let j = 0; j < S && gap; j++) {
          const o = j * STRIDE,
            p = pointOn(l, j)
          now[o + VX] = (now[o + X] - p[X]) / gap
          now[o + VY] = (now[o + Y] - p[Y]) / gap
        }
        flow = was
        l.a = now
      }
    }
    for (const l of list) {
      l.from = { ...l.now, ends: null }
      l.was = l.thin
    }
  }
  const lastOf = (c) => c.length - STRIDE
  // Moves a whole course so that one point of it (at) meets a point of another (other, there): in
  // place, twist, width and light, so that silk stays joined on its way.
  function meet(c, at, other, there, late) {
    const by = [X, Y, Z, ROLL, RUN].map((k) => [k, other[there + k] - c[at + k]]),
      wide = clamp(other[there + W] / Math.max(0.01, c[at + W]), 0.02, 3),
      end = other[there + END]
    for (let o = 0, t = 0; o < c.length; o += STRIDE, t += 1 / (S - 1)) {
      for (const [k, d] of by) c[o + k] += d
      c[o + W] *= wide
      c[o + END] = Math.max(c[o + END], end * (1 - 4 * (at ? 1 - t : t)))
      if (late != null) c[o + LATE] = late
    }
    return c
  }
  const slide = (c, k, d) => {
    for (let o = k; o < c.length; o += STRIDE) c[o] += d
  }
  const mean = (c, k) => {
    let sum = 0
    for (let o = k; o < c.length; o += STRIDE) sum += c[o]
    return sum / S
  }
  const spread = (c) => Math.hypot(c[c.length - STRIDE] - c[0], c[c.length - STRIDE + 1] - c[1])
  // Silk that goes from a to b slides along itself, and spins, as little as it can. All lengths given
  // here are joined, so they are moved together: b by some way along the silk, a by whole rounds.
  function settle(joined, more = []) {
    const along = joined.reduce((sum, l) => sum + mean(l.a, RUN) - mean(l.b, RUN), 0) / joined.length
    for (const l of joined) slide(l.b, RUN, along)
    for (const n of more) slide(n.course, RUN, along)
  }
  function unwind(joined) {
    const rounds = Math.round(joined.reduce((sum, l) => sum + mean(l.b, ROLL) - mean(l.a, ROLL), 0) / joined.length / TAU) * TAU
    if (rounds) for (const l of joined) slide(l.a, ROLL, rounds)
  }
  const gather = (all, key) => {
    const out = new Map()
    for (const l of all) out.set(l[key], [...(out.get(l[key]) || []), l])
    return out
  }
  function show(picture, ms = 0) {
    hold()
    const first = !list.length,
      rows = picture.rows ? lay(picture) : null,
      goal = rows || weave(picture),
      old = gather(list, "person"),
      next = [],
      used = new Set(),
      home = new Map() // the first length of each person in the new picture
    const into = (l, b, more) => {
      Object.assign(l, { b, gone: false, front: null, ...more })
      l.to = { tip: FULL, tail: BACK, part: 1, share: l.known.share * (l.thin ? 0.5 / l.thin : 1), row: rows ? 1 : 0, shade: l.shade, phase: l.phase, ...more?.to }
      next.push(l)
      used.add(l)
      if (!l.gone && !home.has(l.person)) home.set(l.person, l)
      return l
    }
    const grown = [] // lengths with nothing to come from
    if (rows) {
      for (const [id, r] of rows.rows) {
        const all = old.get(id)
        if (all) for (const l of all) into(l, r.course.slice(), { end: 1, thin: 0, phase: phaseOf(id), to: { share: 0.62 / all.length } })
        else grown.push({ key: id + ":" + id, person: id, child: null, next: null, line: id, family: r.family ?? 0, shade: 0, sure: 3, known: KNOWN[3], end: 1, phase: phaseOf(id), course: r.course })
      }
    } else {
      // Which old line each new one carries on: itself, or one that led the same way, or else one of
      // the same family. What carries on keeps its fibers, so nothing changes in the hand.
      const news = gather(goal.lengths.values(), "person"),
        was = chainsOf(list.filter((l) => !l.gone)),
        kin = new Map([...list, ...goal.lengths.values()].map((l) => [l.line, l.family])),
        carries = new Map(),
        taken = new Set()
      const akin = (o, n) => goal.chains.get(n)?.has(o) || was.get(o)?.has(n)
      const shared = (o, n) => [...goal.chains.get(n)].filter((id) => was.get(o).has(id)).length
      for (const fits of [(o, n) => o === n, akin, (o, n) => kin.get(o) === kin.get(n)])
        for (const n of goal.chains.keys()) {
          if (carries.has(n)) continue
          const all = [...was.keys()].filter((o) => !taken.has(o) && fits(o, n) && shared(o, n)).sort((a, b) => shared(b, n) - shared(a, n))
          if (!all.length) continue
          carries.set(n, all[0])
          taken.add(all[0])
        }
      const seedOf = new Map(list.map((l) => [l.line, l.seed])),
        seeds = new Set([...carries.values()].map((o) => seedOf.get(o))),
        own = new Map()
      for (const n of goal.chains.keys()) {
        let s = seedOf.get(carries.get(n))
        if (s == null) for (s = 1; seeds.has(s); ) s++
        seeds.add(s)
        own.set(n, s)
      }
      for (const [id, lanes] of news) {
        const olds = old.get(id) || [],
          left = []
        for (const n of lanes) {
          const { course, ...rest } = n,
            o = olds.find((x) => !used.has(x) && x.line === carries.get(n.line)) || olds.find((x) => !used.has(x) && !was.get(x.line)?.has(x.child) && akin(x.line, n.line))
          rest.seed = own.get(n.line)
          if (o) into(o, course, rest)
          else left.push([course, rest])
        }
        // More lines pass here than before: the new ones come out of the silk that is there.
        for (const [course, rest] of left) {
          const o = olds.find((x) => akin(x.line, rest.line)) || olds.find((x) => x.family === rest.family)
          if (o) into({ a: o.a.slice(), was: o.was, from: { ...o.from, part: 0 } }, course, rest)
          else grown.push({ ...rest, course, beside: olds[0] })
        }
      }
    }
    if (rows)
      for (const l of next) {
        settle([l])
        unwind([l])
      }
    else {
      const families = gather(grown, "family")
      for (const [family, all] of gather(next, "family")) settle(all, families.get(family))
      for (const all of gather(next, "line").values()) unwind(all)
    }
    // The length that leads to this one, among those given: of the same line, or where lines have been
    // carried on since, one of the same family.
    const ledBy = (l, all) => all.get(l.child + ":" + l.line) || [...all.values()].find((o) => o.person === l.child && o.family === l.family)
    const place = (l, all) => {
      let k = 1
      for (let o = l; (o = ledBy(o, all)); ) k++
      return k
    }
    // How far out a length is, counted in lengths from the first of those given. One that is out whole
    // waits for what is still drawn in beyond it on the same line.
    const outTo = (l, all) => {
      const own = l.from.tip + place(l, all) - 1
      if (l.from.tip < FULL) return own
      let far = own
      for (const o of all.values()) if (o.line === l.line && o.from) far = Math.max(far, o.from.tip + place(o, all) - 1)
      return far
    }
    // Silk grows out of the nearest person who was there before, at one steady pace along the whole
    // branch, or else backward out of the one it leads to. What was still growing goes on.
    const young = rows ? [] : next.filter((l) => l.from.tip < FULL),
      coming = new Map([...young, ...grown].map((n) => [n.key, n])),
      long = Math.max(1, ...[...coming.values()].map((n) => (rows ? 1 : place(n, coming))))
    for (const l of young) l.front = { k: place(l, coming), at: outTo(l, coming), to: long + SHARP }
    const byKey = new Map(next.map((l) => [l.key, l])),
      nearFirst = (all, map) => all.map((l) => [place(l, map), l]).sort((a, b) => a[0] - b[0])
    for (const [k, n] of nearFirst(grown, coming)) {
      n.seed ??= next.length + 1
      const { course, beside, ...rest } = n,
        up = rows ? null : byKey.get(n.child + ":" + n.line) || home.get(n.child),
        was = points.get(n.child),
        lead = !up && !was && !first && home.get(n.next),
        a = beside ? beside.a.slice() : course.slice()
      let front = { k: rows ? 1 : k, at: 0, to: long + SHARP },
        held = { tip: 0 }
      if (k > 1) for (const l of young) if (l.line === n.line) front.at = clamp(l.front.at, front.at, k - 1)
      if (lead && !beside) {
        meet(a, Math.round(n.end * (S - 1)) * STRIDE, lead.a, 0)
        held = { tail: 1 }
        front = null
      } else if (up && !beside) meet(a, 0, up.a, lastOf(up.a))
      else if (was && !beside) {
        const at = goal.spots.get(n.child)
        slide(a, X, was.ax - at.x)
        slide(a, Y, was.ay - at.y)
      }
      const l = into({ a, from: null }, course, { ...rest, front })
      l.from = { ...l.to, ...held, part: rows ? 0 : 1 }
      if (rows) l.from.share = l.to.share = 0.62
      byKey.set(l.key, l)
    }
    // Who leaves is drawn back into the silk that led to them, the furthest first; or, where that
    // leaves too, into the silk they led to.
    const going = list.filter((l) => !used.has(l)),
      leaving = new Map(going.map((l) => [l.key, l]))
    for (const [k, l] of nearFirst(going, leaving)) {
      const stays = home.get(l.person),
        up = rows ? null : ledBy(l, leaving) || home.get(l.child),
        at = rows ? null : goal.spots.get(l.child),
        was = points.get(l.child),
        lead = home.get(l.next)
      let b = l.a.slice(),
        front = { k, at: outTo(l, leaving), to: 0 },
        end = {}
      if (stays && !rows) b = stays.b.slice()
      else if (up) meet(b, 0, up.b, lastOf(up.b), up.b[lastOf(up.b) + LATE])
      else if (at && was) {
        slide(b, X, at.x - was.ax)
        slide(b, Y, at.y - was.ay)
      } else {
        front = null
        if (lead) {
          meet(b, Math.round(l.end * (S - 1)) * STRIDE, lead.b, 0, lead.b[LATE])
          end = { tail: 1 }
        } else end = { part: 0, tip: l.from.tip, tail: l.from.tail } // it fades where it is
      }
      into(l, b, { gone: true, front, thin: stays && !rows ? stays.thin : l.thin, to: { share: l.from.share, row: l.from.row, ...end } })
    }
    // Silk that was there keeps its place in the order of drawing, so nothing changes where it overlaps.
    const kept = new Set(list)
    list = [...list, ...next.filter((l) => !kept.has(l))].filter((l) => used.has(l))
    if (list.length > CAP) list = [...list.filter((l) => !l.gone), ...list.filter((l) => l.gone)].slice(0, CAP)
    list.forEach((l, i) => (l.at = i))
    const staying = new Map(list.filter((l) => !l.gone).map((l) => [l.key, l]))
    for (const l of list) l.led = l.gone || rows ? null : staying.get(l.child + ":" + l.line)
    for (const l of list) {
      l.long = [spread(l.a), spread(l.b)]
      // The short way round. Whole rounds show nowhere, because every wave counts the phase a whole number of times.
      l.to.phase = l.phase + TAU * Math.round(((l.from.phase ?? l.phase) - l.phase) / TAU)
      l.thinning = rows || l.was == null ? 0 : (l.thin ? 1 : 0) - (l.was ? 1 : 0)
    }

    // Everyone's point goes along.
    const was = points
    points = new Map()
    for (const [id, s] of goal.spots) {
      const p = was.get(id)
      points.set(id, { ax: p?.ax ?? s.x, ay: p?.ay ?? s.y, vx: p?.vx ?? 0, vy: p?.vy ?? 0, bx: s.x, by: s.y, late: s.late, girth: s.girth, tip: p || first ? null : home.get(id) })
    }
    if (rows) for (const [id, s] of goal.spots) points.get(id).tip = null
    lying = rows ? 1 : 0
    span = motionless || ms <= 0 ? 0 : ms
    flow = span ? 0 : 1
    if (span) before = null // it begins with the next frame that is drawn
    if (!span) for (const l of list) l.from = l.to
    for (const l of list) if (!l.mood) l.mood = { a: [1, 1, 0, 0], b: [1, 1, 0, 0] }
    temper(true)
    list.forEach((l, i) => {
      const wide = S * STRIDE
      course.image.data.set(l.a, i * wide)
      course.image.data.set(l.b, (CAP + i) * wide)
    })
    send(course, 0)
    send(course, CAP)
    U.deepest.value = Math.max(unit, 20) * 2.2
    fill()
    tell()
  }
  // What each length is just now: how far it is drawn out, how much of it is there, how bright.
  function tell() {
    const data = facts.image.data,
      even = flow * flow * (3 - 2 * flow)
    for (let i = 0; i < list.length; i++) {
      const l = list[i],
        o = l.at * FACTS * 4,
        n = (l.now ??= { tip: FULL, tail: BACK, part: 1, share: 1, row: 0, shade: 0, sway: 0, hush: 0, phase: 0, ends: new Float64Array(8) }),
        { from, to, front } = l
      n.tip = lerp(from.tip, to.tip, even)
      n.tail = lerp(from.tail, to.tail, even)
      if (front) n.tip = Math.min(FULL, lerp(front.at, front.to, front.to ? ease(0.1, 1, flow) : ease(0, 0.74, flow)) - front.k + 1)
      const there = to.part > from.part ? ease(0, 0.4, flow) : to.part < from.part ? ease(0.5, 1, flow) : 1
      n.part = lerp(from.part, to.part, there)
      n.share = lerp(from.share, to.share, even)
      n.row = lerp(from.row, to.row, even)
      n.shade = lerp(from.shade, to.shade, even)
      n.phase = lerp(from.phase ?? to.phase, to.phase, even)
      n.sway = Math.min(46, 0.1 * lerp(l.long[0], l.long[1], even)) * (l.thin && l.was ? 0.3 : 1)
      const m = l.mood,
        q = mood.k
      data[o] = clamp(n.tail, 0, 1)
      data[o + 1] = clamp(n.tip, 0, 1)
      data[o + 2] = n.part
      data[o + 3] = l.seed
      for (let c = 0; c < 4; c++) data[o + 4 + c] = lerp(m.a[c], m.b[c], q)
      data[o + 8] = l.family
      data[o + 9] = n.shade
      data[o + 10] = n.row
      data[o + 11] = l.known.lit
      data[o + 12] = n.share
      data[o + 13] = l.known.gap
      data[o + 14] = n.sway
      data[o + 16] = n.tip
      data[o + 17] = n.tail
      // How much silk the length before this one hands over: less of it, or more, takes a little way.
      const led = l.led || l
      n.hand = lerp(from.hand ?? led.from.share, led.to.share, even)
      n.gap = lerp(from.gap ?? led.known.gap, led.known.gap, even)
      n.lit = lerp(from.lit ?? led.known.lit, led.known.lit, even)
      data[o + 15] = n.lit
      data[o + 18] = n.hand
      data[o + 19] = n.gap
      calmed(l)
      data[o + 26] = n.hush
      data[o + 27] = n.phase
      if (n.hush) {
        for (let c = 0; c < 4; c++) data[o + 20 + c] = n.ends[c]
        data[o + 24] = Math.atan2(n.ends[5], n.ends[4])
        data[o + 25] = Math.atan2(n.ends[7], n.ends[6])
      }
    }
    facts.needsUpdate = true
  }

  // ---------- light and dark
  const mood = { k: 1, start: 0, ms: 0, lit: null, dark: null }
  // What each length should be: [bright where it begins, bright further on, dark at both].
  function temper(now) {
    const { lit, dark } = mood,
      shine = (id) => (lit && !lit.has(id) ? 0.05 : 1),
      gloom = (id) => (dark?.has(id) ? 1 : 0)
    // On an edge that is lit, the lanes that lead on along the lit way are brighter than the others.
    const onward = new Set()
    if (lit) for (const l of list) if (lit.has(l.person) && lit.has(l.next)) onward.add(l.person)
    for (const l of list) {
      if (l.gone) continue
      const own = shine(l.person) * (onward.has(l.person) && !lit.has(l.next) ? 0.42 : 1),
        led = l.led && shine(l.led.person) * (onward.has(l.led.person) && !lit.has(l.person) ? 0.42 : 1),
        start = led ?? own,
        dim = gloom(l.person)
      l.mood.b[0] = start
      l.mood.b[1] = own
      l.mood.b[2] = l.child == null || lying ? dim : Math.max(dim, gloom(l.child))
      l.mood.b[3] = dim
      if (now && mood.k >= 1) for (let c = 0; c < 4; c++) l.mood.a[c] = l.mood.b[c]
    }
  }
  function change(ms) {
    for (const l of list) for (let c = 0; c < 4; c++) l.mood.a[c] = lerp(l.mood.a[c], l.mood.b[c], mood.k)
    Object.assign(mood, { k: motionless || ms <= 0 ? 1 : 0, start: time, ms })
    temper(false)
    if (list.length) tell()
  }
  function light(ids, ms = 180) {
    mood.lit = ids ? new Set(ids) : null
    change(ms)
  }
  const cursor = { x: 0, on: 0 }
  function shade({ dark = null, at = null } = {}, ms = 180) {
    mood.dark = dark ? new Set(dark) : null
    if (at != null) cursor.x = at
    cursor.on = at != null ? 1 : 0
    change(ms)
  }

  // ---------- what the page asks
  function pointAt(id) {
    const p = points.get(id)
    if (!p) return null
    if (flow >= 1) return [p.bx, p.by]
    // Someone new stands where the silk that leads to them has come to.
    if (p.tip?.b) {
      const l = p.tip,
        at = clamp(l.now.tip, 0, l.end) * (S - 1),
        j = Math.min(S - 2, Math.floor(at)),
        o = stirredOn(l, j),
        x = o[X],
        y = o[Y],
        q = stirredOn(l, j + 1)
      return [lerp(x, q[X], at - j), lerp(y, q[Y], at - j)]
    }
    const k = step(p.late)
    return [lerp(p.ax, p.bx, k) + p.vx * glide(), lerp(p.ay, p.by, k) + p.vy * glide()]
  }
  const girth = (id) => points.get(id)?.girth ?? 0
  // The picture that is shown, or on its way, as the chip has it at the end: every length with its course.
  // The far view lays its threads there before it hands over.
  function lanes() {
    if (lying || !list.length) return null
    const facts = ({ share, gap, lit }) => ({ share, gap, lit })
    return {
      ...{ steps: S, wide: WIDE, deepest: U.deepest.value, fine: clamp(unit / 30, 0.75, 1.6), fibers: FIBERS },
      lanes: list.filter((l) => !l.gone).map((l) => ({ person: l.person, child: l.child, line: l.line, family: l.family, shade: l.to.shade, row: l.to.row, thin: l.thin, phase: l.phase, end: l.end, mood: l.mood.b, known: { ...facts(l.known), share: l.to.share }, led: { ...facts((l.led || l).known), share: (l.led || l).to.share }, course: l.b, bundle: bundle(l.seed) })),
      spots: points,
    }
  }
  function hit(x, y, reach = 12) {
    let best = null,
      near = reach
    for (const id of points.keys()) {
      const [a, b] = pointAt(id),
        d = Math.hypot(a - x, b - y) - 6
      if (d < near) {
        near = d
        best = id
      }
    }
    if (best != null) return best
    for (const l of list) {
      if (l.gone) continue
      for (let j = 0; j < S; j++) {
        const o = stirredOn(l, j),
          d = Math.hypot(o[X] - x, o[Y] - y) - o[W] / 2
        if (d < near) {
          near = d
          best = l.person
        }
      }
    }
    return best
  }
  // Hands over only the rows in use. Three would send the whole of it, two megabytes.
  function send(texture, from) {
    const { data, width } = texture.image,
      on = renderer.properties.get(texture).__webglTexture
    if (!on) return (texture.needsUpdate = true)
    renderer.state.bindTexture(gl.TEXTURE_2D, on)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, from, width, list.length, gl.RGBA, gl.FLOAT, data, from * width * 4)
  }
  function fill() {
    let k = 0
    list.forEach((l, i) => {
      row.array[i] = l.at
      const b = bundle(l.seed),
        most = Math.max(l.from.share, l.to.share, l.from.hand || 0, l.led?.from.share || 0, l.led?.to.share || 0)
      for (let f = 0; f < FIBERS && k < MOST; f++) {
        if (b[f * 8 + 7] > most) continue
        who.array[k * 2] = l.at
        who.array[k * 2 + 1] = f / FIBERS
        for (let j = 0; j < 4; j++) {
          own.array[k * 4 + j] = b[f * 8 + j]
          feel.array[k * 4 + j] = b[f * 8 + 4 + j]
        }
        k++
      }
    })
    for (const [attribute, n] of [[row, list.length], [who, k], [own, k], [feel, k]]) {
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0, n * attribute.itemSize)
      attribute.needsUpdate = true
    }
    sheet.instanceCount = shape.instanceCount = list.length
    thread.instanceCount = k
  }
  // ---------- drawing
  let sized = false
  function size(width, height, ratio) {
    w = width
    h = height
    dpr = ratio
    renderer.setSize(Math.round(w * dpr), Math.round(h * dpr), false)
    const a = canvas.width,
      b = canvas.height
    plate.setSize(a, b)
    cover.setSize(Math.ceil(a / 2), Math.ceil(b / 2))
    glow.forEach((g, i) => g.setSize(Math.ceil(a / (4 << i)), Math.ceil(b / (4 << i))))
    U.res.value.set(a, b)
    U.page.value.set(w, h)
    U.pixel.value = dpr
    sized = true
  }
  function pass(what, target, clear) {
    renderer.setRenderTarget(target)
    if (clear) renderer.clear()
    renderer.render(what.scene, camera)
  }
  // t: seconds from clock() in src/pulse.js, for the light in the silk. now: this frame's own time, for
  // the flows, so that a slow frame does not make them longer.
  function draw(t, now = performance.now()) {
    if (dead) return
    if (!sized) size(w, h, dpr)
    if (!able) {
      // Nothing but the ground until the chip knows how, and then the silk comes up softly.
      ready()
      const c = ground[U.day.value],
        at = (i) => parseInt(c.slice(i, i + 2), 16) / 255
      renderer.setRenderTarget(null)
      gl.clearColor(at(1), at(3), at(5), 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.clearColor(0, 0, 0, 0) // as the renderer left it. It would not notice, and clear everything to this ground
      waited = true
    } else if (waited) {
      waited = false
      dawn = motionless ? 0 : now
    }
    U.dawn.value = dawn ? ease(0, 420, now - dawn) : 1
    const busy = moving(),
      gap = Math.max(0, now - (before ?? now))
    before = now
    time += gap
    if (flow < 1) flow = Math.min(1, flow + gap / span)
    if (mood.k < 1) mood.k = ease(0, 1, (time - mood.start) / mood.ms)
    if (busy) {
      tell()
      if (flow >= 1 && list.some((l) => l.gone)) {
        list = list.filter((l) => !l.gone)
        fill()
      }
    }
    if (!able) return
    U.flow.value = flow
    U.push.value = glide()
    U.tick.value = tick = t
    // Motion that is turned on again comes up softly from the still picture.
    stir = motionless ? 0 : Math.min(1, stir + gap / 1400)
    U.alive.value = ease(0, 1, stir)
    U.skirt.value = unit * 0.6
    U.fine.value = clamp(unit / 30, 0.75, 1.6)
    U.cursor.value[0] = cursor.x
    U.cursor.value[1] = cursor.on
    renderer.setClearAlpha(0)
    pass(outline, cover, true)
    pass(veil, plate, true)
    pass(fibers, plate, false)
    if (!U.day.value) {
      // From a quarter of the size on. Each is cleared first, so that no chip has to read it back.
      let a = plate
      for (const g of glow) {
        from.value = a.texture
        texel.value.set(1 / a.width, 1 / a.height)
        pass(down, g, true)
        a = g
      }
      for (let i = glow.length - 1; i > 0; i--) {
        from.value = glow[i].texture
        texel.value.set(1 / glow[i].width, 1 / glow[i].height)
        amount.value = i > 1 ? 0.8 : 0.36
        pass(up, glow[i - 1], false)
      }
    }
    pass(last, null, false)
  }
  let stir = 1
  const moving = () => flow < 1 || mood.k < 1 || waited || U.dawn.value < 1
  // The chip has to learn six programs, half a second in all. Browsers do that beside the page if they
  // are not asked for a result too early; then each is drawn with once, unseen, one after the other,
  // because a chip finishes a program only when it is used. Resolves when the first picture is free.
  let able = false,
    waited = false,
    dawn = 0,
    learning = null
  const pause = () => new Promise((go) => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 90 }) : setTimeout(go, 24)))
  const ready = () => (learning ??= learn())
  async function learn() {
    const all = [
      [outline, cover],
      [veil, plate],
      [fibers, plate],
      [down, glow[0]],
      [up, glow[0]],
      [last, null],
    ]
    const under = [],
      beside = gl.getExtension("KHR_parallel_shader_compile")
    for (const [what, target] of all) {
      await pause()
      if (dead) break
      renderer.setRenderTarget(target) // the program depends on what it draws into
      if (beside) under.push(renderer.compileAsync(what.scene, camera))
      else renderer.compile(what.scene, camera)
    }
    await Promise.all(under)
    for (const [what, target] of all) {
      if (!dead) await pause()
      if (dead) return free()
      const g = what.m.geometry,
        n = g.instanceCount
      if (n === 0) g.instanceCount = 1
      from.value ??= plate.texture
      pass(what, target, false)
      if (n === 0) g.instanceCount = n
    }
    able = true
  }
  function still(on) {
    motionless = on
    if (on) stir = U.alive.value = 0
    if (!on || !moving()) return
    flow = mood.k = 1
    list = list.filter((l) => !l.gone)
    tell()
    fill()
  }
  // Out of sight for a while: the surfaces are given back, and made again when it is drawn next.
  function rest() {
    if (!sized || dead) return
    sized = false
    renderer.setSize(1, 1, false)
    for (const t of [plate, cover, ...glow]) t.setSize(1, 1)
  }
  let dead = false
  const lost = (e) => {
    e.preventDefault()
    onLost?.()
  }
  canvas.addEventListener("webglcontextlost", lost)
  function dispose() {
    if (dead) return
    dead = true
    canvas.removeEventListener("webglcontextlost", lost)
    if (!learning || able) free() // else learn() does it, once the compiler lets go
  }
  function free() {
    for (const m of made) {
      m.geometry.dispose()
      m.material.dispose()
    }
    for (const t of [plate, cover, ...glow, course, facts]) t.dispose()
    renderer.dispose()
    // Browsers allow only a few of these at a time, so it is let go now and not at some later cleanup.
    gl.getExtension("WEBGL_lose_context")?.loseContext()
  }
  function look(x, y, zoom = 1) {
    U.look.value[0] = x
    U.look.value[1] = y
    U.look.value[2] = zoom
  }
  return { show, light, shade, pointAt, girth, lanes, hit, look, theme: (day) => (U.day.value = +!!day), size, draw, moving, ready, still, rest, dispose }
}
