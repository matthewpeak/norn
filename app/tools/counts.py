"""Do equivalent counts of people agree? Run tools/build.sh first, then: python3 tools/counts.py [group id ...]
Reads every count off the real interface, works the same numbers out again from data.json, and
exits 1 with a MISMATCH line for each one that differs. DATA lines are about data.json itself: the
app does not depend on them, but the build script should be fixed so they go away."""
import collections,json,os,re,sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from kit import page,ROOT
J=json.load(open(os.path.join(ROOT,"data.json")));P={int(k):p for k,p in J["people"].items()}
LEVEL=["Confirmed","Probable","Shared tree only","Conflict"];IDS=dict(zip(["proven","probable","tree","conflict"],LEVEL))
same=collections.defaultdict(list)
for n,p in P.items():
    if p["st"]!="Living":same[(p.get("g"),p.get("s"),p["y0"],p.get("y1")) if p.get("y0") else n].append(n)
first={}
for ns in same.values():
    ns.sort(key=lambda n:(LEVEL.index(P[n]["st"]),n));first.update({n:ns[0] for n in ns})
everyone=set(first.values());by={s:{n for n in everyone if P[n]["st"]==s} for s in LEVEL}
want={g["id"]:by[IDS[g["id"]]] if g["id"] in IDS else {first[n] for n in g["people"] if n in first} for g in J["groups"]}
bad=0
def same_as(what,got,need):
    global bad
    if got!=need:bad+=1;print("MISMATCH",what,"shows",got,"but should be",need)
if J.get("count")!=len(everyone):print("DATA count is",J.get("count"),"but there are",len(everyone),"people")
for g in J["groups"]:
    if len(g["people"])!=len(want[g["id"]]):print("DATA group",g["id"],"lists",len(g["people"]),"places for",len(want[g["id"]]),"people")
