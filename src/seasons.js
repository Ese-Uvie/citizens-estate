import * as THREE from 'three'
import { COLORS } from './palette.js'
import { onTick } from './scene.js'
import { updateCityRing } from './urban-context.js'

const SEASONS     = ['summer', 'autumn', 'winter', 'spring']
const CYCLE_MS    = 120000
const SEASON_MS   = 30000
const TRANSITION_MS = 5000

const FOLIAGE = {
  summer: new THREE.Color(COLORS.treeSummer),
  autumn: new THREE.Color(COLORS.treeAutumn),
  winter: new THREE.Color(COLORS.treeWinter),
  spring: new THREE.Color(COLORS.treeSpring),
}

const GRASS_COLORS = {
  summer: new THREE.Color(0x7C8C5C),
  autumn: new THREE.Color(0xA08840),
  winter: new THREE.Color(0x888878),
  spring: new THREE.Color(0x8CAE6C),
}

const CANOPY_SCALE = {
  summer: 1.0,
  autumn: 1.0,
  winter: 0.25,
  spring: 0.85,
}

const GROUND_COLORS = {
  summer: new THREE.Color(0xCEC8A8),
  autumn: new THREE.Color(0xCCB890),
  winter: new THREE.Color(0xC4C0AE),
  spring: new THREE.Color(0xCECAA8),
}

// ── SeasonSystem ──────────────────────────────────────────
// Drives the 120-second day-cycle: foliage colour, canopy scale,
// grass, ground tint, tree sway, lighting, city ring, and audio.
// lighting must be a LightingSystem; audio must be an AudioSystem.

export class SeasonSystem {
  constructor(trees, onSeasonChange, grassPatches = [], groundMaterial = null, lighting, audio) {
    this._trees         = trees
    this._onSeasonChange = onSeasonChange
    this._grassPatches  = grassPatches
    this._groundMaterial = groundMaterial
    this._lighting      = lighting
    this._audio         = audio
    this._startTime     = performance.now()
    this._lastSeason    = null
    this._tempColor      = new THREE.Color()
    this._tempGrassColor = new THREE.Color()
    this._tempGroundColor = new THREE.Color()
    this._registerTick()
  }

  _registerTick() {
    onTick((now) => {
      const elapsed    = (now - this._startTime) % CYCLE_MS
      const seasonIdx  = Math.floor(elapsed / SEASON_MS) % 4
      const progress   = (elapsed % SEASON_MS) / SEASON_MS
      const season     = SEASONS[seasonIdx]
      const nextSeason = SEASONS[(seasonIdx + 1) % 4]

      const transitionStart = (SEASON_MS - TRANSITION_MS) / SEASON_MS
      let t = 0
      if (progress > transitionStart) {
        t = (progress - transitionStart) / (1 - transitionStart)
      }

      // Trees — foliage colour + canopy scale
      this._tempColor.copy(FOLIAGE[season]).lerp(FOLIAGE[nextSeason], t)
      const targetScale = CANOPY_SCALE[season] + (CANOPY_SCALE[nextSeason] - CANOPY_SCALE[season]) * t

      for (const tree of this._trees) {
        if (tree.userData.canopyMaterial) {
          tree.userData.canopyMaterial.color.copy(this._tempColor)
        }
        const canopy = tree.userData.canopyMesh
        if (canopy) {
          const base = tree.userData.baseCanopyScale || 1.0
          canopy.scale.setScalar(targetScale * base)
        }
      }

      // Grass patches
      if (this._grassPatches.length > 0) {
        this._tempGrassColor.copy(GRASS_COLORS[season]).lerp(GRASS_COLORS[nextSeason], t)
        for (const patch of this._grassPatches) {
          if (patch.userData.grassMaterial) {
            patch.userData.grassMaterial.color.copy(this._tempGrassColor)
          }
        }
      }

      // Ground tint
      if (this._groundMaterial) {
        this._tempGroundColor.copy(GROUND_COLORS[season]).lerp(GROUND_COLORS[nextSeason], t)
        this._groundMaterial.color.copy(this._tempGroundColor)
      }

      // Tree sway — wind-driven rotation
      const windTime = now * 0.001
      for (const tree of this._trees) {
        const canopy = tree.userData.canopyMesh
        if (canopy) {
          const phase = tree.position.x * 0.1 + tree.position.z * 0.13
          canopy.rotation.z = Math.sin(windTime * 0.6 + phase) * 0.02
          canopy.rotation.x = Math.sin(windTime * 0.4 + phase * 1.3) * 0.015
        }
      }

      // Lighting
      this._lighting.update(season, nextSeason, t)

      // City ring seasonal tint
      updateCityRing(season, nextSeason, t)

      // Audio — wind and activity levels
      this._audio.setSeasonState(season, nextSeason, t)

      // Season change callback
      if (season !== this._lastSeason) {
        this._lastSeason = season
      }
      const cycleProgress = elapsed / CYCLE_MS
      this._onSeasonChange?.(season, cycleProgress)
    })
  }
}
