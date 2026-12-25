// Whose family is this? The tree holds the ancestors of person 1, father 2n and mother 2n+1. This
// file works out what anyone else in the family would call the same people. Every view asks it.
//
// THE RULE. A person is one of two things:
//   { self: 2 }                               someone in the tree, or
//   { from: [{ ids: [4, 5], back: 2 }] }      someone who is not, who comes down from the people in
//                                             "ids" (one parent or a couple), "back" generations ago.
//                                             A second entry is for someone who comes down from two.
// 1. Their ancestors are those people and everyone above them. Each is as many generations away as
//    the first ones, plus the steps up from there. Somebody who stands in the tree twice is one
//    person, so whoever comes down from one of the places has the parents of the other place too.
// 2. Anyone else in the tree is a blood relative if one of those ancestors is theirs too. The nearest
//    one they share decides the word: a steps to it from you, b steps from them. Sharing only one
//    of a couple makes it "half".
// 3. Everyone left shares no ancestor in the tree, and is described from the person it starts with.
//
// The tree is then drawn from its new start. A SLOT is a place in that drawing, numbered as the
// tree itself is: 1 at the start, father 2s, mother 2s+1. The four colors are slots 4 to 7. For
// person 1, and while the whole tree is shown, every slot is the person's own number.
import layer from "../content/viewpoint.json"

export const YOU = -1 // someone who is not in the tree
const BETWEEN = [-2, -3] // the unnamed parent on each side, for someone who comes down from two couples
const NEUTRAL = "#c3cbd9"
const FURTHEST = 12
const gen = (n) => Math.floor(Math.log2(n))
const list = (x) => (Array.isArray(x) ? x : [])
const ordinal = (n) => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th")
const small = (s) => s.charAt(0).toLowerCase() + s.slice(1)

// ---------- words
// f: 0 man, 1 woman, null when nobody has said.
const pick = (f, he, she, they) => (f == null ? they : f ? she : he)
function upWord(d, f) {
  if (d === 1) return pick(f, "Father", "Mother", "Parent")
  const end = pick(f, "father", "mother", "parent")
  return d === 2 ? "Grand" + end : (d === 3 ? "Great" : ordinal(d - 2) + " great") + "-grand" + end
}
export const generationWord = (d, many) => upWord(d, null) + (many ? "s" : "")
function downWord(d, f) {
  if (d === 1) return pick(f, "Son", "Daughter", "Child")
  const end = pick(f, "son", "daughter", "child")
  return d === 2 ? "Grand" + end : (d === 3 ? "Great" : ordinal(d - 2) + " great") + "-grand" + end
}
const greats = (d, word) => (d < 1 ? word : (d === 1 ? "Great" : ordinal(d) + " great") + "-" + small(word))
const FIRST = ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth"]
const TIMES = ["", " once removed", " twice removed"]
function sideWord(a, b, f, half) {
  if (a === 0) return downWord(b, f)
  let word
  if (a === 1 && b === 1) word = pick(f, "Brother", "Sister", "Brother or sister")
  else if (b === 1) word = greats(a - 2, pick(f, "Uncle", "Aunt", "Uncle or aunt"))
  else if (a === 1) word = greats(b - 2, pick(f, "Nephew", "Niece", "Nephew or niece"))
  else {
    const near = Math.min(a, b) - 1,
      off = Math.abs(a - b)
    word = (FIRST[near] || ordinal(near)) + " cousin" + (TIMES[off] ?? " " + off + " times removed")
  }
  return half ? (/cousin/.test(word) ? "Half " : "Half-") + small(word) : word
}

