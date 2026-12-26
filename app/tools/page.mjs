// Writes dist/index.html and the home-screen manifest with the family's name, title, description and
// mark from content/settings.json. A family without a mark of its own gets four woven strands.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
const own = JSON.parse(readFileSync("content/settings.json", "utf8")),
  name = own.name || "Family",
  title = own.title || name + " family tree",
  put = { name, title, description: own.description || title, mark: own.mark || "M2 5C16 5 23 25 37 25M2 25C16 25 23 5 37 5M2 12C16 12 23 18 37 18M2 18C16 18 23 12 37 12" }
const safe = (s) => String(s).replace(/[&<>"]/g, (c) => "&#" + c.charCodeAt(0) + ";")
// Only a tree that says where it stands in public has a card for link previews. dist/preview.jpg is its picture.
const meta = (kind, key, value) => value && `  <meta ${kind}="${key}" content="${safe(value)}">\n`,
  { url, source } = own,
  picture = url && existsSync("dist/preview.jpg") && new URL("preview.jpg", url).href,
  whole = {
    head: url
      ? [
          `  <link rel="canonical" href="${safe(url)}">\n`,
          meta("property", "og:type", "website"),
          meta("property", "og:url", url),
          meta("property", "og:title", title),
          meta("property", "og:description", put.description),
          meta("property", "og:image", picture),
          meta("name", "twitter:card", picture ? "summary_large_image" : "summary"),
        ].filter(Boolean).join("")
      : "",
    source: source ? `          <a class="made" href="${safe(source.url)}" target="_blank" rel="noopener">${safe(source.name)}</a>\n` : "",
    plain: `<h1>${safe(title)}</h1><p>${safe(put.description)}</p>` + (source ? `<p><a href="${safe(source.url)}">${safe(source.name)}</a></p>` : ""),
  }
writeFileSync(
  "dist/index.html",
  readFileSync("index.html", "utf8")
    .replace(/%(name|title|description|mark)%/g, (_, k) => safe(put[k]))
    .replace(/%(head|source|plain)%/g, (_, k) => whole[k])
    .replace('<script type="module" src="app.js"></script>', '<script defer src="app.js"></script>'),
)
for (const f of readdirSync(".").filter((f) => f.endsWith(".webmanifest")))
  writeFileSync("dist/" + f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), name: title, short_name: name, description: own.summary || put.description }, null, 2) + "\n")
