// What a family chooses for its own tree, from content/settings.json, and what stands in for
// anything it leaves out. Nothing else in the code knows a family's name, colors or country.
import chosen from "../content/settings.json"

// The four grandparent lines. A line may set a name (else the grandparent's surname) and a color.
export const lineNames = [0, 1, 2, 3].map((i) => chosen.lines?.[i]?.name || "")

// Whether a first visit is asked who is looking. Without the question it is the person the tree starts
// from, and anyone else says so in the view settings.
export const asksWho = chosen.ask !== false

// The country the later generations live in, and the words for journeys inside it and elsewhere.
// box is [west, south, east, north] in degrees.
// view is where the map stands for journeys inside it: its middle, and how much of the globe it spans.
export const home = {
  inside: "In America",
  outside: "In Europe",
  before: "Before America",
  box: [-180, -60, -30, 85],
  view: { lon: -81, lat: 37, span: 0.42 },
  ...chosen.home,
}
export const atHome = ([lon, lat]) => lon >= home.box[0] && lat >= home.box[1] && lon < home.box[2] && lat <= home.box[3]
// Where the globe first stands: over the ocean between the old homes and the new.
export const globeStart = { lon: -38, lat: 14, ...chosen.globe }

// The group offered to somebody who has not met the groups yet. Without one, the app picks.
export const offeredGroup = chosen.offer || ""

// ---------- color
// Each line has one color and a few tones of it. The four that come with the design were mixed by
// eye. Any other color gets the same steps of lightness and strength, worked out in OKLCH.
//   base  dots, labels and buttons on the dark page    day     the same on the light page
//   weave [deep, middle, pale] along a strand          fan     [deep, light] across a cell of glass
//   name  the plate behind a chosen name in Fan        thread  a life on Timeline
const MIXED = [
  { base: "#65acff", day: "#1757c4", weave: ["#2140fc", "#2994ff", "#b1e4ff"], fan: ["#2f74ff", "#3cc8ff"], name: "#3f8cff", thread: "#2675ff" },
  { base: "#50ebc2", day: "#00765d", weave: ["#008da1", "#19ffb3", "#9affec"], fan: ["#0fc795", "#7df0b0"], name: "#16d6a0", thread: "#16d89c" },
  { base: "#ff6789", day: "#bf1646", weave: ["#ff2442", "#ff3586", "#ffd4d5"], fan: ["#ff3f6b", "#ff8d74"], name: "#ff5a78", thread: "#ff356b" },
  { base: "#ffbb53", day: "#ab5005", weave: ["#ff581b", "#ffbb27", "#ffec94"], fan: ["#ff9d1c", "#ffdb52"], name: "#ffb52e", thread: "#fe971d" },
]
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const toScreen = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
function oklch(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return { c: Math.hypot(A, B), h: Math.atan2(B, A) }
}
// The strongest color of this lightness and hue that a screen can show, up to the strength asked for.
function hexOf(L, C, h) {
  for (; ; C -= 0.004) {
    const A = C * Math.cos(h),
      B = C * Math.sin(h)
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3,
      m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3,
      s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ]
    if (C <= 0 || rgb.every((v) => v > -0.002 && v < 1.002))
      return "#" + rgb.map((v) => Math.round(255 * toScreen(Math.min(1, Math.max(0, v)))).toString(16).padStart(2, "0")).join("")
  }
}
export function tonesOf(color) {
  const own = MIXED.find((t) => t.base === color.toLowerCase())
  if (own) return own
  const { c, h } = oklch(color),
    k = Math.min(1, c / 0.13)
  const at = (L, C) => hexOf(L, C * k, h)
  return { base: at(0.75, 0.16), day: at(0.47, 0.17), weave: [at(0.55, 0.28), at(0.72, 0.2), at(0.91, 0.07)], fan: [at(0.63, 0.22), at(0.8, 0.14)], name: at(0.69, 0.19), thread: at(0.64, 0.22) }
}
export const tones = MIXED.map((own, i) => (chosen.lines?.[i]?.color ? tonesOf(chosen.lines[i].color) : own))
export const branchColors = tones.map((t) => t.base)
// The styles name the lines by number: var(--line-0) and var(--line-0-day).
export function paintLines(node) {
  tones.forEach((t, i) => {
    node.style.setProperty("--line-" + i, t.base)
    node.style.setProperty("--line-" + i + "-day", t.day)
  })
}
