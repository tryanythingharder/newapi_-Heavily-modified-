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
import { gsap } from 'gsap'
import type { Mesh } from 'three'

import geometryData from '../assets/magnet-geometry.json'
import type { BoardState, FridgeEngine, FridgeEngineOptions } from '../types'
import { createFluid, hexToRgb, type Fluid } from './fluid'
import {
  createMagnetScene,
  LIGHT,
  visibleHeight,
  type MagnetGeometryData,
  type MagnetGroup,
} from './scene'

/**
 * Imperative 3D layer of the fridge home page: magnet physics, drag & snap,
 * the colour wipe, the 429 fall-off and the big "free key" magnet. React owns
 * the DOM and the board state; this engine positions the hit buttons, draws
 * the magnets and reports drops back through callbacks.
 */
type Mode = 'home' | 'slot' | 'drag' | 'fly' | 'hold' | 'pin' | 'cta' | 'script'
type Mag = {
  kind: 'logo' | 'ring' | 'dot' | 'cta'
  id: string
  x: number
  y: number
  z: number
  ox: number
  oy: number
  ovx: number
  ovy: number
  vx: number
  vy: number
  rx: number
  ry: number
  rz: number
  rz0: number
  rzSlot: number
  sq: number
  sc: number
  alpha: number
  px: number
  mode: Mode
  slot: number
  order: number
  hf: [number, number]
  hfPile: boolean
  hx: number
  hy: number
  hover: boolean
  dragged: boolean
  lt: { x: number; y: number } | null
  grp: MagnetGroup
  blob: Mesh
  btn?: HTMLElement
  lab?: HTMLElement
  anchor?: HTMLElement
  ax: number
  ay: number
  aw: number
}
type Slot = {
  el: HTMLElement
  pin: HTMLElement
  x: number
  y: number
  w: number
}
type Rect = {
  l: number
  t: number
  w: number
  h: number
  cx: number
  cy: number
  r: number
  b: number
}
type Palette = { bg: string; fg: string; acc: string }

const SEC_COLS: Record<string, string[]> = {
  hook: ['#FFD23F', '#FF8FC7'],
  reroute: ['#FF4F1F', '#FFD23F'],
  charge: ['#FF4F1F', '#F2EFE6'],
}
const HOME_POS: [number, number][] = [
  [0.08, 0.16],
  [0.31, 0.13],
  [0.55, 0.18],
  [0.8, 0.12],
  [0.13, 0.52],
  [0.36, 0.47],
  [0.6, 0.55],
  [0.85, 0.45],
  [0.07, 0.9],
  [0.31, 0.88],
  [0.56, 0.93],
  [0.81, 0.86],
]
const HOME_ROT = [-7, 5, -3, 8, 4, -6, 6, -4, 3, -8, 5, -2]

