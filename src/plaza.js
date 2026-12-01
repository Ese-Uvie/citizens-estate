import * as THREE from 'three'
import { innerVerts } from './ground.js'
import { createTree } from './trees.js'
import { COLORS, getMaterial } from './palette.js'

function pointInPentagon(px, pz, verts) {
  let sign = null
  for (let i = 0; i < verts.length; i++) {
    const j = (i + 1) % verts.length
    const cross =
      (verts[j].x - verts[i].x) * (pz - verts[i].z) -
      (verts[j].z - verts[i].z) * (px - verts[i].x)
    if (sign === null) sign = cross > 0
    else if ((cross > 0) !== sign) return false
  }
  return true
}

const trees = []

// Areas to keep clear for monument and clearings
const CLEAR_ZONES = [
  { x: 0, z: 0, r: 5 },     // Central monument
  { x: 6, z: -7, r: 3.5 },  // Clearing 1
  { x: -7, z: 5, r: 3 },    // Clearing 2
  { x: 5, z: 7, r: 3 },     // Clearing 3
]

function inClearZone(px, pz) {
  for (const zone of CLEAR_ZONES) {
    const dx = px - zone.x
    const dz = pz - zone.z
    if (dx * dx + dz * dz < zone.r * zone.r) return true
  }
  return false
}

export function createPlaza() {
  const group = new THREE.Group()
  const spacing = 3.0
  const jitter = 0.5

  let seed = 42
  function rand() {
    seed = (seed * 16807 + 0) % 2147483647
    return (seed - 1) / 2147483646
  }

  // ── Trees (with clear zones excluded) ─────────────────
  for (let x = -22; x <= 22; x += spacing) {
    for (let z = -22; z <= 22; z += spacing) {
      const jx = x + (rand() - 0.5) * jitter
      const jz = z + (rand() - 0.5) * jitter

      if (pointInPentagon(jx, jz, innerVerts) && !inClearZone(jx, jz)) {
        const variant = rand() < 0.7 ? 'round' : 'conical'
        const tree = createTree(jx, jz, variant)
        const s = 0.8 + rand() * 0.4
        tree.scale.set(s, s, s)
        group.add(tree)
        trees.push(tree)
      }
    }
  }

  // ── Central monument — clock tower / obelisk ──────────
  const monument = createMonument()
  group.add(monument)

  // ── Civic mosaic — ring of idea markers around monument ──
  group.add(createCivicMosaic())

  // ── Seating circles — concentric bench rings ──────────
  group.add(createSeatingCircle(0, 0, 4, 8))   // Inner ring
  group.add(createSeatingCircle(0, 0, 7.5, 12)) // Outer ring

  // ── Paved clearings ───────────────────────────────────
  for (const zone of CLEAR_ZONES) {
    if (zone.x === 0 && zone.z === 0) continue // Monument zone already paved
    group.add(createClearing(zone.x, zone.z, zone.r))
  }

  return { group, trees, monument }
}

export function getPlazaTrees() {
  return trees
}

// ── Monument ────────────────────────────────────────────

// Dynamic clock face state
const clockCanvases = []
const clockTextures = []
let monumentSeason = 'summer'
let monumentEssayCount = 10 // 10 canonical
let monumentProgress = 0

