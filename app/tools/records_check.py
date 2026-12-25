"""Records at several years: the archive, the kind, the dated and undated groups and the position, against data.json.
  python3 tools/records_check.py [desk|phone|tablet]"""
import json,os,sys; sys.path.insert(0,os.path.dirname(__file__)); from kit import page,ROOT
size=sys.argv[1] if len(sys.argv)>1 else "desk";R=json.load(open(ROOT+"/data.json"))["records"];bad=0
def is_(what,got,want):
    global bad
    if got!=want:bad+=1;print("DIFFERS",what,got,"wanted",want)
top=[r for r in R if r.get("top") and (r.get("images") or r.get("image"))]
years=sorted(r["year"] for r in top if r.get("year"));cuts=[years[len(years)//4],years[len(years)//2],years[0]-1]
def setyear(g,y):g.evaluate("y=>{const s=document.querySelector('.track input');s.value=y;s.dispatchEvent(new Event('input'));s.dispatchEvent(new Event('change'))}",y);g.wait_for_timeout(500)
name=lambda g:g.locator(".vx-docname").text_content()
with page(size,reduced=True) as g:
    g.locator(".views button",has_text="Records").click();g.wait_for_timeout(1000)
    is_("archive",g.locator(".vx-whole").inner_text(),f"{len(R)} records")
    is_("position without a cutoff",g.locator(".vx-spot").inner_text().split(" of ")[1],str(len(top)));is_("chips without a cutoff",g.locator(".vx-parts").is_visible(),False)
    for y in cuts:
        setyear(g,y);d=[r for r in top if r.get("year") and r["year"]<=y];n=[r for r in top if not r.get("year")];l=[r for r in top if r.get("year") and r["year"]>y]
        is_(f"{y} kind",g.locator(".vx-types").evaluate("n=>n.selectedOptions[0].textContent"),f"Highlights  {len(d)+len(n)}")
        is_(f"{y} later",g.locator(".vx-later").inner_text(),f"Show {len(l)} later")
        if d and n:
            is_(f"{y} chips",g.locator(".vx-pair small").all_inner_texts(),[str(len(d)),str(len(n))])
            for k,(group,words) in enumerate([(d,f"through {y}"),(n,"without a date")]):
                g.locator(".vx-pair button").nth(k).click();g.wait_for_timeout(200)
                seen=set()
                for _ in range(min(len(group)+1,6)):
                    is_(f"{y} position",g.locator(".vx-spot").inner_text().split(" of ")[1],f"{len(group)} {words}");seen.add(name(g));g.get_by_role("button",name="Next record").first.click();g.wait_for_timeout(120)
                is_(f"{y} stays in its group",seen<={r["title"] for r in group},True)
            t=name(g);g.get_by_role("button",name="Show as a grid").click();g.wait_for_timeout(300)
            is_(f"{y} same record in the grid",g.locator('.vx-cell[aria-current="true"] .vx-cell-name').text_content(),t)
            is_(f"{y} grid groups",[x.split(" ")[0] for x in g.locator(".vx-part").all_inner_texts()],["Through","No"])
            is_(f"{y} grid size",g.locator(".vx-cell").count(),len(d)+len(n))
            g.get_by_role("button",name="Show as cards").click();g.wait_for_timeout(200);is_(f"{y} same record on cards",name(g),t)
            g.locator(".vx-cap").click();g.wait_for_timeout(400);is_(f"{y} reader steps through the group",g.locator(".rd-spot").inner_text().split(" / ")[1],str(len(n)))
            g.locator(".rd-back").click();g.wait_for_timeout(900);is_(f"{y} back on the same record",name(g),t);is_(f"{y} back at the same year",g.evaluate("+document.querySelector('.track input').value"),y)
            g.locator(".vx-types").select_option("Everything");g.wait_for_timeout(300);is_(f"{y} same record under another kind",name(g),t);g.locator(".vx-types").select_option("Highlights");g.wait_for_timeout(300);is_(f"{y} and back",name(g),t)
        else:is_(f"{y} one group only",g.locator(".vx-pair").is_visible(),False)
    g.locator(".vx-later").click();g.wait_for_timeout(500);is_("every year",g.locator(".vx-parts").is_visible(),False)
    small=g.evaluate("()=>{const s=[];for(const b of document.querySelectorAll('.vx-records button:not(.vx-sheetbtn),.vx-records select')){const r=b.getBoundingClientRect();if(r.width&&(r.height<39.5||r.width<39.5))s.push(b.className+' '+r.width+'x'+r.height)}return s}")
    is_("small targets",small,[])
    if g.evaluate("document.querySelector('.vx-records').scrollWidth>document.querySelector('.vx-records').clientWidth"):is_("fits across",False,True)
    # From Records, the marked record leads to the tie in the tree.
    E=json.load(open(ROOT+"/content/evidence.json"))["records"]
    for id,e in E.items():
        g.evaluate(f"location.hash='record={id}'");g.wait_for_timeout(800);g.locator(".rd-go").click();g.wait_for_timeout(300)
        g.keyboard.press("Escape");g.wait_for_timeout(200);is_("Escape shows the full document",g.locator(".rd-go").inner_text(),"Show in scan")
        b=g.get_by_role("button",name="See their line in the tree")
        if b.count():b.click();g.wait_for_timeout(700);is_("their line, from Records",g.locator(".ft-demo").get_attribute("data-screen"),"Tree")
print("ok" if not bad else f"{bad} faults");sys.exit(bool(bad))
