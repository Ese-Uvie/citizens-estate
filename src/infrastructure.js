import * as THREE from 'three'
import { COLORS, getMaterial } from './palette.js'
import { outerVerts, innerVerts } from './ground.js'

export function createInfrastructure() {
  const group = new THREE.Group()

  // ── Paths from each estate center to the plaza ────────
  for (let i = 0; i < 5; i++) {
    const o1 = outerVerts[i]
    const o2 = outerVerts[(i + 1) % 5]
    const inner1 = innerVerts[i]
    const inner2 = innerVerts[(i + 1) % 5]

    // Estate center (wedge centroid)
    const cx = (o1.x + o2.x + inner1.x + inner2.x) / 4
    const cz = (o1.z + o2.z + inner1.z + inner2.z) / 4

    // Inner edge midpoint (path endpoint at plaza)
    const ix = (inner1.x + inner2.x) / 2
    const iz = (inner1.z + inner2.z) / 2

    // Create axial path — wider and brighter, reads as intentional route
    createPath(group, cx, cz, ix, iz, 2.8, true)

    // ── Street furniture along the path ─────────────────
    const dx = ix - cx
    const dz = iz - cz
    const len = Math.sqrt(dx * dx + dz * dz)
    const nx = -dz / len  // perpendicular
    const nz = dx / len

    // Benches (2 per path, offset to one side)
    for (const t of [0.3, 0.65]) {
      const bx = cx + dx * t + nx * 2.5
      const bz = cz + dz * t + nz * 2.5
      group.add(createBench(bx, bz, Math.atan2(dz, dx)))
    }

    // Lamp posts (3 per path, alternating sides)
    for (let j = 0; j < 3; j++) {
      const t = 0.2 + j * 0.3
      const side = j % 2 === 0 ? 1 : -1
      const lx = cx + dx * t + nx * side * 2
      const lz = cz + dz * t + nz * side * 2
      group.add(createLampPost(lx, lz))
    }

    // Bollards at path entrance to plaza
    for (const offset of [-1.2, 1.2]) {
      const bx = ix + nx * offset
      const bz = iz + nz * offset
      group.add(createBollard(bx, bz))
    }
  }

  // ── Ring path around the inner plaza ──────────────────
  for (let i = 0; i < 5; i++) {
    const v1 = innerVerts[i]
    const v2 = innerVerts[(i + 1) % 5]
    createPath(group, v1.x, v1.z, v2.x, v2.z, 1.4)
  }

  return group
}

function createPath(group, x1, z1, x2, z2, pathWidth, axial = false) {
  const dx = x2 - x1
  const dz = z2 - z1
  const length = Math.sqrt(dx * dx + dz * dz)
  const angle = Math.atan2(dx, dz)

  const geo = new THREE.PlaneGeometry(pathWidth, length)
  const mat = getMaterial(axial ? COLORS.pathBright : COLORS.concreteDark)
  const mesh = new THREE.Mesh(geo, mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.rotation.z = -angle
  mesh.position.set((x1 + x2) / 2, 0.013, (z1 + z2) / 2)
  mesh.receiveShadow = true
  group.add(mesh)

  // Subtle edge lines
  const edgeMat = new THREE.LineBasicMaterial({ color: COLORS.groundLines })
  for (const side of [-1, 1]) {
    const nx = -dz / length * pathWidth / 2 * side
    const nz = dx / length * pathWidth / 2 * side
    const pts = [
      new THREE.Vector3(x1 + nx, 0.016, z1 + nz),
      new THREE.Vector3(x2 + nx, 0.016, z2 + nz),
    ]
    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts)
    group.add(new THREE.Line(lineGeo, edgeMat))
  }
}

function createBench(x, z, rotation) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = rotation

  // Seat
  const seatGeo = new THREE.BoxGeometry(1.8, 0.1, 0.6)
  const seat = new THREE.Mesh(seatGeo, getMaterial(COLORS.concreteLight))
  seat.position.y = 0.5
  seat.castShadow = true
  g.add(seat)

  // Two legs
  for (const lx of [-0.6, 0.6]) {
    const legGeo = new THREE.BoxGeometry(0.12, 0.5, 0.5)
    const leg = new THREE.Mesh(legGeo, getMaterial(COLORS.concreteDark))
    leg.position.set(lx, 0.25, 0)
    g.add(leg)
  }

  // Backrest
  const backGeo = new THREE.BoxGeometry(1.8, 0.5, 0.08)
  const back = new THREE.Mesh(backGeo, getMaterial(COLORS.concreteLight))
  back.position.set(0, 0.75, -0.25)
  g.add(back)

  return g
}

function createLampPost(x, z) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)

  // Pole
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 3.5, 6)
  const pole = new THREE.Mesh(poleGeo, getMaterial(COLORS.concreteDark))
  pole.position.y = 1.75
  pole.castShadow = true
  g.add(pole)

  // Lamp head
  const headGeo = new THREE.BoxGeometry(0.5, 0.15, 0.5)
  const headMat = new THREE.MeshLambertMaterial({
    color: 0xFFF0D0,
    emissive: 0xFFF0D0,
    emissiveIntensity: 0.15,
  })
  const head = new THREE.Mesh(headGeo, headMat)
  head.position.y = 3.55
  g.add(head)

  // Base
  const baseGeo = new THREE.CylinderGeometry(0.15, 0.2, 0.2, 6)
  const base = new THREE.Mesh(baseGeo, getMaterial(COLORS.concreteDark))
  base.position.y = 0.1
  g.add(base)

  return g
}

function createBollard(x, z) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)

  const postGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.7, 6)
  const post = new THREE.Mesh(postGeo, getMaterial(COLORS.concreteDark))
  post.position.y = 0.35
  post.castShadow = true
  g.add(post)

  // Cap
  const capGeo = new THREE.SphereGeometry(0.14, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2)
  const cap = new THREE.Mesh(capGeo, getMaterial(COLORS.concreteLight))
  cap.position.y = 0.7
  g.add(cap)

  return g
}