function createMonument() {
  const g = new THREE.Group()

  // Base plinth (octagonal, wider for presence)
  const baseGeo = new THREE.CylinderGeometry(3.0, 3.5, 0.8, 8)
  const base = new THREE.Mesh(baseGeo, getMaterial(COLORS.monumentDark))
  base.position.y = 0.4
  base.castShadow = true
  base.receiveShadow = true
  g.add(base)

  // Second tier
  const tier2Geo = new THREE.CylinderGeometry(2.0, 2.5, 0.6, 8)
  const tier2 = new THREE.Mesh(tier2Geo, getMaterial(COLORS.monumentStone))
  tier2.position.y = 1.1
  tier2.castShadow = true
  g.add(tier2)

  // Third tier (new — adds vertical weight)
  const tier3Geo = new THREE.CylinderGeometry(1.6, 2.0, 0.4, 8)
  const tier3 = new THREE.Mesh(tier3Geo, getMaterial(COLORS.monumentDark))
  tier3.position.y = 1.6
  tier3.castShadow = true
  g.add(tier3)

  // Tower shaft (taller: 12 units instead of 8)
  const shaftGeo = new THREE.BoxGeometry(1.6, 12, 1.6)
  const shaft = new THREE.Mesh(shaftGeo, getMaterial(COLORS.monumentStone))
  shaft.position.y = 7.8
  shaft.castShadow = true
  g.add(shaft)

  // Panel detail on shaft (taller to match)
  for (const face of [1, -1]) {
    const panelGeo = new THREE.BoxGeometry(1.1, 9, 0.06)
    const panel = new THREE.Mesh(panelGeo, getMaterial(COLORS.monumentDark))
    panel.position.set(0, 7.5, face * 0.82)
    g.add(panel)

    const panelSide = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 9, 1.1),
      getMaterial(COLORS.monumentDark)
    )
    panelSide.position.set(face * 0.82, 7.5, 0)
    g.add(panelSide)
  }

  // Clock faces (4 sides — dynamic canvas textures, higher up)
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2

    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 128
    clockCanvases.push(canvas)

    const texture = new THREE.CanvasTexture(canvas)
    texture.minFilter = THREE.LinearFilter
    clockTextures.push(texture)

    const clockGeo = new THREE.PlaneGeometry(1.2, 1.2)
    const clockMat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
    })
    const clock = new THREE.Mesh(clockGeo, clockMat)
    clock.position.set(
      Math.sin(angle) * 0.83,
      12,
      Math.cos(angle) * 0.83
    )
    clock.rotation.y = angle
    g.add(clock)
  }

  // Cap / spire (taller, more dramatic)
  const capGeo = new THREE.ConeGeometry(1.0, 3, 4)
  const cap = new THREE.Mesh(capGeo, getMaterial(COLORS.monumentDark))
  cap.position.y = 15.3
  cap.rotation.y = Math.PI / 4
  cap.castShadow = true
  g.add(cap)

  // Paved area around monument (wider)
  const pavingGeo = new THREE.CircleGeometry(5.5, 24)
  const paving = new THREE.Mesh(pavingGeo, getMaterial(COLORS.monumentDark))
  paving.rotation.x = -Math.PI / 2
  paving.position.y = 0.012
  paving.receiveShadow = true
  g.add(paving)

  // Concentric ring paving pattern
  const ringMat = new THREE.LineBasicMaterial({ color: COLORS.groundLines, transparent: true, opacity: 0.4 })
  for (const r of [2.0, 3.2, 4.5, 5.5]) {
    const pts = []
    const segs = 24
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2
      pts.push(new THREE.Vector3(Math.cos(a) * r, 0.015, Math.sin(a) * r))
    }
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ringMat))
  }

  // Radial lines in paving (8 spokes)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const pts = [
      new THREE.Vector3(Math.cos(a) * 1.5, 0.015, Math.sin(a) * 1.5),
      new THREE.Vector3(Math.cos(a) * 5.5, 0.015, Math.sin(a) * 5.5),
    ]
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ringMat))
  }

  // Initial render of clock faces
  renderClockFaces()

  return g
}

const SEASON_SYMBOLS = {
  summer: '\u2600',  // sun
  autumn: '\u2663',  // club/leaf
  winter: '\u2744',  // snowflake
  spring: '\u273F',  // flower
}

const SEASON_COLORS = {
  summer: '#5A7A3A',
  autumn: '#C47832',
  winter: '#6A7A8A',
  spring: '#C07888',
}

function renderClockFaces() {
  for (let i = 0; i < clockCanvases.length; i++) {
    const canvas = clockCanvases[i]
    const ctx = canvas.getContext('2d')
    const w = canvas.width
    const h = canvas.height

    // Background — warm cream
    ctx.fillStyle = '#FAF0E0'
    ctx.fillRect(0, 0, w, h)

    // Border ring
    ctx.strokeStyle = '#C8BCA8'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(w / 2, h / 2, 58, 0, Math.PI * 2)
    ctx.stroke()

    // Season name
    const seasonLabel = monumentSeason.toUpperCase()
    ctx.font = 'bold 14px Georgia, serif'
    ctx.fillStyle = SEASON_COLORS[monumentSeason] || '#8A8278'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(seasonLabel, w / 2, 28)

    // Season symbol
    ctx.font = '28px serif'
    ctx.fillText(SEASON_SYMBOLS[monumentSeason] || '', w / 2, 58)

    // Progress arc (cycle progress)
    ctx.strokeStyle = SEASON_COLORS[monumentSeason] || '#8A8278'
    ctx.lineWidth = 4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(w / 2, h / 2, 46, -Math.PI / 2, -Math.PI / 2 + monumentProgress * Math.PI * 2)
    ctx.stroke()

    // Essay count
    ctx.font = '12px Georgia, serif'
    ctx.fillStyle = '#8A8278'
    ctx.fillText(`${monumentEssayCount} ideas`, w / 2, 100)

    clockTextures[i].needsUpdate = true
  }
}

