import assert from "node:assert/strict"
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { checkFamily } from "../builder/check.mjs"
import { writeFormat } from "../builder/format.mjs"
import { gedcomDate, readGedcom } from "../builder/gedcom.mjs"
import { livingIn, loadFamily, Unreadable } from "../builder/load.mjs"
import { makeData } from "../builder/make.mjs"

const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  demo = join(root, "demo"),
  read = (d, f) => JSON.parse(readFileSync(join(d, f), "utf8"))
// The demo with one thing changed.
function changed(file, change) {
  const d = mkdtempSync(join(tmpdir(), "family-"))
  cpSync(demo, d, { recursive: true })
  const o = read(d, file)
  writeFileSync(join(d, file), JSON.stringify(change(o) || o))
  return loadFamily(d)
}
const errors = (f) => checkFamily(f).filter((x) => x.level === "error").map((x) => x.where + ": " + x.says)

test("the demo has nothing to fix and shows every feature", () => {
  const family = loadFamily(demo)
  assert.deepEqual(errors(family), [])
  const { data, content } = makeData(family)
  assert.ok(data.count >= 60 && data.count <= 120)
  assert.ok(Object.keys(data.people).some((n) => n >= 2 ** 8), "eight generations")
  for (const s of ["Confirmed", "Probable", "Shared tree only", "Conflict", "Living"]) assert.ok(Object.values(data.people).some((p) => p.st === s), s)
  assert.ok(data.origins.length > 5 && Object.keys(content.evidence.records).length > 2 && data.chapters.length > 4)
  assert.ok(data.records.some((r) => !r.year) && data.records.some((r) => r.images?.length > 1) && data.records.some((r) => !r.image))
  assert.equal(data.count, new Set(data.groups.filter((g) => g.section === "How sure we are").flatMap((g) => g.people)).size)
})
test("docs/FORMAT.md is up to date", () => assert.equal(readFileSync(join(root, "docs/FORMAT.md"), "utf8"), writeFormat(), "run npm run format"))

const MISTAKES = [
  ["an unknown parent", "people.json", (o) => void (o["fergus-olantern"].father = "declan-olanten"), /nobody in people\.json has that id\. Did you mean “declan-olantern”/],
  ["a misspelled field", "people.json", (o) => void (o["fergus-olantern"].bron = {}), /no field “bron” here\. Did you mean “born”/],
  ["a date nobody can read", "people.json", (o) => void (o["fergus-olantern"].born.date = "30/6/1929"), /date “30\/6\/1929” cannot be read/],
  ["the 31st of June", "people.json", (o) => void (o["fergus-olantern"].born.date = "31 Jun 1929"), /There is no 31 Jun/],
  ["someone who is their own ancestor", "people.json", (o) => void (o["ysack-quillfeather"].father = "digory-quillfeather"), /own ancestor/],
  ["death before birth", "people.json", (o) => void (o["silas-quillfeather"].died.date = "1809"), /died in 1809, before being born in 1838/],
  ["a confirmed link without a record", "people.json", (o) => void (o["eithne-puddock"].sure = "confirmed"), /marked confirmed .* no record lists them both/],
  ["a mother who is a child", "people.json", (o) => void Object.assign(o["linnea-fiddlebrook"].born, { date: "1860" }), /would have been 8 when Phineas/],
  ["no grandparent", "people.json", (o) => void delete o["marisol-olantern"].father, /four grandparent lines/],
  ["a living person in a record", "records.json", (o) => void o["photo-nuala"].people.push("wren-quillfeather"), /who is living/],
  ["a picture that is not there", "records.json", (o) => void (o["photo-nuala"].pictures = ["nuala.jpg"]), /“nuala\.jpg” is not in/],
  ["a census before a birth", "records.json", (o) => void (o["census-1900-fjellhatt"].year = 1870), /before Leif Fjellhatt was born/],
  ["words that are not in the transcript", "records.json", (o) => void (o["birth-1929-fergus"].marks[0].words = ["Father: Somebody"]), /nowhere\. Copy it exactly/],
  ["a corner in pixels", "records.json", (o) => void (o["birth-1929-fergus"].marks[0].outline[0] = [120, 0.4]), /fractions of the picture/],
  ["a claim with nothing behind it", "story.json", (o) => void delete o.chapters[1].paragraphs[0][0].see, /shows nothing for it/],
  ["a sentence about nobody", "story.json", (o) => void (o.chapters[1].paragraphs[0][0].say = "[petrok|Petroc] was a miner."), /names “petrok”/],
  ["latitude and longitude swapped", "places.json", (o) => void (o["Gullwing Bay, Oregon"] = [-123.95, 45.21]), /Latitude comes first/],
  ["a root that is not there", "settings.json", (o) => void (o.root = "wren"), /nobody in people\.json has that id/],
]
for (const [name, file, change, says] of MISTAKES)
  test("the checker explains " + name, () => {
    const e = errors(changed(file, change))
    assert.ok(e.some((x) => says.test(x)), "said: " + (e.join("\n") || "nothing"))
  })
test("a file that is not JSON gets a line number", () => {
  const d = mkdtempSync(join(tmpdir(), "family-"))
  cpSync(demo, d, { recursive: true })
  writeFileSync(join(d, "events.json"), '[\n {"year": 1900, "text": "x"},\n {"year": 1901 "text": "y"}\n]')
  assert.throws(() => loadFamily(d), (e) => e instanceof Unreadable && /near line 3/.test(e.message))
})

