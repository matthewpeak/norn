# Working on Norn

Norn is an interactive family tree. `family/` holds one family, `builder/` turns it into data, `app/` shows it. `demo/` is an invented family that uses every feature.

Two kinds of work happen here:

- **Making someone's tree**: follow the steps below. Nothing in `app/` needs to change for it.
- **Changing the app**: read [DESIGN.md](DESIGN.md) first, then go to "Changing the app" at the end.

## Making someone's tree

One idea governs all of it: **a tree is a set of claims, and each claim shows its support.** A gap is a good answer. A guess that looks like a fact does harm, because relatives will copy it for decades.

The other danger is the **namesake**: a real record about someone else of the same name. Most wrong trees began with one.

### 1. Ask

Ask these together, in one message, and say that “I don't know” is fine:

1. Whom should the tree start from? Who are their parents and four grandparents: full names, mothers with the name they were born with, and when and where each was born, as far as they know? A year and a state are enough to begin. Who of all these is living?
2. Do they have a GEDCOM file, or a tree on a genealogy site that can export one?
3. What papers, photographs, letters, recordings or remembered stories are there, and where?
4. Which country did the later generations live in, and where do they think the family came from?
5. Who will see it: only the family, or anyone?
6. Is there anything that should stay out?

Done when you have the root, both parents and four grandparents by name or as “not known”, and an answer to 5.

### 2. Set up

Run `npm install`, then `npm run new`. Put a GEDCOM file at `family/tree.ged`. Fill `settings.json`: the root, the name, and `home` if the later generations live outside the Americas. [docs/FORMAT.md](docs/FORMAT.md) has every field of every file; read it now, beside `demo/`.

Done when `npm run check` lists nothing under “To fix” and `npm run build` succeeds, however empty the tree is. Show it to them: `npm start`.

### 3. Research, one generation at a time

Start at the grandparents and move back. A line rests on its weakest link, so a proven grandparent is worth more than a name from 1650.

For each person, look for the record that **names the link to their child**: birth and baptism, marriage, death, census households, wills, obituaries. Then the ones that fill in a life: draft cards, passenger lists, land, newspapers, letters.

- Use what they already have first, then free archives that you can reach. For a site that needs an account, tell them what to look for there and let them fetch it. Leave accounts, payments and messages to other people to them.
- The first search is a grandparent's full name with a birth year and a place. Find them as a child in a census or a birth record, with both parents: that is the first proven link, and it gives the next two names.
- Good places to begin: FamilySearch (free, needs an account; the largest), Find a Grave, the Internet Archive and HathiTrust for county histories, the old newspapers of the Library of Congress, the National Archives, state archives and county clerks. For the old country: FreeBMD and FreeREG (England and Wales), irishgenealogy.ie and the Irish censuses of 1901 and 1911, Matricula (Catholic parishes in central Europe), Digitalarkivet (Norway). Look up what exists for theirs.
- Before you attach a record, rule out the namesake. Two things beyond the name should agree: age, place, spouse, children, work. Look for a second person of that name in the same place, and say in `note` if there is one.
- When two records disagree, keep both and say so. Prefer the one made nearer to the event, by someone who was there.
- Someone else's online tree is a lead. It enters as `tree` until a record is found.

Write each record down as you find it, in `records.json`:

