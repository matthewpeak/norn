// Checks content/lines.json: every line is on its scan, its words are in the transcript, and its sentence has support.
//   node tools/lines_check.mjs
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { loadFamily } from "./model.mjs"
const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  { model } = loadFamily((J) => J),
  { records } = JSON.parse(readFileSync(root + "/content/lines.json")),
  passages = JSON.parse(readFileSync(root + "/content/evidence.json")).records,
  proofs = JSON.parse(readFileSync(root + "/content/proofs.json")).people
let bad = 0
const say = (...a) => (bad++, console.log("PROBLEM", ...a))
const plain = (t) => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
for (const [id, e] of Object.entries(records)) {
  const r = model.recordById.get(id),
    file = r?.images[e.page || 0]
  if (!r) { say(id, "is not in data.json"); continue }
  if (!file) { say(id, "has no such page"); continue }
  const [w, h] = JSON.parse(execFileSync("python3", ["-I", "-c", "import sys,json;from PIL import Image;print(json.dumps(Image.open(sys.argv[1]).size))", root + "/img/" + file]).toString())
  if (Math.abs(w / h / (e.size[0] / e.size[1]) - 1) > 0.02) say(id, "was measured on a picture of another shape")
  const [l, t, x, b] = e.box
  if (!(0 <= l && l < x && x <= 1 && 0 <= t && t < b && b <= 1)) say(id, "has a box outside the scan")
  if (r.doubt) say(id, "is about somebody whose identity is not proven")
  if (e.words && r.transcript.split(e.words).length !== 2) say(id, "words found", r.transcript.split(e.words).length - 1, "times")
  if (!e.words && !(e.reads && passages[id]?.passages.some((p) => p.id === e.passage))) say(id, "has neither words nor a passage")
  if (e.of ? proofs[e.of]?.record !== id && !passages[id]?.passages.some((p) => p.link?.parent === e.of) : !e.says) say(id, "has no sentence of its own")
  if (/\byou(r)?\b/i.test(e.says || "")) say(id, "speaks to one person")
  if (!e.why) say(id, "gives no support")
  // Quotations from the record itself, cut at “...”, stand there word for word.
  const text = plain([r.title, r.says, r.why, r.transcript].join(" "))
  for (const [, q] of (e.why || "").matchAll(/“([^”]+)”/g)) for (const part of q.split(" ... ")) if (part.length > 8 && !text.includes(plain(part).replace(/[.,]$/, ""))) say(id, "quotes what the record does not have:", part)
}
console.log(bad ? bad + " faults" : "ok", Object.keys(records).length, "lines")
process.exit(bad ? 1 : 0)
