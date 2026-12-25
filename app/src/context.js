// What the visitor is looking at, and the way back. app.js owns one of each.
//
// THE CONTEXT is the same whichever view is on screen:
//   id        the selected person, and places, every spot in the tree that is the same person
//   touched   false until the visitor has picked someone or something
//   event     the selected historical event, { id, year, people }, or null
//   year      the collection cutoff: nothing later is shown. It is not the date of the event.
//   kept      the cutoff put aside while every year is shown, or null
//   group     the group filter, or null
//   branch    the grandparent line filter, 0 to 3, or null
// Its values are read-only. They change only through the verbs below, and every call answers
// something the visitor did. When the context hides the selected person or their journey, the
// view says so and offers a button. It never swaps in someone else or moves the year.
//
// The context outlives a reload of the page, in this browser tab only: remember() keeps a plain
// copy whenever it changes, and recall() brings back as much of it as the family data still holds.
//
// THE TRAIL is a list of stops. A stop is a plain copy of everything needed to stand there again:
//   { screen, layout, context, trace, details, tab,                the page and the context
//     alone, lives, cutoff,                                        how the Braid stood: see state in app.js
//     journeyId, fullId, scope, browsing, recordId,                what Map and Records had chosen
//     record: { id, list, label, tie } or null,                    the open reader; tie: see src/evidence.js
//     spot,                                                        the view's own position and zoom
//     sheet }                                                      how far the profile was scrolled
// A view that has a position offers where() -> plain data and place(spot), which goes there at once.
//   trail.leave(hash)   call before changing anything: writes down this stop and begins the next
//   trail.from          the stop the visitor came from, or null. from.screen, from.context.id and
//                       from.spot are what a transition needs to start in the right place.
//   trail.back(then)    returns there exactly, like the browser's Back, which runs the same code.
//                       then(stop, left) runs once it is on screen, for an emphasis on arrival.
//                       Gives false when there is nowhere to go back to.
//   trail.last(screen)  how a view was last left, for returning to it by its tab
// Each step is also a browser history entry. If history is closed to the page, back() still works.

// This tab's own storage. A page that is denied it simply starts afresh.
const NAME = "family-tree-context"
const tab = {
  read() {
    try {
      return JSON.parse(sessionStorage.getItem(NAME)) || null
    } catch {
      return null
    }
  },
  write(words) {
    try {
      sessionStorage.setItem(NAME, words)
    } catch {}
  },
}
export function createContext({ id, year, placesOf, onFilter }) {
  const lastYear = year
  let c = { id, touched: false, event: null, year, kept: null, group: null, branch: null }
  // Years pass quickly while they play, so the copy waits for a pause or for the page to go.
  let written = "",
    timer = 0
  function keep() {
    clearTimeout(timer)
    timer = 0
    const { group, event, ...rest } = c,
      // "Every year" is kept as null, because the last year moves on.
      words = JSON.stringify({ ...rest, year: c.year < lastYear ? c.year : null, group: group?.id ?? null, event: event && { id: event.id, year: event.year } })
    if (words !== written) tab.write((written = words))
  }
  function remember() {
    addEventListener("pagehide", keep)
    document.addEventListener("visibilitychange", () => document.hidden && keep())
    changed = () => (timer ||= setTimeout(keep, 400))
  }
  let changed = () => {}
  function set(next) {
    c = { ...c, ...next }
    changed()
  }
  function filter(next) {
    const same = ["group", "branch"].every((k) => !(k in next) || next[k] === c[k])
    set(next)
    if (!same) onFilter()
  }
  return {
    get id() { return c.id },
    // One person can stand in several places in the tree. These are all of theirs.
    get places() { return placesOf(c.id) },
    get touched() { return c.touched },
    get event() { return c.event },
    get year() { return c.year },
    get kept() { return c.kept },
    get group() { return c.group },
    get branch() { return c.branch },
    // An event stays selected only while it is about the selected person.
    pickPerson(n) {
      const keep = n === c.id || c.event?.people.some((k) => placesOf(n).includes(k))
      set({ id: n, touched: true, event: keep ? c.event : null })
    },
    pickEvent(e) {
      set({ id: e?.personId || c.id, touched: true, event: e ? { id: e.id, year: e.year, people: e.about || e.people } : null })
    },
    dropEvent() {
      set({ event: null })
    },
    setYear(y) {
      const moved = y !== c.year
      set({ year: y, kept: null })
      return moved
    },
    // Show every year, but remember the cutoff, so returnYear can bring it back.
    openYears() {
      if (c.year < lastYear) set({ year: lastYear, kept: c.year })
    },
    returnYear() {
      if (c.kept != null) set({ year: c.kept, kept: null })
    },
    // Move to another year at the visitor's request, and remember the one they had.
    visitYear(y) {
      if (y !== c.year) set({ year: y, kept: c.year })
    },
    setGroup: (group) => filter({ group }),
    setBranch: (branch) => filter({ branch }),
    // For someone nobody chose, such as the person the tree opens on.
    startAt(n) {
      set({ id: n, touched: false, event: null })
    },
    copy: () => ({ ...c }),
    restore(copy) {
      const { group, branch } = copy
      set({ ...copy, group: c.group, branch: c.branch })
      filter({ group, branch })
    },
    remember,
    // find: { person, group, event } look each one up and give null for one that is no longer there.
    // Says whether there was anything to bring back.
    recall(find) {
      const old = tab.read()
      if (!old || !find.person(old.id)) return false
      const whole = (y) => (Number.isInteger(y) && y <= lastYear && y >= find.firstYear ? y : null),
        event = old.event && find.event(old.event)
      set({
        id: old.id,
        touched: !!old.touched,
        event: event ? { id: event.id, year: event.year, people: event.people } : null,
        year: whole(old.year) ?? lastYear,
        kept: old.kept === old.year ? null : whole(old.kept),
      })
      filter({ group: find.group(old.group) || null, branch: [0, 1, 2, 3].includes(old.branch) ? old.branch : null })
      return true
    },
  }
}

