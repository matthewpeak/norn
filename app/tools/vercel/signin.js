// The only pages served without the password. They carry everything inside them, so no other file
// has to be open. No family name or picture may appear here.
export const SCRIPT = "__SCRIPT__" // tools/vercel.sh puts door.js here; proxy.js allows exactly this text to run
const NAME = "family-site"

// Stands in where the page cannot draw the moving silk.
const strands = `<svg class="strands" viewBox="0 0 400 600" preserveAspectRatio="none" aria-hidden="true">
<path d="M20 0C40 260 330 250 230 420S200 560 200 600"/><path d="M130 0C130 220 300 330 190 440S201 560 200 600"/>
<path d="M270 0C270 220 90 320 210 440S199 560 200 600"/><path d="M380 0C360 260 70 250 170 420S200 560 200 600"/></svg>`

const shell = (title, inside, script = "") => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title}</title>
<meta name="robots" content="noindex,nofollow,noarchive">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#06070a">
<link rel="icon" href="data:,">
<style>
:root{color-scheme:dark;--bg:#06070a;--strong:#f6f8fc;--muted:#a4acba;--bad:#ff9db1;--high:100svh}
*{box-sizing:border-box}
html{height:100%;background:var(--bg);-webkit-text-size-adjust:100%}
body{margin:0;height:var(--high);min-height:430px;overflow:hidden;color:var(--strong);font:400 17px/1.45 "Helvetica Neue",Arial,sans-serif;letter-spacing:-.012em;-webkit-font-smoothing:antialiased}
canvas,.strands{position:fixed;inset:0;width:100%;height:100%;display:block}
.strands{display:none;height:66%}
.strands path{fill:none;stroke-width:2;vector-effect:non-scaling-stroke;stroke:#65acff}
.strands path:nth-child(2){stroke:#50ebc2}.strands path:nth-child(3){stroke:#ff6789}.strands path:nth-child(4){stroke:#ffbb53}
.plain .strands{display:block}.plain canvas{display:none}
main{position:absolute;left:0;right:0;top:0;height:var(--high);min-height:430px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding:0 max(24px,env(safe-area-inset-right)) max(clamp(20px,11vh,120px),env(safe-area-inset-bottom)) max(24px,env(safe-area-inset-left));text-align:center}
.point{width:7px;height:7px;margin-bottom:20px;border-radius:50%;background:#fff;box-shadow:0 0 12px 3px #fff9,0 0 44px 14px #9fc4ff3d}
h1{margin:0 0 24px;font-size:clamp(34px,3.6vw,54px);font-weight:500;line-height:1.05;letter-spacing:-.035em}
p{margin:0;color:var(--muted)}
form{width:100%;max-width:316px}
label{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.row{position:relative}
input,button{font:inherit;letter-spacing:inherit;color:inherit}
input{width:100%;height:54px;padding:0 60px 0 21px;border:0;border-radius:27px;background:#15171cd9;box-shadow:inset 0 0 0 1px #ffffff24;color:var(--strong);transition:box-shadow .2s,background .2s}
input::placeholder{color:#a4acba;opacity:1}
input:focus{outline:0;background:#191b21e6;box-shadow:inset 0 0 0 1.5px #ffffffb8}
button{position:absolute;right:5px;top:5px;width:44px;height:44px;padding:0;border:0;border-radius:50%;background:var(--strong);color:var(--bg);display:grid;place-items:center;cursor:pointer;transition:transform .2s}
button:active{transform:scale(.94)}
button:focus-visible{outline:2px solid #fff;outline-offset:3px}
button svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
[aria-busy] button{opacity:.55}
.note{min-height:1.45em;margin-top:12px;font-size:15px;color:var(--bad)}
.open main{opacity:0;transform:scale(1.12);transition:opacity .45s,transform .9s cubic-bezier(.4,0,1,1)}
.open canvas{opacity:0;transition:opacity .55s .8s}
@media(max-height:480px){.point{margin-bottom:12px}h1{font-size:28px;margin-bottom:14px}main{padding-bottom:6px}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style>
</head>
<body><canvas aria-hidden="true"></canvas>${strands}<main><i class="point" aria-hidden="true"></i>${inside}</main>${script && `<script>${script}</script>`}</body>
</html>
`

export const signInPage = (note = "") =>
  shell(
    NAME,
    `<h1>${NAME}</h1>
<form method="post">
<label for="password">Password</label>
<div class="row"><input id="password" name="password" type="password" placeholder="Password" required autofocus autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-describedby="note"${note ? ' aria-invalid="true"' : ""}><button aria-label="Sign in"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
<p class="note" id="note" role="alert">${note}</p>
</form>`,
    SCRIPT,
  )

export const unfinishedPage = () =>
  shell(NAME, `<h1>Not open yet</h1><p>Setup of this site is unfinished. It stays closed until that is done.</p>`)
