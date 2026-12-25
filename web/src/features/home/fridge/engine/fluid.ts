/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/

/**
 * GPU fluid (Pavel Dobryakov style, WebGL2, 128 sim / 512 dye) that also
 * paints the liquid / checkerboard colour wipe of the fridge door. Ported
 * from the approved prototype.
 */
type Fbo = {
  t: WebGLTexture
  f: WebGLFramebuffer
  w: number
  h: number
  tx: [number, number]
}
type DoubleFbo = { r: Fbo; w: Fbo; swap: () => void }
type Program = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }
type Splat = [number, number, number, number, string, number, number]

export type FluidWipe = {
  on: boolean
  mode: number
  x: number
  y: number
  p: number
  c: [number, number, number]
  c2: [number, number, number]
  rect: [number, number, number, number]
}

export type Fluid = {
  splat: (x: number, y: number, dx: number, dy: number, hex: string, amt?: number, rad?: number) => void
  step: (dt: number, now: number, dr: number) => boolean
  render: (time: number) => void
  resize: () => void
  dispose: () => void
  wipe: FluidWipe
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

const VS = `#version 300 es
  in vec2 aP; out vec2 vUv,vL,vR,vT,vB; uniform vec2 tx;
  void main(){vUv=aP*.5+.5;vL=vUv-vec2(tx.x,0.);vR=vUv+vec2(tx.x,0.);vT=vUv+vec2(0.,tx.y);vB=vUv-vec2(0.,tx.y);gl_Position=vec4(aP,0.,1.);}`
const H0 = `#version 300 es
  precision highp float; precision highp sampler2D; in vec2 vUv,vL,vR,vT,vB; out vec4 o;`
const FS: Record<string, string> = {
    splat: `${H0}uniform sampler2D uT; uniform float ar,rad,am; uniform vec3 col; uniform vec2 pt;
      void main(){vec2 p=vUv-pt;p.x*=ar;float e=exp(-dot(p,p)/rad);vec4 b=texture(uT,vUv);o=vec4(b.rgb+e*col,b.a+e*am);}`,
    adv: `${H0}uniform sampler2D uV,uS; uniform vec2 tx; uniform float dt,dis;
      void main(){vec2 c=vUv-dt*texture(uV,vUv).xy*tx;o=texture(uS,c)/(1.+dis*dt);}`,
    div: `${H0}uniform sampler2D uV; void main(){float L=texture(uV,vL).x,R=texture(uV,vR).x,T=texture(uV,vT).y,B=texture(uV,vB).y;vec2 C=texture(uV,vUv).xy;
      if(vL.x<0.)L=-C.x;if(vR.x>1.)R=-C.x;if(vT.y>1.)T=-C.y;if(vB.y<0.)B=-C.y;o=vec4(.5*(R-L+T-B),0,0,1);}`,
    curl: `${H0}uniform sampler2D uV; void main(){float L=texture(uV,vL).y,R=texture(uV,vR).y,T=texture(uV,vT).x,B=texture(uV,vB).x;o=vec4(.5*(R-L-T+B),0,0,1);}`,
    vort: `${H0}uniform sampler2D uV,uC; uniform float cu,dt; void main(){float L=texture(uC,vL).x,R=texture(uC,vR).x,T=texture(uC,vT).x,B=texture(uC,vB).x,C=texture(uC,vUv).x;
      vec2 f=.5*vec2(abs(T)-abs(B),abs(R)-abs(L));f/=length(f)+1e-4;f*=cu*C;f.y*=-1.;vec2 v=texture(uV,vUv).xy+f*dt;o=vec4(clamp(v,-1000.,1000.),0,1);}`,
    pres: `${H0}uniform sampler2D uP,uD; void main(){float L=texture(uP,vL).x,R=texture(uP,vR).x,T=texture(uP,vT).x,B=texture(uP,vB).x,d=texture(uD,vUv).x;o=vec4((L+R+B+T-d)*.25,0,0,1);}`,
    grad: `${H0}uniform sampler2D uP,uV; void main(){float L=texture(uP,vL).x,R=texture(uP,vR).x,T=texture(uP,vT).x,B=texture(uP,vB).x;vec2 v=texture(uV,vUv).xy-vec2(R-L,T-B);o=vec4(v,0,1);}`,
    mul: `${H0}uniform sampler2D uT; uniform float k; void main(){o=k*texture(uT,vUv);}`,
    disp: `${H0}uniform sampler2D uD; uniform vec4 wp; uniform vec3 wc,wc2; uniform vec4 rc; uniform float ar,tm,gain,cells;
      float eob(float t){float c=1.9;t-=1.;return 1.+t*t*((c+1.)*t+c);}
      void main(){
        vec4 d=texture(uD,vUv); float a=d.a; vec3 c=d.rgb/max(a,1e-4);
        float al=smoothstep(.09,.15,a)*gain;   /* 平涂液面，边缘锐利，不发脏 */            /* 液面：软阈值 = 有边的墨水 */
        float m=0.; vec3 w=wc;
        if(wp.z>0.){
          vec2 p=vUv-wp.xy; p.x*=ar;
          if(wp.w<.5){                                    /* 液体擦除 */
            float an=atan(p.y,p.x), r=length(p), R=wp.z;
            float n=sin(an*5.+tm*2.6)*.5+sin(an*9.-tm*3.7)*.3+sin(an*15.+tm*1.9)*.2;
            float e=R+n*.045*clamp(R*3.,0.,1.);
            float aa=fwidth(r)*1.2; m=1.-smoothstep(e-aa,e+aa,r);
          }else{                                          /* 棋盘格擦除 */
            vec2 g=vec2(vUv.x*ar,vUv.y)*cells; vec2 id=floor(g); vec2 f=fract(g)-.5;
            vec2 cc=(id+.5)/cells; vec2 org=vec2(wp.x*ar,wp.y);
            float dd=length(cc-org)/(length(vec2(ar,1.)));
            float t=clamp(wp.z*1.9-dd*.9,0.,1.); float s=t>=1.?1.04:eob(t)*1.04;
            float bx=max(abs(f.x),abs(f.y)); float aa=fwidth(bx)*1.2;
            m=1.-smoothstep(s*.5-aa,s*.5+aa,bx);
            float odd=mod(id.x+id.y,2.); w=mix(wc,mix(wc2,wc,smoothstep(.6,.95,wp.z)),odd);
          }
          vec2 q=step(rc.xy,vUv)*step(vUv,rc.zw); m*=q.x*q.y;
        }
        vec3 col=c*al+w*m*(1.-al); float A=al+m*(1.-al);
        o=vec4(col,A);
      }`
}

export function createFluid(
  cv: HTMLCanvasElement,
  view: () => { w: number; h: number; dpr: number }
): Fluid | null {
  const gl = cv.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
  })
  if (!gl) return null
  const hf = !!gl.getExtension('EXT_color_buffer_float')
  gl.getExtension('OES_texture_float_linear')
  const IF = hf ? gl.RGBA16F : gl.RGBA8
  const TY = hf ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE
  const created: { tex: WebGLTexture[]; fb: WebGLFramebuffer[] } = { tex: [], fb: [] }

  const sh = (type: number, src: string) => {
    const x = gl.createShader(type)
    if (!x) throw new Error('shader')
    gl.shaderSource(x, src)
    gl.compileShader(x)
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) ?? 'shader')
    return x
  }
  const vs = sh(gl.VERTEX_SHADER, VS)
  const PR: Record<string, Program> = {}
  for (const k of Object.keys(FS)) {
    const p = gl.createProgram()
    gl.attachShader(p, vs)
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS[k]))
    gl.bindAttribLocation(p, 0, 'aP')
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link')
    const u: Program['u'] = {}
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i)
      if (info) u[info.name] = gl.getUniformLocation(p, info.name)
    }
    PR[k] = { p, u }
  }
  const vb = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, vb)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

  const fbo = (w: number, h: number): Fbo => {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, IF, w, h, 0, gl.RGBA, TY, null)
    const f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
    gl.viewport(0, 0, w, h)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    created.tex.push(t)
    created.fb.push(f)
    return { t, f, w, h, tx: [1 / w, 1 / h] }
  }
  const dbl = (w: number, h: number): DoubleFbo => {
    let a = fbo(w, h)
    let b = fbo(w, h)
    return {
      get r() {
        return a
      },
      get w() {
        return b
      },
      swap() {
        const t = a
        a = b
        b = t
      },
    }
  }
  const freeTargets = () => {
    created.tex.forEach((t) => gl.deleteTexture(t))
    created.fb.forEach((f) => gl.deleteFramebuffer(f))
    created.tex = []
    created.fb = []
  }
  const res = (r: number): [number, number] => {
    const { w, h } = view()
    const ar = w / h
    return ar > 1 ? [Math.round(r * ar), r] : [r, Math.round(r / ar)]
  }
  let vel: DoubleFbo, dye: DoubleFbo, pres: DoubleFbo, div: Fbo, curl: Fbo
  const init = () => {
    freeTargets()
    const [simW, simH] = res(128)
    const [dyeW, dyeH] = res(512)
    vel = dbl(simW, simH)
    dye = dbl(dyeW, dyeH)
    div = fbo(simW, simH)
    curl = fbo(simW, simH)
    pres = dbl(simW, simH)
  }
  const size = () => {
    const { w, h, dpr } = view()
    const d = Math.min(dpr, 1.5)
    cv.width = Math.round(w * d)
    cv.height = Math.round(h * d)
  }
  size()
  init()

  const bind = (t: Fbo, u: WebGLUniformLocation | null, unit: number) => {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, t.t)
    gl.uniform1i(u, unit)
  }
  const blit = (target: Fbo | null) => {
    if (target) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.f)
      gl.viewport(0, 0, target.w, target.h)
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, cv.width, cv.height)
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  const program = (k: string, tx?: [number, number]) => {
    const P = PR[k]
    gl.useProgram(P.p)
    if (P.u.tx && tx) gl.uniform2f(P.u.tx, tx[0], tx[1])
    return P.u
  }
  const queue: Splat[] = []
  let lastAct = -1e9
  let dirty = false
  const wipe: FluidWipe = {
    on: false,
    mode: 0,
    x: 0.5,
    y: 0.5,
    p: 0,
    c: [1, 0.31, 0.12],
    c2: [1, 0.31, 0.12],
    rect: [0, 0, 1, 1],
  }
  const doSplat = (s: Splat) => {
    const [x, y, dx, dy, hex, amt, rad] = s
    const { w, h } = view()
    const ar = w / h
    const pt = [x / w, 1 - y / h]
    let u = program('splat', vel.r.tx)
    bind(vel.r, u.uT, 0)
    gl.uniform1f(u.ar, ar)
    gl.uniform2f(u.pt, pt[0], pt[1])
    gl.uniform3f(u.col, dx, -dy, 0)
    gl.uniform1f(u.am, 0)
    gl.uniform1f(u.rad, rad * (ar > 1 ? ar : 1))
    blit(vel.w)
    vel.swap()
    const c = hexToRgb(hex)
    u = program('splat', dye.r.tx)
    bind(dye.r, u.uT, 0)
    gl.uniform1f(u.ar, ar)
    gl.uniform2f(u.pt, pt[0], pt[1])
    gl.uniform3f(u.col, c[0] * amt, c[1] * amt, c[2] * amt)
    gl.uniform1f(u.am, amt)
    gl.uniform1f(u.rad, rad * (ar > 1 ? ar : 1))
    blit(dye.w)
    dye.swap()
  }
  const step = (dt: number, now: number, drIn: number) => {
    if (!(dt > 0)) return wipe.on
    const dr = drIn > 0 ? drIn : dt
    if (queue.length) {
      lastAct = now
      dirty = true
    }
    while (queue.length) doSplat(queue.shift() as Splat)
    const active = now - lastAct < 7000
    if (active) {
      let u = program('curl', vel.r.tx)
      bind(vel.r, u.uV, 0)
      blit(curl)
      u = program('vort', vel.r.tx)
      bind(vel.r, u.uV, 0)
      bind(curl, u.uC, 1)
      gl.uniform1f(u.cu, 22)
      gl.uniform1f(u.dt, dt)
      blit(vel.w)
      vel.swap()
      u = program('div', vel.r.tx)
      bind(vel.r, u.uV, 0)
      blit(div)
      u = program('mul', pres.r.tx)
      bind(pres.r, u.uT, 0)
      gl.uniform1f(u.k, 0.8)
      blit(pres.w)
      pres.swap()
      u = program('pres', pres.r.tx)
      bind(div, u.uD, 1)
      for (let i = 0; i < 16; i++) {
        bind(pres.r, u.uP, 0)
        blit(pres.w)
        pres.swap()
      }
      u = program('grad', vel.r.tx)
      bind(pres.r, u.uP, 0)
      bind(vel.r, u.uV, 1)
      blit(vel.w)
      vel.swap()
      u = program('adv', vel.r.tx)
      bind(vel.r, u.uV, 0)
      bind(vel.r, u.uS, 1)
      gl.uniform2f(u.tx, vel.r.tx[0], vel.r.tx[1])
      gl.uniform1f(u.dt, dt)
      gl.uniform1f(u.dis, (0.35 * dr) / dt)
      blit(vel.w)
      vel.swap()
      u = program('adv', vel.r.tx)
      bind(vel.r, u.uV, 0)
      bind(dye.r, u.uS, 1)
      gl.uniform2f(u.tx, vel.r.tx[0], vel.r.tx[1])
      gl.uniform1f(u.dt, dt)
      gl.uniform1f(u.dis, (0.85 * dr) / dt)
      blit(dye.w)
      dye.swap()
    }
    return active || wipe.on
  }
  const render = (time: number) => {
    const active = time * 1000 - lastAct < 7000
    if (!active && !wipe.on) {
      if (dirty) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.viewport(0, 0, cv.width, cv.height)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT)
        dirty = false
      }
      return
    }
    dirty = true
    const { w, h } = view()
    const u = program('disp', dye.r.tx)
    bind(dye.r, u.uD, 0)
    gl.uniform4f(u.wp, wipe.x, wipe.y, wipe.on ? Math.max(1e-4, wipe.p) : 0, wipe.mode)
    gl.uniform3fv(u.wc, wipe.c)
    gl.uniform3fv(u.wc2, wipe.c2)
    gl.uniform4fv(u.rc, wipe.rect)
    gl.uniform1f(u.ar, w / h)
    gl.uniform1f(u.tm, time)
    gl.uniform1f(u.gain, 0.92)
    gl.uniform1f(u.cells, 8)
    gl.disable(gl.BLEND)
    blit(null)
  }
  return {
    splat: (x, y, dx, dy, hex, amt = 0.55, rad = 0.0022) => {
      queue.push([x, y, dx, dy, hex, amt, rad])
    },
    step,
    render,
    resize: () => {
      size()
      init()
    },
    dispose: () => {
      freeTargets()
      Object.values(PR).forEach((p) => gl.deleteProgram(p.p))
      gl.deleteShader(vs)
      gl.deleteBuffer(vb)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
    wipe,
  }
}