const ez = (r: number, dt: number) => 1 - Math.exp(-r * dt)
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
function shade(hex: string, a: number) {
  const n = Number.parseInt(hex.slice(1), 16)
  const f = a < 0 ? 0 : 255
  const t = Math.abs(a)
  const ch = (v: number) => Math.round(v + (f - v) * t)
  const r = ch(n >> 16)
  const g = ch((n >> 8) & 255)
  const b = ch(n & 255)
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`
}
function docRect(el: Element): Rect {
  const r = el.getBoundingClientRect()
  const t = r.top + window.scrollY
  return {
    l: r.left,
    t,
    w: r.width,
    h: r.height,
    cx: r.left + r.width / 2,
    cy: t + r.height / 2,
    r: r.right,
    b: r.bottom + window.scrollY,
  }
}

export function mountFridgeEngine(
  root: HTMLElement,
  opts: FridgeEngineOptions
): FridgeEngine {
  const RM = opts.reducedMotion
  const T = RM ? 0 : 1
  const q = <E extends HTMLElement = HTMLElement>(sel: string) =>
    root.querySelector<E>(sel)
  const qa = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)]
  const must = (sel: string) => {
    const el = q(sel)
    if (!el) throw new Error(`fridge: missing ${sel}`)
    return el
  }
  const fx = must('[data-fx="fx-layer"]')
  const door1 = must('[data-fx="door"]')
  const pile = must('[data-fx="pile"]')
  const handleAnchor = must('[data-fx="handle"]')
  const rrPin = must('[data-fx="rr-pin"]')
  const rrBoard = must('[data-fx="rr-board"]')
  const tagA = must('[data-fx="rr-tag-a"]')
  const tagB = must('[data-fx="rr-tag-b"]')
  const ctaHit = must('[data-fx="cta"]')

  let W = window.innerWidth
  let H = window.innerHeight
  const DPR = Math.min(2, window.devicePixelRatio || 1)
  const view = () => ({ w: W, h: H, dpr: DPR })
  const toWorld = (x: number, y: number, z: number) => {
    const vh = visibleHeight(z)
    return { x: (x / W - 0.5) * ((vh * W) / H), y: -(y / H - 0.5) * vh, z }
  }
  const pxu = (z: number) => H / visibleHeight(z)

  const listeners: [
    EventTarget,
    string,
    EventListener,
    AddEventListenerOptions?,
  ][] = []
  const on = <E extends Event>(
    t: EventTarget,
    type: string,
    fn: (e: E) => void,
    o?: AddEventListenerOptions
  ) => {
    t.addEventListener(type, fn as EventListener, o)
    listeners.push([t, type, fn as EventListener, o])
  }
  const tweens = new Set<gsap.core.Animation>()
  const track = <A extends gsap.core.Animation>(a: A) => {
    tweens.add(a)
    a.eventCallback('onInterrupt', () => tweens.delete(a))
    return a
  }

  // ---------------- canvases ----------------
  const fluidCv = document.createElement('canvas')
  fluidCv.className = 'fridge-fluid'
  fluidCv.setAttribute('aria-hidden', 'true')
  const glCv = document.createElement('canvas')
  glCv.className = 'fridge-gl'
  glCv.setAttribute('aria-hidden', 'true')
  fx.append(fluidCv, glCv)

  const geometry = geometryData as unknown as MagnetGeometryData
  let R3: ReturnType<typeof createMagnetScene>
  try {
    R3 = createMagnetScene(glCv, geometry, opts.ctaKey, view)
  } catch (error) {
    fluidCv.remove()
    glCv.remove()
    throw error
  }
  let fluid: Fluid | null = null
  try {
    fluid = RM ? null : createFluid(fluidCv, view)
  } catch {
    fluid = null
  }
  if (!fluid) fluidCv.remove()

  // ---------------- labels / sound ----------------
  let labels = opts.labels
  let audio: AudioContext | null = null
  let soundOn = false
  function clackSound(v = 1) {
    if (!soundOn || !audio) return
    const ac = audio
    const t = ac.currentTime
    const len = Math.floor(ac.sampleRate * 0.045)
    const b = ac.createBuffer(1, len, ac.sampleRate)
    const d = b.getChannelData(0)
    for (let i = 0; i < len; i++)
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 7)
    const s = ac.createBufferSource()
    s.buffer = b
    const f = ac.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = 2900
    f.Q.value = 1.4
    const g = ac.createGain()
    g.gain.value = 0.55 * v
    s.connect(f).connect(g).connect(ac.destination)
    s.start(t)
    const o = ac.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(210, t)
    o.frequency.exponentialRampToValueAtTime(70, t + 0.09)
    const g2 = ac.createGain()
    g2.gain.setValueAtTime(0.4 * v, t)
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.11)
    o.connect(g2).connect(ac.destination)
    o.start(t)
    o.stop(t + 0.13)
  }
  function clackWord(x: number, y: number, text: string) {
    if (RM) return
    const e = document.createElement('div')
    e.className = 'fridge-clack'
    e.textContent = text
    fx.appendChild(e)
    gsap.set(e, { left: x, top: y, xPercent: -50, yPercent: -50 })
    track(
      gsap.fromTo(
        e,
        { scale: 0.2, rotate: -24 },
        { scale: 1, rotate: -8, duration: 0.32, ease: 'back.out(3)' }
      )
    )
    track(
      gsap.to(e, {
        autoAlpha: 0,
        y: -22,
        duration: 0.35,
        delay: 0.55,
        onComplete: () => e.remove(),
      })
    )
  }

  // ---------------- magnets ----------------
  const MAGS: Mag[] = []
  const LOGO: Mag[] = []
  let order = 0
  const sizeHome = () =>
    Math.round(clamp(Math.min(W / 1440, H / 860), 0.78, 1.15) * 108)
  function mkMag(o: Partial<Mag> & Pick<Mag, 'kind'>, grp: MagnetGroup): Mag {
    const m: Mag = {
      id: '',
      x: 0,
      y: 0,
      z: 0,
      ox: 0,
      oy: 0,
      ovx: 0,
      ovy: 0,
      vx: 0,
      vy: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      rz0: 0,
      rzSlot: 0,
      sq: 1,
      sc: 1,
      alpha: 1,
      px: 100,
      mode: 'pin',
      slot: -1,
      order: 0,
      hf: [0, 0],
      hfPile: true,
      hx: 0,
      hy: 0,
      hover: false,
      dragged: false,
      lt: null,
      ax: 0,
      ay: 0,
      aw: 0,
      ...o,
      grp,
      blob: R3.mkBlob(),
    }
    m.rz = m.rz0
    MAGS.push(m)
    return m
  }
  opts.providers.forEach((p, i) => {
    const btn = q(`[data-magnet-id="${p.id}"]`)
    const lab = q(`[data-magnet-label="${p.id}"]`)
    if (!btn || !lab) return
    const m = mkMag(
      {
        kind: 'logo',
        id: p.id,
        mode: 'home',
        rz0: (HOME_ROT[i] * Math.PI) / 180,
        hf: [...HOME_POS[i]],
        btn,
        lab,
      },
      R3.mkLogo(p.id)
    )
    LOGO.push(m)
    bindDrag(m)
  })
  const logoOf = (id: string) => LOGO.find((m) => m.id === id)
  qa('[data-pin]').forEach((el) => {
    const ring = el.dataset.pin === 'ring'
    mkMag(
      {
        kind: ring ? 'ring' : 'dot',
        anchor: el,
        rz0: (Math.random() - 0.5) * 0.3,
        mode: 'pin',
      },
      R3.mkRound(ring ? 'ring' : 'dot', el.dataset.color || '#FF4F1F')
    )
  })
  const rA = mkMag(
    { kind: 'logo', id: 'rr-a', mode: 'script', rz0: -0.06 },
    R3.mkLogo('anthropic', { fade: true, edge: '#E2402F' })
  )
  const rB = mkMag(
    { kind: 'logo', id: 'rr-b', mode: 'script', rz0: 0.05 },
    R3.mkLogo('anthropic', { fade: true, edge: '#2A9D8F' })
  )
  const cta = mkMag(
    { kind: 'cta', anchor: ctaHit, mode: 'cta', rz0: -0.035 },
    R3.mkCta()
  )
  const handle = R3.mkHandle()

  function knock(m: Mag) {
    if (RM) return
    track(
      gsap.fromTo(
        m,
        { sq: 0.6 },
        { sq: 1, duration: 0.6, ease: 'elastic.out(1,.35)' }
      )
    )
    clackSound(0.6)
  }

  // ---------------- board ----------------
  const SL: Slot[] = qa('[data-fx="slot"]').map((el) => ({
    el,
    pin: el.querySelector<HTMLElement>('[data-fx="slot-pin"]') ?? el,
    x: 0,
    y: 0,
    w: 0,
  }))
  let compare = false
  const visSlots = () => (compare ? SL : SL.slice(0, 1))

  // ---------------- layout (document coordinates) ----------------
  const L = {
    px: 100,
    door: docRect(door1),
    rr: { x: 0, y: 0, wx: 0, wy: 0 },
    hd: docRect(handleAnchor),
  }
  function layout() {
    W = window.innerWidth
    H = window.innerHeight
    const pr = docRect(pile)
    const dr = docRect(door1)
    L.door = dr
    L.px = sizeHome()
    LOGO.forEach((m) => {
      const r = m.hfPile ? pr : dr
      m.hx = r.l + m.hf[0] * r.w
      m.hy = r.t + m.hf[1] * r.h
    })
    SL.forEach((s) => {
      const r = docRect(s.pin)
      s.x = r.cx
      s.y = r.cy
      s.w = docRect(s.el).w
    })
    MAGS.forEach((m) => {
      if (!m.anchor) return
      const r = docRect(m.anchor)
      m.ax = r.cx
      m.ay = r.cy
      m.aw = r.w
    })
    const pin = docRect(rrPin)
    const bd = docRect(rrBoard)
    L.rr = {
      x: pin.cx,
      y: pin.cy,
      wx: bd.l + bd.w * 0.84,
      wy: bd.t + bd.h * 0.83,
    }
    L.hd = docRect(handleAnchor)
  }
  const slotPx = () =>
    compare
      ? Math.round(clamp(SL[0].w * 0.5, 70, 96))
      : Math.round(sizeHome() * 0.9)

  // ---------------- palette wipe ----------------
  let curPal: Palette = opts.defaultPalette
  let wipeTween: gsap.core.Tween | null = null
  const applyPal = (p: Palette) => {
    door1.style.setProperty('--dfg', p.fg)
    door1.style.setProperty('--dacc', p.acc)
    root.style.setProperty('--mag-label', p.fg)
  }
  function setPalette(id: string | null, org: { x: number; y: number }) {
    const p = opts.providers.find((x) => x.id === id)
    const pal: Palette = p
      ? { bg: p.bg, fg: p.fg, acc: p.acc }
      : opts.defaultPalette
    if (pal.bg === curPal.bg) {
      applyPal(pal)
      curPal = pal
      return
    }
    curPal = pal
    if (!fluid) {
      door1.classList.add('nowipe')
      door1.style.setProperty('--dbg', pal.bg)
      applyPal(pal)
      return
    }
    const w = fluid.wipe
    wipeTween?.progress(1)
    const rect = () => {
      const b = door1.getBoundingClientRect()
      w.rect = [b.left / W, 1 - b.bottom / H, b.right / W, 1 - b.top / H]
    }
    Object.assign(w, {
      on: true,
      mode: 1,
      x: org.x / W,
      y: 1 - org.y / H,
      p: 0,
      c: hexToRgb(pal.bg),
      c2: hexToRgb(shade(pal.bg, pal.bg === '#F2EFE6' ? -0.07 : -0.12)),
    })
    rect()
    let mid = false
    wipeTween = track(
      gsap.to(w, {
        p: 1,
        duration: 0.95,
        ease: 'power1.inOut',
        onUpdate: () => {
          rect()
          if (!mid && w.p > 0.5) {
            mid = true
            applyPal(pal)
          }
        },
        onComplete: () => {
          if (!mid) applyPal(pal)
          door1.style.setProperty('--dbg', pal.bg)
          requestAnimationFrame(() => {
            w.on = false
          })
          wipeTween = null
        },
      })
    )
  }
  function ripple(x: number, y: number) {
    if (!fluid) return
    const c = shade(curPal.bg, 0.3)
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2
      fluid.splat(
        x + Math.cos(a) * 24,
        y + Math.sin(a) * 24,
        Math.cos(a) * 520,
        Math.sin(a) * 520,
        c,
        0.16,
        0.0007
      )
    }
  }

  // ---------------- snap / fly ----------------
  function land(m: Mag, v: number) {
    if (!RM)
      track(
        gsap.fromTo(
          m,
          { sq: v > 0.8 ? 0.5 : 0.75 },
          { sq: 1, duration: 0.75, ease: 'elastic.out(1,.32)' }
        )
      )
    clackSound(v)
    if (v <= 0.8) return
    if (m.kind === 'cta') {
      clackWord(
        m.x + m.px * 0.47,
        m.y - window.scrollY - m.px * 0.13,
        labels.clack
      )
      return
    }
    clackWord(
      m.x + m.px * 0.62,
      m.y - window.scrollY - m.px * 0.42,
      labels.clack
    )
    ripple(m.x, m.y - window.scrollY)
  }
  function kill(m: Mag) {
    gsap.killTweensOf(m)
    const st = (m as Mag & { st?: object }).st
    if (st) gsap.killTweensOf(st)
  }
  function snap(m: Mag, si: number) {
    const s = SL[si]
    m.slot = si
    m.order = ++order
    m.mode = 'fly'
    m.btn?.setAttribute('aria-pressed', 'true')
    const fx0 = m.x
    const fy0 = m.y
    const fz = m.z
    const frz = m.rz
    const fpx = m.px
    const tpx = slotPx()
    const tr = (Math.random() - 0.5) * 0.08
    const st = { t: 0 }
    kill(m)
    ;(m as Mag & { st?: object }).st = st
    track(
      gsap.to(st, {
        t: 1,
        duration: RM ? 0 : 0.42,
        ease: 'power3.in',
        onUpdate: () => {
          const t = st.t
          m.x = lerp(fx0, s.x, t)
          m.y = lerp(fy0, s.y, t)
          m.z =
            lerp(fz, 0, t) +
            Math.sin(Math.PI * t) * (fz < 0.3 ? 0.35 : 0) * (1 - t)
          m.rz = lerp(frz, tr, t)
          m.rx = lerp(m.rx, 0, t)
          m.ry = lerp(m.ry, 0, t)
          m.px = lerp(fpx, tpx, t)
        },
        onComplete: () => {
          m.mode = 'slot'
          m.ox = m.oy = 0
          m.lt = null
          m.rzSlot = tr
          m.rz = tr
          land(m, 1)
          setPalette(m.id, { x: s.x, y: s.y - window.scrollY })
        },
      })
    )
  }
  function flyHome(m: Mag, swap: boolean) {
    m.mode = 'fly'
    kill(m)
    const fx0 = m.x
    const fy0 = m.y
    const fz = m.z
    const frz = m.rz
    const fpx = m.px
    const st = { t: 0 }
    ;(m as Mag & { st?: object }).st = st
    track(
      gsap.to(st, {
        t: 1,
        duration: (swap ? 0.8 : 0.65) * T,
        delay: swap && !RM ? 0.08 : 0,
        ease: 'power2.inOut',
        onUpdate: () => {
          const t = st.t
          m.x = lerp(fx0, m.hx, t)
          m.y = lerp(fy0, m.hy, t)
          m.z = lerp(fz, 0, t) + Math.sin(Math.PI * t)
          m.rz =
            lerp(frz, m.rz0, t) + Math.sin(Math.PI * t) * (swap ? 0.6 : 0.3)
          m.px = lerp(fpx, L.px, t)
          m.rx = Math.sin(Math.PI * t) * 0.25
          m.ry = -Math.sin(Math.PI * t) * 0.2
        },
        onComplete: () => {
          m.mode = 'home'
          m.ox = m.oy = 0
          m.lt = null
          m.rx = m.ry = 0
          land(m, 0.45)
        },
      })
    )
  }
  function setBoard(state: BoardState) {
    const modeChanged = state.compare !== compare
    compare = state.compare
    layout()
    LOGO.forEach((m) => {
      if (m.slot < 0 || state.slots[m.slot] === m.id) return
      m.slot = -1
      m.btn?.setAttribute('aria-pressed', 'false')
      if (m.mode !== 'drag') flyHome(m, true)
    })
    state.slots.forEach((id, i) => {
      const m = id ? logoOf(id) : undefined
      if (!m || m.slot === i) return
      snap(m, i)
    })
    if (!state.slots.some(Boolean))
      setPalette(null, { x: SL[0].x, y: SL[0].y - window.scrollY })
    if (modeChanged) needR = 3
  }

  // ---------------- drag ----------------
  const ptr = { cx: 0, cy: 0, px: 0, py: 0, moved: false }
  let drag: {
    m: Mag
    sx: number
    sy: number
    gx: number
    gy: number
    moved: boolean
  } | null = null
  on<PointerEvent>(
    window,
    'pointermove',
    (e) => {
      ptr.cx = e.clientX
      ptr.cy = e.clientY
      ptr.moved = true
    },
    { passive: true }
  )
  function nearestSlot(x: number, y: number) {
    let best = -1
    let bd = 1e9
    visSlots().forEach((s) => {
      const r = docRect(s.el)
      const inside = x > r.l - 40 && x < r.r + 40 && y > r.t - 60 && y < r.b
      const d = inside
        ? Math.min(60, Math.hypot(x - s.x, y - s.y))
        : Math.hypot(x - s.x, y - s.y)
      if (d < bd) {
        bd = d
        best = SL.indexOf(s)
      }
    })
    return { i: best, d: bd }
  }
  const pullRadius = () => Math.max(170, L.px * 1.6)
  function bindDrag(m: Mag) {
    const b = m.btn as HTMLElement
    on<PointerEvent>(b, 'pointerdown', (e) => {
      if (e.button !== 0) return
      m.dragged = false
      b.setPointerCapture(e.pointerId)
      drag = {
        m,
        sx: e.clientX,
        sy: e.clientY,
        gx: e.clientX - m.x,
        gy: e.clientY + window.scrollY - m.y,
        moved: false,
      }
    })
    on<PointerEvent>(b, 'pointermove', (e) => {
      if (!drag || drag.m !== m || drag.moved) return
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) <= 6) return
      drag.moved = true
      kill(m)
      root.classList.add('is-dragging')
      if (m.slot >= 0) {
        m.slot = -1
        m.btn?.setAttribute('aria-pressed', 'false')
        opts.onUnstick(m.id)
      }
      m.mode = 'drag'
      m.ox = m.oy = 0
    })
    const end = () => {
      if (!drag || drag.m !== m) return
      const d = drag
      drag = null
      root.classList.remove('is-dragging')
      if (!d.moved) return
      m.dragged = true
      drop(m)
    }
    on(b, 'pointerup', end)
    on(b, 'pointercancel', end)
    // a drag ends with a click on the same button: swallow it before React sees it
    on<MouseEvent>(b, 'click', (e) => {
      if (!m.dragged) return
      m.dragged = false
      e.stopPropagation()
      e.preventDefault()
    })
    on(b, 'pointerenter', () => (m.hover = true))
    on(b, 'pointerleave', () => (m.hover = false))
    on(b, 'focus', () => (m.hover = true))
    on(b, 'blur', () => (m.hover = false))
  }
  function drop(m: Mag) {
    SL.forEach((s) => s.el.classList.remove('hot'))
    const n = nearestSlot(m.x, m.y)
    if (n.i >= 0 && n.d < pullRadius()) {
      m.mode = 'hold'
      opts.onStick(m.id, n.i)
      return
    }
    const dr = L.door
    const { x, y } = m
    if (x > dr.l + 40 && x < dr.r - 40 && y > dr.t + 70 && y < dr.b - 40) {
      m.hfPile = false
      m.hf = [(x - dr.l) / dr.w, (y - dr.t) / dr.h]
      m.hx = x
      m.hy = y
      m.mode = 'home'
      m.ox = m.oy = 0
      m.lt = null
      track(
        gsap.to(m, {
          z: 0,
          duration: RM ? 0 : 0.25,
          ease: 'power2.in',
          onComplete: () => land(m, 0.5),
        })
      )
      opts.onDoorDrop(m.id)
      return
    }
    flyHome(m, false)
  }

  // ---------------- 429: the magnet falls off, the next route snaps on ----------------
  let rrState: 'idle' | 'armed' | 'playing' | 'done' = 'idle'
  let rrTl: gsap.core.Timeline | null = null
  function rrReset(animate: boolean) {
    rrTl?.kill()
    rrTl = null
    opts.onRerouteStep(0)
    Object.assign(rA, {
      x: L.rr.x,
      y: L.rr.y,
      z: 0,
      rx: 0,
      ry: 0,
      rz: rA.rz0,
      alpha: 1,
      sc: 1,
      sq: 1,
    })
    Object.assign(rB, {
      x: L.rr.wx,
      y: L.rr.wy,
      z: 0,
      rx: 0,
      ry: 0,
      rz: 0.12,
      alpha: 1,
      sc: 1,
      sq: 1,
    })
    if (animate && !RM) {
      rA.sc = 0.01
      track(gsap.to(rA, { sc: 1, duration: 0.5, ease: 'back.out(2.2)' }))
    }
    rrState = 'armed'
  }
  function rrPlay() {
    if (rrState === 'playing') return
    rrReset(false)
    rrState = 'playing'
    const tl = track(gsap.timeline({ onComplete: () => (rrState = 'done') }))
    rrTl = tl
    const shake = { k: 0 }
    tl.add(() => opts.onRerouteStep(1), 0.25 * T)
      // demagnetise: shakes harder and harder
      .fromTo(
        shake,
        { k: 0 },
        {
          k: 1,
          duration: 0.7 * T,
          ease: 'none',
          onUpdate: () => {
            const k = shake.k
            rA.x = L.rr.x + Math.sin(k * 70) * k * 7
            rA.rz = rA.rz0 + Math.sin(k * 55) * k * 0.22
            rA.z = Math.abs(Math.sin(k * 40)) * k * 0.18
          },
        },
        0.45 * T
      )
      .to(
        rA,
        { y: () => L.rr.y + H * 0.62, duration: 0.95 * T, ease: 'power2.in' },
        1.15 * T
      )
      .to(
        rA,
        {
          rz: () => rA.rz0 + 1.6,
          rx: 0.9,
          z: 0.7,
          x: () => L.rr.x - 40,
          duration: 0.95 * T,
          ease: 'power1.in',
        },
        1.15 * T
      )
      .to(rA, { alpha: 0, duration: 0.3 * T }, 2.05 * T)
      .add(() => opts.onRerouteStep(2), 1.35 * T)
      .to(
        rB,
        { z: 0.45, rz: 0.02, duration: 0.25 * T, ease: 'power2.out' },
        1.45 * T
      )
      .to(
        rB,
        {
          x: () => L.rr.x,
          y: () => L.rr.y,
          duration: 0.48 * T,
          ease: 'power3.in',
        },
        1.55 * T
      )
      .to(rB, { z: 0, duration: 0.2 * T, ease: 'power2.in' }, 1.83 * T)
      .add(() => {
        land(rB, 1)
        opts.onRerouteStep(3)
      }, 2.03 * T)
  }

  // ---------------- CTA: pull the big magnet off ----------------
  let cd: { sx: number; sy: number; popped: boolean; moved: boolean } | null =
    null
  let ctaOut = false
  on<PointerEvent>(ctaHit, 'pointerdown', (e) => {
    if (ctaOut || e.button !== 0) return
    e.preventDefault()
    ctaHit.setPointerCapture(e.pointerId)
    kill(cta)
    cd = { sx: e.clientX, sy: e.clientY, popped: false, moved: false }
  })
  on<PointerEvent>(ctaHit, 'pointermove', (e) => {
    if (!cd) return
    const dx = e.clientX - cd.sx
    const dy = e.clientY - cd.sy
    const d = Math.hypot(dx, dy)
    if (d > 5) cd.moved = true
    if (cd.popped) {
      cta.ox = dx
      cta.oy = dy
      cta.ry = clamp((e.movementX || 0) * 0.01, -0.3, 0.3)
      cta.rx = clamp((e.movementY || 0) * 0.01, -0.3, 0.3)
      return
    }
    const k = 0.2 / (1 + d / 260)
    cta.ox = dx * k
    cta.oy = dy * k
    cta.z = Math.min(0.22, d * 0.0016)
    cta.ry = clamp(dx * 0.0009, -0.12, 0.12)
    cta.rx = clamp(dy * 0.0009, -0.12, 0.12)
    if (d > 72) {
      cd.popped = true
      ctaPop()
    }
  })
  const ctaEnd = () => {
    if (!cd) return
    const c = cd
    cd = null
    root.classList.remove('is-dragging')
    if (c.popped) ctaAway()
    else if (!c.moved) ctaAuto()
    else
      track(
        gsap.to(cta, {
          ox: 0,
          oy: 0,
          z: 0,
          rx: 0,
          ry: 0,
          duration: RM ? 0 : 0.8,
          ease: 'elastic.out(1,.35)',
        })
      )
  }
  on(ctaHit, 'pointerup', ctaEnd)
  on(ctaHit, 'pointercancel', ctaEnd)
  on<KeyboardEvent>(ctaHit, 'keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    if (!ctaOut) ctaAuto()
  })
  function ctaPop() {
    root.classList.add('is-dragging')
    clackSound(1)
    clackWord(ptr.cx, ptr.cy - 40, labels.snap)
    track(
      gsap.to(cta, { z: 1.3, duration: RM ? 0 : 0.25, ease: 'back.out(2)' })
    )
    opts.onCtaPopped()
  }
  function ctaAuto() {
    if (ctaOut) return
    opts.onCtaPopped()
    track(
      gsap
        .timeline()
        .to(cta, {
          oy: 14,
          z: 0.2,
          rx: 0.1,
          duration: 0.22 * T,
          ease: 'power2.out',
        })
        .to(cta, { oy: -6, duration: 0.12 * T })
        .add(() => {
          clackSound(1)
          clackWord(
            W / 2,
            docRect(ctaHit).cy - window.scrollY - 90,
            labels.snap
          )
        })
        .to(cta, { z: 1.3, oy: -40, duration: 0.25 * T, ease: 'back.out(2)' })
        .add(ctaAway)
    )
  }
  function ctaAway() {
    ctaOut = true
    opts.onCtaPulled()
    track(
      gsap
        .timeline()
        .to(cta, {
          z: 5.5,
          alpha: 0,
          rz: -0.5,
          oy: '-=120',
          duration: 0.6 * T,
          ease: 'power2.in',
        })
        .add(() => {}, `+=${2.6 * T}`)
        .add(() => {
          Object.assign(cta, { ox: 0, oy: 0, rx: 0, ry: 0, rz: cta.rz0, z: 3 })
        })
        .to(cta, { alpha: 1, duration: 0.2 * T })
        .to(cta, {
          z: 0,
          duration: 0.45 * T,
          ease: 'power3.in',
          onComplete: () => {
            land(cta, 1)
            ctaOut = false
          },
        })
    )
  }

  // ---------------- per frame: physics + 3D sync ----------------
  let needR = 3
  let lastScroll = -1
  function stepMag(m: Mag, dt: number) {
    let moving = false
    if (m.mode === 'home' || m.mode === 'slot') {
      const inSlot = m.mode === 'slot'
      const tx = inSlot ? SL[m.slot].x : m.hx
      const ty = inSlot ? SL[m.slot].y : m.hy
      const tpx = inSlot ? slotPx() : L.px
      const hoverZ = inSlot ? 0.1 : 0.16
      const tz = m.hover ? hoverZ : 0
      const k = 170
      const c = 17
      const ns = Math.ceil(dt / (1 / 120))
      for (let i = 0, h = dt / ns; i < ns; i++) {
        m.ovx += (-k * m.ox - c * m.ovx) * h
        m.ovy += (-k * m.oy - c * m.ovy) * h
        m.ox += m.ovx * h
        m.oy += m.ovy * h
      }
      if (
        Math.abs(m.ox) + Math.abs(m.oy) + Math.abs(m.ovx) + Math.abs(m.ovy) <
        0.05
      )
        m.ox = m.oy = m.ovx = m.ovy = 0
      else moving = true
      if (
        m.lt &&
        (Math.abs(m.lt.x - tx) > 2 || Math.abs(m.lt.y - ty) > 2) &&
        !RM
      ) {
        m.ox += m.lt.x - tx
        m.oy += m.lt.y - ty
        moving = true
      }
      m.lt = { x: tx, y: ty }
      m.x = tx + m.ox
      m.y = ty + m.oy
      if (Math.abs(m.z - tz) > 0.002) {
        m.z = lerp(m.z, tz, ez(14, dt))
        moving = true
      }
      if (Math.abs(m.px - tpx) > 0.3) {
        m.px = lerp(m.px, tpx, ez(10, dt))
        moving = true
      }
      m.rz = lerp(m.rz, inSlot ? m.rzSlot : m.rz0, ez(10, dt))
      m.rx = lerp(m.rx, 0, ez(10, dt))
      m.ry = lerp(m.ry, 0, ez(10, dt))
      if (Math.abs(m.rx) + Math.abs(m.ry) > 0.002) moving = true
    } else if (m.mode === 'drag' && drag) {
      let tx = ptr.cx - drag.gx
      let ty = ptr.cy + window.scrollY - drag.gy
      const n = nearestSlot(tx, ty)
      const R = pullRadius()
      let pull = 0
      if (n.i >= 0 && n.d < R) {
        pull = Math.pow(1 - n.d / R, 1.6) * 0.85
        tx = lerp(tx, SL[n.i].x, pull)
        ty = lerp(ty, SL[n.i].y, pull)
      }
      SL.forEach((s, i) => s.el.classList.toggle('hot', i === n.i && n.d < R))
      const px = m.x
      const py = m.y
      m.x = lerp(m.x, tx, ez(26, dt))
      m.y = lerp(m.y, ty, ez(26, dt))
      m.vx = lerp(m.vx, (m.x - px) / Math.max(dt, 1e-3), ez(12, dt))
      m.vy = lerp(m.vy, (m.y - py) / Math.max(dt, 1e-3), ez(12, dt))
      m.z = lerp(m.z, 1.15 * (1 - pull * 0.55), ez(12, dt))
      m.px = lerp(m.px, L.px * 1.05, ez(8, dt))
      m.ry = clamp(m.vx * 0.0006, -0.42, 0.42)
      m.rx = clamp(m.vy * 0.0006, -0.42, 0.42)
      m.rz = lerp(m.rz, m.rz0 - clamp(m.vx * 0.00025, -0.3, 0.3), ez(8, dt))
      moving = true
    } else if (m.mode === 'pin') {
      m.x = m.ax
      m.y = m.ay
      m.px =
        (m.kind === 'ring' ? 92 : 62) *
        clamp(Math.min(W / 1440, H / 860), 0.8, 1.1)
      if (!gsap.isTweening(m)) m.rz = m.rz0
    } else if (m.mode === 'cta') {
      m.x = m.ax + m.ox
      m.y = m.ay + m.oy
      m.px = m.aw
    } else {
      moving = true
    }
    if (gsap.isTweening(m) || (m.kind === 'cta' && cd)) moving = true
    if (m.sq < 0.999 || m.sc < 0.999) moving = true
    return moving
  }
  function sync3D(m: Mag) {
    const sy = m.y - window.scrollY
    const R = m.px * 1.2 + 120
    const vis =
      m.alpha > 0.01 && sy > -R && sy < H + R && m.x > -R && m.x < W + R
    m.grp.visible = vis
    m.blob.visible = vis
    if (!vis) return
    const w = toWorld(m.x, sy, m.z)
    m.grp.position.set(w.x, w.y, w.z)
    const k = (m.px / pxu(0) / m.grp.userData.unit) * m.sc
    const sq = m.sq
    m.grp.scale.set(
      k * (1 + (1 - sq) * 0.42),
      k * (1 + (1 - sq) * 0.42),
      k * sq
    )
    m.grp.rotation.set(m.rx, m.ry, m.rz)
    if (m.grp.userData.mats && m.alpha < 1.001)
      m.grp.userData.mats.forEach((x) => (x.opacity = m.alpha))
    // contact shadow on the door: the higher the magnet, the softer and fainter
    const w0 = toWorld(m.x, sy, 0)
    const wz = Math.max(0, m.z)
    const o0 = (m.px / pxu(0)) * 0.035
    m.blob.position.set(
      w0.x + o0 + wz * (-LIGHT.x / LIGHT.z),
      w0.y - o0 * 1.4 + wz * (-LIGHT.y / LIGHT.z),
      0.003
    )
    const isCta = m.kind === 'cta'
    const bs = (m.px / pxu(0)) * (isCta ? 1 : 1.08) * (1 + wz * 0.55) * m.sc
    m.blob.scale.set(
      bs,
      bs * (isCta ? (m.grp.userData.aspect || 0.3) * 1.25 : 1),
      1
    )
    const mat = m.blob.material as { opacity: number }
    mat.opacity = ((isCta ? 0.36 : 0.5) / (1 + wz * 2.2)) * m.alpha
  }
  function syncHandle() {
    const r = L.hd
    const sy = r.cy - window.scrollY
    const vis = sy > -100 && sy < H + 100
    handle.grp.visible = vis
    if (!vis) return
    const a = toWorld(r.l, sy, 0.42)
    const b = toWorld(r.r, sy, 0.42)
    const len = b.x - a.x
    const rad = Math.min(0.13, 24 / pxu(0) / 2)
    const U = handle.parts
    handle.grp.position.set((a.x + b.x) / 2, a.y, 0)
    U.bar.scale.set(rad / 0.5, len, rad / 0.5)
    U.bar.position.set(0, 0, 0.42)
    U.c1.scale.setScalar(rad / 0.5)
    U.c1.position.set(len / 2, 0, 0.42)
    U.c2.scale.setScalar(rad / 0.5)
    U.c2.position.set(-len / 2, 0, 0.42)
    ;[U.p1, U.p2].forEach((p, i) => {
      p.scale.set((rad / 0.5) * 0.8, 0.42, (rad / 0.5) * 0.8)
      p.position.set((i ? -1 : 1) * (len / 2 - rad * 2.2), 0, 0.21)
    })
  }
  function syncDom(m: Mag) {
    if (!m.btn || !m.lab) return
    const sy = m.y - window.scrollY
    const s = m.px * 0.84 * (1 + m.z * 0.12)
    m.btn.style.width = m.btn.style.height = `${s}px`
    m.btn.style.transform = `translate(${(m.x - s / 2).toFixed(1)}px,${(sy - s / 2).toFixed(1)}px)`
    const show =
      m.mode === 'home' && Math.abs(m.ox) + Math.abs(m.oy) < 4 && m.z < 0.3
    m.lab.classList.toggle('off', !show)
    m.lab.style.transform = `translate(${m.x.toFixed(1)}px,${(sy + m.px * 0.5 + 4).toFixed(1)}px) translateX(-50%)`
  }
  function syncTags() {
    const br = rrBoard.getBoundingClientRect()
    const place = (el: HTMLElement, m: Mag) => {
      el.style.left = `${m.x - m.px * 0.56 - br.left}px`
      el.style.top = `${m.y - window.scrollY - br.top}px`
    }
    place(tagA, rA)
    tagA.style.opacity = String(rA.alpha * (rA.y > L.rr.y + 30 ? 0 : 1))
    place(tagB, rB)
    const dPin = Math.hypot(rB.x - L.rr.x, rB.y - L.rr.y)
    const atWait = Math.hypot(rB.x - L.rr.wx, rB.y - L.rr.wy) < 6
    tagB.style.opacity = dPin < 6 || atWait ? '1' : '0'
    tagB.dataset.state = dPin < 4 ? 'on' : 'wait'
  }
  function sectionAtCenter() {
    const y = window.scrollY + H * 0.5
    for (const id of ['charge', 'reroute', 'hook']) {
      const e = q(`[data-section="${id}"]`)
      if (e && docRect(e).t <= y) return id
    }
    return 'fridge'
  }
  let colI = 0
  let colT = 0
  function pointerFrame() {
    const dx = ptr.cx - ptr.px
    const dy = ptr.cy - ptr.py
    ptr.px = ptr.cx
    ptr.py = ptr.cy
    if (!ptr.moved) return
    ptr.moved = false
    const sp = Math.hypot(dx, dy)
    if (sp < 0.5 || !fluid) return
    const kk = sp > 70 ? 70 / sp : 1
    colT += sp
    if (colT > 420) {
      colT = 0
      colI++
    }
    const sec = sectionAtCenter()
    const light = curPal.bg === '#F2EFE6'
    const cs =
      sec === 'fridge'
        ? [
            shade(curPal.bg, light ? -0.12 : 0.22),
            shade(curPal.bg, light ? -0.06 : -0.12),
          ]
        : SEC_COLS[sec]
    const n = clamp(Math.ceil(sp / 22), 1, 10)
    for (let k = 1; k <= n; k++) {
      const t = k / n
      fluid.splat(
        ptr.cx - dx * (1 - t),
        ptr.cy - dy * (1 - t),
        ((dx * kk) / W) * 6500,
        ((dy * kk) / H) * 6500,
        cs[colI % cs.length],
        clamp((sp * kk) / 90, 0.06, 0.26),
        0.0017
      )
    }
  }
  let ready = false
  let running = true
  let raf = 0
  let frameCount = 0
  let last = performance.now()
  function frame(now: number) {
    if (!running) return
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    if (++frameCount % 20 === 0) {
      layout()
      tweens.forEach((t) => {
        if (!t.isActive() && t.progress() === 1) tweens.delete(t)
      })
    }
    pointerFrame()
    let moving = false
    MAGS.forEach((m) => {
      if (stepMag(m, dt)) moving = true
    })
    if (window.scrollY !== lastScroll) {
      lastScroll = window.scrollY
      moving = true
    }
    if (rrState === 'playing') moving = true
    LOGO.forEach(syncDom)
    syncTags()
    if (ready) {
      if (moving) needR = 3
      if (needR > 0) {
        needR--
        MAGS.forEach(sync3D)
        syncHandle()
        R3.render()
      }
    }
    if (fluid) {
      fluid.step(Math.min(dt, 1 / 30), now, dt)
      fluid.render(now / 1000)
    }
    raf = requestAnimationFrame(frame)
  }
  on(document, 'visibilitychange', () => {
    if (document.hidden) {
      running = false
      cancelAnimationFrame(raf)
      return
    }
    if (running) return
    running = true
    last = performance.now()
    raf = requestAnimationFrame(frame)
  })
  on(window, 'resize', () => {
    W = window.innerWidth
    H = window.innerHeight
    R3.resize()
    fluid?.resize()
    layout()
    needR = 3
  })

  // ---------------- boot ----------------
  layout()
  LOGO.forEach((m) => {
    m.x = m.hx
    m.y = m.hy
    m.px = L.px
  })
  rrReset(false)
  let disposed = false
  Promise.resolve(document.fonts?.ready)
    .then(() => R3.ready())
    .then(() => {
      if (disposed) return
      layout()
      LOGO.forEach((m) => {
        if (m.mode !== 'home') return
        m.x = m.hx
        m.y = m.hy
      })
      rrReset(false)
      ready = true
      needR = 4
      root.classList.add('is-3d-ready')
      if (RM) return
      // intro: the magnets snap onto the door one by one
      LOGO.forEach((m, i) => {
        if (m.mode !== 'home') return
        m.sc = 0.01
        m.z = 2.2
        track(
          gsap.to(m, {
            sc: 1,
            duration: 0.5,
            delay: 0.15 + i * 0.06,
            ease: 'back.out(2)',
          })
        )
        track(
          gsap.to(m, {
            z: 0,
            duration: 0.42,
            delay: 0.15 + i * 0.06,
            ease: 'power3.in',
            onComplete: () => {
              if (i % 3 === 0) land(m, 0.3)
              else
                track(
                  gsap.fromTo(
                    m,
                    { sq: 0.7 },
                    { sq: 1, duration: 0.6, ease: 'elastic.out(1,.35)' }
                  )
                )
            },
          })
        )
      })
    })
    .catch(() => {})
  raf = requestAnimationFrame(frame)

  return {
    setBoard,
    setSound(value) {
      soundOn = value
      if (!value) return
      try {
        audio = audio ?? new AudioContext()
        void audio.resume()
        clackSound(0.7)
      } catch {
        soundOn = false
      }
    },
    setLabels(value) {
      labels = value
    },
    playReroute: rrPlay,
    resetReroute: rrReset,
    knock(el) {
      const m = MAGS.find((x) => x.anchor === el)
      if (m) knock(m)
    },
    dispose() {
      disposed = true
      running = false
      cancelAnimationFrame(raf)
      tweens.forEach((t) => t.kill())
      tweens.clear()
      MAGS.forEach(kill)
      if (fluid) gsap.killTweensOf(fluid.wipe)
      listeners.forEach(([t, type, fn, o]) =>
        t.removeEventListener(type, fn, o)
      )
      LOGO.forEach((m) => {
        m.btn?.style.removeProperty('transform')
        m.btn?.style.removeProperty('width')
        m.btn?.style.removeProperty('height')
        m.lab?.style.removeProperty('transform')
      })
      root.classList.remove('is-dragging', 'is-3d-ready')
      R3.dispose()
      fluid?.dispose()
      void audio?.close()
      fx.replaceChildren()
    },
  }
}
