"""Names in Current: drives the real interface through each state and measures every visible name.
  python3 tools/labels_check.py desk|phone|tablet [light] [a|b] [picture prefix]
Part a is the slider, Separate, zoom and turning. Part b is a traced line, a selected person and groups.
Prints one line per state. BAD marks overlapping names, a name cut off by the stage, two leaders
that share an anchor, crossed leaders or two visible people with the same words."""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from kit import page, ROOT

PROBE = """() => {
  const stage = document.querySelector('.pc-ribbon'), box = stage.getBoundingClientRect()
  const seen = (b) => !b.classList.contains('off') && +getComputedStyle(b).opacity > .5
  const tags = [...stage.querySelectorAll('.pc-person')].filter(seen).map((b) => {
    const r = b.getBoundingClientRect()
    return { t: [...b.childNodes].map((n) => n.textContent).join(' '), x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height, id: +b.dataset.id || 0 }
  })
  const pins = [...stage.querySelectorAll('.pc-pin')].filter(seen).map((b) => {
    const r = b.getBoundingClientRect()
    return { id: +b.dataset.id, x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 }
  })
  return { w: box.width, h: box.height, tags, pins }
}"""

def cross(a, b, c, d):
    o = lambda p, q, r: (q[0]-p[0])*(r[1]-p[1]) - (q[1]-p[1])*(r[0]-p[0])
    return o(a, b, c)*o(a, b, d) < 0 and o(c, d, a)*o(c, d, b) < 0

def judge(m, name, moving=False):
    bad, T = [], m["tags"]
    pin = {p["id"]: p for p in m["pins"]}
    for i, a in enumerate(T):
        if a["x"] < -1 or a["y"] < -1 or a["x"]+a["w"] > m["w"]+1 or a["y"]+a["h"] > m["h"]+1:
            bad.append(f"cut off: {a['t']}")
        for b in T[i+1:]:
            if min(a["x"]+a["w"], b["x"]+b["w"]) - max(a["x"], b["x"]) > .5 and min(a["y"]+a["h"], b["y"]+b["h"]) - max(a["y"], b["y"]) > .5:
                bad.append(f"overlap: {a['t']} / {b['t']}")
            if a["t"] == b["t"]: bad.append(f"same words: {a['t']}")
            p, q = pin.get(a["id"]), pin.get(b["id"])
            if p and q and not moving:
                d = ((p["x"]-q["x"])**2 + (p["y"]-q["y"])**2) ** .5
                if d < 9: bad.append(f"anchors {d:.0f}px apart: {a['t']} / {b['t']}")
                end = lambda t, p: (min(max(p["x"], t["x"]), t["x"]+t["w"]), min(max(p["y"], t["y"]), t["y"]+t["h"]))
                if cross((p["x"], p["y"]), end(a, p), (q["x"], q["y"]), end(b, q)): bad.append(f"leaders cross: {a['t']} / {b['t']}")
    gens = sorted(t["id"].bit_length()-1 for t in T if t["id"])
    right = sum((pin[t["id"]]["x"] if t["id"] in pin else t["x"]+t["w"]/2) > m["w"]/2 for t in T)
    if not moving or bad: print(f"{'BAD ' if bad else 'ok  '}{name}: {len(T)} names, {right} right of center, generations {gens}", *bad, sep="\n      " if bad else "")
    return m

def run(size="desk", theme="dark", prefix=None, part="all"):
    # Measuring needs no picture of the ribbons, and without a graphics chip they take a second a frame.
    blind = None if prefix else "WebGL2RenderingContext.prototype.drawElements=()=>{}"
    with page(size, theme=theme, init=blind) as g:
        rest = lambda ms=1900: g.wait_for_timeout(ms * (3 if prefix else 1))
        def look(name, pic=True):
            m = judge(g.evaluate(PROBE), name)
            if prefix and pic: g.screenshot(path=f"{prefix}{name}.png")
            return m
        def slider(v):
            g.evaluate("v=>{const s=document.querySelector('.name-count');s.value=v;s.dispatchEvent(new Event('input',{bubbles:true}))}", v); rest(700)
        g.wait_for_function("document.querySelectorAll('.pc-person').length>3", timeout=30000); rest(800)
        first = look("15", part != "b")
        if part != "b": walk(g, look, slider, rest, first, size)
        if part != "a": people(g, look, rest, first)