test("nothing but a name leaves the builder for the living", () => {
  const family = changed("people.json", (o) => {
    Object.assign(o["jasper-quillfeather"], { given: "Jasper Xerxes", born: { date: "4 Jul 1962", place: "Gullwing Bay, Oregon" }, note: "Secret", facts: ["Secret"], work: "secret" })
    // No death, born 90 years ago, and not marked: taken as living.
    delete o["solveig-fjellhatt"].died
    delete o["solveig-fjellhatt"].buried
  })
  const { data, content } = makeData(family)
  assert.deepEqual(data.people[2], { src: [], g: "Jasper", s: "Quillfeather", st: "Living" })
  assert.deepEqual(data.people[5], { src: [], g: "Sunny", s: "Fjellhatt", st: "Living" })
  const all = JSON.stringify([data.people, data.places, data.routes, data.groups, content.uncertain])
  for (const s of ["Xerxes", "4 Jul 1962", "Secret", "secret", "22 Feb 1935"]) assert.ok(!all.includes(s), s)
  assert.ok(!data.places.some((p) => p[4].some(([n]) => n === 2 || n === 5)))
})
test("someone with no dates near the root is taken as living, and further back is not", () => {
  const family = changed("people.json", (o) => {
    for (const id of ["fergus-olantern", "cathal-olantern"]) for (const k of ["born", "died"]) delete o[id][k]
  })
  const living = livingIn(family)
  assert.equal(living("fergus-olantern"), true)
  assert.equal(living("cathal-olantern"), false)
})
test("someone on two lines has two places and is counted once", () => {
  const { data } = makeData(loadFamily(demo))
  assert.equal(data.people[144].g, data.people[150].g)
  assert.equal(Object.values(data.people).filter((p) => p.st !== "Living").length, data.count + 2)
})

const GED = `0 HEAD
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Wren /Quillfeather/
1 FAMC @F1@
0 @I2@ INDI
1 NAME Jasper /Quillfeather/
1 SEX M
1 FAMC @F2@
0 @I3@ INDI
1 NAME Marisol "Sol" /O'Lantern/
0 @I4@ INDI
1 NAME Barnaby /Quillfeather/ Jr
1 BIRT
2 DATE 3 APR 1931
2 PLAC Lantern Harbor,Tidewrack County, Maine
1 DEAT Y
1 NOTE Kept crabapples
2 CONC  and bees.
2 CONT He said so.
0 @I5@ INDI
1 NAME Solveig /Fjellhatt/
1 BIRT
2 DATE ABT 1935
1 DEAT
2 DATE BET 2018 AND 2019
0 @F1@ FAM
1 HUSB @I2@
1 WIFE @I3@
1 CHIL @I1@
0 @F2@ FAM
1 HUSB @I4@
1 WIFE @I5@
1 CHIL @I2@
1 MARR
2 DATE 8 JUN 1957
0 TRLR`
test("GEDCOM: people, parents, weddings, notes and dates", () => {
  const p = readGedcom(GED)
  assert.deepEqual([p.I1.father, p.I1.mother, p.I2.father, p.I2.mother], ["I2", "I3", "I4", "I5"])
  assert.equal(p.I3.given, "Marisol “Sol”")
  assert.equal(p.I4.surname, "Quillfeather Jr")
  assert.deepEqual(p.I4.born, { date: "3 Apr 1931", place: "Lantern Harbor, Tidewrack County, Maine" })
  assert.equal(p.I4.dead, true)
  assert.equal(p.I4.note, "Kept crabapples and bees. He said so.")
  assert.equal(p.I5.born.date, "about 1935")
  assert.equal(p.I5.died.date, "2018 or 2019")
  assert.deepEqual(p.I4.weddings, [{ date: "8 Jun 1957", with: "I5" }])
  assert.deepEqual(["BEF 1700", "AFT 02 MAR 1700", "11 FEB 1731/32", "@#DJULIAN@ 5 MAY 1650", "UNKNOWN", "FROM 1900 TO 1910"].map(gedcomDate), ["before 1700", "after 2 Mar 1700", "11 Feb 1732", "5 May 1650", "", "1900"])
})
test("GEDCOM builds, and people.json adds to it", () => {
  const d = mkdtempSync(join(tmpdir(), "family-"))
  writeFileSync(join(d, "tree.ged"), GED)
  writeFileSync(join(d, "settings.json"), JSON.stringify({ root: "I1" }))
  writeFileSync(join(d, "people.json"), JSON.stringify({ I3: { father: "gf", mother: "gm" }, gf: { dead: true }, gm: { dead: true }, I4: { sure: "probable", born: { sure: "record" } } }))
  const family = loadFamily(d)
  assert.deepEqual(errors(family), [])
  const { data, content } = makeData(family)
  assert.equal(data.people[4].st, "Probable")
  assert.equal(data.people[4].b, "3 Apr 1931")
  assert.deepEqual(data.people[5].m, ["8 Jun 1957", ""])
  assert.equal(content.settings.name, "Quillfeather")
})

test("service makes a group for each war, and claims need their record", () => {
  const { data } = makeData(loadFamily(demo)),
    all = data.groups.find((g) => g.id === "veterans"),
    wars = data.groups.filter((g) => g.parent === "veterans")
  assert.deepEqual(wars.map((g) => g.short), ["Civil War", "First World War", "Korean War"])
  assert.equal(all.people.length, 3)
  const id = Object.keys(read(demo, "people.json")).find((k) => read(demo, "people.json")[k].service),
    bad = (change) => errors(changed("people.json", (o) => void change(o[id].service[0])))
  assert.ok(bad((s) => (s.sure = "confirmed")).some((e) => e.includes("no record is named")))
  assert.ok(bad((s) => (s.when = "in the war")).some((e) => e.includes("needs a year")))
})
