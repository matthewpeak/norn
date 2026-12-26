import { release, sharpness } from "./shared.js"
import { ease } from "./ease.js"

// The texture encodes actual Natural Earth land in red and national borders in green.
// Inverse orthographic projection on the GPU keeps the map and route positions aligned.
// Works in short steps, so it can be done ahead of time without holding up a frame.
export function* worldMask(topology) {
  const mask = document.createElement("canvas")
  mask.width = 4096
  mask.height = 2048
  const g = mask.getContext("2d")
  const { scale, translate } = topology.transform
  const lines = topology.arcs.map((arc) => {
    let x = 0,
      y = 0
    return arc.map(([a, b]) => [
      ((180 + translate[0] + (x += a) * scale[0]) * 4096) / 360,
      ((90 - translate[1] - (y += b) * scale[1]) * 2048) / 180,
    ])
  })
  g.fillStyle = "#000"
  g.fillRect(0, 0, 4096, 2048)
  g.fillStyle = "#f00"
  g.strokeStyle = "#0f0"
  g.lineWidth = 1.15
  const countries = []
  let n = 0
  for (const shape of topology.objects.countries.geometries) {
    const polys = shape.type === "Polygon" ? [shape.arcs] : shape.arcs
    for (const poly of polys) {
      const path = new Path2D()
      for (const ring of poly) {
        let start = true
        for (const id of ring) {
          const arc = id < 0 ? lines[~id].slice().reverse() : lines[id]
          for (const [x, y] of arc) {
            if (start) path.moveTo(x, y)
            else path.lineTo(x, y)
            start = false
          }
        }
        path.closePath()
      }
      countries.push(path)
      g.fill(path, "evenodd")
      if (!(++n % 40)) yield
    }
  }
  g.globalCompositeOperation = "lighter"
  for (const path of countries) {
    g.stroke(path)
    if (!(++n % 40)) yield
  }
  return mask
}
const sphereShader = `
varying vec2 uv0;
uniform sampler2D atlas;
uniform vec2 dims,center;
uniform float radius,lat,lon,day,lightGain,zoom,alone;
uniform float calm;
uniform vec4 ends;
const float PI=3.14159265;
float hash(vec2 x){vec3 p=fract(x.xyx*vec3(.1031,.1030,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float noise(vec2 x){
  vec2 i=floor(x),u=fract(x);u=u*u*(3.-2.*u);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);
}
vec3 stars(vec2 px,float s){
  vec2 base=px/s,k=floor(base);
  float a=pow(hash(k),7.);
  float d=length((fract(base)-.13-.74*vec2(hash(k+34.),hash(k+80.)))*s);
  return vec3(.71,.83,1.)*a*(.82*exp(-2.1*d*d)+.08*exp(-.1*d*d));
}
// While one journey is chosen the light stays along it and the rest of the globe steps back.
float away(vec2 px){
  vec2 a=ends.xy,ab=ends.zw-a;
  float size=length(ab),t=clamp(dot(px-a,ab)/max(1.,size*size),0.,1.);
  return smoothstep(.1*size+30.,.75*size+190.,length(px-a-ab*t));
}
void main(){
  float calm0=calm*alone;
  vec2 px=uv0*dims,p=(px-center)/radius;
  float far=calm0*away(px);
  float d=length(p);
  vec3 bg=mix(vec3(.024,.027,.039),vec3(.977,.974,.961),day);
  vec3 sky=bg;
  if(d>1.)sky+=(stars(px,19.)+stars(px,31.)+stars(px,11.)*.47)*(1.-day);
  float sun=.24+.76*pow(max(dot(p,vec2(-.35,.94)),0.),3.);
  float edge=abs(1.-d)*radius;
  vec3 air=mix(vec3(.24,.51,1.),vec3(.08,.37,.76),day);
  vec3 rim=edge>260.?vec3(0.):air*(.33*exp(-edge/13.)+.15*exp(-edge/42.)+.57*exp(-edge/2.2))*sun*(1.-.5*calm0);
  sky+=rim*mix(1.,-.34,day);
  vec3 c=sky;
  if(d<=1.){
    float z=sqrt(max(0.,1.-d*d));
    float a=atan(p.x,z*cos(lat)-p.y*sin(lat))+lon;
    float b=asin(clamp(p.y*cos(lat)+z*sin(lat),-1.,1.));
    vec2 st=vec2(fract(.5+a/(2.*PI)),.5+b/PI);
    // Close up, one point of the map image covers many pixels. Its soft edge is then read between the
    // points and cut where land and water are even, so the coast stays a clean line at any distance.
    vec2 texel=st*vec2(4096.,2048.)-.5,cell=fract(texel);
    float near=smoothstep(1.5,3.,zoom);
    vec2 geo=texture2D(atlas,mix(st,(floor(texel)+.5+cell*cell*cell*(cell*(cell*6.-15.)+10.))/vec2(4096.,2048.),near)).rg;
    float grain0=.5/max(1.,radius/652.); // half a pixel, in points of the map image
    float land=mix(geo.x,smoothstep(.5-grain0*1.6,.5+grain0*1.6,geo.x),near);
    geo.y*=1.-near; // from here on the borders are drawn as lines
    float broad=textureLod(atlas,st,4.).r;
    float shore=textureLod(atlas,st,1.6).r;
    float coast=mix(max(0.,abs(textureLod(atlas,st,2.9).r-land)-.03),1.5*max(0.,.62-abs(shore-.5)*1.7)*(.35+.65*land),near);
    vec2 meridian=abs(fract(st*vec2(24.,12.)+.5)-.5);
    float grid=1.-smoothstep(0.,.009/max(1.,zoom*.6),min(meridian.x,meridian.y));
    float polar=pow(1.-z,2.);
    vec2 pt=st*vec2(960.,480.);
    // The points of light divide as the globe comes closer, so they stay points.
    float level=max(0.,log2(max(1.,zoom/1.25)));
    vec2 p0=pt*exp2(floor(level)),p1=p0*2.;
    float mixer=smoothstep(.15,.85,fract(level));
    float dots=mix(1.-smoothstep(.135,.32,length(fract(p0)-.5)),1.-smoothstep(.135,.32,length(fract(p1)-.5)),mixer)*smoothstep(.1,.64,z);
    float dust=near<1.?mix(hash(floor(p0)),hash(floor(p1)),mixer):0.;
    // Seen from close by, the points are fine and even, like the screen of a print. Bright ones among
    // them would read as squares.
    dots*=mix(1.,.62,near);
    dust=mix(dust,.52,near);
    // Close up two layers of noise are enough. Only one of the two grounds is worked out, but for the
    // short stretch where one turns into the other.
    float terrain=0.;
    if(near<1.)terrain=.37*noise(pt*.087)+.26*noise(pt*.212)+.25*noise(pt*.53)+.12*noise(pt*2.);
    if(near>0.)terrain=mix(terrain,.58*noise(pt*.13)+.42*noise(pt*.47+7.),near);
    float ambient=clamp(.77+.29*p.y-.31*p.x,0.,1.2);
    vec3 night=vec3(.013,.023,.05)+vec3(.028,.053,.109)*(.65+.3*terrain+.25*p.y);
    night+=vec3(.025,.065,.15)*broad+vec3(.022,.044,.086)*grid;
    night+=land*vec3(.074,.148,.245)*(.15+terrain*.92)*mix(1.,.72,smoothstep(2.,9.,zoom));
    night+=vec3(.17,.31,.50)*land*dots*(.19+1.3*pow(dust,3.))*mix(1.,.5,smoothstep(2.,9.,zoom));
    night+=vec3(.22,.40,.68)*(.76*coast+.27*geo.y)*mix(1.,.45,smoothstep(3.,9.,zoom));
    night+=vec3(.61,.77,1.)*pow(terrain,4.)*land*pow(dust,9.)*3.4*mix(1.,dots,near);
    // Water deepens away from the shore.
    night-=vec3(.004,.010,.022)*near*(1.-land)*(1.-broad);
    night*=ambient*lightGain*(1.-.12*calm0-.42*far);
    night+=rim+(pow(1.-z,4.)*vec3(.18,.44,.75)+vec3(.014,.07,.19)*polar)*(1.-.45*calm0);
    vec3 pale=vec3(.83,.89,.955)+.04*terrain-.1*grid;
    pale=mix(pale,vec3(.97,.98,.99)-.05*terrain-.08*dots-.22*geo.y-mix(.23,.1,near)*coast,land);
    pale-=polar*vec3(.28,.18,.07)*(1.-.45*calm0);
    pale=mix(pale,vec3(.945,.952,.962),.5*far);
    c=mix(night,pale,day);
    c+=.48*vec3(.72,.94,1.)*exp(-edge/1.25)*(1.-.45*calm0);
  }
  float grain=(hash(px)-.5)*.022;
  float fade=smoothstep(0.,.036,uv0.y)*smoothstep(0.,.04,1.-uv0.y);
  gl_FragColor=vec4(mix(bg,c+grain,fade),1.);
}
`
// Borders are drawn by the graphics chip from geometry that never changes, so turning the globe
// costs the page nothing. Each stretch of a line is a thin rectangle set up in the shader.
const lineVertex = `
attribute vec3 ahead;
uniform vec2 dims,center;
uniform float radius,width,fine;
uniform vec4 aim;
varying float edge,front;
vec3 turn(vec3 v){float q=v.x*aim.z+v.z*aim.w;return vec3(v.x*aim.w-v.z*aim.z,v.y*aim.y-q*aim.x,v.y*aim.x+q*aim.y);}
void main(){
  vec3 a=turn(position),b=turn(ahead);
  vec2 run=(b.xy-a.xy)*radius,n=vec2(-run.y,run.x)/max(1e-4,length(run));
  vec3 at=mix(a,b,uv.x);
  edge=uv.y*(width*.5+fine);
  front=at.z;
  vec2 px=center+at.xy*radius+n*edge;
  gl_Position=min(a.z,b.z)<0.?vec4(2.,2.,2.,1.):vec4(px/dims*2.-1.,0.,1.);
}
`
const lineFragment = `
uniform vec3 color;
uniform float width,fine,alpha;
varying float edge,front;
void main(){gl_FragColor=vec4(color,alpha*smoothstep(.0,.1,front)*clamp((width*.5+fine-abs(edge))/fine,0.,1.));}
`
// One mesh for each part of the world, so a close view passes over the parts that are out of sight.
// The four corners are shared by every stretch, which brings only its two ends.
const PART = (30 * Math.PI) / 180
function borderMeshes(T, arcs, shared, corners) {
  const parts = new Map()
  for (const a of arcs) {
    const key = Math.floor(Math.asin(a.mid[1]) / PART) * 64 + Math.floor(Math.atan2(a.mid[0], a.mid[2]) / PART)
    if (!parts.has(key)) parts.set(key, [])
    parts.get(key).push(a)
  }
  const material = new T.ShaderMaterial({
    uniforms: { ...shared, width: { value: 1 }, alpha: { value: 0 }, color: { value: [0, 0, 0] } },
    vertexShader: lineVertex,
    fragmentShader: lineFragment,
    side: T.DoubleSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  // This cut of Three leaves out the instanced classes, but its renderer knows them by these marks.
  const each = (data) => Object.assign(new T.Float32BufferAttribute(data, 3), { isInstancedBufferAttribute: true, meshPerAttribute: 1 })
  const meshes = [...parts.values()].map((part) => {
    let n = 0
    const mid = [0, 0, 0]
    for (const a of part) {
      n += a.xyz.length / 3 - 1
      for (let d = 0; d < 3; d++) mid[d] += a.mid[d]
    }
    const size = Math.hypot(...mid) || 1
    for (let d = 0; d < 3; d++) mid[d] /= size
    const from = new Float32Array(n * 3),
      to = new Float32Array(n * 3)
    let at = 0,
      reach = 0
    for (const { xyz } of part) {
      from.set(xyz.subarray(0, xyz.length - 3), at)
      to.set(xyz.subarray(3), at)
      at += xyz.length - 3
      for (let i = 0; i < xyz.length; i += 3) reach = Math.max(reach, Math.hypot(xyz[i] - mid[0], xyz[i + 1] - mid[1], xyz[i + 2] - mid[2]))
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute("position", each(from))
    geo.setAttribute("ahead", each(to))
    geo.setAttribute("uv", corners.uv)
    geo.setIndex(corners.index)
    Object.assign(geo, { isInstancedBufferGeometry: true, instanceCount: n })
    const mesh = new T.Mesh(geo, material)
    mesh.frustumCulled = false
    return Object.assign(mesh, { mid, reach })
  })
  return { meshes, material }
}
// The journeys and the lights of the family, drawn by the graphics chip from geometry that stays the
// same while the globe turns or comes closer. Only a choice, a group or a year changes it.
const turning = "vec3 turn(vec3 v){float q=v.x*aim.z+v.z*aim.w;return vec3(v.x*aim.w-v.z*aim.z,v.y*aim.y-q*aim.x,v.y*aim.x+q*aim.y);}"
// how: bend, slant, kind (0 broken, 1 thin, 2 whole, 3 unlit), known people.  state: strength (-1 not
// there, 0 a hair, 1 in full) and kin (0 others, 1 related to the chosen one, 2 the chosen one itself).
const threadVertex = `
attribute vec3 ahead,tone;
attribute vec4 how;
attribute vec2 state;
uniform vec2 dims,center;
uniform float radius;
uniform vec4 aim;
varying float edge,run,deep,strands;
varying vec3 color;
varying vec4 way;
varying vec2 now;
${turning}
void main(){
  vec3 a=turn(position),b=turn(ahead);
  deep=min(1.,min(a.z,b.z)*9.);
  color=tone;way=how;now=state;
  vec2 A=center+a.xy*radius,B=center+b.xy*radius,ab=B-A;
  float size=length(ab),t=uv.x,u=1.-t;
  vec2 C=(A+B)*.5+vec2(how.y*size,min(.42*size,dims.y*.36)*how.x);
  vec2 d=u*(C-A)+t*(B-C),n=vec2(-d.y,d.x)/max(1e-4,length(d));
  run=0.;
  for(int i=0;i<10;i++){float k=t*(float(i)+.5)*.1;run+=length((1.-k)*(C-A)+k*(B-C))*t*.2;}
  strands=2.*t*u*abs(n.y)*min(1.,size/120.);
  edge=uv.y*(state.x>.02?10.:2.);
  vec2 px=u*u*A+2.*t*u*C+t*t*B+n*edge;
  gl_Position=state.x<0.||min(a.z,b.z)<.02||size<4.?vec4(2.,2.,2.,1.):vec4(px/dims*2.-1.,0.,1.);
}
`
const threadFragment = `
uniform float fine,day,calm,bloom,near,chosen;
varying float edge,run,deep,strands;
varying vec3 color;
varying vec4 way;
varying vec2 now;
float line(float d,float wide){return clamp((max(wide,fine)*.5+fine*.5-abs(d))/fine,0.,1.)*min(1.,wide/fine);}
float dash(float on,float off){float at=mod(run,on+off);return clamp(min(at,on-at)/fine+.5,0.,1.);}
void main(){
  float w=now.x,own=step(1.5,now.y),unlit=step(2.5,way.z),whole=step(1.5,way.z)*(1.-unlit),broken=1.-step(.5,way.z);
  float wide=mix(mix(.55,mix(mix(.9,1.1,way.w),1.7,whole),w)*(1.-.25*calm),mix(1.5,2.5,whole)+.4*broken,own);
  float power=deep*mix(.34,.8,way.w)*mix(.95,1.,day)*(1.-calm*mix(.84,.5,min(1.,now.y)))*near*chosen;
  float thread=mix(.3,.42,day)*(1.-.88*calm)*near*deep;
  float core=mix(mix(thread,.8*power,w),.9*deep*mix(1.,.88,day),own);
  if(unlit>.5)core*=dash(2.,6.);
  else if(broken>.5)core*=own>.5?dash(11.,7.):w>.4?dash(7.,4.):dash(20.,10.);
  float glow=mix(bloom*(1.-calm)*clamp(2.*near-1.,0.,1.)*power*w,.55*deep,own)*(1.-unlit),e=edge*edge;
  float a=core*line(edge,wide)+glow*(.17*exp(-e/8.)+.055*exp(-e/36.));
  if(own<.5&&glow>.01)for(int i=0;i<4;i++)a+=.3*glow*line(edge-(float(i<2?i-2:i-1))*2.*strands,.5);
  a=min(1.,a);
  vec3 c=mix(color,vec3(.553,.592,.659),unlit);
  gl_FragColor=vec4(c*a,a);
}
`
const lightVertex = `
attribute vec3 tone;
attribute float count;
uniform vec2 dims,center;
uniform float radius,size;
uniform vec4 aim;
varying vec2 at;
varying vec3 color;
varying float deep,heart;
${turning}
void main(){
  vec3 a=turn(position);
  float n=sqrt(count),R=(7.+4.4*n)*size;
  at=uv;color=tone;deep=min(1.,a.z*5.);
  heart=(2.2+.32*n*size)/R;
  vec2 px=center+a.xy*radius+uv*R;
  gl_Position=count<.5||a.z<.04?vec4(2.,2.,2.,1.):vec4(px/dims*2.-1.,0.,1.);
}
`
const lightFragment = `
uniform float each,calm,day;
varying vec2 at;
varying vec3 color;
varying float deep,heart;
float shine(float d){return d>=1.?0.:d<.2?mix(1.,.447,d*5.):.447*(1.-d)/.8;}
void main(){
  float d=length(at),power=deep*(1.-.9*calm);
  float a=each*power*shine(d),b=calm<.9?(.2+each)*power*shine(d/heart):0.;
  gl_FragColor=vec4(color*a*(1.-b)+mix(vec3(1.),color,day)*b,a+b-a*b);
}
`
const STRETCH = 44 // straight pieces in a curve
function familyMeshes(T, shared) {
  const own = { bloom: { value: 1 }, near: { value: 1 }, chosen: { value: 1 }, size: { value: 1 }, each: { value: 0.2 } }
  const make = (vertexShader, fragmentShader) =>
    new T.ShaderMaterial({ uniforms: { ...shared, ...own }, vertexShader, fragmentShader, side: T.DoubleSide, transparent: true, depthTest: false, depthWrite: false, blending: 5, blendEquation: 100, blendSrc: 201, blendDst: 203, blendSrcAlpha: 200, blendDstAlpha: 201 })
  const strip = { uv: [], index: [] }
  for (let i = 0; i <= STRETCH; i++) strip.uv.push(i / STRETCH, -1, i / STRETCH, 1)
  for (let i = 0; i < STRETCH; i++) strip.index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3)
  const square = { uv: [-1, -1, -1, 1, 1, -1, 1, 1], index: [0, 1, 2, 2, 1, 3] }
  // parts: how many numbers each one brings under each name
  function layer(shape, material, parts) {
    const mesh = new T.Mesh(new T.BufferGeometry(), material)
    mesh.frustumCulled = mesh.visible = false
    let room = 0,
      at = {}
    return {
      mesh,
      // Gives the arrays to write to. They are made anew only when there is not room enough.
      open(n) {
        if (n > room) {
          room = Math.ceil(n * 1.3) + 16
          mesh.geometry.dispose()
          const geo = (mesh.geometry = new T.BufferGeometry())
          at = {}
          for (const [name, size] of Object.entries(parts)) {
            at[name] = Object.assign(new T.Float32BufferAttribute(new Float32Array(room * size), size), { isInstancedBufferAttribute: true, meshPerAttribute: 1 })
            geo.setAttribute(name, at[name])
          }
          geo.setAttribute("uv", new T.Float32BufferAttribute(shape.uv, 2))
          geo.setIndex(shape.index)
          geo.isInstancedBufferGeometry = true
        }
        mesh.geometry.instanceCount = n
        mesh.visible = n > 0
        return Object.fromEntries(Object.keys(parts).map((k) => [k, at[k].array]))
      },
      array: (name) => at[name]?.array,
      send(...names) {
        for (const k of names.length ? names : Object.keys(parts)) at[k].needsUpdate = true
      },
    }
  }
  const threads = layer(strip, make(threadVertex, threadFragment), { position: 3, ahead: 3, tone: 3, how: 4, state: 2 }),
    lights = layer(square, make(lightVertex, lightFragment), { position: 3, tone: 3, count: 1 })
  return { threads, lights, own }
}
// lines: sets of border arcs, each with a width in pixels, a strength and the zoom it starts at.
export function globeSurface(canvas, T, mask, lines = [], onLost) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false })
  if (!gl) return simpleGlobe(canvas, mask)
  // Taken away by the system, as an iPhone does to apps in the background: the host starts again.
  const away = (e) => {
    e.preventDefault()
    onLost?.()
  }
  canvas.addEventListener("webglcontextlost", away)
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: false })
  renderer.sortObjects = false // already in order
  const texture = new T.CanvasTexture(mask)
  texture.anisotropy = 4
  // Once the graphics chip has the map, the drawing it came from is 33 MB that nobody needs.
  texture.onUpdate = () => release(mask)
  texture.wrapS = 1000
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    scene = new T.Scene()
  const u = {
    atlas: { value: texture },
    dims: { value: new T.Vector2() },
    center: { value: new T.Vector2() },
    radius: { value: 1 },
    lat: { value: 0 },
    lon: { value: 0 },
    day: { value: 0 },
    lightGain: { value: 1 },
    zoom: { value: 1 },
    calm: { value: 0 },
    ends: { value: [0, 0, 0, 0] },
    alone: { value: 0 },
    aim: { value: [0, 1, 0, 1] },
    fine: { value: 1 },
  }
  const material = new T.ShaderMaterial({
    uniforms: u,
    depthTest: false,
    depthWrite: false,
    vertexShader: "varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: sphereShader,
  })
  const geo = new T.PlaneGeometry(2, 2),
    mesh = new T.Mesh(geo, material)
  mesh.frustumCulled = false
  scene.add(mesh)
  const corners = { uv: new T.Float32BufferAttribute([0, -1, 0, 1, 1, -1, 1, 1], 2), index: [0, 1, 2, 2, 1, 3] }
  const borders = lines.map((l) => {
    const { meshes, material } = borderMeshes(T, l.arcs, { dims: u.dims, center: u.center, radius: u.radius, aim: u.aim, fine: u.fine }, corners)
    material.uniforms.width.value = l.width
    for (const m of meshes) scene.add(m)
    return { ...l, meshes, material }
  })
  const { threads, lights, own } = familyMeshes(T, { dims: u.dims, center: u.center, radius: u.radius, aim: u.aim, fine: u.fine, day: u.day, calm: u.calm })
  scene.add(threads.mesh)
  scene.add(lights.mesh)
  const NIGHT = [0.561, 0.725, 0.957],
    DAY = [0.29, 0.416, 0.58]
  // Whether any of a part can be on this side of the globe and inside the frame.
  function inSight({ mid, reach }, a, x, y, r, w, h) {
    const q = mid[0] * a[2] + mid[2] * a[3],
      px = x + r * (mid[0] * a[3] - mid[2] * a[2]),
      py = y - r * (mid[1] * a[1] - q * a[0]),
      room = r * reach + 4
    return mid[1] * a[0] + q * a[1] > -reach && px > -room && px < w + room && py > -room && py < h + room
  }
  let W,
    H,
    turn = 0, // of ease, when the size was last set
    warm = false
  return {
    threads,
    lights,
    // family: { bloom, near, chosen, size, each, calm }, how the journeys and lights look now
    draw({ w, h, x, y, r, lat, lon, light, lightGain, zoom = 1, calm = 0, ends, family }) {
      if (W !== w || H !== h || turn !== ease.turn) {
        turn = ease.turn
        W = w
        H = h
        renderer.setPixelRatio(sharpness(w, h, 1.25))
        renderer.setSize(w, h, false)
        u.fine.value = 1 / renderer.getPixelRatio()
      }
      u.dims.value.set(w, h)
      u.center.value.set(x, h - y)
      u.lat.value = lat
      u.lon.value = lon
      u.radius.value = r
      u.day.value = +light
      u.lightGain.value = lightGain
      u.zoom.value = zoom
      u.calm.value = calm
      for (const k in own) own[k].value = family[k]
      // Light adds up in the dark. On the day page ink covers paper.
      for (const { material } of [threads.mesh, lights.mesh]) material.blendDst = light ? 205 : 201
      if (ends) for (let i = 0; i < 4; i++) u.ends.value[i] = i & 1 ? h - ends[i] : ends[i]
      u.alone.value = ends ? 1 : 0
      const a = u.aim.value
      a[0] = Math.sin(lat)
      a[1] = Math.cos(lat)
      a[2] = Math.sin(lon)
      a[3] = Math.cos(lon)
      for (const b of borders) {
        const near = Math.max(0, Math.min(1, (zoom - b.from) / b.over))
        // The first picture draws every line, unseen, so no later frame waits for the chip to get ready.
        for (const m of b.meshes) m.visible = !warm || (near > 0 && inSight(m, a, x, y, r, w, h))
        b.material.uniforms.alpha.value = near * b.alpha
        b.material.uniforms.color.value = light ? DAY : NIGHT
      }
      warm = true
      renderer.render(scene, camera)
    },
    rest() {
      W = H = 0
      renderer.setPixelRatio(1)
      renderer.setSize(1, 1, false)
    },
    destroy() {
      canvas.removeEventListener("webglcontextlost", away)
      texture.dispose()
      for (const { meshes, material } of borders) {
        for (const m of meshes) m.geometry.dispose()
        material.dispose()
      }
      for (const { mesh } of [threads, lights]) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      geo.dispose()
      material.dispose()
      renderer.dispose()
      gl.getExtension("WEBGL_lose_context")?.loseContext()
    },
  }
}
function simpleGlobe(canvas, mask) {
  const g = canvas.getContext("2d")
  const data = mask.getContext("2d").getImageData(0, 0, 4096, 2048).data
  return {
    draw({ w, h, x, y, r, lat, lon, light }) {
      canvas.width = w
      canvas.height = h
      const im = g.createImageData(w, h),
        a = im.data,
        co = Math.cos(lat),
        si = Math.sin(lat)
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const X = (i - x) / r,
            Y = (y - j) / r,
            q = 1 - X * X - Y * Y
          if (q < 0) continue
          const Z = Math.sqrt(q)
          const u = (Math.atan2(X, Z * co - Y * si) + lon) / (2 * Math.PI) + 0.5
          const v = 0.5 - Math.asin(Y * co + Z * si) / Math.PI
          const at = 4 * (Math.floor(4096 * (u - Math.floor(u))) + 4096 * Math.floor(v * 2048))
          const l = data[at] / 255,
            b = data[at + 1] / 255,
            k = 4 * (i + j * w)
          const c = 10 + 34 * l + 45 * b + 155 * (1 - Z) ** 5
          a[k] = light ? 218 + l * 24 - c * 0.14 : c * 0.7
          a[k + 1] = light ? 230 + l * 16 - c * 0.1 : c * 1.22
          a[k + 2] = light ? 249 - c * 0.07 : 14 + c * 1.7
          a[k + 3] = 255
        }
      g.putImageData(im, 0, 0)
    },
    destroy() {},
  }
}