def walk(g, look, slider, rest, first, size):
        slider(5); look("5"); slider(24); look("24"); slider(15)
        again = look("15-again", False)
        if [t["t"] for t in sorted(first["tags"], key=lambda t: t["id"])] != [t["t"] for t in sorted(again["tags"], key=lambda t: t["id"])]: print("BAD  slider round trip changed the names")
        g.locator(".spread").click(); rest(); look("separate"); slider(24); look("separate-24", False); slider(15)
        g.locator(".spread").click(); rest()
        box = g.locator(".pc-ribbon").bounding_box()
        cx, cy = box["x"]+box["width"]*.5, box["y"]+box["height"]*.5
        # wheel or pinch zoom goes through the same call as the buttons
        zoom = g.locator(".zin")
        if zoom.count() and zoom.first.is_visible():
            for i in range(2): zoom.first.click(); rest(700)
            rest(); look("zoomed")
            for i in range(2): g.locator(".zout").click(); rest(700)
            rest(); look("zoomed-back", False)
        else: print("     no zoom button here")
        if size == "desk":
            spot = g.evaluate("""()=>{const s=document.querySelector('.pc-ribbon').getBoundingClientRect();for(let i=0;i<400;i++){const x=s.left+s.width*(.3+.4*((i*7)%20)/20),y=s.top+s.height*(.2+.6*i/400);if(!document.elementFromPoint(x,y)?.closest('button'))return[x,y]}}""")
            g.mouse.move(*spot); g.mouse.down()
            was, jumps = {}, 0
            for i in range(24):
                g.mouse.move(spot[0]+i*7, spot[1]+i*2); g.wait_for_timeout(30)
                m = judge(g.evaluate(PROBE), f"turning-{i}", True)
                pins = {p["id"]: p for p in m["pins"]}
                now = {t["id"]: (t["x"]+t["w"]/2-pins[t["id"]]["x"], t["y"]+t["h"]/2-pins[t["id"]]["y"]) for t in m["tags"] if t["id"] in pins}
                jumps += sum(abs(now[k][0]-was[k][0])+abs(now[k][1]-was[k][1]) > 3 for k in now if k in was); was = now
            print("ok  " if not jumps else "BAD ", "turning: names that changed place beside their anchor:", jumps)
            g.mouse.up(); rest(); look("turned")
            g.keyboard.press("Escape"); rest(600)

def namesakes(g, look, rest):
        "Selects the later of two people who share a first and last name and stand on one line, traced and then in the full tree."
        n = g.evaluate("""async()=>{const P=(await(await fetch('data.json')).json()).people,f=n=>P[n]&&P[n].y0&&P[n].g?P[n].g.split(' ')[0]+P[n].s:0
          let best=0;for(const k of Object.keys(P).map(Number).filter(n=>n<512&&f(n)))for(let a=k>>1;a>3;a>>=1)if(f(a)===f(k)&&P[a].g!==P[k].g)best=k;return best}""")
        if not n: return print("     no namesakes on one line in this data")
        g.evaluate("n=>{location.hash='person='+n}", n); g.wait_for_timeout(300); g.reload(); rest(4200)
        short = lambda m: sorted(t["t"] for t in m["tags"] if t["id"] and (t["id"] == n or t["id"] in [n >> i for i in range(1, 9)]))
        print("     traced:", short(look("namesakes-traced")))
        g.locator("aside .close").first.click(); rest(); print("     in the tree:", short(look("namesakes")))

def people(g, look, rest, first):
        namesakes(g, look, rest)
        ids = [t["id"] for t in first["tags"]]
        far = max(ids) or 8
        g.evaluate("n=>{location.hash='person='+n}", far); g.wait_for_timeout(300)
        g.reload(); rest(4200); look("traced")
        if g.viewport_size["width"] < 565:
            # A shorter phone, with the profile taking half of it: a traced line still names both its ends.
            whole = dict(g.viewport_size)
            for h in (664, 568):
                g.set_viewport_size({"width": whole["width"], "height": h}); rest()
                named = {t["id"] for t in look(f"traced-{h}")["tags"]}
                print("ok  " if {1, far} <= named else "BAD ", f"traced-{h}: both ends of the line are named, {len(named)} of {far.bit_length()} in all")
            g.set_viewport_size(whole); rest()
        close = g.locator("aside .close")
        if close.count(): close.first.click(); rest(); look("selected")
        for grp in GROUPS[:2]:
            g.locator(".scope").click(); rest(600)
            b = g.get_by_role("button", name=grp).first
            if b.count(): b.click(); rest(); look("group-" + grp.split()[-1].lower())
GROUPS = ["People with pictures", next(g["name"] for g in json.load(open(os.path.join(ROOT, "data.json")))["groups"] if g["id"] not in ("faces", "stories"))]
if __name__ == "__main__":
    a = sys.argv[1:]
    run(a[0] if a else "desk", "light" if "light" in a else "dark", next((x for x in a[1:] if x not in ("light", "a", "b")), None), next((x for x in a if x in ("a", "b")), "all"))
