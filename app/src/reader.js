// An opened record. The bar above it, with the way back and the steps to the next one, stays. All the
// rest is one leaf: made for one record, with its picture, its words and everything the visitor did to
// them, and thrown away with it. So a passage chosen in one record, a zoom, a scroll or a height can
// never reach another.
//
// A record with a picture has the picture and its words side by side, or one above the other where
// that fits better. A record without one is a single column of text. Nothing is imitated beside it.
import { el, button, lineColor, setText, bound, reducedMotion, dashOf } from "./shared.js"
import { strips, kindLabel } from "./covers.js"
import { passagesOf, cutUp } from "./evidence.js"
import { mountScan } from "./scan.js"
import { carryPiece } from "./lift.js"
import { lineOf, onCard } from "./lines.js"
import { LINKS, UNSAID } from "./links.js"

// How a record can know a person, surest first.
const KNOWS = Object.entries(LINKS).sort((a, b) => a[1].rank - b[1].rank)

export function mountReader(host, { page, nameOf, metaOf, toneOf, tell, beside = () => false, onPerson, onTimeline, onMap, onBack, onStep, onLine, onReady }) {
  const bar = el(host, "div", "rd-bar")
  const back = button(bar, "rd-back", "Back", () => onBack(), "")
  const steps = el(bar, "div", "vx-buttons rd-steps")
  button(steps, "vx-prev", "Previous record", () => onStep(-1))
  const spot = el(steps, "span", "rd-spot")
  button(steps, "vx-next", "Next record", () => onStep(1))
  let leaf = null, // the record on screen, also while it fades away
    open_ = false,
    light = false,
    leaving = null

  function makeLeaf(record, ctx) {
    const body = el(host, "div", "rd-body"),
      passages = passagesOf(record, tell),
      still = !!ctx.still,
      pictured = record.images.length > 0,
      holder = pictured ? el(body, "div", "rd-holder") : null,
      words = el(body, "article", "rd-text")
    words.tabIndex = -1
    body.classList.toggle("rd-single", !pictured)
    let slices = null, // a long, thin scan again, cut into lines that can be read
      quote = null,
      proof = null,
      runs = [], // [element, passage]
      owed = ctx.spot || null, // where this record was left, until it stands there again
      rested = null, // the scroll the reader itself chose last
      room = [0, false] // the width and the arrangement the words were last set in

    // ---------- the passage being shown ----------
    const scroll = () => [words.scrollTop, quote?.scrollTop || 0]
    // Brings the chosen words of the transcript into view.
    function reveal() {
      const lit = scan?.lit,
        run = lit && runs.find(([, p]) => p === lit)?.[0]
      if (!run) return
      // The transcript is a window for now, and opens at the words.
      if (quote.scrollHeight > quote.clientHeight + 4) quote.scrollTop = run.offsetTop - Math.max(0, (quote.clientHeight - run.offsetHeight) / 2)
      // Where the text beside the scan is short, all of it scrolls, and it too has to reach the words.
      const seen = words.getBoundingClientRect(),
        at = run.getBoundingClientRect(),
        low = at.bottom - (seen.bottom - 26),
        high = at.top - (seen.top + 12)
      if (low > 0) words.scrollTop += Math.min(low + Math.max(0, (seen.height - at.height) * 0.3), high)
      else if (high < 0) words.scrollTop += high
      rested = scroll()
    }
    // Move the words that stay from where they were to where they go, instead of jumping.
    function explain(lit) {
      if (!proof) return
      const kept = [proof.box, quote].filter(Boolean),
        quiet = still || reducedMotion.matches || !!owed,
        from = quiet ? [] : kept.map((n) => n.getBoundingClientRect().top)
      words.classList.toggle("rd-close", !!lit)
      proof.paint(lit)
      for (const [b, p] of runs) b.classList.toggle("rd-on", p === lit)
      words.scrollTop = 0
      if (quote) quote.scrollTop = 0
      reveal()
      if (owed && lit) settle()
      if (!quiet)
        kept.forEach((n, i) => {
          const d = from[i] - n.getBoundingClientRect().top
          n.animate([{ transform: "translateY(" + bound(d, -260, 260) + "px)", opacity: 0.35 }, { transform: "none", opacity: 1 }], { duration: 620, easing: "cubic-bezier(.2,.75,.2,1)" })
        })
    }
    function settle() {
      words.scrollTop = owed.top
      if (quote) quote.scrollTop = owed.quote
      owed = null
    }

    // ---------- the words ----------
    function writeProof() {
      if (!passages.length) return
      const box = el(words, "section", "rd-proof"),
        asked = ctx.tie, // the parent and child it was opened to prove, where one record proves several
        lead = (asked && passages.find((p) => p.link?.parent === asked.parent && p.link.child === asked.child)) || passages.find((p) => p.link) || passages[0]
      box.setAttribute("aria-label", "What the scan shows")
      const tabs = el(box, "div", "rd-passages")
      tabs.setAttribute("role", "group")
      tabs.setAttribute("aria-label", "Passages")
      const chips = passages.map((p) => button(tabs, "", p.name, () => scan.show(p), p.name))
      const said = el(box, "div", "rd-shows")
      said.setAttribute("aria-live", "polite")
      const line = el(said, "strong", ""),
        text = el(said, "p", "")
      const acts = el(box, "div", "vx-links")
      // While a passage is shown, the way back to the whole document is on the picture itself.
      let pressed = -1e4
      const go = button(acts, "vx-jump rd-go", "", () => {
        pressed = performance.now()
        scan.show(lead)
      }, "Show in scan")
      // The second press of a quick pair belongs to the first, whatever has moved under the finger.
      box.addEventListener("click", (e) => performance.now() - pressed < 450 && (e.stopPropagation(), e.preventDefault()), true)
      go.removeAttribute("aria-label")
      if (lead.link) button(acts, "vx-jump", "", () => onLine(lead.link), ctx.returning ? "Back to their line" : "See their line in the tree").removeAttribute("aria-label")
      proof = {
        box,
        paint(lit) {
          const held = document.activeElement === go
          tabs.hidden = !lit || passages.length < 2
          chips.forEach((b, i) => b.setAttribute("aria-pressed", String(passages[i] === lit)))
          setText(line, (lit || lead).shows)
          setText(text, lit?.text || "")
          text.hidden = !text.textContent
          go.hidden = !!lit
          if (held && lit) (tabs.hidden ? words : chips[passages.indexOf(lit)]).focus({ preventScroll: true })
        },
      }
      proof.paint(null)
    }
    function writeTranscript() {
      if (!record.transcript) return
      el(words, "h3", "", "What it says")
      quote = el(words, "blockquote", "rd-quote")
      for (const [text, p] of cutUp(record.transcript, passages)) {
        if (!p) {
          quote.append(text)
          continue
        }
        // Inline, so a long passage still runs on with the lines around it.
        const run = el(quote, "span", "rd-run", text)
        run.setAttribute("role", "button")
        run.tabIndex = 0
        run.title = "Show in scan"
        run.onclick = () => getSelection()?.toString() || (p === scan.lit ? scan.whole() : scan.show(p))
        run.onkeydown = (e) => {
          if (e.key !== "Enter" && e.key !== " ") return
          e.preventDefault()
          e.stopPropagation()
          run.onclick()
        }
        runs.push([run, p])
      }
    }
    function writeActions() {
      const actions = el(words, "div", "vx-links rd-onward")
      if (record.year && ctx.dated) button(actions, "vx-jump", "See " + record.year + " on the timeline", () => onTimeline(record), "View on timeline  ↗")
      if (ctx.map) button(actions, "vx-jump", ctx.map + ": " + record.title, () => onMap(record), ctx.map + "  ↗")
      if (!actions.children.length) actions.remove()
    }
    // Why the record knows someone in this way, unless the heading, the name or the text has said it already.
    const plainly = (t) => t.toLowerCase().replace(/[“”"'’.]/g, "").trim()
    function reason(n) {
      const { why } = record.links.get(n)
      if (!why || why === UNSAID || why === "It names “" + nameOf(n) + "”.") return ""
      return plainly(record.says + " " + record.why).includes(plainly(why)) ? "" : why
    }
    // Everyone who has to do with the record, by how it knows them, with the words that say so.
    function writePeople() {
      for (const [state, { label }] of KNOWS) {
        const people = record.people.filter((n) => record.links.get(n).state === state)
        if (!people.length) continue
        // A record that is itself in doubt has said so in full above.
        el(words, "h3", "", state === "possible" && record.doubt ? (people.length > 1 ? "Possible matches" : "Possible match") : label)
        const box = el(words, "div", "rd-people")
        box.dataset.state = state
        // A reason that holds for all of them is given once.
        const whys = people.map(reason),
          one = people.length > 1 && whys.every((w) => w === whys[0]) ? whys[0] : ""
        if (one) el(box, "p", "rd-why", one)
        people.forEach((n, i) => {
          const b = button(box, "rd-person", "Open " + nameOf(n) + ". " + label, () => onPerson(n))
          b.style.setProperty("--vx", toneOf(n))
          b.dataset.person = n
          el(b, "strong", "", nameOf(n))
          el(b, "small", "", metaOf(n))
          if (whys[i] && !one) el(b, "span", "rd-why", whys[i])
        })
      }
    }
    function write() {
      const top = el(words, "div", "vx-eye", [kindLabel(record), record.year].filter(Boolean).join("    /    "))
      top.style.whiteSpace = "pre-wrap"
      const title = el(words, "h2", "rd-title", record.title)
      title.classList.toggle("vx-long", record.title.length > 44)
      if (record.place && !record.title.includes(record.place)) el(words, "div", "vx-place", record.place)
      // Said before anything the record tells, because it holds for all of it.
      if (record.doubt) {
        const d = el(words, "p", "rd-doubt")
        el(d, "strong", "", LINKS.possible.label)
        if (record.doubtWhy && !plainly(record.says).includes(plainly(record.doubtWhy))) el(d, "span", "", record.doubtWhy)
      }
      writeProof()
      if (record.says) el(words, "p", "vx-copy", record.says)
      if (record.why) el(words, "p", "vx-copy", record.why)
      if (pictured) {
        slices = el(words, "div", "rd-slices")
        slices.hidden = true
        writeActions()
      }
      writeTranscript()
      if (record.caution) {
        const c = el(words, "p", "rd-caution")
        el(c, "strong", "", "What is uncertain")
        el(c, "span", "", record.caution)
      }
      writePeople()
      if (record.citation) {
        // Many sources begin with the record's own title, which stands above already.
        const rest = record.citation.startsWith(record.title) ? record.citation.slice(record.title.length).replace(/^[\s.,;:]+/, "") : ""
        el(words, "h3", "", "Source")
        el(words, "p", "rd-source", rest || record.citation)
      }
      if (!pictured) writeActions()
    }

    // ---------- its place on the page ----------
    // The picture goes above its words where the page is tall or narrow, and beside an open profile,
    // which would otherwise be a third column.
    function arrange() {
      const w = body.clientWidth,
        h = body.clientHeight
      if (!w || !h) return
      const stacked = pictured && (w <= 480 || w / host.clientHeight <= 1.05 || beside()),
        turned = room[0] && (w !== room[0] || stacked !== room[1]),
        // Only the height changed, as when a browser hides its bars. Words that were scrolled by hand stay.
        moved = rested && scroll().some((v, i) => Math.abs(v - rested[i]) > 2)
      const held = turned && words.contains(document.activeElement) && document.activeElement
      body.classList.toggle("rd-stacked", stacked)
      room = [w, stacked]
      scan?.measure(stacked, w, h)
      // Someone whose profile has just been opened from here stays in view beside it.
      if (held) held.scrollIntoView({ block: "nearest" })
      if (!scan?.lit || (!turned && moved)) return
      reveal()
      // The rest of the page may still be finding its new form.
      if (turned) requestAnimationFrame(() => leaf?.body === body && reveal())
    }
    const sight = new ResizeObserver(() => !host.hidden && arrange())
    let scan = null,
      arrived
    const ready = new Promise((done) => (arrived = done))
    write()
    if (pictured) {
      scan = mountScan(holder, record, {
        page,
        passages,
        many: ctx.total > 1,
        still,
        onChoose: explain,
        onStep,
        onReady(file, aspect) {
          slices.replaceChildren()
          slices.hidden = !(aspect > 4.4)
          if (!slices.hidden) strips(slices, file, aspect, 3.1, 5)
          arrange()
          onReady()
          arrived()
        },
      })
      const chosen = owed?.passage && passages.find((p) => p.id === owed.passage)
      if (chosen) scan.show(chosen, true)
      else if (owed?.page || ctx.lift?.page) scan.turn(owed?.page || ctx.lift.page)
    }
    sight.observe(body)
    return {
      record,
      body,
      words,
      holder,
      ready,
      get scan() {
        return scan
      },
      // Once it is on the page and has its size.
      begin() {
        arrange()
        if (owed && !owed.passage) settle()
      },
      where: () => ({ page: scan?.page || 0, passage: scan?.lit?.id || null, top: words.scrollTop, quote: quote?.scrollTop || 0 }),
      destroy() {
        sight.disconnect()
        scan?.destroy()
        body.remove()
      },
    }
  }

  // ctx.spot: where this record was left, from where(), to stand there again.
  function open(record, ctx) {
    leaving?.cancel()
    leaving = null
    host.inert = false
    const fresh = host.hidden
    leaf?.destroy()
    light = ctx.light
    host.hidden = false
    setText(back, "‹   " + ctx.back)
    back.setAttribute("aria-label", "Back to " + ctx.back)
    steps.hidden = !(ctx.total > 1)
    setText(spot, ctx.total > 1 ? ctx.at + 1 + " / " + ctx.total : "")
    host.setAttribute("aria-label", record.title)
    open_ = true
    leaf = makeLeaf(record, ctx)
    tint(light)
    leaf.begin()
    landing?.()
    if (fresh && ctx.lift && leaf.scan && !ctx.still && !reducedMotion.matches) bringIn(ctx.lift)
    else if (fresh && !ctx.still && !ctx.brought && !reducedMotion.matches) {
      host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" })
      ;(leaf.holder || leaf.words).animate([{ transform: "translateY(14px)" + (leaf.holder ? " scale(.985)" : "") }, { transform: "none" }], { duration: 520, easing: "cubic-bezier(.2,.75,.2,1)" })
    }
    if (ctx.focus !== false) back.focus({ preventScroll: true })
  }
  // The piece that was read on the card goes to its own place, and the page comes up around it.
  let landing = null
  function bringIn(lift) {
    const mine = leaf,
      { scan, words } = mine,
      waits = [scan.stage, words].map((n) => n.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1200, fill: "both" })),
      there = Promise.race([mine.ready, new Promise((late) => setTimeout(late, 1100))]).then(() => (leaf === mine && open_ ? scan.placeOf(lift.box) : null))
    host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: "ease-out" })
    landing = carryPiece(page, lift, there, {
      onGo() {
        waits.push(
          scan.stage.animate([{ opacity: 0 }, { opacity: 0, offset: 0.22, easing: "ease-out" }, { opacity: 1 }], { duration: 560 }),
          words.animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 0, transform: "translateY(12px)", offset: 0.4, easing: "cubic-bezier(.2,.75,.2,1)" }, { opacity: 1, transform: "none" }], { duration: 700 }),
        )
        waits.splice(0, 2).forEach((a) => a.cancel())
      },
      onEnd() {
        landing = null
        waits.forEach((a) => a.cancel())
      },
    })
  }
  // The other way: what the card shows of this record, where it stands on the page now.
  function piece() {
    const { scan, record } = leaf || {},
      line = scan && scan.atHome && !scan.filled && lineOf(record),
      box = line ? onCard(line).seen : [0, 0, 1, 1],
      rect = scan?.atHome && !scan.filled && scan.page === (line?.page || 0) && scan.placeOf(box)
    return rect ? { rect, box, src: scan.sheet.src } : null
  }
  // soft: fade away over whatever is already waiting behind.
  function close(soft) {
    if (!leaf) return
    landing?.()
    if (leaf.scan?.filled) leaf.scan.fill(false)
    leaf.scan?.stop()
    open_ = false
    const gone = () => {
      leaving = null
      host.hidden = true
      host.inert = false
      leaf?.destroy()
      leaf = null
    }
    if (soft !== true) return gone()
    host.inert = true
    leaving = host.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: "ease-in-out", fill: "forwards" })
    leaving.onfinish = () => {
      leaving?.cancel()
      gone()
    }
    leaving.oncancel = () => (host.inert = false)
  }
  function tint(on) {
    light = on
    // The picture leaves the reader when it fills the screen, so it carries the color itself.
    if (leaf) for (const n of [host, leaf.scan?.stage]) n?.style.setProperty("--vx", lineColor(leaf.record, light))
  }
  host.hidden = true
  // What a passage follows from here, or to here. See src/passage.js.
  function carry(coming, id) {
    if (!open_) return null
    const { scan, words } = leaf
    if (coming && scan?.loading) return { wait: 1200 }
    const name = words.querySelector('[data-person="' + id + '"] strong'),
      box = name?.getBoundingClientRect(),
      room = words.getBoundingClientRect()
    return {
      id,
      name: box && box.top >= room.top && box.bottom <= Math.min(room.bottom, innerHeight) ? name : null,
      line: dashOf(words.querySelector(".vx-eye")),
      sheet: scan?.sheet || null,
      later: scan ? [scan.marks] : [],
    }
  }
  return {
    open,
    close,
    carry,
    tint,
    piece,
    where: () => (open_ ? leaf.where() : null),
    get record() {
      return open_ ? leaf.record : null
    },
    // Escape leaves full screen first, then a passage, then the record.
    escape() {
      if (!open_) return false
      const { scan } = leaf
      if (scan?.filled) scan.fill(false)
      else if (scan?.lit) scan.whole()
      else onBack()
      return true
    },
    key(e) {
      if (!open_) return false
      const { scan, record } = leaf,
        d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
      if (!d) return !!scan?.key(e.key)
      if (scan && scan.page + d >= 0 && scan.page + d < record.images.length) scan.turn(scan.page + d)
      else if (!scan?.filled) onStep(d)
      return true
    },
  }
}
