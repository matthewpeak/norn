"""Walks Timeline's event collection through the real interface. Run tools/build.sh first, then
  python3 tools/test-timeline.py [everyone|groups|lines|cursor|phone ...]     (no name runs them all)
At every stop it checks that the event that opens is the one Next or Previous advertised, that the big year, the
cursor drawn on the graph, the ruler, the year control at the bottom and their spoken values all agree, and that
walking back is the exact mirror of walking forward. What it expects comes from data.json, not from the app."""
import json, os, re, sys, time
sys.path.insert(0, os.path.dirname(__file__))
from kit import page, ROOT

J = json.load(open(os.path.join(ROOT, "data.json")))
PEOPLE = {int(n) for n in J["people"]}
RECORDS = []
for i, r in enumerate(J["records"]):
    ids = [n for n in r.get("people") or [] if n in PEOPLE]
    if r.get("year") and ids:
        RECORDS.append((r["year"], 0 if r.get("kind") == "Story" else 1, i, r.get("title") or r.get("kind") or "Record", ids))
RECORDS.sort(key=lambda r: r[:3])
# Some headlines are reworded where the claim is uncertain.
SAID = {(e["year"], e["text"]): e["headline"] for e in json.load(open(os.path.join(ROOT, "content/uncertain.json")))["events"]}
FAMILY = [(e[0], SAID.get((e[0], e[1]), e[1])) for e in sorted(J["events"], key=lambda e: e[0])]
line = lambda n: (n >> (n.bit_length() - 3)) - 4 if n > 3 else None

fails = []
def check(ok, *what):
    if not ok:
        fails.append(what)
        if len(fails) < 25: print("  FAIL", *what)

LOOK = """()=>{
  const q=s=>document.querySelector((s.startsWith(".vx-")?"#family-tree .vx-timeline ":"#family-tree ")+s), t=s=>q(s).textContent, a=(s,k)=>q(s).getAttribute(k)
  // The pointer at the top of the cursor, read from the drawing itself.
  const o=q('.vx-active'), k=o.width/o.clientWidth, c=window.__row??=Object.assign(document.createElement('canvas'),{height:1})
  c.width=o.width; const g=c.getContext('2d',{willReadFrequently:true}); g.drawImage(o,0,Math.round(4*k),o.width,1,0,0,o.width,1)
  const d=g.getImageData(0,0,o.width,1).data, day=q('.ft-demo').classList.contains('day'); let sum=0,n=0
  for(let x=0;x<o.width;x++) if(d[4*x+3]>225&&(day?d[4*x]<60:d[4*x]>200)){sum+=x;n++}
  const r=q('.vx-ruler'), pad=o.clientWidth<560?14:24
  return {year:+t('.vx-year'),name:t('.vx-thead .vx-name'),open:/^Open /.test(a('.vx-thead .vx-name','aria-label')),full:a('.vx-thead .vx-name','aria-label').replace('Open ',''),sub:t('.vx-thead .vx-place'),ahead:t('.vx-ahead'),
    next:a('.vx-next','aria-label'),prev:a('.vx-prev','aria-label'),noNext:a('.vx-next','aria-disabled'),noPrev:a('.vx-prev','aria-disabled'),
    ruler:+r.value,rulerSays:a('.vx-ruler','aria-valuetext'),low:+t('.ft-demo .year'),slider:+q('.track input').value,sliderSays:a('.track input','aria-valuetext'),
    yearSays:a('.ft-demo .year','aria-label'),live:t('.live'),drawn:n?((sum/n+.5)/k-pad)/(o.clientWidth-2*pad)*(r.max-r.min)+ +r.min:null,
    perYear:(o.clientWidth-2*pad)/(r.max-r.min),graph:o.clientHeight,min:+r.min,max:+r.max}}"""

def bare(title):
    "a name without the middle initial that Timeline adds to tell namesakes apart"
    return re.sub(r"\b(\w+) [A-Z]\. (?=[A-Z])", r"\1 ", title)

