import * as THREE from 'three'
import { getMaterial } from './palette.js'
import { onTick } from './scene.js'
import { COMMON_CENTER, COMMON_CLEAR_RADIUS } from './commons.js'

// Distant urban silhouettes around the edges of the world
// Low-detail grey boxes suggesting a surrounding city

const CONTEXT_RADIUS_MIN = 85
const CONTEXT_RADIUS_MAX = 140
const ROAD_COLOR = 0x8A8480

// 8-colour palette for background ring — cool blues, muted greys, urban distance tones
const CITY_RING_PALETTE = [
  0x9A9590,  // warm grey
  0x8A9098,  // cool blue-grey
  0x94989E,  // slate grey
  0x7A8490,  // deeper blue-grey
  0x9E9A94,  // warm stone
  0x888C98,  // cool slate
  0x7C8088,  // deep cool grey
  0x9098A0,  // sky grey
]

// Season tint multipliers (applied to base colours each frame)
const RING_SEASON_TINT = {
  summer: { r: 1.00, g: 0.97, b: 0.93 },
  autumn: { r: 1.00, g: 0.94, b: 0.84 },
  winter: { r: 0.88, g: 0.91, b: 1.00 },
  spring: { r: 0.99, g: 0.99, b: 0.97 },
}

// Materials + stored base colours for seasonal tinting — populated in createUrbanContext
const ringMaterials = []
const _tempRingColor = new THREE.Color()

// ── Vehicle definitions ──────────────────────────────────
const VEHICLE_COLORS = [0x7A7570, 0x6A6560, 0x8A8480, 0x5A5550, 0x9A9088]
const vehicles = []

