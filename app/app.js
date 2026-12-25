import { plain as withoutCopy } from "./src/covers.js"
import { mountCurrent } from "./src/current.js"
import { branchColors, paintLines } from "./src/settings.js"
import { buildFamily, groupScope, lightingYears, peopleAt, tellApart, EVIDENCE } from "./src/data.js"
import { createContext, createTrail, journeyOf } from "./src/context.js"
import { el, button, lineColor, reducedMotion, surface2d, bound, setText, coarse } from "./src/shared.js"
import { formOf, settleDevice, tidy } from "./src/device.js"
import { mountFan } from "./src/fan.js"
import { mountAtlas, readyLand } from "./src/atlas.js"
import { mountTimeline, firstEventIn, cursorAt, spokenCursor, nameEvents, isRough } from "./src/timeline.js"
import { mountRecords } from "./src/records.js"
import { mountReader } from "./src/reader.js"
import { mountStory } from "./src/story.js"
import { mountPanel } from "./src/panel.js"
import { pointOut } from "./src/thread.js"
import { createPassage } from "./src/passage.js"
import { YOU, createViewpoint, mountBySlot, readWho, writeWho } from "./src/viewpoint.js"
import { askWho, whoPage } from "./src/who.js"

const root = document.getElementById("family-tree"),
  $ = (q) => root.querySelector(q),
  all = (q) => [...root.querySelectorAll(q)]
const page = $(".ft-demo"),
  space = $(".ft-space"),
  aside = $("aside"),
  scene = $(".scene"),
  query = $(".lookup input"),
  matches = $(".matches"),
  settings = $(".configure"),
  slider = $(".track input"),
  clock = $(".track canvas"),
  moment = $(".moment")
paintLines(document.documentElement)
const SCREENS = ["Tree", "Map", "Records", "Timeline", "Story"]
const CURRENT_LIMIT = 12
const store = {
  read() {
    try {
      return JSON.parse(localStorage.getItem("family-tree") || "{}") || {}
    } catch {
      return {}
    }
  },
  write(v) {
    const now = JSON.stringify(v)
    if (now === store.written) return
    store.written = now
    try {
      localStorage.setItem("family-tree", now)
    } catch {}
  },
}
const saved = store.read()
// Every visit starts in the Fan. Only a reload in the same tab comes back to the layout it had.
const visit = {
  read() {
    try {
      return sessionStorage.getItem("family-tree-layout")
    } catch {}
  },
  write(v) {
    try {
      sessionStorage.setItem("family-tree-layout", v)
    } catch {}
  },
}
const state = {
  screen: "Tree",
  layout: visit.read() === "Current" ? "Current" : "Fan",
  tab: "Story",
  recordId: null,
  cursor: null, // { id, year, cutoff }: where the Timeline cursor was left. See timelineCursor.
  journeyId: null,
  fullId: null, // a journey shown in full although the year hides it
  scope: "ocean",
  browsing: false, // looking over all journeys, not only the selected person's
  listed: null, // the list the open profile was reached from, in the shape of details
  told: null, // the Timeline event the tree was opened from
  details: false,
  trace: false,
  separated: false,
  light: saved.light === true,
  dates: saved.dates !== false,
  labelCount: saved.labelCount || 15,
  motion: saved.motion !== false,
  by: "line",
  gens: 16,
}
const ink = { brightness: 1.08, glass: 1.19, lightGain: 1, glow: 1 }
let form = "desk" // the layout that fits the page: src/device.js
const narrow = () => form === "phone"
function reform() {
  const next = formOf(root.clientWidth, root.clientHeight),
    changed = next !== form
  form = page.dataset.form = next
  return changed
}
reform()
const device = settleDevice(page, { light: saved.light === true })
let family, // data.json
  view, // who is looking: src/viewpoint.js
  model, ctx, trail, scoped, current, fan, atlas, flow, archive, reader, story, panel
let playing = false,
  raf = 0,
  flash = 0,
  hideTime = 0,
  toastTime = 0,
  reading = null,
  recalled = false, // the page was loaded again, and stands where it was
  tied = null, // the family tie being pointed out: [child, parent]
  pointing = null,
  world

const getJson = async (name) => {
  const r = await fetch(name)
  if (!r.ok) throw new Error(name + " " + r.status)
  return r.json()
}
getJson("data.json")
  .then((family) => {
    withoutCopy(family.plain)
    return start(family)
  })
  .catch((e) => {
    console.error(e)
    $(".loading").textContent = "The family data could not be loaded. Reload the page to try again."
  })

// ---------- what a group or a line leaves in view ----------
function rescope() {
  const g = groupScope(ctx.group, view),
    m = model,
    line = ctx.branch
  // Someone else's ancestors are all there is to see, until they ask for the whole tree.
  const narrowed = !!g || line != null,
    base = view.plain ? null : new Set(view.ancestors.keys())
  // The tree draws the lines itself. Every other view gets the people the two filters leave.
  const shown = line == null ? g?.members || base : new Set((g ? [...g.members] : [...m.people.keys()]).filter((n) => m.get(n)?.branch === line))
  const inside = (ids) => !shown || ids.some((n) => shown.has(n))
  const lives = shown ? m.lives.filter((l) => shown.has(l.personId)) : m.lives
  const alive = Array.from({ length: m.maxYear - m.minYear + 1 }, () => [0, 0, 0, 0])
  for (const l of lives) for (let y = Math.max(l.born, m.minYear); y <= Math.min(l.died, m.maxYear); y++) alive[y - m.minYear][l.branch]++
  const total = m.tally(shown || undefined).total,
    name = [ctx.group?.name, line == null ? "" : m.families[line] + " line"].filter(Boolean).join(", "),
    rough = lives.filter((l) => isRough(m.get(l.personId))).length
  scoped = {
    shown,
    // Who is in view and how many. Every view says it in these words.
    name,
    narrowed,
    count: (narrowed ? total + " of " + m.ancestors : total) + " " + view.nouns,
    members: g?.members || null,
    path: g?.path || null,
    lives,
    alive,
    largest: Math.max(1, ...alive.map((a) => a[0] + a[1] + a[2] + a[3])),
    firstYear: Math.max(1600, Math.min(...lives.map((l) => l.born), m.maxYear) - 4),
    // When the first of them appears in the tree, and in Current, which draws fewer generations.
    begins: Math.min(...[...(shown || m.people.keys())].map(lightAt)),
    beginsNear: Math.min(...[...(shown || m.people.keys())].filter(drawnInCurrent).map(lightAt)),
    // Timeline shows, names and opens events from this one ordered list.
    events: m.events.filter((e) => e.year >= m.minYear && e.year <= m.maxYear && (e.people.length ? inside(e.people) : !shown)),
    sources: m.records.filter((r) => inside(r.people)),
    journeys: m.journeys.filter((j) => inside(j.people)),
    undated: total - lives.length,
    livesNote:
      (name ? name + ": " : "") +
      (lives.length < total
        ? lives.length + " of " + total + " " + view.nouns + " have both dates" + (rough ? ", " + rough + " of them approximate" : "") + ". The rest are left out."
        : (name ? "each" : "Each") + " strand is one life." + (rough ? " " + rough + (rough === 1 ? " has" : " have") + " an approximate date." : "")),
  }
}
// ---------- who is looking ----------
// A link says it first, "/#as=4.5-2", then what this browser remembers. Otherwise the tree is seen as
// the person it was made for. A link never replaces a choice that was made here. It stands after the
// # because that part goes through the sign-in page untouched and is never sent to a server. Once
// read it moves to "?as=4.5-2", where changing views leaves it alone, so a reload keeps it.
let kept = {} // what this browser remembers: { as, name, whole, asked }
function meet() {
  const text = (v) => (typeof v === "string" ? v.trim().slice(0, 40) : ""),
    asked = /^#as=(.*)$/i.exec(location.hash)?.[1] ?? new URLSearchParams(location.search).get("as"),
    link = asked == null ? null : readWho(asked, family.people),
    own = readWho(saved.as, family.people)
  kept = { as: own ? saved.as : link && writeWho(link), name: text(saved.name), whole: saved.whole === true, asked: saved.asked === true || !!link }
  const mine = !link || writeWho(link) === kept.as
  look(link || own || { self: 1 }, mine ? kept : {})
  if (asked != null) address(true)
  return asked != null && !link
}
function look(who, { name, whole }) {
  view = createViewpoint(family.people, who, { name, whole })
  model = buildFamily(family, view)
  model.called = nameEvents(model, tellApart)
  lit = index = null
  lastConfig = null
}
// The address carries the choice, so a reload or a copy of it opens the same way.
function address(arriving) {
  try {
    const url = new URL(location.href)
    if (arriving && /^#as=/i.test(url.hash)) url.hash = ""
    if (view.start) url.searchParams.delete("as")
    else url.searchParams.set("as", writeWho(view.who))
    history.replaceState(history.state, "", url)
  } catch {}
}
const lightAt = (n) => {
  if (n === YOU) return model.maxYear - 10
  if (n < 0) return 27 + Math.max(...view.parents(n).map((k) => (k ? appears(k) : 0)))
  return appears(n)
}
// Nobody is selected when the app opens: it stands on the person who is looking, at the start of the tree.
const opening = () => view.root
// The parts of the page that are made for one way of seeing the tree.
function furnish() {
  // Long names get less around them, so that they and the buttons beside them can all be read.
  page.classList.toggle("long-name", $(".brand").textContent.trim().length > 8)
  page.classList.toggle("long-lines", model.families.some((f) => f.length > 8))
  $(".for-current").textContent =
    model.generations > CURRENT_LIMIT ? "Current draws the nearest " + (CURRENT_LIMIT + (view.skip || 0)) + " of " + (model.generations + (view.skip || 0)) + " generations. Fan draws them all." : ""
  setText($(".seen-as b"), view.label)
  $(".seen-as").setAttribute("aria-label", "Seen as " + view.label + ". Say who you are")
  $(".for-whole").hidden = view.same
  $(".whole").checked = view.whole
  aside.replaceChildren()
  panel = mountPanel(aside, model, {
    onPerson: (n) => openPerson(n),
    onRecord: (r) => openRecord(r),
    onTie: (tie) => openRecord(tie.record, null, tie),
    onShow: (what) => (what === "trace" ? traceInCurrent() : what === "unhide" ? filteredOut()?.[2]() : showInTree()),
    onClose: closePanel,
    onGroup: setGroup,
    onGroups: openGroups,
    onPeople: openPeople,
    onMap: showJourney,
    onYear: jumpYear,
    asSheet: narrow,
    onTab: (t) => (state.tab = t),
    onWhole: showWhole,
  })
  $(".lines").replaceChildren()
  model.families.forEach((label, i) => {
    if (!label) return
    const b = button($(".lines"), "", "Show only the " + label + " line", () => {
      halt()
      Object.assign(state, { trace: false, details: false })
      ctx.setBranch(ctx.branch === i ? null : i)
      change(540)
    }, label)
    b.dataset.of = i
    b.style.setProperty("--tone", branchColors[i])
  })
}
// A group that can be shown on its own. A war that only relatives outside the tree fought in has a page of names and nobody to show.
const groupOf = (id) => model.groups.find((g) => g.id === id && g.people.length) || null
// The context as far as it holds for whoever is looking now.
const fitted = (c, key) => ({
  ...c,
  id: model.get(c.id) ? c.id : view.root,
  group: (c.group && groupOf(c.group.id)) || null,
  branch: key === view.key ? c.branch : null,
})
// See the family as someone else. The views are made again from the new start.
function seeAs(who, { name = kept.name, whole = false, keep = true } = {}) {
  passage.finish()
  halt()
  hide()
  pointing?.end(true)
  shutRecord()
  hideNotice()
  for (const drawing of [current, fan, atlas, flow, archive]) drawing?.destroy()
  // Story has nothing of its own to give back. Hidden, it stops, and a fresh page takes its place.
  const host = $(".story")
  host.hidden = true
  if (lastConfig) story?.update(lastConfig)
  host.replaceWith(host.cloneNode(false))
  current = fan = atlas = flow = archive = story = undefined
  moved.Current = moved.Fan = false
  gone.clear()
  bars = {}
  look(who, { name, whole })
  if (keep) kept = { as: writeWho(who), name, whole, asked: true }
  address()
  drawnPanel = ""
  furnish()
  Object.assign(state, { details: false, trace: false, journeyId: null, fullId: null, recordId: null, browsing: false, told: null, cursor: null, separated: false })
  const stay = ctx.touched && view.slotOf(ctx.id)
  ctx.restore(fitted(ctx.copy(), ""))
  if (!stay) ctx.startAt(opening())
  if (ctx.event && !model.events.some((e) => e.id === ctx.event.id)) ctx.dropEvent()
  rescope()
  if (ctx.group && !scoped.shown?.size) ctx.setGroup(null)
  fitGroup()
  question?.close()
  change(0)
  if (state.motion && !reducedMotion.matches) scene.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 520, easing: "ease-out" })
}
function showWhole(on) {
  const id = ctx.id,
    open = state.details === true
  seeAs(view.who, { name: view.self || view.label === "You" ? kept.name : view.label, whole: on, keep: writeWho(view.who) === kept.as })
  if (open && view.slotOf(id)) openPerson(id, state.tab)
  setText($(".live"), on ? "Showing the whole tree" : "Showing only your ancestors")
}
let question // the first visit's card
const linkTo = (who) => {
  const url = new URL(location.href)
  url.search = ""
  url.hash = "as=" + writeWho(who)
  return url.href
}
function openWho() {
  hide()
  halt()
  shutRecord()
  state.trace = false
  state.details = { key: "who" }
  drawnPanel = ""
  change(420)
  panel.focus()
}
const drawWho = () =>
  whoPage(panel, model, {
    now: view.who,
    name: view.self ? kept.name : view.label === "You" ? "" : view.label,
    link: linkTo,
    onSee(who, name) {
      seeAs(who, { name })
      setText($(".live"), "The tree is now seen as " + view.label + ", " + scoped.count)
    },
  })
