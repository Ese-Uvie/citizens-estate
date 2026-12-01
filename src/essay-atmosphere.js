import * as THREE from 'three'
import { scene, onTick } from './scene.js'

// ── Per-essay atmosphere configs ─────────────────────────

const ESSAY_ATMOSPHERES = {
  'planning-003': { // White Heat — construction / optimism
    overlay: 'scaffold',
    tint: 0xFFE8C0,
    emissiveShift: 0.15,
  },
  'planning-001': { // The Plan — blueprint / technocracy
    overlay: 'wireframe',
    tint: 0xC0D8F0,
    emissiveShift: 0.08,
  },
  'planning-002': { // The Commons — communal warmth
    overlay: null,
    tint: 0xFFE0B0,
    emissiveShift: 0.2,
  },
  'community-001': { // Threshold — domestic intimacy
    overlay: null,
    tint: 0xFFD8A0,
    emissiveShift: 0.25,
  },
  'community-002': { // Assembly — gathering
    overlay: 'gathering',
    tint: 0xE8E0D0,
    emissiveShift: 0.1,
  },
  'economy-001': { // The Rent — institutional measurement
    overlay: 'measurement',
    tint: 0xD0D8E8,
    emissiveShift: 0.05,
  },
  'economy-002': { // Maintenance — repair / care
    overlay: 'scaffold',
    tint: 0xE8DCC8,
    emissiveShift: 0.1,
  },
  'time-001': { // The Ruin — decay
    overlay: 'cracks',
    tint: 0xA0A0A8,
    emissiveShift: 0.0,
  },
  'time-002': { // The Cycle — cyclical process
    overlay: 'rings',
    tint: 0xD8D0E8,
    emissiveShift: 0.1,
  },
  'memory-001': { // The Archive — layered record
    overlay: 'archive',
    tint: 0xE0D8C8,
    emissiveShift: 0.12,
  },
  'memory-002': { // The Name — text / identity
    overlay: 'names',
    tint: 0xD8D0C0,
    emissiveShift: 0.08,
  },
}

// ── Transition constants ─────────────────────────────────
const FADE_IN_MS = 1200
const FADE_OUT_MS = 800

// ── Active state ─────────────────────────────────────────

let activeEssayId = null
let activeGroup = null
let activeConfig = null
let activeOverlay = null
const overlayCache = new Map()

// Material tracking: mesh → { original, cloned, baseColor (pre-tint clone color) }
const materialEntries = []

// Transition state: 0 = inactive, fading 0→1 in, 1→0 out
let transitionProgress = 0
let transitionDirection = 0  // +1 fading in, -1 fading out, 0 idle
let transitionStart = 0
let transitionDuration = 0

// Overlay material refs for opacity animation
let overlayMaterials = []

// ── Transition tick ──────────────────────────────────────

onTick((now) => {
  if (transitionDirection === 0) return

  const elapsed = now - transitionStart
  const t = Math.min(1, elapsed / transitionDuration)
  const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2 // easeInOutQuad

  if (transitionDirection > 0) {
    transitionProgress = ease
  } else {
    transitionProgress = 1 - ease
  }

  // Lerp material tint
  if (activeConfig) {
    const tintColor = new THREE.Color(activeConfig.tint)
    for (const entry of materialEntries) {
      const blended = entry.baseColor.clone().lerp(tintColor, 0.3 * transitionProgress)
      entry.cloned.color.copy(blended)
      if (entry.cloned.emissive && activeConfig.emissiveShift > 0) {
        entry.cloned.emissive.copy(tintColor).multiplyScalar(transitionProgress)
        entry.cloned.emissiveIntensity = activeConfig.emissiveShift * transitionProgress
      }
    }
  }

  // Lerp overlay opacity
  for (const mat of overlayMaterials) {
    mat.opacity = mat.userData._targetOpacity * transitionProgress
  }

  // Check completion
  if (t >= 1) {
    if (transitionDirection < 0) {
      // Fade-out complete — restore originals
      finishDeactivation()
    }
    transitionDirection = 0
  }
})

