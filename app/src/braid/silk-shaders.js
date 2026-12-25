// What the graphics chip does with the silk. Places are page pixels, y down, z toward the eye.
// How silk is woven at one place of it. The far view asks this too, src/braid/all.js, so that its threads
// come to lie exactly on the ribbons of the braid. It needs tick, alive and PI.
export const weaving = `
  struct Spine{vec3 p;vec2 t;float place,bend,roll,w,end,fray,run,calm;};
  struct Point{vec3 p;vec3 n;};
  // The silk is never still. Between two people it sways across its course, in waves of three lengths,
  // and all that is woven there turns around its middle, with every ribbon in it: so the crossings, and
  // the twist of each ribbon, travel toward the start of the tree. At people it is held (g.y and g.z are
  // 0 there); where it is held in part it draws together for a moment, once in each round, and opens
  // again. g: SIDE, FREE, SWING, ALONG. stirredOn() in silk.js works out the same.
  void stirred(inout vec4 a,inout vec4 b,inout float w,vec4 g,float phase,float much,float calm){
    float free=g.y*much,turn=tick*.42+phase+.8*sin(tick*.11+phase*2.),e=abs(free);
    vec2 m=vec2(1.-e+e*cos(turn),free*sin(turn));
    float sway=.55*sin(g.w*.0105+tick*.47+phase)+.34*sin(g.w*.0193+tick*.73+phase*2.)+.38*sin(g.w*.0061-tick*.29+phase*3.);
    a.xy+=vec2(-a.w,a.z)*(m.x*g.x-m.y*b.x-g.x+g.z*much*sway);
    b.x=m.y*g.x+m.x*b.x;
    b.w+=atan(m.y,m.x+1e-6);
    w*=length(m)*(1.+.13*calm*much*sin(g.w*.0127+tick*.37+phase));
  }
  // The ribbon is not flat: it is bent a little across, and the bend wanders along it. Lanes that
  // lie side by side in one ribbon share the bend. x counts half lanes from the middle.
  float bend(float x,float run,float kin){float a=run*.0125+kin+tick*.31*alive;return .24*(sin(x*1.9+a)-sin(a));}
  float bent(float x,float run,float kin){return .456*cos(x*1.9+run*.0125+kin+tick*.31*alive);}
  // u: -1 to 1 across the lane. v: how far off the ribbon a fiber lies.
  Point on(Spine q,float u,float v,float kin){
    float x=q.place+u,y=q.w*(q.bend*bend(x,q.run,kin)+v*.07);
    float c=cos(q.roll),s=sin(q.roll);
    vec2 across=vec2(-q.t.y,q.t.x);
    vec2 m=vec2(.5,q.bend*bent(x,q.run,kin));
    vec2 k=vec2(m.x*c-m.y*s,m.x*s+m.y*c); // along the ribbon's width: across the course, and in depth
    vec2 n=normalize(vec2(-k.y,k.x));
    return Point(q.p+vec3(across*(u*q.w*.5*c-y*s),u*q.w*.5*s+y*c),vec3(across*n.x,n.y));
  }
  `