// Lines of a topology as arcs of unit vectors, for crisp borders when the globe is close.
export function* borderArcs(topology, name) {
  const { scale, translate } = topology.transform
  const uses = new Map()
  const walk = (a) => (typeof a === "number" ? uses.set(a < 0 ? ~a : a, (uses.get(a < 0 ? ~a : a) || 0) + 1) : a.forEach(walk))
  for (const shape of topology.objects[name].geometries) if (shape.arcs) walk(shape.arcs)
  const arcs = []
  for (const [id, count] of uses) {
    if (arcs.length % 100 === 99) yield
    let x = 0,
      y = 0
    const raw = topology.arcs[id],
      xyz = new Float32Array(raw.length * 3),
      mid = [0, 0, 0]
    raw.forEach(([a, b], i) => {
      const lon = (((x += a) * scale[0] + translate[0]) * Math.PI) / 180,
        lat = (((y += b) * scale[1] + translate[1]) * Math.PI) / 180
      xyz[i * 3] = Math.cos(lat) * Math.sin(lon)
      xyz[i * 3 + 1] = Math.sin(lat)
      xyz[i * 3 + 2] = Math.cos(lat) * Math.cos(lon)
      for (let k = 0; k < 3; k++) mid[k] += xyz[i * 3 + k]
    })
    const size = Math.hypot(...mid) || 1
    for (let k = 0; k < 3; k++) mid[k] /= size
    let reach = 0
    for (let i = 0; i < xyz.length; i += 3)
      reach = Math.max(reach, Math.acos(Math.max(-1, Math.min(1, xyz[i] * mid[0] + xyz[i + 1] * mid[1] + xyz[i + 2] * mid[2]))))
    arcs.push({ xyz, mid, reach, shared: count > 1 })
  }
  return arcs
}
export function areaLabels(topology, name) {
  const { scale, translate } = topology.transform
  return topology.objects[name].geometries.map((shape) => {
    const polys = shape.type === "Polygon" ? [shape.arcs] : shape.arcs || []
    let best = null
    for (const poly of polys) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
      for (const id of poly[0]) {
        let x = 0, y = 0
        for (const [a, b] of topology.arcs[id < 0 ? ~id : id]) {
          x += a
          y += b
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
        }
      }
      const area = (x1 - x0) * scale[0] * (y1 - y0) * scale[1]
      if (!best || area > best.area)
        best = { area, name: shape.properties?.name || "", xy: [((x0 + x1) / 2) * scale[0] + translate[0], ((y0 + y1) / 2) * scale[1] + translate[1]], span: (x1 - x0) * scale[0] }
    }
    return best
  }).filter((a) => a?.name)
}
