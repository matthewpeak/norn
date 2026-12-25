// The fan: a WebGL2 fragment shader that draws every ancestor as a cell of lit or dark glass.
// Where each cell stands, how it is lit and how its name is set live in one small float texture. The
// glass and the names both read it, so the whole fan can change its shape and nothing is built anew.
//
// Each cell, a column of the texture:  a0 a1 line proof | life sel dim there | r0 r1 next gen |
//   way and size of the name it had, way and size of the name it has | how far that change is, and for
//   someone who is only on the way to others: the stretch of the ring their line runs along, and how much |
//   how bright, whether nobody stands beyond, size of the name.
// Someone on the way is no cell. A hairline in the family color goes through where they would stand.
// The rings are not the same everywhere. An opened part of the fan has wider ones than the rest, so
// rings holds up to five sets: set 0 for the whole, the others for the stretch of angles in spans.
export const SETS = 5
export function mountGlass(canvas, cells, tones) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' })
  if (!gl) return null
  // How filled a cell is. life: 0 not born, .5 not dated or over, 1 alive. In between it goes evenly,
  // so a change of year never shows as a flash.
  const FILL = `float fill(float life,float proof){return life<.5?proof*smoothstep(.2,.5,life):mix(proof,1.,smoothstep(.5,.95,life));}`
  const LW = 2048, vs = `#version 300 es
in vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`
  // What changes only slowly from place to place is worked out for one point in sixteen, in a small picture
  // of its own, and read from there: the drift of the color, the shadow of the lifted part, the light of
  // the pointer. It looks the same and leaves the large picture little to do.
  const hazes = `#version 300 es
precision highp float;precision highp sampler2D;
uniform vec2 res;uniform vec3 view;uniform vec2 light;uniform float SP,t,night,lift,unit;uniform vec3 raised[17];uniform sampler2D I;out vec4 o;
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
// t comes round to its start after 628 seconds, so what drifts goes round a wide circle in that time.
float flow(vec2 p){vec2 w=vec2(cos(t*.01),sin(t*.01));float n=ns(p+w*5.);return ns(p*1.7+n*2.4+w.yx*vec2(6.,-6.));}
// How far a place is from the part of the fan that is lifted, in chart units.
// raised: for each of its rings the two edges, as angles, and where the ring begins.
// Its outer end is where the fan ends at that angle, and beside it where it ends at its nearer edge.
float beside(vec2 p){
 float r=length(p),a=atan(p.x,-p.y),low=1e4,reach=0.;
 for(int i=16;i>0;i--)if(raised[i].z>0.){reach=texelFetch(I,ivec2(int(clamp((clamp(a,raised[i].x+.004,raised[i].y-.004)+SP*.5)/SP,0.,.9999)*${LW}.),0),0).r;break;}
 for(int i=1;i<17;i++){
  if(raised[i].z<=0.)break;
  float next=i<16&&raised[i+1].z>0.?raised[i+1].z:reach,off=a-(raised[i].x+raised[i].y)*.5;
  off-=6.2831853*floor(off/6.2831853+.5);float side=max(abs(off)-(raised[i].y-raised[i].x)*.5,0.)*r;
  if(r>=raised[i].z&&r<next)low=side;
  else if(r>=next)low=min(low,side+r-next);
 }
 return low;
}
void main(){
 vec2 fc=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)*unit,p=(fc-view.xy)/view.z,lv=(light-fc)/(res.y*unit);
 float shade=0.;if(lift>.003){float s=beside(p-vec2(4.,9.));shade=night>.5?.60*exp(-s/22.)+.20*exp(-s/90.):.22*exp(-s/16.)+.07*exp(-s/60.);}
 o=vec4(flow(p*.0023),shade,exp(-dot(lv,lv)*7.),1.);}`
  const fs = `#version 300 es
precision highp float;precision highp sampler2D;
uniform vec2 res;uniform vec3 view;uniform vec2 light;uniform float SP,t,night,bloom;uniform float rr[${17 * SETS}];uniform vec3 spans[${SETS - 1}];uniform vec3 cols[10];uniform vec3 bg;uniform vec4 wire;uniform vec4 wired;uniform vec2 way[17];
#define thin wired.y
uniform vec3 raised[17];uniform float lift;uniform sampler2D Z;uniform sampler2D C;uniform sampler2D I;uniform sampler2D S;out vec4 o;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float beams(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);float a=mod(i.y,75.),b=mod(i.y+1.,75.);return mix(mix(h2(vec2(i.x,a)),h2(vec2(i.x+1.,a)),f.x),mix(h2(vec2(i.x,b)),h2(vec2(i.x+1.,b)),f.x),f.y);}
${FILL}
vec3 hue(int l,float k){return mix(cols[l*2],cols[l*2+1],clamp(k,0.,1.));}
void main(){
 vec2 fc=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y);vec2 p=(fc-view.xy)/view.z;float px=1./view.z;
 float r=length(p),a=atan(p.x,-p.y),u=(a+SP*.5)/SP;int s0=0;for(int i=0;i<${SETS - 1};i++)if(spans[i].z>.5&&u>=spans[i].x&&u<=spans[i].y){s0=(i+1)*17;break;}
 int g=r>=rr[s0+8]?8:0;if(r>=rr[s0+g+4])g+=4;if(r>=rr[s0+g+2])g+=2;if(r>=rr[s0+g+1])g+=1;if(r>=rr[s0+16])g=-1;
 int id=-1;vec4 A=vec4(0.),B=vec4(0.);float ra=0.,rb=rr[1];bool on=false;
 if(g==0){id=0;A=texelFetch(C,ivec2(0,0),0);B=texelFetch(C,ivec2(0,1),0);}
 else if(g>0&&u>=0.&&u<=1.){int k=int(texelFetch(I,ivec2(int(u*${LW}.),g),0).r);
  for(int j=0;j<8;j++){if(k<0)break;A=texelFetch(C,ivec2(k,0),0);if(u<A.x)break;vec4 D=texelFetch(C,ivec2(k,2),0);if(u<=A.y){id=k;B=texelFetch(C,ivec2(k,1),0);ra=D.x;rb=D.y;break;}k=int(D.z);}}
 vec4 haze=texture(Z,gl_FragCoord.xy*.25/vec2(textureSize(Z,0)));float f=haze.x;
 vec3 cel=vec3(0.),hair=vec3(0.);float cov=0.,line=0.;
 if(id>=0){
  float life=B.x,sel=B.y,dim=B.z,seed=h1(float(id)+3.);vec4 E=texelFetch(C,ivec2(id,5),0);float lum=E.x;
  // Names stay visible zoomed out, however small. Only where a name would be a speck of two pixels are
  // the people of a far ring one calm color, with a faint pleat for each.
  float calm=g<2?0.:1.-smoothstep(1.2,2.4,E.z*view.z/wired.y);int ln=int(A.z+.5);float proof=A.w;
  float da=g==0?1e4:min(u-A.x,A.y-u)*SP*r,dr=min(g==0?1e4:r-ra,rb-r);
  float wd=(A.y-A.x)*SP*r,slim=g==0?1.:smoothstep(2.,7.,wd/px)*smoothstep(2.,8.,(rb-ra)/px);float gap=max(.9,.55*px)*mix(.12,1.,slim)*(1.-calm);da-=gap;dr-=gap;float R=g==0?0.:min(7.,wd*.22);
  float d=R-length(max(vec2(R)-vec2(da,dr),0.));if(g==0)d=rr[1]-gap-r;d=min(d,min(da,dr));
  float aa=mix(smoothstep(-.5*px,.6*px,d),smoothstep(-1.1*px,.35*px,d),calm);
  float show=smoothstep(0.,1.,clamp(bloom*17.-float(g)-.6*seed,0.,1.));
  float rad=clamp((r-ra)/(rb-ra),0.,1.);show*=B.w;
  float k=.62*f+mix(.30*rad+.18*seed,.24,calm)+.25*min(r/1060.,1.2)-.12;vec3 h=hue(ln,k);
  float near=haze.z;
  float solid=fill(life,proof);
  // Light on its way out through the glass from the middle, ring after ring. It keeps to the edges
  // of a cell, so it never passes behind a name.
  float gleam=pow(.5+.5*cos(r*.0135-t*.62+2.6*sin(a*1.5+t*.05)+.8*seed),10.);
  // lit cell
  vec3 lit=h*(.86+.22*rad+.10*f);lit=(night>.5?lit*lum:mix(bg,lit,min(1.,.25+.78*lum)))+near*.10;lit+=smoothstep(3.2*px+.8,0.,d)*(.16+.3*gleam)+exp(-d/5.)*.10*gleam;
  // glass cell: dark tint, bright rim, sheen under the pointer
  float rim=smoothstep(max(1.5*px,1.1),0.,d)*mix(.35,1.,slim),fall=exp(-d/11.);
  vec3 gla=night>.5?bg*1.2+h*(.115+.11*rad*rad)*lum*lum*lum+h*.20*near+h*fall*.17:mix(vec3(1.),h,(.17+.12*rad)*lum*lum+.10*near)-fall*.035;
  gla+=(night>.5?h:h-1.)*fall*gleam*(night>.5?.34:.22);gla=mix(gla,night>.5?h*(.95+.75*gleam):h*(.80-.2*gleam),rim*(night>.5?.62+.25*gleam:.7));
  if(calm>0.){
   float back=clamp((float(g)-3.)/12.,0.,1.),pleat=1.+.16*(seed-.5),tip=E.y*smoothstep(2.6*px,.4*px,rb-r);
   vec3 far=night>.5?h*mix(.74,.46,back):mix(vec3(1.),h,mix(.86,.60,back)),dark=night>.5?bg*1.1+h*mix(.33,.20,back):mix(vec3(1.),h,mix(.40,.25,back));
   far=night>.5?far*pleat+near*.05:mix(bg,far,pleat*.93);dark=night>.5?dark*pleat+h*near*.12:mix(bg,dark,pleat*.93);
   far+=(night>.5?.22:-.10)*tip*h;dark+=(night>.5?.30:-.12)*tip*h;
   lit=mix(lit,far,calm);gla=mix(gla,dark,calm);
  }
  vec3 ghost=mix(bg,night>.5?bg*1.35+h*.03:mix(bg,h,.05),.9);ghost=mix(ghost,h*(night>.5?.55:.9),rim*.30*(1.-calm));
  float glow=smoothstep(.7,1.,life);vec3 on_=lit*(1.+glow*(.12+.08*sin(t*2.2+seed*30.)))+glow*exp(-d/6.)*.14;
  vec3 m=mix(gla,on_,solid);m=mix(ghost,m,smoothstep(0.,.5,life));
  m=mix(m,night>.5?bg*1.1+m*.20:mix(bg,m,.30),dim);
  vec3 so=night>.5?vec3(1.):vec3(.04,.05,.07);
  float edge=g==0?d:max(d,min(da,dr)>R?min(da,dr):0.);
  m=mix(m,so,sel*(1.-smoothstep(max(1.6*px,.8),max(2.9*px,1.7),edge)));
  if(g==0){float q=r/rr[1];vec3 z=night>.5?vec3(.97,.98,1.)*(1.-.07*q*q):vec3(.05,.06,.08);m=mix(night>.5?bg*1.8:bg*.96,z,smoothstep(.1,.45,life));}
  // the edge of the lifted part catches the light
  if(lift>.003&&g>0){
   vec3 part=raised[min(g,int(wired.w))];float s=min(a-part.x,part.y-a)*r/px/wired.y;on=s>=-.02;s=max(s,0.);
   if(on&&life>.4&&s<60.){float shine=lift*(exp(-s*.55)*.42+exp(-s*.09)*.10)*(.7+.6*gleam);m=night>.5?m+shine*mix(vec3(1.),h,.35):m+shine*.55;}
  }
  cel=m;cov=aa*show;
  vec4 M=texelFetch(C,ivec2(id,4),0);if(M.w>.003){
   float stem=abs(u-(A.x+A.y)*.5)*SP*r,bow=u>=M.y&&u<=M.z?rb-r:1e5;
   line=smoothstep(1.5*thin,.5*thin,min(stem,bow)/px)*show*M.w*(night>.5?.5:.62);hair=h;cov*=1.-M.w;
  }
 }
 vec3 c=cel;
 if(cov<.998){
 // backdrop: light spilling past the edge of the chart, tinted by the line it comes from
 c=bg*(1.+.25*(f-.5)*night);
 // S holds, for each angle, how much of the light there is each family's, and how far out the fan reaches
 vec4 mine=texture(S,vec2(clamp(u,0.,1.),.25));float reach=texture(S,vec2(clamp(u,0.,1.),.75)).x*2000.;
 vec3 spill=(mine.x*hue(0,f)+mine.y*hue(1,f)+mine.z*hue(2,f)+mine.w*hue(3,f)+max(0.,1.-dot(mine,vec4(1.)))*hue(4,f))*exp(-max(r-reach,0.)/210.)*mix(wired.z,1.,smoothstep(reach*.55,reach,r));
 float ang=u<0.?-u:u>1.?u-1.:0.;spill*=exp(-ang*SP*r/120.);float ray=.55;if(max(spill.r,max(spill.g,spill.b))>.03)ray+=.45*beams(vec2(a*46.,t*.11936621+r*.0009));
 c=night>.5?c+spill*spill*.42*ray*bloom+spill*.05*bloom:mix(c,c*.80+spill*.24,.62*bloom*dot(spill,vec3(.5)));
 c=mix(c,cel,cov);
 }
 c=mix(c,hair,line);
 // and it throws a soft shadow on what lies beside it, down and to the right as the light falls
 if(lift>.003&&!on&&g!=0)c=mix(c,night>.5?bg*.35:vec3(.16,.17,.24),haze.y*lift);
 if(wired.x>.003){
  float w=1e5;int n=int(wire.x);
  // step by step inward along the edges of the cells, so that it never crosses a name
  for(int i=1;i<=n;i++){
   vec2 A=way[i],N=i<n?way[i+1]:A;float to=i<n?N.y:wire.y;
   if(r>=A.y&&r<=to)w=min(w,abs(a-A.x)*r);
   if(i<n&&a>=min(A.x,N.x)&&a<=max(A.x,N.x))w=min(w,abs(r-N.y));
  }
  float side=way[1].x<0.?-1.:1.;if(a*side>=way[1].x*side)w=min(w,abs(r-way[1].y));
  if(p.y>way[1].y&&fc.y<wire.w)w=min(w,abs(p.x));
  w/=px;if((fc.x-view.x)*(fc.x-wire.z)<=0.)w=min(w,abs(fc.y-wire.w));
  float dot_=length(p-vec2(sin(way[n].x),-cos(way[n].x))*wire.y)/px;
  float ink=max(smoothstep(1.1*wired.y,.1*wired.y,w)*.58,smoothstep(3.4*wired.y,2.4*wired.y,dot_));
  c=mix(c,night>.5?vec3(1.):vec3(.04,.05,.07),ink*wired.x);
 }
 c+=(h2(fc)-.5)*.014;
 o=vec4(clamp(c,0.,1.),1.);}`
  const sh = (ty, s) => { const x = gl.createShader(ty); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x)); return x }
  let P
  try { P = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(P, 0, 'a'); gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(P)) } catch (e) { console.error(e.message); return null }
  // one: the big triangle stands at place 0 in both, so the same corners serve them
  const make = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); return p }
  const HP = make(vs, hazes), hu = {}; for (const n of ['res', 'view', 'light', 'SP', 't', 'night', 'lift', 'unit', 'raised', 'I']) hu[n] = gl.getUniformLocation(HP, n)
  gl.useProgram(P)
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const la = gl.getAttribLocation(P, 'a'); gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 2, gl.FLOAT, false, 0, 0)
  const U = n => gl.getUniformLocation(P, n), N = cells.length
  const mk = unit => { const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, x); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return x }
  mk(0); mk(1); gl.uniform1i(U('C'), 0); gl.uniform1i(U('I'), 1)
  const AW = 512, aura = new Float32Array(AW * 8), SOFT = Array.from({ length: 9 }, (_, i) => Math.exp(-Math.abs(i - 4) * .35))
  const ROWS = 6, data = new Float32Array(N * ROWS * 4), index = new Float32Array(LW * 16), edge = new Float32Array(LW), rings = new Float32Array(17 * SETS), spans = new Float32Array(3 * (SETS - 1))
  const sized = (unit, w, h, kind, form) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.texImage2D(gl.TEXTURE_2D, 0, kind, w, h, 0, form, gl.FLOAT, null) }
  sized(0, N, ROWS, gl.RGBA32F, gl.RGBA); sized(1, LW, 16, gl.R32F, gl.RED)
  mk(4); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); sized(4, AW, 2, gl.RGBA16F, gl.RGBA); gl.uniform1i(U('S'), 4)
  const hazed = mk(5); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.uniform1i(U('Z'), 5)
  const hf = gl.createFramebuffer(); let hw = 0, hh = 0
  gl.useProgram(HP); gl.uniform1i(hu.I, 1); gl.useProgram(P)
  // From left to right the order of the cells in a ring never changes.
  const rows = Array.from({ length: 16 }, () => []); cells.forEach((c, i) => rows[c.g].push(i)); rows.forEach(a => a.sort((x, y) => cells[x].n - cells[y].n))
  let SP = 4
  // Which cell each angle meets in each ring, and how far out the fan reaches there. Called in every
  // picture while the shape changes, so nothing is made here.
  // sets: the rings of each set. parts: for each set after the first, the cell whose stretch of the fan it rules.
  const layout = (sets, parts, sp) => {
    SP = sp; index.fill(-1); edge.fill(0)
    for (let g = 1; g < 16; g++) {
      let x = 0, before = -1
      for (const i of rows[g]) {
        const c = cells[i]
        if (c.there < .004 || c.a1 - c.a0 < 1e-6) continue
        if (before >= 0) data[(N * 2 + before) * 4 + 2] = i
        before = i; data[(N * 2 + i) * 4 + 2] = -1
        const to = Math.min(LW, Math.ceil(c.a1 * LW))
        if (to > x) index.fill(i, g * LW + x, g * LW + to), x = to
        if (c.way < .5) edge.fill(c.r0 + (c.r1 - c.r0) * c.there + 2000 * c.line, Math.max(0, Math.round(c.a0 * LW)), Math.min(LW, Math.round(c.a1 * LW)))
      }
    }
    // Row 0 keeps the edge of the fan. Behind the fan its light runs together over a few degrees.
    const none = sets[0][2]
    aura.fill(0)
    for (let j = 0; j < AW; j++) {
      let all = 0, reach = 0
      for (let k = -4; k <= 4; k++) {
        const e = edge[Math.max(0, Math.min(LW - 1, Math.round(((j + .5) / AW + k * .012) * LW)))] || none, line = Math.floor(e / 2000), w = SOFT[k + 4]
        if (line < 4) aura[j * 4 + line] += w
        reach += w * (e - line * 2000); all += w
      }
      for (let q = 0; q < 4; q++) aura[j * 4 + q] /= all
      aura[(AW + j) * 4] = reach / all / 2000
    }
    for (let x = 0; x < LW; x++) index[x] = (edge[x] || none) % 2000
    gl.activeTexture(gl.TEXTURE4); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, AW, 2, gl.RGBA, gl.FLOAT, aura)
    gl.activeTexture(gl.TEXTURE1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, LW, 16, gl.RED, gl.FLOAT, index)
    for (let k = 0; k < SETS; k++) { if (sets[k]) rings.set(sets[k], k * 17); if (k) { const c = sets[k] && cells[parts[k - 1]]; spans[k * 3 - 3] = c ? c.a0 : 0; spans[k * 3 - 2] = c ? c.a1 : 0; spans[k * 3 - 1] = c ? 1 : 0 } }
    gl.useProgram(P); gl.uniform1f(u.SP, SP); gl.uniform1fv(u.rr, rings); gl.uniform3fv(u.spans, spans)
  }
  const u = { res: U('res'), view: U('view'), light: U('light'), t: U('t'), night: U('night'), bloom: U('bloom'), cols: U('cols'), bg: U('bg'), SP: U('SP'), rr: U('rr'), spans: U('spans'), wire: U('wire'), wired: U('wired'), way: U('way'), raised: U('raised'), lift: U('lift') }

  // Names are drawn letter by letter from one distance-field sheet: sharp at every zoom, and the
  // same small cost whether the camera moves or not. Canvas text cost up to half a second a redraw.
  const EM = 64, SPREAD = 9
  // A letter knows its cell and its place in the name, in sizes of the type. Where the name stands, along
  // the ring or out from the middle, comes from the cell as it is in this picture. Names that run along
  // a ring follow its curve. slot 0 is the name a cell is giving up, 1 the one it has.
  const tvs = `#version 300 es
precision highp float;precision highp sampler2D;
in vec2 a;in vec4 box;in vec4 uv;in vec4 more;
uniform sampler2D C;uniform vec2 res;uniform vec3 view;uniform float ratio,bloom,night,SP;uniform vec2 atlas;
out vec2 q;out vec4 ink;out float edge;
${FILL}
void main(){
 int id=int(more.x);vec4 A=texelFetch(C,ivec2(id,0),0),B=texelFetch(C,ivec2(id,1),0),D=texelFetch(C,ivec2(id,2),0),K=texelFetch(C,ivec2(id,3),0),K4=texelFetch(C,ivec2(id,4),0);float mixed=K4.x;
 float kind=more.y<.5?K.x:K.z,size=more.y<.5?K.y:K.w,f=size*more.w*view.z/ratio,g=D.w;
 float al=clamp(bloom*17.-g-.8,0.,1.)*smoothstep(1.5,2.8,f/sqrt(more.w)*(g<.5?1.8:1.))*(more.y<.5?1.-smoothstep(0.,.5,mixed):smoothstep(.5,1.,mixed))*B.w*(1.-K4.w);al*=mix(g<.5?0.:.2,1.,smoothstep(0.,.5,B.x));
 float lit=fill(B.x,A.w)*(1.-B.z*.7);
 vec3 c=g<.5?(night>.5?vec3(.027,.031,.039):vec3(1.)):mix(night>.5?vec3(.953,.961,.973):vec3(.043,.051,.067),vec3(.02,.024,.031),smoothstep(.4,.6,lit));
 if(g>.5)al*=1.-B.z*.55;ink=vec4(c,al*(more.z>.5?.74:1.));
 vec2 at=box.xy*size,p;float m=((A.x+A.y)*.5-.5)*SP,mid=(D.x+D.y)*.5,turn=0.;
 if(g<.5)p=at;
 else if(kind<1.5){float up=kind<.5?1.:-1.,R=mid-up*at.y,w=m+up*at.x/R;p=vec2(sin(w),-cos(w))*R;turn=kind<.5?w:w+3.14159265;}
 else{turn=m+(kind<2.5?1.57079633:-1.57079633);float cs=cos(turn),sn=sin(turn);p=vec2(sin(m),-cos(m))*mid+vec2(at.x*cs-at.y*sn,at.x*sn+at.y*cs);}
 float cs=cos(turn),sn=sin(turn);vec2 h=a*box.zw*.5*size;p+=vec2(h.x*cs-h.y*sn,h.x*sn+h.y*cs);
 vec2 s=(p*view.z+view.xy)/res*2.-1.;gl_Position=al<.01?vec4(2.,2.,2.,1.):vec4(s.x,-s.y,0.,1.);
 q=(uv.xy+(a*.5+.5)*uv.zw)/atlas;edge=size*more.w*view.z*${SPREAD * 2}./${EM}.;}`
  // edge is how many screen pixels the sheet's distance range covers at this size.
  const tfs = `#version 300 es
precision highp float;uniform sampler2D T;in vec2 q;in vec4 ink;in float edge;out vec4 o;
void main(){float d=texture(T,q).r-.5,w=max(edge,1.);float a=clamp(d*w+.5+.06*smoothstep(9.,3.,w),0.,1.);if(a<.004)discard;o=vec4(ink.rgb,ink.a*a);}`
  let TP = null, count = 0, tb, va0 = null, va1
  try { TP = gl.createProgram(); gl.attachShader(TP, sh(gl.VERTEX_SHADER, tvs)); gl.attachShader(TP, sh(gl.FRAGMENT_SHADER, tfs)); gl.linkProgram(TP); if (!gl.getProgramParameter(TP, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(TP)) } catch (e) { console.warn(e.message); TP = null }
  let tu
  if (TP) {
    va1 = gl.createVertexArray(); gl.bindVertexArray(va1)
    const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const L0 = gl.getAttribLocation(TP, 'a'); gl.enableVertexAttribArray(L0); gl.vertexAttribPointer(L0, 2, gl.FLOAT, false, 0, 0)
    tb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tb)
    ;['box', 'uv', 'more'].forEach((n, i) => { const l = gl.getAttribLocation(TP, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(l, 1) })
    gl.bindVertexArray(null)
    gl.useProgram(TP); const V = n => gl.getUniformLocation(TP, n)
    tu = { res: V('res'), view: V('view'), ratio: V('ratio'), SP: V('SP'), bloom: V('bloom'), night: V('night'), atlas: V('atlas') }
    gl.uniform1i(V('C'), 0); gl.uniform1i(V('T'), 2)
    const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, x)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.useProgram(P)
  }
  // Small lights, up to 60 of them: [x, y, how wide, family] for each, in pixels.
  const svs = `#version 300 es
in vec2 a;in vec4 at;uniform vec2 res;uniform vec3 tone[5];out vec2 q;out vec3 c;
void main(){q=a;c=tone[int(at.w)];vec2 s=(at.xy+a*at.z)/res*2.-1.;gl_Position=vec4(s.x,-s.y,0.,1.);}`
  const sfs = `#version 300 es
precision highp float;in vec2 q;in vec3 c;uniform float night;out vec4 o;
void main(){float d=length(q);if(d>=1.)discard;float k=clamp(d*4.,0.,1.),a=d<.25?mix(night>.5?.93:1.,.6,k):.6*(1.-d)/.75;vec3 m=mix(night>.5?vec3(1.):c,c,k);o=vec4(m*a,a);}`
  let LP = null, lb, lu, va2
  if (TP) {
    LP = make(svs, sfs); lu = { res: gl.getUniformLocation(LP, 'res'), night: gl.getUniformLocation(LP, 'night'), tone: gl.getUniformLocation(LP, 'tone') }
    va2 = gl.createVertexArray(); gl.bindVertexArray(va2)
    const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    lb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, lb); gl.bufferData(gl.ARRAY_BUFFER, 60 * 16, gl.DYNAMIC_DRAW)
    const l = gl.getAttribLocation(LP, 'at'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(l, 1)
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.useProgram(LP); gl.uniform3fv(lu.tone, new Float32Array(tones)); gl.useProgram(P)
  }
  const glyphs = new Map(); let sheet = null
  const far = 1e10, F = new Float64Array(512), Z = new Float64Array(513), V = new Uint16Array(512)
  const edt1 = (g, o, step, n) => {
    V[0] = 0; Z[0] = -far; Z[1] = far; F[0] = g[o]
    for (let q = 1, k = 0, z = 0; q < n; q++) { F[q] = g[o + q * step]; const q2 = q * q; do { const v = V[k]; z = (F[q] - F[v] + q2 - v * v) / (q - v) / 2 } while (z <= Z[k] && --k > -1); k++; V[k] = q; Z[k] = z; Z[k + 1] = far }
    for (let q = 0, k = 0; q < n; q++) { while (Z[k + 1] < q) k++; const v = V[k], d = q - v; g[o + q * step] = F[v] + d * d }
  }
  const edt = (g, w, h) => { for (let x = 0; x < w; x++) edt1(g, x, w, h); for (let y = 0; y < h; y++) edt1(g, y * w, 1, w) }
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  // Draws every letter that is needed once. Called with all the names there are, when the fan is made.
  const letters = (rows, face) => {
    if (!TP) return
    const fresh = new Set()
    for (const r of rows) for (const ch of r.t) if (ch !== ' ' && !glyphs.has(r.wt + ch)) fresh.add(r.wt + ch)
    if (fresh.size) {
      const all = [...glyphs.keys(), ...fresh], AW = 1024, H = Math.ceil(EM * 1.3) + 2 * SPREAD; let ax = 0, ay = 0
      for (const key of all) { const wt = key.slice(0, 3), ch = key.slice(3); pen.font = `${wt} ${EM}px ${face}`; const m = pen.measureText(ch), l = Math.ceil(m.actualBoundingBoxLeft), w = l + Math.ceil(m.actualBoundingBoxRight) + 2 * SPREAD; if (ax + w > AW) { ax = 0; ay += H } glyphs.set(key, { x: ax, y: ay, w, h: H, l: l + SPREAD, wt, ch }); ax += w }
      const px = new Uint8Array(AW * (ay + H)); pen.canvas.width = 256; pen.canvas.height = H
      for (const p of glyphs.values()) {
        pen.fillStyle = '#000'; pen.fillRect(0, 0, 256, H); pen.fillStyle = '#fff'; pen.textBaseline = 'middle'; pen.textAlign = 'left'; pen.font = `${p.wt} ${EM}px ${face}`; pen.fillText(p.ch, p.l, H / 2)
        const im = pen.getImageData(0, 0, p.w, H).data, out = new Float64Array(p.w * H), inn = new Float64Array(p.w * H)
        for (let k = 0; k < out.length; k++) { const a = im[k * 4] / 255; out[k] = a >= 1 ? 0 : a <= 0 ? far : Math.max(0, .5 - a) ** 2; inn[k] = a <= 0 ? 0 : a >= 1 ? far : Math.max(0, a - .5) ** 2 }
        edt(out, p.w, H); edt(inn, p.w, H)
        for (let y = 0; y < H; y++) for (let x = 0; x < p.w; x++) { const k = y * p.w + x; px[(p.y + y) * AW + p.x + x] = Math.max(0, Math.min(255, Math.round(255 * (.5 - (Math.sqrt(out[k]) - Math.sqrt(inn[k])) / (2 * SPREAD))))) }
      }
      sheet = [AW, ay + H]
      gl.activeTexture(gl.TEXTURE2); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, AW, sheet[1], 0, gl.RED, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D)
    }
  }
  // One name in one of its settings, as a run of letters ready to be copied. Made once. rows: [words, x, y,
  // share of the full size, weight], all in sizes of the type.
  const places = new Map() // where each letter of a row begins, measured once
  const spell = (id, rows, face) => {
    const d = []
    for (const [t, x, y, size, wt] of rows) {
      let at = places.get(wt + t)
      if (!at) {
        pen.font = `${wt} ${EM}px ${face}`; const full = pen.measureText(t).width; let said = ''
        places.set(wt + t, at = Array.from(t, ch => (said += ch, [ch, ch === ' ' ? 0 : pen.measureText(said).width - pen.measureText(ch).width - full / 2])))
      }
      const z = size / EM
      for (const [ch, x0] of at) {
        if (ch === ' ') continue
        const p = glyphs.get(wt + ch)
        d.push(x + (x0 - p.l + p.w / 2) * z, y, p.w * z, p.h * z, p.x, p.y, p.w, p.h, id, 1, wt < 500 ? 1 : 0, size)
      }
    }
    return new Float32Array(d)
  }
  // Which names are on show: [letters from spell, slot] for each. Their places come from the cells.
  let store = new Float32Array(0)
  const names = (runs) => {
    if (!TP) return
    let n = 0; for (const [run] of runs) n += run.length
    if (store.length < n) store = new Float32Array(Math.ceil(n * 1.2 / 12) * 12)
    n = 0; for (const [run, slot] of runs) { store.set(run, n); for (let k = n + 9; k < n + run.length; k += 12) store[k] = slot; n += run.length }
    gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.bufferData(gl.ARRAY_BUFFER, store.subarray(0, n), gl.DYNAMIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, b); count = n / 12
  }
  let fb = null, ft = null, fw = 0, fh = 0
  const target = (w, h) => {
    if (!fb) { fb = gl.createFramebuffer(); ft = gl.createTexture() }
    if (w > fw || h > fh) {
      fw = Math.max(w, fw); fh = Math.max(h, fh)
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, ft); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ft, 0)
    }
  }
  return {
    layout, letters, spell, names, hasNames: () => !!TP,
    // q is the share of full resolution used for the glass while things move; text: draw the names here.
    // fresh: something about the cells changed since the last picture. wire: the way from the cell
    // the words below belong to, angle and radius for each ring, the place of the words, and how much shows.
    draw(v, L, t, night, bloom, cols, bg, q, text, ratio, fresh, wire, sparks, lights) {
      const W = canvas.width, H = canvas.height, w = Math.max(1, Math.round(W * q)), h = Math.max(1, Math.round(H * q)), low = q < 1
      if (fresh) {
        for (let i = 0; i < N; i++) {
          const c = cells[i]; let k = i * 4
          data[k] = c.a0; data[k + 1] = c.a1; data[k + 2] = c.line; data[k + 3] = c.proof; k += N * 4
          data[k] = c.life; data[k + 1] = c.sel; data[k + 2] = c.dim; data[k + 3] = c.there; k += N * 4
          data[k] = c.r0; data[k + 1] = c.r1; data[k + 3] = c.g; k += N * 4
          data[k] = c.was & 3; data[k + 1] = c.wasSize; data[k + 2] = c.kind & 3; data[k + 3] = c.size; k += N * 4
          data[k] = c.mix; data[k + 1] = c.from; data[k + 2] = c.to; data[k + 3] = c.way; k += N * 4
          data[k] = c.lum; data[k + 1] = c.leaf; data[k + 2] = c.size
        }
        gl.activeTexture(gl.TEXTURE0); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, ROWS, gl.RGBA, gl.FLOAT, data)
      }
      // the small picture first
      const sw = Math.ceil(w / 4), sh_ = Math.ceil(h / 4)
      gl.activeTexture(gl.TEXTURE5)
      if (sw !== hw || sh_ !== hh) { hw = sw; hh = sh_; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB10_A2, hw, hh, 0, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV, null); gl.bindFramebuffer(gl.FRAMEBUFFER, hf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, hazed, 0) }
      gl.bindFramebuffer(gl.FRAMEBUFFER, hf); gl.disable(gl.BLEND); gl.useProgram(HP); gl.viewport(0, 0, hw, hh)
      gl.uniform2f(hu.res, hw, h / 4); gl.uniform1f(hu.unit, 4); gl.uniform3f(hu.view, v[0] * q, v[1] * q, v[2] * q); gl.uniform2f(hu.light, L[0] * q, L[1] * q); gl.uniform1f(hu.SP, SP); gl.uniform1f(hu.t, t); gl.uniform1f(hu.night, night); gl.uniform1f(hu.lift, wire.lift)
      if (wire.lift > .003) gl.uniform3fv(hu.raised, wire.raised)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      if (low) target(W, H)
      gl.bindFramebuffer(gl.FRAMEBUFFER, low ? fb : null); gl.disable(gl.BLEND); gl.useProgram(P)
      gl.viewport(0, 0, w, h); gl.uniform2f(u.res, w, h); gl.uniform3f(u.view, v[0] * q, v[1] * q, v[2] * q); gl.uniform2f(u.light, L[0] * q, L[1] * q); gl.uniform1f(u.t, t); gl.uniform1f(u.night, night); gl.uniform1f(u.bloom, bloom); gl.uniform3fv(u.cols, cols); gl.uniform3fv(u.bg, bg); gl.uniform4f(u.wire, wire.n, wire.r, wire.x * q, wire.y * q); gl.uniform4f(u.wired, wire.show, ratio * q, wire.rays, wire.deep); gl.uniform2fv(u.way, wire.way); gl.uniform1f(u.lift, wire.lift); if (wire.lift > .003) gl.uniform3fv(u.raised, wire.raised); gl.drawArrays(gl.TRIANGLES, 0, 3)
      if (low) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, w, h, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, null) }
      if (!text || !TP || !count) return
      gl.viewport(0, 0, W, H); gl.useProgram(TP); gl.bindVertexArray(va1); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE)
      gl.uniform2f(tu.res, W, H); gl.uniform3f(tu.view, v[0], v[1], v[2]); gl.uniform1f(tu.ratio, ratio); gl.uniform1f(tu.SP, SP); gl.uniform1f(tu.bloom, bloom); gl.uniform1f(tu.night, night); gl.uniform2f(tu.atlas, sheet[0], sheet[1])
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count)
      if (lights) {
        gl.useProgram(LP); gl.bindVertexArray(va2); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform2f(lu.res, W, H); gl.uniform1f(lu.night, night)
        gl.bindBuffer(gl.ARRAY_BUFFER, lb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, sparks, 0, lights * 4); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, lights)
      }
      gl.bindVertexArray(null)
    }
  }
}
