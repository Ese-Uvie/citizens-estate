import * as THREE from 'three'
import { getMaterial, COLORS } from './palette.js'
import { onTick } from './scene.js'

const CAR_COLORS = [0x7A6A58, 0x5A6870, 0x887860, 0x6A7878, 0x887060, 0x6A6058]

// Spinning disc references registered for onTick
const spinners = []
let tickRegistered = false

// ── Ground surface zones ──────────────────────────────────
// Layered above estate ground (y=0.008) to avoid z-fighting

function addConcretApron(group, x, z, w, d) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    getMaterial(COLORS.concreteDark, { transparent: true, opacity: 0.50 })
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(x, 0.016, z)
  mesh.receiveShadow = true
  group.add(mesh)
}

function addPlantedStrip(group, x, z, w, d) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    getMaterial(0x5A7040, { transparent: true, opacity: 0.55 })
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(x, 0.013, z)
  group.add(mesh)
}

function addGravelBed(group, x, z, w, d) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    getMaterial(0xA8A490, { transparent: true, opacity: 0.55 })
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(x, 0.013, z)
  group.add(mesh)
}

// ── Boundary walls ────────────────────────────────────────

function addWall(group, x1, z1, x2, z2) {
  const dx  = x2 - x1
  const dz  = z2 - z1
  const len = Math.sqrt(dx * dx + dz * dz)
  const geo = new THREE.BoxGeometry(len, 0.55, 0.22)
  const mesh = new THREE.Mesh(geo, getMaterial(COLORS.concreteDark))
  mesh.position.set((x1 + x2) / 2, 0.275, (z1 + z2) / 2)
  mesh.rotation.y = Math.atan2(dx, dz)
  mesh.castShadow = true
  group.add(mesh)
}

// ── Parked cars ───────────────────────────────────────────

function addParkedCar(group, x, z, rotY, hex) {
  const g   = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = rotY

  const mat = getMaterial(hex, { transparent: true, opacity: 0.88 })

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.45, 2.2), mat)
  body.position.y = 0.225
  g.add(body)

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.38, 1.1), mat)
  cabin.position.set(0, 0.61, -0.12)
  g.add(cabin)

  // Windscreen hint
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.28, 0.06),
    getMaterial(0x7A8A9A, { transparent: true, opacity: 0.55 })
  )
  glass.position.set(0, 0.66, 0.42)
  g.add(glass)

  g.traverse(c => { c.castShadow = false; c.receiveShadow = false })
  group.add(g)
}

function addCarCourt(group, cx, cz, rotY, count, rng) {
  for (let i = 0; i < count; i++) {
    const offset = (i - (count - 1) / 2) * 3.0
    const x = cx + Math.cos(rotY + Math.PI / 2) * offset
    const z = cz + Math.sin(rotY + Math.PI / 2) * offset
    const hex = CAR_COLORS[Math.floor(rng() * CAR_COLORS.length)]
    addParkedCar(group, x, z, rotY + (rng() - 0.5) * 0.08, hex)
  }
}

// ── Play equipment ────────────────────────────────────────

function addClimbingFrame(group, x, z) {
  const g   = new THREE.Group()
  g.position.set(x, 0, z)
  const mat = getMaterial(0xB85A38)

  // 4 corner posts
  for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.4, 0.1), mat)
    post.position.set(px, 0.7, pz)
    g.add(post)
  }
  // Top connecting bars
  for (const pz of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.08), mat)
    bar.position.set(0, 1.4, pz)
    g.add(bar)
  }
  // Rungs
  for (let r = 0; r < 3; r++) {
    const rung = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.1), mat)
    rung.position.set(0, 0.45 + r * 0.42, 0)
    g.add(rung)
  }

  g.traverse(c => { c.castShadow = false })
  group.add(g)
}

function addRoundabout(group, x, z) {
  const g    = new THREE.Group()
  g.position.set(x, 0, z)
  const blue = getMaterial(0x4A7A9A)
  const dark = getMaterial(COLORS.concreteDark)

  // Base post
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.44, 6), dark)
  post.position.y = 0.22
  g.add(post)

  // Spinning disc group
  const disc = new THREE.Group()
  disc.position.y = 0.48

  disc.add(new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.09, 10), blue))

  for (let i = 0; i < 4; i++) {
    const angle  = (i / 4) * Math.PI * 2
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.28, 0.85), dark)
    handle.position.set(Math.cos(angle) * 0.5, 0.18, Math.sin(angle) * 0.5)
    handle.rotation.y = angle
    disc.add(handle)
  }

  g.add(disc)
  g.traverse(c => { c.castShadow = false })
  group.add(g)

  spinners.push(disc)
}

