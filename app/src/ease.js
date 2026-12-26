// Keeps the pictures coming on a graphics chip that cannot keep up. When too few arrive for a while,
// every drawing gets fewer pixels to fill, and if that did not help it goes back to the sharp one:
// then it was not the drawing. A browser holds the page to 30 pictures a second to save the battery,
// and no drawing can change that.
export const ease = { k: 1, turn: 0 } // k: share of the full sharpness. turn: how often it changed.
const heard = new Set()
// fn is called when k has changed. Gives back how to stop.
export const onEase = (fn) => (heard.add(fn), () => heard.delete(fn))

const LOT = 45, // pictures that are looked at together, or as many as come in LONG milliseconds
  LONG = 1300,
  LEAST = 0.5
let pace = 0, // the shortest wait between two pictures while the page still loads and nothing is drawn: the screen's own
  waits = [],
  sum = 0,
  slow = false, // the last wait was a long one too
  before = 0,
  skip = 0,
  trial = null, // { k, wait }: what it was before the try that is going on
  over = false
function set(k) {
  ease.k = k
  ease.turn++
  waits = []
  sum = 0
  skip = 6
  for (const fn of heard) fn()
}
// Called with the time of every frame in which something is drawn or waits to be drawn.
export function felt(now) {
  const wait = now - before
  before = now
  if (over || wait < 2) return
  // One long wait is a pause, and it starts over. One after another they are a chip that is far too slow.
  if (wait > 250) {
    const again = slow && wait < 2500
    slow = true
    if (!again) return (waits = []), void (sum = 0)
  } else slow = false
  if (skip > 0) return void skip--
  sum += wait
  if (waits.push(wait) < LOT && (sum < LONG || waits.length < 5)) return
  const usual = waits.sort((a, b) => a - b)[waits.length >> 1]
  waits = []
  sum = 0
  if (trial) {
    const was = trial
    trial = null
    if (usual > was.wait * 0.87) return (over = true), set(was.k)
  }
  if (usual > 22 && !(pace && usual < pace * 1.35) && ease.k > LEAST) {
    trial = { k: ease.k, wait: usual }
    set(Math.max(LEAST, ease.k * 0.7))
  }
}
if (typeof requestAnimationFrame === "function") {
  let last = 0,
    n = 0
  const look = (t) => {
    const wait = t - last
    if (last && wait > 2) pace = pace ? Math.min(pace, wait) : wait
    last = t
    if (++n < 40 && !before) requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
