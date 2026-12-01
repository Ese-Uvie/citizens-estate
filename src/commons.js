import * as THREE from 'three'
import { COLORS, getMaterial } from './palette.js'
import { createTree } from './trees.js'

// ── The Common ────────────────────────────────────────────
// A wooded common lying outside the pentagon, beyond the
// Planning edge. It is the land before the estate: unenclosed,
// used in common, held by no one. Clicking it opens Essay 04
// and runs the enclosure sequence (essay-enclosure.js).
//
// All land geometry is built in LOCAL coordinates around
// COMMON_CENTER so the enclosure effect can share the frame.

export const COMMON_CENTER  = { x: 46, z: -62 }
export const COMMON_HALF    = { x: 17, z: 14 }
export const COMMON_ESSAY_ID = 'planning-002'

// Radius around COMMON_CENTER kept clear of distant city blocks
export const COMMON_CLEAR_RADIUS = 28

// Where the green lane meets the pentagon (midpoint of the Planning edge)
const LANE_FROM = { x: 28.5, z: -39.3 }

const SWARD_COLOR  = 0x8A9A62
const BRACKEN_COLOR = 0x9A9450
const EARTH_COLOR  = 0xA89478
const POND_COLOR   = 0x8AA0A4

function makeRng(seed) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

// ── Sward: an irregular unenclosed field ──────────────────
// Deliberately ragged. Nothing about a common is rectilinear;
// the straight lines arrive later, with the surveyor.

function buildSward(rng) {
  const shape = new THREE.Shape()
  const pts   = []
  const N     = 18

  for (let i = 0; i < N; i++) {
    const a  = (i / N) * Math.PI * 2
    const rx = COMMON_HALF.x * (0.82 + rng() * 0.24)
    const rz = COMMON_HALF.z * (0.82 + rng() * 0.24)
    pts.push(new THREE.Vector2(Math.cos(a) * rx, Math.sin(a) * rz))
  }

  shape.moveTo(pts[0].x, pts[0].y)
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i].x, pts[i].y)
  shape.closePath()

  const mat = new THREE.MeshLambertMaterial({
    color: SWARD_COLOR,
    transparent: true,
    opacity: 0.85,
  })
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape, 12), mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = 0.014
  mesh.receiveShadow = true
  mesh.userData.isGrass       = true
  mesh.userData.grassMaterial = mat
  mesh.userData.clickable     = true
  mesh.userData.essayId       = COMMON_ESSAY_ID
  return mesh
}

// ── Pollard: the signature tree of a wood-pasture common ──
// Cut back to the bolling every dozen years for firewood and
// browse, and left to grow again. A pollard is a tree with a
// use-right written into its shape.

function makePollard(x, z, rng) {
  const group = new THREE.Group()
  group.position.set(x, 0, z)

  const h = 1.6 + rng() * 0.7
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.58, h, 7),
    getMaterial(COLORS.treeTrunk)
  )
  trunk.position.y = h / 2
  trunk.castShadow = true
  group.add(trunk)

  const canopyMat = new THREE.MeshLambertMaterial({ color: COLORS.treeSummer })
  const canopy = new THREE.Group()
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rng()
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.5 + rng() * 0.22, 5, 4), canopyMat)
    ball.position.set(Math.cos(a) * 0.45, 0.28 + rng() * 0.25, Math.sin(a) * 0.45)
    ball.castShadow = true
    canopy.add(ball)
  }
  canopy.position.y = h
  group.add(canopy)

  group.userData.isTree          = true
  group.userData.canopyMaterial  = canopyMat
  group.userData.canopyMesh      = canopy
  group.userData.baseCanopyScale = 1.0
  return group
}

// ── Traces of use ─────────────────────────────────────────
// The objects a common leaves lying about when nobody is
// looking: cut turves stacked to dry, a bundle of faggots, a
// hurdle propped where it was last needed.

function addTurfStack(parent, x, z) {
  const mat = getMaterial(0x6A5A46)
  for (let i = 0; i < 5; i++) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 0.55), mat)
    t.position.set(x + (i % 2) * 0.06, 0.07 + i * 0.14, z)
    t.rotation.y = (i % 2) * 0.14
    t.castShadow = true
    parent.add(t)
  }
}

function addFaggots(parent, x, z, rng) {
  const mat = getMaterial(0x8A7050)
  for (let i = 0; i < 6; i++) {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 4), mat)
    stick.rotation.z = Math.PI / 2
    stick.rotation.y = rng() * 0.5
    stick.position.set(x + (rng() - 0.5) * 0.2, 0.06 + Math.floor(i / 3) * 0.11, z + (i % 3) * 0.13)
    parent.add(stick)
  }
}

function addHurdle(parent, x, z, angle) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = angle
  const mat = getMaterial(0x9A8460)
  for (let i = 0; i < 4; i++) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.09, 0.07), mat)
    rail.position.y = 0.22 + i * 0.28
    g.add(rail)
  }
  for (const px of [-0.8, 0.8]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.3, 0.1), mat)
    post.position.set(px, 0.65, 0)
    g.add(post)
  }
  g.rotation.z = -0.22
  parent.add(g)
}