function ask() {
  if (kept.asked) return
  const done = () => {
    kept.asked = true
    question = null
    change(0)
  }
  question = askWho(scene, { first: view.label, onFirst: done, onOther: () => (done(), openWho()), onSkip: done })
  change(0) // it shows on the tree alone, whichever view the visitor starts in
}

function start(J) {
  family = J
  const odd = meet()
  ctx = createContext({ id: opening(), year: model.maxYear, placesOf: (n) => model.placesOf(n), onFilter: rescope })
  recalled = ctx.recall({
    firstYear: model.minYear,
    person: (n) => model.get(n),
    group: groupOf,
    event: ({ id, year }) => model.events.find((e) => e.id === id && e.year === year),
  })
  ctx.remember()
  slider.min = model.minYear
  slider.max = model.maxYear
  slider.value = model.maxYear
  rescope()
  if (recalled) fitGroup()
  if (recalled && ctx.touched && !ctx.event) byHand = ctx.id
  furnish()
  reader = mountReader($(".reader"), {
    page,
    nameOf: (n) => model.get(n)?.brief || "",
    metaOf: (n) => [model.get(n)?.relation, model.get(n)?.years].filter(Boolean).join(", "),
    toneOf: (n) => lineColor(model.get(n), state.light),
    onPerson: (n) => openPerson(n),
    onBack: closeRecord,
    onLine: (tie) => (reading?.tie ? closeRecord() : reading && showLine({ ...tie, record: reading.record })),
    onStep: (d) => reading && read(reading.list[(reading.at + d + reading.list.length) % reading.list.length], reading.list, reading, true),
    onTimeline: showEvent,
    onMap: (r, j) => showJourney(j, r.people),
    onReady: () => passage.again(),
  })
  for (const [k, v] of Object.entries(EVIDENCE)) {
    const s = el($(".fan-key"), "span", "", k)
    s.style.setProperty("--tone", v.color)
  }
  wire()
  $(".loading").remove()
  trail = createTrail({ read: stop, show, route: () => route(false) })
  route(true)
  ask()
  if (odd) say("That link does not match this tree. It is shown as " + view.label + " sees it.")
  // The shapes of the land are at hand before anyone asks for the map.
  setTimeout(() => (window.requestIdleCallback || setTimeout)(() => fetchWorld().catch(() => {})), 2500)
}

