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
import {
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  VSMShadowMap,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type MeshPhysicalMaterialParameters,
  type Texture,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'

/**
 * three.js scene for the fridge magnets: SVG extrusions on a die-cut acrylic
 * base with a rubber back, enamel clear coat, a real shadow map and a soft
 * contact shadow. Ported from the approved prototype.
 */
export type IconGeometry = {
  svg: string
  paths: string[]
  cut: [number, number][]
  bb: [number, number, number, number]
  side: string
  fillRule: string
}
export type CtaGeometry = {
  paths: string[]
  colors: string[]
  cut: [number, number][]
  bb: [number, number, number, number]
}
export type MagnetGeometryData = Record<string, IconGeometry | CtaGeometry>

export type MagnetGroup = Group & {
  userData: { mats?: Material[]; unit: number; aspect?: number }
}
type HandleParts = { bar: Mesh; c1: Mesh; c2: Mesh; p1: Mesh; p2: Mesh }

export const FOV = 30
export const DIST = 14
export const LIGHT = { x: -5, y: 7, z: 14 }
const TANH = Math.tan(((FOV / 2) * Math.PI) / 180)
export const visibleHeight = (z: number) => 2 * (DIST - z) * TANH

const flip = new Matrix4().makeRotationX(Math.PI)

/** SVG space (y down) → y up, facing the camera, back face at z = 0 */
function extrude(
  shapes: Shape[],
  depth: number,
  bt: number,
  bs: number,
  segs: number,
  cs = 12
): BufferGeometry {
  const g = new ExtrudeGeometry(shapes, {
    depth,
    bevelEnabled: bt > 0,
    bevelThickness: bt,
    bevelSize: bs,
    bevelSegments: segs,
    curveSegments: cs,
  })
  g.applyMatrix4(flip)
  g.translate(0, 0, depth + bt)
  return g
}
function shapeFrom(points: [number, number][]): Shape {
  const s = new Shape()
  points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)))
  s.closePath()
  return s
}
function svgShapes(ds: string[], fillRule: string, viewBox = ''): Shape[] {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" ${viewBox}>${ds
    .map((d) => `<path d="${d}" fill-rule="${fillRule}"/>`)
    .join('')}</svg>`
  const out: Shape[] = []
  new SVGLoader()
    .parse(svg)
    .paths.forEach((p) => p.toShapes(true).forEach((s) => out.push(s)))
  return out
}
const physical = (o: MeshPhysicalMaterialParameters) =>
  new MeshPhysicalMaterial({
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    ...o,
  })
const circle = (r: number) => {
  const s = new Shape()
  s.absarc(0, 0, r, 0, Math.PI * 2, false)
  return s
}
const ring = (r1: number, r2: number) => {
  const s = circle(r1)
  const h = new Path()
  h.absarc(0, 0, r2, 0, Math.PI * 2, true)
  s.holes.push(h)
  return s
}

export function createMagnetScene(
  canvas: HTMLCanvasElement,
  geometry: MagnetGeometryData,
  ctaKey: string,
  view: () => { w: number; h: number; dpr: number }
) {
  const probe = document.createElement('canvas')
  if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) {
    throw new Error('WebGL unavailable')
  }
  const { w: W0, h: H0, dpr } = view()
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
    premultipliedAlpha: true,
  })
  renderer.setPixelRatio(dpr)
  renderer.setSize(W0, H0, false)
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 0.95
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = VSMShadowMap

  const scene = new Scene()
  const pmrem = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const envTarget = pmrem.fromScene(room, 0.04)
  scene.environment = envTarget.texture
  scene.environmentIntensity = 0.55
  const camera = new PerspectiveCamera(FOV, W0 / H0, 0.1, 100)
  camera.position.set(0, 0, DIST)

  const key = new DirectionalLight(0xfff4e8, 1.75)
  key.position.set(LIGHT.x, LIGHT.y, LIGHT.z)
  key.target.position.set(0, 0, 0)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.radius = 5
  key.shadow.blurSamples = 12
  key.shadow.bias = -0.0005
  scene.add(key, key.target)
  const fitShadow = () => {
    const { w, h } = view()
    const vh = visibleHeight(0)
    const s = Math.max((vh * w) / h, vh) * 0.62 + 1
    const c = key.shadow.camera
    c.left = -s
    c.right = s
    c.top = s
    c.bottom = -s
    c.near = 1
    c.far = 40
    c.updateProjectionMatrix()
  }
  fitShadow()
  scene.add(new HemisphereLight(0xffffff, 0x3a3330, 0.3))
  const rim = new DirectionalLight(0xffffff, 0.6)
  rim.position.set(7, 4, 4)
  scene.add(rim)
  const catcher = new Mesh(
    new PlaneGeometry(200, 200),
    new ShadowMaterial({ color: 0x1c0c04, opacity: 0.42 })
  )
  catcher.position.z = -0.004
  catcher.receiveShadow = true
  scene.add(catcher)
  const maxAni = renderer.capabilities.getMaxAnisotropy()

  // contact shadow sprite (radial gradient)
  const bc = document.createElement('canvas')
  bc.width = bc.height = 128
  const bx = bc.getContext('2d') as CanvasRenderingContext2D
  const gr = bx.createRadialGradient(64, 64, 0, 64, 64, 64)
  gr.addColorStop(0, 'rgba(0,0,0,.85)')
  gr.addColorStop(0.45, 'rgba(0,0,0,.42)')
  gr.addColorStop(1, 'rgba(0,0,0,0)')
  bx.fillStyle = gr
  bx.fillRect(0, 0, 128, 128)
  const blobTex = new CanvasTexture(bc)
  const blobGeo = new PlaneGeometry(1, 1)

  const M = {
    rubber: new MeshStandardMaterial({ color: 0x1c1a18, roughness: 0.85 }),
    creamF: physical({ color: 0xfbf7ee, roughness: 0.26 }),
    creamS: physical({ color: 0xe9e1d0, roughness: 0.32 }),
    chrome: new MeshPhysicalMaterial({
      color: 0xe9e6e1,
      metalness: 1,
      roughness: 0.16,
      envMapIntensity: 1.1,
    }),
    chromeD: new MeshPhysicalMaterial({
      color: 0x8d8a86,
      metalness: 1,
      roughness: 0.3,
    }),
  }
  const GEO: Record<
    string,
    { rub: BufferGeometry; base: BufferGeometry; lg: BufferGeometry; w: number; h: number }
  > = {}
  const TEX: Record<string, CanvasTexture & { ready?: Promise<void> }> = {}

  const icon = (pid: string) => geometry[pid] as IconGeometry
  const logoGeo = (pid: string) => {
    if (GEO[pid]) return GEO[pid]
    const J = icon(pid)
    const bb = J.bb
    const cx = (bb[0] + bb[2]) / 2
    const cy = (bb[1] + bb[3]) / 2
    const cut = shapeFrom(J.cut)
    const rub = extrude([cut], 0.45, 0, 0, 0)
    rub.translate(-cx, cy, 0)
    rub.scale(0.965, 0.965, 1)
    const base = extrude([cut], 1.6, 0.34, 0.34, 4)
    base.translate(-cx, cy, 0.32)
    const lg = extrude(svgShapes(J.paths, J.fillRule, 'viewBox="0 0 24 24"'), 0.78, 0.17, 0.1, 3, 14)
    lg.translate(-cx, cy, 0.32 + 1.6 + 0.68 - 0.1)
    GEO[pid] = { rub, base, lg, w: bb[2] - bb[0] + 0.68, h: bb[3] - bb[1] + 0.68 }
    return GEO[pid]
  }
  const iconTex = (pid: string) => {
    if (TEX[pid]) return TEX[pid]
    const c = document.createElement('canvas')
    c.width = c.height = 512
    const t: CanvasTexture & { ready?: Promise<void> } = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = maxAni
    t.repeat.set(1 / 24, -1 / 24)
    t.offset.set(0, 1)
    const ctx = c.getContext('2d') as CanvasRenderingContext2D
    ctx.fillStyle = icon(pid).side
    ctx.fillRect(0, 0, 512, 512)
    t.ready = new Promise<void>((resolve) => {
      const im = new Image()
      im.addEventListener('load', () => {
        ctx.clearRect(0, 0, 512, 512)
        ctx.drawImage(im, 0, 0, 512, 512)
        t.needsUpdate = true
        resolve()
      })
      im.addEventListener('error', () => resolve())
      im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(icon(pid).svg)}`
    })
    TEX[pid] = t
    return t
  }
  const addTo = (grp: Group, geo: BufferGeometry, mat: Material | Material[]) => {
    const m = new Mesh(geo, mat)
    m.castShadow = true
    grp.add(m)
    return m
  }

  function mkLogo(pid: string, opt: { fade?: boolean; edge?: string } = {}) {
    const g = logoGeo(pid)
    const J = icon(pid)
    const grp = new Group() as MagnetGroup
    const tex = iconTex(pid)
    const tr = !!opt.fade
    const mF = physical({
      color: 0xffffff,
      map: tex,
      roughness: 0.4,
      envMapIntensity: 0.55,
      clearcoatRoughness: 0.08,
      transparent: tr,
    })
    const mS = physical({ color: new Color(J.side), roughness: 0.34, transparent: tr })
    const bF = tr ? M.creamF.clone() : M.creamF
    const bS = tr ? M.creamS.clone() : M.creamS
    if (tr) bF.transparent = bS.transparent = true
    const bSide = opt.edge
      ? physical({ color: new Color(opt.edge), roughness: 0.3, transparent: tr })
      : bS
    const rub = tr ? M.rubber.clone() : M.rubber
    if (tr) rub.transparent = true
    addTo(grp, g.rub, rub)
    addTo(grp, g.base, [bF, bSide])
    addTo(grp, g.lg, [mF, mS])
    grp.userData = { mats: [mF, mS, bF, bSide, rub], unit: Math.max(g.w, g.h) }
    scene.add(grp)
    return grp
  }

  const RG: Record<string, BufferGeometry> = {}
  function mkRound(kind: 'ring' | 'dot', color: string) {
    const grp = new Group() as MagnetGroup
    if (!RG.rub) {
      RG.rub = extrude([circle(11.6)], 0.45, 0, 0, 0)
      RG.base = extrude([circle(11.2)], 1.7, 0.55, 0.55, 5, 96)
      RG.base.translate(0, 0, 0.3)
      const top = 0.3 + 1.7 + 1.1 - 0.08
      RG.cap = extrude([circle(6.6)], 0.3, 0.16, 0.12, 3, 96)
      RG.cap.translate(0, 0, top)
      RG.ring = extrude([ring(9.2, 4.8)], 0.5, 0.16, 0.12, 3, 96)
      RG.ring.translate(0, 0, top)
      RG.core = extrude([circle(4.2)], 0.2, 0.08, 0.06, 2, 64)
      RG.core.translate(0, 0, top)
    }
    addTo(grp, RG.rub, M.rubber)
    if (kind === 'ring') {
      addTo(grp, RG.base, [M.creamF, M.creamS])
      addTo(grp, RG.ring, physical({ color: 0xff4f1f, roughness: 0.28 }))
      addTo(grp, RG.core, physical({ color: 0x0a0a0a, roughness: 0.35 }))
    } else {
      const c = new Color(color)
      const s = physical({ color: c.clone().multiplyScalar(0.82), roughness: 0.3 })
      addTo(grp, RG.base, [physical({ color: c, roughness: 0.27 }), s])
      addTo(grp, RG.cap, [
        physical({ color: c.clone().lerp(new Color(0xffffff), 0.14), roughness: 0.22 }),
        s,
      ])
    }
    grp.userData = { unit: 24.2 }
    scene.add(grp)
    return grp
  }

  /** the big die-cut "free key" magnet */
  function mkCta() {
    const J = geometry[ctaKey] as CtaGeometry
    const bb = J.bb
    const cx = (bb[0] + bb[2]) / 2
    const cy = (bb[1] + bb[3]) / 2
    const grp = new Group() as MagnetGroup
    const cut = shapeFrom(J.cut)
    const U = 40 // glyph units are large: scale the extrusion with them
    const rub = extrude([cut], 0.45 * U, 0, 0, 0)
    rub.translate(-cx, cy, 0)
    rub.scale(0.985, 0.985, 1)
    const base = extrude([cut], 1.6 * U, 0.34 * U, 0.34 * U, 4)
    base.translate(-cx, cy, 0.32 * U)
    const zTop = (0.32 + 1.6 + 0.68 - 0.1) * U
    const parts: [Shape[], Shape[]] = [[], []]
    J.paths.forEach((d, i) =>
      svgShapes([d], 'nonzero').forEach((s) => parts[J.colors[i] === 'key' ? 1 : 0].push(s))
    )
    const bF = physical({ color: 0x0e0d0c, roughness: 0.36, envMapIntensity: 0.45, transparent: true })
    const bS = physical({ color: 0x26221f, roughness: 0.4, envMapIntensity: 0.45, transparent: true })
    const r = M.rubber.clone()
    r.transparent = true
    addTo(grp, rub, r)
    addTo(grp, base, [bF, bS])
    const tF = physical({ color: 0xffd23f, roughness: 0.3, envMapIntensity: 0.5, transparent: true })
    const tS = physical({ color: 0xc99a12, roughness: 0.3, transparent: true })
    const kF = physical({ color: 0xff4f1f, roughness: 0.3, envMapIntensity: 0.5, transparent: true })
    const kS = physical({ color: 0xb8320e, roughness: 0.3, transparent: true })
    const pairs: [Material, Material][] = [
      [tF, tS],
      [kF, kS],
    ]
    parts.forEach((shapes, i) => {
      if (!shapes.length) return
      const g = extrude(shapes, 0.55 * U, 0.16 * U, 0.1 * U, 3, 10)
      g.translate(-cx, cy, zTop)
      addTo(grp, g, pairs[i])
    })
    grp.userData = {
      mats: [bF, bS, r, tF, tS, kF, kS],
      unit: bb[2] - bb[0] + 0.68 * U,
      aspect: (bb[3] - bb[1]) / (bb[2] - bb[0]),
    }
    scene.add(grp)
    return grp
  }

  /** chrome fridge handle between the two doors */
  function mkHandle() {
    const grp = new Group()
    const bar = new Mesh(new CylinderGeometry(0.5, 0.5, 1, 48, 1), M.chrome)
    bar.rotation.z = Math.PI / 2
    bar.castShadow = true
    grp.add(bar)
    const capG = new SphereGeometry(0.5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2)
    const c1 = new Mesh(capG, M.chrome)
    c1.rotation.z = -Math.PI / 2
    const c2 = new Mesh(capG, M.chrome)
    c2.rotation.z = Math.PI / 2
    grp.add(c1, c2)
    const postG = new CylinderGeometry(0.34, 0.42, 1, 32)
    const p1 = new Mesh(postG, M.chromeD)
    const p2 = new Mesh(postG, M.chromeD)
    for (const p of [p1, p2]) {
      p.rotation.x = Math.PI / 2
      p.castShadow = true
      grp.add(p)
    }
    const parts: HandleParts = { bar, c1, c2, p1, p2 }
    grp.userData = parts
    scene.add(grp)
    return { grp, parts }
  }

  function mkBlob() {
    const m = new Mesh(
      blobGeo,
      new MeshBasicMaterial({
        map: blobTex,
        transparent: true,
        depthWrite: false,
        color: 0x000000,
        opacity: 0.4,
      })
    )
    m.renderOrder = -1
    scene.add(m)
    return m
  }

  return {
    mkLogo,
    mkRound,
    mkCta,
    mkHandle,
    mkBlob,
    resize() {
      const { w, h, dpr: d } = view()
      renderer.setPixelRatio(d)
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      fitShadow()
    },
    render() {
      renderer.render(scene, camera)
    },
    ready: () => Promise.all(Object.values(TEX).map((t) => t.ready)),
    dispose() {
      const geos = new Set<BufferGeometry>()
      const mats = new Set<Material>()
      const texs = new Set<Texture>([blobTex, ...Object.values(TEX)])
      scene.traverse((o) => {
        if (!(o instanceof Mesh)) return
        geos.add(o.geometry as BufferGeometry)
        const list = Array.isArray(o.material) ? o.material : [o.material]
        list.forEach((m: Material) => mats.add(m))
      })
      geos.forEach((g) => g.dispose())
      mats.forEach((m) => m.dispose())
      texs.forEach((t) => t.dispose())
      envTarget.dispose()
      pmrem.dispose()
      room.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

export type MagnetScene = ReturnType<typeof createMagnetScene>
