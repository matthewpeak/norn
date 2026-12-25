// The events of Timeline as src/data.js and src/timeline.js name them, outside the browser, as JSON.
//   node tools/timeline_events.mjs        used by tools/test-timeline.py and tools/timeline_view.py
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  dir = mkdtempSync(join(tmpdir(), "events-"))
try {
  writeFileSync(join(dir, "in.js"), `export { buildFamily, tellApart } from ${JSON.stringify(join(root, "src/data.js"))}\nexport { nameEvents, saidIn } from ${JSON.stringify(join(root, "src/timeline.js"))}`)
  execFileSync(join(root, "../node_modules/.bin/esbuild"), [join(dir, "in.js"), "--bundle", "--format=cjs", "--loader:.json=json", "--log-level=error", "--outfile=" + join(dir, "out.cjs")])
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {} })
  const { buildFamily, tellApart, nameEvents, saidIn } = createRequire(import.meta.url)(join(dir, "out.cjs")),
    model = buildFamily(JSON.parse(readFileSync(join(root, "data.json"))))
  nameEvents(model, tellApart)
  const { minYear, maxYear } = model
  process.stdout.write(
    JSON.stringify({
      minYear,
      maxYear,
      events: model.events.map((e) => ({ id: e.id, year: e.year, headline: e.headline, said: saidIn(e), people: e.people, about: e.about, records: e.records.map((r) => r.id), tells: e.tells.map((r) => r.id), doubt: e.doubt, kind: e.kind, place: e.place, by: e.by, branches: [...new Set(e.about.map((n) => model.get(n).branch))], major: e.major })),
    }),
  )
} finally {
  rmSync(dir, { recursive: true })
}