// ---------- the tree ----------
// Who deserves a name in Current, best first: people a visitor can open something about. Current
// shares its slots between the families and the generations, so the order here is one plain list.
const preferred = () => {
  const inside = scoped.members,
    told = new Set(model.events.filter((e) => e.major && e.personId).map((e) => e.personId)),
    sailed = new Set(model.journeys.filter((j) => j.ocean).flatMap((j) => j.people))
  const score = (p) => {
    const kept = model.recordsOf.get(p.n) || [],
      stories = kept.filter((r) => r.kind === "Story").length
    const found = (p.photo ? 30 : 0) + (model.featured.has(p.n) ? 22 : 0) + 5 * Math.min(4, stories) + 2 * Math.min(6, kept.length) + (told.has(p.n) ? 8 : 0) + (sailed.has(p.n) ? 5 : 0)
    if (!found && !inside) return 0
    // Of two people with as much to open, name the one further back, and one whose link is proven.
    return Math.max(1, found + 5 * p.gen + (p.solid ? 12 : 0) - (p.status === "Conflict" ? 40 : 0))
  }
  return [...model.people.values()]
    .filter((p) => view.drawn(p.n) && p.gen > 2 && p.gen < CURRENT_LIMIT && (!inside || inside.has(p.n)))
    .map((p) => [p.n, score(p)])
    .filter((x) => x[1])
    .sort((a, b) => b[1] - a[1])
    .map((x) => x[0])
}
const drawnInCurrent = (n) => view.depth(n) < CURRENT_LIMIT
const inCurrent = (n) => drawnInCurrent(n) && (!scoped.path || scoped.path.has(n))
function nearestInCurrent(n) {
  n = view.inSlot(view.slotOf(n)) ?? view.root
  while (n !== view.root && !inCurrent(n)) n = view.above(n)
  return n
}
const options = () => ({
  selectedId: view.slotOf(ctx.id) ? nearestInCurrent(ctx.id) : null, // nobody stands in for someone who is not here
  year: ctx.year >= model.maxYear ? null : ctx.year,
  branch: ctx.branch,
  separated: state.separated,
  trace: state.trace && canTrace(),
  light: state.light,
  dates: state.dates,
  labelCount: state.labelCount,
  motion: state.motion && !reducedMotion.matches,
  link: tied,
  ...ink,
})
// For someone who joins the tree far back: how many generations lie between them and the first row.
function gapNote() {
  const gaps = view.keys().filter((n) => n > 0).map((n) => view.between(n).length),
    [least, most] = [Math.min(...gaps), Math.max(...gaps)]
  return most ? (least < most ? least + " to " + most : most) + (most === 1 ? " generation between" : " generations between") : ""
}
function plantCurrent() {
  current?.destroy()
  const people = view
    .keys()
    .map(model.get)
    .filter((p) => !scoped.path || scoped.path.has(p.n))
    .map((p) => ({
      id: p.n,
      name: p.brief,
      shortName: p.short,
      parents: view.parents(p.n).map((k) => (k != null && (!scoped.path || scoped.path.has(k)) ? k : null)),
      birthYear: lightAt(p.n),
      deathYear: p.died,
      dateLabel: p.status === "Living" ? "" : p.years,
      note: p.n === YOU ? gapNote() : "",
    }))
  current = mountCurrent($(".mount"), {
    THREE: window.WeaveThree,
    people,
    rootId: view.root,
    skip: view.skip,
    generations: CURRENT_LIMIT,
    grouped: !!scoped.members,
    nameApart: (ids) => tellApart(ids.map(model.get)),
    initial: { ...options(), preferredIds: preferred() },
    onSelect: (id) => openPerson(id),
    onBackground: () => (state.details || state.trace) && backToTree(),
    onLost: () => lost("Current"),
    onMoved: (away) => {
      moved.Current = away
      mark()
    },
  })
  current.scope = ctx.group?.id || ""
}
function fanPad() {
  const a = scene.getBoundingClientRect(),
    b = space.getBoundingClientRect()
  return { top: Math.round(a.top - b.top), bottom: Math.round(b.bottom - a.bottom), left: 0, right: 0 }
}
// Phones and iPads take the graphics away from an app that has been in the background for a while.
// What was lost is built again, where it was, as soon as it can be seen.
const moved = { Current: false, Fan: false }
const mark = () => page.classList.toggle("moved", moved[state.layout]) // the way back shows once it is needed
const gone = new Set()
function lost(what) {
  gone.add(what)
  if (!document.hidden) setTimeout(revive, 60)
}
function revive() {
  if (!gone.size || document.hidden) return
  const spot = viewOf(state.screen)?.where?.()
  if (gone.has("Current")) current = current?.destroy()
  if (gone.has("Fan")) fan = fan?.destroy()
  if (gone.has("Map")) atlas = atlas?.destroy()
  gone.clear()
  drawTree(0)
  drawViews()
  if (spot && !reading) viewOf(state.screen)?.place?.(spot)
}
document.addEventListener("visibilitychange", revive)
// Views out of sight give their drawing surfaces back after a time, on phones and iPads.
const rested = tidy(() => {
  for (const view of [current, fan, atlas, flow]) view?.rest?.()
}, coarse)
function drawTree(ms) {
  const tree = state.screen === "Tree",
    showing = tree && state.layout === "Current" && !reading,
    fanning = tree && state.layout === "Fan" && !reading
  $(".mount").hidden = !(tree && state.layout === "Current")
  $(".fanstage").hidden = !fanning
  mark()
  current?.cover(!!reading)
  if (showing) {
    if (!current || current.scope !== (ctx.group?.id || "")) plantCurrent()
    else current.update({ ...options(), selectedSlot: null }, state.motion ? ms : 0)
  }
  if (fanning && !fan) fan = mountBySlot(mountFan, $(".fanstage"), model, { onSelect: (n) => openPerson(n), onBackground: () => (state.details || state.trace) && backToTree(), onLost: () => lost("Fan"), onMoved: (away) => { moved.Fan = away; mark() } }, lightAt)
  fan?.update({
    shown: fanning,
    pad: fanning ? fanPad() : undefined,
    // Current always marks the selected person, so Fan does too.
    id: ctx.id === view.root ? 0 : ctx.id,
    trace: (state.details || state.trace) && canTrace(),
    year: ctx.year >= model.maxYear ? null : ctx.year,
    light: state.light,
    motion: state.motion,
    members: scoped.members,
    path: scoped.path,
    branch: ctx.branch,
    by: state.by,
    gens: state.gens,
    link: tied,
  })
}

// ---------- drawing the page ----------
let lastConfig = null
function drawViews() {
  const { journey, later } = journeyOf(scoped.journeys, { ids: ctx.places, year: ctx.year, journeyId: state.journeyId })
  if (journey && !state.browsing && state.scope !== "all" && state.scope !== journey.kind) state.scope = scopeOf(journey)
  const config = {
    ...state,
    ...ink,
    ...scoped,
    // The context, as plain values.
    id: ctx.id,
    places: ctx.places,
    touched: ctx.touched,
    year: ctx.year,
    eventId: ctx.event?.id ?? null,
    eventYear: ctx.event?.year ?? null,
    group: ctx.group,
    branch: ctx.branch,
    members: scoped.shown,
    lineOf: (n) => model.get(n)?.branch ?? null,
    noun: view.noun,
    nouns: view.nouns,
    outside: view.mine(ctx.id) ? "" : "Not one of your ancestors.",
    filter: [ctx.group?.id, ctx.branch].join("|"),
    journey, // the selected person's own, or null
    later, // the year hides it
    full: !!journey && state.fullId === journey.id,
    playing,
    cursor: state.screen === "Timeline" ? timelineCursor() : null,
    person: model.get(ctx.id),
    motion: state.motion && !reading,
    nameOf: (n) => model.get(n)?.brief || "",
  }
  lastConfig = config
  if (state.screen === "Map" || atlas) needAtlas(config)
  flow ??= state.screen === "Timeline" && mountTimeline($(".vx-timeline"), {
    called: model.called,
    families: model.families,
    colors: branchColors,
    minYear: model.minYear,
    maxYear: model.maxYear,
    onSelect: selectEvent,
    onYear: selectYear,
    onLine: selectLine,
    // For a drag that the system takes back.
    hold: () => ({ context: ctx.copy(), cursor: state.cursor }),
    putBack(held) {
      ctx.restore(held.context)
      state.cursor = held.cursor
      drawMove()
    },
    onOpen: (item, event) => (event && item.record ? openRecord(item.record) : item.personId && openPerson(item.personId)),
  })
  if (!flow) flow = undefined
  flow?.update(config)
  archive ??=
    (state.screen === "Records" &&
      mountRecords($(".vx-records"), {
        maxYear: model.maxYear,
        onSelect(d) {
          halt()
          state.recordId = d.id
        },
        onRead: (d, list) => openRecord(d, list),
        onAllYears: everyYear,
      })) ||
    undefined
  archive?.update(config)
  story ??= (state.screen === "Story" && mountStory($(".story"), model, { onPerson: (n) => openPerson(n), onRecord: (r) => openRecord(r, model.stories.includes(r) ? undefined : [r]), onMap: showJourney, onPeople: openPeople })) || undefined
  story?.update(config)
}
let loadingWorld = false,
  fetched
const fetchWorld = () =>
  (fetched ??= Promise.all([getJson("countries-50m.json"), getJson("states-10m.json").catch(() => null)])
    .then((w) => readyLand(...w))
    .catch((e) => {
      fetched = null
      throw e
    }))
function needAtlas(config) {
  if (atlas) return atlas.update(config)
  if (world) {
    atlas = mountAtlas($(".vx-map"), {
      THREE: window.WeaveThree,
      land: world,
      onSelect: (j) => {
        halt()
        chooseJourney(j)
        change(0)
      },
      onOpen(j, n) {
        if (j) state.journeyId = j.id
        openPerson(n)
      },
      onPlace: openPlace,
      onScope(key) {
        // Someone with no journey of this kind stays selected while the others are looked over.
        const own = scoped.journeys.filter((j) => j.people.some((n) => ctx.places.includes(n)) && (key === "all" || key === j.kind))
        const { journey } = journeyOf(own, { ids: ctx.places, year: ctx.year, journeyId: state.journeyId })
        Object.assign(state, { scope: key, journeyId: journey?.id || null, browsing: !journey && ctx.touched })
        change(0)
      },
      recordOf: recordOfJourney,
      onLost: () => lost("Map"),
      onRecord: (r) => openRecord(r),
      onFull(j) {
        state.fullId = j?.id || null
        change(0)
      },
      onBrowse(on) {
        Object.assign(state, { browsing: on, scope: on ? "all" : state.scope })
        change(0)
      },
    })
    return atlas.update(config)
  }
  if (loadingWorld) return
  loadingWorld = true
  // Drawing the land for the first time takes a moment, so it waits until a passage is under way.
  fetchWorld()
    .then(async (w) => {
      await passage.shown()
      world = w
      drawViews()
      if (landed) land()
      passage.again()
    })
    .catch((e) => {
      console.error(e)
      loadingWorld = false
      passage.finish()
      setText($(".live"), "The map could not be loaded.")
    })
}
// The bars change only with the group, the line or the size. Each year then shows more of them lit.
let bars = {}
function drawBars(w, h) {
  const sheet = document.createElement("canvas"),
    g = surface2d(sheet, w, h),
    spacing = Math.max(2, Math.round(w / 125))
  for (let x = 2; x < w - 2; x += spacing) {
    let y = h - 3
    const counts = scoped.alive[Math.round(((x - 2) / (w - 4)) * (model.maxYear - model.minYear))]
    for (let b = 0; b < 4; b++) {
      const hh = ((h - 7) * counts[b]) / scoped.largest
      if (hh <= 0) continue
      g.fillStyle = branchColors[b]
      g.fillRect(x, y - hh, spacing * 0.78, hh + 0.1)
      y -= hh
    }
  }
  bars = { sheet, spacing, w, h, of: scoped.alive, dpr: devicePixelRatio, g: surface2d(clock, w, h) }
}
function band() {
  if (!model) return
  // Nothing resizes this without the observer saying so, and asking would make the page lay itself out.
  const w = bars.w || clock.clientWidth,
    h = bars.h || clock.clientHeight
  if (!w) return
  if (bars.w !== w || bars.h !== h || bars.of !== scoped.alive || bars.dpr !== devicePixelRatio) drawBars(w, h)
  const { g, sheet, spacing } = bars,
    first = model.minYear,
    last = model.maxYear,
    // On Timeline this control is the cursor. The bars stay lit up to the cutoff.
    cursor = state.screen === "Timeline" ? timelineCursor() : null,
    year = cursor?.year ?? ctx.year,
    along = (y) => 2 + ((w - 4) * (y - first)) / (last - first),
    lit = Math.min(w, 2 + spacing * (1 + Math.floor((along(ctx.year) - 2) / spacing))),
    scale = sheet.width / w
  g.clearRect(0, 0, w, h)
  g.fillStyle = state.light ? "#19233333" : "#ffffff26"
  g.fillRect(1, h - 3, w - 2, 1)
  g.drawImage(sheet, 0, 0, lit * scale, sheet.height, 0, 0, lit, h)
  if (lit < w) {
    g.globalAlpha = 0.23
    g.drawImage(sheet, lit * scale, 0, sheet.width - lit * scale, sheet.height, lit, 0, w - lit, h)
    g.globalAlpha = 1
  }
  g.fillStyle = state.light ? "#0c0d11" : "#fff"
  g.fillRect(Math.min(w - 2, along(year) - 1), 0, 2, h)
  slider.value = year
  slider.setAttribute("aria-valuetext", cursor ? spokenCursor(scoped.events, cursor) : String(year))
  setText($(".year"), String(year))
  $(".year").setAttribute("aria-label", "Year " + year + (ctx.year < last ? ". Show every year" : ctx.kept != null ? ". Back to " + ctx.kept : ""))
}
function playback() {
  const show = ctx.year !== model.maxYear && (playing || flash) && state.screen === "Tree" && !state.details && !state.trace && !reading
  moment.hidden = !show
  moment.classList.toggle("on-fan", state.layout === "Fan" && squat)
  if (current && !$(".mount").hidden && moment.dataset.live !== String(!!show)) {
    moment.dataset.live = String(!!show)
    current.update({ showYear: !!show }, 0)
  }
  if (!show) return
  const event = scoped.events.findLast((e) => e.year <= ctx.year && ctx.year - e.year < (playing ? 12 : 4) && (e.major || (ctx.group && e.record?.kind === "Story")))
  const total = scoped.alive[ctx.year - model.minYear].reduce((a, b) => a + b, 0)
  setText($(".moment strong"), String(ctx.year))
  setText($(".moment span"), event ? event.headline : "")
  setText($(".moment small"), total + " " + (total === 1 ? view.noun : view.nouns) + " living")
}
// The one main action of a profile. On screen in Current it is the line itself; in Fan it is the way
// to that line; from any other view it is the way back to the tree.
function panelAction() {
  const n = ctx.id,
    { brief } = model.get(n)
  if (state.screen !== "Tree" || reading || n === view.root) return ["Show in tree", "Show " + brief + " in the tree"]
  const filtered = filteredOut()
  if (filtered) return [filtered[1], filtered[0] + " " + filtered[1], "unhide"]
  if (state.layout === "Fan") return ["Trace in Current", "Trace the line of " + brief + " in Current", "trace"]
  if (!drawnInCurrent(n)) return ["See in Fan", "See " + brief + " in Fan"]
  return ["Trace line", "Trace the line from " + brief + " to " + view.toStart, "trace"]
}
let squat = false // the picture is not much wider than it is tall. Read when its size changes, never in a frame.
let drawnPanel = "",
  opener = null // what was pressed to open the panel, which gets the focus back