let lastRenderTime = 0
const RENDER_INTERVAL = 250 // ms — update clock faces ~4 times/second

export function updateMonument(season, essayCount, progress) {
  if (season !== undefined) monumentSeason = season
  if (essayCount !== undefined) monumentEssayCount = essayCount
  if (progress !== undefined) monumentProgress = progress

  const now = performance.now()
  if (now - lastRenderTime > RENDER_INTERVAL && clockCanvases.length > 0) {
    lastRenderTime = now
    renderClockFaces()
  }

  // Update civic mosaic markers
  updateMosaicMarkers(essayCount)
}

// ── Civic mosaic — ring of idea-stones around monument ──

const MAX_MOSAIC_STONES = 30
const MOSAIC_RADIUS = 3.2
const mosaicStones = []

const mosaicDarkMat = getMaterial(COLORS.concreteDark)
const mosaicLitMat = new THREE.MeshBasicMaterial({
  color: 0xFFD8A0,
  transparent: true,
  opacity: 0.7,
})

function createCivicMosaic() {
  const g = new THREE.Group()

  for (let i = 0; i < MAX_MOSAIC_STONES; i++) {
    const angle = (i / MAX_MOSAIC_STONES) * Math.PI * 2
    const x = Math.cos(angle) * MOSAIC_RADIUS
    const z = Math.sin(angle) * MOSAIC_RADIUS

    const stoneGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.12, 6)
    const stone = new THREE.Mesh(stoneGeo, mosaicDarkMat)
    stone.position.set(x, 0.06, z)
    stone.receiveShadow = true
    g.add(stone)
    mosaicStones.push(stone)
  }

  return g
}

function updateMosaicMarkers(essayCount) {
  if (essayCount === undefined) return
  const litCount = Math.min(essayCount, MAX_MOSAIC_STONES)
  for (let i = 0; i < mosaicStones.length; i++) {
    mosaicStones[i].material = i < litCount ? mosaicLitMat : mosaicDarkMat
  }
}

// ── Seating circle ──────────────────────────────────────

function createSeatingCircle(cx, cz, radius, count) {
  const g = new THREE.Group()

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2
    const x = cx + Math.cos(angle) * radius
    const z = cz + Math.sin(angle) * radius

    // Low concrete bench (arc segment)
    const benchGeo = new THREE.BoxGeometry(1.6, 0.45, 0.55)
    const bench = new THREE.Mesh(benchGeo, getMaterial(COLORS.concreteLight))
    bench.position.set(x, 0.225, z)
    bench.rotation.y = angle + Math.PI / 2
    bench.castShadow = true
    bench.receiveShadow = true
    g.add(bench)
  }

  return g
}

// ── Paved clearing ──────────────────────────────────────

function createClearing(cx, cz, radius) {
  const g = new THREE.Group()

  // Paved circle
  const pavingGeo = new THREE.CircleGeometry(radius, 10)
  const paving = new THREE.Mesh(pavingGeo, getMaterial(COLORS.concreteDark))
  paving.rotation.x = -Math.PI / 2
  paving.position.set(cx, 0.013, cz)
  paving.receiveShadow = true
  g.add(paving)

  // Grid lines on paving
  const gridMat = new THREE.LineBasicMaterial({ color: COLORS.groundLines, transparent: true, opacity: 0.4 })
  const step = 1.2
  for (let offset = -radius; offset <= radius; offset += step) {
    // Check if line intersects circle
    const half = Math.sqrt(Math.max(0, radius * radius - offset * offset))
    if (half < 0.1) continue

    // Horizontal line
    const hPts = [
      new THREE.Vector3(cx + offset, 0.016, cz - half),
      new THREE.Vector3(cx + offset, 0.016, cz + half),
    ]
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(hPts), gridMat))

    // Vertical line
    const vPts = [
      new THREE.Vector3(cx - half, 0.016, cz + offset),
      new THREE.Vector3(cx + half, 0.016, cz + offset),
    ]
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(vPts), gridMat))
  }

  // A few low benches
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + 0.5
    const bx = cx + Math.cos(angle) * (radius * 0.6)
    const bz = cz + Math.sin(angle) * (radius * 0.6)
    const benchGeo = new THREE.BoxGeometry(1.2, 0.35, 0.45)
    const bench = new THREE.Mesh(benchGeo, getMaterial(COLORS.concreteLight))
    bench.position.set(bx, 0.175, bz)
    bench.rotation.y = angle
    bench.castShadow = true
    g.add(bench)
  }

  return g
}
