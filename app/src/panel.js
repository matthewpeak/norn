// The side panel: a person, a place, or the list of groups.
import { el, button, lineColor, setText } from "./shared.js"
import { mountSheet } from "./sheet.js"
import { LINK, crossingOf, mark, plain, sureOf } from "./certain.js"
import { LINKS, holds } from "./links.js"
import { BOTH, tieOf } from "./ties.js"
import { EVIDENCE, brokenLink, gen, provenTo, pathToRoot, peopleAt } from "./data.js"
import { home } from "./settings.js"
import scopes from "../content/scopes.json"
import { renderCover, src, small, kindLabel } from "./covers.js"

// How firmly someone's service is known. What it rests on follows: "Service confirmed by his own sworn statement".
const SERVED = { confirmed: "Service confirmed by ", probable: "Service probable, from ", account: "No military record found. It comes from " }

// How sure a family link is, in a few words. The line beside them says it too: whole, thin, with gaps or unlit.
const LINE = { Confirmed: ["Confirmed family link", "whole"], Probable: ["Probable family link", "thin"], "Shared tree only": ["Shared tree only", "gaps"], Conflict: ["Family link in doubt", "unlit"] }

const TRACE =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="17" r="2.3"/><circle cx="19" cy="7" r="2.3"/><path d="M7.5 17h8a2.5 2.5 0 0 0 0-5h-7a2.5 2.5 0 1 1 0-5h8"/></svg>'

