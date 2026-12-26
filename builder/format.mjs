// The family folder: every file, every field, what it may hold and what it means. The checker works
// from this table, and docs/FORMAT.md is written from it (npm run format), so the two cannot differ.
export const SURE = {
  confirmed: "A record names this family link.",
  probable: "The records fit, but none says so outright.",
  tree: "It comes from a shared online tree or an old note. No record has been found for it yet.",
  conflict: "The records disagree with this link, so it may be wrong.",
}
export const EVENT_SURE = {
  record: "A record names the place.",
  likely: "Not named by a record, but it follows from one.",
  split: "Two records name different places.",
  account: "A family account or a memorial says so.",
  open: "Nothing found supports it. This is what stands when the field is left out.",
}
export const SAYS = {
  record: "A record in the collection says it.",
  likely: "It follows from the records, but none says it outright.",
  account: "A family account or a shared tree says it.",
  open: "Neither proved nor a family account.",
  note: "Not a claim: a summary or a turn in the story.",
}
export const CROSSING = {
  documented: "A passenger list or another record made at the time.",
  reported: "A later record or account tells of it.",
  probable: "A record fits, but may be about someone else.",
  doubtful: "There is reason to think it did not happen this way.",
  unknown: "Nothing is known of it.",
  related: "A record tells of a relative's crossing.",
}
export const SERVICE_SURE = {
  confirmed: "A record in records.json shows the service. Needs “record”.",
  probable: "A source that very likely means this person.",
  account: "Only the family, an obituary or a county history says so.",
}
export const MATCH = {
  named: "The record names this person, and it is known to be them. This is what stands when the record's words give their name.",
  probable: "Very likely them.",
  possible: "Someone of that name. Nothing is built on it: no family link, no event, no journey.",
  context: "The record is about their world and does not name them.",
}
export const HAPPENED = {
  birth: "Also a baptism.",
  death: "Also a burial.",
  marriage: "",
  move: "A crossing, or a move within the country.",
  service: "Time in uniform.",
  property: "Land, a house, a will.",
  record: "Someone was written down, as in a census.",
  story: "Anything else worth telling.",
}
export const KINDS = ["Census", "Birth", "Baptism", "Marriage", "Death", "Burial", "Will", "Probate", "Deed", "Land", "Court", "Pension", "Service", "Draft card", "Naturalization", "Letter", "Story", "Photo", "Other"]

const DATE = "A date as people write it: 12 Mar 1842, Mar 1842, 1842, about 1842, before 1842, after 1842, 1842 or 1843."
const PLACE = "A name that is in places.json: from small to large, separated by commas."
const person = "person",
  text = "text",
  list = (of) => ({ list: of }),
  one = (of) => ({ one: of })
const PAGE = ["number", "Which picture of the record, counting from 0. Left out: 0."],
  BOX = "[left, top, right, bottom] as fractions of the picture from 0 to 1"
