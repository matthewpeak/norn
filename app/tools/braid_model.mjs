// The braid's own functions on the real data.json, outside the browser, for checks and drawings.
//   const { kin, model, view, m } = loadBraid()          m has everything the three modules export
//   see("2")                                             the same for someone else; see src/viewpoint.js
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
export function loadBraid(change = (J) => J) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
    dir = mkdtempSync(join(tmpdir(), "braid-"))
  try {
    const from = (names, file) => `export ${names} from ${JSON.stringify(join(root, file))};`
    writeFileSync(join(dir, "in.js"), from("{ buildFamily, lightingYears }", "src/data.js") + from("{ createViewpoint, readWho }", "src/viewpoint.js") + ["kin", "plan", "lives", "whole"].map((f) => from("*", "src/braid/" + f + ".js")).join(""))
    execFileSync(join(root, "../node_modules/.bin/esbuild"), [join(dir, "in.js"), "--bundle", "--format=cjs", "--loader:.json=json", "--log-level=error", "--outfile=" + join(dir, "out.cjs")])
    globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} })
    const m = createRequire(import.meta.url)(join(dir, "out.cjs")),
      J = change(JSON.parse(readFileSync(join(root, "data.json"))))
    const see = (who = "1", more) => {
      const view = m.createViewpoint(J.people, m.readWho(who, J.people), more),
        model = m.buildFamily(J, view),
        lit = m.lightingYears(model)
      return { J, m, view, model, kin: m.makeKin(model, view, { lightAt: (n) => (n > 0 ? lit(n) : null) }) }
    }
    return { ...see(), see }
  } finally {
    rmSync(dir, { recursive: true })
  }
}