def look(g):
    "reads every place that states the cursor and checks that they agree"
    v = g.evaluate(LOOK)
    y = v["year"]
    check(y == v["ruler"] == v["slider"] == v["low"], "years differ", v)
    check(v["rulerSays"] == v["sliderSays"] and v["rulerSays"].startswith(f"{y}, "), "spoken values differ", v["rulerSays"], v["sliderSays"])
    check(v["yearSays"].startswith(f"Year {y}"), "year button", v["yearSays"])
    check(v["drawn"] is not None and abs(v["drawn"] - y) <= 1 / v["perYear"], "cursor is drawn at", v["drawn"], "not", y)
    if v["open"]: check(v["name"] in v["rulerSays"], "spoken event", v["rulerSays"], v["name"])
    nxt = re.match(r"Next event, (\d+): (.*)", v["next"], re.S)
    prv = re.match(r"Previous event, (\d+): (.*)", v["prev"], re.S)
    v["ahead_to"] = (int(nxt[1]), nxt[2]) if nxt else None
    v["back_to"] = (int(prv[1]), prv[2]) if prv else None
    check((v["noNext"] == "true") == (not nxt) and (v["noPrev"] == "true") == (not prv), "end state", v["next"], v["prev"])
    if nxt: check(v["ahead"] == f"Next event in {nxt[1]}", "preview", v["ahead"], v["next"])
    else: check(v["ahead"].startswith(("Last event", "No events")), "preview at the end", v["ahead"])
    # The headline leaves out the year beside it. The button that opens the record keeps the full title.
    if v["open"]: check(not v["name"].startswith(str(y)), "the year is said twice", v["name"])
    v["event"] = (y, bare(v["full"]))
    v["at"] = (y, v["name"]) if v["open"] else (y, None)
    m = re.search(r"event\s(\d+)\sof\s(\d+)$", v["sub"])
    v["place"] = (int(m[1]), int(m[2])) if m else (1, 1)
    return v

def button(g, n):
    b = g.locator(".vx-timeline " + (".vx-next" if n > 0 else ".vx-prev")).bounding_box()
    g.mouse.click(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2)
arrow = lambda g, n: g.keyboard.press("ArrowRight" if n > 0 else "ArrowLeft")
def page_key(g, n):
    g.locator(".vx-ruler").focus(); g.keyboard.press("PageUp" if n > 0 else "PageDown")

def ruler_to(g, end):
    g.locator(".vx-ruler").focus(); g.keyboard.press(end); g.locator(".vx-ruler").evaluate("e=>e.blur()")

def step(g, move, n, before):
    move(g, n)
    now = look(g)
    promised = before["ahead_to"] if n > 0 else before["back_to"]
    check(now["at"] == promised, "advertised", promised, "but opened", now["at"])
    check(now["live"] == now["rulerSays"], "announced", now["live"], "for", now["rulerSays"])
    return now

def walk(g, name, expected_records, move=button, back=None, whole=False):
    "from the first year to the last event and back again"
    t = time.time(); back = back or move
    ruler_to(g, "Home")
    now = look(g)
    check(now["year"] == now["min"], "Home goes to", now["year"])
    if now["at"][1] is None: check(now["back_to"] is None, "something before the first year", now["back_to"])
    seen, titles, marks, heights = [], [], [], set()
    while now["ahead_to"] and len(seen) < 2000:
        now = step(g, move, 1, now); seen.append(now["at"]); titles.append(now["event"]); marks.append(now["place"]); heights.add(now["graph"])
    # The end: nothing further is advertised and pressing Next stays put.
    move(g, 1); check(look(g)["at"] == seen[-1], name, "moved past the last event")
    mirror = [now["at"]]
    while now["back_to"] and len(mirror) < 2000:
        now = step(g, back, -1, now); mirror.append(now["at"])
    back(g, -1); check(look(g)["at"] == seen[0], name, "moved before the first event")
    check(mirror == seen[::-1], name, "backward is not the mirror of forward")
    # Against the data: every record in scope, in order, and family events between them.
    low, high = now["min"], now["max"]
    want = [(r[0], bare(r[3])) for r in expected_records if low <= r[0] <= high]
    family = [(y, bare(t)) for y, t in FAMILY if low <= y <= high]
    left = list(want); events = []
    for at in titles:
        if at in family and at not in events and (not left or at != left[0] or at[0] < left[0][0]): events.append(at)
        elif left and at == left[0]: left.pop(0)
        else: check(False, name, "is out of order or out of scope:", at, "expected", left[:1])
    check(not left, name, "never reached", left[:3])
    check(events == [e for e in family if e in events], name, "family events out of order")
    if whole: check(events == family, name, "missed family events", [e for e in family if e not in events][:3])
    # Events that share a year are counted 1 to n.
    years = [y for y, _ in seen]
    for i, (y, _) in enumerate(seen): check(marks[i] == (i - years.index(y) + 1, years.count(y)), name, "place in year", seen[i], marks[i])
    print(f"  {name}: {len(seen)} events forward and back, {len(events)} family events, {len(want)} records, up to {max(map(years.count, years))} in a year, graph heights {sorted(heights)}, {time.time()-t:.0f}s")
    return seen

