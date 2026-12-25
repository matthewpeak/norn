// Current, the woven tree. The only dependencies are a browser DOM and the host's Three.js namespace.
import { mountNames } from "./names.js"
import { zoomPad } from "./gestures.js"
import { clock } from "./pulse.js"
import { coarse, release as freed, sharpness } from "./shared.js"
import { branchColors, tones as lineTones } from "./settings.js"
const PI = Math.PI,
  TAU = PI * 2
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const noise = (i) => {
  const a = Math.sin(i * 152.321 + 0.94) * 12517
  return a - Math.floor(a)
}
const lineToRoot = (n) => {
  const ids = []
  while (n) {
    ids.push(n)
    n >>= 1
  }
  return ids
}
const lerp = (a, b, t) => a + (b - a) * t
const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255)
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const ease = (from, to, x) => {
  const k = clamp((x - from) / (to - from), 0, 1)
  return k * k * (3 - 2 * k)
}
export { branchColors }

// IDs belong to the caller. Slot numbers are local to each root-to-person path.
// A shared ancestor can occupy several slots without duplicating the source record.
export function indexFamily(people, rootId, generations = 10) {
  if (!Number.isInteger(generations) || generations < 1 || generations > 12)
    throw new RangeError("Expected 1–12 generations")
  const records = new Map(),
    nodes = [],
    byId = Object.create(null),
    positions = new Map()
  for (const person of people) {
    if (person.id == null || records.has(person.id)) throw new Error("Each person needs a unique ID")
    records.set(person.id, person)
  }
  if (!records.has(rootId)) throw new Error("Root person is missing")
  function visit(key, id, d, previous) {
    const person = records.get(key)
    if (!person || previous.has(key) || d >= generations) return
    const t = (id - 2 ** d + 0.5) / 2 ** d,
      b = Math.floor(4 * t)
    const name = String(person.name || "Unknown"),
      parts = name.trim().split(/\s+/)
    const born = Number.isFinite(person.birthYear),
      died = Number.isFinite(person.deathYear)
    const years =
      person.dateLabel ??
      (born && died
        ? person.birthYear + "–" + person.deathYear
        : born
          ? "b. " + person.birthYear
          : died
            ? "d. " + person.deathYear
            : "")
    const birth = born ? person.birthYear : -10000
    const n = {
      id,
      d,
      t,
      b,
      key,
      name,
      years,
      note: person.note || "", // words that always stand under the name
      birth,
      person,
      short: person.shortName || (parts.length > 2 ? parts[0] + " " + parts.at(-1) : name),
    }
    nodes.push(n)
    byId[id] = n
    if (!positions.has(key)) positions.set(key, [])
    positions.get(key).push(n)
    previous.add(key)
    for (let i = 0; i < 2; i++) {
      const parent = person.parents?.[i]
      if (parent != null) visit(parent, id * 2 + i, d + 1, previous)
    }
    previous.delete(key)
  }
  visit(rootId, 1, 0, new Set())
  nodes.sort((a, b) => a.id - b.id)
  return { nodes, byId, positions, depth: Math.max(0, ...nodes.map((n) => n.d)) }
}
// Parametric paths use a 1000 x 450 design space. Coordinates are in world space.
function createPaths(family) {
  const { nodes, byId } = family,
    depth = Math.max(1, family.depth)
  const tones = lineTones.map((t) => t.weave.map(rgb))
  const bcolor = branchColors
  const control = [
    [
      [-450, 0, 20],
      [-354, 36, 20],
      [-264, 111, 24],
      [-156, 141, 49],
      [-37, 44, 38],
      [72, -96, 6],
      [178, -123, -35],
      [274, -80, -66],
      [374, 11, -4],
      [483, 35, 18],
    ],
    [
      [-450, 0, 20],
      [-354, 36, 20],
      [-264, 51, 5],
      [-155, -47, -30],
      [-28, -125, -68],
      [86, -60, -85],
      [181, 35, -28],
      [285, 101, 12],
      [380, 118, 70],
      [480, 80, 50],
    ],
    [
      [-450, 0, 20],
      [-354, -41, -26],
      [-264, -117, -29],
      [-158, -132, 22],
      [-51, -40, 72],
      [62, 60, 92],
      [169, 127, 53],
      [276, 83, -46],
      [369, -61, -72],
      [480, -123, -24],
    ],
    [
      [-450, 0, 20],
      [-354, -41, -26],
      [-264, -46, -59],
      [-159, 23, -84],
      [-52, 81, -78],
      [71, 61, -30],
      [175, -5, 57],
      [273, -111, 85],
      [370, -112, 64],
      [479, -36, 26],
    ],
  ]
  // Hermite interpolation keeps the curvature continuous between generations.
  const sample = (a, d) => {
    const n = a.length - 1,
      i = clamp(Math.floor(d), 0, n - 1),
      t = d - i,
      t2 = t * t,
      t3 = t * t2
    const p = a[Math.max(i - 1, 0)],
      q = a[i],
      r = a[i + 1],
      s = a[Math.min(i + 2, n)]
    return q.map(
      (v, j) =>
        v +
        0.5 * t * (r[j] - p[j]) +
        0.5 * t2 * (2 * p[j] - 5 * v + 4 * r[j] - s[j]) +
        0.5 * t3 * (3 * (v - r[j]) + s[j] - p[j]),
    )
  }
  // Retain a shared parent position on uneven trees with fewer than ten levels.
  function base(b, t) {
    if (family.depth === 0) return [0, 0, 0]
    if (depth === 9) return sample(control[b], 9 * t)
    const d = t * depth
    if (depth === 1) return [-320 + 640 * t, (b < 2 ? 1 : -1) * 105 * t, 0]
    if (depth === 2)
      return [-415 + 830 * t, (b < 2 ? 1 : -1) * 84 * Math.min(d, 1) + (b % 2 ? -1 : 1) * 52 * ease(1, 2, d), 0]
    const phase = d <= 1 ? d : 1 + ((d - 1) * 8) / (depth - 1)
    const p = sample(control[b], phase)
    p[0] = -450 + 926 * t
    return p
  }
  function frame(b, t) {
    const p = base(b, t),
      next = base(b, Math.min(1, t + 0.0006)),
      prev = base(b, Math.max(0, t - 0.0006))
    const ax = next[0] - prev[0],
      ay = next[1] - prev[1],
      L = Math.max(1e-5, Math.hypot(ax, ay))
    const U = -ay / L,
      V = ax / L
    const ang = b * 1.78 + t * 11.1 - 0.58
    const widen = ease(0.03, 0.36, t),
      v = Math.sin(t * PI)
    const width = 5 + 29 * widen + 10 * v
    return { p, U, V, ang, width: width * (1 + 0.15 * Math.cos(ang * 1.5)), t, b }
  }
  function spot(a, lane, drift = 0, roll = 0, open = false) {
    const { p, U, V, ang, width, b, t } = a
    const branch = lane * ease(0.209, 0.978, t)
    if (open) {
      if (!family.depth) return [0, 0, 0]
      const split = ease(1, 2, t * depth)
      const level = lerp(b < 2 ? 1 : -1, 1.5 - b, split)
      return [
        -450 + 892 * t,
        level * 99 * ease(0, 1.75, t * depth) + branch * 42 + 7 * Math.sin(t * PI * 2 + b) * split + drift * 9,
        15 * roll,
      ]
    }
    const twist = drift * Math.cos(ang) - roll * Math.sin(ang),
      z = drift * Math.sin(ang) + roll * Math.cos(ang)
    const f = width * twist
    const radial = branch * (28 + 22 * Math.cos(ang * 0.84))
    const x = p[0] + U * (radial + f),
      y = p[1] + V * (radial + f)
    return [x, y, p[2] + width * z + branch * 39 * Math.sin(ang)]
  }
  const lane = (v) => (v.d < 3 ? 0 : (v.t * 4 - v.b) * 2 - 1)
  function at(v, open) {
    const a = frame(v.b, v.d / depth)
    return mix3(spot(a, lane(v)), spot(a, lane(v), 0, 0, true), open)
  }
  // Steps along a ribbon: 16 for each generation, and in a shallow tree more, so its curves stay round.
  const count = depth * Math.max(16, Math.ceil(176 / depth)),
    frames = Array.from({ length: 4 }, (_, b) =>
      Array.from({ length: count + 1 }, (_, j) => frame(b, j / count)),
    )
  const strands = [],
    panes = []
  const ends = nodes.filter((v) => !byId[v.id * 2] && !byId[v.id * 2 + 1])
  const per = [[], [], [], []]
  for (const v of ends) if (v.d > 0) per[v.b].push(v)
  const REAL = (tips) => Math.min(tips.length * 3, 180),
    tipOf = (tips, i) => (i >= REAL(tips) ? tips.farthest : tips[Math.floor((i * tips.length) / REAL(tips))]),
    steps = (tip) => Math.round(count * (tip.d / depth)) + 1
  let total = 0
  for (const tips of per) {
    if (!tips.length) continue
    tips.farthest = tips.reduce((a, v) => (a.d >= v.d ? a : v))
    for (let i = 0; i < REAL(tips) + 60; i++) total += steps(tipOf(tips, i))
  }
  // Every point of every strand, in long rows of numbers. There are over a hundred thousand of them,
  // and an object for each would hold up the opening of the page.
  const points = { total }
  for (const [k, n] of [["p", 3], ["flat", 3], ["dye", 3], ["t", 1], ["year", 1], ["luma", 1], ["rank", 1], ["rise", 1]]) points[k] = new Float64Array(total * n)
  let done = 0
  // Chance decides how bright a strand is. Where hardly any other line passes, a strand is kept
  // bright enough to see, or the pin of the person on it would seem to float beside the ribbon.
  const through = {},
    alone = {}
  for (const v of ends) for (const id of lineToRoot(v.id)) through[id] = (through[id] || 0) + 1
  for (const v of nodes) {
    const off = (u) => lane(u) * ease(0.209, 0.978, u.d / depth) * 42
    let near = Math.abs(off(v)) < 12 ? 9 : 0
    for (let i = 0; near < 9 && i < nodes.length; i++) if (nodes[i].d === v.d && nodes[i].b === v.b && Math.abs(off(nodes[i]) - off(v)) < 9) near += through[nodes[i].id]
    alone[v.id] = clamp((9 - near) / 6, 0, 1)
  }
  // Physical fibers follow the same parent chain as the visible name anchors.
  for (let b = 0; b < 4; b++) {
    const tips = per[b]
    if (!tips.length) continue
    const { farthest } = tips
    const length = farthest.d / depth
    const representative = lineToRoot(farthest.id)
      .reverse()
      .map((id) => byId[id].birth)
    const realCount = REAL(tips)
    const filamentCount = realCount + 60
    const density = Math.sqrt(158 / filamentCount)
    // The parts of spot() that depend only on the step along the ribbon.
    const row = frames[b].map((a) => {
      const { ang, t } = a,
        split = ease(1, 2, t * depth),
        level = lerp(b < 2 ? 1 : -1, 1.5 - b, split)
      return {
        cos: Math.cos(ang),
        sin: Math.sin(ang),
        fork: ease(0.209, 0.978, t),
        room: 28 + 22 * Math.cos(ang * 0.84),
        X: -450 + 892 * t,
        Y: level * 99 * ease(0, 1.75, t * depth),
        S: 7 * Math.sin(t * PI * 2 + b) * split,
        open: ease(-0.001, 0.095, t),
      }
    })
    for (let i = 0; i < filamentCount; i++) {
      const n = b * 2035 + i * 17.18 + 1
      const tip = tipOf(tips, i),
        ids = lineToRoot(tip.id).reverse()
      const ord = ids.map((id) => lane(byId[id]))
      const years = ids.map((id) => byId[id].birth)
      const decor = i >= realCount
      const least = ids.map((id) => (decor ? 0 : alone[id] * (0.62 + 0.36 * noise(n + 5))))
      const bright = noise(n + 3) ** 3,
        phase = noise(n + 2) * TAU
      const far = decor && noise(n + 0.1) > 0.78
      const r = far
        ? 1.48 + noise(n + 1) * 0.64
        : decor
          ? 0.56 + noise(n + 1) * 0.7
          : noise(n + 1) ** 0.75 * 1.08
      const weight = (0.28 + noise(n + 8) ** 4 * 0.74) * (far ? 0.69 : 1)
      const shift = 0.17 + 0.85 * noise(n + 13)
      const end = tip.d / depth,
        tint = noise(n + 4) * 2,
        glint = 0.31 * noise(n + 43),
        strength = density * (far ? 0.46 : 1)
      const from = done,
        [dark, mid, light] = tones[b]
      for (let j = 0, m = steps(tip); j < m; j++, done++) {
        const a = frames[b][j],
          q = row[j],
          t = a.t,
          d = t * depth,
          k = Math.min(tip.d - 1, Math.floor(d)),
          u = clamp(d - k, 0, 1)
        const f = phase + Math.sin(t * 7 + n) * 0.38 + shift * t * 1.9
        const mix = clamp(u * u * (3 - 2 * u), 0, 1)
        const laneAt = decor ? 0 : lerp(ord[k], ord[k + 1], mix)
        const mag = r * (0.73 + 0.28 * Math.sin(13 * t + n) + 0.115 * Math.sin(22 * t + phase))
        const drift = Math.cos(f) * mag + (decor ? 0.13 : 0)
        const roll = Math.sin(f) * mag
        const branch = laneAt * q.fork,
          push = branch * q.room + a.width * (drift * q.cos - roll * q.sin),
          i3 = done * 3
        points.p[i3] = a.p[0] + a.U * push
        points.p[i3 + 1] = a.p[1] + a.V * push
        points.p[i3 + 2] = a.p[2] + a.width * (drift * q.sin + roll * q.cos) + branch * 39 * q.sin
        points.flat[i3] = q.X
        points.flat[i3 + 1] = q.Y + branch * 42 + q.S + drift * 9
        points.flat[i3 + 2] = 15 * roll
        const lift = lerp(least[k], least[k + 1], mix),
          lit = Math.max(bright, lift),
          pale = lit * lit * 0.75
        const taper = q.open * ease(-0.008, 0.11 + (far ? 0.07 : 0), end - t)
        points.luma[done] = strength * (0.165 + 1.13 * lit) * (0.59 + 0.35 * Math.cos(19 * t + phase) + glint) * taper
        const blend = lift * 0.5 + (1 - lift * 0.5) * (0.5 + 0.49 * Math.sin(6 * t + b * 0.71 + tint))
        for (let c = 0; c < 3; c++) points.dye[i3 + c] = lerp(lerp(dark[c], mid[c], blend), light[c], pale)
        points.year[done] = lerp(years[k], years[k + 1], u)
        points.t[done] = t
        points.rank[done] = a.p[2]
        points.rise[done] = (points.p[i3 + 2] - a.p[2]) / a.width
      }
      strands.push({ b, from, size: done - from, weight, phase })
    }
    for (let h = 0; h < 3; h++) {
      const seg = []
      for (let j = 0; j <= Math.round(count * 1.5 * length); j++) {
        const a = frame(b, j / (count * 1.5)),
          t = a.t,
          angle = h * 2.28 + 0.62 * Math.cos(t * 8 + b) + 0.8 * t
        // A line that stops before the others narrows to a point instead of being cut off.
        const close = length < 0.995 ? ease(-0.004, 0.2, length - t) ** 0.7 : 1
        const blade = close * (h === 0 ? 1.04 : 0.62 + 0.06 * h) * (0.9 + 0.2 * Math.sin(t * 9 + b + h))
        const bank = h === 0 ? 0 : 0.62
        let pair = []
        for (let side of [-1, 1]) {
          let dx = bank * Math.sin(angle) + side * blade * Math.cos(angle),
            dy = bank * Math.cos(angle) + side * blade * Math.sin(angle)
          const off = 0
          pair.push({ p: spot(a, off, dx, dy), flat: spot(a, off, dx, dy, true) })
        }
        const dye = mix3(tones[b][0], tones[b][1], 0.5 + 0.5 * Math.sin(t * 6 + b * 0.71 + 0.6 + h * 0.68))
        const d = t * depth,
          k = Math.min(farthest.d - 1, Math.floor(d))
        seg.push({ pair, dye, t, rank: a.p[2], rest: length < 0.995 ? length - t : 1, year: lerp(representative[k], representative[k + 1], d - k) })
      }
      panes.push({ b, h, seg })
    }
  }
  return { tones, bcolor, at, frame, spot, panes, strands, points, sample }
}
function makeGlass(canvas, geom, T, onLost) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, depth: false, stencil: false })
  const model = new T.Group(),
    glass = new T.Group(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 5000)
  camera.position.z = 1800
  camera.updateMatrixWorld()
  if (!gl) return { model }
  // iPhones and iPads take the graphics away from an app in the background. The host builds the
  // picture again; keeping this from being the end is all that can be done here.
  const away = (e) => {
    e.preventDefault()
    onLost?.()
  }
  canvas.addEventListener("webglcontextlost", away)
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: false, antialias: true })
  renderer.autoClear = false
  renderer.sortObjects = false // already in order, and sorting would measure every point first
  const scene = new T.Scene(),
    over = new T.Scene(),
    post = new T.Scene()
  scene.add(model)
  over.add(glass)
  const target = new T.WebGLRenderTarget(2, 2, {
    depthBuffer: false,
    minFilter: T.LinearMipmapLinearFilter,
    generateMipmaps: true,
  })
  target.texture.generateMipmaps = true
  // Where each family's ribbon lies on screen and how near it is: one color channel per family.
  const cover = new T.WebGLRenderTarget(2, 2, { depthBuffer: false }),
    shade = new T.Scene(),
    ribbons = new T.Group()
  shade.add(ribbons)
  const U = {
    plate: { value: target.texture },
    cover: { value: cover.texture },
    depths: { value: 1 },
    skirt: { value: 12 },
    res: { value: new T.Vector2(2, 2) },
    open: { value: 0 },
    tick: { value: 0 },
    year: { value: 2026 },
    zoom: { value: 1 },
    power: { value: 1 },
    shine: { value: 1 },
    focus: { value: 0 },
    keep: { value: [1, 1, 1, 1] }, // how much of each family is shown
    mine: { value: [0, 0, 0, 0] }, // whose line is traced
    travel: { value: 1 },
    pixel: { value: 1 },
  }
  function object(parent, geo, vertexShader, fragmentShader, extra = {}) {
    const mat = new T.ShaderMaterial({
      uniforms: U,
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      side: T.DoubleSide,
      ...extra,
    })
    mat.forceSinglePass = true
    const mesh = new T.Mesh(geo, mat)
    mesh.frustumCulled = false
    parent.add(mesh)
    return mesh
  }
  function geometry(vars, index) {
    const g = new T.BufferGeometry()
    for (const [key, [data, n]] of Object.entries(vars))
      g.setAttribute(key, new T.Float32BufferAttribute(data, n))
    g.setIndex(index)
    return g
  }
  const uniforms = `
    uniform float open,tick,year,zoom,power,shine,focus,travel,pixel,depths,skirt;
    uniform vec4 keep,mine;
    uniform vec2 res;
    uniform sampler2D plate,cover;
    // Along one line of sight, distance goes with a ribbon's own z however the tree is turned.
    float nearness(float z){return clamp(.55+z/230.,.1,1.);}
    vec4 family(float b){return 1.-step(.5,abs(vec4(0.,1.,2.,3.)-b));}
    // x: light left after the ribbons in front of this one. y: whether it passes over another.
    vec2 passage(vec2 screen,float b,float own){
      vec4 c=textureLod(cover,screen,0.)*(1.-family(b));
      vec4 front=smoothstep(own+.02,own+.2,c);
      vec4 back=smoothstep(.03,.16,own-c)*smoothstep(.04,.2,c);
      vec4 left=1.-front;
      return vec2(mix(1.,left.x*left.y*left.z*left.w,depths),max(max(back.x,back.y),max(back.z,back.w))*depths);
    }
  `
  const common =
    uniforms +
    `
    attribute vec3 straight;
    attribute vec3 dye;
    attribute vec4 travelData;
    varying vec3 tint;
    varying vec4 stage;
    varying float depth;
    vec3 wave(vec3 p,float t,float b){
      float a=t*12.+b*1.97;
      float k=sin(t*3.141593)*(1.-open)*1.7;
      return p+vec3(sin(a+tick*.5),cos(a*1.4+tick*.65),sin(a+tick*.8))*k;
    }
    float distanceFade(float b){
      vec4 f=family(b);
      return dot(f,keep)*mix(1.,mix(.12,.32,dot(f,mine)),focus);
    }
  `
  let engineLevel = () => {},
    glassLevel = () => {}
  // Joins rows of points into a sheet, at each level of detail: every row, or every second.
  function stitch(levels, first, rows, across) {
    levels.forEach((index, n) => {
      for (let i = 0; i < rows - 1; ) {
        const j = Math.min(rows - 1, i + n + 1)
        for (let k = 0; k < across - 1; k++) {
          const a = first + i * across + k,
            z = first + j * across + k
          index.push(a, a + 1, z + 1, a, z + 1, z)
        }
        i = j
      }
    })
  }
  function switcher(g, levels) {
    const kept = [g.index, ...levels.slice(1).map((v) => new g.index.constructor(v, 1))]
    return (n) => {
      if (g.index !== kept[n]) g.setIndex(kept[n])
    }
  }
  // The first pass records the light from individual filaments, in screen space.
  function fibers() {
    const { points: src, strands } = geom,
      n = src.total * 2,
      p = new Float32Array(n * 3),
      q = new Float32Array(n * 3),
      a = new Float32Array(n * 3),
      flat = new Float32Array(n * 3),
      rgb = new Float32Array(n * 3),
      detail = new Float32Array(n * 4),
      trace = new Float32Array(n * 3),
      place = new Float32Array(n * 2)
    // Two levels of detail share the same points: every step, or on a narrow page every second.
    const levels = [1, 2].map((skip) => {
      let k = 0
      for (const s of strands) k += Math.ceil((s.size - 1) / skip)
      const index = new Uint32Array(k * 6)
      k = 0
      for (const { from, size } of strands)
        for (let i = 0; i < size - 1; ) {
          const j = Math.min(size - 1, i + skip),
            x = (from + i) * 2,
            z = (from + j) * 2
          index[k++] = x
          index[k++] = x + 1
          index[k++] = z + 1
          index[k++] = x
          index[k++] = z + 1
          index[k++] = z
          i = j
        }
      return index
    })
    for (const { b, from, size, weight, phase } of strands)
      for (let i = from; i < from + size; i++) {
        const left = Math.max(i - 1, from) * 3,
          right = Math.min(from + size - 1, i + 1) * 3
        for (let side = 0; side < 2; side++) {
          const v = i * 2 + side
          for (let j = 0; j < 3; j++) {
            p[v * 3 + j] = src.p[i * 3 + j]
            q[v * 3 + j] = src.flat[i * 3 + j]
            a[v * 3 + j] = src.p[right + j] - src.p[left + j]
            flat[v * 3 + j] = src.flat[right + j] - src.flat[left + j]
            rgb[v * 3 + j] = src.dye[i * 3 + j]
          }
          detail[v * 4] = src.t[i]
          detail[v * 4 + 1] = src.year[i]
          detail[v * 4 + 2] = b
          detail[v * 4 + 3] = side * 2 - 1
          trace[v * 3] = src.luma[i]
          trace[v * 3 + 1] = weight
          trace[v * 3 + 2] = phase
          place[v * 2] = src.rank[i]
          place[v * 2 + 1] = src.rise[i]
        }
      }
    // A first index past 65535 makes Three choose whole 32-bit numbers, whose class it does not export.
    const g = geometry(
      {
        position: [p, 3],
        straight: [q, 3],
        dye: [rgb, 3],
        along: [a, 3],
        parallel: [flat, 3],
        travelData: [detail, 4],
        energy: [trace, 3],
        place: [place, 2],
      },
      [65536],
    )
    g.setIndex(new g.index.constructor(levels[0], 1))
    engineLevel = switcher(g, levels)
    object(
      model,
      g,
      common +
        `
      attribute vec3 along,parallel,energy;
      attribute vec2 place;
      varying vec3 type;
      varying float own;
      void main(){
        stage=travelData;
        vec3 p=wave(mix(position,straight,open),stage.x,stage.z);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        vec3 run=(modelViewMatrix*vec4(mix(along,parallel,open),0.)).xyz;
        vec2 d=run.xy;
        vec2 normal2D=vec2(-d.y,d.x)/max(length(d),.0001);
        depth=mv.z+1800.;
        float fog=1.-smoothstep(-185.,52.,depth);
        float wide=(.54+energy.y*.67+.51*fog)*max(1.,zoom*.78);
        mv.xy+=normal2D*stage.w*wide;
        type=energy;
        own=nearness(place.x);
        // Each strand is lit like a thin glass rod, and the near side of a ribbon is brighter than the far side.
        float along3=dot(run/max(length(run),.0001),vec3(-.19,.33,.924));
        float sheen=pow(1.-along3*along3,7.);
        float round=mix(1.+.34*clamp(place.y,-1.1,1.1),1.,open);
        tint=dye*(.49+.77*smoothstep(-132.,112.,depth))*distanceFade(stage.z)*(.80+.34*sheen)*round;
        gl_Position=projectionMatrix*mv;
      }`,
      uniforms +
        `
      varying vec3 tint,type;
      varying vec4 stage;
      varying float depth,own;
      void main(){
        float t=stage.x;
        vec2 pass=passage(gl_FragCoord.xy/res,stage.z,own);
        float relative=year-stage.y;
        float envelope=smoothstep(-2.,3.,relative);
        float peak=exp(-abs(relative)*.13)*1.4;
        float shineLine=pow(max(0.,1.-abs(1.24*travel-t-.08)*7.),4.);
        float stream=pow(max(0.,sin(22.*t+type.z*4.+tick*.83)),13.);
        float core=pow(max(0.,1.-abs(stage.w)),1.55);
        float intensity=type.x*(.43+.56*type.y)*(.38+.62*smoothstep(.0,.46,t));
        float burn=pow(max(0.,sin(16.*t+1.7*stage.z+tick*.34)),5.);
        float needle=pow(max(0.,cos(18.*t+type.z*241.+tick*.68)),110.);
        float k=core*intensity*(.58+.51*stream+.49*burn+peak+shineLine+1.7*needle);
        vec3 color=tint*(.14+.86*tint)*power*k*(.026+.974*envelope);
        color+=type.x*core*needle*envelope*.125*tint;
        color*=mix(.42,1.,pass.x)*(1.+.22*pass.y*pass.x);
        gl_FragColor=vec4(color,1.);
      }`,
      { transparent: true, blending: T.AdditiveBlending },
    )
  }
  fibers()
  // A mip pyramid supplies the broad glow and pin-sharp inner fibers.
  object(
    post,
    new T.PlaneGeometry(2, 2),
    `
    varying vec2 pos;
    void main(){pos=uv;gl_Position=vec4(position.xy,0.,1.);}
  `,
    uniforms +
      `
    varying vec2 pos;
    float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
    vec3 dust(vec2 xy,float k){
      vec2 st=xy/k;
      vec2 key=floor(st);
      vec2 local=fract(st)-vec2(hash(key*12.6),hash(key*.87));
      float d=length(local)*k;
      float bright=pow(hash(key*9.43),6.);
      return vec3(.83,.91,1.)*bright*exp(-d*d*1.7)*.47;
    }
    void main(){
      vec2 v=pos-.5;
      vec2 px=gl_FragCoord.xy/pixel;
      float fade=1.-pow(2.*abs(v.y),5.);
      vec3 raw=textureLod(plate,pos,0.).rgb;
      vec3 b1=textureLod(plate,pos,2.).rgb;
      vec3 b2=textureLod(plate,pos,4.).rgb;
      vec3 b3=textureLod(plate,pos,6.).rgb;
      vec3 b4=textureLod(plate,pos,7.8).rgb;
      vec3 base=vec3(6.,7.,10.);
      base/=255.;
      vec3 color=raw+.19*b1+.24*b2+.25*b3+.225*b4;
      color=(1.-exp(-color*1.14))+.28*raw;
      color+=dust(px,17.)*.33+dust(px,31.)*.43+dust(px,49.)*.62;
      float grain=(hash(gl_FragCoord.xy)-.5)*.017;
      color+=grain;
      gl_FragColor=vec4(base+color*clamp(fade*3.3,0.,1.),1.);
    }
  `,
  )
  // The glass pass refracts the filament buffer through the changing sheet normals.
  function surfaces() {
    const p = [],
      q = [],
      rgb = [],
      detail = [],
      levels = [[], []],
      layers = [],
      ranks = []
    let ix = 0
    for (const surface of geom.panes) {
      const { b, h, seg } = surface
      for (let i = 0; i < seg.length; i++) {
        const k = seg[i]
        for (let j = 0; j <= 4; j++) {
          p.push(...mix3(k.pair[0].p, k.pair[1].p, j / 4))
          q.push(...mix3(k.pair[0].flat, k.pair[1].flat, j / 4))
          rgb.push(...k.dye)
          detail.push(k.t, k.year, b, j * 0.5 - 1)
          layers.push(h)
          ranks.push(k.rank)
        }
      }
      stitch(levels, ix, seg.length, 5)
      ix += seg.length * 5
    }
    const g = geometry(
      { position: [p, 3], straight: [q, 3], dye: [rgb, 3], travelData: [detail, 4], stratum: [layers, 1], rank: [ranks, 1] },
      levels[0],
    )
    glassLevel = switcher(g, levels)
    object(
      glass,
      g,
      common +
        `
      attribute float stratum,rank;
      varying float layer,own;
      varying vec3 eye;
      void main(){
        stage=travelData;layer=stratum;own=nearness(rank);
        vec3 p=wave(mix(position,straight,open),stage.x,stage.z);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        eye=mv.xyz;depth=mv.z+1800.;
        tint=dye*distanceFade(stage.z);
        gl_Position=projectionMatrix*mv;
      }`,
      uniforms +
        `
      varying vec3 tint,eye;
      varying float depth,layer,own;
      varying vec4 stage;
      // A bright line never gets thinner than a pixel. It gets fainter instead, so it cannot break into dots.
      float thin;
      float ridge(float x,float w){float s=max(w,thin);return sqrt(w/s)*s/(s+x*x);}
      void main(){
        float u=stage.w;
        float t=stage.x;
        float phase=stage.z*2.31+layer;
        float edge=abs(u);
        vec2 slope=vec2(dFdx(u),dFdy(u));
        thin=.7*dot(slope,slope);
        vec2 normal2=slope/max(.0001,length(slope));
        vec3 n=normalize(cross(dFdx(eye),dFdy(eye)));
        n=normalize(n+vec3(normal2,0.)*(.41*u+.83*u*u*u));
        vec3 viewDir=vec3(0.,0.,-1.);
        vec3 ref=refract(viewDir,n,.69);
        vec2 offset=ref.xy*mix(4.,19.,edge)*pixel/res;
        vec2 screen=gl_FragCoord.xy/res;
        vec2 pass=passage(screen,stage.z,own);
        vec3 light=vec3(textureLod(plate,screen+offset*.86,0.).r,textureLod(plate,screen+offset,0.).g,textureLod(plate,screen+offset*1.15,0.).b);
        float flare=pow(1.-clamp(abs(n.z),0.,1.),2.);
        float falloff=1.-smoothstep(.8,1.,edge);
        float f=sin(13.*t+phase+sin(t*26.+phase)*.43+tick*.16);
        float flame=u-f*.79;
        float uk=u-.36*sin(20.*t+2.1*phase)-.46;
        float rip=sin(191.*u+sin(t*21.+phase)*8.);
        float fine=pow(max(0.,rip),16.)*(1.-smoothstep(.008,.023,length(slope)));
        float lip=ridge(1.-edge,.00075);
        float hot=pow(.5+.5*sin(16.*t+phase+tick*.23),5.);
        float cold=pow(.5+.5*cos(24.*t+phase*2.-tick*.31),7.);
        float band=sin(13.9*u+1.4*f);
        float glint=ridge(u-.76,.00021)+.76*ridge(u+.9,.00052);
        float body=.205+.36*edge+.34*flare+.14*fine+.09*f+.18*ridge(flame,.078)+.13*band;
        float k=(.78*lip+.77*ridge(flame,.00085)+.44*ridge(uk,.00048))*(1.+1.87*hot)+.23*flare+glint*(.54+2.*cold);
        vec3 tone=.31*tint+.69*tint*tint;
        float frontFactor=smoothstep(-98.,71.,depth);
        k*=mix(.36,1.,pass.x)*(1.+.2*pass.y);
        body*=mix(.7,1.,pass.x);
        vec3 c=light*mix(.41,.68,frontFactor)+tone*body+mix(tone,vec3(1.),.72)*k;
        float taper=smoothstep(-.03,.145,t)*smoothstep(-.015,.12,1.-t);
        float alpha=.56*shine*(layer<.5?1.:.72)*(.72+.54*smoothstep(-83.,55.,depth));
        alpha*=dot(family(stage.z),keep);
        alpha*=mix(.47,1.,pass.x)*(1.+.22*pass.y);
        alpha*=taper*(.032+.968*smoothstep(-4.,4.,year-stage.y))*(1.-.77*focus);
        gl_FragColor=vec4(c,clamp(alpha*(.58+.68*k+.1*falloff),0.,.91));
      }`,
      { transparent: true },
    )
  }
  surfaces()
  // The ribbons once more, small and coarse, each with a soft skirt around it. Where a nearer family's
  // ribbon or skirt lies over a strand, that strand is in its shadow.
  function silhouettes() {
    const p = [],
      q = [],
      side = [],
      ways = [],
      detail = [],
      index = []
    let ix = 0
    for (const { b, seg } of geom.panes) {
      const rows = []
      for (let i = 0; i < seg.length; i += 2) rows.push(seg[i])
      if ((seg.length - 1) % 2) rows.push(seg.at(-1))
      for (const k of rows)
        for (const [end, out] of [[0, 1], [0, 0], [1, 0], [1, 1]]) {
          const a = k.pair[end],
            z = k.pair[1 - end]
          p.push(...a.p)
          q.push(...a.flat)
          side.push(a.p[0] - z.p[0], a.p[1] - z.p[1], a.p[2] - z.p[2])
          ways.push(out, k.rank, ease(0, 0.17, k.rest))
          detail.push(k.t, k.year, b, 0)
        }
      stitch([index], ix, rows.length, 4)
      ix += rows.length * 4
    }
    object(
      ribbons,
      geometry({ position: [p, 3], straight: [q, 3], side: [side, 3], ways: [ways, 3], travelData: [detail, 4] }, index),
      uniforms +
        `
      attribute vec3 straight,side;
      attribute vec3 ways;
      attribute vec4 travelData;
      varying vec3 mark;
      varying float b;
      void main(){
        vec4 mv=modelViewMatrix*vec4(mix(position,straight,open),1.);
        vec2 d=(modelViewMatrix*vec4(side,0.)).xy;
        mv.xy+=d/max(length(d),.001)*ways.x*skirt*zoom;
        b=travelData.z;
        mark=vec3(ways.x,nearness(ways.y),ways.z*smoothstep(-4.,4.,year-travelData.y));
        gl_Position=projectionMatrix*mv;
      }`,
      uniforms +
        `
      varying vec3 mark;
      varying float b;
      void main(){gl_FragColor=family(floor(b+.5))*mark.y*mark.z*(1.-smoothstep(0.,1.,mark.x));}`,
      // Keep the nearest: custom blending, one and one, the greater of the two.
      { blending: 5, blendEquation: 104, blendSrc: 201, blendDst: 201, transparent: true },
    )
  }
  silhouettes()
  // The traced line in the foreground uses the same control points as the labels: a glass braid whose
  // two twisting edges meet at the successive relatives, and fine threads that wander around it.
  // The page hands over the line when it changes. All that lives in it is worked out in the shaders,
  // so at rest it costs the page nothing. There are two: while one line gives way to the next,
  // both are there.
  const maxSteps = Math.max(11, geom.depth || 0) * 36 + 1,
    THREADS = 35
  const lineOf = () => {
    const own = { tone: { value: new T.Vector3() }, amount: { value: 0 }, wide: { value: 1 }, sway: { value: 1 }, knots: { value: 1 } }
    const geo = new T.BufferGeometry(),
      place = new T.Float32BufferAttribute(new Float32Array(maxSteps * 6), 3),
      across = new T.Float32BufferAttribute(new Float32Array(maxSteps * 4), 2),
      along = new T.Float32BufferAttribute(new Float32Array(maxSteps * 4), 2),
      index = []
    for (let i = 2; i < maxSteps * 2; i += 2) index.push(i - 2, i - 1, i + 1, i - 2, i + 1, i)
    geo.setAttribute("position", place)
    geo.setAttribute("across", across)
    geo.setAttribute("uv", along)
    geo.setIndex(index)
    // This cut of Three leaves out the instanced classes, but its renderer knows them by these marks.
    const many = new T.BufferGeometry(),
      kinds = new Float32Array(THREADS * 4)
    for (let i = 0; i < THREADS; i++) kinds.set([TAU * noise(i * 9), noise(44 * i) ** 0.6, 13 + 7 * noise(i), 0.5 + noise(i) * 0.65], i * 4)
    for (const [k, v] of [["position", place], ["across", across], ["uv", along]]) many.setAttribute(k, v)
    many.setAttribute("kind", Object.assign(new T.Float32BufferAttribute(kinds, 4), { isInstancedBufferAttribute: true, meshPerAttribute: 1 }))
    many.setIndex(geo.index)
    Object.assign(many, { isInstancedBufferGeometry: true, instanceCount: THREADS })
    const uniformsOf = { ...U, ...own }
    const threads = object(
      over,
      many,
      uniforms +
        `
    attribute vec2 across;
    attribute vec4 kind;
    uniform float amount,sway,knots;
    varying float side,half2,light;
    void main(){
      float s=uv.x;
      half2=kind.w*.5;
      side=uv.y*(half2+.75);
      float off=amount*sway*kind.y*sin(kind.x+s*kind.z+tick*.42)*(.23+.77*abs(sin(s*3.14159265*knots)));
      light=1.+1.3*pow(.5+.5*cos(s*9.42478+kind.x*.22+tick*.7),14.);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position.xy+across*(off+side),position.z,1.);
    }`,
      uniforms +
        `
    varying float side,half2,light;
    uniform float amount;
    uniform vec3 tone;
    void main(){
      // Never thinner than a pixel of the screen: fainter instead.
      float soft=1./pixel,a=clamp((half2+soft*.5-abs(side))/soft,0.,1.)*min(1.,2.*half2*pixel);
      gl_FragColor=vec4(tone*a*amount*.18*light,1.);
    }`,
      { transparent: true, blending: T.AdditiveBlending, uniforms: uniformsOf },
    )
    const braid = object(
      over,
      geo,
      uniforms +
        `
    attribute vec2 across;
    uniform float amount,wide,knots;
    varying vec2 pt;
    varying vec3 eye;
    void main(){
      pt=uv;
      float s=uv.x,turn=.46+14.*s+.28*cos(17.*s)+tick*.14;
      float width=amount*wide*(.24+.92*abs(sin(s*3.14159265*knots)));
      vec3 p=position+vec3(across*cos(turn),sin(turn))*width*uv.y;
      vec4 mv=modelViewMatrix*vec4(p,1.);
      eye=mv.xyz;
      gl_Position=projectionMatrix*mv;
    }`,
      uniforms +
        `
    varying vec2 pt;
    varying vec3 eye;
    uniform float amount;
    uniform vec3 tone;
    void main(){
      vec3 n=normalize(cross(dFdx(eye),dFdy(eye)));
      float fresnel=1.-abs(n.z);
      float rim=smoothstep(.7,1.,abs(pt.y));
      float caustic=exp(-abs(pt.y-.72*sin(pt.x*32.+tick*.29))*24.);
      float stripe=pow(.5+.5*cos(pt.y*19.+sin(pt.x*23.)),3.);
      // Light that comes down the line toward the start of the tree.
      float run=pow(.5+.5*cos(pt.x*9.42478+tick*.7),14.);
      vec2 offset=refract(vec3(0.,0.,-1.),n,.72).xy*14.*pixel;
      vec3 behind=textureLod(plate,(gl_FragCoord.xy+offset)/res,0.).rgb;
      vec3 c=tone*tone*(.26+.42*stripe+fresnel*.3+.5*run)+vec3(.92,.96,1.)*(rim*.8+caustic*.78)*(1.+.5*run)+behind;
      gl_FragColor=vec4(c,amount*.71);
    }`,
      { transparent: true, uniforms: uniformsOf },
    )
    threads.visible = braid.visible = false
    return { own, place, across, along, threads, braid, parts: [geo, many] }
  }
  const lines = [lineOf(), lineOf()]
  // which: the line shown now, or the one that is giving way to it. amount: 0 to 1.
  function trace(which, curve, ts, tint, w, h, n, amount, sway) {
    const { own, place, across, along, threads, braid, parts } = lines[which]
    threads.visible = braid.visible = amount > 0.004 && curve.length > 1
    if (!braid.visible) return
    own.tone.value.set(...rgb(tint))
    own.amount.value = amount
    own.wide.value = clamp(w * 0.017, 9, 24)
    own.sway.value = sway
    own.knots.value = n
    for (let i = 0; i < curve.length; i++) {
      const a = curve[Math.max(0, i - 1)],
        b = curve[Math.min(curve.length - 1, i + 1)],
        p = curve[i],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        len = Math.max(0.01, Math.hypot(dx, dy))
      for (let j = i * 2; j < i * 2 + 2; j++) {
        place.setXYZ(j, p[0] - w * 0.5, h * 0.5 - p[1], p[2])
        across.setXY(j, -dy / len, -dx / len)
        along.setXY(j, ts[i], j % 2 ? 1 : -1)
      }
    }
    place.needsUpdate = across.needsUpdate = along.needsUpdate = true
    for (const g of parts) g.setDrawRange(0, (curve.length - 1) * 6)
  }
  function size(w, h, dpr) {
    renderer.setPixelRatio(dpr)
    renderer.setSize(w, h, false)
    target.setSize(canvas.width, canvas.height)
    cover.setSize(Math.ceil(canvas.width / 4), Math.ceil(canvas.height / 4))
    U.res.value.set(canvas.width, canvas.height)
    U.pixel.value = dpr
    Object.assign(camera, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2 })
    camera.updateProjectionMatrix()
  }
  function draw(state, level = 0) {
    engineLevel(level)
    glassLevel(level)
    for (const k in state) U[k].value = state[k]
    for (const o of [glass, ribbons]) {
      o.matrixAutoUpdate = false
      o.matrix.copy(model.matrix)
      o.matrixWorldNeedsUpdate = true
    }
    // Nothing crosses when the lines are spread out, traced, or down to one family.
    const depths = (1 - ease(0, 0.6, state.open)) * (1 - state.focus) * ease(0.042, 1, Math.min(...state.keep))
    U.depths.value = depths
    if (depths > 0.004 || !ready) {
      renderer.setClearAlpha(0)
      renderer.setRenderTarget(cover)
      renderer.clear()
      renderer.render(shade, camera)
      renderer.setClearAlpha(1)
    }
    renderer.setRenderTarget(target)
    renderer.clear()
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    renderer.clear()
    renderer.render(post, camera)
    // The first picture also readies the graphics chip for a traced line. A chip finishes a program
    // only when something is really drawn with it, so this draws one triangle of no size and no light.
    if (!ready) {
      ready = true
      const was = lines.map(({ own, threads, braid, parts }) => {
        const before = [threads.visible, own.amount.value, parts[0].drawRange.count]
        if (!before[0]) {
          threads.visible = braid.visible = true
          own.amount.value = 0
          for (const g of parts) g.setDrawRange(0, 6)
        }
        return before
      })
      renderer.render(over, camera)
      lines.forEach(({ own, threads, braid, parts }, i) => {
        threads.visible = braid.visible = was[i][0]
        own.amount.value = was[i][1]
        for (const g of parts) g.setDrawRange(0, was[i][2])
      })
      return
    }
    renderer.render(over, camera)
  }
  let ready = false
  geom.strands.length = 0
  geom.panes.length = 0
  geom.points = null
  function dispose() {
    for (const s of [scene, over, post, shade])
      s.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose()
          o.material.dispose()
        }
      })
    target.dispose()
    cover.dispose()
    renderer.dispose()
    // Browsers allow only a few of these at a time, so it is let go now and not at some later cleanup.
    canvas.removeEventListener("webglcontextlost", away)
    gl.getExtension("WEBGL_lose_context")?.loseContext()
  }
  return { model, size, draw, trace, dispose }
}

