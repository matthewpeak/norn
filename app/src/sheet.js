// On a phone the side panel is a sheet that a finger moves. It rests in one of three places: low,
// with the picture almost clear; half; and tall, for reading. Its handle always moves it. Its words
// move it too when they have nothing left to scroll, the way maps on a phone behave. While it moves
// only a transform changes. The page is laid out again once, when it has come to rest.
import { bound, reducedMotion } from "./shared.js"
import { hush } from "./pulse.js"

const RESTS = ["low", "half", "tall"]

// on()       whether the panel is a sheet now
// words      the part of it that scrolls
// lowest()   how much of it should show in the low place, in pixels
// moved(at)  it has come to rest at "low", "half" or "tall"
export function mountSheet(aside, { handle, words, on, lowest, onClose, moved }) {
  let at = "half",
    pull = null,
    timer = 0
  const page = aside.parentElement
  const room = () => page.clientHeight
  function heights() {
    const all = room(),
      top = page.querySelector(".ft-top").getBoundingClientRect().bottom - page.getBoundingClientRect().top + 8,
      half = Math.round(all * 0.52)
    return { low: Math.round(Math.min(lowest(), half - 60)), half, tall: all - top }
  }
  // Height is only ever set at rest, so the words are laid out once for each move.
  function stand(place, ms = 0) {
    at = place
    clearTimeout(timer)
    if (aside.hidden) aside.style.animation = ""
    aside.classList.toggle("tall", at === "tall")
    aside.classList.toggle("low", at === "low")
    if (!on()) {
      hush(false)
      for (const k of ["height", "transform", "transition"]) aside.style[k] = ""
      page.style.removeProperty("--sheet")
      return
    }
    const to = heights()[at],
      from = shownNow()
    // The picture above makes room for the low and the half sheet. The tall one covers it.
    const settle = () => {
      hush(false)
      aside.style.transition = aside.style.transform = ""
      aside.style.height = to + "px"
      page.style.setProperty("--sheet", (at === "tall" ? heights().half : to) + "px")
      moved?.(at)
    }
    if (!ms || !from || reducedMotion.matches) return settle()
    const full = Math.max(to, from)
    aside.style.transition = "none"
    aside.style.height = full + "px"
    aside.style.transform = "translateY(" + (full - from) + "px)"
    void aside.offsetHeight
    aside.style.transition = "transform " + ms + "ms cubic-bezier(.2,.85,.25,1)"
    aside.style.transform = "translateY(" + (full - to) + "px)"
    timer = setTimeout(settle, ms + 20)
  }
  const shownNow = () => (aside.hidden ? 0 : Math.min(room(), page.getBoundingClientRect().bottom - aside.getBoundingClientRect().top))
  function begin(y, time) {
    clearTimeout(timer)
    hush(true)
    const h = heights(),
      now = shownNow()
    pull = { y, now, h, was: at, trail: [[time, y]] }
    aside.style.animation = "none"
    aside.style.transition = "none"
    aside.style.height = h.tall + "px"
    aside.style.transform = "translateY(" + (h.tall - now) + "px)"
  }
  function move(y, time) {
    const { h, now } = pull
    let shown = now + pull.y - y
    if (shown > h.tall) shown = h.tall // it is as tall as it goes
    pull.shown = shown
    aside.style.transform = "translateY(" + Math.round(h.tall - shown) + "px)"
    pull.trail.push([time, y])
    if (pull.trail.length > 6) pull.trail.shift()
  }
  // Where it would drift to at the speed it was let go decides where it comes to rest.
  function end(time, dropped) {
    const { h, trail, was, now } = pull,
      shown = pull.shown ?? now,
      a = trail.find((q) => time - q[0] < 110),
      b = trail.at(-1),
      speed = !dropped && a && b[0] - a[0] > 8 && time - b[0] < 70 ? bound((a[1] - b[1]) / (b[0] - a[0]), -4, 4) : 0,
      goal = shown + speed * 190
    pull = null
    const spots = [["closed", 0], ...RESTS.map((k) => [k, h[k]])]
    let to = spots.reduce((x, y) => (Math.abs(y[1] - goal) < Math.abs(x[1] - goal) ? y : x))[0]
    // One flick goes one step, so the sheet is never thrown away by accident from the top.
    if (to === "closed" && was === "tall") to = "low"
    if (Math.abs(speed) > 0.35 && to === was) {
      const next = RESTS[RESTS.indexOf(was) + Math.sign(speed)]
      to = next || (speed < 0 ? "closed" : was)
    }
    if (dropped) to = was
    if (to === "closed") {
      const ms = reducedMotion.matches ? 0 : 190
      aside.style.transition = "transform " + ms + "ms ease-in"
      aside.style.transform = "translateY(" + h.tall + "px)"
      timer = setTimeout(() => {
        for (const k of ["height", "transform", "transition"]) aside.style[k] = ""
        at = "half"
        hush(false)
        onClose()
      }, ms)
      return
    }
    const far = Math.abs(h[to] - shown)
    stand(to, bound(far / Math.max(0.9, Math.abs(speed)), 160, 380))
  }
  // The handle: any pointer.
  let held = null
  handle.addEventListener("pointerdown", (e) => {
    if (!on() || e.button !== 0 || pull) return
    held = { id: e.pointerId, y: e.clientY }
    handle.setPointerCapture(e.pointerId)
  })
  handle.addEventListener("pointermove", (e) => {
    if (held?.id !== e.pointerId) return
    if (!pull && Math.abs(e.clientY - held.y) < 4) return
    if (!pull) begin(e.clientY, e.timeStamp)
    move(e.clientY, e.timeStamp)
  })
  const up = (e) => {
    if (held?.id !== e.pointerId) return
    held = null
    if (pull) return end(e.timeStamp, e.type === "pointercancel")
    if (e.type === "pointerup") step()
  }
  handle.addEventListener("pointerup", up)
  handle.addEventListener("pointercancel", up)
  // A tap on the handle, or its key.
  function step() {
    stand(at === "tall" ? "half" : at === "low" ? "half" : "tall", 300)
  }
  // The words: only when they cannot scroll the way the finger goes. Touch events are used here
  // because they alone can stop the page's own scrolling once a move has begun.
  let finger = null
  words.addEventListener(
    "touchstart",
    (e) => {
      finger = on() && e.touches.length === 1 && !held ? { x: e.touches[0].clientX, y: e.touches[0].clientY, mine: null } : null
    },
    { passive: true },
  )
  words.addEventListener(
    "touchmove",
    (e) => {
      if (!finger || e.touches.length > 1) return
      const { clientX: x, clientY: y } = e.touches[0]
      if (finger.mine == null) {
        const dy = y - finger.y
        if (Math.abs(dy) < 3 && Math.abs(x - finger.x) < 3) return
        // Down from the top of the words pulls the sheet down. Up opens a sheet that is not tall yet.
        finger.mine = e.cancelable && Math.abs(dy) > Math.abs(x - finger.x) && (dy > 0 ? words.scrollTop <= 0 : at !== "tall")
        if (finger.mine) begin(y, e.timeStamp)
      }
      if (!finger.mine) return
      e.preventDefault()
      move(y, e.timeStamp)
    },
    { passive: false },
  )
  const lift = (e) => {
    if (!finger) return
    const { mine } = finger
    finger = null
    if (mine && pull) end(e.timeStamp, e.type === "touchcancel")
  }
  words.addEventListener("touchend", lift)
  words.addEventListener("touchcancel", lift)
  return {
    stand,
    step,
    get at() {
      return at
    },
  }
}
