"""Checks content/evidence.json against data.json and the scans. Prints one line for each fault, or ok."""
import json,os,sys
from PIL import Image
R=os.path.abspath(os.path.join(os.path.dirname(__file__),".."));bad=0
def say(*a):
    global bad;bad+=1;print("PROBLEM",*a)
D=json.load(open(R+"/data.json"));E=json.load(open(R+"/content/evidence.json"))["records"];by={r.get("id"):r for r in D["records"]}
for id,e in E.items():
    r=by.get(id)
    if not r:say(id,"is not in data.json");continue
    w,h=e["size"]
    for p in e["passages"]:
        at=id+" / "+p["id"];pics=r.get("images") or [r["image"]]
        if p["page"]>=len(pics):say(at,"has no such page");continue
        W,H=Image.open(R+"/img/"+pics[p["page"]]).size
        if abs(W/H-w/h)>.01:say(at,"was measured on a picture of another shape",(W,H),(w,h))
        for x in [v for q in p["outline"] for v in q]+p.get("frame",[]):
            if not 0<=x<=1:say(at,"has a corner outside the scan",x)
        k=p.get("link")
        for t in p["words"]+([k["quote"]] if k else []):
            if r["transcript"].count(t)!=1:say(at,"words found",r["transcript"].count(t),"times:",t)
        if k:
            if k["parent"]>>1!=k["child"]:say(at,"is not a parent and child")
            for n in(k["child"],k["parent"]):
                if n not in r["people"]:say(at,"names someone the record does not list",n)
        if not p.get("why"):say(at,"gives no support")
print("ok" if not bad else str(bad)+" faults",sum(len(e["passages"]) for e in E.values()),"passages")
sys.exit(bool(bad))
