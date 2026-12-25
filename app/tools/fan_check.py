"""Fan: names, selection, group, playback and reduced motion, phone and desk. Pictures go to shots/."""
import json,sys;sys.path.insert(0,"tools")
from kit import page,sheet
P=json.load(open("data.json"))["people"]
WHO=next(p["g"]+" "+p["s"] for n,p in sorted(P.items(),key=lambda x:-int(x[0])) if int(n)<256 and p["st"]=="Confirmed" and p.get("s") and p["g"].isascii() and "(" not in p["g"])
f=[]
for size,th,red in(("phone","dark",False),("desk","light",False),("desk","dark",True)):
    with page(size,th,reduced=red) as g:
        shot=lambda n:(g.screenshot(path=f"shots/fan_{size}_{n}.png"),f.append(f"shots/fan_{size}_{n}.png"))
        g.get_by_role("button",name="Fan",exact=True).first.click();g.wait_for_timeout(7000);shot("rest"+str(red))
        i=g.locator("input").first;i.fill(WHO);g.wait_for_timeout(500);g.keyboard.press("Enter");g.wait_for_timeout(3500);shot("pick"+str(red))
        if size=='phone':g.get_by_role('button',name='Close').first.click();g.wait_for_timeout(1500)
        g.locator("button[aria-label='Play history']").first.click();g.wait_for_timeout(5000);shot("play"+str(red))
sheet(f,"shots/fan_check.png",800,3)