def drag(g, target, frm, to, stops=6):
    b = g.locator(target).bounding_box(); graph = target == ".vx-active"
    y = b["y"] + (b["height"] - 33 if graph else b["height"] * .5)  # on the graph, below the name tags
    g.mouse.move(b["x"] + b["width"] * frm, y); g.mouse.down(); out = [look(g)]
    for i in range(1, stops + 1):
        g.mouse.move(b["x"] + b["width"] * (frm + (to - frm) * i / stops), y); out.append(look(g))
    g.mouse.up(); g.evaluate("document.activeElement.blur()")
    # The cursor lands where the pointer is.
    v = out[-1]; pad = 14 if b["width"] < 560 else 24
    aim = v["min"] + (b["width"] * to - pad) / v["perYear"]
    if graph: check(abs(min(v["max"], max(v["min"], aim)) - v["year"]) <= .51, "dragged to", round(aim), "but the cursor is at", v["year"])
    else: check(abs(to - (v["year"] - v["min"]) / (v["max"] - v["min"])) < .02, "dragged the year control to", to, "but it is at", v["year"])
    return out

def landed(v, seen):
    "a year reached by hand opens one of its events, if it has any, and advertises the true neighbors"
    y = v["year"]; here = [e for e in seen if e[0] == y]
    check(v["at"] in (here or [(y, None)]), "arrived at", y, "and opened", v["at"])
    # The first event, or one the selected person took part in.
    i = v["place"][0] - 1 if here else 0
    check(not here or here[i] == v["at"], "place in", y, v["place"], v["at"])
    after = here[i + 1:] + [e for e in seen if e[0] > y]; before = [e for e in seen if e[0] < y] + here[:i]
    check(v["ahead_to"] == (after[0] if after else None), "after", y, "advertised", v["ahead_to"])
    check(v["back_to"] == (before[-1] if before else None), "before", y, "advertised", v["back_to"])

def there_and_back(g, v, move):
    "Next then Previous returns to the same event; from an empty year, to the event before it"
    if not v["ahead_to"]: return
    n = step(g, move, 1, v)
    if not n["back_to"]: return  # the first event of all
    p = step(g, move, -1, n)
    if v["at"][1]: check(p["at"] == v["at"], "went to", n["at"], "and came back to", p["at"], "from", v["at"])
    elif v["back_to"]: check(p["at"] == v["back_to"], "came back to", p["at"], "not", v["back_to"])

def everyone(size="desk", **k):
    with page(size, hash="#timeline", **k) as g:
        g.wait_for_timeout(1200); look(g)
        seen = walk(g, "Everyone, by button", RECORDS, whole=True)
        json.dump(seen, open("/tmp/timeline-everyone.json", "w"))

def set_group(g, name):
    g.locator(".groupname" if g.locator(".groupbar").is_visible() else ".scope").click(); g.wait_for_timeout(200)
    # A war stands one level down, under Veterans.
    x = next((x for x in J["groups"] if x["name"] == name), {}); up = x.get("parent")
    if up: g.locator("aside").get_by_role("button").filter(has_text=next(y["name"] for y in J["groups"] if y["id"] == up)).first.click(); g.wait_for_timeout(300)
    g.locator("aside").get_by_role("button").filter(has_text=x.get("short") or name if up else name).first.click(); g.wait_for_timeout(300)

