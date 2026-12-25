// The fan: a WebGL2 fragment shader that draws every ancestor as a cell of lit or dark glass.
// Cell geometry and state live in a small float texture, so edges stay sharp at any zoom.
window.Glass = function (canvas, cells, rr, SP) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' })
  if (!gl) return null
  // How filled a cell is. life: 0 not born, .5 not dated or over, 1 alive. In between it goes evenly,
  // so a change of year never shows as a flash.
  const FILL = `float fill(float life,float proof){return life<.5?proof*smoothstep(.2,.5,life):mix(proof,1.,smoothstep(.5,.95,life));}`
  const LW = 2048, vs = `#version 300 es
in vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`
  const fs = `#version 300 es
precision highp float;precision highp sampler2D;
uniform vec2 res;uniform vec3 view;uniform vec2 light;uniform float SP,t,night,bloom;uniform float rr[17];uniform vec3 cols[10];uniform vec3 bg;
uniform sampler2D C;uniform sampler2D I;out vec4 o;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
// t comes round to its start after 628 seconds, so what drifts goes round a wide circle in that time.
float flow(vec2 p){vec2 w=vec2(cos(t*.01),sin(t*.01));float n=ns(p+w*5.);return ns(p*1.7+n*2.4+w.yx*vec2(6.,-6.));}
float beams(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);float a=mod(i.y,75.),b=mod(i.y+1.,75.);return mix(mix(h2(vec2(i.x,a)),h2(vec2(i.x+1.,a)),f.x),mix(h2(vec2(i.x,b)),h2(vec2(i.x+1.,b)),f.x),f.y);}
${FILL}
vec3 hue(int l,float k){return mix(cols[l*2],cols[l*2+1],clamp(k,0.,1.));}
void main(){
 vec2 fc=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y);vec2 p=(fc-view.xy)/view.z;float px=1./view.z;
 float r=length(p),a=atan(p.x,-p.y),u=(a+SP*.5)/SP;int g=-1;for(int i=0;i<16;i++)if(r>=rr[i]&&r<rr[i+1]){g=i;break;}
 int id=-1;vec4 A=vec4(0.),B=vec4(0.);
 if(g==0){id=0;A=texelFetch(C,ivec2(0,0),0);B=texelFetch(C,ivec2(0,1),0);}
 else if(g>0&&u>=0.&&u<=1.){int k=int(texelFetch(I,ivec2(int(u*${LW}.),g),0).r);
  for(int j=0;j<8;j++){if(k<0)break;A=texelFetch(C,ivec2(k,0),0);if(u<A.x)break;if(u<=A.y){id=k;B=texelFetch(C,ivec2(k,1),0);break;}k=int(texelFetch(C,ivec2(k,2),0).x);}}
 float f=flow(p*.0023);
 vec3 cel=vec3(0.);float cov=0.;
 if(id>=0){
  float life=B.x,sel=B.y,dim=B.z,seed=h1(float(id)+3.);int ln=int(A.z+.5);float proof=A.w;
  float da=g==0?1e4:min(u-A.x,A.y-u)*SP*r,dr=min(g==0?1e4:r-rr[g],rr[g+1]-r);
  float gap=max(.9,.55*px);da-=gap;dr-=gap;float wd=(A.y-A.x)*SP*r;float R=g==0?0.:min(7.,wd*.22);
  float d=R-length(max(vec2(R)-vec2(da,dr),0.));if(g==0)d=rr[1]-gap-r;d=min(d,min(da,dr));
  float aa=smoothstep(-.5*px,.6*px,d);
  float show=smoothstep(0.,1.,clamp(bloom*17.-float(g)-.6*seed,0.,1.));
  float rad=clamp((r-rr[g])/(rr[g+1]-rr[g]),0.,1.);
  float k=.62*f+.30*rad+.18*seed+.25*min(r/1060.,1.2)-.12;vec3 h=hue(ln,k);
  vec2 lv=(light-fc)/res.y;float near=exp(-dot(lv,lv)*7.);
  float solid=fill(life,proof);
  // Light on its way out through the glass from the middle, ring after ring. It keeps to the edges
  // of a cell, so it never passes behind a name.
  float gleam=pow(.5+.5*cos(r*.0135-t*.62+2.6*sin(a*1.5+t*.05)+.8*seed),10.);
  // lit cell
  vec3 lit=h*(.86+.22*rad+.10*f)+near*.10;lit+=smoothstep(3.2*px+.8,0.,d)*(.16+.3*gleam)+exp(-d/5.)*.10*gleam;
  // glass cell: dark tint, bright rim, sheen under the pointer
  float rim=smoothstep(max(1.5*px,1.1),0.,d),fall=exp(-d/11.);
  vec3 gla=night>.5?bg*1.2+h*(.115+.11*rad*rad+.20*near)+h*fall*.17:mix(vec3(1.),h,.17+.12*rad+.10*near)-fall*.035;
  gla+=(night>.5?h:h-1.)*fall*gleam*(night>.5?.34:.22);gla=mix(gla,night>.5?h*(.95+.75*gleam):h*(.80-.2*gleam),rim*(night>.5?.62+.25*gleam:.7));
  vec3 ghost=mix(bg,night>.5?bg*1.35+h*.03:mix(bg,h,.05),.9);ghost=mix(ghost,h*(night>.5?.55:.9),rim*.30);
  float glow=smoothstep(.7,1.,life);vec3 on_=lit*(1.+glow*(.12+.08*sin(t*2.2+seed*30.)))+glow*exp(-d/6.)*.14;
  vec3 m=mix(gla,on_,solid);m=mix(ghost,m,smoothstep(0.,.5,life));
  m=mix(m,night>.5?bg*1.1+m*.20:mix(bg,m,.30),dim);
  vec3 so=night>.5?vec3(1.):vec3(.04,.05,.07);
  float edge=g==0?d:max(d,min(da,dr)>R?min(da,dr):0.);
  m=mix(m,so,sel*(1.-smoothstep(max(1.6*px,.8),max(2.9*px,1.7),edge)));
  if(g==0){float q=r/rr[1];vec3 z=night>.5?vec3(.97,.98,1.)*(1.-.07*q*q):vec3(.05,.06,.08);m=mix(night>.5?bg*1.8:bg*.96,z,smoothstep(.1,.45,life));}
  cel=m;cov=aa*show;
 }
 vec3 c=cel;
 if(cov<.998){
 // backdrop: light spilling past the edge of the chart, tinted by the line it comes from
 c=bg*(1.+.25*(f-.5)*night);
 float uu=clamp(u,0.,.9999);float e=texelFetch(I,ivec2(int(uu*${LW}.),0),0).r;float ln0=floor(e/2000.);e-=ln0*2000.;
 vec3 spill=vec3(0.);float ws=0.;for(int j=-4;j<=4;j++){float q=clamp(uu+float(j)*.012,0.,.9999);float ee=texelFetch(I,ivec2(int(q*${LW}.),0),0).r;float l=floor(ee/2000.);ee-=l*2000.;float w=exp(-abs(float(j))*.35);spill+=w*hue(int(l),f)*exp(-max(r-ee,0.)/210.);ws+=w;}
 spill/=ws;float ang=u<0.?-u:u>1.?u-1.:0.;spill*=exp(-ang*SP*r/120.);float ray=.55+.45*beams(vec2(a*46.,t*.11936621+r*.0009));
 c=night>.5?c+spill*spill*.42*ray*bloom+spill*.05*bloom:mix(c,c*.80+spill*.24,.62*bloom*dot(spill,vec3(.5)));
 c=mix(c,cel,cov);
 }
 c+=(h2(fc)-.5)*.014;
 o=vec4(clamp(c,0.,1.),1.);}`
  const sh = (ty, s) => { const x = gl.createShader(ty); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x)); return x }
  let P
  try { P = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(P)) } catch (e) { console.error(e.message); return null }
  gl.useProgram(P)
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const la = gl.getAttribLocation(P, 'a'); gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 2, gl.FLOAT, false, 0, 0)
  const U = n => gl.getUniformLocation(P, n), N = cells.length
  const mk = unit => { const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, x); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return x }
  mk(0); mk(1); gl.uniform1i(U('C'), 0); gl.uniform1i(U('I'), 1)
  const data = new Float32Array(N * 3 * 4)
  const layout = (rrs, sp) => {
    SP = sp; rr = rrs
    const rows = Array.from({ length: 16 }, () => []); cells.forEach((c, i) => { if (!c.off) rows[c.g].push(i) }); rows.forEach(a => a.sort((x, y) => cells[x].a0 - cells[y].a0))
    const I = new Float32Array(LW * 16).fill(-1), out = new Float32Array(LW)
    rows.forEach((row, g) => { row.forEach((i, j) => { data.set([row[j + 1] ?? -1, 0, 0, 0], (N * 2 + i) * 4) }); if (!g) return; let j = 0; for (let x = 0; x < LW; x++) { while (j < row.length && cells[row[j]].a1 <= x / LW) j++; I[g * LW + x] = row[j] ?? -1; if (row[j] != null && cells[row[j]].a0 <= (x + .5) / LW) out[x] = rr[g + 1] + 2000 * cells[row[j]].line } })
    I.set(out.map(v => v || rr[2]), 0)
    gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, LW, 16, 0, gl.RED, gl.FLOAT, I)
    gl.useProgram(P); gl.uniform1f(U('SP'), SP); gl.uniform1fv(U('rr'), new Float32Array(rr))
  }
  layout(rr, SP)
  const u = { res: U('res'), view: U('view'), light: U('light'), t: U('t'), night: U('night'), bloom: U('bloom'), cols: U('cols'), bg: U('bg') }

  // Names are drawn letter by letter from one distance-field sheet: sharp at every zoom, and the
  // same small cost whether the camera moves or not. Canvas text cost up to half a second a redraw.
  const EM = 64, SPREAD = 9
  const tvs = `#version 300 es
precision highp float;precision highp sampler2D;
in vec2 a;in vec4 box;in vec4 uv;in vec4 more;
uniform sampler2D C;uniform vec2 res;uniform vec3 view;uniform float ratio,bloom,night;uniform vec2 atlas;
out vec2 q;out vec4 ink;out float edge;
${FILL}
void main(){
 int id=int(more.y);vec4 A=texelFetch(C,ivec2(id,0),0),B=texelFetch(C,ivec2(id,1),0);float g=more.z,f=abs(more.w)*view.z/ratio,thin=more.w<0.?.74:1.;
 float al=clamp(bloom*17.-g-.8,0.,1.)*smoothstep(2.2,3.6,f);al*=mix(g<.5?0.:.2,1.,smoothstep(0.,.5,B.x));
 float lit=fill(B.x,A.w)*(1.-B.z*.7);
 vec3 c=g<.5?(night>.5?vec3(.027,.031,.039):vec3(1.)):mix(night>.5?vec3(.953,.961,.973):vec3(.043,.051,.067),vec3(.02,.024,.031),smoothstep(.4,.6,lit));
 if(g>.5)al*=1.-B.z*.55;ink=vec4(c,al*thin);
 float cs=cos(more.x),sn=sin(more.x);vec2 p=a*box.zw*.5;p=vec2(p.x*cs-p.y*sn,p.x*sn+p.y*cs)+box.xy;
 vec2 s=(p*view.z+view.xy)/res*2.-1.;gl_Position=al<.01?vec4(2.,2.,2.,1.):vec4(s.x,-s.y,0.,1.);
 q=(uv.xy+(a*.5+.5)*uv.zw)/atlas;edge=abs(more.w)*view.z*${SPREAD * 2}./${EM}.;}`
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
    tu = { res: V('res'), view: V('view'), ratio: V('ratio'), bloom: V('bloom'), night: V('night'), atlas: V('atlas') }
    gl.uniform1i(V('C'), 0); gl.uniform1i(V('T'), 2)
    const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, x)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.useProgram(P)
  }
  // rows: [{ i, g, cx, cy, x, y, r, f, t, wt }] in chart units.
  const glyphs = new Map(), lines = new Map(); let sheet = null
  const far = 1e10, F = new Float64Array(512), Z = new Float64Array(513), V = new Uint16Array(512)
  const edt1 = (g, o, step, n) => {
    V[0] = 0; Z[0] = -far; Z[1] = far; F[0] = g[o]
    for (let q = 1, k = 0, z = 0; q < n; q++) { F[q] = g[o + q * step]; const q2 = q * q; do { const v = V[k]; z = (F[q] - F[v] + q2 - v * v) / (q - v) / 2 } while (z <= Z[k] && --k > -1); k++; V[k] = q; Z[k] = z; Z[k + 1] = far }
    for (let q = 0, k = 0; q < n; q++) { while (Z[k + 1] < q) k++; const v = V[k], d = q - v; g[o + q * step] = F[v] + d * d }
  }
  const edt = (g, w, h) => { for (let x = 0; x < w; x++) edt1(g, x, w, h); for (let y = 0; y < h; y++) edt1(g, y * w, 1, w) }
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const names = (rows, face) => {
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
    const d = []
    for (const r of rows) {
      const key = r.wt + r.t; let at = lines.get(key)
      if (!at) { pen.font = `${r.wt} ${EM}px ${face}`; const full = pen.measureText(r.t).width; at = [...r.t].map((ch, k, a) => [ch, pen.measureText(a.slice(0, k + 1).join('')).width - pen.measureText(ch).width - full / 2]); lines.set(key, at) }
      const z = r.f / EM, cs = Math.cos(r.r), sn = Math.sin(r.r)
      for (const [ch, x0] of at) { if (ch === ' ') continue; const p = glyphs.get(r.wt + ch), x = r.x + (x0 - p.l + p.w / 2) * z, y = r.y; d.push(r.cx + x * cs - y * sn, r.cy + x * sn + y * cs, p.w * z, p.h * z, p.x, p.y, p.w, p.h, r.r, r.i, r.g, r.wt < 500 ? -r.f : r.f) }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, b); count = d.length / 12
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
    layout, names, hasNames: () => !!TP && count > 0,
    // q is the share of full resolution used for the glass while things move; text: draw the names here.
    // fresh: something about the cells changed since the last picture.
    draw(v, L, t, night, bloom, cols, bg, q = 1, text = false, ratio = 1, fresh = true) {
      const W = canvas.width, H = canvas.height, w = Math.max(1, Math.round(W * q)), h = Math.max(1, Math.round(H * q)), low = q < 1
      if (fresh) for (let i = 0, k = 0, m = N * 4; i < N; i++) { const c = cells[i]; data[k++] = c.a0; data[k++] = c.a1; data[k++] = c.line; data[k++] = c.proof; data[m++] = c.life; data[m++] = c.sel; data[m++] = c.dim; data[m++] = c.leaf ? 1 : 0 }
      if (fresh) { gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, N, 3, 0, gl.RGBA, gl.FLOAT, data) }
      if (low) target(W, H)
      gl.bindFramebuffer(gl.FRAMEBUFFER, low ? fb : null); gl.disable(gl.BLEND); gl.useProgram(P)
      gl.viewport(0, 0, w, h); gl.uniform2f(u.res, w, h); gl.uniform3f(u.view, v[0] * q, v[1] * q, v[2] * q); gl.uniform2f(u.light, L[0] * q, L[1] * q); gl.uniform1f(u.t, t); gl.uniform1f(u.night, night); gl.uniform1f(u.bloom, bloom); gl.uniform3fv(u.cols, cols); gl.uniform3fv(u.bg, bg); gl.drawArrays(gl.TRIANGLES, 0, 3)
      if (low) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, w, h, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, null) }
      if (!text || !TP || !count) return
      gl.viewport(0, 0, W, H); gl.useProgram(TP); gl.bindVertexArray(va1); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE)
      gl.uniform2f(tu.res, W, H); gl.uniform3f(tu.view, v[0], v[1], v[2]); gl.uniform1f(tu.ratio, ratio); gl.uniform1f(tu.bloom, bloom); gl.uniform1f(tu.night, night); gl.uniform2f(tu.atlas, sheet[0], sheet[1])
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count); gl.bindVertexArray(null)
    }
  }
}
