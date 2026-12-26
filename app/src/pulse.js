// The clock behind all quiet motion: the light in the strands, in the glass, on the routes.
// It adds up only the time that was really on screen. After a pause it goes on from where it
// stood, so nothing jumps when a view, a profile or the tab comes back.
import { coarse } from "./shared.js"
import { ease, felt } from "./ease.js"

// Every pattern repeats after this many seconds, about ten and a half minutes, and then the clock
// starts over unseen. So a page left open all day keeps its precision. For that, sin(t * rate)
// needs a rate in whole hundredths, and anything that goes round uses turns().
export const ROUND = 200 * Math.PI
const usual = () => (coarse.matches ? 33.3 : 16.7)

// While something else moves under a finger, such as a phone's sheet, the light stands still and
// leaves every frame to it.
let held = false
export const hush = (on) => (held = on)

// Each view has one, so each goes on from where it was left.
export function clock() {
  let last = -1e6,
    want = usual(), // milliseconds from one resting picture to the next
    late = 0, // how often pictures have been late recently, 0 to 1
    before = 0,
    least = 1e3,
    n = 0,
    turn = 0
  // The shortest wait among the last twenty frames is the pace of the screen itself.
  function look(now) {
    const wait = now - before
    before = now
    felt(now)
    if (wait < 2 || wait > 250) return
    least = Math.min(least, wait)
    if (++n < 20) return
    c.screen = least
    least = 1e3
    n = 0
  }
  const c = {
    t: 0,
    screen: 0, // milliseconds between two frames of this screen, 33 with the battery saver on. 0 until known.
    // At rest a view asks this in each frame whether to draw. The answer keeps pictures evenly
    // apart: every frame at 60 Hz, every second one at 120 Hz, every one when the battery saver
    // holds the browser to 30. Phones and iPads, and a screen that cannot keep up, get an even 30.
    due(now) {
      look(now)
      return !held && now - last > want - 4.5
    },
    // Called once in each frame that is drawn. Returns the milliseconds that passed. With motion
    // turned off the light stands still.
    beat(now, still) {
      const gap = now - last
      if (gap <= 0) return 0
      last = now
      if (before !== now) look(now)
      // A gap this long was a pause and not a slow frame.
      const pause = gap > 250 || turn !== ease.turn,
        shown = gap > 250 ? 16.7 : Math.min(gap, 50)
      if (pause) {
        late = 0
        turn = ease.turn
        want = usual()
      } else if (want < 30) {
        late += (+(gap > want * 1.4) - late) * 0.02
        if (late > 0.4) want = 33.3
      }
      if (!still) c.t = (c.t + shown / 1000) % ROUND
      return shown
    },
    // How far round something is that goes about this many times a second: 0 up to 1. The rate is
    // moved to the nearest one that comes out even when the clock starts over.
    turns(rate, from = 0) {
      const at = (c.t * Math.round(rate * ROUND)) / ROUND + from
      return at - Math.floor(at)
    },
  }
  return c
}

// A soft round light in one color, drawn once and then stamped, at any size and strength.
const lights = new Map()
const SIZE = 128
export function shine(g, x, y, r, color, weight) {
  let dot = lights.get(color)
  if (!dot) {
    dot = document.createElement("canvas")
    dot.width = dot.height = SIZE
    const c = dot.getContext("2d"),
      f = c.createRadialGradient(SIZE / 2, SIZE / 2, 0, SIZE / 2, SIZE / 2, SIZE / 2)
    f.addColorStop(0, color)
    f.addColorStop(0.2, color + "72")
    f.addColorStop(1, color + "00")
    c.fillStyle = f
    c.fillRect(0, 0, SIZE, SIZE)
    lights.set(color, dot)
  }
  g.globalAlpha = weight
  g.drawImage(dot, x - r, y - r, 2 * r, 2 * r)
}