const EVENT = {
  date: ["date", DATE],
  place: ["place", PLACE],
  sure: [one(EVENT_SURE), "How well the place is known."],
  label: [text, "What to show instead of the place when it is not certain: “Maine, probably Tidewrack County” rather than the exact name."],
  known: [text, "One sentence: what the records do say."],
  guess: [text, "One sentence: what was worked out from them, and how."],
  by: [text, "With sure: account, whose account it is: “a family letter”."],
  why: [text, "Your support, with the record ids. Not shown in the app."],
}
const SERVED = {
  war: [text, "“Civil War”. Write the same war the same way for everyone.", true],
  when: [text, "“Aug 1862 to Jun 1865”, with a year in it.", true],
  side: [text, "“Union”"],
  as: [text, "Rank and unit: “Private, Company B, 12th Infantry”."],
  says: [text, "A sentence or two on what is known.", true],
  sure: [one(SERVICE_SURE), "", true],
  why: [text, "What it rests on, to end the sentence “Service probable, from …”: “a printed roll of 1862”.", true],
  record: ["record", "The record that shows it."],
}
const CUT = {
  record: ["record", "", true],
  page: PAGE,
  box: [list("number"), BOX + ": the piece to cut out.", true],
  tight: [list("number"), "A closer cut, for a narrow screen."],
  reads: [text, "The words that can be read on it, for someone who cannot see it."],
  why: [text, "Why this piece. Not shown."],
}
const SAY = {
  is: one(SAYS),
  see: [list(list(text)), "Records behind it: [[record id, “1880 census”], …]"],
  by: [text, "A few words shown instead of a record: “A family letter”."],
}
export const FORMAT = {
  "settings.json": {
    about: "What this family chooses for its tree.",
    fields: {
      root: [person, "The person the tree starts from.", true],
      name: [text, "The short name in the corner. Left out: the root's surname."],
      title: [text, "The page's title. Left out: the name and “family tree”."],
      description: [text, "One or two sentences for search and link previews."],
      url: [text, "Only for a tree that anyone may see: its address, such as https://name.github.io/tree/. It adds a card for link previews, with preview.jpg (1280 by 640) from the family folder if there is one."],
      source: [{ name: [text, "“Made with Norn”"], url: [text, "Where the link goes."] }, "A link at the top of a wide page and in its text for search engines."],
      mark: [text, "The path of a small line drawing beside the name, in a 39 by 30 box. Left out: four woven strands. The home-screen icon is drawn from it, one line color for each part that starts with a capital M."],
      summary: [text, "One short line for the home-screen app. Left out: the description."],
      lines: [list({ name: [text, "Left out: the grandparent's surname."], color: ["color", "Left out: the design's own color for that line."] }), "The four grandparent lines in order: father's father, father's mother, mother's father, mother's mother."],
      home: [
        {
          inside: [text, "The name of the map's filter: “In America”."],
          before: [text, "The heading for an immigrant's origins: “Before America”."],
          box: [list("number"), "[west, south, east, north] in degrees. Places inside it count as home."],
          view: [{ lon: ["number", ""], lat: ["number", ""], span: ["number", "How much of the globe the map shows, in radians. 0.42 fits the eastern United States."] }, "Where the map stands for journeys inside home."],
        },
        "The country the later generations live in. Left out: the Americas.",
      ],
      globe: [{ lon: ["number", ""], lat: ["number", ""] }, "The middle of the globe when the map opens."],
      eras: [list({ id: [text, ""], name: [text, "“Adults during the Civil War”", true], year: ["number", "Counts people who had come of age by this year…", true], until: ["number", "…and were alive in this one. Left out: the same year."], age: ["number", "Left out: 18."] }), "Times your people lived through. Each becomes a group."],
      rootIs: [one(["son", "daughter"]), "What the root is to their parents. It gives the right word when a relative looks at the tree. Left out: “child”."],
      ask: ["yes", "Whether a first visit is asked who is looking, so that the tree can say “grandfather” to a grandchild. Left out: true."],
      offer: [text, "The id of the group that the tree offers to someone new: one of yours in groups.json, or one that the builder makes, such as crossed, veterans or stories. Left out: the app picks one."],
      sections: [list({ name: [text, "A heading that groups stand under, such as “What they lived through”.", true], note: [text, "One sentence under every list of people in those groups.", true] }), "Notes on groups."],
      signatures: [{ title: [text, ""], says: [text, ""] }, "The two lines under the signatures on the first page of Story, where records.json has any."],
      livingYears: ["number", "Someone with no death recorded and born fewer years ago than this is treated as living. Left out: 110."],
    },
  },
  "people.json": {
    about: "Everyone, keyed by an id that you choose (small letters, digits and dashes). Parents are named by id; the builder works out each person's place in the tree.",
    keyed: true,
    fields: {
      given: [text, "Given names. A nickname goes in curly quotes: Margery “Midge”. Left out: not known."],
      surname: [text, "At birth. Left out: not known."],
      father: [person, ""],
      mother: [person, ""],
      living: ["yes", "True for anyone alive or possibly alive. Only a first name and surname leave the builder for them."],
      dead: ["yes", "True when a death is certain but no date is known."],
      sure: [one(SURE), "How sure it is that this is the parent of the next person down. Left out: tree."],
      wrong: ["yes", "With sure: conflict. The link itself does not hold up, not only a date or a name."],
      tie: [
        {
          says: [text, "“The 1846 marriage names Tom Marsh as Ada's father.”", true],
          record: ["record", "The record that shows it. It must list both of them."],
          why: [text, "How you know. Not shown."],
        },
        "The sentence that ties this person to their child, the next person down. Left out: the mark of a record that proves the link speaks for it, or else the plain words for “sure”.",
      ],
      parentsWhy: [text, "One or two sentences: why these are believed to be this person's parents."],
      born: [
        {
          ...EVENT,
          event: [text, "What the date is of, when it is not the birth itself: “Baptized”."],
          when: [text, "With event: its date as it should be read, “14 Nov 1858”. date then holds the best date for the birth."],
        },
        "",
      ],
      died: [EVENT, ""],
      married: [{ date: ["date", DATE], place: ["place", PLACE] }, "To the other parent of their child in this tree. Put it on either of them."],
      buried: ["place", "A place name. The cemetery may come first."],
      work: [text, "One word for how they made a living: farmer, miner, teacher. Three or more people with the same one make a group, or one in a hundred when the tree is large."],
      service: [
        list(SERVED),
        "Time in uniform, one entry for each war. The builder makes a group Veterans with one inside it for each war. Registering for a draft is not service.",
      ],
      relativesServed: [
        list({ name: [text, "“Ernest Marsh”", true], tie: [text, "“Ada's brother”", true], ...SERVED }),
        "Brothers, sons and others who served and are not in the tree themselves. They are listed with their war, and never counted.",
      ],
      story: [text, "A short paragraph that opens the profile."],
      note: [text, "What is uncertain or was ruled out."],
      facts: [list(text), "Short sentences taken from records."],
      siblings: [list(text), "Brothers and sisters: “Ernest 1911–1922”. No living ones."],
      sources: [list(text), "Records that are not in records.json, in a few words each."],
      photo: ["record", "The record of kind Photo that shows them."],
      crossing: [
        {
          state: [one(CROSSING), "", true],
          text: [text, "What is known, in a sentence or two.", true],
          when: [text, "“May 1851, ship Kestrel to Boston”"],
          settled: [text, "Where they settled."],
          doubt: [text, "What speaks against it."],
          by: [text, "Whose account it is."],
          record: ["record", "The record that tells of it."],
          why: [text, "Your support. Not shown."],
        },
        "For someone who was born abroad and settled in the home country.",
      ],
    },
  },
  "records.json": {
    about: "Census pages, certificates, letters, photographs and stories told by a source, keyed by an id that you choose.",
    keyed: true,
    fields: {
      title: [text, "“1880 census, household of Ada Marsh”", true],
      kind: [one(KINDS), "", true],
      year: ["number", "The year the record was made. Left out: undated."],
      place: ["place", ""],
      people: [list(person), "Everyone in the tree whom it names, the main person first. Nobody living.", true],
      says: [text, "What it says, in plain words, a sentence or three.", true],
      why: [text, "Why it matters, or why it is about this person and not a namesake."],
      transcript: [text, "The words as written. [ ] around anything uncertain or added."],
      caution: [text, "What is uncertain about it."],
      citation: [text, "Where it is kept, exactly enough for someone else to find it."],
      pictures: [list("picture"), "File names in pictures/, in page order."],
      matches: [
        { keyed: "person", of: { is: [one(MATCH), "", true], why: [text, "One sentence, shown beside the name. Needed for probable and possible."] } },
        "How the record and each person belong together, keyed by the person's id, where the record's own words do not settle it. “people” says only that the two have to do with each other.",
      ],
      doubt: [text, "One sentence, when nobody in the tree is known to be the one it speaks of. It then stands apart, and nothing rests on it."],
      line: [
        {
          page: PAGE,
          box: [list("number"), BOX + ": the line of the page that matters most.", true],
          words: [text, "The same words, copied exactly from the transcript."],
          says: [text, "What the line says for the family, in one short sentence. Not needed with “parent”."],
          parent: [person, "When the line proves a family link: the parent. The sentence of their “tie” is then shown."],
          why: [text, "How you read it. Not shown."],
        },
        "The line that the record's card shows, large enough to read. Left out: the first of its marks.",
      ],
      signatures: [
        list({
          person: [person, "Whose hand it is. They must be among “people”.", true],
          page: PAGE,
          box: [list("number"), "[left, top, width, height] in pixels of the picture.", true],
          strokes: [list(text), "The way the pen went, each stroke as pixels from the corner of the box: “12,80 40,22 61,85”. Left out: the name appears from left to right."],
          pen: ["number", "How wide a stroke uncovers the ink, in pixels. Left out: 10."],
          trade: [text, "“Miner”"],
          place: [text, "“Porthquill”"],
          why: [text, "How you know it is their own hand. Not shown."],
        }),
        "Names written by the people themselves. The nearest one on each line writes itself again on the first page of Story.",
      ],
      event: [
        {
          kind: [one(HAPPENED), "What happened. Left out: it follows from the record's kind."],
          who: [list(person), "Whose birth, death or marriage it is, or who moved or served, when the record names more people than that."],
          with: [list("record"), "Other records of the same event. Those of the same year stand with it on the timeline, and the others are named beside it."],
          apart: ["yes", "True when it looks like the same event as another record but is not."],
        },
        "What the record tells of, for the timeline.",
      ],
      highlight: ["yes", "True for the best ones. They come first in Records."],
      marks: [
        list({
          id: [text, "", true],
          name: [text, "“Her father's consent”", true],
          page: ["number", "Which picture, counting from 0. Left out: 0."],
          outline: [list(list("number")), "The corners in order, each [across, down] as fractions of the picture from 0 to 1.", true],
          frame: [list("number"), "[left, top, right, bottom] in fractions: what to keep in view around a small outline."],
          words: [list(text), "The same words, copied exactly from the transcript. One entry for each unbroken run."],
          shows: [text, "What it proves, in one short sentence.", true],
          text: [text, "What to look at and why.", true],
          link: [{ child: [person, "", true], parent: [person, "", true], says: [text, "“The 1846 marriage names Tom Marsh as Ada's father.”", true], quote: [text, "Words from the transcript to show in the tree.", true] }, "The parent and child whose tie this proves."],
          why: [text, "How you read it. Not shown.", true],
        }),
        "Evidence regions: places on the picture where it says something worth pointing at.",
      ],
    },
  },
  "places.json": {
    about: "Every place name used anywhere, with its position: [latitude, longitude], or {\"at\": [latitude, longitude], \"area\": true} when the name is a county, region or country and the pin marks its middle.",
    keyed: "free",
  },
  "story.json": {
    about: "The family story in chapters, oldest first.",
    fields: {
      chapters: [
        list({
          title: [text, "", true],
          when: [text, "“1851 to 1860”. The first year in it dates the chapter."],
          focus: [person, "Whom it is about. Gives the chapter its color."],
          record: ["record", "The record shown beside it."],
          page: PAGE,
          caption: [text, "Under that record. {later} becomes “4 years later”, counted from the chapter's year to the record's."],
          evidence: ["yes", "True on the last chapter, to show how many links are proven."],
          cover: [
            {
              wide: ["number", "How many of the twelve columns of the contents it takes, 3 to 12. Left out: 4."],
              opening: [text, "The sentence of the chapter to show there. Left out: the first."],
              cut: [CUT, "A piece of a document or a photograph."],
              pair: [CUT, "A second piece beside it."],
              words: [text, "Or a few words of a record or the chapter, set large."],
              by: [text, "Whose words they are: “Loveday, 1853”."],
              record: ["record", "The record they are from."],
            },
            "How the chapter looks in the contents. Left out: the line of its record that matters most, where records.json gives one.",
          ],
          details: [
            list({
              after: [text, "The sentence of the chapter it stands after, copied exactly, without the brackets around names.", true],
              cut: [CUT, "A piece of a document."],
              small: ["yes", "True for a cut that should not fill the column."],
              words: [text, "Or words from a record, copied exactly and set large…"],
              record: ["record", "…and the record they are from."],
              note: [text, "A caption."],
              text: [text, "Or a sentence of its own…"],
              is: [SAY.is, "…and what stands behind it."],
              see: SAY.see,
              by: SAY.by,
              why: [text, "Your support. Not shown."],
            }),
            "Things to see beside the words: something the documents hold and the chapter does not say.",
          ],
          names: [
            { back: [list({ name: [text, "", true], at: ["number", "How far across the picture, from 0 to 1.", true] }), ""], front: [list({ name: [text, "", true], at: ["number", "", true] }), ""] },
            "For a group photograph: who is in the back row, written over it, and in the front row, under it. The picture is then shown whole.",
          ],
          paragraphs: [
            list(
              list({
                say: [text, "One sentence. Name people as [id|the words to show].", true],
                is: [SAY.is, "", true],
                see: SAY.see,
                by: SAY.by,
                why: [text, "Your support. Not shown."],
              }),
            ),
            "Paragraphs, each a list of sentences.",
            true,
          ],
        }),
        "",
      ],
    },
  },
  "events.json": {
    about: "A list of moments for the timeline: the few that a visitor should not miss.",
    list: true,
    fields: {
      year: ["number", "", true],
      text: [text, "A short headline in the present tense.", true],
      who: [list(person), "Everyone it happened to, the main person first. Left out: whoever is named in the headline in full and was alive then."],
      kind: [one(HAPPENED), "Left out: birth, marriage or death when the headline says “is born”, “marries” or “dies”, and otherwise story."],
      records: [list("record"), "The records that tell of it. Those of the same year become one event with it, and the others are named beside it."],
      apart: ["yes", "True when a record of the same kind, year and people is about something else."],
    },
  },
  "accounts.json": {
    about: "A list of events that the sources tell in different ways. Both versions are shown side by side, in the profile, on the timeline and in the story.",
    list: true,
    fields: {
      people: [list(person), "Whose event it is.", true],
      topic: [one(HAPPENED), "", true],
      event: [text, "The headline in events.json, copied exactly, when it has one."],
      summary: [text, "What the sources agree on: “Reached Portland in June 1851”.", true],
      differs: [text, "What they do not: “Sources differ on the day.”", true],
      accounts: [list({ says: [text, "", true], by: [text, "Whose account it is: “The ship's list”.", true], record: ["record", ""] }), "Two or more.", true],
      oneSide: [text, "A sentence in a “story”, “note” or “facts” that gives only one of them, copied exactly. It is left out there."],
      why: [text, "Your support. Not shown."],
    },
  },
  "groups.json": {
    about: "A list of groups of your own, on top of those the builder makes (countries, crossings, eras, veterans by war, work, long lives, pictures, stories, evidence). Give either people or the rules.",
    list: true,
    fields: {
      id: [text, "", true],
      section: [text, "The heading it stands under: “Settling Oregon”.", true],
      name: [text, "", true],
      why: [text, "One sentence: who is in it.", true],
      people: [list(person), "The people themselves…"],
      place: [text, "…or everyone born, married or buried or who died in a place whose name contains this…"],
      bornIn: [text, "…or was born in one…"],
      diedIn: [text, "…or died in one…"],
      bornFrom: ["number", "…in or after this year…"],
      bornBefore: ["number", "…or before this one."],
      apart: ["yes", "True for a group that stands beside the veterans without being counted as one: those who registered and stayed at home."],
    },
  },
}
FORMAT["viewpoint.json"] = {
  about: "The tree can be seen as any relative, and then says “grandfather” or “great-uncle” for them. Text written to the root (“your grandmother”) needs a second version here for everyone else. Text in the third person needs nothing.",
  list: true,
  fields: {
    says: [text, "The words as they stand in a story, note or record.", true],
    as: [text, "The words for others. {id} becomes what that person is to the reader, {first} the root's first name, and {shared} the lines they have in common.", true],
    keep: [list(person), "Whoever comes down from all of these reads the first version."],
  },
}
export const OPTIONAL = ["viewpoint.json", "records.json", "places.json", "story.json", "events.json", "accounts.json", "groups.json"]

