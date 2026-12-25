// "Who are you?": the page where a visitor says who they are, and the card that asks on a first visit.
// What an answer means is worked out in src/viewpoint.js. No living person is named here who is not
// already in the tree. A name typed here goes to this browser's own storage and nowhere else.
import { el, button } from "./shared.js"
import { createViewpoint, describeWho, faultIn, generationWord, writeWho } from "./viewpoint.js"

const LINK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>'
const plain = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f“”‘’"']/g, "")
const and = (words) => (words.length > 1 ? words.slice(0, -1).join(", ") + " and " + words.at(-1) : words.join(""))

export function whoPage(panel, model, { now, name: typed, link, onSee }) {
  const raw = model.J.people,
    first = createViewpoint(raw),
    nameOf = (n) => model.get(n).short,
    brothers = { from: [{ ids: [2, 3], back: 1 }] }
  let name = typed || "",
    done = [] // a couple already chosen, while a second is looked for

  // Every couple in the tree, nearest first. A parent whose partner is not known stands alone.
  const couples = Object.keys(raw)
    .map(Number)
    .sort((a, b) => a - b)
    .filter((n) => n > 1 && (n % 2 === 0 || !raw[n ^ 1]))
    .map((n) => {
      const ids = [n, n ^ 1].filter((k) => raw[k])
      return { ids, back: Math.floor(Math.log2(n)), words: plain(ids.map((k) => model.get(k).name + " " + model.get(k).brief + " " + nameOf(k)).join(" ")) }
    })
  const yearsOf = (ids) => ids.map((k) => (raw[k].st === "Living" ? "" : model.get(k).years)).filter(Boolean).join(", ")

  function row(host, label, detail, go, pressed) {
    const line = el(host, "div", "grouprow"),
      b = button(line, "group", [label, detail].filter(Boolean).join(", "), go)
    if (pressed != null) b.setAttribute("aria-pressed", String(pressed))
    const t = el(b, "span", "", label)
    if (detail) el(t, "small", "", detail)
    return line
  }
  // Copies a link. If the browser will not, the link is shown so that it can be copied by hand.
  async function copy(host, who, after) {
    host.querySelector(".linkbox")?.remove()
    const box = el(host, "div", "linkbox"),
      note = el(box, "p", "aside", "")
    note.setAttribute("role", "status")
    if (after) after.after(box)
    const url = link(who)
    try {
      await navigator.clipboard.writeText(url)
      note.textContent = "Link copied. Whoever opens it sees the tree as " + (who.self ? nameOf(who.self) : "a " + describeWho(who, nameOf).replace(/^./, (c) => c.toLowerCase())) + "."
    } catch {
      note.textContent = "Copy this link:"
      const field = el(box, "input", "")
      field.readOnly = true
      field.value = url
      field.setAttribute("aria-label", "Link")
      field.onfocus = () => field.select()
      field.focus()
    }
  }
  function person(host, box, who, label, detail) {
    const line = row(host, label, detail, () => onSee(who, name), writeWho(now) === writeWho(who)),
      b = button(line, "linkto", "Copy a link that opens as " + label, () => copy(box, who, line))
    b.innerHTML = LINK
    b.title = "Copy a link that opens as " + label
  }

  const start = () =>
    panel.page("Who are you?", "whois", (box) => {
      if (done.length) {
        const back = button(box, "allgroups", "Back", () => describe(done, done[0]), "Back")
        back.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>')
      }
      const h = el(box, "h2", "", done.length ? "Who else do you come down from?" : "Who are you?")
      h.tabIndex = -1
      if (!done.length) {
        el(box, "p", "aside", "Every relationship, count and starting point follows from your answer.")
        for (const n of [1, 2, 3]) if (raw[n]?.st === "Living") person(box, box, { self: n }, nameOf(n), n === 1 ? "The tree starts here" : first.relation(n).replace(/^./, (c) => first.first + "'s " + c.toLowerCase()))
        if (raw[2] && raw[3]) person(box, box, brothers, first.first + "'s brother or sister", "The same ancestors")
        el(box, "h3", "", "Someone else in the family")
        el(box, "p", "aside", "Choose the closest people here that you come down from. Grandparents, or a couple much further back.")
      }
      const find = el(box, "input", "find")
      find.type = "search"
      find.placeholder = "Find an ancestor by name"
      find.autocomplete = "off"
      find.setAttribute("aria-label", "Find an ancestor by name")
      const rows = el(box, "div", "")
      const paint = () => {
        const words = plain(find.value).split(/\s+/).filter(Boolean),
          fits = couples.filter((c) => words.every((w) => c.words.includes(w)) && (!done.length || !faultIn({ from: [...done, { ids: c.ids.slice(0, 1), back: 2 }] }, raw)))
        rows.replaceChildren()
        const shown = fits.slice(0, words.length ? 12 : 7)
        for (const c of shown) row(rows, and(c.ids.map(nameOf)), yearsOf(c.ids), () => describe([...done, { ids: c.ids, back: Math.max(c.back, done.length ? 2 : 1) }], c))
        if (!shown.length) el(rows, "p", "aside", "Nobody here has that name. Try a surname.")
        else if (fits.length > shown.length) el(rows, "p", "aside", (words.length ? "The nearest " + shown.length + " of " + fits.length + "." : "These are the nearest.") + " Search by name for others.")
      }
      find.oninput = paint
      paint()
    })

  // from: the couples chosen, the last of them being described now. all: everyone it could be.
  function describe(from, all) {
    const it = from.at(-1),
      others = from.slice(0, -1),
      pair = couples.find((c) => c.ids.includes(all.ids[0])).ids
    panel.page("Who are you?", "whois", (box) => {
      const back = button(box, "allgroups", "Choose someone else", () => ((done = others), start(), panel.focus()), "Choose someone else")
      back.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>')
      const h = el(box, "h2", "", and(pair.map(nameOf)))
      h.tabIndex = -1
      const again = (next) => {
        const at = [...box.querySelectorAll("button, select, input")].indexOf(document.activeElement)
        Object.assign(it, next)
        describe(from, all)
        box.querySelectorAll("button, select, input")[at]?.focus({ preventScroll: true })
      }
      if (pair.length > 1) {
        const set = el(box, "div", "either")
        set.setAttribute("role", "group")
        set.setAttribute("aria-label", "Which of them you come down from")
        for (const [label, ids] of [["Both of them", pair], ...pair.map((n) => ["Only " + nameOf(n).split(" ")[0], [n]])])
          button(set, "", label, () => again({ ids }), label).setAttribute("aria-pressed", String(ids.join() === it.ids.join()))
      }
      const many = it.ids.length > 1,
        ask = el(box, "label", "howfar", many ? "They are my" : nameOf(it.ids[0]).split(" ")[0] + " is my"),
        choose = el(ask, "select", "")
      for (let d = others.length && many ? 2 : 1; d <= 12; d++) {
        const o = el(choose, "option", "", generationWord(d, many).toLowerCase())
        o.value = d
      }
      choose.value = it.back
      choose.onchange = () => again({ back: +choose.value })
      const who = { from: from.map((f) => ({ ids: f.ids, back: f.back })) },
        fault = faultIn(who, raw),
        see = fault ? null : createViewpoint(raw, who)
      const says = el(box, "p", "sofar", "")
      says.setAttribute("role", "status")
      if (fault) says.textContent = fault
      else {
        const near = [1, 2, 3].filter((n) => raw[n] && !see.isAncestor(n) && see.related(n)).map((n) => nameOf(n) + " is " + see.spoken(n))
        says.textContent = (others.length ? "With " + and(others.map((f) => and(f.ids.map(nameOf)))) + ", " : "") + see.size() + " of the " + see.size(true) + " people in the tree are your ancestors." + (near.length ? " " + and(near) + "." : "")
      }
      if (!others.length && !fault && !(it.back === 1 && many)) button(box, "more-from", "", () => ((done = from), start(), panel.focus()), "I come down from someone else here too").removeAttribute("aria-label")
      const field = el(box, "label", "called", "First name, optional"),
        input = el(field, "input", "")
      input.value = name
      input.maxLength = 40
      input.autocomplete = "off"
      input.placeholder = "You"
      input.oninput = () => (name = input.value.trim())
      el(box, "p", "aside", "The name stays in this browser. It is never part of a link.")
      const go = button(box, "show", "", () => onSee(who, name), "See the tree as yourself")
      go.removeAttribute("aria-label")
      go.disabled = !!fault
      input.onkeydown = (e) => e.key === "Enter" && !fault && onSee(who, name)
      const share = button(box, "copylink", "", () => copy(box, who, share), "Copy a link that opens this way")
      share.removeAttribute("aria-label")
      share.disabled = !!fault
    })
  }
  start()
}

// The question on a first visit. It has a row of its own under the tree, so it covers no name.
export function askWho(scene, { first, onFirst, onOther, onSkip }) {
  const node = el(scene.parentNode, "section", "askwho")
  scene.after(node)
  node.setAttribute("aria-label", "Who is looking?")
  const close = () => node.remove()
  const text = el(node, "p", "")
  el(text, "strong", "", "Who is looking?")
  text.append(" The tree can be told from your side.")
  const row = el(node, "div", "")
  const add = (cls, label, go) => button(row, cls, label, () => (close(), go()), label)
  add("yes", "Say who I am", onOther)
  add("", "I'm " + first, onFirst)
  add("", "Skip", onSkip)
  return { node, close, skip: () => (close(), onSkip()) }
}
