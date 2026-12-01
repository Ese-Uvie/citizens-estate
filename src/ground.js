import * as THREE from 'three'
import { COLORS, getMaterial } from './palette.js'
import { COMMON_CENTER, COMMON_CLEAR_RADIUS } from './commons.js'

const R_OUTER = 60
const R_INNER = 20

// Pentagon vertices (vertex 0 = north)
function pentagonVertices(radius) {
  const verts = []
  for (let i = 0; i < 5; i++) {
    const angle = (2 * Math.PI * i / 5) - Math.PI / 2
    verts.push(new THREE.Vector3(
      radius * Math.cos(angle),
      0,
      radius * Math.sin(angle)
    ))
  }
  return verts
}

export const outerVerts = pentagonVertices(R_OUTER)
export const innerVerts = pentagonVertices(R_INNER)

export function createGround() {
  const group = new THREE.Group()

  // Main ground plane
  const groundGeo = new THREE.PlaneGeometry(220, 220)
  const groundMat = new THREE.MeshLambertMaterial({ color: COLORS.ground })
  const ground = new THREE.Mesh(groundGeo, groundMat)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = 0
  ground.receiveShadow = true
  group.add(ground)

  // Plaza ground (slightly different color)
  const plazaShape = new THREE.Shape()
  plazaShape.moveTo(innerVerts[0].x, innerVerts[0].z)
  for (let i = 1; i < 5; i++) {
    plazaShape.lineTo(innerVerts[i].x, innerVerts[i].z)
  }
  plazaShape.closePath()
  const plazaGeo = new THREE.ShapeGeometry(plazaShape)
  const plazaMat = getMaterial(COLORS.plazaGround)
  const plazaMesh = new THREE.Mesh(plazaGeo, plazaMat)
  plazaMesh.rotation.x = -Math.PI / 2
  plazaMesh.position.y = 0.01
  plazaMesh.receiveShadow = true
  group.add(plazaMesh)

  // Line material
  const lineMat = new THREE.LineBasicMaterial({ color: COLORS.groundLines })

  // Outer pentagon outline
  const outerPts = [...outerVerts.map(v => v.clone()), outerVerts[0].clone()]
  outerPts.forEach(p => p.y = 0.02)
  const outerGeo = new THREE.BufferGeometry().setFromPoints(outerPts)
  group.add(new THREE.Line(outerGeo, lineMat))

  // Inner pentagon outline
  const innerPts = [...innerVerts.map(v => v.clone()), innerVerts[0].clone()]
  innerPts.forEach(p => p.y = 0.02)
  const innerGeo = new THREE.BufferGeometry().setFromPoints(innerPts)
  group.add(new THREE.Line(innerGeo, lineMat))

  // Radial lines from center to each outer vertex
  const center = new THREE.Vector3(0, 0.02, 0)
  for (const v of outerVerts) {
    const pts = [center.clone(), v.clone()]
    pts[1].y = 0.02
    const geo = new THREE.BufferGeometry().setFromPoints(pts)
    group.add(new THREE.Line(geo, lineMat))
  }

  // ── Ground texture: tonal patches ───────────────────
  // Subtle patches suggesting an erased city beneath
  const patchMat = new THREE.MeshLambertMaterial({
    color: 0xC4BCA0,
    transparent: true,
    opacity: 0.25,
  })
  const rng = makeRng(999)
  for (let i = 0; i < 20; i++) {
    const angle = rng() * Math.PI * 2
    const dist = 25 + rng() * 50
    const px = Math.cos(angle) * dist
    const pz = Math.sin(angle) * dist
    // The common was never built over — leave it unmarked
    const cdx = px - COMMON_CENTER.x
    const cdz = pz - COMMON_CENTER.z
    if (Math.sqrt(cdx * cdx + cdz * cdz) < COMMON_CLEAR_RADIUS * 1.35) continue

    const pw = 4 + rng() * 12
    const ph = 3 + rng() * 8
    const patchGeo = new THREE.PlaneGeometry(pw, ph)
    const patch = new THREE.Mesh(patchGeo, patchMat)
    patch.rotation.x = -Math.PI / 2
    patch.rotation.z = rng() * Math.PI
    patch.position.set(px, 0.005, pz)
    patch.receiveShadow = true
    group.add(patch)
  }

  // ── Faint old road traces ───────────────────────────
  const traceMat = new THREE.LineBasicMaterial({
    color: 0xB8B098,
    transparent: true,
    opacity: 0.2,
  })
  // Grid of faint old roads beneath the pentagon
  for (let gx = -80; gx <= 80; gx += 25) {
    const pts = [
      new THREE.Vector3(gx, 0.004, -90),
      new THREE.Vector3(gx, 0.004, 90),
    ]
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), traceMat))
  }
  for (let gz = -80; gz <= 80; gz += 25) {
    const pts = [
      new THREE.Vector3(-90, 0.004, gz),
      new THREE.Vector3(90, 0.004, gz),
    ]
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), traceMat))
  }

  return { group, groundMaterial: groundMat }
}

function makeRng(seed) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}
