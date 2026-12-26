// npm run check | build | start | new | format. The family is family/ if there is one, else demo/.
// Another folder: npm run build -- path/to/folder
import { spawnSync } from "node:child_process"
import { cpSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { dirname, extname, join, normalize, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { checkFamily } from "./check.mjs"
import { writeFormat } from "./format.mjs"
import { loadFamily, Unreadable } from "./load.mjs"
import { makeData } from "./make.mjs"

const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  app = join(root, "app"),
  [command, given] = process.argv.slice(2),
  folder = given ? resolve(given) : existsSync(join(root, "family", "settings.json")) ? join(root, "family") : join(root, "demo"),
  here = (p) => relative(process.cwd(), p) || "."
const STRANDS = "M2 5C16 5 23 25 37 25M2 25C16 25 23 5 37 5M2 12C16 12 23 18 37 18M2 18C16 18 23 12 37 12"
const write = (path, o) => (mkdirSync(dirname(path), { recursive: true }), writeFileSync(path, typeof o === "string" ? o : JSON.stringify(o, null, 1) + "\n"))
const plural = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many)

function report() {
  const family = loadFamily(folder),
    found = checkFamily(family),
    errors = found.filter((f) => f.level === "error"),
    looks = found.filter((f) => f.level === "look")
  if (errors.length) console.log("To fix, " + errors.length + ":\n" + errors.map((f) => "  " + f.where + ": " + f.says).join("\n"))
  if (looks.length && (command === "check" || errors.length)) console.log("Worth a look, " + looks.length + ":\n" + looks.map((f) => "  " + f.where + ": " + f.says).join("\n"))
  if (!errors.length) console.log(here(folder) + ": nothing to fix" + (looks.length && command !== "check" ? ", " + plural(looks.length, "thing") + " worth a look (npm run check)" : "") + ".")
  if (errors.length) process.exit(1)
  return family
}
async function build() {
  const { data, content, pictures } = makeData(report()),
    sharp = await import("sharp").then((m) => m.default, () => null)
  // Without sharp there are no small copies, and the app is told to show the pictures themselves.
  if (!sharp) data.plain = pictures
  rmSync(join(app, "content"), { recursive: true, force: true })
  for (const [k, v] of Object.entries(content)) write(join(app, "content", k + ".json"), v)
  write(join(app, "data.json"), JSON.stringify(data))
  const img = join(app, "img"),
    dist = join(app, "dist")
  rmSync(img, { recursive: true, force: true })
  mkdirSync(join(img, "s"), { recursive: true })
  for (const f of pictures) {
    const from = join(folder, "pictures", f),
      small = join(img, "s", f.replace(/\.[a-z]+$/i, "") + ".webp")
    cpSync(from, join(img, f))
    if (sharp) await sharp(from).rotate().resize({ width: 1200, height: 860, fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toFile(small)
  }
  rmSync(dist, { recursive: true, force: true })
  mkdirSync(join(dist, "src"), { recursive: true })
  const { build } = await import("esbuild")
  await build({ absWorkingDir: app, entryPoints: ["app.js"], bundle: true, minify: true, format: "iife", target: "es2022", loader: { ".json": "json" }, outfile: "dist/app.js", logLevel: "warning" })
  for (const f of ["app.css", "base.css", "fonts", "vendor", "countries-50m.json", "states-10m.json", "data.json", "img"]) cpSync(join(app, f), join(dist, f), { recursive: true })
  for (const f of readdirSync(join(app, "src"), { recursive: true }).filter((f) => f.endsWith(".css"))) cpSync(join(app, "src", f), join(dist, "src", f), { recursive: true })
  await icons(sharp, content.settings)
  if (existsSync(join(folder, "preview.jpg"))) cpSync(join(folder, "preview.jpg"), join(dist, "preview.jpg"))
  const page = spawnSync(process.execPath, ["tools/page.mjs"], { cwd: app, stdio: "inherit" })
  if (page.status) process.exit(page.status)
  console.log("Built " + here(dist) + ": " + plural(data.count, "ancestor") + ", " + plural(data.records.length, "record") + ", " + plural(data.places.length, "place") + ", " + plural(data.groups.length, "group") + ", " + plural(pictures.length, "picture") + ".")
}
// The home-screen icon: the family's mark in the colors of its lines.
async function icons(sharp, { mark, lines = [] }) {
  const base = ["#65acff", "#50ebc2", "#ff6789", "#ffbb53"].map((c, i) => lines[i]?.color || c),
    strokes = (mark || STRANDS).split(/(?=M)/),
    draw = (size) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 60 60"><defs><radialGradient id="g"><stop stop-color="#1a1d26"/><stop offset="1" stop-color="#06070a"/></radialGradient></defs><rect width="60" height="60" fill="url(#g)"/><g transform="translate(10.5 15)" fill="none" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${strokes.map((d, i) => `<path d="${d.replace(/[^\w\s.,-]/g, "")}" stroke="${base[i % 4]}"/>`).join("")}</g></svg>`
  mkdirSync(join(app, "dist", "icons"), { recursive: true })
  for (const size of [180, 192, 512]) {
    const to = join(app, "dist", "icons", "icon-" + size + ".png")
    // Without sharp the woven strands that come with the project stand in.
    if (sharp) await sharp(Buffer.from(draw(size))).png().toFile(to)
    else cpSync(join(root, "builder", "icons", "icon-" + size + ".png"), to)
  }
}
function start() {
  const dist = join(app, "dist"),
    port = +process.env.PORT || 4321
  if (!existsSync(join(dist, "index.html"))) return console.log("Nothing is built yet. Run npm run build first."), process.exit(1)
  const type = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".txt": "text/plain" }
  createServer((q, r) => {
    let file
    try {
      file = join(dist, normalize(decodeURIComponent(q.url.split("?")[0])))
    } catch {
      file = dist
    }
    if (file.endsWith("/")) file = join(file, "index.html")
    if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) return r.writeHead(404).end("Not found")
    r.writeHead(200, { "Content-Type": type[extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache" })
    createReadStream(file).pipe(r)
  }).listen(port, "127.0.0.1", () => console.log("Open http://localhost:" + port + "   (Ctrl C to stop)"))
}
// An empty family to fill in: the smallest folder that builds.
function begin() {
  const to = given ? resolve(given) : join(root, "family")
  if (existsSync(to) && readdirSync(to).length) return console.log(here(to) + " already has something in it. Nothing was changed."), process.exit(1)
  mkdirSync(join(to, "pictures"), { recursive: true })
  write(join(to, "settings.json"), { root: "me", name: "Family", home: { inside: "In America", before: "Before America", box: [-180, -60, -30, 85], view: { lon: -81, lat: 37, span: 0.42 } } })
  const people = { me: { given: "First name", father: "father", mother: "mother", living: true }, father: { living: true, given: "Father", father: "fathers-father", mother: "fathers-mother" }, mother: { living: true, given: "Mother", father: "mothers-father", mother: "mothers-mother" } }
  for (const id of ["fathers-father", "fathers-mother", "mothers-father", "mothers-mother"]) people[id] = { dead: true, sure: "tree" }
  write(join(to, "people.json"), people)
  write(join(to, "records.json"), {})
  write(join(to, "places.json"), {})
  write(join(to, "story.json"), { chapters: [] })
  write(join(to, "events.json"), [])
  console.log("Made " + here(to) + ". Fill it in as docs/FORMAT.md describes, then npm run check.")
}
const commands = { check: report, build, start, new: begin, format: () => (write(join(root, "docs", "FORMAT.md"), writeFormat()), console.log("Wrote docs/FORMAT.md")) }
if (!commands[command]) console.log("npm run check, build, start, new or format"), process.exit(1)
try {
  await commands[command]()
} catch (e) {
  if (!(e instanceof Unreadable)) throw e
  console.log("To fix, 1:\n  " + e.message)
  process.exit(1)
}