function addPond(parent, x, z) {
  const mat = new THREE.MeshLambertMaterial({
    color: POND_COLOR,
    transparent: true,
    opacity: 0.7,
  })
  const pond = new THREE.Mesh(new THREE.CircleGeometry(2.1, 14), mat)
  pond.rotation.x = -Math.PI / 2
  pond.position.set(x, 0.02, z)
  parent.add(pond)

  const reedMat = getMaterial(0x7A8A54)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2
    const reed = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.8, 4), reedMat)
    reed.position.set(x + Math.cos(a) * 2.15, 0.4, z + Math.sin(a) * 2.15)
    parent.add(reed)
  }
}

// ── The green lane ────────────────────────────────────────
// A worn track running out from the estate edge to the common.
// It is the reason the eye leaves the pentagon at all.

function buildLane() {
  const group = new THREE.Group()
  const mat = new THREE.MeshLambertMaterial({
    color: EARTH_COLOR,
    transparent: true,
    opacity: 0.55,
  })

  const to   = { x: COMMON_CENTER.x - 9, z: COMMON_CENTER.z + 11 }
  const segs = 16
  for (let i = 0; i < segs; i++) {
    const t  = i / (segs - 1)
    const bow = Math.sin(t * Math.PI) * 3.5
    const x  = LANE_FROM.x + (to.x - LANE_FROM.x) * t + bow
    const z  = LANE_FROM.z + (to.z - LANE_FROM.z) * t + bow * 0.4
    const seg = new THREE.Mesh(new THREE.CircleGeometry(1.5 + Math.sin(t * 3) * 0.3, 8), mat)
    seg.rotation.x = -Math.PI / 2
    seg.position.set(x, 0.011, z)
    group.add(seg)
  }
  return group
}

// ── createCommon ──────────────────────────────────────────
// Returns the scene group plus the arrays the season system
// and the enclosure effect need to reach into.

export function createCommon() {
  const rng   = makeRng(20260826)
  const group = new THREE.Group()
  group.userData.essayId = COMMON_ESSAY_ID
  group.userData.isCommon = true

  // The lane sits in world coordinates
  group.add(buildLane())

  // Everything else is local to the common's centre
  const land = new THREE.Group()
  land.position.set(COMMON_CENTER.x, 0, COMMON_CENTER.z)
  group.add(land)

  const sward = buildSward(rng)
  land.add(sward)

  const trees        = []
  const grassPatches = [sward]

  // Bracken and scrub underfoot
  for (let i = 0; i < 7; i++) {
    const mat = new THREE.MeshLambertMaterial({
      color: BRACKEN_COLOR, transparent: true, opacity: 0.42,
    })
    const patch = new THREE.Mesh(new THREE.CircleGeometry(1.2 + rng() * 2.2, 9), mat)
    patch.rotation.x = -Math.PI / 2
    patch.position.set((rng() - 0.5) * 28, 0.018, (rng() - 0.5) * 22)
    patch.userData.isGrass       = true
    patch.userData.grassMaterial = mat
    land.add(patch)
    grassPatches.push(patch)
  }

  // Standards — the big timber oaks, spaced as wood-pasture, not forest
  const OAKS = [
    [-11.5, -6.5, 2.0], [-3.0, 5.5, 1.7], [7.5, -7.5, 2.1],
    [12.5, 4.0, 1.6],  [1.5, -2.0, 1.85],
  ]
  for (const [x, z, s] of OAKS) {
    const t = createTree(x, z, 'round')
    t.scale.setScalar(s)
    t.userData.fellable = true
    land.add(t)
    trees.push(t)
    t.userData.canopyMesh.userData.clickable = true
    t.userData.canopyMesh.userData.essayId   = COMMON_ESSAY_ID
  }

  // Pollards — cut for firewood within living memory, every one of them
  const POLLARDS = [[-14, 2.5], [-7.5, -10], [4.5, 9.5], [10.5, -2.5], [-1.5, -11]]
  for (const [x, z] of POLLARDS) {
    const p = makePollard(x, z, rng)
    p.userData.fellable = true
    land.add(p)
    trees.push(p)
  }

  // Thorn and scrub
  for (let i = 0; i < 9; i++) {
    const x = (rng() - 0.5) * 30
    const z = (rng() - 0.5) * 24
    const b = createTree(x, z, 'bush')
    b.scale.setScalar(0.7 + rng() * 0.6)
    land.add(b)
    trees.push(b)
  }

  addPond(land, 8.5, 8.0)
  addTurfStack(land, -12.5, 8.0)
  addFaggots(land, -9.0, 7.2, rng)
  addHurdle(land, 13.0, -9.0, 0.4)
  addHurdle(land, 11.6, -9.4, 0.9)

  // Turf scar — where the turves were cut out this year
  const scarMat = new THREE.MeshLambertMaterial({
    color: EARTH_COLOR, transparent: true, opacity: 0.6,
  })
  const scar = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.6), scarMat)
  scar.rotation.x = -Math.PI / 2
  scar.rotation.z = 0.3
  scar.position.set(-13.0, 0.019, 5.4)
  land.add(scar)

  // Boundary stone — the only mark of ownership on the whole field
  const stone = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.85, 0.32),
    getMaterial(COLORS.monumentStone)
  )
  stone.position.set(-16.0, 0.42, -1.0)
  stone.rotation.y = 0.3
  stone.rotation.z = 0.06
  stone.castShadow = true
  land.add(stone)

  return { group, land, trees, grassPatches }
}
