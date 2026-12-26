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
import { useEffect, useRef } from 'react'
import * as THREE from 'three'

export type RouterPortId = 'claude' | 'openai' | 'gemini' | 'deepseek'

interface BladeConfig {
  id: RouterPortId
  slot: string
  brand: string
  sub: string
  accent: string
  accentHex: number
  dark: boolean
}

const BLADE_CONFIGS: readonly BladeConfig[] = [
  {
    id: 'claude',
    slot: '01',
    brand: 'CLAUDE',
    sub: 'SONNET 4.5',
    accent: '#ff4f1f',
    accentHex: 0xff4f1f,
    dark: false,
  },
  {
    id: 'openai',
    slot: '02',
    brand: 'OPENAI',
    sub: 'GPT-5 CODEX',
    accent: '#ff7a3c',
    accentHex: 0xff7a3c,
    dark: true,
  },
  {
    id: 'gemini',
    slot: '03',
    brand: 'GEMINI',
    sub: '3 PRO',
    accent: '#2558d9',
    accentHex: 0x2558d9,
    dark: false,
  },
  {
    id: 'deepseek',
    slot: '04',
    brand: 'DEEPSEEK',
    sub: 'V3.2 / R1',
    accent: '#178a4e',
    accentHex: 0x178a4e,
    dark: false,
  },
]

