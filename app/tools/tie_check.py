"""Walks from a profile to the record that proves the tie and back, and compares the tree before and after.
  python3 tools/tie_check.py [desk|phone] [Braid|Fan] [reduced]"""
import io,json,os,sys; from PIL import Image,ImageChops,ImageStat; sys.path.insert(0,os.path.dirname(__file__)); from kit import page,ROOT
size=sys.argv[1] if len(sys.argv)>1 else "desk";layout=sys.argv[2] if len(sys.argv)>2 else "Braid";calm="reduced" in sys.argv
E=json.load(open(ROOT+"/content/evidence.json"))["records"];D=json.load(open(ROOT+"/data.json"))
SEE="""()=>{const q=s=>document.querySelector(s),a=q('aside'),b=q('.profile');
return {screen:q('.ft-demo').dataset.screen,layout:q('.layouts [aria-pressed=true]').textContent,name:q('.profile h2')?.textContent,tab:q('[role=tab][aria-selected=true]')?.textContent,
scroll:[a.scrollTop,b?.scrollTop,q('.detail')?.scrollTop],tall:a.classList.contains('tall'),lives:q('.lives').getAttribute('aria-pressed'),line:q('.lines [aria-pressed=true]')?.textContent||'',year:q('.year').textContent,group:q('.groupbar').hidden?'':q('.groupname').textContent,
names:[...document.querySelectorAll('.br-person:not([inert]) .br-name')].map(n=>n.textContent+'@'+(n.style.transform.match(/-?[\\d.]+/g)||[]).slice(0,2).map(v=>Math.round(v))).sort()}}"""
def look(g):return Image.open(io.BytesIO(g.locator(".fanstage" if layout=="Fan" else ".mount").screenshot())).convert("L")
def differ(a,b):return 999 if a.size!=b.size else ImageStat.Stat(ImageChops.difference(a,b)).mean[0]
bad=0
with page(size,reduced=calm) as g:
    for id,e in E.items():
        rec=next(r for r in D["records"] if r["id"]==id)
        for p in e["passages"]:
            if "link" not in p:continue
            for n in(p["link"]["child"],p["link"]["parent"]):
                if layout=="Fan":g.locator("[data-layout=Fan]").click()
                g.evaluate(f"location.hash='person={n}'");g.wait_for_timeout(1800)
                # A parent's profile opens on the tie. A child's has it under the parent's name.
                if n==p["link"]["child"]:g.get_by_role("tab",name="Family").click();g.wait_for_timeout(200)
                b=g.locator('aside [data-tie="%d-%d"]'%(p["link"]["child"],p["link"]["parent"])).first;b.scroll_into_view_if_needed();g.wait_for_timeout(1500);was=g.evaluate(SEE);a=look(g)
                b.click();g.wait_for_timeout(900)
                assert g.locator(".rd-quote").inner_text().strip()==rec["transcript"].strip(),"transcript differs"
                g.get_by_role("button",name="Show in scan",exact=True).first.click();g.wait_for_timeout(300 if calm else 1900)
                lit=g.locator(".rd-run.rd-on").all_inner_texts();box=g.locator(".rd-outline.rd-on").bounding_box();view=g.locator(".rd-view").bounding_box()
                inside=box["x"]>=view["x"]-1 and box["y"]>=view["y"]-1 and box["x"]+box["width"]<=view["x"]+view["width"]+1 and box["y"]+box["height"]<=view["y"]+view["height"]+1
                rl=g.locator(".rd-run.rd-on").bounding_box();q=g.locator(".rd-quote").bounding_box();seen=rl["y"]>=q["y"]-1 and rl["y"]+rl["height"]<=q["y"]+q["height"]+1
                g.get_by_role("button",name="Full document").click();g.wait_for_timeout(1100)
                g.evaluate("()=>{window.SAID=false;new MutationObserver((_,o)=>{if(document.querySelector('.tie-said')){window.SAID=true;o.disconnect()}}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class']})}")
                g.get_by_role("button",name="Back to their line").click();g.wait_for_timeout(1600)
                both=g.evaluate("window.SAID");g.wait_for_timeout(6200);now=g.evaluate(SEE);d=differ(a,look(g));left=g.locator(".tie").count()
                for k in was:
                    if was[k]!=now[k]:bad+=1;print("DIFFERS",n,k,was[k],"->",now[k])
                if calm and d>1:bad+=1;print("DIFFERS",n,"the picture, by",round(d,2))
                ok=lit==p["words"] and inside and seen and both and not left;bad+=not ok
                print("person",n,"words lit",lit==p["words"],"| passage in view",inside,"| words in view",seen,"| tie shown",both,"| gone after",not left)
print("ok" if not bad else f"{bad} faults");sys.exit(bool(bad))
