#!/bin/bash
# Makes the folder that goes to Vercel, from the current dist build. Run tools/build.sh first.
#   tools/vercel.sh [folder]      default ../site
# Safe to run again for each version: the new folder is finished and checked first, then takes the
# old one's place. Only .vercel (the link to your Vercel project) is carried over.
# It holds the app, data.json and only the pictures those two name. tools/vercel/ has the rest.
set -euo pipefail
cd "$(dirname "$0")/.."
out=${1:-../site}; out=${out%/}; new="$out.new"; old="$out.old"
[ -f dist/index.html ] || { echo "No dist build. Run tools/build.sh first." >&2; exit 1; }
if [ -e "$out" ] && [ ! -f "$out/proxy.js" ]; then echo "$out is not a folder this script made. Nothing changed." >&2; exit 1; fi
rm -rf "$new"; mkdir -p "$new/public"
trap 'rm -rf "$new"' EXIT

cp tools/vercel/{proxy.js,signin.js,vercel.json,package.json,package-lock.json,README.md} "$new/"
# The key that signs the cookie is made once and then carried over: a new one would sign everyone out.
if [ -f "$out/session-key.js" ]; then cp "$out/session-key.js" "$new/"
else node -e 'console.log("// Signs the sign-in cookie. Made at random for this site. It stays on the server: only public/ is served.\nexport const SESSION_KEY = \"" + require("crypto").randomBytes(32).toString("hex") + "\"")' > "$new/session-key.js"; fi
printf '%s\n' README.md '.env*' node_modules .DS_Store > "$new/.vercelignore"
# data.json is copied first and the pictures are chosen from that copy, since the family data is rebuilt often
cp -L dist/data.json "$new/public/data.json"
(cd dist && find . -mindepth 1 -maxdepth 1 ! -name data.json ! -name img ! -name '.*' -exec cp -RL {} "$new/public/" \;)

python3 - "$new" dist/img <<'PY'
import json, os, shutil, subprocess, sys
new, img = sys.argv[1:]
pub = os.path.join(new, "public")
read = lambda *p: open(os.path.join(*p), encoding="utf-8").read()
stop = lambda text: sys.exit("Stopped, nothing changed: " + text)

page = os.path.join(new, "signin.js")
text = read(page)
if text.count('"__SCRIPT__"') != 1: stop("signin.js has no single place for its script")
moving = subprocess.run(["node_modules/.bin/esbuild", "tools/vercel/door.js", "--minify", "--target=es2020"], check=True, capture_output=True, text=True).stdout.strip()
if "</script" in moving.lower(): stop("door.js would end its own script tag")
text = text.replace('"__SCRIPT__"', json.dumps(moving))
with open(page, "w", encoding="utf-8") as f: f.write(text)

data = json.loads(read(pub, "data.json"))
def strings(x):
    if isinstance(x, dict):
        for v in x.values(): yield from strings(v)
    elif isinstance(x, list):
        for v in x: yield from strings(v)
    elif isinstance(x, str): yield x
named = set(strings(data))
app = read(pub, "app.js")
have = [f for f in sorted(os.listdir(img)) if os.path.isfile(os.path.join(img, f)) and not f.startswith(".")]
use = [f for f in have if f in named or f in app]
need = {p["photo"]["f"] for p in data["people"].values() if p.get("photo")}
for r in data["records"]: need |= {r["image"]} if r.get("image") else set(); need |= set(r.get("images") or [])
lost = sorted(need - set(use))
if lost: stop("the data names pictures that are not there: " + ", ".join(lost[:10]))
os.makedirs(os.path.join(pub, "img/s"))
bare = []
for f in use:
    shutil.copyfile(os.path.join(img, f), os.path.join(pub, "img", f))
    s = os.path.splitext(f)[0] + ".webp"
    if os.path.isfile(os.path.join(img, "s", s)): shutil.copyfile(os.path.join(img, "s", s), os.path.join(pub, "img/s", s))
    else: bare.append(f)
print(f"{len(use)} pictures, {len(have) - len(use)} left out because nothing names them")
if bare: print("No small copy, the app shows the full picture: " + ", ".join(bare))

sizes = [os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(new) for f in fs]
links = [f for d, ds, fs in os.walk(new) for f in ds + fs if os.path.islink(os.path.join(d, f))]
if links: stop("links would not work on Vercel: " + ", ".join(links))
total = sum(sizes) / 1e6
print(f"{len(sizes)} files, {total:.1f} MB")
# Hobby takes 100 MB of files from the command line: https://vercel.com/docs/limits
if total > 95: stop("this is at Vercel's free limit of 100 MB for one deployment")
if total > 80: print("NOTE: close to Vercel's free limit of 100 MB for one deployment")
PY

mkdir -p "$(dirname "$out")"; rm -rf "$old"
if [ -d "$out/.vercel" ]; then cp -R "$out/.vercel" "$new/.vercel"; rm -rf "$new/.vercel/output"; fi
if [ -e "$out" ]; then mv "$out" "$old"; fi
mv "$new" "$out"; rm -rf "$old"
echo "ready $out"