function createBladeTexture(cfg: BladeConfig): THREE.CanvasTexture | null {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 512
  const ctx = c.getContext('2d')
  if (!ctx) return null

  ctx.fillStyle = cfg.dark ? '#171715' : '#f4f0e7'
  ctx.fillRect(0, 0, 256, 512)

  ctx.strokeStyle = cfg.dark ? 'rgba(255,255,255,0.08)' : 'rgba(10,10,10,0.08)'
  ctx.lineWidth = 4
  ctx.strokeRect(10, 10, 236, 492)

  ctx.fillStyle = cfg.accent
  ctx.font = '700 44px monospace'
  ctx.fillText(cfg.slot, 26, 74)

  ctx.fillStyle = cfg.dark ? '#f4f1ea' : '#141413'
  ctx.font = '800 36px sans-serif'
  ctx.fillText(cfg.brand, 26, 128)

  ctx.fillStyle = cfg.dark ? 'rgba(244,241,234,0.55)' : 'rgba(20,20,19,0.52)'
  ctx.font = '600 20px monospace'
  ctx.fillText(cfg.sub, 26, 162)

  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = cfg.dark ? 'rgba(255,255,255,0.12)' : 'rgba(10,10,10,0.12)'
    ctx.fillRect(26, 200 + i * 22, 204, 8)
  }

  ctx.fillStyle = cfg.accent
  ctx.fillRect(26, 360, 204, 18)

  ctx.fillStyle = cfg.dark ? 'rgba(255,255,255,0.38)' : 'rgba(10,10,10,0.38)'
  ctx.font = '600 16px monospace'
  ctx.fillText('OPTICAL BLADE', 26, 446)
  ctx.fillText('HOT-SWAP · 429', 26, 472)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function createHubLabelTexture(): THREE.CanvasTexture | null {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 128
  const ctx = c.getContext('2d')
  if (!ctx) return null

  ctx.fillStyle = '#151513'
  ctx.fillRect(0, 0, 512, 128)
  ctx.fillStyle = '#ff4f1f'
  ctx.fillRect(22, 28, 14, 72)
  ctx.fillStyle = '#f4f1ea'
  ctx.font = '700 34px monospace'
  ctx.fillText('1 KEY IN  →  OPTICAL BUS', 54, 66)
  ctx.fillStyle = 'rgba(244,241,234,0.58)'
  ctx.font = '500 21px monospace'
  ctx.fillText('UNIFIED RELAY · AUTO 429 FAILOVER', 54, 100)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export interface RelayRouterCanvasProps {
  activePort: RouterPortId
}

export function RelayRouterCanvas(props: RelayRouterCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const activePortRef = useRef<RouterPortId>(props.activePort)

  useEffect(() => {
    activePortRef.current = props.activePort
  }, [props.activePort])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch {
      return
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.15

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100)
    camera.position.set(0.0, 2.0, 7.6)
    camera.lookAt(0, 0.25, 0)

    const hemi = new THREE.HemisphereLight(0xfff9f0, 0xd8d0c0, 1.35)
    scene.add(hemi)
    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.2)
    keyLight.position.set(4.5, 6.5, 5.2)
    scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(0xff5b2b, 1.35)
    rimLight.position.set(-4.5, 2.5, -3.5)
    scene.add(rimLight)
    const activeGlow = new THREE.PointLight(0xff4f1f, 3.2, 6)
    activeGlow.position.set(-0.9, 0.8, 1.2)
    scene.add(activeGlow)

    const syncTheme = () => {
      const dark = document.documentElement.classList.contains('dark')
      hemi.intensity = dark ? 0.95 : 1.35
      keyLight.intensity = dark ? 1.8 : 2.2
    }
    syncTheme()

    const themeObserver = new MutationObserver(syncTheme)
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    })

    const rig = new THREE.Group()
    rig.position.y = 0.22
    scene.add(rig)

    const matChassis = new THREE.MeshStandardMaterial({
      color: 0xeae5da,
      roughness: 0.34,
      metalness: 0.12,
    })
    const matDarkAlu = new THREE.MeshStandardMaterial({
      color: 0x161614,
      roughness: 0.42,
      metalness: 0.48,
    })
    const matOrange = new THREE.MeshStandardMaterial({
      color: 0xff4f1f,
      roughness: 0.28,
      metalness: 0.12,
      emissive: 0xff4f1f,
      emissiveIntensity: 0.45,
    })
    const matGlass = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.08,
      metalness: 0.05,
      transmission: 0.65,
      transparent: true,
      opacity: 0.48,
      clearcoat: 1,
    })

    const textures: THREE.Texture[] = []
    const geometries: THREE.BufferGeometry[] = []
    const materials: THREE.Material[] = [
      matChassis,
      matDarkAlu,
      matOrange,
      matGlass,
    ]

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g)
      return g
    }
    const trackMat = <T extends THREE.Material>(m: T): T => {
      materials.push(m)
      return m
    }

    // Chassis base, backplane, walls, top rail
    const basePlate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.95, 0.16, 1.85)),
      matDarkAlu
    )
    basePlate.position.set(0, -0.78, 0)
    rig.add(basePlate)

    const backplane = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.86, 1.56, 0.18)),
      matDarkAlu
    )
    backplane.position.set(0, 0.06, -0.74)
    rig.add(backplane)

    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.14, 1.62, 1.54)),
        matChassis
      )
      wall.position.set(side * 1.44, 0.06, -0.06)
      rig.add(wall)
    }

    const topRail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(3.02, 0.12, 1.58)),
      matChassis
    )
    topRail.position.set(0, 0.9, -0.06)
    rig.add(topRail)

    const glassCover = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.74, 0.03, 1.38)),
      matGlass
    )
    glassCover.position.set(0, 0.97, -0.04)
    rig.add(glassCover)

    // Front 1 KEY IN optical hub
    const hub = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.72, 0.24, 0.44)),
      matDarkAlu
    )
    hub.position.set(0, -0.58, 0.92)
    rig.add(hub)

    const hubTex = createHubLabelTexture()
    if (hubTex) {
      textures.push(hubTex)
      const hubFace = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(1.62, 0.2)),
        trackMat(new THREE.MeshBasicMaterial({ map: hubTex }))
      )
      hubFace.position.set(0, -0.58, 1.145)
      rig.add(hubFace)
    }

    const hubLed = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.66, 0.035, 0.04)),
      matOrange
    )
    hubLed.position.set(0, -0.45, 1.11)
    rig.add(hubLed)

    interface BladeState {
      id: RouterPortId
      group: THREE.Group
      ledMat: THREE.MeshStandardMaterial
      accentHex: number
      targetZ: number
      curZ: number
    }

    const blades: BladeState[] = []
    const fiberCurves: THREE.QuadraticBezierCurve3[] = []
    const fiberMats: THREE.MeshStandardMaterial[] = []

    const bladeXs = [-0.94, -0.31, 0.31, 0.94]

    BLADE_CONFIGS.forEach((cfg, idx) => {
      const bx = bladeXs[idx]
      const g = new THREE.Group()
      g.position.set(bx, 0.05, 0)

      const tex = createBladeTexture(cfg)
      if (tex) textures.push(tex)

      const sideMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: cfg.dark ? 0x1e1d1a : 0xf2eee4,
          roughness: 0.35,
          metalness: cfg.dark ? 0.4 : 0.08,
        })
      )
      let frontColor = 0xffffff
      if (!tex) {
        frontColor = cfg.dark ? 0x1e1d1a : 0xf2eee4
      }
      const frontMat = trackMat(
        new THREE.MeshStandardMaterial({
          map: tex ?? undefined,
          color: frontColor,
          roughness: 0.36,
          metalness: 0.1,
        })
      )

      const body = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.54, 1.38, 1.24)),
        [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat]
      )
      g.add(body)

      const ledMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: cfg.accentHex,
          emissive: cfg.accentHex,
          emissiveIntensity: idx === 0 ? 1.8 : 0.2,
          roughness: 0.2,
        })
      )
      const ledStrip = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.46, 0.05, 0.04)),
        ledMat
      )
      ledStrip.position.set(0, 0.64, 0.62)
      g.add(ledStrip)

      const handle = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.28, 0.045, 0.12)),
        matDarkAlu
      )
      handle.position.set(0, -0.58, 0.66)
      g.add(handle)

      const isInit = cfg.id === activePortRef.current
      const startZ = isInit ? 0.34 : 0.0
      g.position.z = startZ
      rig.add(g)

      blades.push({
        id: cfg.id,
        group: g,
        ledMat,
        accentHex: cfg.accentHex,
        targetZ: startZ,
        curZ: startZ,
      })

      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0, -0.54, 0.72),
        new THREE.Vector3(bx * 0.55, -0.68, 0.85),
        new THREE.Vector3(bx, -0.56, 0.62)
      )
      fiberCurves.push(curve)

      const fMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: cfg.accentHex,
          emissive: cfg.accentHex,
          emissiveIntensity: isInit ? 1.5 : 0.15,
          transparent: true,
          opacity: isInit ? 0.95 : 0.25,
          roughness: 0.25,
        })
      )
      fiberMats.push(fMat)
      const tube = new THREE.Mesh(
        trackGeo(new THREE.TubeGeometry(curve, 24, 0.024, 8, false)),
        fMat
      )
      rig.add(tube)
    })

    // Streaming token packets
    const packetGeo = trackGeo(new THREE.SphereGeometry(0.046, 12, 12))
    const packetMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffd23f }))
    const packets: Array<{ mesh: THREE.Mesh; offset: number }> = []
    for (let i = 0; i < 6; i++) {
      const pkt = new THREE.Mesh(packetGeo, packetMat)
      rig.add(pkt)
      packets.push({ mesh: pkt, offset: i / 6 })
    }

    const resize = () => {
      const parent = canvas.parentElement
      if (!parent) return
      const rect = parent.getBoundingClientRect()
      const w = Math.max(1, Math.floor(rect.width))
      const h = Math.max(1, Math.floor(rect.height))
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    resize()
    const resizeObserver = new ResizeObserver(resize)
    if (canvas.parentElement) resizeObserver.observe(canvas.parentElement)

    let dragging = false
    let lastX = 0
    let lastY = 0
    let targetRotY = -0.34
    let targetRotX = 0.08
    let curRotY = -0.34
    let curRotX = 0.08

    const onDown = (e: PointerEvent) => {
      dragging = true
      lastX = e.clientX
      lastY = e.clientY
      canvas.setPointerCapture(e.pointerId)
    }
    const onMove = (e: PointerEvent) => {
      if (!dragging) return
      targetRotY += (e.clientX - lastX) * 0.008
      targetRotX = Math.max(
        -0.35,
        Math.min(0.45, targetRotX + (e.clientY - lastY) * 0.006)
      )
      lastX = e.clientX
      lastY = e.clientY
    }
    const onUp = () => {
      dragging = false
    }

    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onUp)

    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches
    const clock = new THREE.Clock()
    let rafId = 0

    const tick = () => {
      rafId = window.requestAnimationFrame(tick)
      const t = clock.getElapsedTime()
      const activeId = activePortRef.current
      let activeIdx = 0

      blades.forEach((b, i) => {
        const isActive = b.id === activeId
        if (isActive) activeIdx = i
        b.targetZ = isActive ? 0.34 : 0.0
        b.curZ += (b.targetZ - b.curZ) * 0.14
        b.group.position.z = b.curZ
        b.ledMat.emissiveIntensity = isActive ? 1.85 : 0.2
        fiberMats[i].emissiveIntensity = isActive ? 1.5 : 0.14
        fiberMats[i].opacity = isActive ? 0.95 : 0.24
      })

      activeGlow.color.setHex(blades[activeIdx].accentHex)
      activeGlow.position.x = blades[activeIdx].group.position.x

      if (!dragging && !reducedMotion) {
        targetRotY = -0.34 + Math.sin(t * 0.42) * 0.26
      }
      curRotY += (targetRotY - curRotY) * 0.07
      curRotX += (targetRotX - curRotX) * 0.07
      rig.rotation.y = curRotY
      rig.rotation.x = curRotX
      rig.position.y = reducedMotion ? 0.22 : 0.22 + Math.sin(t * 1.3) * 0.035

      const activeCurve = fiberCurves[activeIdx]
      for (const pkt of packets) {
        const u = reducedMotion ? pkt.offset : (t * 0.62 + pkt.offset) % 1
        pkt.mesh.position.copy(activeCurve.getPointAt(u))
        pkt.mesh.scale.setScalar(0.75 + Math.sin(u * Math.PI) * 0.5)
      }

      renderer.render(scene, camera)
    }
    tick()

    return () => {
      window.cancelAnimationFrame(rafId)
      themeObserver.disconnect()
      resizeObserver.disconnect()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      for (const g of geometries) g.dispose()
      for (const m of materials) m.dispose()
      for (const tx of textures) tx.dispose()
      renderer.dispose()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden='true'
      className='absolute inset-0 z-2 size-full cursor-grab active:cursor-grabbing'
    />
  )
}