// ---------- who someone says they are
// "2", or "4.5-2" for a grandchild of 4 and 5. "52.53-4_54.55-4" comes down from two couples.
export const writeWho = (who) => (who.self ? String(who.self) : who.from.map((f) => f.ids.join(".") + "-" + f.back).join("_"))
export function readWho(text, raw) {
  text = String(text ?? "")
  let who = null
  if (/^\d{1,6}$/.test(text)) who = { self: +text }
  else if (/^\d{1,6}(\.\d{1,6})?-\d{1,2}(_\d{1,6}(\.\d{1,6})?-\d{1,2})?$/.test(text))
    who = {
      from: text.split("_").map((part) => {
        const [ids, back] = part.split("-")
        return { ids: ids.split(".").map(Number).sort((a, b) => a - b), back: +back }
      }),
    }
  return who && !faultIn(who, raw) ? who : null
}
// Why this cannot be anyone, or "".
export function faultIn(who, raw) {
  if (who.self) return raw[who.self]?.st === "Living" ? "" : "Not a living person in the tree."
  if (!who.from?.length || who.from.length > 2) return "Choose one couple or two."
  for (const { ids, back } of who.from) {
    if (!ids.length || ids.length > 2 || ids.some((n) => !raw[n])) return "Not in the tree."
    if (ids.length === 2 && (ids[0] ^ 1) !== ids[1]) return "Not a couple."
    if (!(Number.isInteger(back) && back >= 1 && back <= FURTHEST)) return "Too far back."
  }
  if (who.from.length === 2) {
    const [a, b] = who.from,
      above = (n, m) => {
        for (; n; n >>= 1) if (n === m) return true
        return false
      }
    if (a.ids.some((n) => b.ids.some((m) => above(n, m) || above(m, n)))) return "One of these comes down from the other already."
    if ([a, b].some((f) => f.back === 1) && (a.ids.length > 1 || b.ids.length > 1)) return "These would already be both parents."
  }
  return ""
}
// Two places hold one person when the name, birth year and death year all match.
export const identityOf = (n, p) => (p.y0 ? [p.g, p.s, p.y0, p.y1].join("|") : +n)
const known = new WeakMap() // the places of everyone, for each family that has been read
function placesIn(raw) {
  if (known.has(raw)) return known.get(raw)
  const same = new Map(),
    out = new Map()
  for (const [k, p] of Object.entries(raw)) {
    if (p.st === "Living") continue
    const id = identityOf(k, p)
    if (!same.has(id)) same.set(id, [])
    same.get(id).push(+k)
  }
  for (const ns of same.values()) if (ns.length > 1) for (const n of ns) out.set(n, ns)
  known.set(raw, out)
  return out
}

