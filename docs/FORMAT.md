# The family folder

Written from `builder/format.mjs` by `npm run format`. Change that file, not this one.

A family is a folder of JSON files and pictures. `demo/` is a complete one: read it beside this page. Only `settings.json` and people are needed: the rest can wait, and the tree looks right without it. `people.json` and `records.json` may also be folders of the same name without `.json`, holding any number of files that are put together. A file `tree.ged` (GEDCOM) may stand in for `people.json`, or beside it: then `people.json` adds to the people in the GEDCOM file, keyed by the GEDCOM id without its @ signs (`I12`).

`npm run check` reads the folder and says in plain words what is missing or does not fit. It also says what is only worth a look. Any field may be left out unless it is marked **needed**. An `about` field may stand anywhere, for your own notes.

## settings.json

What this family chooses for its tree.

- `root` **needed** (a person's id). The person the tree starts from.
- `name` (text). The short name in the corner. Left out: the root's surname.
- `title` (text). The page's title. Left out: the name and “family tree”.
- `description` (text). One or two sentences for search and link previews.
- `url` (text). Only for a tree that anyone may see: its address, such as https://name.github.io/tree/. It adds a card for link previews, with preview.jpg (1280 by 640) from the family folder if there is one.
- `source` (with). A link at the top of a wide page and in its text for search engines.
  - `name` (text). Such as “Made with Norn”
  - `url` (text). Where the link goes.
- `mark` (text). The path of a small line drawing beside the name, in a 39 by 30 box. Left out: four woven strands. The home-screen icon is drawn from it, one line color for each part that starts with a capital M.
- `summary` (text). One short line for the home-screen app. Left out: the description.
- `lines` (a list, each with). The four grandparent lines in order: father's father, father's mother, mother's father, mother's mother.
  - `name` (text). Left out: the grandparent's surname.
  - `color` (#rrggbb). Left out: the design's own color for that line.
- `home` (with). The country the later generations live in. Left out: the Americas.
  - `inside` (text). The name of the map's filter: “In America”.
  - `before` (text). The heading for an immigrant's origins: “Before America”.
  - `box` (a list, number). [west, south, east, north] in degrees. Places inside it count as home.
  - `view` (with). Where the map stands for journeys inside home.
    - `lon` (number)
    - `lat` (number)
    - `span` (number). How much of the globe the map shows, in radians. 0.42 fits the eastern United States.
- `globe` (with). The middle of the globe when the map opens.
  - `lon` (number)
  - `lat` (number)
- `eras` (a list, each with). Times your people lived through. Each becomes a group.
  - `id` (text)
  - `name` **needed** (text). Such as “Adults during the Civil War”
  - `year` **needed** (number). Counts people who had come of age by this year…
  - `until` (number). …and were alive in this one. Left out: the same year.
  - `age` (number). Left out: 18.
- `rootIs` (son, daughter). What the root is to their parents. It gives the right word when a relative looks at the tree. Left out: “child”.
- `ask` (true or false). Whether a first visit is asked who is looking, so that the tree can say “grandfather” to a grandchild. Left out: true.
- `offer` (text). The id of the group that the tree offers to someone new: one of yours in groups.json, or one that the builder makes, such as crossed, veterans or stories. Left out: the app picks one.
- `sections` (a list, each with). Notes on groups.
  - `name` **needed** (text). A heading that groups stand under, such as “What they lived through”.
  - `note` **needed** (text). One sentence under every list of people in those groups.
- `signatures` (with). The two lines under the signatures on the first page of Story, where records.json has any.
  - `title` (text)
  - `says` (text)
- `livingYears` (number). Someone with no death recorded and born fewer years ago than this is treated as living. Left out: 110.

## people.json

Everyone, keyed by an id that you choose (small letters, digits and dashes). Parents are named by id; the builder works out each person's place in the tree.

- `given` (text). Given names. A nickname goes in curly quotes: Margery “Midge”. Left out: not known.
- `surname` (text). At birth. Left out: not known.
- `father` (a person's id)
- `mother` (a person's id)
- `living` (true or false). True for anyone alive or possibly alive. Only a first name and surname leave the builder for them.
- `dead` (true or false). True when a death is certain but no date is known.
- `sure` (confirmed, probable, tree, conflict). How sure it is that this is the parent of the next person down. Left out: tree.
- `wrong` (true or false). With sure: conflict. The link itself does not hold up, not only a date or a name.
- `tie` (with). The sentence that ties this person to their child, the next person down. Left out: the mark of a record that proves the link speaks for it, or else the plain words for “sure”.
  - `says` **needed** (text). Such as “The 1846 marriage names Tom Marsh as Ada's father.”
  - `record` (a record's id). The record that shows it. It must list both of them.
  - `why` (text). How you know. Not shown.
- `parentsWhy` (text). One or two sentences: why these are believed to be this person's parents.
- `born` (with)
  - `date` (date). A date as people write it: 12 Mar 1842, Mar 1842, 1842, about 1842, before 1842, after 1842, 1842 or 1843.
  - `place` (a place name). A name that is in places.json: from small to large, separated by commas.
  - `sure` (record, likely, split, account, open). How well the place is known.
  - `label` (text). What to show instead of the place when it is not certain: “Maine, probably Tidewrack County” rather than the exact name.
  - `known` (text). One sentence: what the records do say.
  - `guess` (text). One sentence: what was worked out from them, and how.
  - `by` (text). With sure: account, whose account it is: “a family letter”.
  - `why` (text). Your support, with the record ids. Not shown in the app.
  - `event` (text). What the date is of, when it is not the birth itself: “Baptized”.
  - `when` (text). With event: its date as it should be read, “14 Nov 1858”. date then holds the best date for the birth.
- `died` (with)
  - `date` (date). A date as people write it: 12 Mar 1842, Mar 1842, 1842, about 1842, before 1842, after 1842, 1842 or 1843.
  - `place` (a place name). A name that is in places.json: from small to large, separated by commas.
  - `sure` (record, likely, split, account, open). How well the place is known.
  - `label` (text). What to show instead of the place when it is not certain: “Maine, probably Tidewrack County” rather than the exact name.
  - `known` (text). One sentence: what the records do say.
  - `guess` (text). One sentence: what was worked out from them, and how.
  - `by` (text). With sure: account, whose account it is: “a family letter”.
  - `why` (text). Your support, with the record ids. Not shown in the app.
- `married` (with). To the other parent of their child in this tree. Put it on either of them.
  - `date` (date). A date as people write it: 12 Mar 1842, Mar 1842, 1842, about 1842, before 1842, after 1842, 1842 or 1843.
  - `place` (a place name). A name that is in places.json: from small to large, separated by commas.
- `buried` (a place name). A place name. The cemetery may come first.
- `work` (text). One word for how they made a living: farmer, miner, teacher. Three or more people with the same one make a group, or one in a hundred when the tree is large.
- `service` (a list, each with). Time in uniform, one entry for each war. The builder makes a group Veterans with one inside it for each war. Registering for a draft is not service.
  - `war` **needed** (text). Such as “Civil War”. Write the same war the same way for everyone.
  - `when` **needed** (text). Such as “Aug 1862 to Jun 1865”, with a year in it.
  - `side` (text). Such as “Union”
  - `as` (text). Rank and unit: “Private, Company B, 12th Infantry”.
  - `says` **needed** (text). A sentence or two on what is known.
  - `sure` **needed** (confirmed, probable, account)
  - `why` **needed** (text). What it rests on, to end the sentence “Service probable, from …”: “a printed roll of 1862”.
  - `record` (a record's id). The record that shows it.
- `relativesServed` (a list, each with). Brothers, sons and others who served and are not in the tree themselves. They are listed with their war, and never counted.
  - `name` **needed** (text). Such as “Ernest Marsh”
  - `tie` **needed** (text). Such as “Ada's brother”
  - `war` **needed** (text). Such as “Civil War”. Write the same war the same way for everyone.
  - `when` **needed** (text). Such as “Aug 1862 to Jun 1865”, with a year in it.
  - `side` (text). Such as “Union”
  - `as` (text). Rank and unit: “Private, Company B, 12th Infantry”.
  - `says` **needed** (text). A sentence or two on what is known.
  - `sure` **needed** (confirmed, probable, account)
  - `why` **needed** (text). What it rests on, to end the sentence “Service probable, from …”: “a printed roll of 1862”.
  - `record` (a record's id). The record that shows it.
- `story` (text). A short paragraph that opens the profile.
- `note` (text). What is uncertain or was ruled out.
- `facts` (a list, text). Short sentences taken from records.
- `siblings` (a list, text). Brothers and sisters: “Ernest 1911–1922”. No living ones.
- `sources` (a list, text). Records that are not in records.json, in a few words each.
- `photo` (a record's id). The record of kind Photo that shows them.
- `crossing` (with). For someone who was born abroad and settled in the home country.
  - `state` **needed** (documented, reported, probable, doubtful, unknown, related)
  - `text` **needed** (text). What is known, in a sentence or two.
  - `when` (text). Such as “May 1851, ship Kestrel to Boston”
  - `settled` (text). Where they settled.
  - `doubt` (text). What speaks against it.
  - `by` (text). Whose account it is.
  - `record` (a record's id). The record that tells of it.
  - `why` (text). Your support. Not shown.

## records.json (optional)

Census pages, certificates, letters, photographs and stories told by a source, keyed by an id that you choose.

- `title` **needed** (text). Such as “1880 census, household of Ada Marsh”
- `kind` **needed** (one of the kinds below)
- `year` (number). The year the record was made. Left out: undated.
- `place` (a place name)
- `people` **needed** (a list, a person's id). Everyone in the tree whom it names, the main person first. Nobody living.
- `says` **needed** (text). What it says, in plain words, a sentence or three.
- `why` (text). Why it matters, or why it is about this person and not a namesake.
- `transcript` (text). The words as written. [ ] around anything uncertain or added.
- `caution` (text). What is uncertain about it.
- `citation` (text). Where it is kept, exactly enough for someone else to find it.
- `pictures` (a list, a file name). File names in pictures/, in page order.
- `matches` (keyed by a person's id, each with). How the record and each person belong together, keyed by the person's id, where the record's own words do not settle it. “people” says only that the two have to do with each other.
  - `is` **needed** (named, probable, possible, context)
  - `why` (text). One sentence, shown beside the name. Needed for probable and possible.
- `doubt` (text). One sentence, when nobody in the tree is known to be the one it speaks of. It then stands apart, and nothing rests on it.
- `line` (with). The line that the record's card shows, large enough to read. Left out: the first of its marks.
  - `page` (number). Which picture of the record, counting from 0. Left out: 0.
  - `box` **needed** (a list, number). [left, top, right, bottom] as fractions of the picture from 0 to 1: the line of the page that matters most.
  - `words` (text). The same words, copied exactly from the transcript.
  - `says` (text). What the line says for the family, in one short sentence. Not needed with “parent”.
  - `parent` (a person's id). When the line proves a family link: the parent. The sentence of their “tie” is then shown.
  - `why` (text). How you read it. Not shown.
- `signatures` (a list, each with). Names written by the people themselves. The nearest one on each line writes itself again on the first page of Story.
  - `person` **needed** (a person's id). Whose hand it is. They must be among “people”.
  - `page` (number). Which picture of the record, counting from 0. Left out: 0.
  - `box` **needed** (a list, number). [left, top, width, height] in pixels of the picture.
  - `strokes` (a list, text). The way the pen went, each stroke as pixels from the corner of the box: “12,80 40,22 61,85”. Left out: the name appears from left to right.
  - `pen` (number). How wide a stroke uncovers the ink, in pixels. Left out: 10.
  - `trade` (text). Such as “Miner”
  - `place` (text). Such as “Porthquill”
  - `why` (text). How you know it is their own hand. Not shown.
- `event` (with). What the record tells of, for the timeline.
  - `kind` (birth, death, marriage, move, service, property, record, story). What happened. Left out: it follows from the record's kind.
  - `who` (a list, a person's id). Whose birth, death or marriage it is, or who moved or served, when the record names more people than that.
  - `with` (a list, a record's id). Other records of the same event. Those of the same year stand with it on the timeline, and the others are named beside it.
  - `apart` (true or false). True when it looks like the same event as another record but is not.
- `highlight` (true or false). True for the best ones. They come first in Records.
- `marks` (a list, each with). Evidence regions: places on the picture where it says something worth pointing at.
  - `id` **needed** (text)
  - `name` **needed** (text). Such as “Her father's consent”
  - `page` (number). Which picture, counting from 0. Left out: 0.
  - `outline` **needed** (a list, a list, number). The corners in order, each [across, down] as fractions of the picture from 0 to 1.
  - `frame` (a list, number). [left, top, right, bottom] in fractions: what to keep in view around a small outline.
  - `words` (a list, text). The same words, copied exactly from the transcript. One entry for each unbroken run.
  - `shows` **needed** (text). What it proves, in one short sentence.
  - `text` **needed** (text). What to look at and why.
  - `link` (with). The parent and child whose tie this proves.
    - `child` **needed** (a person's id)
    - `parent` **needed** (a person's id)
    - `says` **needed** (text). Such as “The 1846 marriage names Tom Marsh as Ada's father.”
    - `quote` **needed** (text). Words from the transcript to show in the tree.
  - `why` **needed** (text). How you read it. Not shown.

## places.json (optional)

Every place name used anywhere, with its position: [latitude, longitude], or {"at": [latitude, longitude], "area": true} when the name is a county, region or country and the pin marks its middle.

## story.json (optional)

The family story in chapters, oldest first.

- `chapters` (a list, each with)
  - `title` **needed** (text)
  - `when` (text). Such as “1851 to 1860”. The first year in it dates the chapter.
  - `focus` (a person's id). Whom it is about. Gives the chapter its color.
  - `record` (a record's id). The record shown beside it.
  - `page` (number). Which picture of the record, counting from 0. Left out: 0.
  - `caption` (text). Under that record. {later} becomes “4 years later”, counted from the chapter's year to the record's.
  - `evidence` (true or false). True on the last chapter, to show how many links are proven.
  - `cover` (with). How the chapter looks in the contents. Left out: the line of its record that matters most, where records.json gives one.
    - `wide` (number). How many of the twelve columns of the contents it takes, 3 to 12. Left out: 4.
    - `opening` (text). The sentence of the chapter to show there. Left out: the first.
    - `cut` (with). A piece of a document or a photograph.
      - `record` **needed** (a record's id)
      - `page` (number). Which picture of the record, counting from 0. Left out: 0.
      - `box` **needed** (a list, number). [left, top, right, bottom] as fractions of the picture from 0 to 1: the piece to cut out.
      - `tight` (a list, number). A closer cut, for a narrow screen.
      - `reads` (text). The words that can be read on it, for someone who cannot see it.
      - `why` (text). Why this piece. Not shown.
    - `pair` (with). A second piece beside it.
      - `record` **needed** (a record's id)
      - `page` (number). Which picture of the record, counting from 0. Left out: 0.
      - `box` **needed** (a list, number). [left, top, right, bottom] as fractions of the picture from 0 to 1: the piece to cut out.
      - `tight` (a list, number). A closer cut, for a narrow screen.
      - `reads` (text). The words that can be read on it, for someone who cannot see it.
      - `why` (text). Why this piece. Not shown.
    - `words` (text). Or a few words of a record or the chapter, set large.
    - `by` (text). Whose words they are: “Loveday, 1853”.
    - `record` (a record's id). The record they are from.
  - `details` (a list, each with). Things to see beside the words: something the documents hold and the chapter does not say.
    - `after` **needed** (text). The sentence of the chapter it stands after, copied exactly, without the brackets around names.
    - `cut` (with). A piece of a document.
      - `record` **needed** (a record's id)
      - `page` (number). Which picture of the record, counting from 0. Left out: 0.
      - `box` **needed** (a list, number). [left, top, right, bottom] as fractions of the picture from 0 to 1: the piece to cut out.
      - `tight` (a list, number). A closer cut, for a narrow screen.
      - `reads` (text). The words that can be read on it, for someone who cannot see it.
      - `why` (text). Why this piece. Not shown.
    - `small` (true or false). True for a cut that should not fill the column.
    - `words` (text). Or words from a record, copied exactly and set large…
    - `record` (a record's id). …and the record they are from.
    - `note` (text). A caption.
    - `text` (text). Or a sentence of its own…
    - `is` (record, likely, account, open, note). …and what stands behind it.
    - `see` (a list, a list, text). Records behind it: [[record id, “1880 census”], …]
    - `by` (text). A few words shown instead of a record: “A family letter”.
    - `why` (text). Your support. Not shown.
  - `names` (with). For a group photograph: who is in the back row, written over it, and in the front row, under it. The picture is then shown whole.
    - `back` (a list, each with)
      - `name` **needed** (text)
      - `at` **needed** (number). How far across the picture, from 0 to 1.
    - `front` (a list, each with)
      - `name` **needed** (text)
      - `at` **needed** (number)
  - `paragraphs` **needed** (a list, a list, each with). Paragraphs, each a list of sentences.
    - `say` **needed** (text). One sentence. Name people as [id|the words to show].
    - `is` **needed** (record, likely, account, open, note)
    - `see` (a list, a list, text). Records behind it: [[record id, “1880 census”], …]
    - `by` (text). A few words shown instead of a record: “A family letter”.
    - `why` (text). Your support. Not shown.

## events.json (optional)

A list of moments for the timeline: the few that a visitor should not miss.

- `year` **needed** (number)
- `text` **needed** (text). A short headline in the present tense.
- `who` (a list, a person's id). Everyone it happened to, the main person first. Left out: whoever is named in the headline in full and was alive then.
- `kind` (birth, death, marriage, move, service, property, record, story). Left out: birth, marriage or death when the headline says “is born”, “marries” or “dies”, and otherwise story.
- `records` (a list, a record's id). The records that tell of it. Those of the same year become one event with it, and the others are named beside it.
- `apart` (true or false). True when a record of the same kind, year and people is about something else.

## accounts.json (optional)

A list of events that the sources tell in different ways. Both versions are shown side by side, in the profile, on the timeline and in the story.

- `people` **needed** (a list, a person's id). Whose event it is.
- `topic` **needed** (birth, death, marriage, move, service, property, record, story)
- `event` (text). The headline in events.json, copied exactly, when it has one.
- `summary` **needed** (text). What the sources agree on: “Reached Portland in June 1851”.
- `differs` **needed** (text). What they do not: “Sources differ on the day.”
- `accounts` **needed** (a list, each with). Two or more.
  - `says` **needed** (text)
  - `by` **needed** (text). Whose account it is: “The ship's list”.
  - `record` (a record's id)
- `oneSide` (text). A sentence in a “story”, “note” or “facts” that gives only one of them, copied exactly. It is left out there.
- `why` (text). Your support. Not shown.

## groups.json (optional)

A list of groups of your own, on top of those the builder makes (countries, crossings, eras, veterans by war, work, long lives, pictures, stories, evidence). Give either people or the rules.

- `id` **needed** (text)
- `section` **needed** (text). The heading it stands under: “Settling Oregon”.
- `name` **needed** (text)
- `why` **needed** (text). One sentence: who is in it.
- `people` (a list, a person's id). The people themselves…
- `place` (text). …or everyone born, married or buried or who died in a place whose name contains this…
- `bornIn` (text). …or was born in one…
- `diedIn` (text). …or died in one…
- `bornFrom` (number). …in or after this year…
- `bornBefore` (number). …or before this one.
- `apart` (true or false). True for a group that stands beside the veterans without being counted as one: those who registered and stayed at home.

## viewpoint.json (optional)

The tree can be seen as any relative, and then says “grandfather” or “great-uncle” for them. Text written to the root (“your grandmother”) needs a second version here for everyone else. Text in the third person needs nothing.

- `says` **needed** (text). The words as they stand in a story, note or record.
- `as` **needed** (text). The words for others. {id} becomes what that person is to the reader, {first} the root's first name, and {shared} the lines they have in common.
- `keep` (a list, a person's id). Whoever comes down from all of these reads the first version.

## Words with a fixed meaning

### How sure a family link is (people, `sure`)

- `confirmed`: A record names this family link.
- `probable`: The records fit, but none says so outright.
- `tree`: It comes from a shared online tree or an old note. No record has been found for it yet.
- `conflict`: The records disagree with this link, so it may be wrong.

### How sure a birth or death place is (`born` and `died`, `sure`)

- `record`: A record names the place.
- `likely`: Not named by a record, but it follows from one.
- `split`: Two records name different places.
- `account`: A family account or a memorial says so.
- `open`: Nothing found supports it. This is what stands when the field is left out.

### What stands behind a sentence (story, `is`)

- `record`: A record in the collection says it.
- `likely`: It follows from the records, but none says it outright.
- `account`: A family account or a shared tree says it.
- `open`: Neither proved nor a family account.
- `note`: Not a claim: a summary or a turn in the story.

### What is known of a crossing (`state`)

- `documented`: A passenger list or another record made at the time.
- `reported`: A later record or account tells of it.
- `probable`: A record fits, but may be about someone else.
- `doubtful`: There is reason to think it did not happen this way.
- `unknown`: Nothing is known of it.
- `related`: A record tells of a relative's crossing.

### How sure it is that a record is about someone (`matches`, `is`)

- `named`: The record names this person, and it is known to be them. This is what stands when the record's words give their name.
- `probable`: Very likely them.
- `possible`: Someone of that name. Nothing is built on it: no family link, no event, no journey.
- `context`: The record is about their world and does not name them.

### What happened (events, `kind`)

- `birth`: Also a baptism.
- `death`: Also a burial.
- `marriage`
- `move`: A crossing, or a move within the country.
- `service`: Time in uniform.
- `property`: Land, a house, a will.
- `record`: Someone was written down, as in a census.
- `story`: Anything else worth telling.

### Kinds of record

Census, Birth, Baptism, Marriage, Death, Burial, Will, Probate, Deed, Land, Court, Pension, Service, Draft card, Naturalization, Letter, Story, Photo, Other.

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
