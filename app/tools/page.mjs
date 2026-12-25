// Writes dist/index.html and the home-screen manifest with the family's name, title, description and
// mark from content/settings.json. A family without a mark of its own gets four woven strands.
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
const own = JSON.parse(readFileSync("content/settings.json", "utf8")),
  name = own.name || "Family",
  title = own.title || name + " family tree",
  put = { name, title, description: own.description || title, mark: own.mark || "M2 5C16 5 23 25 37 25M2 25C16 25 23 5 37 5M2 12C16 12 23 18 37 18M2 18C16 18 23 12 37 12" }
const safe = (s) => String(s).replace(/[&<>"]/g, (c) => "&#" + c.charCodeAt(0) + ";")
writeFileSync(
  "dist/index.html",
  readFileSync("index.html", "utf8")
    .replace(/%(name|title|description|mark)%/g, (_, k) => safe(put[k]))
    .replace('<script type="module" src="app.js"></script>', '<script defer src="app.js"></script>'),
)
for (const f of readdirSync(".").filter((f) => f.endsWith(".webmanifest")))
  writeFileSync("dist/" + f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), name: title, short_name: name, description: own.summary || put.description }, null, 2) + "\n")