// raw: data.json's people. whole: show everyone, and only change the words. name: what an outsider is called.
export function createViewpoint(raw, who = { self: 1 }, { whole = false, name = "" } = {}) {
  const self = who.self || 0,
    start = self === 1, // the person the tree was made for
    // Their own brothers and sisters have the same ancestors at the same distance.
    same = start || (who.from?.length === 1 && who.from[0].back === 1 && who.from[0].ids.join() === "2,3"),
    called = (p) => p.g.match(/“([^”]+)”/)?.[1] || p.g.split(" ")[0],
    first = raw[1]?.g ? called(raw[1]) : "the first person"
  whole = whole && !same
  const plain = start || whole, // drawn exactly as the tree is numbered
    places = placesIn(raw),
    sex = (n) => (n === 1 ? { son: 0, daughter: 1 }[layer.first?.is] ?? null : n % 2)

  // ---------- 1. ancestors, and how far
  const dist = new Map()
  const climb = (n, d) => {
    if (!raw[n] || dist.get(n) <= d) return
    dist.set(n, d)
    climb(2 * n, d + 1)
    climb(2 * n + 1, d + 1)
  }
  if (self) climb(self, 0)
  else for (const f of who.from) for (const n of f.ids) climb(n, f.back)
  const straight = new Set(dist.keys()), // reached without changing places
    twin = new Map() // another place of an ancestor, to the place they are an ancestor in
  for (let again = true; again; ) {
    again = false
    for (const [n, d] of [...dist])
      for (const k of places.get(n) || [])
        if (!dist.has(k)) {
          twin.set(k, n)
          climb(k, d)
          again = true
        }
  }

  // ---------- 2. relatives beside the line
  const beside = new Map()
  if (!start)
    for (const [q, a] of dist)
      for (let k = q >> 1, b = 1; k; k >>= 1, b++) {
        if (dist.has(k)) continue
        const now = beside.get(k)
        if (now && (now.a + now.b < a + b || (now.a + now.b === a + b && now.full))) continue
        const mate = q ^ 1
        beside.set(k, { q, a, b, full: !a || !raw[mate] || dist.get(mate) === a })
      }
  // The one function that says what someone is to the person looking.
  function relation(n) {
    if (n === YOU) return "You"
    if (n === self) return start ? "Where the tree starts" : "You"
    if (dist.has(n)) return upWord(dist.get(n), sex(n))
    const r = beside.get(n)
    if (r) return sideWord(r.a, r.b, sex(n), !r.full)
    return first + "'s " + small(upWord(gen(n), sex(n)))
  }
  // The people a relative beside the line shares with the person looking: one, or a couple.
  function sharedWith(n) {
    const r = beside.get(n)
    if (!r?.a) return []
    return [r.q, r.q ^ 1].filter((k) => dist.get(k) === r.a).sort((x, y) => x - y)
  }
  const related = (n) => n === YOU || dist.has(n) || beside.has(n)
  // The same words inside a sentence.
  const spoken = (n) => (n === self || n === YOU ? "you" : related(n) ? "your " + small(relation(n)) : relation(n))

  // How many people there are: this person's ancestors, or everyone, each counted once.
  function size(all) {
    const once = new Set()
    for (const k of Object.keys(raw)) if (raw[k].st !== "Living" && (all || dist.has(+k))) once.add(places.get(+k)?.[0] ?? +k)
    return once.size
  }

  // ---------- the drawing
  const at = new Map(),
    slot = new Map()
  let skip = 0 // generations between the start and its first row, or null when they differ
  const parentOf = (n, side) => {
    const own = 2 * n + side
    if (raw[own]) return own
    const other = (places.get(n) || []).find((k) => twin.has(k) && raw[2 * k + side])
    return other ? 2 * other + side : null
  }
  function grow(s, n) {
    if (n == null || slot.has(n)) return
    at.set(s, n)
    slot.set(n, s)
    grow(2 * s, parentOf(n, 0))
    grow(2 * s + 1, parentOf(n, 1))
  }
  const seat = (n) => (n === 1 ? sex(1) || 0 : n % 2)
  if (!plain) {
    if (self) grow(1, self)
    else {
      at.set(1, YOU)
      slot.set(YOU, 1)
      if (who.from.length === 1) {
        for (const n of who.from[0].ids) grow(2 + seat(n), n)
        skip = who.from[0].back - 1
      } else {
        who.from.forEach((f, i) => {
          if (f.back === 1) return grow(2 + i, f.ids[0])
          at.set(2 + i, BETWEEN[i])
          slot.set(BETWEEN[i], 2 + i)
          for (const n of f.ids) grow(2 * (2 + i) + seat(n), n)
        })
        const [a, b] = who.from.map((f) => f.back)
        skip = a !== b ? null : Math.max(0, a - 2)
      }
    }
  }
  const slotOf = plain ? (n) => (raw[n] ? n : 0) : (n) => slot.get(n) || slot.get(twin.get(n)) || 0
  const inSlot = plain ? (s) => (raw[s] ? s : null) : (s) => at.get(s) ?? null
  const drawn = plain ? (n) => !!raw[n] : (n) => slot.has(n)
  // Everyone further back than the tree is drawn from here counts as beyond the last row.
  const depth = (n) => (slotOf(n) ? gen(slotOf(n)) : Infinity)
  // The line a person belongs to, 0 to 3. The people at the start have none while they live. A
  // parent of the start who has died is counted on their father's line, which has their name.
  const lineOfRow = (s) => (inSlot(2 * s) != null ? 2 * s - 4 : 2 * s - 3)
  function branch(n) {
    const s = slotOf(n)
    if (s > 3) return (s >> (gen(s) - 2)) - 4
    return s > 1 && raw[n]?.st !== "Living" && raw[n] ? lineOfRow(s) : null
  }
  const heads = [4, 5, 6, 7].map((s) => {
    const n = inSlot(s) ?? (s - 4 === lineOfRow(s >> 1) ? inSlot(s >> 1) : null)
    return n > 0 ? n : null
  })
  const root = plain ? 1 : self || YOU
  // From someone back to the start of the drawing, both included. Null for someone not in it.
  function path(n) {
    const out = []
    for (let s = slotOf(n); s; s >>= 1) out.push(inSlot(s))
    return out.length ? out : null
  }
  const above = (n) => inSlot(slotOf(n) >> 1) ?? root // the next person toward the start
  const label = self ? called(raw[self]) : name || "You"
  // What to print between someone's line and an outsider: the generations that have no name here.
  function between(n) {
    if (self || plain) return []
    let s = slotOf(n)
    while (s > 3) s >>= 1
    const one = who.from.length === 1,
      from = one ? who.from[0].back - 1 : who.from[s - 2]?.back - 2
    return from > 0 ? Array.from({ length: from }, (_, i) => "your " + small(generationWord(from - i))) : []
  }
  const stand = (id, words) => ({
    ...{ n: id, raw: { g: words, s: "", st: "Living" }, name: words, full: words, short: words, brief: words, called: "", relation: id === YOU ? "You" : words },
    ...{ years: "", born: null, died: null, status: "Living", branch: null, color: NEUTRAL, solid: true, gen: id === YOU ? 0 : 1, photo: null },
  })
  const extra = new Map()
  if (!self) {
    extra.set(YOU, stand(YOU, label))
    if (who.from.length > 1) who.from.forEach((f, i) => f.back > 1 && extra.set(BETWEEN[i], stand(BETWEEN[i], generationWord(f.back - 1).replace(/^./, (c) => "Your " + c.toLowerCase()))))
  }

  // ---------- sentences written for person 1
  const has = (ids) => ids.every((n) => dist.has(n))
  // The families of the tree's four grandparents that this person comes down from too.
  function shared() {
    const lines = [4, 5, 6, 7].filter((h) => [...dist.keys()].some((n) => n > 3 && n >> (gen(n) - 2) === h)).map((h) => raw[h]?.s)
    const words = lines.length > 1 ? lines.slice(0, -1).join(", ") + " and " + lines.at(-1) : lines[0]
    return lines.length === 4 ? "You come down from all four." : lines.length ? "You share the " + words + (lines.length > 1 ? " lines." : " line.") : ""
  }
  const fill = (words) =>
    words.replace(/\{(\w+)\}/g, (all, key) => (key === "first" ? first : key === "shared" ? shared() : raw[key] ? spoken(+key) : all)).replace(/(^|[.!?] )(your|you)\b/g, (all, gap, w) => gap + "Y" + w.slice(1))
  const changes = same ? [] : layer.sentences.filter((e) => !(e.keep && has(e.keep))).map((e) => [e.says, fill(e.as)])
  // A new sentence that nobody has written a version of yet still says whose it is. Words inside
  // quotation marks are somebody else's and stay.
  const quoted = /“[^”]*”|"[^"]*"|(?<![\p{L}\d])'[^']*'(?!\p{L})/gu
  function outside(s, change) {
    let out = "",
      from = 0
    for (const m of s.matchAll(quoted)) {
      out += change(s.slice(from, m.index)) + m[0]
      from = m.index + m[0].length
    }
    return out + change(s.slice(from))
  }
  const settled = new Set()
  function tell(s) {
    if (same || typeof s !== "string" || !s) return s
    let done = false
    for (const [says, as] of changes)
      if (s.includes(says)) {
        s = s.replaceAll(says, as)
        done = true
      }
    if (done) settled.add(s)
    else if (!settled.has(s) && !layer.sentences.some((e) => s.includes(e.says))) s = outside(s, (t) => t.replace(/\b([Yy])our\b/g, first + "'s"))
    return s
  }
  // data.json as this person should read it. The words of the records themselves are left alone.
  function retell(J) {
    if (same) return J
    const with_ = (o, keys) => {
      const out = { ...o }
      for (const k of keys) if (out[k]) out[k] = Array.isArray(out[k]) ? out[k].map(tell) : tell(out[k])
      return out
    }
    return {
      ...J,
      people: Object.fromEntries(Object.entries(J.people || {}).map(([k, p]) => [k, with_(p, ["n", "story", "link", "facts"])])),
      records: list(J.records).map((r) => with_(r, ["title", "says", "why", "fit_note"])),
      // The first title stays as the key to content/story.json.
      chapters: list(J.chapters).map((c) => ({ ...with_(c, ["title", "text"]), key: c.title })),
      groups: list(J.groups).map((g) => with_(g, ["why"])),
    }
  }

  return {
    ...{ who, key: writeWho(who) + (whole ? "|whole" : ""), self, start, same, whole, plain, first, label, root, skip },
    // "Path to you", "Path to Ada". The whole tree goes back to the person it was made for.
    toStart: plain ? first : label === "You" ? "you" : label,
    // Who the totals count: everyone in the tree, or this person's ancestors.
    noun: whole ? "person" : "ancestor",
    nouns: whole ? "people" : "ancestors",
    relation,
    spoken,
    related,
    sharedWith,
    size,
    distance: (n) => dist.get(n) ?? null,
    isAncestor: (n) => dist.has(n) && n !== self,
    ancestors: dist,
    // In this drawing, and so counted, listed and shown.
    mine: whole ? (n) => !!raw[n] : (n) => dist.has(n),
    twin: (n) => twin.get(n) ?? null,
    straight: (n) => straight.has(n),
    drawn,
    slotOf,
    inSlot,
    depth,
    branch,
    heads,
    path,
    above,
    extra,
    parents: (n) => [0, 1].map((side) => inSlot(2 * slotOf(n) + side)),
    keys: () => (plain ? Object.keys(raw).map(Number) : [...at.values()]),
    // The people an outsider named as their own: how the tree links them further down says nothing here.
    anchor: (n) => !self && !whole && who.from.some((f) => f.ids.includes(n)),
    between,
    tell,
    retell,
  }
}

