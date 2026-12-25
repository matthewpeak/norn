# Norn

An interactive family tree that you can give your own family. The name comes from the Norns, who tend the world tree and its threads.

![The fan: sixteen generations of glass](docs/pictures/fan.jpg)

- **Tree.** A glass fan that holds sixteen generations, or every ancestor on a strand of light, woven together or side by side.
- **Map.** A globe of the journeys, with the crossings that a record proves told apart from those that are only likely.
- **Records.** Scans to leaf through and read closely. A mark on the page shows the very words that prove a link.
- **Timeline and Story.** Whose lives overlapped, and chapters in which each sentence shows what it rests on.
- **Groups.** Everyone who served, by war, everyone from one country, everyone whose link is proven. A group stays on in every view.
- **As anyone sees it.** A cousin or an aunt says who they are, and the whole tree is told from their side.
- **How sure it is.** Each link is confirmed, probable, from a shared tree, or in conflict, and the tree never hides which.

It runs on a phone, a tablet and a desk, dark or light, and needs no server.

| | |
| --- | --- |
| ![The woven tree: four grandparent lines as strands of light](docs/pictures/tree.jpg) | ![The map](docs/pictures/map.jpg) |
| ![The archive of records](docs/pictures/records.jpg) | ![A record with the words that prove a link](docs/pictures/record.jpg) |
| ![The timeline](docs/pictures/timeline.jpg) | ![A chapter of the story](docs/pictures/story.jpg) |

<img src="docs/pictures/phone-tree.jpg" width="260" alt="The tree on a phone"> <img src="docs/pictures/phone-person.jpg" width="260" alt="A person's profile on a phone">

The family in the pictures is the demo: 104 invented people, with sample documents drawn for the purpose. Nobody in it ever lived.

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

It will ask who you are and what you have, set up your family, look for records with you, and check its work. Bring what is at hand: a GEDCOM file from a genealogy site, scans, old letters, what your grandmother said.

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