function drawPanel() {
  const kind = state.details
  if (kind && aside.hidden) opener = adrift() || document.activeElement === query ? null : document.activeElement
  aside.hidden = !kind
  if (!kind) {
    drawnPanel = ""
    panel.tall(false)
    return
  }
  panel.light = state.light
  const key = [kind === true ? ctx.id + "<" + (state.listed?.key || "") : kind.key, state.light, ctx.group?.id, ctx.branch, panelAction().join("|")].join("|")
  if (key === drawnPanel) return
  drawnPanel = key
  if (kind === true) panel.person(ctx.id, state.tab, panelAction(), wayBack())
  else if (kind.key === "who") drawWho()
  else if (kind.place) panel.place(kind.place, scoped.shown)
  else if (kind.key.startsWith("people")) panel.people(kind.group, ctx.group)
  else panel.groups(ctx.group, kind.of)
  panel.fit()
}
function draw(ms = 700) {
  const tree = state.screen === "Tree",
    showing = tree && state.layout === "Current"
  page.classList.toggle("day", state.light)
  device.tint(state.light)
  document.documentElement.style.colorScheme = state.light ? "light" : "dark"
  document.body.style.background = state.light ? "#f9f8f5" : "#06070a"
  page.classList.toggle("vx-dated", ["Map", "Records", "Timeline"].includes(state.screen))
  page.classList.toggle("sheet", !!state.details)
  page.classList.toggle("on-tree", tree || state.screen === "Map")
  page.classList.toggle("fan-mode", tree && !showing)
  page.classList.toggle("record-open", !!reading)
  if (page.dataset.screen !== state.screen) rested()
  page.dataset.screen = state.screen
  $(".layouts").hidden = !tree || !!reading
  for (const view of all("[data-screen].vx-view, .story")) {
    view.hidden = view.dataset.screen !== state.screen
    view.classList.toggle("vx-still", !state.motion)
    view.inert = !!reading
  }
  $(".for-names").hidden = !(showing || state.screen === "Timeline")
  $(".for-dates").hidden = !showing
  $(".for-current").hidden = !showing
  all(".for-fan").forEach((n) => (n.hidden = !(tree && !showing)))
  if (state.by !== "proof") $(".fan-key").hidden = true
  $(".tools").hidden = !tree || !!reading
  $(".spread").hidden = !showing
  $(".trace").hidden = !tree || (ctx.id === view.root && !state.trace) // nobody chosen, so no line to trace
  $(".actions").hidden = state.trace && showing
  setText($(".trace span"), state.trace ? "All lines" : showing ? "Trace line" : "Trace in Current")
  setText($(".spread span"), state.separated ? "Weave" : "Separate")
  $(".spread").setAttribute("aria-label", state.separated ? "Weave lines" : "Separate lines")
  $(".spread").setAttribute("aria-pressed", String(state.separated))
  $(".dates").checked = state.dates
  $(".motion").checked = state.motion
  $(".light").checked = state.light
  $(".name-count").value = state.labelCount
  $(".fan-by").value = state.by
  $(".fan-gens").value = String(state.gens)
  setText($(".configure output"), String(state.labelCount))
  all(".views button").forEach((b) => (b.textContent === state.screen ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")))
  all(".layouts button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.layout === state.layout)))
  all(".lines button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.of === ctx.branch)))
  if (question) question.node.hidden = !tree || !!reading || !!state.details || state.trace || playing
  const g = ctx.group
  setText($(".counts"), scoped.count)
  const sure = model.everyone.status.Confirmed.length + " confirmed · " + model.everyone.status.Probable.length + " probable"
  setText($(".more"), scoped.narrowed ? "" : sure)
  $(".scope").setAttribute("aria-label", scoped.count + (scoped.narrowed ? "" : ", " + sure.replace(" ·", ",")) + ". Groups: choose which people to see")
  $(".scope").setAttribute("aria-expanded", String(!!state.details?.key?.startsWith("groups")))
  // The tree shows a line chosen alone on its own buttons. Everything else is named here.
  const named = !!scoped.name && !(tree && !g)
  $(".groupbar").hidden = !named
  page.classList.toggle("grouped", named)
  if (named) {
    setText($(".groupname"), scoped.name)
    setText($(".groupbar span"), scoped.count)
  }
  drawPanel()
  notice()
  drawTree(ms)
  drawViews()
  band()
  playback()
}
// Why the tree cannot show the selected person, and the button that would. Someone who is only
// too far back for Current can still be traced as far as it draws.
const canTrace = () => !outside()
const appears = (n) => (lit ??= lightingYears(model))(n)
let lit
// What leaves the selected person out for good. A year does not: a traced line stays, drawn as far
// as it goes in that year.
function outside() {
  const n = ctx.id,
    p = model.get(n),
    line = ctx.branch,
    slot = view.slotOf(n)
  if (!slot) return [p.short + " is not one of your ancestors.", "Show the whole tree", () => showWhole(true)]
  if (scoped.path && !scoped.path.has(n)) return [p.short + " is not in this group.", "Show everyone", () => (ctx.setGroup(null), change(500))]
  if (line != null && slot > 1 && (slot < 4 ? slot - 2 !== line >> 1 : p.branch !== line))
    return [p.short + " is not on the " + model.families[line] + " line.", "Show every line", () => (ctx.setBranch(null), change(500))]
  return null
}
function filteredOut() {
  const n = ctx.id,
    p = model.get(n),
    out = outside()
  if (out) return out
  if (ctx.year < model.maxYear && appears(n) > ctx.year)
    return [p.born ? p.short + " was born in " + p.born + ", after " + ctx.year + "." : "No birth year is known for " + p.short + ", so " + ctx.year + " leaves them out.", "Show every year", everyYear]
  return null
}
function hiddenInTree() {
  const n = ctx.id,
    p = model.get(n),
    filtered = filteredOut()
  if (filtered) return filtered
  if (state.layout === "Current" && !drawnInCurrent(n)) {
    const more = view.depth(n) - view.depth(nearestInCurrent(n))
    return [p.short + " is " + more + (more === 1 ? " generation" : " generations") + " further back than Current draws.", "See in Fan", showInFan]
  }
  return null
}
function notice() {
  const box = $(".notice"),
    why = state.screen === "Tree" && (state.details === true || state.trace) && !reading && hiddenInTree()
  // A year before anyone in view was born leaves an empty tree. The years play through such times by themselves.
  const empty = state.screen === "Tree" && !why && !playing && !reading && ctx.year < (state.layout === "Current" ? scoped.beginsNear : scoped.begins)
  const e = state.screen === "Tree" && state.trace && !state.details && !reading && state.told === ctx.event?.id && scoped.events.find((e) => e.id === state.told)
  page.classList.toggle("told", !why && !!e)
  if (why) say(...why, true)
  else if (empty && ctx.year >= scoped.begins) say("Everyone here who was born by " + ctx.year + " is further back than Current draws.", "Show every year", everyYear, true)
  else if (empty) say((ctx.branch != null ? "Nobody here" : ctx.group ? "Nobody in this group" : "Nobody in the tree") + " was born yet in " + ctx.year + ".", "Show every year", everyYear, true)
  else if (e) say((e.headline.includes(e.year) ? "" : e.year + "  ·  ") + e.headline, "Back to Timeline", () => (trail.from?.screen === "Timeline" ? trail.back() : go("Timeline")), true)
  else if (box.dataset.stay) {
    box.hidden = true
    delete box.dataset.stay
  }
}
function say(text, action, go, stay) {
  const box = $(".notice")
  clearTimeout(toastTime)
  box.hidden = false
  setText(box.firstElementChild, text)
  const b = box.lastElementChild
  b.hidden = !action
  setText(b, action || "")
  b.onclick = go || null
  if (stay) box.dataset.stay = "1"
  else {
    delete box.dataset.stay
    toastTime = setTimeout(() => (box.hidden = true), 5200)
  }
}
// Keyboard focus goes with the visitor. When what held it has gone from the page, it moves to the
// name in the open panel, else to the name the view leads with, else to the view's own button.
const adrift = () => {
  const at = document.activeElement
  return !at || at === document.body || !!at.closest("[hidden], [inert]")
}
let landed = null // the button that holds focus only until the map has loaded
function land() {
  if (!adrift() && document.activeElement !== landed) return
  landed = null
  if (state.details) return panel.focus()
  if (reading) return
  const seen = (q) => [...hostOf(state.screen).querySelectorAll(q)].find((b) => !b.disabled && b.offsetParent && !b.closest("[inert]")),
    name = seen(state.screen === "Tree" ? '.pc-person[aria-pressed="true"]' : ".vx-name"),
    tab = $('.views [aria-current="page"]')
  if (!name && state.screen === "Map" && !atlas) landed = tab
  ;(name || tab).focus({ preventScroll: true })
}
function change(ms = 700) {
  const held = document.activeElement !== document.body
  draw(ms)
  if (held && adrift()) land()
  visit.write(state.layout)
  store.write({ light: state.light, dates: state.dates, labelCount: state.labelCount, motion: state.motion, ...kept })
}

// ---------- moving between things ----------
function halt() {
  cancelAnimationFrame(raf)
  clearTimeout(hideTime)
  const was = playing
  playing = false
  flash = 0
  $(".play").setAttribute("aria-label", "Play history")
  $(".play path").setAttribute("d", "M7 4v16l13-8z")
  moment.hidden = true
  if (moment.dataset.live === "true") {
    moment.dataset.live = "false"
    current?.update({ showYear: false }, 0)
  }
  return was
}
function hide() {
  if (document.activeElement === query) query.blur()
  query.value = ""
  matches.hidden = true
  query.setAttribute("aria-expanded", "false")
  settings.hidden = true
  $(".adjust").setAttribute("aria-expanded", "false")
}
// Everything needed to stand here again. src/context.js explains the shape.
const viewOf = (screen) => ({ Tree: state.layout === "Fan" ? fan : current, Map: atlas, Records: archive, Timeline: flow, Story: story })[screen]
// The cinematic part of changing views. The app never waits for it: src/passage.js.
const passage = createPassage(page, { allowed: () => state.motion && !reducedMotion.matches && !document.hidden, light: () => state.light })
const hostOf = (screen) => (screen === "Tree" ? $(state.layout === "Fan" ? ".fanstage" : ".mount") : $('section[data-screen="' + screen + '"]'))
function followed(coming) {
  const host = reading ? $(".reader") : hostOf(state.screen),
    seen = reading ? reader.carry(coming, ctx.id) : viewOf(state.screen)?.carry?.(coming)
  if (!seen) return { host, wait: coming && state.screen === "Map" && !atlas ? 4000 : 0 }
  // Only the selected person is ever followed. Current shows the nearest it draws of someone further back.
  if (seen.wait) return { ...seen, host }
  const id = !reading && state.screen === "Tree" && nearestInCurrent(ctx.id) === seen.id ? ctx.id : seen.id
  const later = [...(seen.later || []), $(".notice")]
  return { ...seen, host, later, id: model.placesOf(id ?? 0)?.[0] ?? id, name: id === seen.id ? seen.name : null, words: model.get(ctx.id).brief, tone: lineColor(model.get(ctx.id), state.light) }
}
const depart = (also = []) => passage.leave(reading ? $(".reader") : hostOf(state.screen), followed(false), also)
function stop() {
  const { screen, layout, trace, separated, details, listed, tab, journeyId, fullId, scope, browsing, recordId, cursor, told } = state
  return {
    ...{ screen, layout, trace, separated, details, listed, tab, journeyId, fullId, scope, browsing, recordId, cursor, told },
    context: ctx.copy(),
    as: view.key,
    record: reading && { id: reading.record.id, list: reading.list.map((r) => r.id), label: reading.label, step: reading.step, tie: reading.tie },
    spot: viewOf(screen)?.where?.() || null,
    sheet: details ? panel.where() : null,
  }
}
function show(to, left) {
  const closes = reading && state.screen === "Map" && to.screen === "Map",
    moves = !to.record && (closes || (!reading && to.screen !== state.screen))
  if (moves) depart(to.details ? [] : [aside])
  else passage.finish()
  halt()
  hide()
  pointing?.end(true)
  const focus = reading?.focus
  shutRecord(!moves)
  const { record, spot, sheet, as, ...rest } = to,
    context = fitted(to.context, as)
  delete rest.context
  ctx.restore(context)
  Object.assign(state, rest)
  drawnPanel = ""
  hideNotice()
  change(0)
  // Back in the deck, the record last read is the one in front, not the one the reading began with.
  const last = to.screen === "Records" && !record && left?.screen === "Records" && left.record?.id
  if (last) state.recordId = last
  if (spot) viewOf(state.screen)?.place?.(last ? { ...spot, chosen: last } : spot)
  if (sheet) panel.stand(sheet)
  const tie = left?.record?.tie
  if (record) read(model.recordById.get(record.id), record.list.map((id) => model.recordById.get(id)), { label: record.label, step: record.step, tie: record.tie })
  else if (sheet && to.details !== true && left?.details === true) aside.querySelector('.kinrow[data-n="' + left.context.id + '"]')?.focus({ preventScroll: true })
  else if (tie && sheet) aside.querySelector('[data-tie="' + tie.child + "-" + tie.parent + '"]')?.focus({ preventScroll: true })
  else if (focus?.isConnected) focus.focus({ preventScroll: true })
  land()
  // Back from the record that proves a tie, however the visitor came back.
  if (tie && !record && state.screen === "Tree") showTie(tie)
  if (moves) passage.arrive(() => followed(true))
}
// set: what this move chooses, applied once the stop being left is written down. Without it the
// visitor is only changing view, and comes back to that view as they left it.
function go(name, set) {
  const here = state.screen === name && !reading,
    moment = state.screen === "Timeline" && !reading && name === "Tree"
  if (!here) {
    trail.leave("#" + name.toLowerCase())
    if (reading) passage.finish()
    else depart([aside])
  }
  halt()
  hide()
  shutRecord()
  Object.assign(state, { screen: name, details: false, trace: false, told: here ? state.told : null })
  hideNotice()
  const before = !here && !set && trail.last(name),
    same = before && before.as === view.key && ["id", "group", "branch"].every((k) => before.context[k] === ctx[k])
  if (set) set()
  else if (same) state.trace = before.trace
  // From a moment in Timeline the tree opens on the person it is about, with their line lit.
  if (moment && ctx.touched && ctx.id !== view.root && !(same && before.context.event?.id === ctx.event?.id)) {
    state.trace = true
    state.told = ctx.event?.id || null
  }
  if (name === "Records" && !here) meetRecords()
  change()
  if (same && before.spot && before.layout === state.layout && before.journeyId === state.journeyId) viewOf(name)?.place?.(before.spot)
  if (!here) passage.arrive(() => followed(true))
}
function hideNotice() {
  clearTimeout(toastTime)
  $(".notice").hidden = true
  delete $(".notice").dataset.stay
}
// Records opens on the chosen event's own record. If the selected person has none, it says so.
function meetRecords() {
  const own = scoped.sources.find((r) => ctx.event?.id === "s-" + r.id && (r.year ?? 0) <= ctx.year)
  if (own) state.recordId = own.id
  if (!ctx.touched || ctx.id === view.root) return
  const name = model.get(ctx.id).short,
    mine = scoped.sources.filter((r) => r.people.includes(ctx.id))
  if (mine.some((r) => r.year == null || r.year <= ctx.year)) return
  if (mine.length) say("The records of " + name + " begin in " + Math.min(...mine.map((r) => r.year)) + ".", "Show every year", everyYear)
  else say("No record here names " + name + ".")
}
function route(first) {
  const raw = decodeURIComponent(location.hash.slice(1)),
    [key, value] = raw.split("="),
    low = key.toLowerCase()
  // A link opened in a page that is already here.
  if (low === "as" && !first) {
    const who = readWho(value, family.people)
    address(true)
    return who ? seeAs(who, { name: writeWho(who) === kept.as ? kept.name : "", keep: !kept.as }) : change(0)
  }
  // A link to a person opens their profile. After a reload the same address opens the profile of
  // whoever was chosen since, so it neither closes a profile nor undoes a later choice.
  const again = first && recalled && ctx.touched && performance.getEntriesByType?.("navigation")[0]?.type !== "navigate"
  if (low === "person" && model.people.has(+value)) {
    change(0)
    return openPerson(again ? ctx.id : +value)
  }
  if (low === "record" && model.recordById.has(value)) {
    halt()
    hide()
    Object.assign(state, { screen: "Records", details: false, trace: false })
    change(0)
    return read(model.recordById.get(value), null, { label: "Records" })
  }
  if (low === "fan") state.layout = "Fan"
  if (low === "current") state.layout = "Current"
  const name = low === "docs" ? "Records" : SCREENS.find((s) => s.toLowerCase() === low) || "Tree"
  if (!first && name === state.screen && !reading) return change(0)
  halt()
  hide()
  shutRecord()
  Object.assign(state, { screen: name, details: false, trace: false })
  hideNotice()
  change(0)
}
// Select a person. What the views had chosen for someone else is let go.
function choose(n) {
  ctx.pickPerson(n)
  state.browsing = false
  if (!scoped.journeys.find((j) => j.id === state.journeyId)?.people.some((k) => ctx.places.includes(k))) state.journeyId = state.fullId = null
  if (!model.recordById.get(state.recordId)?.people.includes(n)) state.recordId = null
}
// A journey can belong to several people. The selected one stays selected if it is theirs.
function chooseJourney(j, about = []) {
  const n = j.people.some((n) => ctx.places.includes(n)) ? ctx.id : about.find((n) => j.people.includes(n)) || j.personId
  if (n !== ctx.id || !ctx.touched) choose(n)
  Object.assign(state, { journeyId: j.id, details: false, browsing: false })
  if (state.scope !== "all" && state.scope !== j.kind) state.scope = scopeOf(j)
}
// The scanned record that dates a journey: made in the year of its later or earlier event, and
// naming the person it is told about.
function recordOfJourney(j) {
  const { n, first, year } = j.as(ctx.id),
    who = model.placesOf(n),
    fit = (r) => (r.year === year ? 2 : 0) + (r.top ? 1 : 0)
  return scoped.sources
    .filter((r) => r.images.length && r.year && r.year <= ctx.year && (r.year === year || r.year === first) && !["Story", "Photo"].includes(r.kind) && r.people.some((k) => who.includes(k)))
    .sort((a, b) => fit(b) - fit(a))[0]
}
const scopeOf = (j) => (j.kind === "europe" ? "all" : j.kind)
function openPerson(n, tab = "Story") {
  n = +n
  if (n === YOU) return openWho()
  if (view.extra.has(n)) return say("This side of your family is not in the tree.")
  if (!model.people.has(n)) return
  hide()
  halt()
  const p = model.get(n),
    from = state.details
  // From a list, the list is a stop of its own, so Back returns to it. The profile keeps a way back
  // to it too, for as long as one person leads to the next.
  if (from && from !== true && from.key !== "who") {
    trail.leave()
    state.listed = from
  } else if (from !== true) state.listed = null
  choose(n)
  byHand = n
  Object.assign(state, { tab, details: true })
  state.trace = state.screen === "Tree" && n !== view.root
  if (view.depth(n) >= state.gens) state.gens = 16
  setText($(".live"), p.brief + ", " + p.relation)
  change(920)
  if (state.screen === "Tree" && state.layout === "Fan") fan.fly(n, 1100)
}
// How the profile leads back to the list it was opened from: [its name, the way].
function wayBack() {
  const it = state.listed
  if (!it) return null
  const name = it.place ? it.place.label : it.key.startsWith("people") ? it.group?.name || (view.plain ? "Everyone" : "Your ancestors") : it.of ? groupOf(it.of)?.name : "Groups"
  return [
    name || "Groups",
    () => {
      if (trail.from?.details?.key === it.key) return trail.back()
      state.details = it
      state.trace = false
      change(420)
      panel.focus()
    },
  ]
}
function openPlace(p) {
  hide()
  halt()
  state.trace = false
  state.details = { place: p, key: "place" + p.i }
  change(0)
}
function openGroups(of) {
  // "of" opens a group that has groups of its own, one level down.
  const key = typeof of === "string" ? "groups-" + of : "groups"
  hide()
  halt()
  state.trace = false
  state.details = state.details?.key === key ? false : { key, of: key === "groups" ? "" : of }
  change(420)
  if (state.details) panel.focus()
}
// The people behind a count. Without a group, everyone.
function openPeople(id) {
  hide()
  halt()
  state.trace = false
  state.details = { group: model.groups.find((g) => g.id === id) || null, key: "people-" + (id || "all") }
  change(420)
  panel.focus()
}
function setGroup(id) {
  const g = groupOf(id)
  halt()
  state.details = false
  state.trace = false
  // A line none of the group belongs to would leave nothing to see.
  if (!g || !g.spots.some((n) => model.get(n).branch === ctx.branch)) ctx.setBranch(null)
  ctx.setGroup(g)
  if (g && !ctx.touched && !g.spots.includes(ctx.id)) ctx.startAt(view.root)
  if (ctx.event && !scoped.events.some((e) => e.id === ctx.event.id)) ctx.dropEvent()
  shutRecord()
  fitGroup()
  setText($(".live"), scoped.name ? "Showing " + scoped.name + ", " + scoped.count : "Showing everyone")
  change(500)
  if (g && ctx.touched && !scoped.path.has(ctx.id)) say(model.get(ctx.id).short + " stays selected, but is not in this group.")
}
// Sets the views so that the group has something to show in each.
function fitGroup() {
  const g = ctx.group
  if (g && Math.max(...g.spots.map(view.depth).filter(Number.isFinite)) >= state.gens) state.gens = 16
  // A group with nobody near enough for Current opens in Fan, which draws every generation.
  if (g && state.layout === "Current" && !g.spots.some(drawnInCurrent)) state.layout = "Fan"
  if (scoped.journeys.length && !scoped.journeys.some((j) => j.kind === state.scope)) state.scope = ["ocean", "land"].find((k) => scoped.journeys.some((j) => j.kind === k)) || "all"
}
function closePanel() {
  state.details = false
  state.trace = false
  const back = opener
  change(650)
  if (back?.isConnected && back.offsetParent && !back.closest("[inert]")) back.focus({ preventScroll: true })
}
function backToTree(ms = 620) {
  hide()
  halt()
  if (state.screen !== "Tree" || reading) go("Tree", () => {})
  else {
    Object.assign(state, { details: false, trace: false })
    change(ms)
  }
  current?.resetCamera(ms)
  if (state.layout === "Fan") fan?.home(ms)
}
function showInTree() {
  // Someone who is not in the tree as it is drawn now. The tree says why, and offers the way.
  if (!view.slotOf(ctx.id)) return go("Tree", () => (state.details = true))
  if (!drawnInCurrent(ctx.id) && state.layout === "Current") return showInFan()
  if (state.layout === "Fan") return showInFan()
  backToTree()
  current.zoom(1.55)
}
// The whole line on a clear stage, names and dates along it.
function traceInCurrent() {
  hide()
  halt()
  const turning = state.layout !== "Current"
  // From the Fan this is a step to another picture, so Back returns to the Fan as it was.
  if (turning) trail.leave()
  Object.assign(state, { layout: "Current", details: false, trace: true })
  change(920)
  if (turning) turnFrom("Fan")
  $(".trace").focus({ preventScroll: true })
  setText($(".live"), "The line from " + model.get(ctx.id).brief + " to " + view.toStart)
}
// Current and Fan are two drawings of one family. The old one fades from over the new one.
function turnFrom(layout) {
  const old = $(layout === "Fan" ? ".fanstage" : ".mount")
  if (layout === "Current") fan.unfold()
  if (!state.motion || reducedMotion.matches) return
  all(".leaving").forEach((n) => n.classList.remove("leaving"))
  void old.offsetWidth
  old.classList.add("leaving")
  old.onanimationend = () => old.classList.remove("leaving")
}
function showInFan() {
  const n = ctx.id,
    turning = state.screen === "Tree" && state.layout === "Current" && !reading
  go("Tree", () => {
    Object.assign(state, { layout: "Fan", details: !narrow(), trace: true })
    if (view.depth(n) >= state.gens) state.gens = 16
  })
  if (turning) turnFrom("Current")
  fan.fly(n, 1300)
}
function showJourney(j, about) {
  go("Map", () => chooseJourney(j, about))
}
// The date of the event is its own. The cutoff moves only if it would hide the event.
function showEvent(r) {
  const e = scoped.events.find((e) => e.id === "s-" + r.id) || model.events.find((e) => e.id === "s-" + r.id)
  const was = ctx.year
  go("Timeline", () => {
    if (e && !e.people.includes(ctx.id)) choose(e.personId)
    if (e) ctx.pickEvent({ ...e, personId: e.people.includes(ctx.id) ? ctx.id : e.personId })
    if (r.year > ctx.year) ctx.visitYear(r.year)
  })
  if (ctx.year !== was) say("The year is now " + ctx.year + ".", "Back to " + was, thatYear)
}
// tie: the parent and child the record was opened to prove. Back then returns to their line.
function openRecord(r, list, tie) {
  if (!r) return
  // On a phone the sheet gives way to the record, so Back names the person it returns to.
  const from = reading
    ? { focus: reading.focus, label: reading.label, step: reading.step }
    : { focus: document.activeElement, label: narrow() && state.details === true ? model.get(ctx.id).short : state.screen, step: true }
  // A document opened over the map rises from its place there. See src/passage.js.
  const rises = !reading && !tie && state.screen === "Map" && r.images.length > 0
  if (!reading || tie) trail.leave()
  if (rises) depart(narrow() ? [aside] : [])
  if (tie) {
    Object.assign(from, { tie: state.screen === "Tree" && !reading ? tie : null, label: reading ? "Record" : state.screen, focus: document.activeElement, step: true })
    state.details = state.trace = false
  }
  if (!list && r.kind === "Story" && state.screen === "Story") list = model.stories.filter((s) => scoped.sources.includes(s))
  read(r, list, from)
  if (rises) passage.arrive(() => followed(true))
}
// from: { label, focus, step }. step is true when opening the record was a step on the trail.
function read(r, list, from, stepping) {
  hide()
  halt()
  list ??= [r]
  reading = { ...from, record: r, list, at: Math.max(0, list.indexOf(r)) }
  if (narrow()) {
    state.details = false
    state.trace = false
  }
  if (state.screen === "Records") state.recordId = r.id
  const trips = scoped.journeys.filter((j) => j.people.some((n) => r.people.includes(n)))
  const lead = trips.filter((j) => j.people.includes(r.personId))
  reader.open(r, {
    back: from.label,
    at: reading.at,
    total: list.length,
    light: state.light,
    dated: r.year >= model.minYear,
    journey: lead.find((j) => j.ocean) || trips.find((j) => j.ocean) || lead[0] || trips[0] || null,
    focus: !stepping,
    still: !state.motion,
    returning: !!from.tie,
    brought: passage.on,
  })
  setText($(".live"), r.title)
  change(0)
}
// soft: the record fades from over the view behind it, which is ready at once.
function shutRecord(soft) {
  if (!reading) return
  reading = null
  reader.close(!!soft && state.motion && !reducedMotion.matches)
}
function closeRecord() {
  if (reading?.step && trail.back()) return
  const focus = reading?.focus
  shutRecord(true)
  change(0)
  if (focus?.isConnected) focus.focus({ preventScroll: true })
}

// ---------- a family tie, pointed out in the tree ----------
// From a record opened anywhere else: both people on one traced line, and their tie lit.
function showLine(tie) {
  go("Tree", () => {
    choose(tie.parent)
    if (state.layout === "Current" && !drawnInCurrent(tie.parent)) state.layout = "Fan"
    if (view.depth(tie.parent) >= state.gens) state.gens = 16
    state.trace = true
  })
  if (state.layout === "Fan") fan.fly(tie.parent, 0)
  showTie(tie)
}
function showTie(tie) {
  pointing?.end(true)
  const fanning = state.layout === "Fan",
    drawing = fanning ? fan : current,
    { record } = tie,
    seen = (n) => view.drawn(n) && (!scoped.path || scoped.path.has(n)) && (ctx.branch == null || model.get(n).branch === ctx.branch) && (ctx.year >= model.maxYear || appears(n) <= ctx.year)
  if (![tie.child, tie.parent].every((n) => seen(n) && (fanning ? fan.has(n) : drawnInCurrent(n)))) return
  tied = [tie.child, tie.parent]
  drawTree(900)
  setText($(".live"), tie.says)
  pointing = pointOut($(fanning ? ".fanstage" : ".mount"), drawing, {
    quote: tie.quote,
    source: [record.year, record.kind.toLowerCase() + " record"].filter(Boolean).join(" "),
    tone: lineColor(model.get(tie.parent), state.light),
    still: !state.motion,
    onEnd() {
      tied = pointing = null
      drawTree(900)
    },
  })
}

// ---------- time ----------
// While a hand sweeps along the years it passes events that belong to other people. Only the one
// it stops on is chosen. If it stops on none, the person from before the sweep is still selected.
let sweep = null,
  byHand = 0 // the last person the visitor chose, not one an event brought along
for (const k of ["pointerup", "pointercancel", "keyup"]) addEventListener(k, () => (sweep = null), true)
function eventAt(year) {
  sweep ??= { id: ctx.id, touched: ctx.touched }
  const { event } = timelineCursor()
  // Within one year the open event stays open.
  // The events of someone chosen by hand come first. For anyone else, the year's leading event.
  const own = byHand && model.placesOf(byHand).includes(sweep.id) ? scoped.events.filter((e) => e.people.includes(sweep.id)) : []
  const e = event?.year === year ? event : firstEventIn(own, year) || firstEventIn(scoped.events, year)
  if (e) {
    if (e.personId) choose(e.people.includes(ctx.id) ? ctx.id : e.personId)
    ctx.pickEvent({ ...e, personId: ctx.id })
  } else if (sweep.touched) {
    if (ctx.id !== sweep.id) choose(sweep.id)
    ctx.dropEvent()
  } else ctx.startAt(sweep.id)
}
// The Timeline cursor. It stands on the chosen event, else where it was left, else on the cutoff.
const timelineCursor = () =>
  cursorAt(scoped.events, { places: ctx.places, year: ctx.year, eventId: ctx.event?.id, left: state.cursor, playing, person: ctx.id > 0 && model.get(ctx.id).status !== "Living" ? model.get(ctx.id) : null }, model)
// Where the cursor was left holds only for the same person and cutoff.
const leaveCursor = (year) => (state.cursor = { id: ctx.id, year, cutoff: ctx.year })
function moveCursor(year) {
  if (!playing) eventAt(year)
  ctx.setYear(year)
  leaveCursor(year)
}
// Moving along Timeline changes only the views and the year control. The rest of the page is
// drawn again only if a panel was open.
function drawMove() {
  if (state.details) {
    state.details = false
    return change(0)
  }
  drawViews()
  band()
}
function selectEvent(e) {
  halt()
  if (e.personId && !e.people.includes(ctx.id)) choose(e.personId)
  ctx.pickEvent({ ...e, personId: ctx.id })
  ctx.setYear(e.year)
  leaveCursor(e.year)
  state.fullId = null
  setText($(".live"), spokenCursor(scoped.events, timelineCursor()))
  drawMove()
}
function selectYear(year) {
  halt()
  if (year === ctx.year && year === timelineCursor().year && !state.details) return
  moveCursor(year)
  state.fullId = null
  drawMove()
}
// The cursor keeps its year, and its event stays open if it belongs to the line.
function selectLine(line) {
  halt()
  leaveCursor(timelineCursor().year)
  ctx.setBranch(ctx.branch === line ? null : line)
  state.details = false
  change(0)
}
function jumpYear(y) {
  halt()
  y = bound(y, model.minYear, model.maxYear)
  if (state.screen === "Timeline") {
    shutRecord()
    state.details = false
    ctx.dropEvent()
    ctx.setYear(y)
    return change(0)
  }
  go("Tree", () => ctx.setYear(y))
  flash = 1
  change(410)
  hideTime = setTimeout(() => {
    flash = 0
    playback()
  }, 2200)
}
function everyYear() {
  halt()
  const cursor = state.screen === "Timeline" && timelineCursor()
  ctx.openYears()
  if (cursor) leaveCursor(cursor.year)
  state.fullId = null
  change(0)
  if (ctx.kept != null) say("Every year is shown.", "Back to " + ctx.kept, thatYear)
}
function thatYear() {
  halt()
  ctx.returnYear()
  hideNotice()
  change(0)
}
function updateYear(year) {
  year = bound(Math.round(year), model.minYear, model.maxYear)
  const onTimeline = state.screen === "Timeline"
  if (year !== ctx.year || (onTimeline && year !== timelineCursor().year)) {
    if (onTimeline) moveCursor(year)
    else ctx.setYear(year)
    state.fullId = null
    if (state.screen === "Story") {
      if (!playing) story?.toYear(year)
    } else if (state.screen === "Tree") {
      if (state.layout === "Current") current?.update({ year: year >= model.maxYear ? null : year })
      else fan?.update({ year: year >= model.maxYear ? null : year })
      if (!playing) notice()
    } else drawViews()
    band()
  }
  playback()
}
function play() {
  if (playing) {
    halt()
    // Pausing Timeline on an event chooses it, as letting go of the cursor does.
    if (state.screen === "Timeline") moveCursor(ctx.year)
    sweep = null
    drawViews()
    band()
    return
  }
  hide()
  shutRecord()
  if (state.screen === "Story") go("Tree", () => {})
  // The years play past other people. The selected one is still selected when they stop.
  Object.assign(state, { details: false, trace: false })
  if (state.screen === "Timeline") ctx.dropEvent()
  if (ctx.year >= model.maxYear) ctx.setYear(scoped.firstYear)
  playing = true
  $(".play").setAttribute("aria-label", "Pause history")
  $(".play path").setAttribute("d", "M6 4h4v16H6zm8 0h4v16h-4z")
  draw(300)
  let at = ctx.year,
    prev = performance.now()
  if (state.layout === "Fan") fan?.home(700)
  const advance = (now) => {
    if (!playing) return
    const dt = Math.min(0.1, (now - prev) / 1000)
    prev = now
    at += dt * (at < 1740 ? 16 : 9)
    if (Math.floor(at) !== ctx.year) updateYear(Math.floor(at))
    if (ctx.year >= model.maxYear) {
      halt()
      draw(300)
    } else raf = requestAnimationFrame(advance)
  }
  raf = requestAnimationFrame(advance)
}

// ---------- search ----------
let picked = -1
const plain = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f“”‘’"']/g, "")
let index
function lookFor(q) {
  index ??= {
    people: [...model.people.values()].map((p) => ({ p, name: plain(p.name + " " + p.brief + " " + p.short), rest: plain([p.raw.bp, p.raw.dp, p.born, p.died].filter(Boolean).join(" ")) })),
    records: model.records.map((r) => ({ r, text: plain([r.title, r.name, r.year, r.kind].join(" ")) })),
    places: model.places.filter((p) => p.events.length).map((p) => ({ p, text: plain(p.name) })),
  }
  const words = plain(q).split(/\s+/).filter(Boolean)
  const has = (t) => words.every((w) => t.includes(w))
  const people = index.people
    .map((x) => {
      if (!has(x.name + " " + x.rest)) return null
      const named = has(x.name),
        start = words.every((w) => (" " + x.name).includes(" " + w))
      return { p: x.p, score: (named ? 60 : 0) + (start ? 30 : 0) + (x.p.photo ? 6 : 0) + (x.p.solid ? 5 : 0) + (scoped.members?.has(x.p.n) ? 20 : 0) - (view.mine(x.p.n) ? 0 : 24) - x.p.gen }
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
  return {
    people: people.map((x) => x.p),
    records: index.records.filter((x) => has(x.text)).map((x) => x.r),
    places: index.places.filter((x) => has(x.text)).map((x) => x.p).sort((a, b) => b.events.length - a.events.length),
  }
}
function search() {
  settings.hidden = true
  $(".adjust").setAttribute("aria-expanded", "false")
  const q = query.value.trim()
  matches.replaceChildren()
  matches.classList.toggle("kinship", !view.start) // what they are to you takes a line of its own
  matches.hidden = false
  query.setAttribute("aria-expanded", "true")
  picked = -1
  const add = (label, small, tone, open) => {
    const b = button(matches, "", label + ", " + small, open)
    b.setAttribute("role", "option")
    b.id = "ft-hit-" + matches.querySelectorAll("button").length
    b.style.setProperty("--tone", tone)
    b.tabIndex = -1
    el(b, "span", "", label)
    el(b, "small", "", small)
  }
  const person = (p) =>
    add(p.brief, view.start ? p.years || p.relation : [p.relation, p.status === "Living" ? "" : p.years].filter(Boolean).join(", "), lineColor(p, state.light), () => {
      if (state.screen !== "Tree" && state.screen !== "Map") go("Tree")
      openPerson(p.n)
      panel.focus()
    })
  if (!q) {
    el(matches, "div", "head", "People with photographs")
    ;[...model.people.values()].filter((p) => p.photo).sort((a, b) => view.mine(b.n) - view.mine(a.n)).slice(0, 8).forEach(person)
    return
  }
  const found = lookFor(q)
  if (found.people.length) {
    el(matches, "div", "head", "People" + (found.people.length > 12 ? ", first 12 of " + found.people.length : ""))
    found.people.slice(0, 12).forEach(person)
  }
  if (found.places.length) {
    el(matches, "div", "head", "Places")
    found.places.slice(0, 4).forEach((p) => add(p.name, String(peopleAt(model, p, scoped.shown).total), "#a4acba", () => (openPlace(p), panel.focus())))
  }
  if (found.records.length) {
    el(matches, "div", "head", "Records")
    found.records.slice(0, 6).forEach((r) => add(r.title, String(r.year || r.kind), lineColor(r, state.light), () => openRecord(r)))
  }
  if (!matches.children.length) el(matches, "div", "none", "No match. Try a surname, a place or a year.")
}
function pick(d) {
  const hits = [...matches.querySelectorAll("button")]
  if (!hits.length) return
  picked = (picked + d + hits.length) % hits.length
  hits.forEach((b, i) => b.setAttribute("aria-selected", String(i === picked)))
  hits[picked].scrollIntoView({ block: "nearest" })
  query.setAttribute("aria-activedescendant", hits[picked].id)
}

// ---------- controls ----------
// Keys for the pictures, on an iPad's keyboard as on a desk. A focused control keeps its own arrows.
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const free = (e) => !e.target.closest("aside,[role=group],[role=tablist],.fan-names,.lookup")
function treeKey(e) {
  if (e.key === "+" || e.key === "=") zoom(1.29)
  else if (e.key === "-") zoom(1 / 1.29)
  else if (e.key === "0") $(".reset").click()
  else if (ARROWS[e.key] && state.layout === "Current" && !state.trace && free(e)) current.turn(ARROWS[e.key][0] * 0.16, ARROWS[e.key][1] * 0.16)
  else return false
  return true
}
function mapKey(e) {
  if (e.key === "+" || e.key === "=") atlas?.scale(1.62)
  else if (e.key === "-") atlas?.scale(0.62)
  else if (ARROWS[e.key] && free(e)) atlas?.turn(ARROWS[e.key][0] * 0.16, ARROWS[e.key][1] * -0.16)
  else return false
  return true
}
function zoom(k) {
  if (state.layout === "Current") current.zoom(k)
  else fan.zoom(k)
}
function wire() {
  $(".play").onclick = play
  slider.oninput = () => {
    const year = slider.valueAsNumber
    halt()
    if (state.details) {
      state.details = false
      draw(0)
    }
    flash = 1
    updateYear(year)
  }
  slider.onchange = () => {
    clearTimeout(hideTime)
    hideTime = setTimeout(() => {
      flash = 0
      playback()
    }, 1500)
  }
  // One press opens every year, the next brings the chosen one back.
  $(".year").onclick = () => (ctx.year < model.maxYear ? everyYear() : ctx.kept != null && thatYear())
  $(".brand").onclick = () => {
    const all = () => {
      state.separated = false
      ctx.setGroup(null)
      ctx.setBranch(null)
      ctx.setYear(model.maxYear)
      ctx.dropEvent()
    }
    if (state.screen === "Tree" && !reading) all()
    else go("Tree", all)
    backToTree()
  }
  $(".scope").onclick = openGroups
  $(".groupname").onclick = openGroups
  $(".groupoff").onclick = () => setGroup("")
  $(".trace").onclick = () => {
    if (state.layout === "Fan") return state.trace ? backToTree() : traceInCurrent()
    halt()
    Object.assign(state, { details: false, trace: !state.trace })
    change(920)
  }
  $(".spread").onclick = () => {
    halt()
    Object.assign(state, { separated: !state.separated, trace: false, details: false })
    change(940)
  }
  $(".reset").onclick = () => {
    state.separated = false
    ctx.setBranch(null)
    backToTree()
  }
  $(".zin").onclick = () => zoom(state.layout === "Fan" ? 1.7 : 1.29)
  $(".zout").onclick = () => zoom(1 / (state.layout === "Fan" ? 1.7 : 1.29))
  for (const b of all(".layouts button"))
    b.onclick = () => {
      if (state.layout === b.dataset.layout) return
      halt()
      const before = state.layout
      state.layout = b.dataset.layout
      state.trace = (state.details === true || state.trace) && ctx.id !== view.root
      change(380)
      turnFrom(before)
      // With the profile open, Fan goes close to the person. Without it, the whole line is in view.
      if (state.layout === "Fan" && state.trace) state.details ? fan.fly(ctx.id, 900) : fan.frame(ctx.id, 900)
    }
  for (const b of all(".views button")) b.onclick = () => (state.screen === b.textContent && !reading && !state.details && !state.trace ? null : go(b.textContent))
  query.onfocus = query.oninput = search
  query.onkeydown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      pick(e.key === "ArrowDown" ? 1 : -1)
    } else if (e.key === "Enter") {
      e.preventDefault()
      const hits = matches.querySelectorAll("button")
      hits[Math.max(0, picked)]?.click()
    }
  }
  $(".adjust").onclick = () => {
    const open = settings.hidden
    hide()
    settings.hidden = !open
    $(".adjust").setAttribute("aria-expanded", String(open))
  }
  $(".name-count").oninput = (e) => {
    state.labelCount = e.target.valueAsNumber
    change(0)
  }
  for (const k of ["light", "dates", "motion"])
    $("." + k).onchange = (e) => {
      state[k] = e.target.checked
      if (k === "light") {
        drawnPanel = ""
        reader.tint(state.light)
      }
      change(0)
    }
  $(".seen-as").onclick = openWho
  $(".whole").onchange = (e) => showWhole(e.target.checked)
  $(".fan-by").onchange = (e) => {
    state.by = e.target.value
    change(0)
  }
  $(".fan-gens").onchange = (e) => {
    state.gens = +e.target.value
    change(0)
  }
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".lookup,.configure,.adjust") && (!matches.hidden || !settings.hidden)) hide()
    story?.closeSheet(e.target)
  })
  document.addEventListener("keydown", (e) => {
    const typing = /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)
    if (e.key === "Escape") {
      if (!matches.hidden || !settings.hidden) hide()
      else if (page.querySelector(":scope > .rd-full")) reader.escape()
      else if (state.details) closePanel()
      else if (reader.escape()) return
      else if (story?.escape()) return
      else if (question && state.screen === "Tree") question.skip()
      else if (state.trace) backToTree()
      else if (playing) halt()
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault()
      query.focus()
    } else if (typing || e.ctrlKey || e.metaKey || e.altKey) return
    else if (reading && reader.key(e)) e.preventDefault()
    else if (state.screen === "Timeline" && !reading && !state.details && flow?.key(e)) e.preventDefault()
    else if (state.screen === "Tree" && !reading && treeKey(e)) e.preventDefault()
    else if (state.screen === "Map" && !reading && mapKey(e)) e.preventDefault()
    else if (e.key === "/" ) {
      e.preventDefault()
      query.focus()
    } else if (e.key === " " && (e.target === document.body || e.target.tagName === "CANVAS")) {
      e.preventDefault()
      play()
    }
  })
  new MutationObserver(() => {
    const t = document.documentElement.dataset.theme
    if (t !== "light" && t !== "dark") return
    state.light = t === "light"
    drawnPanel = ""
    change(0)
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] })
  // Writing in the sheet needs all of it: the keyboard takes the lower half of a phone.
  aside.addEventListener("focusin", (e) => narrow() && e.target.matches("input, select") && panel.tall(true))
  let size = 0
  // A turned iPad, a new width in split view: the layout follows, and an open profile with it.
  new ResizeObserver(() => {
    if (reform() || state.details) panel.fit()
  }).observe(root)
  new ResizeObserver(() => {
    cancelAnimationFrame(size)
    squat = scene.clientWidth < scene.clientHeight * 1.5
    size = requestAnimationFrame(() => {
      drawTree(0)
      drawViews()
      band()
    })
  }).observe(scene)
  new ResizeObserver(() => {
    bars = {}
    band()
  }).observe($(".track"))
  document.addEventListener("visibilitychange", () => document.hidden && playing && (halt(), draw(0)))
}