// ── Public API ───────────────────────────────────────────

export function activateAtmosphere(essayId, buildingGroup) {
  if (!buildingGroup) {
    buildingGroup = findBuildingGroupByEssayId(essayId)
  }
  if (!buildingGroup) return

  // Clean up any previous atmosphere instantly
  if (activeEssayId) finishDeactivation()

  activeEssayId = essayId
  activeGroup = buildingGroup
  activeConfig = ESSAY_ATMOSPHERES[essayId]
  if (!activeConfig) return

  // Clone materials (start at original colors — tick will lerp them)
  buildingGroup.traverse((child) => {
    if (child.isMesh && child.material && !child.userData._atmosphereIgnore) {
      const original = child.material
      const cloned = original.clone()
      const baseColor = new THREE.Color(original.color.getHex())
      materialEntries.push({ mesh: child, original, cloned, baseColor })
      child.material = cloned
    }
  })

  // Create/show overlay (start at opacity 0 — tick will fade in)
  overlayMaterials = []
  if (activeConfig.overlay) {
    const dims = getBuildingDimensions(buildingGroup)
    const cacheKey = `${essayId}-${dims.w}-${dims.h}-${dims.d}`
    if (!overlayCache.has(cacheKey)) {
      const overlay = createOverlay(activeConfig.overlay, dims.w, dims.h, dims.d)
      if (overlay) {
        overlay.visible = false
        buildingGroup.add(overlay)
        overlayCache.set(cacheKey, overlay)
      }
    }
    activeOverlay = overlayCache.get(cacheKey) || null
    if (activeOverlay) {
      activeOverlay.visible = true
      // Collect all overlay materials and store their target opacities
      activeOverlay.traverse((child) => {
        if (child.isMesh || child.isLine) {
          const mat = child.material
          if (!mat.userData) mat.userData = {}
          mat.userData._targetOpacity = mat.opacity
          mat.opacity = 0
          overlayMaterials.push(mat)
        }
      })
    }
  }

  // Start fade-in
  transitionProgress = 0
  transitionDirection = 1
  transitionStart = performance.now()
  transitionDuration = FADE_IN_MS
}

export function deactivateAtmosphere() {
  if (!activeEssayId) return

  // Start fade-out (tick will call finishDeactivation when done)
  transitionDirection = -1
  transitionStart = performance.now()
  transitionDuration = FADE_OUT_MS
}

function finishDeactivation() {
  // Restore original materials
  for (const entry of materialEntries) {
    entry.mesh.material = entry.original
  }
  materialEntries.length = 0

  // Hide overlay, reset its material opacities to targets for next use
  if (activeOverlay) {
    for (const mat of overlayMaterials) {
      mat.opacity = mat.userData._targetOpacity || 0
    }
    activeOverlay.visible = false
    activeOverlay = null
  }
  overlayMaterials = []

  transitionProgress = 0
  transitionDirection = 0
  activeEssayId = null
  activeGroup = null
  activeConfig = null
}

// ── Find building group by essayId ───────────────────────

export function findBuildingGroupByEssayId(essayId) {
  let found = null
  scene.traverse((obj) => {
    if (found) return
    if (obj.isGroup && obj.userData.essayId === essayId && !obj.isMesh) {
      found = obj
    }
  })
  return found
}

// ── Building dimension helpers ───────────────────────────

function getBuildingDimensions(group) {
  let maxH = 0, w = 4, d = 4
  group.traverse((child) => {
    if (child.isMesh && child.geometry && child.geometry.parameters) {
      const p = child.geometry.parameters
      if (p.height && p.height > maxH) {
        maxH = p.height
        w = p.width || w
        d = p.depth || d
      }
    }
  })
  return { w: w || 4, h: maxH || 6, d: d || 4 }
}

// ── Overlay factories ────────────────────────────────────

