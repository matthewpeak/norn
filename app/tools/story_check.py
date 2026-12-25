"""Do content/story.json and content/hands.json still fit data.json? python3 tools/story_check.py
Chapters are rewritten from time to time. Exits 1 with a STALE line for each chapter title, sentence,
record or quotation that is no longer there, each caption whose years do not work, and each scan that
is missing. The same for the cuts in the contents, the details put into the chapters and the
signatures: the record, the scan, its size, the sentence they stand by and the words they quote.
NEW lines are chapters or sentences with no evidence attached yet; they show as plain
text in the app and do not fail."""
import json,os,re,sys
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),".."));J=json.load(open(os.path.join(ROOT,"data.json")));S=json.load(open(os.path.join(ROOT,"content/story.json")))
R={r["id"]:r for r in J["records"]};C={c["title"]:c for c in J["chapters"]};bad=0;new=0
from PIL import Image
KINDS=("record","likely","account","open","note")
def stale(*a):
    global bad;bad+=1;print("STALE",*a)
plain=lambda t:re.sub(r"\[\d+\|(.*?)\]",r"\1",t)
flat=lambda s:s.replace("“",'"').replace("”",'"').replace("‘","'").replace("’","'")
def words(x):
    "every piece of text inside a record, a profile or a chapter"
    return x if isinstance(x,str) else "\n".join(map(words,x.values() if isinstance(x,dict) else x)) if isinstance(x,(dict,list)) else ""
def quotes(where,why,near):
    "each quotation must be in the records it is given for, or in a record or profile that why names"
    named=[R[i] for i in R if i in why]+[J["people"][n] for n in re.findall(r"(?:[Pp]rofile of|[Nn]ote on) (\d+)",why) if n in J["people"]]
    text=flat(words([near,named]))
    for q in re.findall(r"“(.*?)”",why):
        if flat(q) not in text:stale(where,"| quotation not found:",q)
files=lambda r:r.get("images") or ([r["image"]] if r.get("image") else [])
def scan(where,c,box):
    "a cut: its record, its picture, the size it was measured at, and a box that lies inside it"
    r=R.get(c.get("rec"))
    if not r:return stale(where,"| record gone:",c.get("rec"))
    f=files(r)[c.get("page",0):][:1]
    if not f or not os.path.exists(os.path.join(ROOT,"img",f[0])):return stale(where,"| scan missing:",c["rec"],"page",c.get("page",0))
    size=list(Image.open(os.path.join(ROOT,"img",f[0])).size)
    if size!=c.get("size"):stale(where,"| the scan is now",size,"and was measured at",c.get("size"))
    for k in box:
        b=c.get(k)
        if b and not(0<=b[0]<b[2]<=1 and 0<=b[1]<b[3]<=1):stale(where,"| not a box:",k,b)
def piece(where,c):
    scan(where,c,("box","tight"));quotes(where,c.get("why",""),[R.get(c.get("rec"))])
    if not c.get("why"):stale(where,"| a cut without a reason")
def extras(title,o,c,paras):
    v=o.get("cover")
    if v:
        w=title+" | contents"
        if v.get("opening") and not any(re.search(r"(?:^|\s)"+re.escape(v["opening"])+r"(?=\s|$)",p) for p in paras):stale(w,"| opening sentence gone:",v["opening"])
        for k in("cut","pair"):
            if v.get(k):piece(w,v[k])
        if v.get("words"):
            if v["rec"] not in R:stale(w,"| record gone:",v["rec"])
            quotes(w,v["why"],[R.get(v["rec"]),c["text"]])
            if flat(v["words"]) not in flat(words([R.get(v["rec"]),c["text"]])):stale(w,"| words not found:",v["words"])
    for d in o.get("details",[]):
        w=title+" | detail: "+(d.get("text") or d.get("note") or d.get("words"))[:50]
        if not any(re.search(r"(?:^|\s)"+re.escape(d["after"])+r"(?=\s|$)",p) for p in paras):stale(w,"| the sentence it follows is gone:",d["after"])
        see=[i for i,_ in d.get("see",[])]+[d[k] for k in("rec",) if d.get(k)]+([d["cut"]["rec"]] if d.get("cut") else [])
        for i in see:
            if i not in R:stale(w,"| record gone:",i)
        if d.get("text"):
            if d.get("is") not in KINDS:stale(w,"| unknown kind:",d.get("is"))
            if not see and not d.get("by"):stale(w,"| nothing shown for it")
        quotes(w,d["why"],[R.get(i) for i in see])
        if d.get("words") and flat(d["words"]) not in flat(words([R.get(i) for i in see])):stale(w,"| words not found:",d["words"])
        if d.get("cut"):piece(w,d["cut"])
    for t in [v.get("words","") if v else "",v.get("by","") if v else ""]+[d.get(k,"") for d in o.get("details",[]) for k in("text","note","by")]:
        if re.search(r"\byour?\b",t,re.I):stale(title,"| speaks to one reader:",t)
    if o.get("names"):quotes(title+" | names",o["names"]["why"],R.get(c.get("rec")))
