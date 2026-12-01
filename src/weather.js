import * as THREE from 'three'
import { scene, onTick } from './scene.js'
import { SEASON_LIGHTING } from './lighting.js'

// ── Rain particle constants ───────────────────────────────

const RAIN_COUNT  = 3000
const RAIN_AREA   = 120
const RAIN_HEIGHT = 60

// ── Weather profiles ──────────────────────────────────────

const WEATHER_PROFILES = {
  summer: { rainIntensity: 0,    puddles: 0    },
  autumn: { rainIntensity: 0.5,  puddles: 0.3  },
  winter: { rainIntensity: 0.6,  puddles: 0.5  },
  spring: { rainIntensity: 0.25, puddles: 0.15 },
}

// ── WeatherSystem ─────────────────────────────────────────
// Manages rain particles, puddles, and fog. Takes an AudioSystem
// instance and calls setRainIntensity() each tick so audio stays
// in sync with visual rain opacity.

export class WeatherSystem {
  constructor(audio) {
    this._audio         = audio
    this._currentSeason = 'summer'
    this._currentWeather = WEATHER_PROFILES.summer
    this._rainOpacity   = 0
    this._fogColorTarget = new THREE.Color()

    // Create scene objects
    const rainMat = this._createRainSystem()
    this._createPuddles()

    // Initialise fog — always present, density lerps per season
    const init = SEASON_LIGHTING.summer
    scene.fog = new THREE.FogExp2(init.fogColor, init.fogDensity)

    this._registerTick(rainMat)
  }

  // Called from main.js on each season change
  update(season) {
    this._currentSeason  = season
    this._currentWeather = WEATHER_PROFILES[season] ?? WEATHER_PROFILES.summer
  }

  // ── Private ──────────────────────────────────────────────

  _createRainSystem() {
    const geo = new THREE.BufferGeometry()
    this._rainPositions  = new Float32Array(RAIN_COUNT * 3)
    this._rainVelocities = new Float32Array(RAIN_COUNT)

    for (let i = 0; i < RAIN_COUNT; i++) {
      this._rainPositions[i * 3]     = (Math.random() - 0.5) * RAIN_AREA
      this._rainPositions[i * 3 + 1] = Math.random() * RAIN_HEIGHT
      this._rainPositions[i * 3 + 2] = (Math.random() - 0.5) * RAIN_AREA
      this._rainVelocities[i]         = 20 + Math.random() * 15
    }

    geo.setAttribute('position', new THREE.BufferAttribute(this._rainPositions, 3))

    const mat = new THREE.PointsMaterial({
      color:          0xAABBCC,
      size:           0.15,
      transparent:    true,
      opacity:        0,
      depthWrite:     false,
      sizeAttenuation: true,
    })

    this._rainSystem = new THREE.Points(geo, mat)
    this._rainSystem.frustumCulled = false
    scene.add(this._rainSystem)

    return mat
  }

  _createPuddles() {
    this._puddles = []
    const rng = makeRng(999)

    for (let i = 0; i < 15; i++) {
      const angle  = rng() * Math.PI * 2
      const dist   = 10 + rng() * 50
      const x      = Math.cos(angle) * dist
      const z      = Math.sin(angle) * dist
      const radius = 1 + rng() * 2.5

      const mat  = new THREE.MeshLambertMaterial({ color: 0x8A9AAA, transparent: true, opacity: 0 })
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 8), mat)
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(x, 0.012, z)
      scene.add(mesh)
      this._puddles.push(mesh)
    }
  }

  _registerTick(rainMat) {
    onTick((now, dt) => {
      // Rain opacity
      const targetOpacity = this._currentWeather.rainIntensity
      this._rainOpacity += (targetOpacity - this._rainOpacity) * 0.02
      rainMat.opacity = this._rainOpacity
      this._audio.setRainIntensity(this._rainOpacity)

      // Rain particle movement
      if (this._rainOpacity > 0.01) {
        const positions = this._rainSystem.geometry.attributes.position.array
        for (let i = 0; i < RAIN_COUNT; i++) {
          positions[i * 3 + 1] -= this._rainVelocities[i] * dt
          if (positions[i * 3 + 1] < 0) {
            positions[i * 3 + 1] = RAIN_HEIGHT
            positions[i * 3]     = (Math.random() - 0.5) * RAIN_AREA
            positions[i * 3 + 2] = (Math.random() - 0.5) * RAIN_AREA
          }
        }
        this._rainSystem.geometry.attributes.position.needsUpdate = true
      }

      // Puddles
      const targetPuddleOpacity = this._currentWeather.puddles
      for (const puddle of this._puddles) {
        puddle.material.opacity += (targetPuddleOpacity - puddle.material.opacity) * 0.015
      }

      // Fog — always on, colour + density lerp toward season preset
      const preset = SEASON_LIGHTING[this._currentSeason]
      this._fogColorTarget.set(preset.fogColor)
      scene.fog.color.lerp(this._fogColorTarget, 0.015)
      scene.fog.density += (preset.fogDensity - scene.fog.density) * 0.01
    })
  }
}

function makeRng(seed) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}
