"""Timeline under a finger and on small pages. Run tools/build.sh first, then python3 tools/timeline_touch.py [folder for pictures]
Checks the layout of a phone on its side, the size of what answers to a finger, that a second finger and a
touch the system takes back leave the year alone, and that a hidden Timeline gives its drawings back."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from kit import page
out = sys.argv[1] if len(sys.argv) > 1 else ""
bad = 0
def check(ok, *what):
    global bad
    if not ok: bad += 1; print("  FAIL", *what)
SEE = """()=>{const q=s=>document.querySelector('.vx-timeline '+s),b=s=>q(s).getBoundingClientRect(),c=q('.vx-threads'),
  t=document.createElement('canvas'),g=t.getContext('2d',{willReadFrequently:true});t.width=c.width;t.height=c.height;g.drawImage(c,0,0);const d=g.getImageData(0,0,t.width,t.height).data;let hot=0,lit=0;
  for(let i=0;i<d.length;i+=16){const m=Math.min(d[i],d[i+1],d[i+2]),x=Math.max(d[i],d[i+1],d[i+2]);if(x>60)lit++;if(m>200)hot++}
  const tags=[...document.querySelectorAll('.vx-timeline .vx-tag')].filter(t=>!t.hidden).map(t=>{const r=t.getBoundingClientRect(),a=getComputedStyle(t,':after');return {name:t.textContent,x:r.x+r.width/2,y:r.y+r.height/2,h:a.position==='absolute'?parseFloat(a.height):r.height}})
  return {host:document.querySelector('.vx-timeline').clientHeight,head:b('.vx-thead').height,graph:b('.vx-graph').height,key:q('.vx-key').offsetParent!==null,white:lit?hot/lit:0,rows:new Set(tags.map(t=>Math.round(t.y))).size,tags,year:q('.vx-year').textContent,name:q('.vx-name').textContent,canvas:c.width}}"""
FINGER = """([kind,id,primary,x])=>{const o=document.querySelector('.vx-active'),r=o.getBoundingClientRect();o.setPointerCapture=()=>{};
  o.dispatchEvent(new PointerEvent(kind,{pointerId:id,isPrimary:primary,pointerType:'touch',clientX:r.x+r.width*x,clientY:r.y+r.height-34,bubbles:true}));return [document.querySelector('.vx-timeline .vx-year').textContent,document.querySelector('.vx-timeline .vx-name').textContent,document.querySelector('.ft-demo .year').textContent]}"""
for name, size, theme in (("side", (844, 390, 2, True), "dark"), ("side", (844, 390, 2, True), "light"), ("small-side", (667, 375, 2, True), "dark"), ("phone", "phone", "dark"), ("tablet", "tablet", "dark")):
    with page(size, theme=theme, hash="#timeline") as g:
        g.wait_for_timeout(1200); v = g.evaluate(SEE); side = "side" in name
        print(name, theme, {k: round(x, 3) if isinstance(x, float) else x for k, x in v.items() if k not in ("tags",)}, "finger heights", sorted({round(t["h"]) for t in v["tags"]}))
        if out: g.screenshot(path=os.path.join(out, f"touch-{name}-{theme}.png"))
        check(all(t["h"] > 44 for t in v["tags"]), "a name answers over less than 44 px", v["tags"])
        check(v["white"] < .06, "the graph burns out", v["white"])
        if side: check(v["head"] <= 46 and not v["key"] and v["rows"] <= 1 and v["graph"] > v["host"] * .7, "layout of a phone on its side")
        # What each name's middle answers with is that name.
        for t in v["tags"]: check(g.evaluate("([x,y])=>document.elementFromPoint(x,y)?.textContent", [t["x"], t["y"]]) == t["name"], "covered", t["name"])
        if theme == "light": continue
        do = lambda *a: g.evaluate(FINGER, list(a))
        first = do("pointermove", 9, True, .5)
        check(do("pointerdown", 1, True, .3) == first, "the year moved before the finger did")
        check(do("pointercancel", 1, True, .3) == first, "a touch taken back changed the year")
        do("pointerdown", 2, True, .3); moved = do("pointermove", 2, True, .4); check(moved != first, "a finger does not move the year")
        check(do("pointerdown", 3, False, .8) == moved and do("pointermove", 3, False, .7) == moved and do("pointerup", 3, False, .7) == moved, "a second finger moved the year")
        check(do("pointercancel", 2, True, .4) == first, "a drag taken back did not return to", first)
        do("pointerdown", 4, True, .35); tapped = do("pointerup", 4, True, .35); check(tapped != first, "a tap does nothing")
        # Hidden, on a device with little memory: the drawings go, and come back the same.
        before = g.evaluate(SEE); g.locator(".views button").filter(has_text="Records").click(); g.wait_for_timeout(16500 if name == "phone" else 300)
        if name == "phone": check(g.evaluate("document.querySelector('.vx-threads').width+document.querySelector('.vx-active').width") == 2, "a hidden Timeline keeps its drawings")
        g.locator(".views button").filter(has_text="Timeline").click(); g.wait_for_timeout(700); after = g.evaluate(SEE)
        check([after[k] for k in ("year", "name", "canvas")] == [before[k] for k in ("year", "name", "canvas")] and abs(after["white"] - before["white"]) < .01, "Timeline came back different")
print("FAILED", bad) if bad else print("All passed")
sys.exit(bool(bad))
