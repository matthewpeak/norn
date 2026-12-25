// Reads a GEDCOM file (5.5, 5.5.1 or 7) into the shape of people.json. Links are taken as "tree",
// because a GEDCOM file says who the parents are but not which record proves it.
const MONTHS = { JAN: "Jan", FEB: "Feb", MAR: "Mar", APR: "Apr", MAY: "May", JUN: "Jun", JUL: "Jul", AUG: "Aug", SEP: "Sep", OCT: "Oct", NOV: "Nov", DEC: "Dec" }
export function gedcomDate(s) {
  if (!s) return ""
  let t = s.replace(/^@#D[^@]*@\s*/, "").replace(/\(.*?\)/g, "").trim()
  t = t.replace(/\b[A-Z]{3}\b/gi, (m) => MONTHS[m.toUpperCase()] || m)
  // Two-year dates from the old calendar, 1731/32, are kept as the later year.
  t = t.replace(/\b(\d{2})(\d{2})\/(\d{2})\b/g, (_, c, a, b) => (+b < +a ? +c + 1 : c) + b)
  t = t.replace(/^(ABT|ABOUT|EST|CAL|CIRCA|CA)\.?\s+/i, "about ").replace(/^(BEF|BEFORE)\.?\s+/i, "before ").replace(/^(AFT|AFTER)\.?\s+/i, "after ")
  t = t.replace(/^(?:BET|BETWEEN)\.?\s+(.*?)\s+AND\s+(.*)$/i, "$1 or $2").replace(/^FROM\s+(.*?)(?:\s+TO\s+.*)?$/i, "$1")
  return /\d/.test(t) ? t.replace(/\b0(\d\b)/g, "$1") : ""
}
export function readGedcom(source) {
  const root = { kids: [] },
    stack = [root]
  for (const line of source.replace(/^\ufeff/, "").split(/\r\n|\r|\n/)) {
    const m = /^\s*(\d+)\s+(?:(@[^@\s]+@)\s+)?([A-Za-z0-9_]+)(?: (.*))?$/.exec(line)
    if (!m) {
      // Some programs break long notes without a tag.
      const last = stack.at(-1)
      if (line.trim() && last !== root) last.value += "\n" + line
      continue
    }
    const level = +m[1],
      node = { id: m[2], tag: m[3].toUpperCase(), value: m[4] || "", kids: [] }
    const parent = stack[level] || stack.at(-1)
    if (node.tag === "CONC") parent.value += node.value
    else if (node.tag === "CONT") parent.value += "\n" + node.value
    else {
      parent.kids.push(node)
      stack.length = level + 1
      stack.push(node)
    }
  }
  const key = (s) => s.replace(/@/g, ""),
    get = (n, tag) => n?.kids.find((k) => k.tag === tag),
    all = (n, tag) => n?.kids.filter((k) => k.tag === tag) || [],
    notes = new Map(root.kids.filter((k) => k.tag === "NOTE" || k.tag === "SNOTE").map((k) => [k.id, k.value])),
    sources = new Map(root.kids.filter((k) => k.tag === "SOUR").map((k) => [k.id, get(k, "TITL")?.value || get(k, "ABBR")?.value || ""]))
  const event = (n) => {
    if (!n) return undefined
    const date = gedcomDate(get(n, "DATE")?.value),
      place = (get(n, "PLAC")?.value || "").split(",").map((s) => s.trim()).filter(Boolean).join(", ")
    return date || place ? { ...(date && { date }), ...(place && { place }) } : undefined
  }
  const people = {}
  for (const i of root.kids.filter((k) => k.tag === "INDI" && k.id)) {
    const n = get(i, "NAME"),
      m = /^([^/]*)(?:\/([^/]*)\/)?\s*(.*)$/s.exec(n?.value || ""),
      nick = get(n, "NICK")?.value
    let given = (get(n, "GIVN")?.value || m[1]).trim().replace(/["']([^"']+)["']/g, "“$1”"),
      surname = (get(n, "SURN")?.value || m[2] || "").trim()
    if (nick && !given.includes(nick)) given += " “" + nick + "”"
    if (/^(jr|sr|i{1,3}|iv)\.?$/i.test(m[3])) surname += " " + m[3]
    const p = { given, surname, born: event(get(i, "BIRT") || get(i, "CHR") || get(i, "BAPM")), died: event(get(i, "DEAT")), buried: event(get(i, "BURI"))?.place }
    if (get(i, "DEAT") && !p.died) p.dead = true
    const said = all(i, "NOTE").map((k) => (/^@.*@$/.test(k.value) ? notes.get(k.value) : k.value)).filter(Boolean).join(" ").trim()
    if (said) p.note = said.replace(/<[^>]+>/g, "").replace(/\s+/g, " ")
    const cited = [...new Set([i, ...i.kids].flatMap((k) => all(k, "SOUR")).map((k) => sources.get(k.value) || "").filter(Boolean))]
    if (cited.length) p.sources = cited
    people[key(i.id)] = p
  }
  for (const f of root.kids.filter((k) => k.tag === "FAM")) {
    const [father, mother] = ["HUSB", "WIFE"].map((t) => get(f, t)?.value).map((v) => v && key(v)),
      wed = event(get(f, "MARR"))
    for (const c of all(f, "CHIL")) {
      const child = people[key(c.value)]
      if (!child) continue
      // A second set of parents (adoption, or two theories) is left for you to settle.
      if (child.father || child.mother) child.note = [child.note, "The GEDCOM file gives more than one set of parents. The first is shown."].filter(Boolean).join(" ")
      else Object.assign(child, father && people[father] && { father }, mother && people[mother] && { mother })
    }
    const who = people[father] || people[mother]
    if (wed && who) (who.weddings ||= []).push({ ...wed, with: people[father] ? mother : null })
  }
  for (const p of Object.values(people)) for (const k of Object.keys(p)) if (p[k] === undefined || p[k] === "") delete p[k]
  return people
}
