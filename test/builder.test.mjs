import assert from "node:assert/strict"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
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
const bell = (o) => o.chapters.find((c) => c.title === "The bell on the Kestrel"),
  event = (o, words) => o.find((e) => e.text.includes(words))
// The demo with one thing changed.
function changed(file, change) {
  const d = mkdtempSync(join(tmpdir(), "family-"))
  cpSync(demo, d, { recursive: true })
  const o = read(d, file)
  writeFileSync(join(d, file), JSON.stringify(change(o) || o))
  return loadFamily(d)
}
const said = (f, level) => checkFamily(f).filter((x) => x.level === level).map((x) => x.where + ": " + x.says),
  errors = (f) => said(f, "error")

test("the demo has nothing to fix and shows every feature", () => {
  const family = loadFamily(demo)
  assert.deepEqual(errors(family), [])
  const { data, content } = makeData(family)
  assert.ok(data.count > 600)
  assert.ok(Object.keys(data.people).some((n) => n >= 2 ** 13), "fourteen generations")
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
  ["a claim with nothing behind it", "story.json", (o) => void delete bell(o).paragraphs[0][0].see, /shows nothing for it/],
  ["a sentence about nobody", "story.json", (o) => void (bell(o).paragraphs[0][0].say = "[petrok|Petroc] was a miner."), /names “petrok”/],
  ["latitude and longitude swapped", "places.json", (o) => void (o["Gullwing Bay, Oregon"] = [-123.95, 45.21]), /Latitude comes first/],
  ["a match for someone the record does not list", "records.json", (o) => void (o["photo-nuala"].matches = { "leif-fjellhatt": { is: "named" } }), /Leif Fjellhatt, who is not among its “people”/],
  ["a state that is not one of the four", "records.json", (o) => void (o["photo-nuala"].matches = { "nuala-mcthistledown": { is: "likely" } }), /“is” is “likely”\. It can be named, probable, possible or context/],
  ["a possible match without a reason", "records.json", (o) => void delete o["census-1841-marrowby"].matches["hannibal-marrowby"].why, /only a “possible” match for Hannibal Marrowby, and “why” is missing/],
  ["a doubtful record that names someone", "records.json", (o) => void delete o["census-1841-marrowby"].matches, /is in “doubt”, but its words say that it is about Hannibal/],
  ["a line outside the picture", "records.json", (o) => void (o["will-1874-petroc"].line.box = [0.1, 0.4, 1.2, 0.5]), /line: “box” should be \[left, top, right, bottom\]/],
  ["a line that quotes other words", "records.json", (o) => void (o["will-1874-petroc"].line.words = "the brass kettle"), /line: quotes “the brass kettle”, which is in the transcript nowhere/],
  ["a signature that leaves the picture", "records.json", (o) => void (o["will-1874-petroc"].signatures[0].box = [1200, 800, 400, 90]), /signature of Petroc Quillfeather: has a box that leaves the picture/],
  ["a stroke of the pen outside its box", "records.json", (o) => void (o["will-1874-petroc"].signatures[0].strokes = ["0,0 9000,10"]), /has a stroke that leaves its box/],
  ["an event about someone the record does not name", "records.json", (o) => void (o["will-1874-petroc"].event.who = ["leif-fjellhatt"]), /its event is about Leif Fjellhatt, whom it does not name/],
  ["an event after a death", "events.json", (o) => void (event(o, "on the Kestrel").who = ["digory-quillfeather"]), /about Digory Quillfeather, who lived from 1776 to 1849/],
  ["an event with a living person", "events.json", (o) => void (event(o, "marries Solveig").who = ["jasper-quillfeather"]), /about Jasper Quillfeather, who is living/],
  ["an event with a record that is not there", "events.json", (o) => void (event(o, "on the Kestrel").records = ["passengers-1851-kestral"]), /“passengers-1851-kestral”, which is not in records\.json\. Did you mean “passengers-1851-kestrel”/],
  ["one account that differs from none", "accounts.json", (o) => void o[0].accounts.pop(), /gives only one account/],
  ["accounts of an event with another headline", "accounts.json", (o) => void (o[0].event = "Petroc Quillfeather is born"), /not in events\.json\. Copy the headline exactly/],
  ["a crossing by a record that does not name them", "people.json", (o) => void (o["petroc-quillfeather"].crossing.record = "photo-nuala"), /crossed by the record “photo-nuala”, which does not name them/],
  ["one side of a story that is told nowhere", "accounts.json", (o) => void (o[0].oneSide = "He was born at sea."), /which is not in the story, note or facts of these people/],
  ["a tie to a record that does not name them", "people.json", (o) => void (o["ezra-thimblewick"].tie.record = "photo-nuala"), /is tied to Hester Thimblewick by the record “photo-nuala”, which does not name them both/],
  ["a detail after a sentence that is not there", "story.json", (o) => void (bell(o).details[0].after = "One night."), /has a detail after “One night\.”, which is not a sentence of this chapter/],
  ["words that the record does not hold", "story.json", (o) => void Object.assign(bell(o).details[0], { cut: undefined, words: "I miss the mine.", record: "letter-1853-loveday" }), /quotes “I miss the mine\.”, which is not in the transcript/],
  ["the same sentence twice in a chapter", "story.json", (o) => void bell(o).paragraphs[1].push(bell(o).paragraphs[0][1]), /says “They brought a brass bell\.” twice/],
  ["a cover that cuts from a page that is not there", "story.json", (o) => void (bell(o).cover.cut.page = 4), /cover: cuts from picture 4 of the record “will-1874-petroc”, which has 1/],
  ["an offer of a group that is not there", "settings.json", (o) => void (o.offer = "keeper"), /names the group “keeper”, which there is not\. Did you mean “keepers”/],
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
// The family with what the change leaves, as the app gets it.
const contentOf = (file, change) => makeData(changed(file, change)).content
test("how a record belongs to a person: the four states, and what its words settle", () => {
  const { matches } = makeData(loadFamily(demo)).content
  assert.equal(matches.records["census-1841-marrowby"][68][0], "possible")
  assert.match(matches.records["census-1841-marrowby"].doubt, /another man/)
  assert.equal(matches.records["story-1936-automatic"][16][0], "context")
  // A census writes a dash for the surname, so the first name alone will do.
  assert.deepEqual(matches.records["census-1940-quillfeather"][9], ["named", "It names “Hester”."])
  // A full name in the words needs nothing written down.
  assert.ok(!matches.records["birth-1929-fergus"])
  const f = changed("records.json", (o) => void delete o["news-1888-fog"].matches)
  assert.ok(said(f, "look").some((s) => /“news-1888-fog”: lists Silas Quillfeather, but its words do not give the name/.test(s)))
})
test("an event has everyone it happened to and every record that tells of it", () => {
  const { events, accounts } = makeData(loadFamily(demo)).content,
    key = "1851 Petroc and Loveday Quillfeather reach Maine on the Kestrel"
  assert.deepEqual(events.who[key], [64, 65, 32])
  assert.ok(events.kinds.move.includes(key))
  assert.deepEqual(events.same.find((g) => g.of.includes(key)).of, [key, "passengers-1851-kestrel"])
  assert.deepEqual(events.who["baptism-1809-petroc"], [64], "a baptism is the birth of the first person it names")
  assert.deepEqual(events.tells[key], ["letter-1853-loveday"], "a record of another year tells of it and is not the event")
  const born = accounts.events.find((x) => x.people.includes(32))
  assert.deepEqual([born.people, born.topic, born.accounts.length], [[32], "birth", 2])
})
test("lines, signatures, ties and places", () => {
  const { lines, hands, proofs, places, story } = makeData(loadFamily(demo)).content
  assert.equal(lines.records["will-1874-petroc"].of, 64)
  assert.equal(lines.records["birth-1929-fergus"].of, 12, "the first mark stands in for a line")
  const hand = hands.hands.find((h) => h.n === 64)
  assert.equal(hand.rec, "will-1874-petroc")
  assert.ok(hand.strokes[0].w > 30, "without strokes one sweep uncovers the name")
  assert.equal(proofs.people[18].record, "marriage-1928-tobias-hester")
  assert.deepEqual(places.towns["Kettle Wharf, Maine"], read(demo, "places.json")["Kettle Wharf, Maine"])
  assert.deepEqual(story.sizes["will-1874-petroc.jpg"], hand.size)
  assert.ok(story.chapters["The blue trunk"].cover.cut, "a chapter without a cover shows the line of its record")
})
test("a baptism that stands for a birth, and the record behind a crossing", () => {
  const { uncertain } = contentOf("people.json", (o) => void Object.assign(o["finbar-olantern"].born, { event: "Baptized", when: "4 Jan 1827" }))
  assert.deepEqual([uncertain.people[48].birth.event, uncertain.people[48].birth.when], ["Baptized", "4 Jan 1827"])
  assert.deepEqual([uncertain.people[64].crossing.record, uncertain.people[64].crossing.when], ["passengers-1851-kestrel", "17 June 1851, ship Kestrel"])
})
test("relatives who served stand with their war and are not counted", () => {
  const { data } = makeData(loadFamily(demo)),
    korea = data.groups.find((g) => g.id === "war-korean-war")
  assert.deepEqual([korea.people, korea.kin[0].name, korea.kin[0].of], [[6], "Augustin Quillfeather", 4])
})
test("people and dates alone are enough", () => {
  const d = mkdtempSync(join(tmpdir(), "family-")),
    people = {}
  for (let n = 1; n < 32; n++) people["p" + n] = { given: "Name" + n, surname: "House" + (n % 7), ...(n < 16 ? { father: "p" + 2 * n, mother: "p" + (2 * n + 1) } : {}), ...(n < 4 ? { living: true } : { born: { date: String(1990 - 28 * Math.floor(Math.log2(n))) }, died: { date: String(2060 - 28 * Math.floor(Math.log2(n))) } }) }
  for (let n = 4; n < 8; n++) people["p" + n].died.date = "2010"
  mkdirSync(join(d, "pictures"))
  writeFileSync(join(d, "settings.json"), JSON.stringify({ root: "p1" }))
  writeFileSync(join(d, "people.json"), JSON.stringify(people))
  const family = loadFamily(d)
  assert.deepEqual(errors(family), [])
  const { data, content } = makeData(family)
  assert.equal(data.count, 28)
  assert.deepEqual(Object.keys(content).sort(), ["accounts", "events", "evidence", "hands", "lines", "matches", "places", "proofs", "scopes", "settings", "story", "uncertain", "viewpoint"])
})
test("nothing of a living person reaches the new files", () => {
  const f = changed("people.json", (o) => void (o["barnaby-quillfeather"].tie = { says: "Secret of Jasper." }))
  assert.ok(!JSON.stringify(makeData(f).content).includes("Secret of Jasper"))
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
  const family = loadFamily(demo),
    { data } = makeData(family),
    again = [...family.numbers.values()].reduce((a, all) => a + all.length - 1, 0)
  assert.equal(data.people[144].g, data.people[150].g)
  assert.ok(again > 2, "their parents stand twice as well")
  assert.equal(Object.values(data.people).filter((p) => p.st !== "Living").length, data.count + again)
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
  assert.deepEqual(wars.map((g) => g.short), ["Revolutionary War", "Civil War", "First World War", "Korean War"])
  assert.equal(all.people.length, new Set(wars.flatMap((g) => g.people)).size)
  const id = Object.keys(read(demo, "people.json")).find((k) => read(demo, "people.json")[k].service),
    bad = (change) => errors(changed("people.json", (o) => void change(o[id].service[0])))
  assert.ok(bad((s) => (s.sure = "confirmed")).some((e) => e.includes("no record is named")))
  assert.ok(bad((s) => (s.when = "in the war")).some((e) => e.includes("needs a year")))
})