same_as("sum of the four kinds of evidence",sum(map(len,by.values())),len(everyone))
num=lambda s:[int(x) for x in re.findall(r"\d+",s)]
pick=sys.argv[1:] or [i for i in("proven","tree","conflict","crossed","faces") if want.get(i)]+[g["id"] for g in J["groups"] if g["id"] not in IDS and g["id"] not in("crossed","faces")][:1]+[g["id"] for g in J["groups"] if g.get("parent") and not g.get("apart") and len(want[g["id"]])>1][:2]
with page("desk",reduced=True) as g:
    text=lambda q:g.locator(q).first.text_content()
    def view(name):g.locator(".views button",has_text=name).click();g.wait_for_timeout(500)
    def listing(what,need):
        "the open list of people: its own number, and its rows"
        rows=g.evaluate("[...document.querySelectorAll('aside .kinrow')].map(b=>b.getAttribute('aria-label'))")
        same_as(what+", heading of the list",num(text("aside .kin"))[0],need);same_as(what+", rows in the list",len(rows),need)
        same_as(what+", family headings",sum(num(" ".join(g.locator("aside h3 small:not(.others)").all_text_contents()))),need)
    total=len(everyone);n=[len(by[s]) for s in LEVEL]
    view("Story")
    same_as("header",num(text(".counts")+text(".more")),[total,n[0],n[1]])
    same_as("Story bars",[int(x) for x in g.locator(".st-bars b").all_text_contents()],n)
    same_as("Story note",num(text(".st-counted")),[total])
    same_as("Story families",sum(num(x)[0] for x in g.locator(".st-families button small:first-of-type").all_text_contents()),total)
    for i,s in enumerate(LEVEL):
        if n[i]:g.locator(".st-bars button").nth(i).click();g.wait_for_timeout(150);listing("Story, "+s,n[i])
    g.locator(".allgroups").click();g.wait_for_timeout(200)
    names=g.locator("aside .group > span").evaluate_all("a=>a.map(s=>s.firstChild.textContent)");shown=g.locator("aside .howmany").all_text_contents()
    TOP=[x for x in J["groups"] if want[x["id"]] and not x.get("parent")]
    same_as("Groups, order",names,["Everyone"]+[x["name"] for x in TOP])
    same_as("Groups",dict(zip(names,map(int,shown))),{"Everyone":total,**{x["name"]:len(want[x["id"]]) for x in TOP}})
    for i in range(len(names)):
        g.locator("aside .howmany").nth(i).click();g.wait_for_timeout(60);listing("Groups, "+names[i],int(shown[i]));g.locator(".allgroups").click();g.wait_for_timeout(60)
        if g.locator("aside h2").text_content()!="Groups":g.locator(".allgroups").click();g.wait_for_timeout(60)
    # Groups inside a group: the rows, the numbers, the total, and every list with its cards and relatives.
    rows=lambda:g.locator("aside .group > span").evaluate_all("a=>a.map(s=>s.firstChild.textContent)")
    def into(name):g.locator("aside .group").nth(rows().index(name)).click();g.wait_for_timeout(120)
    for top in TOP:
        under=[x for x in J["groups"] if x.get("parent")==top["id"]]
        if not under:continue
        into(top["name"]);wars=[x for x in under if not x.get("apart")];need=[top]+under
        same_as(top["name"]+", rows",rows(),[x.get("short") or x["name"] for x in need])
        same_as(top["name"]+", numbers",[int(x) for x in g.locator("aside .howmany").all_text_contents()],[len(want[x["id"]]) for x in need])
        same_as(top["name"]+", total against the people in the groups inside it",len(want[top["id"]]),len(set().union(*(want[x["id"]] for x in wars))))
        same_as(top["name"]+", bars",g.locator("aside .grouprow .mix").evaluate_all("a=>a.map(m=>[...m.children].reduce((n,u)=>n+ +u.style.flexGrow,0))"),[len(want[x["id"]]) for x in need])
        for i,x in enumerate(need):
            g.locator("aside .howmany").nth(i).click();g.wait_for_timeout(80);listing(top["name"]+", "+x["name"],len(want[x["id"]]))
            same_as(x["name"]+", cards",g.locator("aside .served").count(),len(x.get("served",[])));same_as(x["name"]+", relatives",g.locator("aside .kin-served").count(),len(x.get("kin",[])))
            g.locator(".allgroups").click();g.wait_for_timeout(80);same_as(x["name"]+", back to",g.locator("aside h2").text_content(),top["name"])
        g.locator(".allgroups").click();g.wait_for_timeout(80)
    def choose(G):
        if G.get("parent"):into(next(x["name"] for x in TOP if x["id"]==G["parent"]));into(G.get("short") or G["name"])
        elif any(x.get("parent")==G["id"] for x in J["groups"]):into(G["name"]);into(G.get("short") or G["name"])
        else:into(G["name"])
        g.wait_for_timeout(400)
    both=lambda ids:sum(1 for n in ids if n>3 and P[n].get("y0") and P[n].get("y1") and P[n]["y1"]>=P[n]["y0"])
    def timeline(what,ids,name=""):
        view("Timeline");t=text(".vx-timeline .vx-hint")
        if name and not t.startswith(name+": "):same_as(what+", Timeline says who it counts",t,name+": ...")
        m=re.search(r"(\d+) of (\d+) ancestors have both dates",t)
        if both(ids)<len(ids):same_as(what+", Timeline note",m and [int(m[1]),int(m[2])],[both(ids),len(ids)])
    g.keyboard.press("Escape");timeline("Everyone",everyone)
    for id_ in pick:
        G=next(x for x in J["groups"] if x["id"]==id_);k=len(want[id_])
        g.locator(".scope").click();g.wait_for_timeout(200);choose(G)
        same_as(G["name"]+", header",num(text(".counts")),[k,total]);same_as(G["name"]+", group bar",num(text(".groupbar span")),[k,total])
        same_as(G["name"]+", header has no totals for everyone",text(".more"),"");timeline(G["name"],want[id_],G["name"])
        view("Story");fams=g.locator(".st-families button small:first-of-type").all_text_contents()
        if fams:same_as(G["name"]+", Story families",[sum(num(x)[0] for x in fams),sum(num(x)[1] for x in fams)],[k,total])
    # A line alone, and a group with a line on top: one number, in one wording, in every view.
    fam=g.locator(".lines button").evaluate_all("a=>a.map(b=>b.textContent)");line_of=lambda n:(n>>(n.bit_length()-3))-4
    def filtered(name,ids,alone):
        for v in ("Tree","Map","Records","Timeline","Story"):
            view(v);say=f"{len(ids)} of {total} ancestors";same_as(f"{name}, header in {v}",text(".counts"),say)
            if v=="Tree" and alone:continue
            same_as(f"{name}, bar in {v}",[text(".groupname"),text(".groupbar span")],[name,say])
        timeline(name,ids,name)
        view("Story");fams=g.locator(".st-families button small:first-of-type").all_text_contents()
        if fams:same_as(name+", Story families",sum(num(x)[0] for x in fams),len(ids))
    def everyone_again():
        view("Tree");g.locator(".brand").click();g.wait_for_timeout(300);same_as("after the filters, header",num(text(".counts")),[total])
    for b in range(4):
        # Counted as people: someone with a place on two lines belongs to both.
        on={first[n] for n in P if n>3 and n in first and line_of(n)==b}
        everyone_again();g.locator(".lines button").nth(b).click();g.wait_for_timeout(300);filtered(fam[b]+" line",on,True)
        id_=pick[b%len(pick)];G=next(x for x in J["groups"] if x["id"]==id_);spots=[n for n in P if n in first and first[n] in want[id_] and (id_ not in IDS or P[n]["st"]==IDS[id_])]
        both_={first[n] for n in spots if n>3 and line_of(n)==b}
        if not both_:continue
        g.locator(".scope").click();g.wait_for_timeout(200);choose(G)
        filtered(G["name"]+", "+fam[b]+" line",both_,False)
print("MISMATCHES:",bad) if bad else print("All counts agree:",len(everyone),"ancestors,",", ".join(f"{len(v)} {s.lower()}" for s,v in by.items()),"| groups tried:",", ".join(pick),"| each line alone and with a group")
sys.exit(bool(bad))
