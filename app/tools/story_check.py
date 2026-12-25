"""Does content/story.json still fit data.json? python3 tools/story_check.py
Chapters are rewritten from time to time. Exits 1 with a STALE line for each chapter title, sentence,
record or quotation that is no longer there, each caption whose years do not work, and each scan that
is missing. NEW lines are chapters or sentences with no evidence attached yet; they show as plain
text in the app and do not fail."""
import json,os,re,sys
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),".."));J=json.load(open(os.path.join(ROOT,"data.json")));S=json.load(open(os.path.join(ROOT,"content/story.json")))
R={r["id"]:r for r in J["records"]};C={c["title"]:c for c in J["chapters"]};bad=0;new=0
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
        for f in [r["image"]] if r.get("image") else []:
            if not os.path.exists(os.path.join(ROOT,"img",f)):stale(title,"| scan missing:",f)
for t in C:
    if t not in S["chapters"]:new+=1;print("NEW chapter",t)
n=sum(len(o["claims"]) for o in S["chapters"].values());print(n,"sentences in",len(S["chapters"]),"chapters,",bad,"stale,",new,"new");sys.exit(bool(bad))