// Call update from the host's existing selection, timeline and appearance handlers.
export function mountCurrent(host, options) {
  const { THREE: T, people, rootId, generations = 10, onSelect = () => {} } = options
  const family = indexFamily(people, rootId, generations)
  const { nodes, byId, positions } = family
  const reduced = matchMedia("(prefers-reduced-motion: reduce)")
  const vec = (...p) => new T.Vector3(...p)
  const create = (parent, tag, cls) => {
    const node = document.createElement(tag)
    node.className = cls
    parent.append(node)
    return node
  }
  const stage = create(host, "div", "pc-ribbon")
  const canvas = create(stage, "canvas", "pc-gl"),
    detail = create(stage, "canvas", "pc-light")
  const pins = create(stage, "div", "pc-pins"),
    tags = create(stage, "div", "pc-people"),
    peek = create(stage, "div", "pc-peek")
  canvas.setAttribute("aria-hidden", "true")
  detail.setAttribute("role", "img")
  detail.setAttribute(
    "aria-label",
    "Family lines from " + byId[1].name + ". Select a name to open that person. Drag to turn the tree.",
  )
  peek.hidden = true
  const g = detail.getContext("2d")
  const geom = createPaths(family),
    engine = makeGlass(canvas, geom, T, options.onLost),
    model = engine.model
  const state = {
    selectedId: null,
    year: null,
    separated: false,
    trace: false,
    branch: null,
    labelCount: 15,
    dates: true,
    light: false,
    brightness: 1,
    glass: 1,
    motion: true,
    showYear: false,
    preferredIds: [],
    link: null, // [child, parent]: a tie to point out for a moment
  }
  const view = { id: 1, year: 10000, yaw: 0, pitch: 0, zoom: 1, open: 0, focus: 0, travel: 1, swap: 1, pan: 1, reach: 0, x: 0, y: 0, fw: 0, fh: 0, fx: 0, fy: 0, slim: 0 }
  // fw and fh: the size the picture is fitted to. fx and fy: how far its middle is from the middle of
  // the frame. slim: a traced line runs upward, as it does in a narrow frame, and not across.
  // When a profile opens the frame changes at once, and the picture follows.
  const fitted = () => ({ fw: w, fh: h, fx: 0, fy: 0, slim: +(w < 565) })
  const colorOf = (v) => (v.d < 2 ? "#dbe8ff" : geom.bcolor[v.b])
  let w = 0,
    h = 0,
    thin = false,
    dpr = 1,
    visible = false,
    seen = true,
    dead = false
  let raf = 0,
    drag = null,
    tween = null,
    spin = null,
    covered = false // an open record lies over the whole picture
  // Phones get every second step of the mesh. The choice holds while the page is open, since a change
  // of detail would show.
  const detailLevel = coarse.matches && Math.min(screen.width, screen.height) < 565 ? 1 : 0
  const time = clock()
  let held = false, // a passage is bringing the person's line in, so it is left out until it lands
    traced = null, // the line as last drawn
    leftLine = null // { id, power }: the line that is giving way to the present one
  // What eases by itself toward what was chosen, so that no choice shows as a jump: the year up to
  // which the strands are lit, how much of each family is shown, and whose line is traced.
  const lit = { year: 1e4, keep: [1, 1, 1, 1], mine: [0, 0, 0, 0] }
  let easing = false
  let hinted = null,
    aim = { zoom: 1, pitch: 0, yaw: 0, x: 0, y: 0 }, // x and y: how far fingers moved the picture, in points
    selectedSlot
  // The camera's own values. A touch stops these at once; a layout change carries on underneath.
  const COAST = 210 // milliseconds: how slowly a released turn fades
  const cameraKeys = ["zoom", "yaw", "pitch", "pan", "x", "y"],
    HOME = { zoom: 1, yaw: 0, pitch: 0, x: 0, y: 0 },
    zooms = { least: 0.78, most: matchMedia("(pointer: coarse)").matches ? 3.6 : 2.8 },
    limit = { yaw: 1.08, pitch: 1.3 },
    speed = { zoom: 0, yaw: 0, pitch: 0 }
  // Turning meets growing resistance near its limit instead of a wall. pulled() undoes eased().
  const eased = (x, top) => {
    const free = top * 0.72,
      a = Math.abs(x)
    return a <= free ? x : Math.sign(x) * (free + (top - free) * (1 - Math.exp((free - a) / (top - free))))
  }
  const pulled = (x, top) => {
    const free = top * 0.72,
      a = Math.min(Math.abs(x), top * 0.999)
    return a <= free ? x : Math.sign(x) * (free - (top - free) * Math.log(1 - (a - free) / (top - free)))
  }
  // The point the camera closes in on, woven and spread out. It moves from one person to the next.
  const spotOf = (id) => [geom.at(byId[id], 0), geom.at(byId[id], 1)]
  let leaving = spotOf(1),
    arriving = leaving
  const centre = (i) => mix3(leaving[i], arriving[i], view.pan)
  const names = mountNames(family, geom.at, geom.bcolor, { pins, tags }, { goal: atGoal, moving: () => !!(tween || spin || drag?.moved), pick: (id) => activate(id), apart: options.nameApart || (() => new Map()) })
  const project = (p) => {
    const q = vec(...p).applyMatrix4(model.matrixWorld)
    return [w * 0.5 + q.x, h * 0.5 - q.y, q.z]
  }
  const wanted = (n) =>
    state.branch == null || n.d === 0 || n.b === state.branch || (n.d === 1 && n.b >> 1 === state.branch >> 1)
  const shown = (n) => n.birth <= view.year && wanted(n)
  function updateMatrix() {
    const f = view.focus,
      sc = lerp(view.zoom, 0.977, f)
    const sx = view.fw / 1024,
      sy = view.fh / 461
    model.rotation.set(view.pitch * (1 - f), view.yaw * (1 - f), 0, "YXZ")
    model.scale.set(sx * sc, sy * sc, Math.min(sx, sy) * sc)
    const [dx, dy] = toward(view.zoom)
    model.position.set(view.fx + (dx + view.x) * (1 - f), -view.fy - 0.005 * view.fh - (dy + view.y) * (1 - f), 0)
    model.updateMatrixWorld(true)
  }
  // Closing in brings the chosen person toward the middle: how far, in points, at this zoom.
  function toward(zoom) {
    if (zoom <= 1.001) return [0, 0]
    const sx = view.fw / 1024,
      sy = view.fh / 461,
      q = vec(...mix3(centre(0), centre(1), view.open))
        .multiply(vec(sx, sy, Math.min(sx, sy)))
        .applyQuaternion(model.quaternion),
      k = zoom - 1 / zoom
    return [-k * q.x, k * q.y]
  }
  // The view in which what lay at a now lies at b, at another zoom. Points count from the top left.
  function about(from, zoom, a, b = a) {
    zoom = clamp(zoom, zooms.least, zooms.most)
    const f = zoom / from.zoom,
      was = toward(from.zoom),
      will = toward(zoom),
      free = 0.5 * Math.max(0.12, zoom - 0.62)
    const along = (i, size) => {
      const c = size / 2,
        moved = b[i] - c - f * (a[i] - c - was[i] - (i ? from.y : from.x))
      return clamp(moved, -free * size, free * size) - will[i]
    }
    return { zoom, x: along(0, w), y: along(1, h) }
  }
  let stale = false // something changed that the picture does not show yet
  // Draws in the next frame. However many things change before it, the picture is drawn once.
  function refresh() {
    stale = true
    queue()
  }
  // drift: only the light in the strands moved since the last picture, so the names and their lines
  // stay as they are. The mesh is the same whether things move or rest: a change of detail shows.
  const picture = { open: 0, year: 0, tick: 0, focus: 0, zoom: 1, power: 1, shine: 1, travel: 1, skirt: 12, keep: lit.keep, mine: lit.mine }
  function render(drift = false) {
    if (!visible || dead) return
    stale = false
    if (!drift || !engine.draw) {
      updateMatrix()
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, h)
      if (!engine.draw) fallback()
      annotate()
    }
    if (!engine.draw) return
    const p = picture
    p.open = view.open
    p.year = lit.year
    p.tick = time.t
    p.focus = view.focus
    p.zoom = view.zoom
    p.power = state.brightness
    p.shine = state.glass
    p.travel = view.travel
    p.skirt = clamp(Math.min(view.fw / 44, view.fh / 27), 9, 22)
    engine.draw(p, detailLevel)
  }
  // No strand waits for a year after the last birth, so "every year" is not far from any other.
  const lastYear = Math.max(0, ...nodes.map((n) => n.birth)) + 4
  // Returns whether anything is still on its way.
  function settling(gap) {
    let going = false
    const part = still() ? 1 : 1 - Math.exp(-gap / 170),
      year = Math.min(view.year, lastYear)
    lit.year = Math.min(lit.year, lastYear)
    lit.year += (year - lit.year) * part
    if (Math.abs(year - lit.year) > 0.03) going = true
    else lit.year = year
    const own = byId[view.id].b
    for (let b = 0; b < 4; b++) {
      const keep = state.branch == null || state.branch === b ? 1 : 0.042,
        mine = +(own === b)
      lit.keep[b] += (keep - lit.keep[b]) * part
      lit.mine[b] += (mine - lit.mine[b]) * part
      if (Math.abs(keep - lit.keep[b]) + Math.abs(mine - lit.mine[b]) > 0.003) going = true
      else {
        lit.keep[b] = keep
        lit.mine[b] = mine
      }
    }
    return going
  }
  function pathStroke(points, color, width, alpha = 1, c = g) {
    if (points.length < 2) return
    c.save()
    c.beginPath()
    c.lineCap = c.lineJoin = "round"
    c.strokeStyle = color
    c.lineWidth = width
    c.globalAlpha = alpha
    for (const p of points) c.lineTo(p[0], p[1])
    c.stroke()
    c.restore()
  }
  function glow(x, y, r, color, alpha) {
    const a = g.createRadialGradient(x, y, 0, x, y, r)
    a.addColorStop(0, color)
    a.addColorStop(1, color + "00")
    g.save()
    g.globalAlpha = alpha
    g.fillStyle = a
    g.fillRect(x - r, y - r, 2 * r, 2 * r)
    g.restore()
  }
  function fallback() {
    g.save()
    g.globalCompositeOperation = "lighter"
    const { p, flat, year } = geom.points
    for (const { b, from, size, weight } of geom.strands) {
      if (state.branch != null && state.branch !== b) continue
      const points = []
      for (let i = from; i < from + size; i++) if (year[i] <= view.year) points.push(project(mix3(p.subarray(i * 3, i * 3 + 3), flat.subarray(i * 3, i * 3 + 3), view.open)))
      const k = 0.21 * weight * (1 - 0.8 * view.focus)
      pathStroke(points, geom.bcolor[b], 1.05, k)
      pathStroke(points, geom.bcolor[b], 5, 0.07 * k)
    }
    g.restore()
  }
  // The focus rail lifts from the projected 3D path and unfurls into reading order.
  function lifted(i, n) {
    const t = i / Math.max(n - 1, 1),
      { fw, fh } = view,
      left = (w - fw) / 2 + view.fx,
      top = (h - fh) / 2 + view.fy
    // Upward, far enough in for the first and last name to stay clear of the soft edges.
    const x = lerp(left + fw * (0.078 + 0.844 * t), left + fw * (0.5 + 0.095 * Math.sin(2 * PI * t + 0.4)), view.slim),
      y = lerp(top + fh * (0.53 + 0.195 * Math.sin(2.42 * PI * t - 0.68)), top + lerp(fh - Math.min(40, fh * 0.11), Math.min(40, fh * 0.11), t), view.slim)
    return [x, y, 300]
  }
  // A point along a line whose people stand at the knots. A traced line with only a few people on it
  // follows the same curve as a long one, instead of running straight from one to the next.
  function onLine(knots, d, length) {
    const p = geom.sample(knots, d),
      n = knots.length
    if (n > 6 || !view.focus) return p
    const q = lifted(d, length)
    return [lerp(p[0], q[0], view.focus), lerp(p[1], q[1], view.focus), p[2]]
  }
  // The braid narrows at each person. Where people are far apart it narrows between them too.
  const turns = (n) => Math.max(1, Math.ceil(6 / Math.max(1, n)))
  const NONE = []
  // which: 0 the present line, 1 the one that is giving way to it. power: how much of it is there.
  function highlight(which, knots, route, power, length) {
    if (!which) traced = null
    if (knots.length < 2 || power < 0.004) return engine.trace?.(which, NONE, NONE, null, w, h, 0, 0, 0)
    const focus = view.focus,
      base = byId[route.at(-1)]
    const tint = colorOf(base)
    const more = turns(knots.length - 1),
      freq = Math.min(thin ? 24 * more : 36 * more, Math.floor(396 / (knots.length - 1)))
    const curve = [],
      segment = [],
      ahead = [] // the part of the line that is not born yet in the chosen year
    for (let k = 0; k < knots.length - 1; k++) {
      for (let j = 0; j < freq; j++) {
        const d = k + j / freq,
          a = byId[route[k]],
          b = byId[route[k + 1]]
        const p = onLine(knots, d, length)
        const u = d / (knots.length - 1)
        if (view.year >= lerp(a.birth, b.birth, j / freq)) {
          curve.push(p)
          segment.push(u)
        } else if (!curve.length) ahead.push(p)
      }
    }
    if (base.birth <= view.year) {
      curve.push(knots.at(-1))
      segment.push(1)
    }
    if (curve.length && ahead.length) ahead.push(curve[0])
    if (!which) traced = focus > 0.5 ? [...ahead, ...curve] : curve
    engine.trace?.(which, held ? NONE : curve, segment, tint, w, h, (knots.length - 1) * more, focus * power, thin ? 10 : 18)
    if (held) return
    g.save()
    g.globalCompositeOperation = "lighter"
    if (focus > 0) {
      pathStroke(ahead, tint, 5, 0.09 * focus * power)
      pathStroke(ahead, tint, 1.3, 0.5 * focus * power)
    }
    if (curve.length < 2) return g.restore()
    const a = lerp(0.48, 1, focus) * power
    for (const [width, weight] of [
      [28, 0.048],
      [13, 0.086],
      [6, 0.19],
      [2.7, 0.31],
    ])
      pathStroke(curve, tint, width, a * weight)
    pathStroke(curve, "#fffdfd", 0.95 + focus * 0.78, 0.89 * a)
    if (!which && view.travel < 1) {
      // The light that runs along the line comes up at its start and dies away at its end.
      const d = view.travel * (curve.length - 1),
        i = Math.min(curve.length - 2, Math.floor(d)),
        x = lerp(curve[i][0], curve[i + 1][0], d - i),
        y = lerp(curve[i][1], curve[i + 1][1], d - i),
        there = ease(0, 0.12, view.travel) * ease(0, 0.12, 1 - view.travel)
      glow(x, y, 25, tint, 0.9 * there)
      glow(x, y, 7, "#ffffff", there)
    }
    g.restore()
  }
  // The slots of the tie being pointed out, on the selected person's own line if they are there.
  let tied = null
  function linkSlots() {
    const [child, parent] = state.link
    const pairs = (positions.get(parent) || []).filter((q) => byId[q.id >> 1]?.key === child).map((q) => [q.id >> 1, q.id])
    const own = lineToRoot(view.id)
    return pairs.find((p) => own.includes(p[1])) || pairs.find((p) => p[0] === view.id) || pairs[0] || null
  }
  // Points along that tie, from child to parent, as last drawn.
  function thread() {
    if (!tied || !here.line) return null
    const at = here.line.indexOf(tied[1]),
      knots = (at > 0 ? here.line : [tied[0] >> 1 || 1, ...tied]).map((id) => names.spot(id, here)),
      from = (at > 0 ? at : 2) - 1
    return Array.from({ length: 25 }, (_, i) => (i === 24 ? knots[from + 1] : onLine(knots, from + i / 24, here.length)))
  }
  // What the names need to know about a frame. One copy is kept for now, one for where a move will end.
  const here = {},
    there = {}
  function scene(s) {
    s.e = model.matrixWorld.elements
    s.open = view.open
    s.focus = view.focus
    s.zoom = view.zoom
    s.year = view.year
    s.w = w
    s.h = h
    s.id = view.id
    s.line = lineToRoot(view.id).reverse()
    s.length = s.line.length
    s.link = tied
    // A traced line that stops at the child makes room for the parent, and closes up again after.
    if (tied && tied[0] === view.id && view.reach > 0) {
      s.length += view.reach
      s.line.push(tied[1])
    }
    s.lifted = lifted
    s.wanted = wanted
    s.selected = state.selectedId
    s.trace = state.trace
    s.separated = state.separated
    s.branch = state.branch
    s.count = state.labelCount
    s.dates = state.dates
    s.showYear = state.showYear
    s.rating = hinted
    s.grouped = !!options.grouped
    s.size = clamp(w * 0.0132, 12, 18)
    s.still = reduced.matches || !state.motion
    s.move = tween
    s.home = [aim, tween ? aim : view].every((v) => Math.abs(v.zoom - 1) < 0.01 && Math.abs(v.yaw) + Math.abs(v.pitch) < 0.01 && Math.abs(v.x) + Math.abs(v.y) < 1)
    return s
  }
  function atGoal(read) {
    if (!tween) return read(scene(there))
    const now = { ...view }
    Object.assign(view, tween.to)
    updateMatrix()
    read(scene(there))
    Object.assign(view, now)
    updateMatrix()
  }
  let lettering = 0
  function annotate() {
    const s = scene(here)
    if (lettering !== s.size) tags.style.setProperty("--fs", (lettering = s.size) + "px")
    const swap = ease(0, 0.62, view.swap),
      gone = swap < 1 && leftLine
    if (view.focus > 0 || (s.line.length > 1 && wanted(byId[view.id])))
      highlight(
        0,
        s.line.map((id) => names.spot(id, s)),
        s.line,
        gone ? swap : 1,
        s.length,
      )
    else highlight(0, NONE, NONE, 0)
    if (gone) {
      const old = Object.assign({}, s, { line: lineToRoot(gone.id).reverse() })
      old.length = old.line.length
      highlight(
        1,
        old.line.map((id) => names.spot(id, old)),
        old.line,
        gone.power * (1 - swap),
        old.length,
      )
    } else highlight(1, NONE, NONE, 0)
    if (view.open > 0.6 && view.focus < 0.55 && w > 620) {
      g.save()
      g.globalAlpha = ease(0.6, 1, view.open) * 0.68
      g.fillStyle = "#c5ccdf"
      for (let i = 0; i <= family.depth; i++) {
        const x = project([-450 + (892 * i) / Math.max(1, family.depth), 0, 0])[0]
        if (x >= 16 && x <= w - 16) g.fillText(i === 0 ? "ROOT" : options.skip == null ? "" : "G" + (i + 1 + options.skip), x, 16)
      }
      g.restore()
    }
    names.follow(s)
    const away = !s.home && !state.trace
    if (away !== strayed) options.onMoved?.((strayed = away))
  }
  let strayed = false // the visitor has moved the picture from its first place

  function queue() {
    if (visible && !dead && seen && !covered && !raf && !document.hidden) raf = requestAnimationFrame(frame)
  }
  const still = () => reduced.matches || !state.motion
  function frame(t) {
    raf = 0
    if (!visible || !seen || covered || dead || document.hidden) return
    // The light inside the strands never stands still while the tree is on screen, unless motion is
    // turned off. At rest the clock keeps its pictures evenly apart.
    const drifting = !still()
    if (!tween && !spin && !stale && !easing && !time.due(t)) return drifting ? queue() : undefined
    const gap = time.beat(t, !drifting)
    easing = settling(gap)
    const before = { zoom: view.zoom, yaw: view.yaw, pitch: view.pitch }
    const moved = tween || spin
    if (tween) {
      const a = tween,
        u = still() ? 1 : clamp((t - a.start) / a.ms, 0, 1),
        frac = u * u * (3 - 2 * u),
        carry = u * (1 - u) * (1 - u)
      for (const k of Object.keys(a.to)) view[k] = lerp(a.from[k], a.to[k], frac) + (a.push[k] || 0) * carry
      if (u === 1) tween = null
      if (!tween && !state.link) tied = null
    } else if (spin) {
      // After the hand lets go, the turn runs on a little and slows to rest.
      const run = 1 - Math.exp(-gap / COAST)
      spin.yaw += spin.left.yaw * run
      spin.pitch += spin.left.pitch * run
      spin.left.yaw *= 1 - run
      spin.left.pitch *= 1 - run
      aim.yaw = view.yaw = eased(spin.yaw, limit.yaw)
      aim.pitch = view.pitch = eased(spin.pitch, limit.pitch)
      if (Math.abs(spin.left.yaw) + Math.abs(spin.left.pitch) < 0.0006) spin = null
    }
    if (gap > 0) for (const k in speed) speed[k] = (view[k] - before[k]) / gap
    render(!stale && !moved)
    if (tween || spin || drifting || easing) queue()
  }
  // Every glide begins at the speed the picture already has, so a second press never jolts the first.
  function animate(ms) {
    spin = null
    const to = { ...aim, ...fitted(), focus: +(!!state.trace && view.id > 1), open: +state.separated, travel: 1, swap: 1, pan: 1, reach: +!!state.link }
    if (ms <= 0 || still() || !visible) {
      tween = null
      speed.zoom = speed.yaw = speed.pitch = 0
      Object.assign(view, to)
      if (!state.link) tied = null
      easing = settling(1e6)
      render()
      return
    }
    const push = {}
    if (raf)
      for (const k in speed) {
        const way = to[k] - view[k],
          room = Math.abs(way)
        push[k] = Math.sign(way || 1) * clamp(speed[k] * ms * Math.sign(way || 1), -room, 3 * room)
      }
    tween = { to, push, from: { ...view }, ms, start: performance.now() }
    queue()
  }
  // A hand on the picture stops the camera where it is. Returns where it was going.
  function hold() {
    spin = null
    if (!tween || !("yaw" in tween.to)) return null
    for (const k of cameraKeys) delete tween.to[k]
    const goal = aim
    aim = { zoom: view.zoom, yaw: view.yaw, pitch: view.pitch, x: view.x, y: view.y }
    speed.zoom = speed.yaw = speed.pitch = 0
    return goal
  }
  function update(patch, ms = 760) {
    if (dead) return
    const previous = { ...state }
    Object.assign(state, patch)
    if ("preferredIds" in patch)
      hinted = state.preferredIds.flatMap((id) => positions.get(id)?.map((n) => n.id) || [])
    const slots = positions.get(state.selectedId) || []
    if ("selectedSlot" in patch) selectedSlot = patch.selectedSlot
    if (state.selectedId !== previous.selectedId && !("selectedSlot" in patch)) selectedSlot = null
    const chosen = slots.find((q) => q.id === selectedSlot && wanted(q)) || slots.find(wanted) || slots[0]
    const was = view.id,
      change = was !== (chosen?.id ?? 1)
    if (change) {
      leaving = [centre(0), centre(1)]
      arriving = spotOf(chosen?.id ?? 1)
      view.pan = 0
    }
    view.id = chosen?.id ?? 1
    view.year = Number.isFinite(state.year) ? state.year : 10000
    stage.classList.toggle("pc-day", !!state.light)
    if (previous.motion && !state.motion && (tween || spin)) animate(0)
    if (
      change ||
      previous.trace !== state.trace ||
      previous.separated !== state.separated ||
      previous.branch !== state.branch
    ) {
      // Someone else's line takes over from the old one, which is still there for a moment.
      if (change) {
        leftLine = { id: was, power: ease(0, 0.62, view.swap) }
        view.swap = 0
      }
      aim = { ...HOME }
      // A light that is already on its way goes on.
      if (view.travel === 1) view.travel = 0
      if (state.link) tied = linkSlots()
      animate(ms)
    } else if (previous.link !== state.link) {
      // The camera stays where it is. The parent leaves the line only once it has closed up.
      if (state.link) tied = linkSlots()
      animate(ms)
    } else refresh()
  }
  function resetCamera(ms = 420) {
    aim = { ...HOME }
    animate(ms)
  }
  function zoom(factor) {
    if (!Number.isFinite(factor) || factor <= 0) return
    aim.zoom = clamp(aim.zoom * factor, zooms.least, zooms.most)
    animate(360)
  }
  // Arrow keys turn the tree by a step, as a short drag would.
  function turn(yaw, pitch) {
    if (state.trace) return
    aim.yaw = clamp(aim.yaw + yaw, -limit.yaw, limit.yaw)
    aim.pitch = clamp(aim.pitch + pitch, -limit.pitch, limit.pitch)
    animate(260)
  }
  function pick(e) {
    box = stage.getBoundingClientRect()
    const x = e.clientX - box.left,
      y = e.clientY - box.top
    return { id: names.near(x, y, 17), x, y }
  }
  function activate(id) {
    peek.hidden = true
    onSelect(byId[id].key, id)
  }
  // A drag may begin on a name. Its click still counts when the finger has not moved.
  // Two fingers zoom.
  const fingers = new Map()
  let quiet = 0,
    box = null, // where the picture stands on the page, read once for each touch
    tapped = null, // the last tap on open ground: a second one soon after closes in there
    tapTimer = 0
  const spread = () => {
    const [a, b] = [...fingers.values()]
    return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y))
  }
  // The point between two fingers, from the picture's top left.
  const between = () => {
    const [a, b] = [...fingers.values()]
    return [(a.x + b.x) / 2 - box.left, (a.y + b.y) / 2 - box.top]
  }
  stage.addEventListener(
    "click",
    (e) => {
      if (performance.now() < quiet) e.stopPropagation()
    },
    true,
  )
  stage.onpointerdown = (e) => {
    if (e.button !== 0) return
    if (!fingers.size) box = stage.getBoundingClientRect()
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    peek.hidden = true
    const goal = hold()
    if (fingers.size === 2) {
      drag = { pinch: spread(), from: { zoom: view.zoom, x: view.x, y: view.y }, mid: between(), moved: true }
      for (const id of fingers.keys()) stage.setPointerCapture(id)
      return
    }
    if (fingers.size > 2) return
    drag = grip(e.clientX, e.clientY)
    drag.label = !!e.target.closest("button")
    drag.goal = goal
  }
  const grip = (x, y) => ({ x, y, yaw: pulled(view.yaw, limit.yaw), pitch: pulled(view.pitch, limit.pitch), moved: false, trail: [] })
  stage.onpointermove = (e) => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (drag?.pinch) {
      if (fingers.size < 2 || state.trace) return
      // The picture stays between the fingers, wherever they are and wherever they go.
      const to = about(drag.from, (drag.from.zoom * spread()) / drag.pinch, drag.mid, between())
      Object.assign(view, to)
      Object.assign(aim, to)
      refresh()
      return
    }
    if (drag) {
      let dx = e.clientX - drag.x,
        dy = e.clientY - drag.y
      if (!drag.moved) {
        const slack = drag.label ? 9 : 5,
          far = Math.hypot(dx, dy)
        if (far < slack) return
        // The slack before a drag begins is not part of the turn, so nothing jumps.
        drag.x += (dx * slack) / far
        drag.y += (dy * slack) / far
        dx = e.clientX - drag.x
        dy = e.clientY - drag.y
        stage.setPointerCapture(e.pointerId)
        drag.moved = true
      }
      if (state.trace) return
      const yaw = drag.yaw + (dx / w) * 2.65,
        pitch = drag.pitch + (dy / h) * 3.2
      drag.trail.push([e.timeStamp, yaw, pitch])
      if (drag.trail.length > 8) drag.trail.shift()
      aim.yaw = view.yaw = eased(yaw, limit.yaw)
      aim.pitch = view.pitch = eased(pitch, limit.pitch)
      aim.zoom = view.zoom
      refresh()
      return
    }
    if (e.pointerType !== "mouse") return
    if (e.target.closest("button")) {
      peek.hidden = true
      return
    }
    const { id, x, y } = pick(e)
    stage.style.cursor = id ? "pointer" : state.trace ? "default" : "grab"
    peek.hidden = !id || names.has(id)
    if (!peek.hidden) {
      const v = byId[id]
      peek.textContent = v.name + (v.years ? " · " + v.years : "")
      peek.style.left = clamp(x + 10, 4, w - peek.offsetWidth - 6) + "px"
      peek.style.top = clamp(y - 34, 0, h - 33) + "px"
    }
  }
  stage.onpointerup = (e) => {
    fingers.delete(e.pointerId)
    if (!drag) return
    const { moved, label, goal } = drag
    if (moved) quiet = performance.now() + 60
    if (fingers.size) {
      // One finger of a pinch has lifted. The other goes on turning the tree.
      const [f] = fingers.values()
      if (fingers.size === 1) drag = { ...grip(f.x, f.y), moved: true }
      return
    }
    if (moved && drag.trail && !still() && !state.trace) release(drag.trail, e.timeStamp)
    drag = null
    // Smaller than the whole, or the whole pushed aside: it settles back.
    if (moved && !state.trace && view.zoom < 1.03 && (view.zoom < 0.99 || view.x || view.y)) {
      Object.assign(aim, { zoom: 1, x: 0, y: 0 })
      animate(320)
    }
    // A tap that turned nothing lets an interrupted move finish.
    if (!moved && goal) {
      aim = goal
      animate(420)
    }
    if (!moved && !label) {
      const { id, x, y } = pick(e)
      if (id) return activate(id)
      if (e.pointerType === "mouse") return options.onBackground?.()
      clearTimeout(tapTimer)
      if (tapped && e.timeStamp - tapped.at < 330 && Math.hypot(x - tapped.x, y - tapped.y) < 34) {
        tapped = null
        if (!state.trace) closeIn(x, y)
      } else {
        tapped = { at: e.timeStamp, x, y }
        tapTimer = setTimeout(() => !dead && options.onBackground?.(), 300)
      }
    }
  }
  // A double tap comes closer to that place, and once close goes back to the whole tree.
  function closeIn(x, y) {
    if (view.zoom > 1.9) return resetCamera(420)
    Object.assign(aim, about(view, Math.max(2, view.zoom * 1.7), [x, y]))
    animate(380)
  }
  // Two fingers on a trackpad, or a wheel.
  const wheeled = zoomPad(stage, {
    busy: () => fingers.size > 0,
    zoom(factor, x, y) {
      if (state.trace) return
      hold()
      const to = about(view, view.zoom * factor, [x, y])
      if (to.zoom <= 1) to.x = to.y = 0
      Object.assign(view, to)
      Object.assign(aim, to)
      refresh()
    },
  })
  // Only the last tenth of a second counts: a hand that stopped before letting go leaves no turn behind.
  function release(trail, now) {
    const end = trail.at(-1),
      start = trail.find((q) => now - q[0] < 100)
    if (!start || now - end[0] > 60 || end[0] - start[0] < 8) return
    const rate = (i) => clamp((end[i] - start[i]) / (end[0] - start[0]), -0.0024, 0.0024)
    const left = { yaw: rate(1) * COAST, pitch: rate(2) * COAST }
    if (Math.abs(left.yaw) + Math.abs(left.pitch) < 0.012) return
    spin = { yaw: end[1], pitch: end[2], left }
    queue()
  }
  stage.onpointercancel = (e) => {
    fingers.delete(e.pointerId)
    if (!fingers.size) drag = null
  }
  stage.onpointerleave = () => {
    peek.hidden = true
  }
  let sized = "",
    stood = null // where the frame stood on the page when it was last measured
  function resize() {
    const same = visible && w === stage.clientWidth && h === stage.clientHeight && dpr === sharpness(w, h)
    if (same) return
    const back = !visible
    visible = !!(stage.clientWidth && stage.clientHeight)
    if (!visible) {
      cancelAnimationFrame(raf)
      raf = 0
      return
    }
    const was = stood
    w = stage.clientWidth
    h = stage.clientHeight
    stood = stage.getBoundingClientRect()
    if (back || still() || !was) Object.assign(view, fitted())
    else {
      // The picture stays where it stood on the page, and moves from there to its new place.
      view.fx += was.left + was.width / 2 - stood.left - stood.width / 2
      view.fy += was.top + was.height / 2 - stood.top - stood.height / 2
      const done = tween ? clamp((performance.now() - tween.start) / tween.ms, 0, 1) : 1,
        part = done * done * (3 - 2 * done)
      if (part < 0.6)
        // A move that has only begun takes this along.
        for (const [k, to] of Object.entries(fitted())) {
          tween.to[k] = to
          tween.from[k] = (view[k] - to * part) / (1 - part)
        }
      else animate(420)
    }
    thin = w < 565
    dpr = sharpness(w, h)
    // Coming back to a view of the same size keeps the drawing surfaces it had.
    if (sized !== w + "x" + h + "x" + dpr) {
      sized = w + "x" + h + "x" + dpr
      detail.width = w * dpr
      detail.height = h * dpr
      // Setting a font on a canvas makes the browser work out the page's styles, so it is done once.
      g.font = "11px Menlo, monospace"
      g.textAlign = "center"
      engine.size?.(w, h, dpr)
    }
    if (back) easing = settling(1e6)
    render()
    queue()
  }
  const resizer = new ResizeObserver(resize)
  const observer = new IntersectionObserver((items) => {
    if (!items.length) return
    seen = items[0].isIntersecting
    if (seen) queue()
  })
  const resume = () => {
    if (!document.hidden) queue()
  }
  document.addEventListener("visibilitychange", resume)
  observer.observe(stage)
  resizer.observe(stage)
  update(options.initial || {}, 0)
  resize()
  function destroy() {
    if (dead) return
    dead = true
    cancelAnimationFrame(raf)
    resizer.disconnect()
    observer.disconnect()
    document.removeEventListener("visibilitychange", resume)
    clearTimeout(tapTimer)
    wheeled()
    engine.dispose?.()
    freed(detail)
    stage.remove()
    names.destroy()
  }
  const where = () => ({ ...aim })
  function place(spot) {
    aim = { ...HOME, ...spot }
    animate(0)
  }
  // Out of sight for a while: the drawing surfaces are given back, and made again on return.
  function rest() {
    if (visible || dead || !sized) return
    sized = ""
    engine.size?.(1, 1, 1)
    freed(detail)
  }
  // What a passage follows from here, or to here. See src/passage.js.
  function carry(coming) {
    if (coming) {
      held = true
      easing = settling(1e6)
      if (visible) render()
      else resize()
      names.settle()
    } else {
      // The picture being left stands still while it fades.
      if (tween) Object.assign(view, tween.to)
      tween = spin = null
      cancelAnimationFrame(raf)
      raf = 0
    }
    if (!visible) return null
    const box = stage.getBoundingClientRect(),
      person = byId[view.id]
    return {
      id: person.key,
      line: traced?.length > 1 ? traced.map((p) => [box.left + p[0], box.top + p[1]]) : null,
      name: tags.querySelector(".pc-person.chosen:not(.off)"),
      land() {
        held = false
        render()
        queue()
      },
    }
  }
  // Nothing is drawn behind an open record.
  function cover(on) {
    covered = on
    if (!on) queue()
  }
  return { update, zoom, turn, resetCamera, where, place, thread, carry, cover, rest, destroy }
}