// ── Per-estate placement ──────────────────────────────────
// Local coordinates: +Z faces plaza, origin = wedge center.
// Positions matched to each estate's build* layout in estates.js.

const DETAIL = {
  Planning(group, rng) {
    // Ground zones
    addConcretApron(group,   6,  16,  10,  3)  // front of essay block
    addConcretApron(group,  -8,  11,   8,  3)  // front of slab 3
    addPlantedStrip(group,   2, -11,  22,  2)  // behind long slab
    addGravelBed(group,    -14,   4,   3,  6)  // corner planting

    // Boundary walls
    addWall(group, -12, 16,  4, 16)   // left front
    addWall(group,   4, 16, 12, 16)   // right front (gap in middle)
    addWall(group, -14, 16, -14,  6)  // left side

    // Parked cars — behind long slab
    addCarCourt(group, 2, -11, 0, 4, rng)

    // Play
    addClimbingFrame(group, 12, 4)
  },

  Community(group, rng) {
    // Ground zones
    addConcretApron(group,  0, -9,  18,  3)   // behind back wall
    addPlantedStrip(group, -12,  8,   3, 12)  // left outer
    addPlantedStrip(group,  12,  8,   3, 12)  // right outer
    addGravelBed(group,     0,  12,   5,  3)  // in front of opening

    // Boundary walls — close the U at the front
    addWall(group, -10, 14,  -4, 14)
    addWall(group,   4, 14,  10, 14)

    // Parked cars — behind back wall
    addCarCourt(group, 0, -13, 0, 3, rng)

    // Play — inside courtyard
    addClimbingFrame(group, -4, 6)
    addRoundabout(group, 5, 7)
  },

  Economy(group, rng) {
    // Ground zones
    addConcretApron(group,  2, -6,  18,  3)  // behind horizontal wing
    addPlantedStrip(group,  6,  6,   5, 12)  // beside vertical wing
    addGravelBed(group,   -14,  8,   3,  4)  // far corner

    // Boundary walls — L exterior
    addWall(group, -12, -7,  6, -7)   // back
    addWall(group,   6, -7,  6, 14)   // side

    // Parked cars — east of horizontal wing
    addCarCourt(group, 14, -3, Math.PI / 2, 3, rng)
  },

  Time(group, rng) {
    // Ground zones — plaza around tower
    addConcretApron(group,  0,  2,  14, 12)
    addPlantedStrip(group, 10,  6,   3, 10)  // east strip
    addGravelBed(group,   -10, -8,   4,  4)  // north-west corner

    // Boundary walls — define tower plaza
    addWall(group, -9, -9,  8, -9)   // back
    addWall(group, -9, -9, -9,  8)   // left

    // Parked cars — east of podium
    addCarCourt(group, 12, 4, Math.PI / 2, 2, rng)
  },

  Memory(group, rng) {
    // Ground zones — mark the three terrace levels
    addConcretApron(group,  0, -9,  16, 2.5)  // top terrace front
    addConcretApron(group,  1, -1,  14, 2.5)  // mid terrace front
    addPlantedStrip(group, -10,  0, 2.5, 14)  // left edge planting
    addGravelBed(group,    10, -8,   3,  4)   // right corner

    // Boundary walls — flank terraces
    addWall(group, -11, -10, -11,  8)  // left
    addWall(group,  11, -10,  11,  8)  // right

    // Parked cars — to the east
    addCarCourt(group, 13, -6, Math.PI / 2, 2, rng)
  },
}

// ── EstateGroundSystem ────────────────────────────────────

export class EstateGroundSystem {
  constructor(estateGroups) {
    const seeds = { Planning: 1001, Community: 1002, Economy: 1003, Time: 1004, Memory: 1005 }

    for (const [name, group] of Object.entries(estateGroups)) {
      const def = DETAIL[name]
      if (def) def(group, makeRng(seeds[name]))
    }

    onTick((now) => {
      const t = now * 0.0002
      for (const disc of spinners) disc.rotation.y = t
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