export function mountPanel(aside, model, actions) {
  const { view } = model
  const { onPerson, onRecord, onShow, onClose, onGroup, onGroups, onPeople, onMap, onYear } = actions
  const grip = button(aside, "grip", "Make the panel taller")
  const box = el(aside, "div", "profile")
  const close = button(aside, "close", "Close", onClose)
  close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M5 19 19 5"/></svg>'
  let light = false
  // The words scroll in the box. Every new page of the panel starts at its first line.
  // On a desk and an iPad the profile stands still at the top, and what is told about the person scrolls below or beside it.
  const more = () => box.querySelector(":scope > .detail")
  const toTop = () => {
    box.scrollTop = aside.scrollTop = 0
    if (more()) more().scrollTop = 0
  }
  // On a phone the panel is a sheet: src/sheet.js. Elsewhere none of this does anything.
  const area = el(aside, "div", "grip-area")
  area.append(grip)
  aside.prepend(area)
  const sheet = mountSheet(aside, {
    handle: area,
    words: box,
    on: actions.asSheet,
    // Low shows who it is and the main action.
    lowest() {
      const last = box.querySelector(".id > .how") || box.querySelector(":scope > .show") || box.querySelector(".kin") || box.querySelector("h2")
      return last ? Math.min(300, last.offsetTop + last.offsetHeight + area.offsetHeight + 14) : 180
    },
    onClose,
    moved: (at) => grip.setAttribute("aria-label", at === "tall" ? "Make the panel shorter" : "Make the panel taller"),
  })
  const tall = (on) => sheet.stand(on ? "tall" : "half", on ? 260 : 0)
  grip.onclick = (e) => e.detail === 0 && sheet.step()

  const tone = (n) => {
    const p = model.get(n)
    return p?.branch == null ? "#9ba8ba" : lineColor(p, light)
  }
  function row(host, when, label, detail, go) {
    const b = go ? button(host, "item", [when, label, detail].filter(Boolean).join(", "), go) : el(host, "div", "item")
    el(b, "small", "", when || "")
    const sp = el(b, "span", "", label)
    if (detail) el(sp, "small", "", detail)
    return b
  }
  function kinRow(host, n) {
    const p = model.get(n)
    if (!p) return
    const b = button(host, "kinrow", "Open " + p.brief, () => onPerson(n))
    b.dataset.n = n
    b.style.setProperty("--tone", tone(n))
    if (p.photo) {
      const im = el(b, "img", "")
      im.src = small(p.photo)
      im.alt = ""
      im.loading = "lazy"
    } else el(b, "i", "")
    const t = el(b, "span", "", p.brief)
    el(t, "small", "", [p.relation, p.years || "dates not found"].join(", "))
  }
  const crossers = new Set(((model.J.groups || []).find((g) => g.id === "crossed")?.people || []).flatMap(model.placesOf).filter((n) => n > 3))
  function links(host, ids, name = (p) => p.short) {
    const path = el(host, "div", "links")
    for (const n of ids) {
      const p = model.get(n)
      if (!p) continue
      const b = button(path, "", "Open " + p.brief, () => onPerson(n), name(p))
      b.style.setProperty("--tone", tone(n))
    }
    return path
  }
  // The people from someone down to whoever is looking, or to the first person for anyone else.
  function pathLinks(body, n, ids) {
    const mine = view.path(n)
    el(body, "h3", "", "Path to " + (mine ? view.toStart : view.first))
    const path = links(body, ids)
    if (mine) path.lastChild.before(...view.between(n).map((words) => el(path, "span", "unnamed", words)))
  }
  // n: whose profile it stands in, so that the row can say how sure it is that this is them.
  function recordRow(host, d, n) {
    const b = button(host, "recrow", "Open: " + d.title, () => onRecord(d))
    const frame = el(b, "span", "recthumb")
    renderCover(el(frame, "span", "cv"), d)
    const t = el(b, "span", "", d.title)
    const link = n && model.linkOf(d, n)
    el(t, "small", "", [kindLabel(d), d.year].filter(Boolean).join(", ") + (["probable", "possible"].includes(link?.state) ? " · " + LINKS[link.state].label : ""))
  }

  // Opens the record behind a tie, on the marked words where there are some.
  const seeTie = (t) => (t.tie ? actions.onTie(t.tie) : onRecord(t.record))
  function tieLine(host, n, t = tieOf(n, model)) {
    if (!t) return
    const line = el(host, "div", "bond")
    el(line, "p", "", t.says)
    if (!t.record) return
    const b = button(line, "vx-jump", "See the record: " + t.record.title, () => seeTie(t), "See the record")
    b.dataset.tie = (n >> 1) + "-" + n
  }
  // One event, told in more than one way: what the sources agree on, what they do not, and each of them.
  function toldTwice(host, x) {
    const box = el(host, "details", "accounts"),
      top = el(box, "summary", "")
    el(el(top, "span", "", x.summary + " "), "small", "", "· " + x.differs)
    for (const a of x.accounts) {
      const one = el(box, "div", "account")
      el(one, "p", "", a.says)
      el(one, "small", "", a.by)
      if (a.record) button(one, "vx-jump", "See the record: " + a.record.title, () => onRecord(a.record), "See the record")
    }
    return box
  }
  // A note of the data that gives only one of several accounts leaves it to the place where they all stand.
  const evenly = (n, words) => model.everyAccount(n).reduce((t, x) => (x.oneSide ? t.replace(x.oneSide, "").trim() : t), words)

  const sections = {
    Story(body, p) {
      const all = (model.recordsOf.get(p.n) || []).filter((r) => r.kind === "Story"),
        is = (r) => model.linkOf(r, p.n)?.state,
        mine = all.filter((r) => is(r) !== "context").sort((a, b) => (is(a) === "possible") - (is(b) === "possible")),
        near = all.filter((r) => is(r) === "context")
      const lead = p.raw.story
      if (lead) el(body, "p", "lead", evenly(p.n, lead))
      const note = p.raw.n && evenly(p.n, p.raw.n)
      if (note) el(body, "p", lead ? "" : "lead", note)
      const move = model.accountsOf(p.n, "move")
      if (move) toldTwice(body, move)
      const tales = (title, list) => {
        if (!list.length) return
        el(body, "h3", "", title)
        for (const r of list) {
          const b = button(body, "tale", "Read: " + r.title, () => onRecord(r)),
            how = ["probable", "possible"].includes(is(r)) ? LINKS[is(r)].label : ""
          el(b, "strong", "", r.title)
          el(b, "span", "", r.says)
          el(b, "small", "", [r.year, how, r.images.length ? "See the page" : "Read the source"].filter(Boolean).join("   ·   "))
        }
      }
      tales(mine.length > 1 ? "Stories" : "A story", mine)
      tales("About the people around them", near)
      if (p.raw.facts?.length) {
        el(body, "h3", "", "From the records")
        const ul = el(body, "ul", "facts")
        for (const f of p.raw.facts) el(ul, "li", "", evenly(p.n, f))
      }
      const ids = pathToRoot(p.n, view).slice(1)
      const broken = brokenLink(model, p.n)
      if (broken) {
        const w = el(body, "p", "warn")
        w.append("The path from here to " + (view.path(p.n) ? view.toStart : view.first) + " runs through ")
        button(w, "", "Open " + model.get(broken).brief, () => onPerson(broken), model.get(broken).brief)
        w.append(", whose link does not hold up. Treat this person as unconnected until that is fixed.")
      } else if (ids.length > 2) {
        const k = provenTo(model, p.n)
        if (k && k !== p.n)
          el(body, "p", "aside", "Records support this line as far as " + (k === ids[0] ? "" : "back as ") + model.get(k).short + ". Beyond that it rests on a shared family tree.")
      }
      if (ids.length) pathLinks(body, p.n, ids)
      life(body, p)
      // Only for someone who made the crossing. The immigrants further back are under Family.
      if (crossers.has(p.n)) {
        const o = model.origins.find((x) => x.n === p.n)
        const known = (v) => v && !/^unknown/i.test(v)
        el(body, "h3", "", home.before)
        const birth = sureOf(p, "birth"),
          trip = crossingOf(p.n)
        el(body, "p", "", "Came from: " + (birth.label || o?.from || p.raw.bp) + ".")
        if (trip && !model.accountsOf(p.n, "move")) el(body, "p", "aside", trip.text)
        else if (!trip && known(o?.crossed)) el(body, "p", "aside", "The shared tree gives the crossing as " + o.crossed + ".")
        if (known(o?.settled)) el(body, "p", "aside", "Settled in " + o.settled + ".")
        if (o?.doubt) el(body, "p", "aside", plain(o.doubt, model.get))
      }
      const groups = model.groups.filter((g) => g.spots.includes(p.n) && !g.status && !inside(g).length)
      if (groups.length) {
        el(body, "h3", "", "Groups")
        const box = el(body, "div", "links")
        for (const g of groups) button(box, "", "Show the group " + g.name, () => onGroup(g.id), g.name)
      }
    },
    Family(body, p) {
      const n = p.n,
        have = (ids) => ids.filter((k) => model.get(k))
      const block = (title, ids) => {
        ids = have(ids)
        if (!ids.length) return
        el(body, "h3", "", title)
        const rests = ids.map((k) => (k >> 1 === n ? tieOf(k, model)?.rest : null)),
          alike = ids.length === 2 && rests[0] && rests[0] === rests[1]
        for (const k of ids) {
          kinRow(body, k)
          if (k >> 1 === n && !alike) tieLine(body, k)
          else if (alike && k === ids[1]) el(el(body, "div", "bond"), "p", "", BOTH[rests[0]])
        }
      }
      block("Parents", [2 * n, 2 * n + 1])
      if (!have([2 * n, 2 * n + 1]).length && n > 1) el(body, "p", "aside", "No parents found yet.")
      if (n > 1) {
        block("Partner", [n ^ 1])
        block(view.above(n) === n >> 1 ? "Child in this line" : "Child in this tree", [n >> 1])
      }
      if (p.raw.sib) {
        el(body, "h3", "", "Brothers and sisters")
        const ul = el(body, "ul", "sibs")
        for (const s of p.raw.sib.split(/;\s*/)) el(ul, "li", "", s)
      }
      // Immigrant ancestors of this person, nearest first, leaving out lines with a broken link.
      const came = n > 3 ? [...crossers].filter((k) => {
        for (let m = k; m > n; m >>= 1) {
          if (model.get(m)?.raw.bad) return false
          if (m >> 1 === n) return true
        }
        return false
      }).sort((a, b) => a - b).filter((k, i, a) => !a.slice(0, i).some((x) => model.placesOf(x)[0] === model.placesOf(k)[0])) : []
      if (came.length) {
        const d = el(body, "details", "came")
        el(d, "summary", "", "Immigrants in this line (" + came.length + ")")
        for (const k of came) {
          const q = model.get(k), up = gen(k) - gen(n)
          const from = sureOf(q, "birth").label || model.origins.find((x) => x.n === k)?.from || q.raw.bp
          row(d, up === 1 ? "Parent" : up + " generations back", q.brief, "From: " + from + (q.raw.st === "Shared tree only" ? ". Shared tree only" : ""), () => onPerson(k))
        }
      }
      const ids = pathToRoot(n, view).slice(1)
      if (ids.length > 1) pathLinks(body, n, ids)
    },
    Records(body, p) {
      const mine = [...(model.recordsOf.get(p.n) || [])].sort((a, b) => b.images.length - a.images.length || (a.year ?? 9999) - (b.year ?? 9999)),
        is = (d) => model.linkOf(d, p.n).state
      for (const [title, note, those] of [
        ["", "", mine.filter((d) => holds(model.linkOf(d, p.n)))],
        ["Possible matches", "Nothing proves that these are about the same person, so nothing said here rests on them.", mine.filter((d) => is(d) === "possible")],
        ["About the people around them", "These do not name " + p.short + ".", mine.filter((d) => is(d) === "context")],
      ]) {
        if (!those.length) continue
        if (title) el(body, "h3", "", title)
        if (note) el(body, "p", "aside", note)
        for (const d of those) recordRow(body, d, p.n)
      }
      for (const s of p.raw.src || []) el(body, "p", "aside", s)
      if (!mine.length && !p.raw.src?.length)
        el(body, "p", "aside", p.status === "Living" ? "No records are shown for living people." : "No record has been found for this person yet.")
    },
  }
  function life(body, p) {
    const n = p.n,
      raw = p.raw,
      mate = model.get(n ^ 1)
    const wed = raw.m || (n % 2 && n > 1 ? mate?.raw.m : null)
    const birth = raw.bp ? sureOf(p, "birth") : null,
      death = raw.dp ? sureOf(p, "death") : null
    const rows = [
      raw.b || raw.bp ? [birth?.when || raw.b, birth?.event || "Born", raw.bp, p.born, birth] : 0,
      wed ? [wed[0], "Married " + (mate?.brief || ""), wed[1], +(/\d{4}/.exec(wed[0] || "")?.[0] || 0)] : 0,
      raw.d || raw.dp ? [raw.d, "Died", raw.dp, p.died, death] : 0,
      raw.bu ? ["", "Buried", raw.bu, 0] : 0,
    ].filter(Boolean)
    if (!rows.length) {
      el(body, "p", "aside", p.status === "Living" ? "No details are shown for living people." : "No dates or places found yet.")
      return
    }
    el(body, "h3", "", "Life events")
    // Shared-tree people get one plain statement. For the others each doubt sits under its own event.
    if (!p.solid) el(body, "p", "unsure", "These dates and places come from a shared online tree. None of them has been matched to a record yet.")
    const open = [birth, death].filter((s) => s?.silent).length
    for (const [when, what, where, year, sure] of rows) {
      const line = row(body, when, what, sure?.label || where, year ? () => onYear(year) : null),
        told = model.accountsOf(n, { Born: "birth", Died: "death" }[what] || (what.startsWith("Married") ? "marriage" : "none"))
      if (told) {
        const small = line.querySelector("span small")
        if (sure && small) small.prepend(mark(small, sure.known ? "known" : "likely"))
        toldTwice(body, told)
        continue
      }
      if (!sure) continue
      const small = line.querySelector("span small")
      if (small) small.prepend(mark(small, sure.known ? "known" : "likely"))
      if (p.solid && sure.text && !(sure.silent && open > 1)) el(body, "p", "unsure", (sure.known || sure.state === "open" ? "" : sure.word + ". ") + sure.text)
    }
    if (p.solid && open > 1) el(body, "p", "unsure", "No record in this collection gives the places of birth and death.")
    const trips = model.journeys.filter((j) => j.people.includes(n))
    if (trips.length) {
      const go = el(body, "div", "vx-links")
      for (const j of trips.slice(0, 3)) {
        const { from, to } = j.as(n)
        button(go, "vx-jump", "Show on the map: " + from.title + " to " + to.title, () => onMap(j), from.label + " → " + to.label + "  ↗")
      }
    }
  }
  // act: the main action, [words, words for a screen reader, what it does, why it is needed]. "trace" has its mark.
  // from: the list this person was reached from, [its name, the way back], or null.
  function person(n, tab, act, from) {
    const p = model.get(n)
    box.replaceChildren()
    box.className = "profile person"
    if (from) back(...from)
    aside.setAttribute("aria-label", p.brief)
    aside.style.setProperty("--tone", tone(n))
    const id = el(box, "div", "id")
    if (p.photo) {
      const d = model.records[p.raw.photo.r],
        b = button(id, "face", "Open the photograph of " + p.brief, () => onRecord(d))
      // The whole photograph shows, over a soft copy of itself.
      const back = el(b, "span", "")
      back.style.backgroundImage = 'url("' + src(p.photo) + '")'
      const im = el(b, "img", "")
      im.src = src(p.photo)
      im.alt = "Photograph of " + p.brief
    }
    const h = el(id, "h2", "", p.name)
    h.tabIndex = -1
    el(id, "div", "kin", [p.relation, p.status === "Living" ? "" : p.years || "dates not found"].filter(Boolean).join(" · "))
    // Someone who is not an ancestor of whoever is looking stays here, and says how they fit in.
    const both = view.sharedWith(n)
    if (both.length) el(id, "p", "aside fits", "You both come down from " + both.map((k) => model.get(k).short).join(" and ") + ".")
    else if (!view.related(n)) el(id, "p", "aside fits", "No ancestor in this tree is shared with you.")
    const e = EVIDENCE[p.status],
      tie = e && tieOf(n, model)
    if (e) {
      const how = el(id, "details", "how"),
        top = el(how, "summary", ""),
        [words, line] = LINE[p.status]
      el(top, "i", "sure-" + line).setAttribute("aria-hidden", "true")
      el(top, "span", "", words)
      el(how, "p", "", LINK[p.status]?.means || e.means)
      // What is written about this link or the one above it, in full.
      if (p.raw.link) el(how, "p", "", p.raw.link)
    }
    if (tie) el(id, "p", "says", tie.says)
    if (act?.[3]) el(id, "p", "aside fits", act[3])
    const acts = el(id, "div", "acts")
    if (tie?.record) {
      const b = button(acts, "see", "See the record: " + tie.record.title, () => seeTie(tie), "See the record")
      b.dataset.tie = (n >> 1) + "-" + n
    }
    if (act) {
      const b = button(acts, "show", act[1], () => onShow(act[2]), act[0])
      if (act[2] === "trace") b.insertAdjacentHTML("afterbegin", TRACE)
    }
    if (p.photo && model.linkOf(model.records[p.raw.photo.r], n)?.state === "possible") el(id, "p", "aside fits", "The photograph: " + LINKS.possible.label.toLowerCase().replace("· i", "· I") + ".")
    const rest = el(box, "div", "detail")
    const tabs = el(rest, "div", "tabs"),
      body = el(rest, "div", "tab-body")
    tabs.setAttribute("role", "tablist")
    const paint = (name) => {
      for (const b of tabs.children) {
        b.setAttribute("aria-selected", String(b.dataset.tab === name))
        b.tabIndex = b.dataset.tab === name ? 0 : -1
      }
      body.replaceChildren()
      sections[name](body, p)
      actions.onTab(name)
    }
    const names = Object.keys(sections)
    const have = (model.recordsOf.get(n) || []).length
    for (const name of names) {
      const b = button(tabs, "", name, () => paint(name), name)
      b.removeAttribute("aria-label")
      b.setAttribute("role", "tab")
      b.dataset.tab = name
      if (name === "Records" && have) el(b, "small", "", String(have))
      b.onkeydown = (ev) => {
        const d = { ArrowRight: 1, ArrowLeft: -1 }[ev.key]
        if (!d) return
        ev.preventDefault()
        const next = names[(names.indexOf(name) + d + names.length) % names.length]
        paint(next)
        tabs.querySelector('[data-tab="' + next + '"]').focus()
      }
    }
    body.setAttribute("role", "tabpanel")
    paint(sections[tab] ? tab : "Story")
    toTop()
  }
  function place(p, members) {
    box.replaceChildren()
    box.className = "profile"
    aside.setAttribute("aria-label", p.name)
    aside.style.setProperty("--tone", "#9ba8ba")
    const h = el(box, "h2", "", p.label)
    h.tabIndex = -1
    el(box, "div", "kin", p.region)
    if (p.approx) el(box, "p", "aside", "The pin marks the middle of the county or region, not an exact spot.")
    const seen = new Map()
    for (const [n, what, when] of p.events) {
      if (members && !members.has(n)) continue
      const kind = { Born: "birth", Died: "death" }[what],
        sure = kind && sureOf(model.get(n), kind),
        once = model.placesOf(n)[0]
      // A place can be sure for one person and a guess for the next.
      const text = [what, when].filter(Boolean).join(" ") + (sure && !sure.known ? " (" + sure.word.charAt(0).toLowerCase() + sure.word.slice(1) + ")" : "")
      if (!seen.has(once)) seen.set(once, [])
      if (!seen.get(once).includes(text)) seen.get(once).push(text)
    }
    const total = peopleAt(model, p, members).total
    el(box, "h3", "", total === 1 ? "One " + view.noun + " here" : total ? total + " " + view.nouns + " here" : "No one from this group is linked to this place")
    for (const [n, what] of seen) {
      const who = model.get(n),
        b = button(box, "kinrow", "Open " + who.brief, () => onPerson(n))
      b.dataset.n = n
      b.style.setProperty("--tone", tone(n))
      el(b, "i", "")
      const t = el(b, "span", "", who.brief)
      el(t, "small", "", what.join(". "))
    }
    toTop()
  }
  const inside = (g) => model.groups.filter((k) => k.parent === g.id)
  // "By war, 1774 to 1945": from the first to the last of them that this reader has someone in.
  const span = (g) => {
    const years = inside(g).filter((k) => k.people.length && !k.apart).flatMap((k) => k.when.match(/\d{4}/g) || [])
    return years.length ? "By war, " + years[0] + " to " + years.at(-1) : ""
  }
  function back(name, go) {
    const b = button(box, "allgroups", "Back to " + (name === "All groups" ? "all groups" : name), go, name)
    b.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>')
  }
  // The list of groups. With "of", the groups inside one of them.
  function groups(current, of) {
    const within = of && model.groups.find((g) => g.id === of)
    box.replaceChildren()
    box.className = "profile groups"
    aside.setAttribute("aria-label", within ? within.name : "Groups")
    aside.style.setProperty("--tone", "#9ba8ba")
    if (within) back("All groups", onGroups)
    const h = el(box, "h2", "", within ? within.name : "Groups")
    h.tabIndex = -1
    el(box, "p", "aside", "Choose one to see only those people in every view. Choose its number for " + (within ? "their names and how each of them served." : "a list of names."))
    const add = (host, id, name, when, ids, open) => {
      const row = el(host, "div", "grouprow"),
        many = ids.length + (ids.length === 1 ? " person" : " people")
      const b = button(row, "group", (open ? "Open " : "Show ") + name + ", " + many, open || (() => onGroup(id)))
      if (!open) b.setAttribute("aria-pressed", String((current?.id || "") === id))
      else if (current && (current.id === id || current.parent === id)) b.setAttribute("aria-current", "true")
      const t = el(b, "span", "", name)
      if (when) el(t, "small", "", when)
      const strand = el(b, "i", "mix")
      const mix = [0, 1, 2, 3].map((k) => ids.filter((n) => model.get(n).branch === k).length)
      mix.forEach((n, k) => {
        if (!n) return
        const bit = el(strand, "u", "")
        bit.style.flexGrow = n
        bit.dataset.line = k
      })
      const c = button(row, "howmany", "List the " + many + " in " + name, () => onPeople(id), String(ids.length))
      c.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>')
    }
    if (within) {
      const list = inside(within),
        wars = list.filter((g) => !g.apart),
        others = list.filter((g) => g.apart)
      add(box, within.id, within.short || within.name, "", within.people)
      for (const g of wars) {
        const more = g.kin.length && (g.people.length ? "and " : "only ") + g.kin.length + (g.kin.length > 1 ? " relatives" : " relative")
        add(box, g.id, g.short || g.name, [g.when, more].filter(Boolean).join(", "), g.people, g.people.length ? null : () => onPeople(g.id))
      }
      const twice = within.people.filter((n) => wars.filter((g) => g.people.includes(n)).length > 1)
      if (twice.length) el(box, "p", "aside", names(twice) + " served in more than one war. " + (twice.length > 1 ? "Each of them is" : "This person is") + " counted once in the total.")
      if (wars.some((g) => g.kin.length)) el(box, "p", "aside", "Relatives are brothers, sons and others who are not in the tree themselves. They are listed with their war and never counted.")
      if (others.length) {
        el(box, "h3", "", "Not counted as veterans")
        for (const g of others) add(box, g.id, g.name, g.when, g.people)
      }
      return toTop()
    }
    add(box, "", view.plain ? "Everyone" : "Your ancestors", "", model.everyone.people)
    if (!view.same) {
      const row = el(box, "div", "grouprow"),
        name = view.whole ? "Only your ancestors" : "The whole tree",
        many = view.size(!view.whole)
      const b = button(row, "group", name + ", " + many + " people", () => actions.onWhole(!view.whole))
      const t = el(b, "span", "", name)
      el(t, "small", "", view.whole ? "" : "Everyone, and the lines you do not come down from")
      el(row, "span", "manythere", String(many))
    }
    const bySection = new Map()
    for (const g of model.groups) {
      if (g.parent) continue
      if (!bySection.has(g.section)) bySection.set(g.section, [])
      bySection.get(g.section).push(g)
    }
    for (const [name, list] of bySection) {
      el(box, "h3", "", name)
      if (list.some((g) => g.status)) el(box, "p", "aside", "Each " + view.noun + " is counted once, under one of these. They are about each family link, not about every date and place.")
      for (const g of list) add(box, g.id, g.name, [g.status !== g.name && g.status, span(g) || g.when].filter(Boolean).join(", "), g.people, inside(g).length ? () => onGroups(g.id) : null)
    }
    toTop()
  }
  // How one person served: the side, the unit, the dates, and what says so. "war" names the war too.
  function served(host, s, n, war) {
    const card = el(host, "div", "proven served")
    card.style.setProperty("--tone", tone(n))
    const top = [war && model.groups.find((g) => g.id === s.war)?.short, s.side].filter(Boolean).join(". ")
    if (top) el(card, "strong", "", top)
    if (s.as) el(card, "p", "", s.as + ". " + s.when + ".")
    el(card, "p", "", s.says)
    if (s.sure) el(card, "p", "aside", SERVED[s.sure] + s.why + "." + (model.get(n).solid ? "" : " The link from here to the family rests on the shared tree."))
    const d = model.recordById.get(s.record)
    if (d) button(card, "vx-jump", "See the record: " + d.title, () => onRecord(d), "See the record")
  }
  const names = (ids) => {
    const all = ids.map((n) => model.get(n).brief)
    return all.length > 1 ? all.slice(0, -1).join(", ") + " and " + all.at(-1) : all.join("")
  }
  // What a count leaves out, and where it overlaps another. Worked out from the people in it.
  function scopeNotes(group) {
    const ids = group ? group.people : model.everyone.people,
      out = [],
      some = (n) => (n === ids.length ? "All " + n : n + " of them")
    if (!group) {
      const living = [...model.people.values()].filter((p) => p.status === "Living" && view.mine(p.n)).length
      out.push("Each " + view.noun + " is counted once: " + Object.entries(model.everyone.status).map(([k, v]) => v.length + " " + k.toLowerCase()).join(", ") + ".")
      if (living) out.push(living > 1 ? "The " + living + " living people at the start of the tree are not counted." : "The living person at the start of the tree is not counted.")
    }
    const twice = ids.filter((n) => model.placesOf(n).filter(view.drawn).length > 1)
    if (twice.length)
      out.push("More than one line leads back to " + names(twice) + (twice.length > 1 ? ". They have more than one place in the tree but are" : ", who has more than one place in the tree but is") + " counted once.")
    if (group?.status) {
      const stronger = model.everyone.people.filter((n) => !ids.includes(n) && model.placesOf(n).some((k) => view.drawn(k) && model.get(k).status === group.status))
      for (const n of stronger) out.push(model.get(n).brief + " also has a link like this on a second line, but counts under " + model.get(n).status + ", the stronger one.")
    }
    if (group?.status === "Conflict") {
      const bad = ids.filter((n) => model.get(n).raw.bad).length
      if (bad) out.push("For " + some(bad).toLowerCase() + ", the link itself does not hold up." + (bad < ids.length ? " For the rest, only the dates or names disagree." : ""))
    }
    const cut = ids.filter((n) => model.placesOf(n).filter(view.drawn).every((k) => brokenLink(model, k))).length
    if (cut) out.push(some(cut) + (cut === 1 ? " is" : " are") + " further back than a link that does not hold up, so " + (cut === 1 ? "that person" : "they") + " may not belong to this family. They still count here.")
    if (group && scopes[group.section]) out.push(scopes[group.section].note)
    return out
  }
  function people(group, current) {
    const ids = group ? group.people : model.everyone.people,
      name = group?.name || (view.plain ? "Everyone" : "Your ancestors"),
      e = EVIDENCE[group?.status]
    box.replaceChildren()
    box.className = "profile who"
    aside.setAttribute("aria-label", name)
    aside.style.setProperty("--tone", "#9ba8ba")
    const above = group && model.groups.find((g) => g.id === (group.parent || (inside(group).length && group.id)))
    back(above ? above.name : "All groups", above ? () => onGroups(above.id) : onGroups)
    const h = el(box, "h2", "", name)
    h.tabIndex = -1
    el(box, "div", "kin", (group ? ids.length + " of " : "") + model.ancestors + " " + view.nouns)
    const kin = group?.kin || []
    if (e) {
      const mark = el(box, "div", "proof")
      mark.style.setProperty("--proof", light ? e.day : e.color)
      el(mark, "strong", "", LINK[group.status]?.label || group.status)
      el(mark, "span", "", LINK[group.status]?.means || e.means)
    } else if (group?.why) el(box, "p", "", group.why.replace(/\.?$/, "."))
    if (ids.length && (current?.id || "") !== (group?.id || "")) button(box, "show", "", () => onGroup(group?.id || ""), group ? "Show only these people" : view.plain ? "Show everyone" : "Show all your ancestors").removeAttribute("aria-label")
    for (const t of scopeNotes(group)) el(box, "p", "aside", t)
    model.families.forEach((f, i) => {
      const line = ids.filter((n) => model.get(n).branch === i)
      if (!line.length) return
      el(el(box, "h3", "", f + " line "), "small", "", String(line.length))
      for (const n of line) {
        const mine = (group?.served || []).filter((s) => model.placesOf(n).includes(s.n))
        // A name and how they served stay together where the list runs in two columns.
        const host = mine.length ? el(box, "div", "veteran") : box
        kinRow(host, n)
        for (const s of mine) served(host, s, n, !group.parent)
      }
    })
    if (kin.length) {
      const h = el(box, "h3", "", "Other relatives who served ")
      el(h, "small", "others", String(kin.length))
      el(box, "p", "aside", "Not in the tree themselves, so not counted among the " + view.nouns + ".")
      for (const k of kin) {
        const d = model.recordById.get(k.record)
        const b = button(box, "tale kin-served", k.name + ", " + k.tie + (d ? ". Read: " + d.title : ""), () => d && onRecord(d))
        el(b, "strong", "", k.name)
        el(b, "small", "", k.tie)
        el(b, "span", "", k.side + ". " + k.as + ". " + k.when + ". " + k.says)
        el(b, "small", "", SERVED[k.sure] + k.why + (d ? "   ·   See the record" : ""))
      }
    }
    toTop()
  }
  return {
    person,
    place,
    groups,
    people,
    tall,
    // The sheet takes the shape of the page again: a turned phone, a narrower split view, a new person.
    fit: () => sheet.stand(sheet.at),
    get lowered() {
      return sheet.at === "low"
    },
    where: () => ({ at: box.scrollTop, more: more()?.scrollTop || 0, all: aside.scrollTop, sheet: sheet.at }),
    stand(spot) {
      sheet.stand(spot.sheet || "half")
      box.scrollTop = spot.at
      if (more()) more().scrollTop = spot.more || 0
      aside.scrollTop = spot.all
    },
    focus: () => box.querySelector("h2")?.focus({ preventScroll: true }),
    set light(v) {
      light = v
    },
    setText,
    // Any other page of the panel: fill(box) writes it.
    page(name, cls, fill) {
      box.replaceChildren()
      box.className = "profile " + cls
      aside.setAttribute("aria-label", name)
      aside.style.setProperty("--tone", "#9ba8ba")
      fill(box)
      toTop()
    },
  }
}
