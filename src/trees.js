import * as THREE from 'three'
import { COLORS, getMaterial } from './palette.js'

// ── Tree variants ───────────────────────────────────────

export function createTree(x, z, variant = 'round') {
  const group = new THREE.Group()
  group.position.set(x, 0, z)

  // Trunk
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 2, 6)
  const trunk = new THREE.Mesh(trunkGeo, getMaterial(COLORS.treeTrunk))
  trunk.position.y = 1
  trunk.castShadow = true
  group.add(trunk)

  // Canopy — individual material for season updates
  const canopyMat = new THREE.MeshLambertMaterial({ color: COLORS.treeSummer })
  let canopy

  if (variant === 'round') {
    canopy = new THREE.Mesh(new THREE.SphereGeometry(1.3, 6, 4), canopyMat)
    canopy.position.y = 2.9
  } else if (variant === 'conical') {
    canopy = new THREE.Mesh(new THREE.ConeGeometry(1.0, 2.8, 6), canopyMat)
    canopy.position.y = 3.4
  } else if (variant === 'birch') {
    // Taller, thinner — oval canopy
    canopy = new THREE.Mesh(new THREE.SphereGeometry(0.8, 6, 5), canopyMat)
    canopy.scale.set(1, 1.6, 1)
    canopy.position.y = 3.6
    // Taller trunk for birch
    trunk.scale.y = 1.4
    trunk.position.y = 1.4
  } else if (variant === 'bush') {
    // Low, wide — no visible trunk
    trunk.visible = false
    canopy = new THREE.Mesh(new THREE.SphereGeometry(1.0, 6, 4), canopyMat)
    canopy.scale.set(1.3, 0.6, 1.3)
    canopy.position.y = 0.7
  }

  canopy.castShadow = true
  group.add(canopy)

  group.userData.isTree = true
  group.userData.canopyMaterial = canopyMat
  group.userData.canopyMesh = canopy
  group.userData.baseCanopyScale = 1.0

  return group
}

// ── Hedge rows ──────────────────────────────────────────

export function createHedge(x1, z1, x2, z2) {
  const group = new THREE.Group()

  const dx = x2 - x1
  const dz = z2 - z1
  const length = Math.sqrt(dx * dx + dz * dz)
  const angle = Math.atan2(dz, dx)

  // Hedge is a series of merged low bushes
  const segCount = Math.max(2, Math.floor(length / 2))
  const canopyMat = new THREE.MeshLambertMaterial({ color: COLORS.treeSummer })

  for (let i = 0; i < segCount; i++) {
    const t = (i + 0.5) / segCount
    const px = x1 + dx * t
    const pz = z1 + dz * t

    const bushGeo = new THREE.SphereGeometry(1.1, 5, 3)
    const bush = new THREE.Mesh(bushGeo, canopyMat)
    bush.scale.set(1.2, 0.55, 0.7)
    bush.position.set(px, 0.55, pz)
    bush.rotation.y = angle
    bush.castShadow = true
    group.add(bush)
  }

  group.userData.isTree = true
  group.userData.canopyMaterial = canopyMat
  group.userData.canopyMesh = group.children[0] // representative for scale
  group.userData.baseCanopyScale = 1.0
  // Mark all children so season system can find them
  group.userData.hedgeChildren = group.children.slice()

  return group
}

// ── Grass patch ─────────────────────────────────────────

export function createGrassPatch(x, z, radius) {
  const geo = new THREE.CircleGeometry(radius, 8)
  const mat = new THREE.MeshLambertMaterial({
    color: 0x7A8A5A,
    transparent: true,
    opacity: 0.4,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(x, 0.008, z)
  mesh.receiveShadow = true

  // Store material for season tinting
  mesh.userData.isGrass = true
  mesh.userData.grassMaterial = mat

  return mesh
}