// The selected person's own journey. One the year allows comes first, then an ocean crossing.
// "later" means the cutoff hides it: their own part of it, which can be dated later than another's. Nobody else's journey is ever given instead.
export function journeyOf(journeys, { ids, year, journeyId }) {
  const mine = journeys.filter((j) => j.people.some((n) => ids.includes(n))),
    // An account of the crossing itself dates it better than the life events around it.
    when = (j) => j.as(ids[0]).route.year || j.as(ids[0]).year
  const journey =
    mine.find((j) => j.id === journeyId) || mine.sort((a, b) => (when(a) > year) - (when(b) > year) || b.ocean - a.ocean)[0] || null
  return { journey, later: !!journey && when(journey) > year }
}

export function createTrail({ read, show, route }) {
  // Tells the steps of this visit from those an earlier load of the page left in the history.
  const visit = String(performance.timeOrigin)
  let stops = [],
    linked = [],
    at = 0,
    then = null
  const latest = {}
  function write(how, hash) {
    try {
      history[how]({ visit, at }, "", hash)
      linked[at] = true
    } catch {
      linked[at] = false
    }
  }
  function keep() {
    stops[at] = read()
    latest[stops[at].screen] = stops[at]
    return stops[at]
  }
  function stand(i) {
    const left = keep()
    at = i
    show(stops[at], left)
    const done = then
    then = null
    done?.(stops[at], left)
  }
  function moved() {
    const s = history.state
    if (s?.visit === visit && s.at === at) return
    if (s?.visit === visit && stops[s.at]) return stand(s.at)
    keep()
    if (s?.visit) {
      // An entry from before a reload. Only its address is known.
      stops = []
      linked = []
      at = 0
    } else stops.length = linked.length = ++at
    write("replaceState")
    route()
  }
  write("replaceState")
  addEventListener("popstate", moved)
  addEventListener("hashchange", moved)
  return {
    leave(hash) {
      keep()
      stops.length = linked.length = ++at
      write("pushState", hash)
    },
    get from() {
      return stops[at - 1] || null
    },
    back(after) {
      if (!stops[at - 1]) return false
      then = after || null
      if (linked[at]) history.back()
      else stand(at - 1)
      return true
    },
    last: (screen) => latest[screen] || null,
  }
}
