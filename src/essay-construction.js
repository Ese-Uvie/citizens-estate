import * as THREE from 'three'
import { onTick } from './scene.js'

// ── Construction animation for planning-003 (White Heat) ─────
// Phases 1-7, each ~35s apart over 240s total.
// Meshes tagged with userData.constructionPhase get a cybernetic
// build-up: wireframe → solid, dark → bright, ground-up growth.

const TOTAL_DURATION = 240_000 // 240 seconds
const PHASE_COUNT = 7
const PHASE_DURATION = TOTAL_DURATION / PHASE_COUNT // ~34.3s each
const TRANSITION_WINDOW = 5_000 // 5s fade per mesh once its phase starts

// ── Active state ─────────────────────────────────────────────
let active = false
let startTime = 0
let entries = [] // { mesh, phase, original: { material, scaleY, posY, visible }, isBody, isTree }

// ── Public API ───────────────────────────────────────────────

export function startConstruction(estateGroup) {
  if (!estateGroup) return
  stopConstruction() // clean up any prior run

  active = true
  startTime = performance.now()
  entries = []

  estateGroup.traverse((child) => {
    if (!child.isMesh && !child.isLine) return
    const phase = child.userData.constructionPhase
    if (phase === undefined) return

    // Store originals
    const original = {
      material: child.material,
      scaleY: child.scale.y,
      posY: child.position.y,
      visible: child.visible,
    }

    // Detect body meshes (phase 2) and trees
    const isBody = phase === 2
    const isTree = child.userData.isTree ||
      (child.parent && child.parent.userData && child.parent.userData.isTree)

    // Clone material for independent control
    const cloned = child.material.clone()
    cloned.transparent = true
    cloned.depthWrite = true
    child.material = cloned

    // Initial deconstructed state
    cloned.opacity = 0.05
    if (cloned.color) {
      cloned._originalColor = new THREE.Color(cloned.color.getHex())
      cloned.color.multiplyScalar(0.3)
    }
    if (cloned.wireframe !== undefined) cloned.wireframe = true
    if (cloned.emissive) {
      cloned._originalEmissive = new THREE.Color(cloned.emissive.getHex())
      cloned._originalEmissiveIntensity = cloned.emissiveIntensity || 0
    }

    // Body meshes start flat
    if (isBody) {
      const geo = child.geometry
      const h = geo?.parameters?.height || 1
      child.scale.y = 0.1
      child.position.y = original.posY - (h / 2) * (1 - 0.1)
    }

    // Trees start tiny
    if (isTree) {
      child.scale.set(0.1, 0.1, 0.1)
    }

    entries.push({ mesh: child, phase, original, isBody, isTree })
  })
}

export function stopConstruction() {
  if (!active) return

  // Snap everything to finished state
  for (const entry of entries) {
    entry.mesh.material = entry.original.material
    entry.mesh.scale.y = entry.original.scaleY
    entry.mesh.position.y = entry.original.posY
    if (entry.isTree) {
      entry.mesh.scale.set(entry.original.scaleY, entry.original.scaleY, entry.original.scaleY)
    }
  }

  entries = []
  active = false
}

// ── Animation tick ───────────────────────────────────────────

const GLOW_COLOR = new THREE.Color(0xFFA040)

onTick((now) => {
  if (!active) return

  const elapsed = now - startTime

  // Auto-complete after full duration
  if (elapsed >= TOTAL_DURATION + TRANSITION_WINDOW) {
    stopConstruction()
    return
  }

  for (const entry of entries) {
    const { mesh, phase, original, isBody, isTree } = entry
    const mat = mesh.material

    // Phase start time in ms
    const phaseStart = (phase - 1) * PHASE_DURATION
    // Per-mesh progress: 0 before phase starts, 0→1 over TRANSITION_WINDOW, 1 after
    const meshElapsed = elapsed - phaseStart
    const progress = Math.max(0, Math.min(1, meshElapsed / TRANSITION_WINDOW))

    if (progress <= 0) continue // not started yet

    // Wireframe off at 30% progress
    if (mat.wireframe !== undefined) {
      mat.wireframe = progress < 0.3
    }

    // Opacity: 0.05 → 1.0
    mat.opacity = 0.05 + 0.95 * progress

    // Color: dark (30%) → original
    if (mat._originalColor) {
      const dark = mat._originalColor.clone().multiplyScalar(0.3)
      mat.color.copy(dark).lerp(mat._originalColor, progress)
    }

    // Construction glow: emissive peaks at 50% progress, warm orange
    if (mat.emissive) {
      const glowIntensity = progress < 0.5
        ? progress * 2  // ramp up 0→1
        : (1 - progress) * 2  // ramp down 1→0
      mat.emissive.copy(GLOW_COLOR).multiplyScalar(glowIntensity * 0.6)
      mat.emissiveIntensity = glowIntensity * 0.4

      // Fade glow back to original emissive at completion
      if (progress >= 1 && mat._originalEmissive) {
        mat.emissive.copy(mat._originalEmissive)
        mat.emissiveIntensity = mat._originalEmissiveIntensity
      }
    }

    // Body meshes: scale.y 0.1 → 1.0, keep base anchored
    if (isBody) {
      const geo = mesh.geometry
      const h = geo?.parameters?.height || 1
      const scaleY = 0.1 + 0.9 * progress
      mesh.scale.y = scaleY
      mesh.position.y = original.posY - (h / 2) * (1 - scaleY)
    }

    // Trees: scale 0.1 → original
    if (isTree) {
      const s = 0.1 + (original.scaleY - 0.1) * progress
      mesh.scale.set(s, s, s)
    }

    // At full progress, ensure final state is clean
    if (progress >= 1) {
      mat.opacity = 1
      if (mat._originalColor) mat.color.copy(mat._originalColor)
      mat.transparent = original.material.transparent
    }
  }
})

export class ConstructionEffect {
  start(estateGroup) { startConstruction(estateGroup) }
  stop()             { stopConstruction() }
}
