// The door of the family site. Vercel runs this before it looks for any file or cached copy, for
// every address (vercel.json sets no matcher, and none may be added: a path left out of a matcher
// would be open to everyone). Without a valid sign-in, only the sign-in page and robots.txt go out.
//
// SITE_PASSWORD   the shared password
// SESSION_SECRET  optional: 32 characters or more, used in place of the key in session-key.js
import { createHash, createHmac, timingSafeEqual } from "node:crypto"
import { next } from "@vercel/functions/middleware"
import { SCRIPT, signInPage, unfinishedPage } from "./signin.js"
import { SESSION_KEY } from "./session-key.js"

const COOKIE = "__Host-family"
const DAYS = 180
const PICTURE_SECONDS = 86400
const TRIES = 10
const WINDOW = 10 * 60 * 1000
const PAUSE = 1000

const closed = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet, noimageindex",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
}
const pageHeaders = {
  ...closed,
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": `default-src 'none'; script-src 'sha256-${createHash("sha256").update(SCRIPT).digest("base64")}'; connect-src 'self'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
}
const page = (html, status, more) => new Response(html, { status, headers: { ...pageHeaders, ...more } })
const words = (text, status, more) => new Response(text + "\n", { status, headers: { ...closed, "Content-Type": "text/plain; charset=utf-8", ...more } })

// Capitals and spaces around the password do not count: relatives type it on phones.
const plain = (text) => text.normalize("NFKC").trim().toLowerCase()
const sign = (secret, text) => createHmac("sha256", secret).update(text).digest()

// The secret signs everything. The password is part of what is signed, so a new password
// ends every earlier sign-in.
const seal = (settings, ends) => sign(settings.secret, `session\n${ends}\n${sign(settings.secret, "password\n" + settings.password).toString("hex")}`)

function settingsNow() {
  const password = plain(process.env.SITE_PASSWORD || "")
  const own = (process.env.SESSION_SECRET || "").trim()
  if (!password) console.error("Setup is unfinished: SITE_PASSWORD is missing")
  return password ? { password, secret: own.length < 32 ? SESSION_KEY : own } : null
}

function signedIn(request, settings) {
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const at = part.indexOf("=")
    if (part.slice(0, at).trim() !== COOKIE) continue
    const found = /^(\d{10})\.([A-Za-z0-9_-]{43})$/.exec(part.slice(at + 1).trim())
    if (!found || Number(found[1]) * 1000 <= Date.now()) continue
    if (timingSafeEqual(Buffer.from(found[2], "base64url"), seal(settings, found[1]))) return true
  }
  return false
}

// Wrong tries, counted in this running copy of the function only. Vercel may run several copies and
// stops them when they are idle, so this slows a guesser down but is not a wall.
const tries = new Map()
function visitor(request) {
  const ip = request.headers.get("x-real-ip") || "unknown"
  // One home or phone has a whole /64 of IPv6 addresses.
  if (!ip.includes(":") || ip.includes(".")) return ip.replace(/^.*:/, "")
  const [head, tail] = ip.toLowerCase().split("::")
  const left = head ? head.split(":") : []
  if (tail !== undefined) while (left.length + (tail ? tail.split(":").length : 0) < 8) left.push("0")
  return left.slice(0, 4).join(":")
}
// Counts the try before the password is looked at, so many at once cannot slip past.
function mayTry(who) {
  const now = Date.now()
  let one = tries.get(who)
  if (!one || now - one.since > WINDOW) {
    tries.delete(who)
    tries.set(who, (one = { since: now, count: 0 }))
    if (tries.size > 5000) tries.delete(tries.keys().next().value)
  }
  return ++one.count <= TRIES
}

async function signIn(request, settings) {
  const who = visitor(request)
  if (!mayTry(who)) return page(signInPage("Too many tries. Wait ten minutes, then try again."), 429, { "Retry-After": String(WINDOW / 1000) })
  const body = Number(request.headers.get("content-length") || 0) > 4096 ? "" : await request.text()
  const typed = plain(new URLSearchParams(body).get("password") || "")
  // Both sides are hashed first, so the comparison takes the same time whatever was typed.
  const right = timingSafeEqual(sign(settings.secret, "try\n" + typed), sign(settings.secret, "try\n" + settings.password))
  if (!right) {
    await new Promise((done) => setTimeout(done, PAUSE))
    return page(signInPage("That password is not right. Try again."), 401)
  }
  tries.delete(who)
  const ends = String(Math.floor(Date.now() / 1000) + DAYS * 86400)
  // The browser keeps the part after # by itself, so a link such as /#map still opens the map.
  return new Response(null, {
    status: 303,
    headers: {
      ...closed,
      Location: "/",
      "Set-Cookie": `${COOKIE}=${ends}.${seal(settings, ends).toString("base64url")}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`,
    },
  })
}

export default async function proxy(request) {
  const path = new URL(request.url).pathname
  if (path === "/robots.txt") return words("User-agent: *\nDisallow: /", 200)
  const settings = settingsNow()
  if (!settings) return page(unfinishedPage(), 503)
  if (request.method === "POST") return signIn(request, settings)
  if (request.method !== "GET" && request.method !== "HEAD") return words("Not allowed.", 405, { Allow: "GET, HEAD, POST" })
  if (!signedIn(request, settings)) {
    // A person who opens a link gets the page. A script or picture request gets a short refusal.
    return (request.headers.get("accept") || "").includes("text/html") ? page(signInPage(), 401) : words("Sign in first.", 401)
  }
  // "private" lets only the visitor's own browser keep a copy. All but the pictures are checked again on each visit.
  return next({
    headers: {
      ...closed,
      "Cache-Control": path.startsWith("/img/") ? `private, max-age=${PICTURE_SECONDS}` : "private, no-cache",
    },
  })
}