export function createUrbanContext() {
  const group = new THREE.Group()
  const rng = makeRng(1337)
  const { outerVerts } = require_ground()

  // ── Distant blocks in a loose ring ────────────────────
  const blockCount = 60
  for (let i = 0; i < blockCount; i++) {
    const angle = (i / blockCount) * Math.PI * 2 + (rng() - 0.5) * 0.3
    const dist = CONTEXT_RADIUS_MIN + rng() * (CONTEXT_RADIUS_MAX - CONTEXT_RADIUS_MIN)
    const x = Math.cos(angle) * dist
    const z = Math.sin(angle) * dist

    // Leave the common clear — the city stops short of it
    const cdx = x - COMMON_CENTER.x
    const cdz = z - COMMON_CENTER.z
    if (Math.sqrt(cdx * cdx + cdz * cdz) < COMMON_CLEAR_RADIUS) continue

    const w = 3 + rng() * 10
    const h = 1.5 + rng() * 6
    const d = 2 + rng() * 6

    const distFactor = (dist - CONTEXT_RADIUS_MIN) / (CONTEXT_RADIUS_MAX - CONTEXT_RADIUS_MIN)
    const colorIdx = Math.floor(rng() * CITY_RING_PALETTE.length)
    const baseCol = new THREE.Color(CITY_RING_PALETTE[colorIdx])
    const geo = new THREE.BoxGeometry(w, h, d)
    const mat = new THREE.MeshLambertMaterial({
      color: baseCol.clone(),
      transparent: true,
      opacity: (0.35 + rng() * 0.2) * (1 - distFactor * 0.4),
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, h / 2, z)
    mesh.rotation.y = rng() * Math.PI
    mesh.castShadow = false
    mesh.receiveShadow = false
    group.add(mesh)
    ringMaterials.push({ mat, baseColor: baseCol })
  }

  // ── Background towers — 12 with silhouette variation ──
  // Tall towers: slender footprint. Squat towers: wide footprint.
  for (let i = 0; i < 12; i++) {
    const angle = rng() * Math.PI * 2
    const dist = CONTEXT_RADIUS_MIN + 15 + rng() * 40
    const x = Math.cos(angle) * dist
    const z = Math.sin(angle) * dist

    const h = 8 + rng() * 18
    const isTall = h > 18
    const w = isTall ? (1.5 + rng() * 2.5) : (5 + rng() * 6)
    const d = isTall ? (1.5 + rng() * 2.5) : (5 + rng() * 6)

    const colorIdx = Math.floor(rng() * CITY_RING_PALETTE.length)
    const baseCol = new THREE.Color(CITY_RING_PALETTE[colorIdx])
    const geo = new THREE.BoxGeometry(w, h, d)
    const mat = new THREE.MeshLambertMaterial({
      color: baseCol.clone(),
      transparent: true,
      opacity: 0.28 + rng() * 0.22,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, h / 2, z)
    mesh.rotation.y = rng() * Math.PI * 0.5
    mesh.castShadow = false
    mesh.receiveShadow = false
    group.add(mesh)
    ringMaterials.push({ mat, baseColor: baseCol })
  }

  // ── Roads trailing outward ────────────────────────────
  for (let i = 0; i < 5; i++) {
    const v = outerVerts[i]
    const dir = new THREE.Vector3(v.x, 0, v.z).normalize()

    const roadLen = 80
    const roadW = 2.5

    const roadGeo = new THREE.PlaneGeometry(roadW, roadLen)
    const roadMat = new THREE.MeshLambertMaterial({
      color: ROAD_COLOR,
      transparent: true,
      opacity: 0.35,
    })
    const road = new THREE.Mesh(roadGeo, roadMat)
    road.rotation.x = -Math.PI / 2
    road.rotation.z = -Math.atan2(dir.x, dir.z)
    road.position.set(
      v.x + dir.x * roadLen / 2,
      0.011,
      v.z + dir.z * roadLen / 2
    )
    road.receiveShadow = true
    group.add(road)
  }

  // ── Ring road (connecting the outer perimeter) ────────
  const RING_RADIUS = 78
  const ringSegments = 40
  const ringRoadW = 3.0
  const ringMat = new THREE.MeshLambertMaterial({
    color: ROAD_COLOR,
    transparent: true,
    opacity: 0.3,
  })
  for (let i = 0; i < ringSegments; i++) {
    const a1 = (i / ringSegments) * Math.PI * 2
    const a2 = ((i + 1) / ringSegments) * Math.PI * 2
    const x1 = Math.cos(a1) * RING_RADIUS
    const z1 = Math.sin(a1) * RING_RADIUS
    const x2 = Math.cos(a2) * RING_RADIUS
    const z2 = Math.sin(a2) * RING_RADIUS

    const dx = x2 - x1
    const dz = z2 - z1
    const segLen = Math.sqrt(dx * dx + dz * dz)
    const angle = Math.atan2(dx, dz)

    const segGeo = new THREE.PlaneGeometry(ringRoadW, segLen + 0.5)
    const seg = new THREE.Mesh(segGeo, ringMat)
    seg.rotation.x = -Math.PI / 2
    seg.rotation.z = -angle
    seg.position.set((x1 + x2) / 2, 0.011, (z1 + z2) / 2)
    seg.receiveShadow = true
    group.add(seg)
  }

  // ── Build ring road path for vehicles ─────────────────
  const ringPath = []
  for (let i = 0; i <= ringSegments; i++) {
    const a = (i / ringSegments) * Math.PI * 2
    ringPath.push(new THREE.Vector3(
      Math.cos(a) * RING_RADIUS,
      0.4,
      Math.sin(a) * RING_RADIUS
    ))
  }

  // ── Vehicles on ring road ─────────────────────────────
  const vRng = makeRng(7777)
  const ringVehicleCount = 12
  for (let i = 0; i < ringVehicleCount; i++) {
    const progress = i / ringVehicleCount
    const isBus = vRng() < 0.2
    const isVan = !isBus && vRng() < 0.3
    const vw = isBus ? 1.8 : isVan ? 1.4 : 1.2
    const vh = isBus ? 1.4 : isVan ? 1.1 : 0.7
    const vd = isBus ? 4.5 : isVan ? 3.0 : 2.2
    const speed = isBus ? 1.8 : isVan ? 2.5 : 3.0 + vRng() * 1.5
    const color = VEHICLE_COLORS[Math.floor(vRng() * VEHICLE_COLORS.length)]

    const vtype = isBus ? 'bus' : isVan ? 'van' : 'car'
    const v = createVehicle(vw, vh, vd, color, ringPath, progress, speed, vtype)
    group.add(v.mesh)
    vehicles.push(v)
  }

  // ── Vehicles on radial roads ──────────────────────────
  for (let i = 0; i < 5; i++) {
    const v = outerVerts[i]
    const dir = new THREE.Vector3(v.x, 0, v.z).normalize()

    // Path from outer vertex outward ~70 units, then back (loop)
    const radialPath = []
    const steps = 20
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      radialPath.push(new THREE.Vector3(
        v.x + dir.x * t * 70,
        0.4,
        v.z + dir.z * t * 70
      ))
    }
    // Return path (reverse)
    for (let s = steps - 1; s >= 0; s--) {
      const t = s / steps
      radialPath.push(new THREE.Vector3(
        v.x + dir.x * t * 70 + dir.z * 3,
        0.4,
        v.z + dir.z * t * 70 - dir.x * 3
      ))
    }

    // 2 vehicles per radial road
    for (let j = 0; j < 2; j++) {
      const progress = vRng()
      const isBus = vRng() < 0.15
      const isVan = !isBus && vRng() < 0.3
      const vw = isBus ? 1.8 : isVan ? 1.4 : 1.1 + vRng() * 0.3
      const vh = isBus ? 1.3 : isVan ? 1.0 : 0.6 + vRng() * 0.3
      const vd = isBus ? 4.0 : isVan ? 2.8 : 2.0 + vRng() * 0.8
      const speed = isBus ? 2.0 : isVan ? 2.5 : 3.0 + vRng() * 2.0
      const color = VEHICLE_COLORS[Math.floor(vRng() * VEHICLE_COLORS.length)]
      const vtype = isBus ? 'bus' : isVan ? 'van' : 'car'

      const vehicle = createVehicle(vw, vh, vd, color, radialPath, progress, speed, vtype)
      group.add(vehicle.mesh)
      vehicles.push(vehicle)
    }
  }

  // ── Register animation tick ───────────────────────────
  onTick((_now, dt) => updateVehicles(dt))

  return group
}

// ── Seasonal tinting for the city ring silhouette ────────

export function updateCityRing(season, nextSeason, t) {
  const from = RING_SEASON_TINT[season]
  const to   = RING_SEASON_TINT[nextSeason]
  const tr = from.r + (to.r - from.r) * t
  const tg = from.g + (to.g - from.g) * t
  const tb = from.b + (to.b - from.b) * t

  for (const { mat, baseColor } of ringMaterials) {
    _tempRingColor.copy(baseColor)
    _tempRingColor.r = Math.min(1, _tempRingColor.r * tr)
    _tempRingColor.g = Math.min(1, _tempRingColor.g * tg)
    _tempRingColor.b = Math.min(1, _tempRingColor.b * tb)
    mat.color.copy(_tempRingColor)
  }
}

// ── Vehicle factory ──────────────────────────────────────

function createVehicle(w, h, d, color, path, startProgress, speed, type) {
  const mat = new THREE.MeshLambertMaterial({
    color,
    transparent: true,
    opacity: 0.45,
  })

  const group = new THREE.Group()

  if (type === 'bus') {
    // Bus: long body + raised cabin section at front
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.7, d), mat)
    body.position.y = h * 0.35
    group.add(body)
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, h * 0.4, d * 0.35), mat)
    cabin.position.set(0, h * 0.85, d * 0.25)
    group.add(cabin)
    // Windows strip
    const winMat = new THREE.MeshLambertMaterial({ color: 0xA0B0C0, transparent: true, opacity: 0.3 })
    const winGeo = new THREE.BoxGeometry(w + 0.05, h * 0.2, d * 0.9)
    const win = new THREE.Mesh(winGeo, winMat)
    win.position.y = h * 0.6
    group.add(win)
  } else if (type === 'van') {
    // Van: cab + flat-backed cargo box
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(w, h, d * 0.6), mat)
    cargo.position.set(0, h / 2, -d * 0.1)
    group.add(cargo)
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.85, d * 0.35), mat)
    cab.position.set(0, h * 0.425, d * 0.3)
    group.add(cab)
  } else {
    // Car: simple low box + smaller cabin on top
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.5, d), mat)
    body.position.y = h * 0.25
    group.add(body)
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.85, h * 0.45, d * 0.55), mat)
    cabin.position.set(0, h * 0.65, -d * 0.05)
    group.add(cabin)
  }

  group.traverse(c => { c.castShadow = false; c.receiveShadow = false })

  const totalLength = computePathLength(path)

  return { mesh: group, path, progress: startProgress, speed, totalLength }
}

