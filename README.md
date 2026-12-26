# Norn

An open source, interactive family tree for your own genealogy. Give it a GEDCOM file, or point a coding agent such as Claude Code or Codex at [AGENTS.md](AGENTS.md), and it helps you research your family record by record. Every link between parent and child shows how sure it is and what proves it. The name comes from the Norns, who tend the world tree and its threads.

**[Open the live demo](https://matthewpeak.github.io/norn/)** · it runs in the browser, nothing to install, and the family in it is invented

![Every line of the family at once: about three hundred threads winding into one cord of four colors](docs/pictures/threads.jpg)

- **Braid.** Each family line is a ribbon of silk. Two ribbons meet where two people had a child, and they never stop moving.
- **Every thread at once.** Zoom out, and all the lines of the family wind into one cord that ends in you. Press a name and the picture dives along that thread until it comes undone around the person.
- **Fan.** Up to sixteen generations of glass. Press someone, and their part opens.
- **Map.** A globe of the crossings, with places lit by how many of the family lived there. A voyage that a record proves is drawn differently from one that is only likely.
- **Records.** Scans to leaf through and read closely. The line that proves a family link is lit on the page.
- **Timeline and Story.** Whose lives overlapped, event by event, and chapters in which each sentence shows what it rests on.
- **Groups.** Everyone who served, by war, everyone from one country, everyone whose link is proven. A group stays on in every view.
- **As anyone sees it.** A cousin or an aunt says who they are, and the whole tree is told from their side.
- **How sure it is.** Each link is confirmed, probable, from a shared tree, or in conflict, and the tree never hides which.

It runs on a phone, a tablet and a desk, dark or light, and needs no server.

| | |
| --- | --- |
| ![The braid: three generations of ribbons](docs/pictures/braid.jpg) | ![The fan with fourteen generations](docs/pictures/fan.jpg) |
| ![The map](docs/pictures/map.jpg) | ![The timeline](docs/pictures/timeline.jpg) |
| ![The archive of records](docs/pictures/records.jpg) | ![A record with the words that prove a link](docs/pictures/record.jpg) |

<img src="docs/pictures/phone-threads.jpg" width="240" alt="Every thread on a phone"> <img src="docs/pictures/phone-fan.jpg" width="240" alt="The fan on a phone"> <img src="docs/pictures/phone-person.jpg" width="240" alt="A person's profile on a phone">

The family in the pictures and in the live demo is invented: 640 people over 14 generations, with documents drawn for the purpose. Nobody in it ever lived.

## See it run

You need [Node](https://nodejs.org) 20 or later.

```
npm install
npm run build
npm start
```

Then open http://localhost:4321.

## Make it yours

**With a coding agent.** Open this folder with your agent and say:

> Read AGENTS.md, then help me make this tree for my own family.

It will ask who you are and what you have, set up your family, look for records with you, and check its work. [docs/RESEARCH.md](docs/RESEARCH.md) is how it searches: line by line, then wider, into newspapers, courts, land and war papers, and the stories your family tells. Bring what is at hand: a GEDCOM file from a genealogy site, scans, old letters, what your grandmother said.

**By hand.** `npm run new` makes an empty `family/` folder. If you have a GEDCOM file, put it there as `tree.ged`. Then fill in the files as [docs/FORMAT.md](docs/FORMAT.md) describes, with `demo/` as the example, and run:

```
npm run check     says in plain words what is missing or does not fit
npm run build     makes the site in app/dist
```

`family/` is left out of git on purpose, so that it cannot be published by accident. To keep it in git, use a private repository and take the last line out of `.gitignore`.

## Living people

For anyone living, the build leaves out everything but a first name and surname. Anyone born in the last 110 years with no death on record counts as living until you say otherwise. Text and scans are shown as you give them, so read those over yourself.

## Put it online

`app/dist` is the whole site: files that any web host can serve.

- **For the family only.** `npm run vercel` makes a folder `site/` for [Vercel](https://vercel.com), closed behind one shared password. The README inside it has the commands.
- **For everyone.** Upload `app/dist` to any static host, such as Netlify, Cloudflare Pages or GitHub Pages. Everything in it can then be read by anyone, scans included.

## Change it

[DESIGN.md](DESIGN.md) explains the look and what holds it together. `npm test` checks the builder. The code is under the [MIT License](LICENSE); [THIRD_PARTY.md](THIRD_PARTY.md) lists what comes from others.
