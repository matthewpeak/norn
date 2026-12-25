"""Groups, Trace line and Fan: from the opening screen to someone with a story, their line, Fan and back.
Run tools/build.sh first. Prints a line for each check; pictures go to shots/."""
import json,sys;sys.path.insert(0,"tools")
from kit import page,sheet
P={int(n):p for n,p in json.load(open("data.json"))["people"].items()};f=[];bad=0
first=lambda p:p["g"].split("“")[-1].split("”")[0].split(" ")[0]
SOME=max(n for n in P if n<64 and P[n]["st"]=="Confirmed")
def ok(c,*m):
    global bad;bad+=not c;print("pass" if c else "FAIL",*m,flush=True)
for size,th,red in (("desk","dark",False),("phone","light",True)):
    with page(size,th,reduced=red) as g:
        T=lambda s:g.locator(s).first.inner_text().replace("\n"," ")
        shot=lambda n:(g.screenshot(path=f"shots/discover_{size}_{n}.png"),f.append(f"shots/discover_{size}_{n}.png"))
        lay=lambda n,ms=1600:(g.locator(f"[data-layout={n}]").click(),g.wait_for_timeout(ms))
        marked=lambda:g.locator(".pc-person.selected,.pc-person[aria-pressed=true],.pc-person[aria-current]").first.inner_text().split("\n")[0]
        scope=g.locator(".scope");b=scope.bounding_box()
        ok("Groups" in T(".scope") and b["height"]>=40 and b["width"]>=40,size,"Groups is labelled on the opening screen")
        scope.focus();g.keyboard.press("Enter");g.wait_for_timeout(500)
        ok(scope.get_attribute("aria-expanded")=="true" and T("aside h2")=="Groups","it opens the chooser from the keyboard");shot("groups")
        g.locator("aside .group",has_text="People with a story").click();g.wait_for_timeout(1500);shot("group")
        ok("People with a story" in T(".groupbar"),"the active group stays in view:",T(".groupbar"))
        tags=g.locator(".pc-person:visible")
        for n in P:
            if P[n]["st"]=="Living":tags=tags.filter(has_not_text=first(P[n]))
        tags.last.click();g.wait_for_timeout(1200);who=T("aside h2")
        ok(g.locator("aside .tale, aside .lead").count()>0,"without a search,",who,"has a story");ok(T("aside .show")=="Trace line","main action in Current:",T("aside .show"));shot("person")
        g.locator("aside .show").click();g.wait_for_timeout(1500);shot("line")
        ok(g.locator("aside").is_hidden() and T(".trace")=="All lines","the line is on a clear stage, and All lines goes back")
        before=marked();year=g.locator(".track input");g.evaluate("()=>{const i=document.querySelector('.track input');i.value=1935;i.dispatchEvent(new Event('input'));i.dispatchEvent(new Event('change'))}");g.wait_for_timeout(900)
        ok(T(".trace")=="All lines" and marked()==before,"the line stays traced when the year moves")
        lay("Fan",3500);shot("fan")
        ok("People with a story" in T(".groupbar") and T(".year")=="1935" and T(".trace")=="All lines","Fan keeps the group, the year and the line")
        lay("Current");ok(marked()==before and T(".year")=="1935" and "People with a story" in T(".groupbar"),"Current again: still",marked(),T(".year"));shot("back")
        g.locator(".trace").click();g.wait_for_timeout(500);ok(T(".trace")=="Trace line" and marked()==before,"All lines, and",before,"is still marked")
        lay("Fan",2500);ok(T(".trace")=="Trace in Current","in Fan the toolbar offers:",T(".trace"))
        g.locator(".trace").click();g.wait_for_timeout(1200);ok(g.locator(".mount").is_visible() and marked()==before and T(".trace")=="All lines","Trace in Current traces",marked())
        g.get_by_role("button",name="Show everyone").click();g.wait_for_timeout(500);ok(g.locator(".groupbar").is_hidden(),"one press shows everyone")
        lay("Fan",800);g.evaluate(f"location.hash='person={SOME}'");g.wait_for_timeout(900);ok(T("aside .show")=="Trace in Current","main action in Fan:",T("aside .show"));g.locator("aside .close").click()
        g.get_by_role("button",name="Records",exact=True).click();g.wait_for_timeout(900);g.evaluate(f"location.hash='person={SOME}'");g.wait_for_timeout(200)
        ok(T("aside .show")=="Show in tree","main action in Records:",T("aside .show"))
sheet(f,"shots/discover_check.png",700,6);print("FAILED",bad) if bad else print("All passed")
