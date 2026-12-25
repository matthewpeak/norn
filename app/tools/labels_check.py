"""Names in the Braid: drives the real interface through each state and measures every name as it is set.
  python3 tools/labels_check.py desk|phone|tablet|wide|short [light] [picture prefix]
Prints one line for each state. BAD marks names that touch, a name cut off by the stage, a name that lies
on somebody's point, or two people with the same words. tools/braid_check.mjs does the same for the plan
of every picture without a browser."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import page, ROOT
P = {int(n): p for n, p in json.load(open(os.path.join(ROOT, "data.json")))["people"].items()}
SIZES = {"wide": (1180, 820, 1, True), "short": (852, 393, 2, True)}
PROBE = """() => {
  const box = document.querySelector('.br').getBoundingClientRect(), out = []
  for (const li of document.querySelectorAll('.br-person:not([inert])')) {
    if (+getComputedStyle(li).opacity < .5) continue
    const name = li.querySelector('.br-name'), range = document.createRange()
    // The words themselves, not the room they were given.
    const parts = [...name.querySelectorAll('.br-text > *, .br-years, .br-rel, .br-sure')].filter((n) => n.textContent && +getComputedStyle(n).opacity > .1)
      .map((n) => (range.selectNodeContents(n), range.getBoundingClientRect())).filter((r) => r.width)
    if (!parts.length) continue
    const l = Math.min(...parts.map((r) => r.left)), t = Math.min(...parts.map((r) => r.top)), r = Math.max(...parts.map((r) => r.right)), b = Math.max(...parts.map((r) => r.bottom))
    const p = li.querySelector('.br-point').style.transform.match(/-?[\\d.]+/g).map(Number)
    out.push({ id: +name.dataset.id, t: name.querySelector('.br-text').innerText.replace(/\\s+/g, ' ') + ' ' + (name.querySelector('.br-years')?.innerText || ''), x: l - box.left, y: t - box.top + 2, w: r - l, h: b - t - 4, px: p[0], py: p[1], size: parseFloat(getComputedStyle(name).fontSize) })
  }
  return { w: box.width, h: box.height, names: out, kind: document.querySelector('.br').dataset.kind }
}"""
faults = 0

def judge(m, name):
    global faults
    bad, T = [], m["names"]
    for i, a in enumerate(T):
        if a["x"] < -1 or a["y"] < -3 or a["x"] + a["w"] > m["w"] + 1 or a["y"] + a["h"] > m["h"] + 3: bad.append(f"cut off: {a['t']}")
        if a["size"] < 10.9: bad.append(f"set in {a['size']:.1f} px: {a['t']}")
        for b in T[i+1:]:
            if min(a["x"]+a["w"], b["x"]+b["w"]) - max(a["x"], b["x"]) > .5 and min(a["y"]+a["h"], b["y"]+b["h"]) - max(a["y"], b["y"]) > .5: bad.append(f"touch: {a['t']} / {b['t']}")
            if a["t"].strip() == b["t"].strip(): bad.append(f"same words: {a['t']}")
        for b in T:
            if b is not a and a["x"] < b["px"] < a["x"]+a["w"] and a["y"] < b["py"] < a["y"]+a["h"]: bad.append(f"on a point: {a['t']} / {b['t']}")
    faults += len(bad)
    print(f"{'BAD ' if bad else 'ok  '}{name}: {len(T)} names", *bad, sep="\n      " if bad else "")
    return m

def run(size, theme, prefix):
    # Measuring needs no picture of the silk, and without a graphics chip it takes a second a frame.
    asked = "localStorage.getItem('peak')||localStorage.setItem('peak',JSON.stringify({motion:false,asked:true}));"
    with page(SIZES.get(size, size), theme=theme, init=asked + ("" if prefix else "WebGL2RenderingContext.prototype.drawElements=WebGL2RenderingContext.prototype.drawElementsInstanced=()=>{}")) as g:
        rest = lambda ms=500: g.wait_for_timeout(ms * (3 if prefix else 1))
        def look(name):
            m = judge(g.evaluate(PROBE), name)
            if prefix: g.screenshot(path=f"{prefix}{name}.png")
            return m
        def choose(n):
            "by its address, and then without the profile"
            g.evaluate("n=>{location.hash='';location.hash='person='+n}", n); rest(700); g.keyboard.press("Escape"); rest()
        g.wait_for_function("()=>document.querySelectorAll('.br-name').length>3", timeout=30000); rest()
        look("opening")
        # Close by and far back, people with long names, namesakes, someone with no known parents.
        first = lambda n: P[n]["g"].split(" ")[0] + P[n].get("s", "")
        long = lambda n: len(P[n]["g"].split("“")[0]) + len(P[n].get("s", ""))
        some = [2, 5, 11, 45] + sorted((n for n in P if 63 < n < 1024 and 2*n in P), key=long)[-3:] + [max(P), next(n for n in P if n > 40 and 2*n not in P and 2*n+1 not in P)]
        twice = [k for k in P if k < 512 and any(first(a) == first(k) for a in (k >> 1, k >> 2) if a > 3)]
        for n in dict.fromkeys(some + twice[-2:]): choose(n); look(f"person-{n}")
        choose(max(n for n in P if n < 512 and P[n].get("y0")))
        g.evaluate("document.querySelector('.trace').click()"); rest(); look("trace")
        g.evaluate("document.querySelector('.lives').click()"); rest(700); look("trace-lives")
        g.evaluate("document.querySelector('.lives').click()"); rest(700); g.evaluate("document.querySelector('.trace').click()"); rest()
        g.keyboard.press("Escape"); rest(); g.evaluate("document.querySelector('.lives').click()"); rest(700); look("lives")
        g.evaluate("document.querySelector('.lives').click()"); rest(700)
        g.evaluate("n=>{location.hash='person='+n}", 22); rest(900); look("profile"); g.locator("aside .close").click(); rest()
        g.evaluate("()=>{const d=document.querySelector('.dates');d.checked=false;d.dispatchEvent(new Event('change'))}"); rest(); look("no-dates")

if __name__ == "__main__":
    a = sys.argv[1:]
    run(a[0] if a else "desk", "light" if "light" in a else "dark", next((x for x in a[1:] if x != "light"), None))
    print("FAILED " + str(faults) if faults else "All passed"); sys.exit(bool(faults))
