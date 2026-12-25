// Draws the whole family as one river of silk, from the plan in whole.js. A cord turns about its own
// middle, slowly and without end, and every thread in it goes along, so the light runs down the cords
// toward the start as it does on a rope that is being twisted. The people stand still: only what lies
// around their place turns.
//
// The page works out where each thread lies in each cord, once. The chip does the rest for every
// point of every fiber: see place below.
//
// On the way to one person and back, dive.js, every thread also has a place in the braid. The chip
// brings it there: see "the dive" below.
import { tones as lineTones } from "../settings.js"
import { PATH, SPAN } from "./dive.js"
import { weaving } from "./silk-shaders.js"

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const noise = (i) => {
  const a = Math.sin(i * 127.1 + 311.7) * 43758.5453
  return a - Math.floor(a)
}
const linear = (hex) =>
  [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
const CORD = 5, // texels about each cord
  PART = 3 // texels about each thread in a cord

const head = `
  precision highp float;
  precision highp sampler2D;
  uniform sampler2D cords,parts,moods;
  uniform vec2 res,page;
  uniform vec3 look;
  uniform float pixel,tick,day,scale,alive,turned1,shaded,going,dive,hushed;
  uniform vec4 pulse;
  uniform vec3 tone[12];
  uniform vec3 ink[12];
  const float PI=3.14159265;`
// s runs along a cord from the person at its far end, 0, to their child, 1.
const place = `
  vec4 cordAt(float i,int k){return texelFetch(cords,ivec2(k,int(i)),0);}
  vec4 partAt(float i,int k){int n=int(i);return texelFetch(parts,ivec2((n%512)*${PART}+k,n/512),0);}
  vec2 turned(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(p.x*c-p.y*s,p.x*s+p.y*c);}
  // How bright a thread is in a cord, and how dark the cord. A thread has the light it comes from and the
  // one it goes to, and the last generation in which it belongs to the group; a cord the same for its year.
  // Along a cord the dark of a year passes into that of the next one, so it has no edge.
  vec2 moodOf(float thread,float at,float s){
    vec4 last=cordAt(at,4),then=cordAt(cordAt(at,2).x,4);
    vec4 m=texelFetch(moods,ivec2(int(thread),0),0);
    // Beyond the last of a group its light goes out over some 60 pixels, and not at a cut.
    float past=last.w-m.z,span1=max(cordAt(at,3).z*look.z,1.);
    float within=past<.5?1.:past<1.5?smoothstep(1.-min(1.,64./span1),1.,s):0.;
    float lit=mix(m.x,m.y,turned1)*within;
    return vec2(lit,mix(mix(last.y,last.z,shaded),mix(then.y,then.z,shaded),smoothstep(.1,1.,s)));
  }
  // Closer in most of the silk is outside the page. It is left alone.
  bool outside(float i){
    vec4 a=cordAt(i,0)*look.z+look.xyxy;
    float air=60.+30.*look.z;
    return max(a.x,a.z)<-air||min(a.x,a.z)>page.x+air||max(a.y,a.w)<-air||min(a.y,a.w)>page.y+air;
  }
  struct Cord{vec2 from,to,side;float r,rTo,after,turn,start,next,seed,across,len,rest;};
  Cord cord(float i){
    vec4 a=cordAt(i,0),b=cordAt(i,1),c=cordAt(i,2),d=cordAt(i,3);
    return Cord(a.xy,a.zw,b.xy,b.z,b.w,c.x,c.y,c.z,c.w,d.x,d.y,d.z,d.w);
  }
  // The middle of a cord. It leaves and arrives level, sways between its two people, and winds itself
  // into the child's cord as it gets there.
  vec3 middle(Cord c,float s,out vec2 dir){
    vec2 d=c.to-c.from,lead=c.across>.5?vec2(d.x,0.):vec2(0.,d.y);
    float q=1.-s,h=.5;
    vec2 p=c.from*(q*q*q+3.*q*q*s)+c.to*(s*s*s+3.*q*s*s)+lead*h*(3.*q*q*s-3.*q*s*s);
    dir=normalize(6.*q*s*(1.-2.*h*0.)*d+lead*h*(3.*q*q-12.*q*s+3.*s*s)+1e-5);
    vec2 across=vec2(-dir.y,dir.x)*(c.across>.5?1.:-1.);
    float free=sin(PI*s);
    float wave=free*free*(sin(s*(4.+c.len*.012)-tick*.42+c.seed*2.4)+.6*sin(s*(7.+c.len*.02)-tick*.61+c.seed*5.1));
    p+=across*wave*(.7+.014*c.len)*scale*alive;
    float near=smoothstep(.35,1.,s);
    vec2 o=turned(c.side,c.next+tick*.3*alive+(s-1.)*2.4)*near;
    return vec3(p+across*o.x,o.y);
  }
  // Where a fiber is, and which way its silk faces there.
  // ab: the thread's place in the cord at both ends. nn: which way it faced where it comes from, how thick
  // a thread was there, and how well that link is known. It takes these over and changes on the way.
  void fiber(Cord c,vec4 ab,vec4 nn,vec2 own,float s,out vec3 p,out vec3 n,out vec2 dir){
    vec3 m=middle(c,s,dir);
    vec2 across=vec2(-dir.y,dir.x)*(c.across>.5?1.:-1.);
    // The one cord that all lines end in grows narrower, and closes where the start of the tree is.
    float knit=smoothstep(0.,.55,s),r=c.r*(c.rest<.5?(1.-.45*smoothstep(.55,1.,s))*(1.-.75*smoothstep(.93,1.,s)):1.);
    float a=c.start+c.turn*s+tick*.3*alive;
    vec2 q=turned(mix(ab.xy,ab.zw,knit)*r+own*scale,a);
    vec2 f=turned(mix(nn.xy,ab.zw*1.05,knit)+own*.35,a);
    p=vec3(m.xy+across*q.x,m.z+q.y);
    n=normalize(vec3(across*f.x,f.y)+vec3(0.,0.,1e-4));
  }
  vec4 onPage(vec3 p){
    vec2 q=p.xy/page*2.-1.;
    return vec4(q.x,-q.y,clamp(-p.z/240.,-.98,.98),1.);
  }`
// On the dive whoever is not of the chosen line makes way like a curtain. The course of that line is
// known all along it; a place d beside it goes to where the opening, R wide there, pushes it. So those
// next to it go first and farthest, and all of them keep their order. It opens at the chosen person first.
const curtain = `
  uniform sampler2D ways;
  uniform float path[${PATH}];
  uniform vec4 opening; // where path begins, steps to a pixel, the chosen person's place on the page, 1 for a page that stands upright
  vec4 wayAt(float i,int k){int n=int(i);return texelFetch(ways,ivec2((n%512)*2+k,n/512),0);}
  vec2 parted(vec3 p,float side){
    vec2 q=p.xy*look.z+look.xy;
    if(going<.5)return q;
    bool up=opening.w>.5;
    float u=up?p.y:p.x,x=clamp((u-opening.x)*opening.y,0.,${PATH - 1}.-.001);
    int i=int(x);
    float line=mix(path[i],path[i+1],x-float(i))*look.z+(up?look.x:look.y),v=up?q.x:q.y,
      far=max(0.,side*(v-line)),room=max(0.,(side>0.?(up?page.x:page.y)-line:line)+110.),
      off=((up?q.y:q.x)-opening.z)/(up?page.y:page.x),
      lag=.2*min(1.,sqrt(off*off+.05)-.22),
      R=room*smoothstep(0.,1.,(dive-.13-lag)/.78);
    v+=side*(pow(pow(far,1.7)+pow(R,1.7),1./1.7)-far);
    return up?vec2(v,q.y):vec2(q.x,v);
  }`
const light = `
  const vec3 HALF=vec3(-.179,-.264,.948);
  vec3 sheen(vec3 n,vec3 t){
    float h=max(dot(n,HALF),0.),th=dot(t,HALF);
    return vec3(pow(h,3.),pow(h,16.)*pow(sqrt(max(0.,1.-th*th)),24.),max(n.z,0.));
  }`
// The dark body of a thread, which hides what lies behind it.
const body = [
  head +
    place +
    curtain +
    `
  attribute float part;
  varying vec4 c;
  void main(){
    vec4 k=partAt(part,2);
    if((look.z>1.2&&outside(k.x))||(going>.5&&(wayAt(part,0).x>.5||dive>1.2))){gl_Position=vec4(2.,2.,2.,1.);return;}
    Cord o=cord(k.x);
    float s=position.x;
    vec2 mood=moodOf(k.w,k.x,s);
    vec3 p,n;vec2 dir;
    fiber(o,partAt(part,0),partAt(part,1),vec2(0.),s,p,n,dir);
    float wide=scale*mix(partAt(part,1).z,o.rTo,s)*1.02*(cordAt(k.x,4).x<.5?mix(1.,.4,smoothstep(0.,.2,s)):1.);
    float tip=k.y<0.?smoothstep(0.,.5,s):1.;
    wide=max(wide,.35/(pixel*look.z));
    p.xy+=vec2(-dir.y,dir.x)*position.y*wide*tip;
    int f=int(abs(k.y)-1.+.01)*3;
    float up=.35+.65*max(n.z,0.);
    // On paper silk that is not meant keeps a pale color of its own instead of growing dark.
    float there=mix(mix(.12,1.,mood.x),.2,hushed)*(1.-.9*mood.y);
    c=day<.5?vec4(tone[f]*.085*up*there,1.):vec4(mix(vec3(.93,.92,.89),mix(ink[f]*ink[f]*.8,ink[f],up),there),1.);
    gl_Position=onPage(vec3(parted(p,wayAt(part,1).x),p.z-1.5));
  }`,
  `precision highp float;varying vec4 c;void main(){gl_FragColor=c;}`,
]
const fibers = [
  head +
    place +
    curtain +
    light +
    `
  attribute float part;
  attribute vec4 own,feel;
  varying vec4 c;
  varying vec2 rod;
  varying vec3 dash;
  void main(){
    vec4 k=partAt(part,2);
    if((look.z>1.2&&outside(k.x))||(going>.5&&(wayAt(part,0).x>.5||dive>1.2))){gl_Position=vec4(2.,2.,2.,1.);return;}
    vec4 ab=partAt(part,0),nn=partAt(part,1);
    Cord o=cord(k.x);
    float s=position.x,h=(s<.98?1.:-1.)*.02;
    vec3 p,n,p2,n2;vec2 dir,dir2;
    vec2 mine=own.xy*mix(nn.z,o.rTo,s),mood=moodOf(k.w,k.x,s);
    fiber(o,ab,nn,mine,s,p,n,dir);
    fiber(o,ab,nn,mine,s+h,p2,n2,dir2);
    vec3 t=normalize((p2-p)*sign(h)+1e-5);
    vec3 l=sheen(n,t);
    int f=int(abs(k.y)-1.+.01)*3;
    float hue=clamp(.5+.36*k.z+.6*(feel.x-.5),0.,1.),run=o.rest+(1.-s)*o.len; // how far it is to the start
    float travel=pow(.5+.5*sin(run*.018+tick*.55+feel.y*6.28+k.z*3.),14.);
    vec3 a=mix(tone[f],tone[f+1],hue),pale=tone[f+2],lit;
    float sure=cordAt(k.x,4).x,cover1;
    if(day<.5){
      lit=a*own.z*(.16+1.15*l.x)*(.25+.75*l.z);
      lit+=mix(a,pale,.62)*l.y*(.35+1.7*own.z);
      lit+=mix(a,pale,.5)*travel*own.z*.8*l.z;
      cover1=.55;
    }else{
      vec3 dye=mix(ink[f],ink[f+1],hue);
      dye=mix(dye*dye*.6,dye,clamp(.2+.8*l.x,0.,1.));
      float shine=clamp(l.y*(.5+own.z)+.25*travel*l.z,0.,.9);
      lit=mix(dye,mix(ink[f+2],vec3(1.),.55),shine);
      cover1=.85;lit*=cover1;
    }
    // How well the link is known: whole silk, less of it, or a breath.
    #define FIRM(x) ((x)>2.5?1.:(x)>1.5?.86:(x)>.5?.6:.3)
    float known=mix(FIRM(nn.w),FIRM(sure),smoothstep(0.,.35,s));
    // Some fibers go on only where the cord is not yet crowded, and end softly where it is.
    float stays=feel.w<.5?1.:1.-smoothstep(.1,.6,s);
    float tip=k.y<0.?smoothstep(feel.z*.35,.35+feel.z*.4,s):1.;
    float there=mix(mix(day<.5?.045:.10,1.,mood.x),day<.5?.15:.3,hushed)*(1.-.94*mood.y);
    c=vec4(lit,cover1)*known*stays*tip*there;
    float wide=own.w*.5*pixel*pow(look.z,.8)*mix(1.,1.25,mix(nn.z,o.rTo,s)-1.),real=max(wide,.5);
    c*=wide/real;
    float way=wayAt(part,1).x;
    vec2 here=parted(p,way),on1=going>.5?(parted(p2,way)-here)*sign(h):t.xy,side=normalize(vec2(-on1.y,on1.x)+1e-6);
    float out1=real+.5;
    rod=vec2(position.y*out1,real);
    dash=vec3(run,feel.y*50.,sure<.5?1.:0.);
    vec4 q=onPage(vec3(here,p.z));
    gl_Position=q+vec4(side*vec2(1.,-1.)*position.y*out1*2./res,-.002,0.);
  }`,
  `precision highp float;
  varying vec4 c;varying vec2 rod;varying vec3 dash;
  void main(){
    float k=clamp(rod.y+.5-abs(rod.x),0.,1.);
    if(dash.z>.5)k*=smoothstep(.0,.4,sin(dash.x*.16+dash.y)+.4*sin(dash.x*.07+dash.y));
    gl_FragColor=c*k;
  }`,
]
// ---------- the dive
// The threads that lie in the braid. Each has its place in its cord, as above, and one on its ribbon,
// worked out with the braid's own numbers and its own words, weaving in silk-shaders.js. Between the
// two it goes in its own time, the near end of a thread before the far one, so the cord comes undone from
// the chosen person outward.
const lying = `
  uniform sampler2D ways,lanes,facts;
  uniform float deepest,fine,steps,wide1,near1;
  uniform vec3 there1;
  uniform vec4 opening;
  vec4 wayAt(float i,int k){int n=int(i);return texelFetch(ways,ivec2((n%512)*2+k,n/512),0);}
  vec4 factAt(float row,int k){return texelFetch(facts,ivec2(k,int(row)),0);}
  vec4 lane4(float x,int k,float row){
    int i=int(floor(x)),w=int(wide1);
    float m=x-float(i);
    vec4 a=texelFetch(lanes,ivec2(i*w+k,int(row)),0);
    return m<.0001?a:mix(a,texelFetch(lanes,ivec2(min(i+1,int(steps)-1)*w+k,int(row)),0),m);
  }
  Spine ribbon(float row,float t){
    float x=clamp(t,0.,1.)*(steps-1.);
    vec4 a=lane4(x,0,row),b=lane4(x,1,row),c=lane4(x,2,row),d=lane4(x,3,row),g=lane4(x,4,row);
    a.zw=normalize(a.zw+1e-5);
    stirred(a,b,c.x,g,factAt(row,0).z,alive,d.y);
    return Spine(vec3(a.xy,b.x),a.zw,b.y,b.z,b.w,c.x,c.y,c.z,d.x,d.y);
  }
  float come(float late){float k=clamp((dive-late)/${SPAN},0.,1.);return k*k*(3.-2.*k);}
  vec3 brought(vec3 p){return vec3(p.xy*there1.z+there1.xy,p.z);}
  // What leads on beyond the braid runs out over the edge of the page, always faster, and draws together
  // behind the ribbon it comes from.
  vec3 beyond(vec3 end,vec2 at,vec2 tip,float e){
    vec2 d=(at-tip)*there1.z*look.z;
    if(opening.w>.5)d=d.yx;
    d*=vec2(1.+4.*e*e,(1.-.6*e)*smoothstep(0.,150.,abs(d.x)));
    return end+vec3(opening.w>.5?d.yx:d,0.);
  }
  // Where the braid ends and a thread leads on, both sides of that place change in the same way: how much
  // of the braid's silk there is. tip: s along the last thread that lies in the braid, or 1 elsewhere.
  float taken(float e,float tip){return smoothstep(.3,.9,e)*mix(smoothstep(0.,.45,tip),1.,smoothstep(.4,.8,e));}
  // Light runs from the chosen person to the start.
  float beat(float run){float x=(run-pulse.x)/pulse.y;return pulse.z*exp(-x*x)*(x<0.?1.:exp(-x*.4));}`
const silken = `
  vec4 glossy(vec3 n,vec3 t){
    float back=step(n.z,0.);
    n*=1.-2.*back;
    float h=max(dot(n,HALF),0.),th=dot(t,HALF);
    return vec4(pow(h,9.),pow(h,60.)*pow(sqrt(max(0.,1.-th*th)),30.),pow(1.-n.z,2.),back);
  }`
const lyingBody = [
  head + place + weaving + lying + light + silken + `
  attribute float part;
  varying vec4 c;
  void main(){
    vec4 k=partAt(part,2),w0=wayAt(part,0),w1=wayAt(part,1);
    Cord o=cord(k.x);
    float s=position.x,y=position.y,e=come(mix(w1.w,w1.z,1.-s)),kin=factAt(w0.y,0).x*1.9;
    vec2 mood=moodOf(k.w,k.x,s);
    vec3 p,n;vec2 dir;
    fiber(o,partAt(part,0),partAt(part,1),vec2(0.),s,p,n,dir);
    float wide=scale*mix(partAt(part,1).z,o.rTo,s)*1.02*(cordAt(k.x,4).x<.5?mix(1.,.4,smoothstep(0.,.2,s)):1.);
    wide=max(wide*(k.y<0.?smoothstep(0.,.5,s):1.),.35/(pixel*look.z));
    vec2 half1=vec2(-dir.y,dir.x)*wide*look.z;
    bool on1=w0.x<1.5;
    Spine q=ribbon(w0.y,on1?mix(w1.x,w1.y,s):1.);
    Point b=on(q,w0.z+y*w0.w,0.,kin),far=on(q,w0.z+w0.w,0.,kin);
    vec3 a=vec3(p.xy*look.z+look.xy,p.z),z=b.p;
    float gone=on1?1.:1.-smoothstep(.2,.55,e);
    vec3 m1=on(q,w0.z,0.,kin).p;
    if(!on1){z=beyond(m1,p.xy,w1.xy,e);half1*=gone;}
    else if(w0.x>1.1&&k.y>0.)z=mix(m1,z,mix(smoothstep(0.,.4,s),1.,smoothstep(.4,.8,e)));
    // Both ways round are the same silk, and it takes the shorter.
    a.xy+=half1*y*(dot(half1,far.p.xy-q.p.xy)<0.?-1.:1.);
    int f=int(abs(k.y)-1.+.01)*3;
    float up=.35+.65*max(n.z,0.);
    vec4 m=factAt(w0.y,1);
    vec4 g=glossy(b.n,vec3(q.t,0.));
    float bright=mix(max(mood.x,hushed),mix(m.x,m.y,smoothstep(0.,.3,1.-s)),e),dim=mix(mood.y,mix(m.z,m.w,smoothstep(0.,.3,1.-s)),e);
    vec3 x,w;
    if(day<.5){
      x=tone[f]*.085*up*mix(.12,1.,bright)*(1.-.9*dim);
      w=mix(tone[f],tone[f+1],.35+.25*k.z)*(.05+.17*g.x+.24*g.z)*mix(1.,.55,g.w)*mix(.12,1.,bright)*(1.-.93*dim);
      x+=tone[f+2]*.12*beat(o.rest+(1.-s)*o.len);
    }else{
      vec3 paper=vec3(.93,.92,.89);
      x=mix(paper,mix(ink[f]*ink[f]*.8,ink[f],up),mix(.12,1.,bright)*(1.-.9*dim));
      w=mix(ink[f],ink[f+1],.45+.4*k.z);
      w=mix(w*w*.75,w,smoothstep(0.,.8,g.x+.35*g.z));
      w=mix(paper,mix(w,vec3(1.),.3*g.x*(1.-g.w)+.3*g.y),.8*mix(.16,1.,bright)*(1.-.86*dim));
    }
    // The film between the fibers ends before they do.
    float film=gone*(1.-smoothstep(0.,.75,e)*smoothstep(.05,.6,q.end));
    x=mix(x,w,on1?e:0.);
    c=vec4(day<.5?x*film:mix(vec3(.947,.939,.913),x,film),1.);
    if(gone<.02){gl_Position=vec4(2.,2.,2.,1.);return;}
    vec3 r=mix(a,brought(z),e);
    gl_Position=onPage(vec3(r.xy,r.z-1.5));
  }`,
  body[1],
]
// The fibers a thread has in the far picture. Those of the braid take over from them as it widens.
const lyingFibers = [
  head + place + weaving + lying + light + `
  attribute float part;
  attribute vec4 own,feel;
  varying vec4 c;
  varying vec2 rod;
  varying vec3 dash;
  void main(){
    vec4 k=partAt(part,2),ab=partAt(part,0),nn=partAt(part,1),w0=wayAt(part,0),w1=wayAt(part,1);
    Cord o=cord(k.x);
    float s=position.x,h=(s<.98?1.:-1.)*.02,e=come(mix(w1.w,w1.z,1.-s)),e2=come(mix(w1.w,w1.z,1.-s-h)),kin=factAt(w0.y,0).x*1.9;
    vec2 mine=own.xy*mix(nn.z,o.rTo,s),mood=moodOf(k.w,k.x,s);
    vec3 p,n,p2,n2;vec2 dir,dir2;
    fiber(o,ab,nn,mine,s,p,n,dir);
    fiber(o,ab,nn,mine,s+h,p2,n2,dir2);
    bool on1=w0.x<1.5;
    float u=w0.z+own.x*w0.w;
    Point b,b2;
    if(on1){b=on(ribbon(w0.y,mix(w1.x,w1.y,s)),u,0.,kin);b2=on(ribbon(w0.y,mix(w1.x,w1.y,s+h)),u,0.,kin);}
    else{Spine q=ribbon(w0.y,1.);b=on(q,u,0.,kin);b2=b;b.p=beyond(b.p,p.xy,w1.xy,e);b2.p=beyond(b2.p,p2.xy,w1.xy,e2);}
    vec3 r=mix(vec3(p.xy*look.z+look.xy,p.z),brought(b.p),e),r2=mix(vec3(p2.xy*look.z+look.xy,p2.z),brought(b2.p),e2);
    vec3 t=normalize((r2-r)*sign(h)+1e-5);
    n=normalize(mix(n,b.n,e)+1e-4);
    vec3 l=sheen(n,t);
    int f=int(abs(k.y)-1.+.01)*3;
    float hue=clamp(.5+.36*k.z+.6*(feel.x-.5),0.,1.),run=o.rest+(1.-s)*o.len;
    float travel=pow(.5+.5*sin(run*.018+tick*.55+feel.y*6.28+k.z*3.),14.);
    vec3 a=mix(tone[f],tone[f+1],hue),pale=tone[f+2],lit;
    float sure=cordAt(k.x,4).x,cover1,hit=beat(run);
    if(day<.5){
      lit=a*own.z*(.16+1.15*l.x)*(.25+.75*l.z);
      lit+=mix(a,pale,.62)*l.y*(.35+1.7*own.z);
      lit+=mix(a,pale,.5)*travel*own.z*.8*l.z;
      lit+=mix(a,vec3(1.),.6)*hit*own.z;
      cover1=.55;
    }else{
      vec3 dye=mix(ink[f],ink[f+1],hue);
      dye=mix(dye*dye*.6,dye,clamp(.2+.8*l.x,0.,1.));
      float shine=clamp(l.y*(.5+own.z)+.25*travel*l.z+.7*hit,0.,.95);
      lit=mix(dye,mix(ink[f+2],vec3(1.),.55),shine);
      cover1=.85;lit*=cover1;
    }
    #define FIRM(x) ((x)>2.5?1.:(x)>1.5?.86:(x)>.5?.6:.3)
    float known=mix(FIRM(nn.w),FIRM(sure),smoothstep(0.,.35,s));
    float stays=feel.w<.5?1.:1.-smoothstep(.1,.6,s);
    float tip=k.y<0.?smoothstep(feel.z*.35,.35+feel.z*.4,s):1.;
    float there=mix(day<.5?.045:.10,1.,max(mood.x,hushed))*(1.-.94*mood.y);
    float gone=1.-taken(e,on1?(w0.x>1.1&&k.y>0.?s:1.):0.);
    // The farther beyond, the sooner it is gone.
    if(!on1)gone*=1.-smoothstep(.3,.66,e)*smoothstep(0.,90.,distance(p.xy,w1.xy)*there1.z*look.z);
    c=vec4(lit,cover1)*known*stays*tip*there*gone;
    float wide=own.w*.5*pixel*pow(look.z,.8)*mix(1.,1.25,mix(nn.z,o.rTo,s)-1.),real=max(wide,.5);
    c*=wide/real;
    vec2 side=normalize(vec2(-t.y,t.x)+1e-6);
    float out1=gone>.01?real+.5:0.;
    rod=vec2(position.y*out1,real);
    dash=vec3(run,feel.y*50.,sure<.5?1.:0.);
    gl_Position=onPage(r)+vec4(side*vec2(1.,-1.)*position.y*out1*2./res,-.002,0.);
  }`,
  fibers[1],
]
// The fibers of the braid, all of them, lying in their thread at first. Their light and their little
// ripples are those of silk-shaders.js, so where they arrive nothing is left to change.
const weft = [
  head + place + weaving + lying + light + silken + `
  attribute vec2 who;
  attribute vec4 own,feel;
  varying vec4 c;
  varying vec2 rod;
  varying vec3 dash;
  uniform float most;
  float nearness(float z){return clamp(.5+z/deepest*.5,.004,1.);}
  void main(){
    float part=who.x,s=position.x,h=(s<.99?1.:-1.)/(steps-1.);
    vec4 k=partAt(part,2),ab=partAt(part,0),nn=partAt(part,1),w0=wayAt(part,0),w1=wayAt(part,1);
    float row=w0.y,e=come(mix(w1.w,w1.z,1.-s)),e2=come(mix(w1.w,w1.z,1.-s-h));
    if(e<.004&&e2<.004){gl_Position=vec4(2.,2.,2.,1.);return;}
    Cord o=cord(k.x);
    vec4 f0=factAt(row,0),m0=factAt(row,1),led=factAt(row,2),known=factAt(row,3);
    float kin=f0.x*1.9;
    vec2 mine=vec2((own.x-w0.z)/w0.w*.95,own.y*.5)*mix(nn.z,o.rTo,s);
    vec3 p,n,p2,n2;vec2 dir,dir2;
    fiber(o,ab,nn,mine,s,p,n,dir);
    fiber(o,ab,nn,mine,s+h,p2,n2,dir2);
    Spine q=ribbon(row,mix(w1.x,w1.y,s)),q2=ribbon(row,mix(w1.x,w1.y,s+h));
    float quiet=(1.-.75*q.calm)*feel.z;
    #define wander(r) (.12*sin((r)*.0137*(1.+feel.w)+feel.x+tick*.29*alive)+.075*sin((r)*.034+feel.y+tick*.83*alive))*quiet
    float u=(own.x+wander(q.run))*(1.+q.fray*(.5+1.5*feel.w))+q.fray*q.fray*sin(feel.y)*1.5,u2=(own.x+wander(q2.run))*(1.+q2.fray*(.5+1.5*feel.w))+q2.fray*q2.fray*sin(feel.y)*1.5;
    Point a=on(q,u,own.y,kin),b=on(q2,u2,own.y,kin);
    vec3 r=mix(vec3(p.xy*look.z+look.xy,p.z),brought(a.p),e),r2=mix(vec3(p2.xy*look.z+look.xy,p2.z),brought(b.p),e2);
    // Light falls on the braid's silk as it lies in its own picture.
    vec3 t=normalize(mix(normalize((r2-r)*sign(h)+1e-5),normalize((a.p-b.p)*-sign(h)+1e-5),e));
    n=normalize(mix(n,a.n,e)+1e-4);
    float from1=1.-s,mixed=smoothstep(0.,.34,from1);
    vec3 m=mix(led.xyz,known.xyz,mixed);
    vec2 glow=mix(m0.xz,m0.yw,smoothstep(0.,.3,from1));
    vec4 s4=glossy(n,t)*vec4(1.,m.z,1.,1.);
    int f=int(f0.x+.5)*3;
    float hue=clamp(.5+.38*f0.y+.55*(feel.w-.5)+.18*sin(q.run*.006+feel.x),0.,1.);
    float travel=pow(.5+.5*sin(q.run*.011+feel.x*.25+tick*.47),18.)*m.z;
    float spark=pow(.5+.5*sin(q.run*.019*(1.+.3*feel.w)+feel.y*3.+tick*.17),30.)*m.z;
    float b1=own.z,cover1;
    vec3 lit;
    if(day<.5){
      vec3 body1=mix(tone[f],tone[f+1],hue),pale=tone[f+2];
      lit=body1*b1*(.24+.9*s4.x+.95*s4.z)*mix(1.,.55,s4.w);
      lit+=mix(body1,pale,.6)*s4.y*(.08+2.1*b1*b1+.6*b1)*1.5;
      lit+=mix(body1,pale,.5)*b1*(.5*travel+1.1*spark*s4.x);
      lit*=mix(.03,1.,glow.x)*(1.-.94*glow.y);
      cover1=.62*mix(.35,1.,glow.x)*(1.-.6*glow.y);
    }else{
      vec3 dye=mix(ink[f],ink[f+1],clamp(hue*1.1-.05,0.,1.));
      dye=mix(dye*dye*.55,dye,clamp(.15+.9*feel.w+.5*s4.x,0.,1.));
      float shine=clamp(s4.y*(.35+1.2*b1)+.2*s4.x*(1.-s4.w)*step(.5,feel.w)+.35*travel*b1,0.,.92);
      cover1=.8*mix(.10,1.,glow.x)*(1.-.85*glow.y);
      lit=mix(dye,mix(ink[f+2],vec3(1.),.6),shine)*cover1;
    }
    float ends=fract(feel.y*1.7),stop=.4+.6*ends*ends*ends;
    c=vec4(lit,cover1)*(1.-smoothstep(stop-.38,stop,q.end*e))*smoothstep(-.03,.03,m.x-feel.w)*smoothstep(0.,.55,e)*(w0.x>1.1?mix(smoothstep(0.,.45,s),1.,smoothstep(.4,.8,e)):1.);
    float thick=2.*scale*mix(nn.z,o.rTo,s)*look.z/w0.w,over=mix(thick,q.w*there1.z,e); // how wide the lane is by now
    float wide=own.w*fine*.5*(.62+.5*clamp(q.w/24.,0.,1.3))*pixel*pow(there1.z,.7)*(1.+.7*(nearness(a.p.z)-.5));
    float real=max(wide,.5);
    c*=wide/real;
    float kept=smoothstep(-6.,0.,3.2*(over*pixel+3.)-(1.-who.y)*m.x*most);
    c*=kept;
    float out1=kept>0.?real+.5:0.;
    vec2 side=normalize(vec2(-t.y,t.x)+1e-6);
    rod=vec2(position.y*out1,real);
    dash=vec3(q.run,feel.x,m.y);
    gl_Position=onPage(r)+vec4(side*vec2(1.,-1.)*position.y*out1*2./res,-.002,0.);
  }`,
  `precision highp float;
  varying vec4 c;varying vec2 rod;varying vec3 dash;
  void main(){
    float d=abs(rod.x),k=clamp(rod.y+.5-d,0.,1.),r=d/(rod.y+.5);
    if(dash.z>0.)k*=mix(1.,smoothstep(.0,.35,sin(dash.x*.055+dash.y*7.)+.55*sin(dash.x*.021+dash.y*13.)),dash.z);
    vec4 o=c*k;
    o.rgb*=1.15-.6*r*r;
    gl_FragColor=o;
  }`,
]
const full = `varying vec2 at;void main(){at=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`
const small = `
  precision highp float;varying vec2 at;uniform sampler2D from;uniform vec2 texel;uniform float amount;
  vec3 near(float x,float y){return textureLod(from,at+texel*vec2(x,y),0.).rgb;}`
const down = [full, small + `void main(){gl_FragColor=vec4((near(1.,1.)+near(-1.,1.)+near(1.,-1.)+near(-1.,-1.))*.25,1.);}`]
const up = [full, small + `void main(){vec3 c=near(2.,0.)+near(-2.,0.)+near(0.,2.)+near(0.,-2.)+2.*(near(1.,1.)+near(-1.,-1.)+near(1.,-1.)+near(-1.,1.));gl_FragColor=vec4(c/12.*amount,1.);}`]
const last = [
  full,
  `precision highp float;varying vec2 at;uniform sampler2D plate,bloom;uniform vec3 ground[2];uniform float day,pixel,dawn,shine,edge,near1;uniform vec2 res;
  float grain(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
  vec3 screen(vec3 c){return mix(12.92*c,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));}
  void main(){
    vec4 s=textureLod(plate,at,0.)*dawn;vec3 c;
    if(day<.5){
      c=1.-exp(-(s.rgb+textureLod(bloom,at,0.).rgb*mix(.085*shine,.063,near1)*dawn)*mix(1.3,1.25,near1));
      c+=ground[0]*(1.-s.a*mix(.7,.6,near1));
    }else{
      float d=0.;vec2 o=vec2(-3.,5.)*pixel/res;
      for(int i=0;i<8;i++){float a=float(i)*.7854;d+=textureLod(plate,at+o+vec2(cos(a),sin(a))*4.*pixel/res,0.).a;}
      c=ground[1]*(1.-vec3(.26,.28,.23)*min(1.,d*.125*1.2)*dawn)*(1.-s.a)+s.rgb;
    }
    // Closer in the silk runs on beyond the page, and fades under its upper and lower edge.
    float rim=min(gl_FragCoord.y,res.y-gl_FragCoord.y)/(26.*pixel);
    c=mix(day<.5?ground[0]:ground[1],c,mix(1.,smoothstep(0.,1.,rim),edge*(1.-near1)));
    gl_FragColor=vec4(screen(c)+(grain(gl_FragCoord.xy)-.5)/255.,1.);
  }`,
]

export function mountAll(canvas, { THREE: T, coarse = false, onLost, ground = ["#06070a", "#f9f8f5"] }) {
  // Points along a cord: few on the short stretches far out, many where a cord turns and sweeps.
  const STEPS = coarse ? [5, 11, 28] : [6, 17, 38],
    NEAR = coarse ? [14, 20, 40] : [20, 28, 56], // the same from close by, when only a part of it is on the page
    MOST = coarse ? 2 : 3 // fibers in a thread that runs alone
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" })
  if (!gl) return null
  const deep = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"))
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: false, antialias: false })
  Object.assign(renderer, { autoClear: false, sortObjects: false })
  renderer.debug.checkShaderErrors = !!globalThis.SHADERS
  renderer.setPixelRatio(1)
  const type = deep ? 1016 : 1009,
    surface = (more) => new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false, ...more }),
    plate = surface({ depthBuffer: true, samples: 4 }),
    glow = [0, 1, 2].map(() => surface()),
    Texture = glow[0].texture.constructor
  function numbers(width, height) {
    const t = new Texture()
    Object.assign(t, { isDataTexture: true, image: { data: new Float32Array(width * height * 4), width, height }, format: 1023, type: 1015, internalFormat: "RGBA32F", minFilter: 1003, magFilter: 1003, generateMipmaps: false, flipY: false, unpackAlignment: 1 })
    t.needsUpdate = true
    return t
  }
  const U = {
    ...{ cords: { value: null }, parts: { value: null }, moods: { value: null } },
    ...{ res: { value: new T.Vector2(1, 1) }, page: { value: new T.Vector2(1, 1) }, look: { value: [0, 0, 1] } },
    ...{ pixel: { value: 1 }, tick: { value: 0 }, day: { value: 0 }, scale: { value: 1 }, alive: { value: 1 }, dawn: { value: 1 }, shine: { value: 1 }, edge: { value: 0 }, turned1: { value: 1 }, shaded: { value: 1 } },
    ...{ going: { value: 0 }, dive: { value: 0 }, hushed: { value: 0 }, pulse: { value: [0, 1, 0, 0] }, near1: { value: 0 }, there1: { value: [0, 0, 1] } },
    ...{ ways: { value: null }, lanes: { value: null }, facts: { value: null }, path: { value: new Array(PATH).fill(0) }, opening: { value: [0, 1, 0, 0] } },
    ...{ deepest: { value: 1 }, fine: { value: 1 }, steps: { value: 2 }, wide1: { value: 5 }, most: { value: 1 } },
    tone: { value: lineTones.flatMap((t) => t.weave).flatMap(linear) },
    ink: { value: lineTones.flatMap((t) => [t.day, t.fan[0], t.weave[2]]).flatMap(linear) },
  }
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    OVER = { blending: 5, blendEquation: 100, blendSrc: 201, blendDst: 205, blendSrcAlpha: 201, blendDstAlpha: 205 },
    ADD = { blending: 5, blendEquation: 100, blendSrc: 201, blendDst: 201 },
    PLAIN = { blending: 0, transparent: false }
  function mesh(geometry, [vertexShader, fragmentShader], blend, more = {}) {
    const m = new T.Mesh(geometry, new T.ShaderMaterial({ uniforms: { ...U, ...more }, vertexShader, fragmentShader, depthTest: false, depthWrite: false, side: T.DoubleSide, transparent: true, ...blend })),
      scene = new T.Scene()
    m.material.forceSinglePass = true
    m.frustumCulled = false
    scene.add(m)
    return { m, scene }
  }
  function strip(S, across = [-1, 1]) {
    const g = new T.BufferGeometry(),
      n = across.length,
      p = [],
      index = []
    for (let j = 0; j < S; j++)
      across.forEach((y, i) => {
        p.push(j / (S - 1), y, 0)
        const a = (j - 1) * n + i - 1,
          b = a + n
        if (j && i) index.push(a, a + 1, b + 1, a, b + 1, b)
      })
    g.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(p), 3))
    g.setIndex(index)
    return Object.assign(g, { isInstancedBufferGeometry: true, instanceCount: 0 })
  }
  const each = (list, size) => Object.assign(new T.Float32BufferAttribute(new Float32Array(list), size), { isInstancedBufferAttribute: true, meshPerAttribute: 1 })
  const dark = STEPS.map((S) => mesh(strip(S), body, { ...PLAIN, depthTest: true, depthWrite: true })),
    silk = STEPS.map((S) => mesh(strip(S), fibers, { ...OVER, depthTest: true })),
    grain = [STEPS, NEAR].map((steps, near) => steps.map((S, i) => (near ? [strip(S), strip(S)] : [dark[i].m.geometry, silk[i].m.geometry])))
  // What goes along on the dive: the threads that come to lie in the braid, those that lead on beyond
  // it, and the braid's own fibers.
  const LONG = coarse ? 45 : 61,
    FAR = coarse ? 10 : 16,
    solid = { ...PLAIN, depthTest: true, depthWrite: true },
    lain = [mesh(strip(LONG, [-1, -0.5, 0, 0.5, 1]), lyingBody, solid), mesh(strip(FAR), lyingBody, solid), mesh(strip(LONG), lyingFibers, { ...OVER, depthTest: true }), mesh(strip(FAR), lyingFibers, { ...OVER, depthTest: true }), mesh(strip(LONG), weft, { ...OVER, depthTest: true })]
  const flat = new T.PlaneGeometry(2, 2),
    from = { value: null },
    texel = { value: new T.Vector2() },
    amount = { value: 1 },
    smaller = mesh(flat, down, PLAIN, { from, texel }),
    larger = mesh(flat, up, ADD, { from, texel, amount }),
    shown = mesh(flat, last, PLAIN, { plate: { value: plate.texture }, bloom: { value: glow[0].texture }, ground: { value: ground.flatMap(linear) } })

  // ---------- what the plan says, as numbers for the chip
  function show(plan) {
    const { cords, threads, unit } = plan,
      byId = new Map(cords.map((c, i) => [c.id, i])),
      total = threads.reduce((n, t) => n + t.on.length, 0),
      wide = Math.min(512, total) * PART,
      a = numbers(CORD, cords.length),
      b = numbers(wide, Math.ceil(total / 512)),
      // How far each cord has turned where it begins. The next one goes on from there.
      begins = new Array(cords.length),
      turns = cords.map((c, i) => {
        const long = Math.hypot(c.to[0] - c.from[0], c.to[1] - c.from[1])
        // The one cord turns over enough times to be read as a braid. Far out the turns get longer, and
        // different from line to line, until the threads lie like fine hair.
        const calm = clamp((c.gen - 1.5) / 5, 0, 1)
        return { long, turn: c.child == null ? 4.1 * Math.PI : ((2 * Math.PI * long) / (46 * unit + 6.2 * c.r)) * (1 - calm * (0.62 + 0.3 * noise(i + 0.5))) }
      }),
      begin = (i) => {
        if (begins[i] != null) return begins[i]
        const next = byId.get(cords[i].child)
        return (begins[i] = (next == null ? 0.6 : begin(next)) - turns[i].turn)
      }
    // How far it is from the end of each cord to the start, so that light runs on from one to the next.
    const ways = new Array(cords.length),
      rest = (i) => (ways[i] ??= cords[i].child == null ? 0 : rest(byId.get(cords[i].child)) + turns[byId.get(cords[i].child)].long)
    cords.forEach((c, i) => {
      const next = byId.get(c.child),
        thread = (c.r / (unit * Math.sqrt(c.n)))
      a.image.data.set(
        [
          ...[...c.from, ...c.to],
          ...[...c.side, c.r, thread],
          ...[next ?? i, turns[i].turn, begin(i), next == null ? 0.6 : begin(next)],
          ...[noise(i) * 6.28, plan.way === "across" ? 1 : 0, turns[i].long, rest(i)],
          ...[c.sure, 0, 0, c.gen],
        ],
        i * CORD * 4,
      )
    })
    // One list for each number of steps.
    const lists = STEPS.map(() => ({ part: [], own: [], feel: [], rest: [] })),
      kind = cords.map((c, i) => (c.child == null || turns[i].turn > 11 ? 2 : turns[i].long > Math.max(90, 110 * unit) || turns[i].turn > 4.3 ? 1 : 0)),
      share = (c) => clamp(Math.round((8 * c.r) / unit / 0.9 / c.n), 1, MOST)
    strands = []
    runs = new Map(cords.map((c, i) => [c.id, rest(i) + turns[i].long]))
    let k = 0
    for (const [ti, t] of threads.entries())
      t.on.forEach(({ cord, a: p, b: q }, j) => {
        const c = cords[cord],
          first = j === 0
        // Which way the silk faces: as in its own bundle at first, then as in the whole cord.
        const last = first ? null : t.on[j - 1],
          before = last ? last.b : [0, 0],
          from = last ? cords[last.cord] : c
        b.image.data.set([...p, ...q, ...before.map((v) => v * 1.05), last ? from.r / (unit * Math.sqrt(from.n)) : 1, from.sure, cord, (t.family + 1) * (first ? -1 : 1), t.shade, ti], k * PART * 4)
        strands[k] = []
        // In a thick cord the threads in the middle never come to light.
        if (c.n > 24 && Math.hypot(...before) < 0.5 && Math.hypot(...q) < 0.56) return k++
        const { part, own, feel, rest } = lists[kind[cord]]
        rest.push(k)
        const here = share(c),
          prev = first ? here : share(cords[t.on[j - 1].cord])
        for (let f = 0; f < Math.max(here, prev); f++) {
          const n = ti * 31.7 + f * 7.3,
            ring = f ? Math.sqrt((f - 0.4) / MOST) : 0,
            turn = f * 2.4 + ti
          part.push(k)
          own.push(Math.cos(turn) * ring * 0.95, Math.sin(turn) * ring * 0.95, f ? 0.35 + 0.55 * noise(n) + 0.8 * noise(n + 0.4) ** 7 : 0.95, f ? 0.55 + 0.5 * noise(n + 0.2) : 0.95)
          feel.push(noise(n + 0.6), noise(n + 0.8), noise(n + 1.2), f >= here ? 1 : 0)
          strands[k].push([own.slice(-4), feel.slice(-4)])
        }
        k++
      })
    for (const t of [U.cords, U.parts, U.moods, U.ways]) t.value?.dispose()
    U.ways.value = numbers(1024, Math.ceil(total / 512))
    U.going.value = U.near1.value = U.hushed.value = 0
    U.cords.value = a
    U.parts.value = b
    U.moods.value = numbers(threads.length, 1)
    for (let i = 0; i < threads.length; i++) U.moods.value.image.data.set([1, 1, 99, 0], i * 4)
    Object.assign(turn, { at: 1, ms: 0 })
    Object.assign(dim, { at: 1, ms: 0 })
    have = plan
    U.scale.value = unit
    lists.forEach(({ part, own, feel, rest }, i) => {
      const [r, p, o, f] = [each(rest, 1), each(part, 1), each(own, 4), each(feel, 4)]
      for (const set of grain) {
        const [d, g] = set[i]
        // Three keeps the first number of pieces it was given as the most there can be.
        delete d._maxInstanceCount
        delete g._maxInstanceCount
        d.setAttribute("part", r)
        d.instanceCount = rest.length
        g.setAttribute("part", p)
        g.setAttribute("own", o)
        g.setAttribute("feel", f)
        g.instanceCount = part.length
      }
    })
    return { bodies: lists.reduce((n, l) => n + l.rest.length, 0), fibers: lists.reduce((n, l) => n + l.part.length, 0), points: lists.reduce((n, l, i) => n + (l.rest.length + l.part.length) * STEPS[i] * 2, 0) }
  }
  // ---------- the dive
  let strands = [], // for each thread in each cord its fibers
    runs = new Map() // how far it is from each person to the start, along their line
  function give(m, numbers1) {
    const g = m.geometry
    delete g._maxInstanceCount
    for (const [name, [list, size]] of Object.entries(numbers1)) g.setAttribute(name, each(list, size))
    g.instanceCount = Object.values(numbers1)[0][0].length / Object.values(numbers1)[0][1]
  }
  // What planDive() says, for the chip. Nothing: the dive is over.
  function dive(d) {
    U.going.value = +!!d
    if (!d) {
      U.near1.value = U.hushed.value = 0
      for (const { m } of lain) m.geometry.instanceCount = 0
      return
    }
    const { silk: s } = d,
      n = s.lanes.length
    U.ways.value.image.data.set(d.ways)
    U.ways.value.needsUpdate = true
    for (const t of [U.lanes, U.facts]) t.value?.dispose()
    U.lanes.value = numbers(s.steps * s.wide, n)
    U.facts.value = numbers(4, n)
    s.lanes.forEach((l, i) => {
      U.lanes.value.image.data.set(l.course, i * s.steps * s.wide * 4)
      U.facts.value.image.data.set([l.family, l.shade, l.phase, 0, ...l.mood, l.led.share, l.led.gap, l.led.lit, 0, l.known.share, l.known.gap, l.known.lit, 0], i * 16)
    })
    Object.assign(U.deepest, { value: s.deepest })
    Object.assign(U.fine, { value: s.fine })
    Object.assign(U.steps, { value: s.steps })
    Object.assign(U.wide1, { value: s.wide })
    Object.assign(U.most, { value: s.fibers })
    U.path.value = d.path
    const sets = [[], []]
    for (let k = 0; k < d.ways.length / 8; k++) if (d.ways[k * 8]) sets[Math.floor(d.ways[k * 8]) - 1].push(k)
    sets.forEach((set, i) => {
      const f = set.flatMap((k) => strands[k].map(([own, feel]) => ({ k, own, feel })))
      give(lain[i].m, { part: [set, 1] })
      give(lain[2 + i].m, { part: [f.map((x) => x.k), 1], own: [f.flatMap((x) => x.own), 4], feel: [f.flatMap((x) => x.feel), 4] })
    })
    give(lain[4].m, { who: [d.fibers.flatMap((f) => f.slice(0, 2)), 2], own: [d.fibers.flatMap((f) => f.slice(2, 6)), 4], feel: [d.fibers.flatMap((f) => f.slice(6)), 4] })
    return { bodies: sets.map((x) => x.length), fibers: d.fibers.length }
  }
  // Where the dive is: its time, how far all others are hushed, the light that runs to the start, how much
  // of this is the braid's picture by now, and the braid's own camera.
  function at(t, { hushed, pulse, near, there, opening }) {
    U.dive.value = t
    U.hushed.value = hushed
    U.pulse.value = pulse
    U.near1.value = near
    U.there1.value = there
    U.opening.value = opening
  }
  // ---------- light and dark
  // Both go softly from where they are now, also when they are changed on the way.
  const turn = { at: 1, ms: 0 },
    dim = { at: 1, ms: 0 }
  let have = null
  // lit: which threads, or null for all. reach: for each thread the last generation it is lit to, or null.
  function light(lit, reach, ms = 170) {
    if (!have) return
    const d = U.moods.value.image.data
    have.threads.forEach((t, i) => {
      d[i * 4] += (d[i * 4 + 1] - d[i * 4]) * turn.at
      d[i * 4 + 1] = !lit || lit.has(i) ? 1 : 0
      d[i * 4 + 2] = reach ? reach[i] : 99
    })
    U.moods.value.needsUpdate = true
    Object.assign(turn, { at: ms ? 0 : 1, ms })
  }
  // dark: whether someone's cord is dark, by their id.
  function shade(dark, ms = 200) {
    if (!have) return
    const d = U.cords.value.image.data
    have.cords.forEach((c, i) => {
      const at = (i * CORD + 4) * 4
      d[at + 1] += (d[at + 2] - d[at + 1]) * dim.at
      d[at + 2] = +dark(c.id)
    })
    U.cords.value.needsUpdate = true
    Object.assign(dim, { at: ms ? 0 : 1, ms })
  }
  const moving = () => turn.at < 1 || dim.at < 1
  let W = 1,
    H = 1
  function size(w, h, dpr) {
    W = Math.max(1, Math.round(w * dpr))
    H = Math.max(1, Math.round(h * dpr))
    renderer.setSize(W, H, false)
    // Fine pixels need less help with edges, and there are four times as many of them.
    const samples = dpr > 1.4 ? 2 : 4
    if (plate.samples !== samples) {
      plate.samples = samples
      plate.dispose()
    }
    plate.setSize(W, H)
    glow.forEach((g, i) => g.setSize(Math.max(1, W >> (i + 2)), Math.max(1, H >> (i + 2))))
    U.res.value.set(W, H)
    U.page.value.set(w, h)
    // On a small page the same light would spread over everything.
    U.shine.value = Math.min(1, Math.max(0.42, Math.min(w, h) / 860))
    U.pixel.value = dpr
  }
  const pass = (what, target) => {
    renderer.setRenderTarget(target)
    renderer.render(what.scene, camera)
  }
  let before = 0
  function draw(tick, now = performance.now()) {
    for (const m of [turn, dim]) if (m.at < 1) m.at = Math.min(1, m.at + Math.min(60, now - before) / m.ms)
    before = now
    U.turned1.value = turn.at
    U.shaded.value = dim.at
    U.tick.value = tick
    renderer.setRenderTarget(plate)
    renderer.setClearColor?.(0, 0)
    renderer.clear(true, true, false)
    const [near, far, thread, thin, fine] = lain
    for (const what of U.going.value ? [...dark, near, far, ...silk, thin, thread, fine] : [...dark, ...silk]) if (what.m.geometry.instanceCount) renderer.render(what.scene, camera)
    if (U.day.value < 0.5) {
      let source = plate
      for (const g of glow) {
        from.value = source.texture
        texel.value.set(1 / source.width, 1 / source.height)
        pass(smaller, g)
        source = g
      }
      for (let i = glow.length - 1; i > 0; i--) {
        from.value = glow[i].texture
        texel.value.set(1 / glow[i].width, 1 / glow[i].height)
        amount.value = 0.9 + ((i > 1 ? 0.8 : 0.36) - 0.9) * U.near1.value
        pass(larger, glow[i - 1])
      }
    }
    pass(shown, null)
  }
  // The chip learns its programs beside the page. Resolves when the first picture is free.
  let learning = null,
    dead = false
  const pause = () => new Promise((go) => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 60 }) : setTimeout(go, 20))),
    all = [[dark[0], plate], [silk[0], plate], [lain[0], plate], [lain[2], plate], [lain[4], plate], [smaller, glow[0]], [larger, glow[0]], [shown, null]]
  const ready = () => (learning ??= learn())
  async function learn() {
    const under = [],
      beside = gl.getExtension("KHR_parallel_shader_compile")
    for (const [what, target] of all) {
      await pause()
      if (dead) return
      renderer.setRenderTarget(target)
      if (beside) under.push(renderer.compileAsync(what.scene, camera))
      else renderer.compile(what.scene, camera)
    }
    await Promise.all(under)
  }
  const lost = (e) => (e.preventDefault(), onLost?.())
  canvas.addEventListener("webglcontextlost", lost)
  return {
    ...{ show, size, draw, light, shade, moving, ready, dive, at },
    run: (id) => runs.get(id) ?? 0,
    look(x, y, k) {
      U.look.value = [x, y, k]
      U.edge.value = clamp((k - 1.01) / 0.2, 0, 1)
      grain[+(k > 1.7)].forEach(([d, g], i) => {
        dark[i].m.geometry = d
        silk[i].m.geometry = g
      })
    },
    theme: (day) => (U.day.value = +!!day),
    still: (on) => (U.alive.value = +!on),
    // Out of sight for a while: the surfaces are given back. size() makes them again.
    rest() {
      renderer.setSize(1, 1, false)
      for (const t of [plate, ...glow]) t.setSize(1, 1)
    },
    dispose() {
      if (dead) return
      dead = true
      canvas.removeEventListener("webglcontextlost", lost)
      for (const { m } of [...dark, ...silk, ...lain, smaller, larger, shown]) {
        m.geometry.dispose()
        m.material.dispose()
      }
      for (const [d, g] of grain.flat()) for (const one of [d, g]) one.dispose()
      for (const t of [plate, ...glow]) t.dispose()
      for (const t of [U.cords, U.parts, U.moods, U.ways, U.lanes, U.facts]) t.value?.dispose()
      renderer.dispose()
      gl.getExtension("WEBGL_lose_context")?.loseContext()
      canvas.width = canvas.height = 1
    },
    gl,
  }
}