const kindName = (k) =>
  typeof k === "string"
    ? { person: "a person's id", record: "a record's id", yes: "true or false", place: "a place name", picture: "a file name", color: "#rrggbb" }[k] || k
    : k.list
      ? "a list, " + (typeof k.list === "string" || k.list.list ? kindName(k.list) : "each with")
      : k.one
        ? "one of"
        : k.keyed
          ? "keyed by a person's id, each with"
          : "with"
function rows(fields, depth = 0) {
  let out = ""
  for (const [name, [kind, means, must]] of Object.entries(fields)) {
    const choices = kind.one && (Array.isArray(kind.one) ? kind.one : Object.keys(kind.one))
    out += "  ".repeat(depth) + "- `" + name + "`" + (must ? " **needed**" : "") + " (" + (choices ? (kind.one === KINDS ? "one of the kinds below" : choices.join(", ")) : kindName(kind)) + ")" + (means ? ". " + means.replace(/^“/, "Such as “") : "") + "\n"
    let inner = kind
    while (inner.list || inner.keyed) inner = inner.list || inner.of
    if (typeof inner === "object" && !inner.one) out += rows(inner, depth + 1)
  }
  return out
}
export function writeFormat() {
  let out = `# The family folder

Written from \`builder/format.mjs\` by \`npm run format\`. Change that file, not this one.

A family is a folder of JSON files and pictures. \`demo/\` is a complete one: read it beside this page. Only \`settings.json\` and people are needed: the rest can wait, and the tree looks right without it. \`people.json\` and \`records.json\` may also be folders of the same name without \`.json\`, holding any number of files that are put together. A file \`tree.ged\` (GEDCOM) may stand in for \`people.json\`, or beside it: then \`people.json\` adds to the people in the GEDCOM file, keyed by the GEDCOM id without its @ signs (\`I12\`).

\`npm run check\` reads the folder and says in plain words what is missing or does not fit. It also says what is only worth a look. Any field may be left out unless it is marked **needed**. An \`about\` field may stand anywhere, for your own notes.
`
  for (const [file, f] of Object.entries(FORMAT)) {
    out += `\n## ${file}${OPTIONAL.includes(file) ? " (optional)" : ""}\n\n${f.about}\n`
    if (f.fields) out += "\n" + rows(f.fields)
  }
  const table = (title, o) => `\n### ${title}\n\n` + Object.entries(o).map(([k, v]) => `- \`${k}\`${v && ": " + v}`).join("\n") + "\n"
  out += "\n## Words with a fixed meaning\n" + table("How sure a family link is (people, `sure`)", SURE) + table("How sure a birth or death place is (`born` and `died`, `sure`)", EVENT_SURE) + table("What stands behind a sentence (story, `is`)", SAYS) + table("What is known of a crossing (`state`)", CROSSING) + table("How sure it is that a record is about someone (`matches`, `is`)", MATCH) + table("What happened (events, `kind`)", HAPPENED)
  out += "\n### Kinds of record\n\n" + KINDS.join(", ") + ".\n"
  out += `
## What the builder works out

You never write these; they are made again on each build.

- Each person's number in the tree: the root is 1, a father is twice the number of his child, a mother one more. Someone whom two lines lead back to has two numbers and is counted once. The tree holds 16 generations.
- Years, from the dates.
- Routes on the map: from a person's birth, marriage, the birth of their child in the tree, and death, in order of year.
- Who was at each place, and when.
- Groups, except your own in groups.json.
- What the timeline shows: your events, and one for each dated record. A birth, a death or a marriage told by several records is one event.
- How each record and person belong together, from the record's own words: a first name beside a surname, or a first name alone where the clerk wrote a dash.
- The pieces of documents on the cards and in the contents, from the marks and lines on them.
- Small copies of the pictures, and how large each picture is.
- For anyone living: everything but a first name and surname is left out.
`
  return out
}
