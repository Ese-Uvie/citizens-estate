import * as THREE from 'three'
import { onTick } from './scene.js'
import { outerVerts, innerVerts } from './ground.js'

// ── Estate body colours matched to concrete tints ─────────

const ESTATE_BODY_COLORS = {
  Planning:  0x9EA8A4,
  Community: 0xB29A84,
  Economy:   0x9698A8,
  Time:      0x9E9080,
  Memory:    0xAEA4A2,
}

const HEAD_COLOR = 0xC8B89A

// ── Per-estate behaviour ───────────────────────────────────

const ESTATE_CONFIGS = [
  { name: 'Planning',  index: 0, count: 1, speed: 2.5, pauseMin: 2.0, pauseMax: 4.0,  wanderRadius: 8  },
  { name: 'Community', index: 1, count: 6, speed: 1.5, pauseMin: 1.0, pauseMax: 3.5,  wanderRadius: 10 },
  { name: 'Economy',   index: 2, count: 3, speed: 4.0, pauseMin: 0.3, pauseMax: 1.0,  wanderRadius: 10 },
  { name: 'Time',      index: 3, count: 2, speed: 0.8, pauseMin: 3.0, pauseMax: 7.0,  wanderRadius: 8  },
  { name: 'Memory',    index: 4, count: 2, speed: 0.3, pauseMin: 8.0, pauseMax: 16.0, wanderRadius: 4  },
]

// Shared geometry — one allocation, reused across all figure meshes
const _bodyGeo = new THREE.BoxGeometry(0.4, 0.7, 0.25)
const _headGeo = new THREE.SphereGeometry(0.18, 5, 4)

// Pre-allocated direction vector — no per-frame allocations
const _dir = new THREE.Vector3()

// ── InhabitantSystem ──────────────────────────────────────
// Creates 14 figures across the 5 estates. Each walks between
// random targets within their estate wedge and pauses in
// estate-specific rhythms. Winter mode slows and hunches them.

export class InhabitantSystem {
  constructor() {
    this._figures       = []
    this._currentSeason = 'summer'
    this.group          = this._build()
    this._registerTick()
  }

  // Expose the THREE.Group for scene.add()
  get group() { return this._group }
  set group(g) { this._group = g }

  // Called from SeasonSystem's onSeasonChange callback
  updateSeason(season) {
    this._currentSeason = season
  }

  // ── Private ──────────────────────────────────────────────

  _build() {
    const group = new THREE.Group()
    const rng   = makeRng(4242)

    for (const config of ESTATE_CONFIGS) {
      const center = getWedgeCenter(config.index)
      for (let i = 0; i < config.count; i++) {
        const fig = makeFigure(center, config, rng)
        group.add(fig.mesh)
        this._figures.push(fig)
      }
    }

    return group
  }

  _registerTick() {
    onTick((now, dt) => {
      const isWinter  = this._currentSeason === 'winter'
      const speedMult = isWinter ? 0.6 : 1.0
      const t         = now * 0.001

      for (const fig of this._figures) {
        if (fig.state === 'PAUSE') {
          fig.pauseTimer -= dt
          if (fig.pauseTimer <= 0) {
            fig.state = 'WALK'
            pickTarget(fig)
          }
          fig.body.position.y = 0.35
        } else {
          _dir.set(
            fig.target.x - fig.mesh.position.x,
            0,
            fig.target.z - fig.mesh.position.z
          )
          const dist = _dir.length()
          if (dist < 0.15) {
            fig.state      = 'PAUSE'
            fig.pauseTimer = fig.config.pauseMin + Math.random() * (fig.config.pauseMax - fig.config.pauseMin)
          } else {
            _dir.normalize()
            const step = fig.speed * speedMult * dt
            fig.mesh.position.x += _dir.x * step
            fig.mesh.position.z += _dir.z * step
            fig.mesh.rotation.y  = Math.atan2(_dir.x, _dir.z)
            fig.body.position.y  = 0.35 + Math.sin(t * 6 + fig.bobPhase) * 0.03
          }
        }

        // Winter hunch — subtle forward lean
        fig.mesh.rotation.x = isWinter ? 0.12 : 0
      }
    })
  }
}

// ── Helpers ───────────────────────────────────────────────

function getWedgeCenter(index) {
  const o1 = outerVerts[index]
  const o2 = outerVerts[(index + 1) % 5]
  const i1 = innerVerts[index]
  const i2 = innerVerts[(index + 1) % 5]
  return new THREE.Vector3(
    (o1.x + o2.x + i1.x + i2.x) / 4,
    0,
    (o1.z + o2.z + i1.z + i2.z) / 4
  )
}

function makeFigure(center, config, rng) {
  const mesh = new THREE.Group()

  const body = new THREE.Mesh(
    _bodyGeo,
    new THREE.MeshLambertMaterial({ color: ESTATE_BODY_COLORS[config.name] })
  )
  body.position.y = 0.35
  mesh.add(body)

  const head = new THREE.Mesh(
    _headGeo,
    new THREE.MeshLambertMaterial({ color: HEAD_COLOR })
  )
  head.position.y = 0.88
  mesh.add(head)

  const angle = rng() * Math.PI * 2
  const dist  = rng() * config.wanderRadius * 0.5
  mesh.position.set(
    center.x + Math.cos(angle) * dist,
    0,
    center.z + Math.sin(angle) * dist
  )

  return {
    mesh,
    body,
    center:     center.clone(),
    config,
    state:      'PAUSE',
    target:     new THREE.Vector3(center.x, 0, center.z),
    pauseTimer: rng() * 3,
    speed:      config.speed * (0.85 + rng() * 0.3),
    bobPhase:   rng() * Math.PI * 2,
  }
}

function pickTarget(fig) {
  const a = Math.random() * Math.PI * 2
  const d = 2 + Math.random() * fig.config.wanderRadius
  fig.target.set(
    fig.center.x + Math.cos(a) * d,
    0,
    fig.center.z + Math.sin(a) * d
  )
}

function makeRng(seed) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}
