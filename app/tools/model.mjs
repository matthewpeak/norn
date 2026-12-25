// The family model of src/data.js, built from data.json outside the browser, for checks.
//   const { model } = loadFamily((J) => J)     change(J) may alter the data first
//   loadFamily(undefined, 'export { tieOf } from "SRC/ties.js"')     also gives other parts of the app
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
export function loadFamily(change = (J) => J, also = "") {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
    dir = mkdtempSync(join(tmpdir(), "model-"))
  try {
    writeFileSync(join(dir, "in.js"), `export { buildFamily } from ${JSON.stringify(join(root, "src/data.js"))}\n${also.replaceAll("SRC", join(root, "src"))}`)
    execFileSync(join(root, "../node_modules/.bin/esbuild"), [join(dir, "in.js"), "--bundle", "--format=cjs", "--loader:.json=json", "--log-level=error", "--outfile=" + join(dir, "out.cjs")])
    globalThis.matchMedia = () => ({ matches: false, addEventListener() {} })
    const { buildFamily, ...parts } = createRequire(import.meta.url)(join(dir, "out.cjs")),
      J = change(JSON.parse(readFileSync(join(root, "data.json"))))
    return { J, model: buildFamily(J), buildFamily, ...parts }
  } finally {
    rmSync(dir, { recursive: true })
  }
}