// "Ada", "Grandchild of Tom Marsh and Ada Penhallow"
export function describeWho(who, nameOf) {
  if (who.self) return nameOf(who.self)
  return who.from.map((f, i) => (i ? small : (s) => s)(downWord(f.back, null)) + " of " + f.ids.map(nameOf).join(" and ")).join(" and ")
}

// ---------- the drawings
// Fan numbers its cells by slot. This gives it the family in slots and turns every number that
// passes between it and the app, so the drawing itself knows nothing of who is looking.
export function mountBySlot(mount, host, model, calls, lightAt) {
  const v = model.view
  if (v.plain) return mount(host, model, calls)
  const people = new Map()
  for (const n of v.keys()) people.set(v.slotOf(n), { ...model.get(n), n: v.slotOf(n) })
  const slots = (ids) => ids && new Set([...ids].map(v.slotOf).filter(Boolean)),
    fan = mount(host, { people, maxYear: model.maxYear, lightAt: (s) => lightAt(v.inSlot(s)) }, { ...calls, onSelect: (s) => calls.onSelect(v.inSlot(s)) })
  return {
    ...fan,
    has: (n) => fan.has(v.slotOf(n)),
    fly: (n, ...rest) => fan.fly(v.slotOf(n), ...rest),
    frame: (n, ...rest) => fan.frame(v.slotOf(n), ...rest),
    carry(coming) {
      const seen = fan.carry(coming)
      return seen && { ...seen, id: v.inSlot(seen.id) }
    },
    update(patch) {
      const p = { ...patch }
      if (p.id) p.id = v.slotOf(p.id)
      if (p.id === 1) p.id = 0
      if (p.link) p.link = p.link.map(v.slotOf)
      for (const k of ["members", "path"]) if (k in p) p[k] = slots(p[k])
      fan.update(p)
    },
  }
}
