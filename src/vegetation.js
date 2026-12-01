import * as THREE from 'three'
import { outerVerts, innerVerts } from './ground.js'
import { createHedge, createGrassPatch, createTree } from './trees.js'

const vegetationTrees = []
const grassPatches = []

export function createVegetation() {
  const group = new THREE.Group()

  // ── Hedges along each radial wedge boundary ───────────
  // Each radial line from center to outer vertex gets a hedge row
  // offset slightly so they sit alongside the line, not on it
  for (let i = 0; i < 5; i++) {
    const inner = innerVerts[i]
    const outer = outerVerts[i]

    // Direction from inner to outer
    const dx = outer.x - inner.x
    const dz = outer.z - inner.z
    const len = Math.sqrt(dx * dx + dz * dz)
    // Perpendicular offset
    const px = -dz / len * 1.2
    const pz = dx / len * 1.2

    const hedge = createHedge(
      inner.x + px, inner.z + pz,
      inner.x + dx * 0.7 + px, inner.z + dz * 0.7 + pz
    )
    group.add(hedge)
    vegetationTrees.push(hedge)
  }

  // ── Grass patches around the plaza and between estates ─
  // Ring of grass patches just outside the inner pentagon
  for (let i = 0; i < 5; i++) {
    const i1 = innerVerts[i]
    const i2 = innerVerts[(i + 1) % 5]
    const midX = (i1.x + i2.x) / 2
    const midZ = (i1.z + i2.z) / 2
    // Push slightly outward from center
    const dist = Math.sqrt(midX * midX + midZ * midZ)
    const nx = midX / dist
    const nz = midZ / dist

    const patch = createGrassPatch(midX + nx * 4, midZ + nz * 4, 5)
    group.add(patch)
    grassPatches.push(patch)
  }

  // Scattered grass patches in the outer field
  const rng = makeRng(777)
  for (let i = 0; i < 12; i++) {
    const angle = rng() * Math.PI * 2
    const dist = 50 + rng() * 40
    const x = Math.cos(angle) * dist
    const z = Math.sin(angle) * dist
    const patch = createGrassPatch(x, z, 3 + rng() * 4)
    group.add(patch)
    grassPatches.push(patch)
  }

  // ── Bush clusters between estates ─────────────────────
  // Small clusters of bush-variant trees near the outer edges
  for (let i = 0; i < 5; i++) {
    const o1 = outerVerts[i]
    const o2 = outerVerts[(i + 1) % 5]
    const midX = (o1.x + o2.x) / 2
    const midZ = (o1.z + o2.z) / 2

    for (let j = 0; j < 3; j++) {
      const bx = midX + (rng() - 0.5) * 6
      const bz = midZ + (rng() - 0.5) * 6
      const bush = createTree(bx, bz, 'bush')
      const s = 0.8 + rng() * 0.5
      bush.scale.set(s, s, s)
      group.add(bush)
      vegetationTrees.push(bush)
    }
  }

  // ── Birch trees scattered sparsely across the field ────
  for (let i = 0; i < 8; i++) {
    const angle = rng() * Math.PI * 2
    const dist = 35 + rng() * 50
    const x = Math.cos(angle) * dist
    const z = Math.sin(angle) * dist
    const birch = createTree(x, z, 'birch')
    const s = 0.9 + rng() * 0.3
    birch.scale.set(s, s, s)
    group.add(birch)
    vegetationTrees.push(birch)
  }

  return group
}

export function getVegetationTrees() {
  return vegetationTrees
}

export function getGrassPatches() {
  return grassPatches
}

function makeRng(seed) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}
