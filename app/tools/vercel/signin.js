// The only pages served without the password. They carry their type and drawing inside them, so no
// other file has to be open. No family name, app name or picture may appear here.
const FONT = "__FONT__" // tools/vercel.sh puts Instrument Serif here (license: public/fonts)

const strands = `<svg class="strands" viewBox="0 0 1200 220" preserveAspectRatio="none" aria-hidden="true">
<path d="M0 52C240 52 300 150 600 110S980 40 1200 88"/><path d="M0 92C260 92 330 60 600 110S940 170 1200 120"/>
<path d="M0 132C220 132 340 168 600 110S960 92 1200 152"/><path d="M0 172C280 172 320 92 600 110S1000 130 1200 184"/></svg>`

const shell = (title, inside) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title}</title>
<meta name="robots" content="noindex,nofollow,noarchive">
<meta name="color-scheme" content="dark light">
<meta name="theme-color" content="#06070a" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#f9f8f5" media="(prefers-color-scheme: light)">
<link rel="icon" href="data:,">
<style>
@font-face{font-family:Display;src:url(data:font/woff2;base64,${FONT}) format("woff2")}
:root{color-scheme:dark;--bg:#06070a;--field:#121317;--strong:#f6f8fc;--muted:#a4acba;--edge:#737b8a;--bad:#ff8fa6;--a:#65acff;--b:#50ebc2;--c:#ff6789;--d:#ffbb53}
@media(prefers-color-scheme:light){:root{color-scheme:light;--bg:#f9f8f5;--field:#fff;--strong:#14161b;--muted:#565a66;--edge:#7d818c;--bad:#bf1646;--a:#1757c4;--b:#00765d;--c:#bf1646;--d:#ab5005}}
*{box-sizing:border-box}
html{height:100%;-webkit-text-size-adjust:100%}
body{margin:0;min-height:100%;min-height:100svh;display:grid;place-items:center;overflow-x:hidden;background:var(--bg);color:var(--strong);font:400 17px/1.45 "Helvetica Neue",Arial,sans-serif;letter-spacing:-.012em}
main{position:relative;width:100%;max-width:392px;padding:32px max(24px,env(safe-area-inset-right)) 32px max(24px,env(safe-area-inset-left))}
.strands{display:block;width:100vw;height:clamp(92px,17vw,190px);margin:0 calc(50% - 50vw) 30px}
.strands path{fill:none;stroke-width:1.6;vector-effect:non-scaling-stroke;stroke-linecap:round;opacity:.9}
.strands path:nth-child(1){stroke:var(--a)}.strands path:nth-child(2){stroke:var(--b)}.strands path:nth-child(3){stroke:var(--c)}.strands path:nth-child(4){stroke:var(--d)}
h1{margin:0 0 26px;font:400 clamp(44px,12vw,58px)/1 Display,Georgia,serif;letter-spacing:-.022em}
p{margin:0;color:var(--muted)}
label{display:block;margin:0 0 9px;color:var(--muted);font-size:15px}
.row{display:flex;gap:10px}
input,button{height:52px;border-radius:13px;font:inherit;letter-spacing:inherit}
input{flex:1;min-width:0;padding:0 16px;border:1px solid var(--edge);background:var(--field);color:var(--strong)}
button{padding:0 22px;border:0;background:var(--strong);color:var(--bg);font-weight:500;cursor:pointer}
:focus-visible{outline:2px solid var(--a);outline-offset:3px}
.note{min-height:1.45em;margin-top:13px;font-size:15px;color:var(--bad)}
</style>
</head>
<body><main>${strands}${inside}</main></body>
</html>
`

export const signInPage = (note = "") =>
  shell(
    "Family site",
    `<h1>Family site</h1>
<form method="post">
<label for="password">Password</label>
<div class="row"><input id="password" name="password" type="password" required autofocus autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go"${note ? ' aria-invalid="true" aria-describedby="note"' : ""}><button>Sign in</button></div>
<p class="note" id="note" role="alert">${note}</p>
</form>`,
  )

export const unfinishedPage = () =>
  shell("Family site", `<h1>Not open yet</h1><p>Setup of this site is unfinished. It stays closed until that is done.</p>`)
