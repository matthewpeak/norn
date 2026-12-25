"""Browser kit. Run tools/build.sh first, then:
  import sys; sys.path.insert(0,"tools"); from kit import page, sheet
  with page("phone") as g: g.wait_for_timeout(3000); g.screenshot(path="shots/a.png")
Sizes: phone 390x844 touch, tablet 820x1180 touch, desk 1440x900. theme="light", reduced=True, hash="#records".
Script errors, console errors, failed and outside requests are printed as PROBLEM lines.
The machine has two cores and no graphics chip, so page() waits its turn (two pages at once for the whole team).
Frame rates here mean nothing; compare work per frame instead."""
import contextlib,fcntl,functools,http.server,os,threading,time
from playwright.sync_api import sync_playwright
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),".."))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a):pass
    def end_headers(s):
        s.send_header("Content-Security-Policy","default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:");super().end_headers()
@contextlib.contextmanager
def turn():
    fs=[open(os.environ.get("KIT_SLOT","/tmp/family-tree-slot-")+str(i),"w") for i in(0,1)]
    while True:
        for f in fs:
            try:fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except OSError:continue
            try:yield
            finally:fcntl.flock(f,fcntl.LOCK_UN)
            return
        time.sleep(.5)
SIZE={"phone":(390,844,2,True),"tablet":(820,1180,1,True),"desk":(1440,900,1,False)}
@contextlib.contextmanager
def page(size="desk",theme="dark",hash="",reduced=False,folder=None,init=None,start="Braid"):
    w,h,dpr,touch=SIZE[size] if isinstance(size,str) else size
    s=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Q,directory=folder or os.path.join(ROOT,"dist")));threading.Thread(target=s.serve_forever,daemon=True).start()
    with turn(),sync_playwright() as p:
        b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--disable-background-networking"])
        try:
            g=b.new_context(viewport={"width":w,"height":h},device_scale_factor=dpr,has_touch=touch,is_mobile=touch,reduced_motion="reduce" if reduced else "no-preference").new_page()
            say=lambda *a:print("PROBLEM",*a)
            g.on("pageerror",lambda e:say("error",e));g.on("console",lambda m:m.type in("error","warning") and "ReadPixels" not in m.text and say("console",m.text[:300]))
            g.on("requestfailed",lambda r:say("failed",r.url));g.on("request",lambda r:"127.0.0.1" not in r.url and not r.url.startswith(("data:","blob:")) and say("outside",r.url))
            # The app starts in the Fan. start is "Braid", "Lifetimes" or "Fan"; None gives what a visitor gets.
            start={"Braid":"Current"}.get(start,start) # its name inside the app
            if start:g.add_init_script("try{sessionStorage.getItem('family-tree-layout')||sessionStorage.setItem('family-tree-layout','%s')}catch{}"%start)
            if init:g.add_init_script(init)
            g.goto(f"http://127.0.0.1:{s.server_port}/index.html{hash}");g.wait_for_timeout(1500)
            if theme=="light":
                g.get_by_role("button",name="View settings").first.click();g.wait_for_timeout(400);g.locator("input.light").check();g.wait_for_timeout(300);g.keyboard.press("Escape");g.wait_for_timeout(300)
            yield g
        finally:b.close();s.shutdown()
def sheet(files,out,height=844,cols=6):
    "puts pictures side by side"
    from PIL import Image
    im=[Image.open(f).convert("RGB") for f in files];im=[i.resize((int(i.width*height/i.height),height)) for i in im];w=max(i.width for i in im);r=(len(im)+cols-1)//cols
    c=Image.new("RGB",(w*min(cols,len(im)),height*r));[c.paste(i,(k%cols*w,k//cols*height)) for k,i in enumerate(im)];c.save(out)