export function shaders({ S, CAP, WIDE, LAG, SHARP, FIBERS }) {
  const f = (x) => (Number.isInteger(x) ? x + ".0" : String(x))
  const END = f(S - 1)
  const head = `
    precision highp float;
    precision highp sampler2D;
    uniform sampler2D course,facts,cover;
    uniform vec2 res,page,cursor;
    uniform vec3 look;
    uniform float pixel,tick,flow,push,deepest,skirt,fine,day,dawn,alive;
    uniform vec3 tone[12];
    uniform vec3 ink[12];
    const float PI=3.14159265;
    float nearness(float z){return clamp(.5+z/deepest*.5,.004,1.);}
  `
  // Where a point of the silk is. Everything that draws the silk asks here, so all of it agrees.
  const place = `
    ${weaving}
    // 0: drawn out from, to, how much is there, seed. 1: bright and dark. 2: family, shade, in a row,
    // whether light catches on it. 3: how many of its fibers there are, whether they have gaps, how far it may
    // sway. 4: where its tip is for now, and its tail. The rest is what much() needs.
    // 5 and 6: the smooth curve of silk that thins, how much of it there is, and where in its round this length is.
    vec4 fact(float row,int k){return texelFetch(facts,ivec2(k,int(row)),0);}
    vec4 course4(float x,int k,float row){
      int i=int(floor(x));
      float m=x-float(i);
      vec4 a=texelFetch(course,ivec2(i*${WIDE}+k,int(row)),0);
      return m<.0001?a:mix(a,texelFetch(course,ivec2(min(i+1,${S - 1})*${WIDE}+k,int(row)),0),m);
    }
    // Two courses, and the way between them. flow is how far that way has been gone; what lies further
    // along a line sets off later. pointOn() in silk.js works out the same.
    Spine spine(float row,float s){
      vec4 reach=fact(row,0);
      float t=clamp(mix(reach.x,reach.y,s),0.,1.),x=t*${END},to=row+${f(CAP)};
      vec4 a=course4(x,0,to),b=course4(x,1,to),c=course4(x,2,to),d=course4(x,3,to),g=course4(x,4,to),calm=fact(row,6);
      if(flow<1.){
        vec4 e=course4(x,0,row),v=course4(x,3,row);
        float k=clamp(flow*${f(1 + LAG)}-${f(LAG)}*c.w,0.,1.);
        k=k*k*(3.-2.*k);
        float still=1.,far=min(fact(row,3).z,.16*distance(a.xy,e.xy)),air=sin(PI*t);
        air*=air*4.*k*(1.-k)*(1.-calm.z);
        float wave=far*air*sin(t*5.+c.w*6.-k*6.);
        a=mix(e,a,k);
        a.zw=normalize(a.zw+1e-5);
        a.xy+=vec2(-a.w,a.z)*wave+v.zw*push;
        b=mix(course4(x,1,row),b,k);
        b.w+=.8*air;
        vec4 c0=course4(x,2,row);
        float least=min(c0.x,c.x);
        c=mix(c0,c,k);
        // Silk that becomes the thin way back, or comes from it, goes as one smooth curve. calmed() in
        // silk.js says where it begins and ends.
        if(calm.z>0.){
          vec4 h=fact(row,5);
          float q=1.-t,far1=distance(h.xy,h.zw);
          vec2 m0=vec2(cos(calm.x),sin(calm.x))*far1,m1=vec2(cos(calm.y),sin(calm.y))*far1;
          a.xy=mix(a.xy,q*q*(1.+2.*t)*h.xy+t*t*(3.-2.*t)*h.zw+t*q*q*m0-t*t*q*m1,calm.z);
          a.zw=mix(a.zw,normalize(6.*t*q*(h.zw-h.xy)+q*(1.-3.*t)*m0+t*(3.*t-2.)*m1+1e-5),calm.z);
          b.x*=1.-calm.z;
          still=1.-calm.z;
          c.x=mix(c.x,least,calm.z*smoothstep(0.,.6,flow));
        }
        d.xy=mix(v.xy,d.xy,k);
        g=mix(course4(x,4,row),g,k);
        g.yz*=still;
        // Silk that is still being drawn out, or drawn back, ends in a point. So does each life as it
        // comes free of the others.
        vec4 ends=fact(row,4);
        float close=smoothstep(0.,${f(SHARP)},min(ends.x-t,t-ends.y)),free=fact(row,2).z;
        close=min(close,mix(1.,smoothstep(-.01,.16,min(t,1.-t)),smoothstep(0.,.3,free)*(1.-smoothstep(.6,1.,free))));
        c.x*=.1+.9*close;
        c.y=max(c.y,(1.-close)*.9);
      }
      a.zw=normalize(a.zw+1e-5);
      stirred(a,b,c.x,g,calm.w,alive,d.y);
      return Spine(vec3(a.xy,b.x),a.zw,b.y,b.z,b.w,c.x,c.y,c.z,d.x,d.y);
    }
    // How much of its silk there is here, whether it has gaps, and how much light catches on it. It
    // takes these over from the length before it, and changes to its own a little further on.
    vec3 much(float row,float s,float lit){
      vec4 own=fact(row,3),led=fact(row,4);
      return mix(vec3(led.zw,own.w),vec3(own.xy,lit),smoothstep(.0,.34,s));
    }
    // How bright a length is here, and how dark. Both change softly just after a person.
    vec2 mood(float row,float s){
      vec4 m=fact(row,1);
      float k=smoothstep(0.,.3,s);
      return vec2(mix(m.x,m.y,k),mix(m.z,m.w,k));
    }
    float kinOf(vec4 kind){return kind.x*1.9;}
    float whole(float end){return 1.-smoothstep(.05,.6,end);}
    vec4 onScreen(vec2 p){
      vec2 q=(p*look.z+look.xy)/page*2.-1.;
      return vec4(q.x,-q.y,0.,1.);
    }
  `
  const shades = `
    // x: whether a nearer ribbon lies over this place. y: the soft shadow that it throws around it.
    vec2 covered(vec2 xy,float own){
      vec2 c=textureLod(cover,xy/res,0.).rg-own;
      return smoothstep(vec2(.035,.02),vec2(.12,.34),c);
    }
  `
  // The light on silk: broad where it faces the light, sharp along its folds.
  const light = `
    const vec3 HALF=vec3(-.179,-.264,.948);
    // x: soft sheen, y: hard glint, z: turned away from the eye, w: 1 on the back
    vec4 sheen(vec3 n,vec3 t){
      float back=step(n.z,0.);
      n*=1.-2.*back;
      float h=max(dot(n,HALF),0.);
      float th=dot(t,HALF);
      float strand=sqrt(max(0.,1.-th*th));
      return vec4(pow(h,9.),pow(h,60.)*pow(strand,30.),pow(1.-n.z,2.),back);
    }
  `
  // The outlines, small: red says how near the nearest ribbon is, green the same with a soft skirt.
  const outline = [
    head +
      place +
      `
    attribute float row;
    varying vec3 mark;
    varying float rim;
    void main(){
      float s=position.x/${END},u=position.y;
      rim=u;
      vec4 life=fact(row,0);
      float kin=kinOf(fact(row,2));
      Spine q=spine(row,s);
      // From one side of the ribbon to the other as it is seen, whichever edge lies there.
      vec2 across=vec2(-q.t.y,q.t.x);
      float way=dot(on(q,1.,0.,kin).p.xy-on(q,-1.,0.,kin).p.xy,across)<0.?-1.:1.;
      Point a=on(q,clamp(u,-1.,1.)*way,0.,kin);
      vec2 p=a.p.xy;
      if(abs(u)>1.)p+=across*sign(u)*skirt*min(1.,q.w/9.);
      vec3 m=much(row,s,1.);
      float there=whole(q.end)*life.z*(1.-q.fray)*step(life.x+.0005,life.y)*(1.-.7*m.y);
      mark=vec3(nearness(a.p.z),abs(u)>1.?1.:0.,there*(1.-.75*mood(row,s).y)*mix(1.,mix(1.,.5,day),step(1.01,abs(u))*q.calm));
      gl_Position=onScreen(p);
    }`,
    head +
      `
    varying vec3 mark;
    varying float rim;
    void main(){
      float soft=1.-smoothstep(0.,1.,mark.y);
      // Full to the very edge, and soft just outside it: two lanes side by side leave no gap between them.
      float inside=clamp(1.-(abs(rim)-1.)/max(fwidth(rim),1e-4),0.,1.);
      gl_FragColor=vec4(mark.x*inside*smoothstep(.3,.6,mark.z),mark.x*soft*mark.z,0.,1.);
    }`,
  ]
  // The body of a ribbon: a thin film between the fibers, dark, with the light on its folds.
  const veil = [
    head +
      place +
      `
    attribute float row;
    varying vec3 n,t;
    varying vec4 at,kind,here;
    void main(){
      float s=position.x/${END},u=position.y,on1=s<.99?1.:-1.;
      vec4 life=fact(row,0);
      kind=fact(row,2);
      float kin=kinOf(kind);
      Spine q=spine(row,s),q2=spine(row,s+on1/${END});
      Point a=on(q,u,0.,kin),b=on(q2,u,0.,kin);
      n=a.n;t=(b.p-a.p)*on1+vec3(1e-4,0.,0.);
      vec3 m=much(row,s,1.);
      at=vec4(u,q.run,a.p.z,whole(q.end)*life.z*(1.-q.fray)*smoothstep(.1,.45,m.x)*(1.-m.y));
      here=vec4(mood(row,s),a.p.x,q.calm);
      gl_Position=onScreen(a.p.xy);
    }`,
    head +
      shades +
      light +
      `
    varying vec3 n,t;
    varying vec4 at,kind,here;
    void main(){
      vec4 s=sheen(normalize(n),normalize(t));
      int k=int(kind.x+.5)*3;
      float own=nearness(at.z),bright=here.x,dim=here.y;
      vec2 cov=covered(gl_FragCoord.xy,own);
      float over=cov.x,under=cov.y;
      vec3 c;
      float a;
      if(day<.5){
        c=mix(tone[k],tone[k+1],.35+.25*kind.y);
        c*=(.05+.17*s.x+.24*s.z)*mix(1.,.55,s.w)*mix(.12,1.,bright)*(1.-.93*dim);
        a=.5;
        c*=1.-.85*under;
        a*=1.-over;c*=1.-over;
      }else{
        // On paper the silk is dyed: it takes light away, and gives back a sheen where it faces the light.
        c=mix(ink[k],ink[k+1],.45+.4*kind.y);
        c=mix(c*c*.75,c,smoothstep(0.,.8,s.x+.35*s.z));
        c=mix(c,vec3(1.),.30*s.x*(1.-s.w)+.3*s.y);
        a=.8*mix(.16,1.,bright)*(1.-.86*dim);
        c*=a*(1.-.5*under);
        a*=1.-over;c*=1.-over;
      }
      gl_FragColor=vec4(c,a)*at.w;
    }`,
  ]
  const fibers = [
    head +
      place +
      light +
      `
    attribute vec2 who;
    attribute vec4 own,feel;
    varying vec4 c;
    varying vec3 rod; // from the middle of the fiber, half its width, both in device pixels, and how near
    varying vec3 dash; // place along the silk, the fiber's own number, gaps
    void main(){
      float s=position.x/${END},step1=(s<.995?1.:-1.)/${END};
      float row=who.x;
      vec4 life=fact(row,0),kind=fact(row,2);
      vec3 m=much(row,s,kind.w);
      vec2 glow=mood(row,s);
      float kin=kinOf(kind);
      Spine q=spine(row,s),q2=spine(row,s+step1);
      // Each fiber has its own slight course inside the ribbon, and ripples in it.
      float quiet=(1.-.75*q.calm)*feel.z;
      #define wander(r) (.12*sin((r)*.0137*(1.+feel.w)+feel.x+tick*.29*alive)+.075*sin((r)*.034+feel.y+tick*.83*alive))*quiet
      float u=(own.x+wander(q.run))*(1.+q.fray*(.5+1.5*feel.w))+q.fray*q.fray*sin(feel.y)*1.5,u2=(own.x+wander(q2.run))*(1.+q2.fray*(.5+1.5*feel.w))+q2.fray*q2.fray*sin(feel.y)*1.5;
      Point a=on(q,u,own.y,kin),b=on(q2,u2,own.y,kin);
      vec3 t=normalize((b.p-a.p)*sign(step1)+vec3(1e-5,0.,0.));
      vec4 s4=sheen(a.n,t)*vec4(1.,m.z,1.,1.);
      int k=int(kind.x+.5)*3;
      float hue=clamp(.5+.38*kind.y+.55*(feel.w-.5)+.18*sin(q.run*.006+feel.x),0.,1.);
      // Light that travels down the line, toward the start of the tree, and small glints that come and go.
      float travel=pow(.5+.5*sin(q.run*.011+feel.x*.25+tick*.47),18.)*m.z;
      float spark=pow(.5+.5*sin(q.run*.019*(1.+.3*feel.w)+feel.y*3.+tick*.17),30.)*m.z;
      float b1=own.z,cover1;
      // The year in Lifetimes: whoever is alive in it glows where it crosses them.
      float year=cursor.y*kind.z*exp(-pow((a.p.x-cursor.x)/11.,2.))*(1.-glow.y);
      vec3 lit;
      if(day<.5){
        vec3 body=mix(tone[k],tone[k+1],hue),pale=tone[k+2];
        lit=body*b1*(.24+.9*s4.x+.95*s4.z)*mix(1.,.55,s4.w);
        lit+=mix(body,pale,.6)*s4.y*(.08+2.1*b1*b1+.6*b1)*1.5;
        lit+=mix(body,pale,.5)*b1*(.5*travel+1.1*spark*s4.x);
        lit*=mix(1.,.8,q.calm);
        lit+=mix(body,pale,.7)*year*(.5+1.5*b1);
        lit*=mix(.03,1.,glow.x)*(1.-.94*glow.y);
        cover1=.62*mix(.35,1.,glow.x)*(1.-.6*glow.y);
      }else{
        vec3 dye=mix(ink[k],ink[k+1],clamp(hue*1.1-.05,0.,1.));
        dye=mix(dye*dye*.55,dye,clamp(.15+.9*feel.w+.5*s4.x,0.,1.));
        float shine=clamp(s4.y*(.35+1.2*b1)+.2*s4.x*(1.-s4.w)*step(.5,feel.w)+.35*travel*b1,0.,.92)*mix(1.,.6,q.calm);
        dye=mix(dye,dye*.42,year*.9);
        cover1=.8*mix(.10,1.,glow.x)*(1.-.85*glow.y);
        lit=mix(dye,mix(ink[k+2],vec3(1.),.6),shine)*cover1;
      }
      // Each fiber stops at a place of its own, so silk that ends thins out instead of being cut.
      float reach=fract(feel.y*1.7),stop=.4+.6*reach*reach*reach;
      float alive=life.z*(1.-smoothstep(stop-.38,stop,q.end))*smoothstep(-.03,.03,m.x-feel.w)*step(life.x+.0005,life.y);
      c=vec4(lit,cover1)*alive;
      float wide=own.w*fine*.5*(.62+.5*clamp(q.w/24.,0.,1.3))*pixel*pow(look.z,.7)*(1.+.7*(nearness(a.p.z)-.5));
      float real=max(wide,.5);
      c*=wide/real;
      vec2 across=normalize(vec2(-t.y,t.x)+1e-6);
      // Where the silk is so narrow that many fibers share a pixel, the faintest ones, which lie lowest,
      // are left out.
      float kept=smoothstep(-6.,0.,3.2*(q.w*pixel*look.z+3.)-(1.-who.y)*m.x*${f(FIBERS)});
      c*=kept;
      float out1=kept>0.?real+.5:0.;
      rod=vec3(position.y*out1,real,nearness(a.p.z));
      dash=vec3(q.run,feel.x,m.y);
      gl_Position=onScreen(a.p.xy)+vec4(across*vec2(1.,-1.)*position.y*out1*2./res,0.,0.);
    }`,
    head +
      shades +
      `
    varying vec4 c;
    varying vec3 rod,dash;
    void main(){
      float d=abs(rod.x);
      float k=clamp(rod.y+.5-d,0.,1.);
      if(dash.z>0.)k*=mix(1.,smoothstep(.0,.35,sin(dash.x*.055+dash.y*7.)+.55*sin(dash.x*.021+dash.y*13.)),dash.z);
      vec2 cov=covered(gl_FragCoord.xy,rod.z);
      float over=cov.x,under=cov.y;
      float r=d/(rod.y+.5);
      vec4 o=c*k*(1.-over);
      o.rgb*=(1.-(day<.5?.85:.6)*under)*(1.15-.6*r*r);
      gl_FragColor=o;
    }`,
  ]
  // Light that spreads: made smaller three times, and added up again on the way back.
  const full = `
    varying vec2 at;
    void main(){at=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`
  const small = `
    precision highp float;
    varying vec2 at;
    uniform sampler2D from;
    uniform vec2 texel;
    uniform float amount;
    vec3 near(float x,float y){return textureLod(from,at+texel*vec2(x,y),0.).rgb;}
  `
  const down = [full, small + `void main(){gl_FragColor=vec4((near(1.,1.)+near(-1.,1.)+near(1.,-1.)+near(-1.,-1.))*.25,1.);}`]
  const up = [
    full,
    small +
      `void main(){
      vec3 c=near(2.,0.)+near(-2.,0.)+near(0.,2.)+near(0.,-2.)+2.*(near(1.,1.)+near(-1.,-1.)+near(1.,-1.)+near(-1.,1.));
      gl_FragColor=vec4(c/12.*amount,1.);
    }`,
  ]
  const last = [
    full,
    head +
      `
    varying vec2 at;
    uniform sampler2D plate,bloom;
    uniform vec3 ground[2];
    float grain(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
    vec3 screen(vec3 c){return mix(12.92*c,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));}
    void main(){
      vec4 s=textureLod(plate,at,0.)*dawn;
      vec3 c;
      if(day<.5){
        c=1.-exp(-(s.rgb+textureLod(bloom,at,0.).rgb*.063*dawn)*1.25);
        c+=ground[0]*(1.-s.a*.6);
      }else{
        // The silk lies a little above the paper and throws a soft shadow on it.
        float d=0.;
        vec2 o=vec2(-3.,5.)*pixel/res;
        for(int i=0;i<8;i++){float a=float(i)*.7854;d+=textureLod(cover,at+o+vec2(cos(a),sin(a))*5.*pixel/res,0.).g;}
        c=ground[1]*(1.-vec3(.30,.32,.27)*min(1.,d*.125*1.3)*dawn)*(1.-s.a)+s.rgb;
      }
      gl_FragColor=vec4(screen(c)+(grain(gl_FragCoord.xy)-.5)/255.,1.);
    }`,
  ]
  return { outline, veil, fibers, down, up, last }
}
