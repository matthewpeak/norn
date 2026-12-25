// The moving part of the sign-in page. tools/vercel.sh puts it inside signin.js.
// Four ribbons fall from the top, wind into one thread and end at a point of light over the name.
// Every key sends light up the silk. A wrong password shakes it. The right one opens it.
;(() => {
  const $ = (q) => document.querySelector(q)
  const canvas = $("canvas"), form = $("form"), field = $("#password"), note = $("#note"), point = $(".point")
  if (!form) return
  const calm = matchMedia("(prefers-reduced-motion: reduce)")
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, powerPreference: "high-performance" })
  if (!gl) return document.documentElement.classList.add("plain")

  const RIBBONS = 4, LONG = 360, WIDE = 8, SMALL = 6
  const vertex = `#version 300 es
    precision highp float;precision highp sampler2D;
    in vec3 a;uniform sampler2D course;uniform vec2 page;uniform vec3 stage;uniform float t,open;
    out float k,s,u,fade;out vec3 n,l;
    void main(){
      k=a.x;s=a.y/${LONG}.;u=a.z;
      ivec2 c=ivec2(int(a.y),int(a.x)*2);
      vec4 p4=texelFetch(course,c,0),q4=texelFetch(course,c+ivec2(0,1),0);
      vec3 p=p4.xyz,across=q4.xyz;
      vec3 before=texelFetch(course,ivec2(max(c.x-1,0),c.y),0).xyz,after=texelFetch(course,ivec2(min(c.x+1,${LONG}),c.y),0).xyz;
      l=normalize(after-before);
      n=normalize(cross(l,across));
      float w=p4.w,run=u*2.1+s*8.+k+t*.25;
      p+=across*u*w+n*.3*sin(run)*w;
      n=normalize(n-across*.6*cos(run));
      float eye=stage.z*3.1,near=eye/max(eye-p.z-open*open*eye*.55,eye*.12);
      fade=clamp(.5+.5*p.z/stage.z,0.,1.);
      vec2 m=vec2(stage.x,stage.y*.52);
      p.xy=m+(p.xy-m)*mix(near,1.,q4.w*(1.-open));
      gl_Position=vec4(p.x/page.x*2.-1.,1.-p.y/page.y*2.,0.,1.);
    }`
  const fragment = `#version 300 es
    precision highp float;
    in float k,s,u,fade;in vec3 n,l;out vec4 o;
    uniform vec3 stage;uniform float t,born,mood;uniform vec4 keys[6];
    float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float soft(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
    const vec3 deep[4]=vec3[](vec3(.03,.13,.56),vec3(.0,.30,.25),vec3(.50,.03,.17),vec3(.55,.24,.02));
    const vec3 tone[4]=vec3[](vec3(.17,.47,1.),vec3(.10,.86,.67),vec3(1.,.23,.42),vec3(1.,.66,.16));
    const vec3 pale[4]=vec3[](vec3(.80,.91,1.),vec3(.80,1.,.95),vec3(1.,.84,.88),vec3(1.,.95,.76));
    void main(){
      int c=int(k+.5);
      float there=1.-smoothstep(born-.16,born,s);
      if(there<=0.)discard;
      float lit=0.;
      for(int i=0;i<6;i++){float d=(s-keys[i].x)/keys[i].y;lit+=keys[i].z*exp(-d*d);}
      lit/=1.+.9*lit;
      float drift=pow(.5+.5*sin(s*7.-t*.62+k*1.7+u*.9),10.);
      float many=clamp(stage.z*.17,42.,104.),x=(u*.5+.5)*many+(soft(vec2(u*2.6+k*9.,s*7.))-.5)*3.;
      float id=floor(x),f=abs(fract(x)-.5),h=hash(vec2(id,k+3.)),px=fwidth(x);
      float thick=.2+.2*h,line=mix(smoothstep(thick+px,thick-px,f),thick*2.,smoothstep(.45,1.3,px));
      float edge=1.-smoothstep(.66+.3*h,.74+.3*h,abs(u)),film=1.-smoothstep(.5,.98,abs(u));
      vec3 m=normalize(n);m*=sign(m.z+1e-4);
      vec3 half1=normalize(vec3(-.28,-.36,.9));
      float face=max(dot(m,half1),0.),strand=dot(normalize(l),half1);
      float sheen=pow(face,7.),glint=pow(face,34.)*pow(max(0.,1.-strand*strand),10.),turned=pow(1.-abs(m.z),2.);
      vec3 col=mix(deep[c],tone[c],.5+.62*sheen+.34*(h-.5));
      col=mix(col,pale[c],clamp(glint*.95+.3*sheen*sheen*h+drift*.34+lit*.72,0.,.9));
      col+=tone[c]*(turned*.16+lit*.34);
      col*=mix(.4,1.2,smoothstep(.05,.75,fade))*mix(.62,1.15,line)*mood;
      float a=there*max(line*edge*.97,film*.84);
      o=vec4(col*a,a);
    }`
  const cover = `#version 300 es
    out vec2 v;void main(){v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.;gl_Position=vec4(v*2.-1.,0.,1.);}`
  const blur = `#version 300 es
    precision highp float;in vec2 v;out vec4 o;uniform sampler2D from;uniform vec2 way;uniform float power;
    void main(){vec3 c=vec3(0.);float sum=0.;
      for(int i=-9;i<=9;i++){float g=exp(-float(i*i)/32.);c+=textureLod(from,v+way*float(i),0.).rgb*g;sum+=g;}
      o=vec4(c/sum*power,0.);}`
  const make = (kind, text) => {
    const s = gl.createShader(kind)
    gl.shaderSource(s, text)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s))
    return s
  }
  const join = (v, f, names) => {
    const p = gl.createProgram()
    gl.attachShader(p, make(gl.VERTEX_SHADER, v))
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, f))
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p))
    return { p, u: Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)])) }
  }
  let silk, haze
  try {
    silk = join(vertex, fragment, ["course", "page", "stage", "t", "open", "born", "mood", "keys"])
    haze = join(cover, blur, ["from", "way", "power"])
  } catch (e) {
    console.warn(e.message)
    return document.documentElement.classList.add("plain")
  }

  const spots = []
  for (let k = 0; k < RIBBONS; k++) for (let i = 0; i <= LONG; i++) for (let j = 0; j <= WIDE; j++) spots.push(k, i, (j / WIDE) * 2 - 1)
  const sheet = gl.createVertexArray(), bare = gl.createVertexArray()
  gl.bindVertexArray(sheet)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(spots), gl.STATIC_DRAW)
  const a = gl.getAttribLocation(silk.p, "a")
  gl.enableVertexAttribArray(a)
  gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 0, 0)
  const PIECES = RIBBONS * LONG
  const order = new Uint16Array(PIECES * WIDE * 6), depth = new Float32Array(PIECES), rank = Array.from({ length: PIECES }, (_, i) => i)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order.byteLength, gl.DYNAMIC_DRAW)

  const texture = () => {
    const x = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, x)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    return x
  }
  // For each ribbon two rows: where its middle runs and how wide it is, and which way its width points.
  const row = LONG + 1, course = new Float32Array(row * RIBBONS * 2 * 4), courseMap = texture()
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, row, RIBBONS * 2, 0, gl.RGBA, gl.FLOAT, course)
  const small = [0, 1].map(() => ({ map: texture(), frame: gl.createFramebuffer() }))

  const smooth = (a, b, x) => ((x = Math.min(1, Math.max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x))
  let w = 0, h = 0, sw = 0, sh = 0, still = false
  const stage = { x: 0, y: 0, r: 0, to: 0, winds: 0, wide: 1 }
  function measure(first) {
    const view = window.visualViewport
    document.documentElement.style.setProperty("--high", Math.round(view ? view.height : innerHeight) + "px")
    const dpr = Math.min(devicePixelRatio || 1, 2)
    w = innerWidth
    h = Math.max(innerHeight, document.documentElement.clientHeight)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    sw = Math.ceil(w / SMALL)
    sh = Math.ceil(h / SMALL)
    for (const one of small) {
      gl.bindTexture(gl.TEXTURE_2D, one.map)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, one.frame)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, one.map, 0)
    }
    const r = point.getBoundingClientRect()
    stage.x = r.left + r.width / 2
    stage.to = r.top + r.height / 2
    stage.r = Math.max(Math.min(w * 0.5, h * 0.62), 170)
    stage.wide = Math.min(1.5, Math.max(1, (w / stage.r) * 0.52))
    stage.winds = Math.PI * (3.3 - 1.3 * smooth(0.6, 1.5, w / h)) // a wide page has room for slower turns
    if (first) stage.y = stage.to
    if (still) draw()
  }
  const keys = Array.from({ length: 6 }, () => ({ age: 99, power: 0 }))
  const packed = new Float32Array(24)
  let nextKey = 0
  const spark = (power) => (keys[nextKey++ % 6] = { age: 0, power })

  let t = 40, born = 0, open = 0, shake = 0, mood = 1, moodTo = 1, opening = false, last = 0, frame = 0
  // The course of the four ribbons at this moment. The width is carried along each of them without a
  // twist of its own, from the thread up, so a ribbon turns over softly and never kinks.
  function weave() {
    const R = stage.r
    for (let k = 0; k < RIBBONS; k++) {
      const base = k * 2 * row * 4, far = base + row * 4
      for (let i = 0; i <= LONG; i++) {
        const s = i / LONG, g = smooth(0, 0.93, s), free = 1 - g, o = base + i * 4
        const r = R * free ** 1.3 * (1 + 0.2 * Math.sin(s * 5.2 + k * 2.1 + t * 0.23)) + R * 0.03 * (1 - smooth(0.8, 1, s)) + open * open * w * (0.35 + 0.65 * s)
        const turn = k * Math.PI * 0.5 + (1 - 0.8 * open) * stage.winds * s ** 1.3 - t * 0.17 + free * 0.5 * Math.sin(s * 3.7 + k * 1.7 - t * 0.19) + shake * 0.5 * Math.sin(s * 26 - t * 31) * s
        course[o] = stage.x + r * stage.wide * Math.cos(turn) + free * 24 * Math.sin(t * 0.21 + s * 4)
        course[o + 1] = -0.14 * h + (stage.y + 0.14 * h) * s + free * 26 * Math.sin(s * 6 + k * 2.4 - t * 0.27)
        course[o + 2] = r * Math.sin(turn)
        const slim = R * 0.27 + (R * 0.02 + 2 - R * 0.27) * smooth(0, 0.93, s)
        course[o + 3] = (slim * (1 + 0.22 * Math.sin(s * 9 + k * 2.6 + t * 0.2)) + 1.6) * (1 - 0.8 * smooth(0.95, 1, s))
        course[far + i * 4 + 3] = g * g
      }
      let x = Math.cos(k * 1.57 - t * 0.17), y = 0, z = Math.sin(k * 1.57 - t * 0.17)
      for (let i = LONG; i >= 0; i--) {
        const p = base + Math.max(0, i - 1) * 4, q = base + Math.min(LONG, i + 1) * 4, s = i / LONG
        let a = course[q] - course[p], b = course[q + 1] - course[p + 1], c = course[q + 2] - course[p + 2]
        const l = Math.hypot(a, b, c) || 1
        a /= l; b /= l; c /= l
        const d = x * a + y * b + z * c
        x -= a * d; y -= b * d; z -= c * d
        const m = Math.hypot(x, y, z) || 1
        x /= m; y /= m; z /= m
        const roll = 0.9 * Math.sin(s * 4.4 + k * 1.9 + t * 0.21) + 0.5, cos = Math.cos(roll), sin = Math.sin(roll), o = far + i * 4
        course[o] = x * cos + (b * z - c * y) * sin
        course[o + 1] = y * cos + (c * x - a * z) * sin
        course[o + 2] = z * cos + (a * y - b * x) * sin
        if (i < LONG) depth[k * LONG + i] = course[base + i * 4 + 2]
      }
    }
    rank.sort((x, y) => depth[x] - depth[y])
    let q = 0
    for (const p of rank) {
      const base = (((p / LONG) | 0) * row + (p % LONG)) * (WIDE + 1)
      for (let j = 0; j < WIDE; j++) {
        const v = base + j, d = v + WIDE + 1
        order[q++] = v; order[q++] = v + 1; order[q++] = d
        order[q++] = v + 1; order[q++] = d + 1; order[q++] = d
      }
    }
  }
  function lay(frame, wide, high) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
    gl.viewport(0, 0, wide, high)
  }
  function soften(from, to, x, y, power) {
    gl.bindTexture(gl.TEXTURE_2D, from.map)
    if (to) lay(to.frame, sw, sh)
    else lay(null, canvas.width, canvas.height)
    gl.uniform2f(haze.u.way, x, y)
    gl.uniform1f(haze.u.power, power)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  function draw() {
    weave()
    keys.forEach((key, i) => {
      packed[i * 4] = 1.04 - 0.62 * key.age ** 1.1
      packed[i * 4 + 1] = 0.028 + 0.06 * key.age
      packed[i * 4 + 2] = key.power * Math.max(0, 1 - key.age / 1.9)
    })
    gl.useProgram(silk.p)
    gl.bindVertexArray(sheet)
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, order)
    gl.bindTexture(gl.TEXTURE_2D, courseMap)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, row, RIBBONS * 2, gl.RGBA, gl.FLOAT, course)
    gl.uniform2f(silk.u.page, w, h)
    gl.uniform3f(silk.u.stage, stage.x, stage.y, stage.r)
    gl.uniform1f(silk.u.t, t)
    gl.uniform1f(silk.u.open, open)
    gl.uniform1f(silk.u.born, still ? 1.2 : 1.2 * born)
    gl.uniform1f(silk.u.mood, mood)
    gl.uniform4fv(silk.u.keys, packed)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    // Once small, for the glow, and once in full.
    lay(small[0].frame, sw, sh)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawElements(gl.TRIANGLES, order.length, gl.UNSIGNED_SHORT, 0)
    lay(null, canvas.width, canvas.height)
    gl.clearColor(6 / 255, 7 / 255, 10 / 255, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawElements(gl.TRIANGLES, order.length, gl.UNSIGNED_SHORT, 0)
    gl.useProgram(haze.p)
    gl.bindVertexArray(bare)
    gl.disable(gl.BLEND)
    soften(small[0], small[1], 1 / sw, 0, 1)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    soften(small[1], null, 0, 1 / sh, 0.3)
  }
  function step(now) {
    frame = requestAnimationFrame(step)
    const dt = Math.min((now - (last || now)) / 1000, 0.05)
    last = now
    t += dt * (1 + open * 2)
    born = Math.min(1, born + dt / 2.1)
    const ease = 1 - Math.exp(-dt * 7)
    stage.y += (stage.to - stage.y) * ease
    mood += (moodTo - mood) * (1 - Math.exp(-dt * 5))
    shake *= Math.exp(-dt * 4.2)
    for (const key of keys) key.age += dt
    if (opening) open = Math.min(1, open + dt / 1.5)
    draw()
  }
  function settle() {
    still = calm.matches
    cancelAnimationFrame(frame)
    last = 0
    still ? draw() : (frame = requestAnimationFrame(step))
  }
  measure(true)
  settle()
  calm.addEventListener("change", settle)
  addEventListener("resize", () => measure())
  window.visualViewport?.addEventListener("resize", () => measure())
  canvas.addEventListener("webglcontextlost", () => (cancelAnimationFrame(frame), document.documentElement.classList.add("plain")))

  field.addEventListener("input", (e) => {
    note.textContent = ""
    field.removeAttribute("aria-invalid")
    moodTo = 1
    spark(/^delete/.test(e.inputType || "") ? 0.3 : 0.8)
  })
  const wait = (ms) => new Promise((done) => setTimeout(done, ms))
  let busy = false
  form.addEventListener("submit", async (e) => {
    e.preventDefault()
    if (busy) return
    busy = true
    form.setAttribute("aria-busy", "true")
    note.textContent = ""
    moodTo = 0.55
    let answer
    try {
      answer = await fetch(location.pathname, { method: "POST", body: new URLSearchParams(new FormData(form)), redirect: "manual" })
    } catch {
      answer = null
    }
    // The right password is answered with a way onward, which the browser reports as a redirect.
    if (answer?.type === "opaqueredirect" || answer?.ok) {
      for (const file of ["/app.js", "/data.json"]) fetch(file).catch(() => {})
      moodTo = 1.25
      spark(1.6)
      opening = true
      document.documentElement.classList.add("open")
      if (!calm.matches) await wait(1350)
      // The address may already be the right one, with a part after #. Only a reload fetches it again.
      if (location.pathname === "/") location.reload()
      else location.replace("/" + location.hash)
      return
    }
    busy = false
    form.removeAttribute("aria-busy")
    shake = still ? 0 : 1
    moodTo = 0.42
    setTimeout(() => (moodTo = 1), 900)
    note.textContent = (answer && new DOMParser().parseFromString(await answer.text(), "text/html").querySelector("#note")?.textContent) || "No connection. Try again."
    field.setAttribute("aria-invalid", "true")
    field.select()
  })
  // Coming back with the browser's Back button finds the door as it was.
  addEventListener("pageshow", (e) => {
    if (!e.persisted) return
    opening = busy = false
    open = 0
    moodTo = mood = 1
    document.documentElement.classList.remove("open")
  })
})()
