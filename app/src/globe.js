import { release, sharpness } from "./shared.js"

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
uniform float radius,lat,lon,day,lightGain,zoom,calm;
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
  vec2 px=uv0*dims,p=(px-center)/radius;
  float far=calm*away(px);
  float d=length(p);
  vec3 bg=mix(vec3(.024,.027,.039),vec3(.977,.974,.961),day);
  vec3 sky=bg;
  if(d>1.)sky+=(stars(px,19.)+stars(px,31.)+stars(px,11.)*.47)*(1.-day);
  float sun=.24+.76*pow(max(dot(p,vec2(-.35,.94)),0.),3.);
  float edge=abs(1.-d)*radius;
  vec3 air=mix(vec3(.24,.51,1.),vec3(.08,.37,.76),day);
  vec3 rim=air*(.33*exp(-edge/13.)+.15*exp(-edge/42.)+.57*exp(-edge/2.2))*sun*(1.-.5*calm);
  sky+=rim*mix(1.,-.34,day);
  vec3 c=sky;
  if(d<=1.){
    float z=sqrt(max(0.,1.-d*d));
    float a=atan(p.x,z*cos(lat)-p.y*sin(lat))+lon;
    float b=asin(clamp(p.y*cos(lat)+z*sin(lat),-1.,1.));
    vec2 st=vec2(fract(.5+a/(2.*PI)),.5+b/PI);
    vec2 geo=texture2D(atlas,st).rg;
    float land=geo.x;
    float broad=textureLod(atlas,st,4.).r;
    float coast=max(0.,abs(textureLod(atlas,st,2.9).r-land)-.03);
    vec2 meridian=abs(fract(st*vec2(24.,12.)+.5)-.5);
    float grid=1.-smoothstep(0.,.009/max(1.,zoom*.6),min(meridian.x,meridian.y));
    float polar=pow(1.-z,2.);
    vec2 pt=st*vec2(960.,480.);
    // The points of light divide as the globe comes closer, so they stay points.
    float level=max(0.,log2(max(1.,zoom/1.25)));
    vec2 p0=pt*exp2(floor(level)),p1=p0*2.;
    float mixer=smoothstep(.15,.85,fract(level));
    float dots=mix(1.-smoothstep(.135,.32,length(fract(p0)-.5)),1.-smoothstep(.135,.32,length(fract(p1)-.5)),mixer)*smoothstep(.1,.64,z);
    float dust=mix(hash(floor(p0)),hash(floor(p1)),mixer);
    float terrain=.37*noise(pt*.087)+.26*noise(pt*.212)+.25*noise(pt*.53)+.12*noise(pt*2.);
    float ambient=clamp(.77+.29*p.y-.31*p.x,0.,1.2);
    vec3 night=vec3(.013,.023,.05)+vec3(.028,.053,.109)*(.65+.3*terrain+.25*p.y);
    night+=vec3(.025,.065,.15)*broad+vec3(.022,.044,.086)*grid;
    night+=land*vec3(.074,.148,.245)*(.15+terrain*.92)*mix(1.,.72,smoothstep(2.,9.,zoom));
    night+=vec3(.17,.31,.50)*land*dots*(.19+1.3*pow(dust,3.))*mix(1.,.5,smoothstep(2.,9.,zoom));
    night+=vec3(.22,.40,.68)*(.76*coast+.27*geo.y)*mix(1.,.45,smoothstep(3.,9.,zoom));
    night+=vec3(.61,.77,1.)*pow(terrain,4.)*land*pow(dust,9.)*3.4;
    night*=ambient*lightGain*(1.-.12*calm-.42*far);
    night+=rim+(pow(1.-z,4.)*vec3(.18,.44,.75)+vec3(.014,.07,.19)*polar)*(1.-.45*calm);
    vec3 pale=vec3(.83,.89,.955)+.04*terrain-.1*grid;
    pale=mix(pale,vec3(.97,.98,.99)-.05*terrain-.08*dots-.22*geo.y-.23*coast,land);
    pale-=polar*vec3(.28,.18,.07)*(1.-.45*calm);
    pale=mix(pale,vec3(.945,.952,.962),.5*far);
    c=mix(night,pale,day);
    c+=.48*vec3(.72,.94,1.)*exp(-edge/1.25)*(1.-.45*calm);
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
    warm = false
  return {
    draw({ w, h, x, y, r, lat, lon, light, lightGain, zoom = 1, calm = 0, ends }) {
      if (W !== w || H !== h) {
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
      u.calm.value = ends ? calm : 0
      if (ends) for (let i = 0; i < 4; i++) u.ends.value[i] = i & 1 ? h - ends[i] : ends[i]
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
