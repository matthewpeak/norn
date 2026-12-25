// What a phone, an iPad and the home screen need from the page as a whole.
import { bound } from "./shared.js"

// The shape of the page decides the layout, not the kind of device, so an iPad in split view, a
// turned phone and a small window on a desk each get the one that fits.
//   phone    narrow: a profile is a sheet over the lower part
//   short    a phone on its side: everything that is not the picture goes to one line or the edge
//   upright  an iPad held upright: a profile lies across the page below the picture
//   desk     anything else: a profile stands beside the picture
export function formOf(w, h) {
  if (h <= 480 && w > h) return "short"
  if (w <= 710) return "phone"
  if (w <= 1100 && h > w * 1.12) return "upright"
  return "desk"
}

export function settleDevice(page, { light }) {
  // The page itself never zooms or slides. The pictures zoom, and text scrolls, each in its own place.
  const no = (e) => e.preventDefault()
  document.addEventListener("gesturestart", no, { passive: false })
  document.addEventListener("gesturechange", no, { passive: false })
  // The keyboard covers the page instead of shrinking it, so the results are told how much is left.
  const sight = window.visualViewport
  let raf = 0
  const measure = () => {
    raf = 0
    const covered = innerHeight - sight.height * sight.scale > 90
    page.classList.toggle("typing", covered)
    if (covered) page.style.setProperty("--seen", Math.round(sight.height) + "px")
    else page.style.removeProperty("--seen")
    // A text box in the profile is brought into the part that is still in view.
    const box = covered && document.activeElement?.matches("input, select") && document.activeElement.closest(".profile")
    if (box) {
      const at = document.activeElement.getBoundingClientRect()
      if (at.bottom > sight.height - 12 || at.top < 60) box.scrollTop += at.top - sight.height * 0.36
    }
    // Safari slides the whole page up for a text box. This one is at the top already.
    if (sight.offsetTop > 1 || scrollY > 1) scrollTo(0, 0)
  }
  const soon = () => (raf ||= requestAnimationFrame(measure))
  sight?.addEventListener("resize", soon)
  sight?.addEventListener("scroll", soon)
  const color = document.querySelector('meta[name="theme-color"]'),
    bar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
  function tint(day) {
    const now = day ? "#f9f8f5" : "#06070a"
    if (color && color.content !== now) color.content = now
    // From the home screen the page runs under the clock. Its white figures need the dark page.
    if (bar) bar.content = day ? "default" : "black-translucent"
  }
  tint(light)
  return { tint }
}

// Views that are out of sight keep their drawing surfaces for a while, so going back costs nothing.
// Phones and iPads have little memory for them, so there they are given back after a time.
export function tidy(rest, coarse) {
  let timer = 0
  const later = (ms) => {
    clearTimeout(timer)
    if (coarse.matches) timer = setTimeout(rest, bound(ms, 0, 60000))
  }
  document.addEventListener("visibilitychange", () => document.hidden && coarse.matches && rest())
  return () => later(15000)
}
