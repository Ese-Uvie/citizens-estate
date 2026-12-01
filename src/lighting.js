import * as THREE from 'three'
import { scene } from './scene.js'
import { COLORS } from './palette.js'
import { setSelfLight } from './archive-skin.js'

// ── Season presets (module-level constant — imported by WeatherSystem) ──
export const SEASON_LIGHTING = {
  summer: {
    ambient:          0xF8EED8,
    sun:              0xFFF0C0,
    ambientIntensity: 0.52,
    sunIntensity:     0.92,
    fogColor:         0xE8E0CE,
    fogDensity:       0.0006,
  },
  autumn: {
    ambient:          0xE8C870,
    sun:              0xF0A840,
    ambientIntensity: 0.44,
    sunIntensity:     0.80,
    fogColor:         0xC8A050,
    fogDensity:       0.0030,
  },
  winter: {
    ambient:          0x8494A4,
    sun:              0x98A4B4,
    ambientIntensity: 0.40,
    sunIntensity:     0.46,
    fogColor:         0x687888,
    fogDensity:       0.0042,
  },
  spring: {
    ambient:          0xF0E4E8,
    sun:              0xF8E8D0,
    ambientIntensity: 0.54,
    sunIntensity:     0.80,
    fogColor:         0xDDD8E0,
    fogDensity:       0.0010,
  },
}

// Sky colours — matched to each season's fog/light mood
const SKY_COLORS = {
  summer: new THREE.Color(0xE4DBC4),
  autumn: new THREE.Color(0xD8B060),
  winter: new THREE.Color(0x8792A0),
  spring: new THREE.Color(0xDED8E4),
}

// ── LightingSystem ────────────────────────────────────────
// Creates and adds the three scene lights on construction.
// update() is called each tick by SeasonSystem.

export class LightingSystem {
  constructor() {
    this.ambientLight     = new THREE.AmbientLight(COLORS.ambientSummer, 0.5)
    this.directionalLight = new THREE.DirectionalLight(COLORS.sunSummer, 0.85)
    this.fillLight        = new THREE.DirectionalLight(0xC8D4E0, 0.22)

    // Late afternoon angle — lower sun, longer shadows
    this.directionalLight.position.set(25, 40, 15)
    this.directionalLight.castShadow = true
    this.directionalLight.shadow.mapSize.set(2048, 2048)
    this.directionalLight.shadow.camera.left   = -100
    this.directionalLight.shadow.camera.right  =  100
    this.directionalLight.shadow.camera.top    =  100
    this.directionalLight.shadow.camera.bottom = -100
    this.directionalLight.shadow.camera.near   = 0.1
    this.directionalLight.shadow.camera.far    = 300
    this.directionalLight.shadow.bias          = -0.001
    this.directionalLight.shadow.normalBias    = 0.02

    // Fill / bounce light — opposite key, no shadows, cool tint
    this.fillLight.position.set(-20, 16, -12)

    scene.add(this.ambientLight)
    scene.add(this.directionalLight)
    scene.add(this.fillLight)

    this._tempSky = new THREE.Color()
  }

  // Called each tick by SeasonSystem with interpolated season values
  update(season, nextSeason, t) {
    const from = SEASON_LIGHTING[season]
    const to   = SEASON_LIGHTING[nextSeason]

    const ambColor = new THREE.Color(from.ambient).lerp(new THREE.Color(to.ambient), t)
    const sunColor = new THREE.Color(from.sun).lerp(new THREE.Color(to.sun), t)

    this.ambientLight.color.copy(ambColor)
    this.ambientLight.intensity = from.ambientIntensity + (to.ambientIntensity - from.ambientIntensity) * t

    this.directionalLight.color.copy(sunColor)
    this.directionalLight.intensity = from.sunIntensity + (to.sunIntensity - from.sunIntensity) * t

    // Photos carry some of their own light, more as the scene darkens, so a
    // winter facade still reads as a photograph rather than going to black.
    const light = this.ambientLight.intensity + this.directionalLight.intensity
    const summer = SEASON_LIGHTING.summer.ambientIntensity + SEASON_LIGHTING.summer.sunIntensity
    setSelfLight(0.3 + 0.45 * Math.max(0, 1 - light / summer))

    this._tempSky.copy(SKY_COLORS[season]).lerp(SKY_COLORS[nextSeason], t)
    scene.background.copy(this._tempSky)
  }
}
