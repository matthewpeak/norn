"""Does the Map tell each traveler's own story? Run tools/build.sh first, then: python3 tools/journeys_check.py [quick]
People who share a journey have events of their own. This selects every traveler of every journey on
the real Map and compares the two ends it shows with data.json: the year must be a stop of that very
person, the event must be one of theirs, the place must be where data.json puts it, and the certainty
must be what content/uncertain.json says about that person. "quick" takes only shared journeys."""
import json, os, re, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import page, ROOT
J = json.load(open(os.path.join(ROOT, "data.json"))); P = {int(k): p for k, p in J["people"].items()}
U = json.load(open(os.path.join(ROOT, "content/uncertain.json")))["people"]
trips = json.loads(subprocess.check_output(["node", os.path.join(ROOT, "tools/journeys.mjs")]))
AT = {}
for name, lat, lon, *_ in J["places"]: AT.setdefault(name, (lat, lon))
year = lambda s: int((re.search(r"\d{4}", s or "") or [0])[0])
bad = 0
def fail(t, *what):
    global bad; bad += 1
    if bad < 30: print("BAD ", t["n"], P[t["n"]]["g"], P[t["n"]].get("s"), t["j"], *what)

def judge(t, side, what, title, word):
    "what one end says, against the person's own entries in data.json"
    n, p = t["n"], P[t["n"]]; child = P.get(n >> 1) or {}; mate = P.get(n ^ 1) or {}
    wed = p.get("m") or (n % 2 and mate.get("m")) or ["", ""]
    stops = {(s[0], s[1], s[2]) for s in J["routes"][str(n)]}
    when = t[side]["year"]; at = tuple(t[side]["at"])
    if (when, *at) not in stops: fail(t, side, "is not a stop of theirs:", when, at)
    note = None
    if what.startswith("By "): own = [(when, None)]
    elif what.startswith("Married"): own = [(year(wed[0]), wed[1])]
    elif re.match(r"(Son|Daughter) ", what): own, note = [(child.get("y0"), child.get("bp"))], (n >> 1, "birth")
    elif what.startswith("Died"): own, note = [(p.get("y1"), p.get("dp"))], (n, "death")
    else: own, note = [(p.get("y0"), p.get("bp"))], (n, "birth")  # born, or baptized
    for y, place in own:
        if y != when: fail(t, side, repr(what), "but data.json has", y)
        if place and AT.get(place) != at: fail(t, side, repr(title), "but data.json has", place)
    said = {int(y) for y in re.findall(r"\d{4}", what)}
    held = (U.get(str(note[0]), {}).get(note[1]) or {}) if note else {}
    if note and held.get("of") != own[0][1]: held = {}
    allowed = {when} | {int(y) for y in re.findall(r"\d{4}", json.dumps([held.get("year"), held.get("when")]))}
    if said - allowed: fail(t, side, repr(what), "names a year that is not theirs:", said - allowed)
    if note:
        who = P[note[0]]; firm = who["st"] in ("Confirmed", "Probable")
        if held and firm and held.get("label") and title != held["label"]: fail(t, side, repr(title), "but their entry says", held["label"])
        if not firm and word != "Shared tree only, not proven": fail(t, side, "certainty", repr(word), "for someone known only from the shared tree")
        if firm and held.get("state") and (held["state"] == "record") != (word == "Documented"): fail(t, side, "certainty", repr(word), "but their entry says", held["state"])

# The stock sentences only: judgments written by hand say themselves what the records give.
# No end may say that no record names a place when one of the person's records, or the words about their crossing, does.
# A record that only may be about somebody, or belongs to their world, names no place for them.
NAMED, HELD = {}, json.loads(subprocess.check_output(["node", os.path.join(ROOT, "tools/journeys.mjs"), "records"]))
for r in J["records"]:
    for n in HELD[r["id"]]: NAMED.setdefault(n, []).append(" ".join(str(r.get(k) or "") for k in ("place", "title", "says", "transcript")))
short = lambda s: next((x for x in re.split(r",\s*", s) if not re.match(r"(of|near|probably|possibly|about)$", x, re.I)), s)
silent = 0
for t in trips:
    for side in ("from", "to"):
        e = t[side]
        if not re.search("No record (in this collection gives this place|has been found for it yet)", e["text"]): continue
        silent += 1
        for name in {short(e["title"]), short(e["place"])}:
            word = re.compile(r"(?<!\w)" + re.escape(name) + r"(?!\w)", re.I)
            # The birth of a child is told from the child's own records.
            about = t["n"] >> 1 if re.match(r"(Son|Daughter) ", e["what"]) else t["n"]
            if any(word.search(x) for x in NAMED.get(about, [])): fail(t, side, repr(e["text"]), "but a record of theirs names", name)
            if e["what"].startswith("By ") and word.search((U.get(str(t["n"]), {}).get("crossing") or {}).get("text", "")): fail(t, side, repr(e["text"]), "but the words about the crossing name", name)
shared = [t for t in trips if t["party"] > 1]
same = sum(1 for t in shared if t["other"])
for t in trips:
    for side in ("from", "to"): judge(t, side, t[side]["what"], t[side]["title"], t[side]["word"])
print(f"worked out: {len(trips)} travelers on {len({t['j'] for t in trips})} journeys, {len(shared)} of them on a shared one, {same} with events unlike the lead traveler's; {silent} ends that no record names")

# The same on the page. Someone with two journeys shows one of them, so any of theirs will do,
# also one kept under their other number when two lines lead back to them.
want, one = {}, lambda n: (P[n]["g"], P[n].get("s"), P[n]["y0"], P[n].get("y1")) if P[n].get("y0") else n
for t in trips: want.setdefault(one(t["n"]), []).append(t)
want = {t["n"]: want[one(t["n"])] for t in trips}
who = [n for n in want if P[n]["st"] != "Living" and (len(sys.argv) < 2 or any(t["party"] > 1 for t in want[n]))]
READ = """async ns=>{const q=s=>document.querySelector('#family-tree .vx-map '+s),out=[]
  for(const n of ns){const turned=new Promise(r=>addEventListener('hashchange',()=>setTimeout(r,0),{once:true}));location.hash='person='+n;await turned
    out.push([n,q('.vx-name').textContent,q('.vx-eye').textContent,...[...document.querySelectorAll('#family-tree .vx-map .vx-end')].map(e=>e.hidden?null:[e.querySelector('strong').textContent,e.querySelector('small').textContent,e.getAttribute('aria-label')])])}
  return out}"""
with page("desk", hash="#map", reduced=True, init="WebGL2RenderingContext.prototype.drawElements=()=>{}") as g:
    g.wait_for_function("()=>document.querySelector('#family-tree .vx-map .vx-name')?.textContent", timeout=60000)
    seen = 0
    for k in range(0, len(who), 40):
        for n, name, eye, a, b in g.evaluate(READ, who[k:k + 40]):
            t = want[n][0]
            if not a or not b: fail(t, "no ends on the page for", name); continue
            seen += 1
            fits = [x for x in want[n] if [x[s]["title"] for s in ("from", "to")] == [a[0], b[0]] and [x[s]["what"] for s in ("from", "to")] == [a[1], b[1]]]
            if not fits: fail(t, "the page shows", a[:2], b[:2], "for", name)
            elif not any(x["from"]["word"] in a[2] and x["to"]["word"] in b[2] and x["route"] in eye for x in fits): fail(t, "the page's certainty differs:", eye, a[2], b[2])
print("on the page:", seen, "of", len(who), "people")
print("BAD in all:", bad) if bad else print("ok   every traveler has their own events, places and certainty")
sys.exit(bool(bad))