def in_group(grp): return [r for r in RECORDS if set(r[4]) & set(grp["people"])]
def groups():
    # One busy, one middling and two small groups, chosen from the data.
    ranked = sorted((x for x in J["groups"] if len(in_group(x)) > 4), key=lambda x: len(in_group(x)))
    half = [x for x in ranked if len(in_group(x)) < 110]
    pick = [half[-1], half[len(half) // 2], half[len(half) // 4], half[0]]
    with page("desk", hash="#timeline") as g:
        g.wait_for_timeout(1200)
        for i, x in enumerate(pick):
            set_group(g, x["name"])
            check(g.locator(".groupname").inner_text() == x["name"], "group did not open", x["name"])
            walk(g, x["name"], in_group(x), *((button,), (arrow,), (page_key,), (arrow, button))[i])

def lines():
    counts = [[r for r in RECORDS if any(line(n) == b for n in r[4])] for b in range(4)]
    small = sorted(range(4), key=lambda b: len(counts[b]))
    with page("desk", hash="#timeline") as g:
        g.wait_for_timeout(1200); key = g.locator(".vx-keys button")
        b = small[0]; key.nth(b).click()
        check(key.nth(b).get_attribute("aria-pressed") == "true", "line is not pressed")
        walk(g, key.nth(b).inner_text() + " line, chosen in Timeline", counts[b], arrow)
        check(key.nth(b).get_attribute("aria-pressed") == "true", "walking dropped the line filter")
        # The other way in: a line chosen on Tree stays chosen here. Then a group on top of it.
        key.nth(b).click(); views = g.locator(".views button")
        views.filter(has_text="Tree").click(); g.wait_for_timeout(900)
        b = small[1]; g.locator(".lines button").nth(b).click(); g.wait_for_timeout(700)
        views.filter(has_text="Timeline").click(); g.wait_for_timeout(500)
        check(key.nth(b).get_attribute("aria-pressed") == "true", "the line chosen on Tree was lost")
        walk(g, key.nth(b).inner_text() + " line, chosen on Tree", counts[b], arrow)
        grp = max(J["groups"], key=lambda x: len(in_group(x)) if len(in_group(x)) < 60 else 0)
        set_group(g, grp["name"])  # the line stays chosen if anyone in the group belongs to it
        if key.nth(b).get_attribute("aria-pressed") != "true": key.nth(b).click()
        both = [r for r in in_group(grp) if r in counts[b]]
        if both: walk(g, grp["name"] + " in one line", both, button)

def cursor(size="desk", **k):
    path = "/tmp/timeline-everyone.json"
    if not os.path.exists(path): everyone()
    seen = [tuple(e) for e in json.load(open(path))]
    with page(size, hash="#timeline", **k) as g:
        g.wait_for_timeout(1200)
        opened = look(g); there_and_back(g, opened, button)
        for target, label in ((".vx-active", "the cursor"), (".track input", "the bottom year control")):
            for frm, to in ((.3, .62), (.8, .45), (.5, .999), (.4, .001)):
                stops = drag(g, target, frm, to)
                for v in stops: landed(v, seen)
                there_and_back(g, stops[-1], button if to > .4 else arrow)
            print(f"  dragged {label}, ending at {stops[-1]['year']}")
        # The bottom control by keyboard, year by year, through empty and busy years.
        low = g.locator(".track input"); low.focus()
        for key, n in (("ArrowRight", 12), ("ArrowLeft", 5), ("End", 1), ("Home", 1)):
            for _ in range(n): g.keyboard.press(key); landed(look(g), seen)
        low.evaluate("e=>e.blur()")
        # A long gap: every empty year in it advertises the same next event.
        years = sorted({e[0] for e in seen}); a, b = max(zip(years, years[1:]), key=lambda p: (p[1] - p[0], -p[0]) if p[0] > 1700 and p[1] < 1900 else (0, 0))
        for y in range(a + 1, b):
            g.locator(".vx-ruler").fill(str(y)); v = look(g); landed(v, seen); there_and_back(g, v, button)
        print(f"  empty years {a+1} to {b-1} all lead to {b}")
        # Leaving with an event open and coming back returns to that event, including the second one in a year.
        y = max(set(years), key=[e[0] for e in seen].count); g.locator(".vx-ruler").fill(str(y)); g.locator(".vx-ruler").evaluate("e=>e.blur()")
        now = step(g, arrow, 1, look(g))
        for other in ("Tree", "Records", "Story"):
            g.locator(".views button").filter(has_text=other).click(); g.wait_for_timeout(700)
            check(int(g.locator(".ft-demo .year").inner_text().split()[-1]) == y, other, "lost the year")
            g.locator(".views button").filter(has_text="Timeline").click(); g.wait_for_timeout(300)
            check(look(g)["at"] == now["at"], "after", other, "came back to", look(g)["at"], "not", now["at"])
        g.locator(".vx-thead .vx-name").click(); g.wait_for_timeout(500); g.keyboard.press("Escape"); g.wait_for_timeout(400)
        check(look(g)["at"] == now["at"], "after the open event came back to", look(g)["at"])
        # Showing every year lifts the cutoff and leaves the cursor and its event where they are, and so does putting it back.
        for _ in range(2):
            g.locator(".ft-demo .year").click(); g.wait_for_timeout(200); check(look(g)["at"] == now["at"], "after the year button", look(g)["at"])
        # An empty year keeps its place too.
        g.locator(".vx-ruler").fill(str(a + 1)); g.locator(".ft-demo .year").click(); g.wait_for_timeout(200); landed(look(g), seen); check(look(g)["year"] == a + 1, "every year moved the cursor to", look(g)["year"])
        # Pausing playback stays on the event it stopped at.
        g.locator(".play").click(); g.wait_for_timeout(1500); g.locator(".play").click(); landed(look(g), seen); there_and_back(g, look(g), button)
        print("  views, the reader, the year button and playback keep the cursor in step")

def phone(): cursor("phone", theme="light")

if __name__ == "__main__":
    for name in sys.argv[1:] or ["everyone", "groups", "lines", "cursor", "phone"]:
        print(name); globals()[name]()
    print("FAILED " + str(len(fails)) if fails else "All passed")
    sys.exit(bool(fails))