function computePathLength(pts) {
  let len = 0
  for (let i = 1; i < pts.length; i++) {
    len += pts[i].distanceTo(pts[i - 1])
  }
  return len
}

function updateVehicles(dt) {
  for (const v of vehicles) {
    v.progress += (v.speed * dt) / v.totalLength
    if (v.progress >= 1) v.progress -= 1

    const targetDist = v.progress * v.totalLength
    let accumulated = 0
    for (let i = 1; i < v.path.length; i++) {
      const segLen = v.path[i].distanceTo(v.path[i - 1])
      if (accumulated + segLen >= targetDist) {
        const t = (targetDist - accumulated) / segLen
        v.mesh.position.lerpVectors(v.path[i - 1], v.path[i], t)
        const dir = v.path[i].clone().sub(v.path[i - 1])
        v.mesh.rotation.y = Math.atan2(dir.x, dir.z)
        break
      }
      accumulated += segLen
    }
  }
}

// ── Helpers ──────────────────────────────────────────────

function require_ground() {
  const verts = []
  for (let i = 0; i < 5; i++) {
    const angle = (2 * Math.PI * i / 5) - Math.PI / 2
    verts.push(new THREE.Vector3(60 * Math.cos(angle), 0, 60 * Math.sin(angle)))
  }
  return { outerVerts: verts }
}

function makeRng(seed) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}