function createOverlay(type, w, h, d) {
  switch (type) {
    case 'scaffold': return createScaffoldFrame(w, h, d)
    case 'wireframe': return createWireframeGrid(w, h, d)
    case 'gathering': return createGatheringMarkers(w, d)
    case 'measurement': return createMeasurementLines(w, h, d)
    case 'cracks': return createCrackLines(w, h, d)
    case 'rings': return createConcentricRings(w, d)
    case 'archive': return createArchivePlanes(w, h, d)
    case 'names': return createNamePlanes(w, h, d)
    default: return null
  }
}

// Scaffold frame — vertical poles + horizontal rails + plank platforms
function createScaffoldFrame(w, h, d) {
  const g = new THREE.Group()
  g.userData._atmosphereIgnore = true
  const poleMat = new THREE.MeshBasicMaterial({ color: 0x8A7A60, transparent: true, opacity: 0.7 })
  const plankMat = new THREE.MeshBasicMaterial({ color: 0xC4A870, transparent: true, opacity: 0.5 })

  const spacing = Math.max(3, w / 3)
  for (let x = -w / 2 - 1; x <= w / 2 + 1; x += spacing) {
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.08, h + 2, 4)
    const pole = new THREE.Mesh(poleGeo, poleMat.clone())
    pole.position.set(x, (h + 2) / 2, d / 2 + 1.5)
    g.add(pole)
  }

  for (let y = 2; y <= h; y += Math.max(2, h / 4)) {
    const railGeo = new THREE.CylinderGeometry(0.05, 0.05, w + 2, 4)
    const rail = new THREE.Mesh(railGeo, poleMat.clone())
    rail.rotation.z = Math.PI / 2
    rail.position.set(0, y, d / 2 + 1.5)
    g.add(rail)

    const plankGeo = new THREE.BoxGeometry(w + 1.5, 0.1, 1.2)
    const plank = new THREE.Mesh(plankGeo, plankMat.clone())
    plank.position.set(0, y - 0.05, d / 2 + 1.5)
    g.add(plank)
  }

  return g
}

// Wireframe grid on front facade
function createWireframeGrid(w, h, d) {
  const g = new THREE.Group()
  g.userData._atmosphereIgnore = true
  const lineMat = new THREE.LineBasicMaterial({ color: 0x6090C0, transparent: true, opacity: 0.5 })

  const step = 1.5
  const z = d / 2 + 0.3

  for (let y = 0; y <= h; y += step) {
    const pts = [new THREE.Vector3(-w / 2 - 0.5, y, z), new THREE.Vector3(w / 2 + 0.5, y, z)]
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat.clone()))
  }

  for (let x = -w / 2; x <= w / 2; x += step) {
    const pts = [new THREE.Vector3(x, 0, z), new THREE.Vector3(x, h + 0.5, z)]
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat.clone()))
  }

  return g
}

// Ground ring markers for gathering/assembly
function createGatheringMarkers(w, d) {
  const g = new THREE.Group()
  g.userData._atmosphereIgnore = true

  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2
    const radius = Math.min(w, d) * 0.3
    const rx = Math.cos(angle) * radius
    const rz = Math.sin(angle) * radius + d / 2 + 3
    const ringGeo = new THREE.RingGeometry(0.6, 0.8, 16)
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xA0B090, transparent: true, opacity: 0.4, side: THREE.DoubleSide,
    })
    const ring = new THREE.Mesh(ringGeo, ringMat)
    ring.rotation.x = -Math.PI / 2
    ring.position.set(rx, 0.03, rz)
    g.add(ring)
  }

  return g
}

