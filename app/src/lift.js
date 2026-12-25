// A piece of a document on its way between the card it was read on and its own place on the page.
// It is the scan itself behind a window. Only its transform moves, so the browser plays it alone, and
// any touch, key, wheel or change of size puts everything where it belongs at once.
//   from: { rect, box, src }    where the piece is seen now, which part of the picture it is, the picture
//   to: a promise for the rectangle where the same part lies on arrival, or null: then it fades
import { el } from "./shared.js"

const ENDS = ["pointerdown", "keydown", "wheel", "resize"]
export function carryPiece(page, { rect, box: [l, t, r, b], src }, to, { ms = 640, onGo, onEnd } = {}) {
  const base = page.getBoundingClientRect(),
    piece = el(page, "div", "rd-piece"),
    im = el(piece, "img", ""),
    w = r - l,
    h = b - t
  piece.setAttribute("aria-hidden", "true")
  Object.assign(piece.style, { left: rect.left - base.left + "px", top: rect.top - base.top + "px", width: rect.width + "px", height: rect.height + "px" })
  Object.assign(im.style, { left: (-l / w) * 100 + "%", top: (-t / h) * 100 + "%", width: 100 / w + "%", height: 100 / h + "%" })
  im.alt = ""
  im.decoding = "sync"
  im.src = src
  let over = false
  const end = () => {
    if (over) return
    over = true
    for (const k of ENDS) removeEventListener(k, end, true)
    piece.remove()
    onEnd?.()
  }
  for (const k of ENDS) addEventListener(k, end, { capture: true, passive: true })
  Promise.resolve(to).then((there) => {
    if (over) return
    onGo?.(!!there)
    const near = there && there.width > 1,
      moved = near ? `translate(${there.left - rect.left}px, ${there.top - rect.top}px) scale(${there.width / rect.width}, ${there.height / rect.height})` : "none"
    // Over the very same pixels it can go without being seen to go.
    const frames = near ? [{ transform: "none", opacity: 1 }, { transform: moved, opacity: 1, offset: 0.86 }, { transform: moved, opacity: 0 }] : [{ opacity: 1 }, { opacity: 0 }]
    frames[0].easing = "cubic-bezier(.32,.04,.16,1)"
    piece.animate(frames, { duration: near ? ms : ms / 2, fill: "forwards" }).onfinish = end
  })
  return end
}