- `transcript`: what it says, letter for letter, with [ ] around anything you cannot read or have added.
- `says`: the same in plain words. `why`: what it proves, or how you know it is not the namesake.
- `citation`: exact enough for a stranger to find it: archive, collection, year, page, image number.
- `pictures`: the scan, when they have the right to use it.
- `people` and `matches`: list everyone it has to do with. Where its words give their name, nothing more is needed. Where they do not, say in `matches` which it is: `named` (“the keeper's son” is Tom, and you know it), `probable`, `possible`, or `context`, when it tells of their world and not of them. `check` lists those that are still open. A record that may be about a stranger gets `doubt`, and then nothing rests on it.
- `marks`: for a record that proves a link, the place on the scan that says it. Open the picture, measure the corners as fractions, build, and look: the outline should hold the words and nothing else.
- `line`: the one line of the page worth reading, for its card in Records and in the story. Without it the first mark serves, so give it to the records that have no mark. An ordinary census page without one is a grey rectangle to a visitor.
- `signatures`: where somebody wrote their own name. A clerk's copy is not one.

When the record is in, write the link down on the parent as `tie`: one sentence that says which record names it, and that record. It is what the tree shows when somebody asks how this is known.

When the grandparents are in, read [docs/RESEARCH.md](docs/RESEARCH.md): the rounds to go in, how to split the lines among helpers, where to look beyond the big sites, what to do with a stuck line or a story that the family tells.

Done, for each person, when their link has a record or `family/SEARCH.md` says where you looked. Stop where records stop, and report how far each of the four lines is proven.

### 4. How sure is sure

Each person's `sure` is about one thing: that they are the parent of the next person down.

| | Use it when |
| --- | --- |
| `confirmed` | A record made at the time, or by someone who knew, names both of them as parent and child. |
| `probable` | No record says it outright, but several fit and none speaks against it. Say in `note` or `parentsWhy` which. |
| `tree` | It rests on a shared tree or an unsourced note. |
| `conflict` | Dates or names disagree. Add `wrong` when the link itself cannot be right, such as a mother of 11. |

Dates and places have a `sure` of their own, under `born` and `died`. When only a baptism is known, put it there as `event` and `when`, and keep `date` for the likely birth. The same strictness holds for the story: each sentence says what it `is`, and points to its record.

When you are between two, take the weaker. Raise it when a record turns up.

### 5. Living people

Mark everyone living with `"living": true`. The build then shows a first name and surname and drops the rest.

It cannot do this inside text or pictures. So write stories, facts and captions without the living, crop or leave out scans that show their details, and ask before anything recent about the dead that would hurt: causes of death, adoptions, crimes, illness.

Done when `npm run check` names no living person in any text, and you have looked at every scan made in the last 110 years.

### 6. Places, story, moments

- `places.json`: look each place up and give its position. For a county or a country mark it `area`, so the pin does not claim more than is known. Use the name from the time of the event if they like, but one spelling for one place.
- `story.json`: five to ten chapters, each about one person or one turn in the family's life, each built on a record. Write plainly, in the third person (“Ada's father”, not “your great-grandfather”), because the tree can be seen as any relative: short sentences, what happened, what they said. Let odd details stand; they are why people read on. Chapter 1 opens on the four lines, and the last has `evidence`.
  Give each chapter a `cover`: a piece cut from its best document, or a few words of it. Put `details` beside the sentences that they show: a cut of the very line, or words that somebody wrote.
- `events.json`: the moments a visitor should not miss, eight or ten for a small tree. Name in `who` everyone it happened to, and in `records` everything that tells of it, so that a crossing is one event with a family and three papers, and not four events.
- `accounts.json`: where two sources tell one event differently. Do not choose for the reader: give both, each with its record.
- `groups.json`: only groups that mean something to this family. Name the best one in `settings.json` as `offer`.

Done when no place is reported without a position, or the ones left are named to them, and they have read the story and agreed to it.

### 7. Check the work

1. `npm run check`: nothing to fix, and each “worth a look” either settled or explained to them.
2. `npm run build`, then `npm start`. Open every view at desk and at phone width, in dark and in light. Open the oldest person, someone living, a record with a mark, the longest journey.
3. Take ten claims at random from the story and the profiles and trace each to its record. If one fails, check all of them.
4. Tell them, in a few lines: how many people, how far each line is proven, what is only likely, what you could not find and where it might be.

To put it online, follow “Put it online” in [README.md](README.md). Publishing is their decision each time: say what will be visible and to whom, and wait for a yes. The password is theirs to choose and type.

## Changing the app

`app/` takes `data.json` and `content/*.json`, which the builder writes; edit the builder or the family, never those files. Every person is known in the app by a number: the root is 1, a father is twice his child's number, a mother one more.

- Each file in `content/` belongs to one module of `app/src`, whose first lines say what it means. A new one starts in `builder/format.mjs`, with a plain way to write it down, then `check.mjs`, `make.mjs` and a test.
- Nothing in the code may name a family, a place or a number of people. What differs between families belongs in `settings.json`; add it to `builder/format.mjs`, which the checker and FORMAT.md both follow (`npm run format`), and read it in `app/src/settings.js`.
- `app/vendor/three.bundle.js` holds only the few parts of Three.js that are used. Check `Object.keys(WeaveThree)` before using a class.
- `app/tools/*_check.py` drive the real interface in Chrome and compare what it shows with the data. They need Python with Playwright and Pillow. Build first. Run the ones for what you touched, and `counts.py` after any change to data or groups.
- Look at the result yourself, at phone and desk width, dark and light. A passing check says nothing about how it looks.

Done when `npm test` passes, the checks for what you touched pass, and the demo looks right in the views you changed.