// Red horizontal measurement lines with tick marks
function createMeasurementLines(w, h, d) {
  const g = new THREE.Group()
  g.userData._atmosphereIgnore = true
  const z = d / 2 + 0.25

  for (let y = 1; y < h; y += Math.max(2, h / 5)) {
    const lineMat = new THREE.LineBasicMaterial({ color: 0xC06060, transparent: true, opacity: 0.6 })
    const pts = [new THREE.Vector3(-w / 2 - 1, y, z), new THREE.Vector3(w / 2 + 1, y, z)]
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat))

    for (let x = -w / 2; x <= w / 2; x += 2) {
      const tickMat = new THREE.LineBasicMaterial({ color: 0xC06060, transparent: true, opacity: 0.6 })
      const tickPts = [
        new THREE.Vector3(x, y - 0.2, z),
        new THREE.Vector3(x, y + 0.2, z),
      ]
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(tickPts), tickMat))
    }
  }

  return g
}

// Jagged crack lines on facade
function createCrackLines(w, h, d) {
  const g = new THREE.Group()
  g.userData._atmosphereIgnore = true

  let seed = 7919
  function rng() {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }

  const z = d / 2 + 0.2

  for (let c = 0; c < 4; c++) {
    const crackMat = new THREE.LineBasicMaterial({ color: 0x4A4A50, transparent: true, opacity: 0.6 })
    const pts = []
    let cx = (rng() - 0.5) * w * 0.6
    let cy = rng() * h * 0.3 + h * 0.3
    pts.push(new THREE.Vector3(cx, cy, z))

    for (let seg = 0; seg < 6; seg++) {
      cx += (rng() - 0.5) * 1.5
      cy -= rng() * 1.2
      pts.push(new THREE.Vector3(cx, Math.max(0, cy), z))
    }

    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), crackMat))
  }

  return g
}

// Concentric ring overlays on ground
function createConcentricRings(w, d) {
  const g = new THREE.Group()
  g.userData._atmosphereIgnore = true

  for (let i = 1; i <= 4; i++) {
    const r = i * Math.min(w, d) * 0.15
    const ringGeo = new THREE.RingGeometry(r - 0.1, r, 24)
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x9898C0, transparent: true, opacity: 0.3, side: THREE.DoubleSide,
    })
    const ring = new THREE.Mesh(ringGeo, ringMat)
    ring.rotation.x = -Math.PI / 2
    ring.position.set(0, 0.04, d / 2 + 2)
    g.add(ring)
  }

  return g
}

// Translucent archive planes — stacked offset rectangles
function createArchivePlanes(w, h, d) {
  const g = new THREE.Group()
  g.userData._atmosphereIgnore = true

  for (let i = 0; i < 4; i++) {
    const planeGeo = new THREE.PlaneGeometry(w * 0.7, h * 0.6)
    const planeMat = new THREE.MeshBasicMaterial({
      color: 0xD8C8A0, transparent: true, opacity: 0.15, side: THREE.DoubleSide,
    })
    const plane = new THREE.Mesh(planeGeo, planeMat)
    plane.position.set(
      (i - 1.5) * 0.8,
      h * 0.4,
      d / 2 + 0.4 + i * 0.3
    )
    g.add(plane)
  }

  return g
}

// Name text planes — floating text fragments
function createNamePlanes(w, h, d) {
  const g = new THREE.Group()
  g.userData._atmosphereIgnore = true

  const names = ['ESTATE', 'HOME', 'PLACE', 'NAME']

  for (let i = 0; i < names.length; i++) {
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 32
    const ctx = canvas.getContext('2d')
    ctx.font = 'bold 18px Georgia, serif'
    ctx.fillStyle = '#8A8278'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(names[i], 64, 16)

    const texture = new THREE.CanvasTexture(canvas)
    texture.minFilter = THREE.LinearFilter

    const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.4 })
    const geo = new THREE.PlaneGeometry(2.5, 0.6)
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(
      (i - 1.5) * 1.5,
      h * 0.3 + i * 1.2,
      d / 2 + 0.5
    )
    g.add(mesh)
  }

  return g
}

export class AtmosphereEffect {
  activate(essayId, buildingGroup) { activateAtmosphere(essayId, buildingGroup) }
  deactivate()                     { deactivateAtmosphere() }
  findBuildingGroup(essayId)       { return findBuildingGroupByEssayId(essayId) }
}