for title,o in S["chapters"].items():
    if title not in C:stale("chapter:",title);continue
    c=C[title];paras=[plain(t) for t in c["text"]];left=list(paras)
    for s,e in o["claims"].items():
        at=[i for i,p in enumerate(paras) if re.search(r"(?:^|\s)"+re.escape(s)+r"(?=\s|$)",p)]
        if len(at)!=1:stale(title,"| sentence",("in %d places:"%len(at)) if at else "gone:",s);continue
        left[at[0]]=left[at[0]].replace(s,"",1)
        if e.get("is") not in KINDS:stale(title,"| unknown kind:",e.get("is"))
        see=[i for i,_ in e.get("see",[])]
        for i in see:
            if i not in R:stale(title,"| record gone:",i,"| for:",s)
        if e["is"]!="note" and not see and not e.get("by"):stale(title,"| nothing shown for:",s)
        quotes(title+" | "+s[:50],e["why"],[R.get(i) for i in see]+[c["text"]])
    extras(title,o,c,paras)
    for p in left:
        if p.strip():new+=1;print("NEW",title,"|",p.strip())
    pic=o.get("picture")
    if pic:
        i=pic["rec"];r=R.get(i)
        if pic["own"]!=c.get("rec"):stale(title,"| the chapter's own record changed from",pic["own"],"to",c.get("rec"))
        if not r:stale(title,"| picture record gone:",i);continue
        quotes(title+" | picture",pic["why"],r)
        y=re.search(r"\b(1[5-9]\d\d|20\d\d)\b",c.get("when") or "")
        if "{later}" in pic["caption"] and not(y and r.get("year") and r["year"]>int(y[1])):stale(title,"| {later} cannot be worked out")
        if pic.get("page") and pic["page"]>=len(files(r)):stale(title,"| no such page:",pic["page"])
        for f in files(r):
            if not os.path.exists(os.path.join(ROOT,"img",f)):stale(title,"| scan missing:",f)
for t in C:
    if t not in S["chapters"]:new+=1;print("NEW chapter",t)
H=json.load(open(os.path.join(ROOT,"content/hands.json")));signed=0
quotes("hands",H.get("why",""),[])
for h in H.get("hands",[]):
    w="signature of "+str(h["n"]);p=J["people"].get(str(h["n"]));signed+=1
    if not p:stale(w,"| person gone");continue
    scan(w,h,());quotes(w,h["why"],[R.get(h["rec"])]);l,t,a,b=h["box"];W,T=h["size"]
    if h["n"] not in (R.get(h["rec"]) or {}).get("people",[]):stale(w,"| the record is not about this person")
    if l<0 or t<0 or l+a>W or t+b>T:stale(w,"| the box leaves the scan")
    for k in h["strokes"]:
        for q in (k if isinstance(k,str) else k["p"]).split():
            x,y=map(int,q.split(","))
            if not(-8<=x<=a+8 and -8<=y<=b+8):stale(w,"| a stroke leaves the box:",q)
for f,size in S.get("sizes",{}).items():
    q=os.path.join(ROOT,"img",f)
    if not os.path.exists(q):stale("sizes | scan missing:",f)
    elif list(Image.open(q).size)!=size:stale("sizes |",f,"is now",Image.open(q).size)
more=sum(len(o.get("details",[])) for o in S["chapters"].values());print(more,"details,",sum(bool(o.get("cover")) for o in S["chapters"].values()),"openings,",signed,"signatures")
n=sum(len(o["claims"]) for o in S["chapters"].values());print(n,"sentences in",len(S["chapters"]),"chapters,",bad,"stale,",new,"new");sys.exit(bool(bad))
