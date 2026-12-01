import * as THREE from 'three'
import { COLORS, getMaterial } from './palette.js'
import { addArchiveSkin, addArchiveOverlays, skinBox } from './archive-skin.js'
import { createTree } from './trees.js'
import { outerVerts, innerVerts } from './ground.js'
import { getZoom } from './camera.js'
import { onTick } from './scene.js'

// All estate trees collected for season system
const allEstateTrees = []
// Per-estate kiosk tracking
const kioskState = {}
const MAX_KIOSKS = 6

// LOD detail meshes (visible only when zoomed in)
const lodMeshes = []
const LOD_ZOOM_THRESHOLD = 25

// Kiosk build-up animation callbacks
const kioskAnimTicks = []

// Entrance glow meshes for pulsing animation
const entranceGlows = []

// ── Estate definitions ──────────────────────────────────
// Each estate has a unique spatial layout but shares the concrete palette.
// Wedge indices: 0=Planning(N), 1=Community(NE), 2=Economy(SE), 3=Time(SW), 4=Memory(NW)

const ESTATE_CONFIGS = [
  {
    name: 'Planning',
    index: 0,
    essays: ['planning-003', 'planning-004', 'planning-002', 'planning-001'],
    concrete: COLORS.concretePlanning,
    build: buildParallelSlabs,
  },
  {
    name: 'Community',
    index: 1,
    essays: ['community-001', 'community-002'],
    concrete: COLORS.concreteCommunity,
    build: buildCourtyard,
  },
  {
    name: 'Economy',
    index: 2,
    essays: ['economy-001', 'economy-002'],
    concrete: COLORS.concreteEconomy,
    build: buildLShape,
  },
  {
    name: 'Time',
    index: 3,
    essays: ['time-001', 'time-002'],
    concrete: COLORS.concreteTime,
    build: buildTowerCluster,
  },
  {
    name: 'Memory',
    index: 4,
    essays: ['memory-001', 'memory-002'],
    concrete: COLORS.concreteMemory,
    build: buildTerraced,
  },
]

export function createAllEstates() {
  const group = new THREE.Group()
  const estateGroups = {}

  for (const config of ESTATE_CONFIGS) {
    const worldCenter = getWedgeCenter(config.index)

    // Build estate in local space (centered at origin)
    const localCenter = new THREE.Vector3(0, 0, 0)
    const estate = config.build(localCenter, config.essays, config.concrete)

    // Rotate estate so its front (+Z — balconies, entrances) faces the plaza center
    const inwardAngle = Math.atan2(-worldCenter.x, -worldCenter.z)
    estate.rotation.y = inwardAngle

    // Position at wedge center in world space
    estate.position.set(worldCenter.x, 0, worldCenter.z)

    group.add(estate)
    estateGroups[config.name] = estate

    // Estate label stays outside rotated group — flat and readable from camera
    const label = createEstateLabel(config.name)
    const labelPos = getWedgeLabelPos(config.index)
    label.position.set(labelPos.x, 0.06, labelPos.z)
    group.add(label)

    // Kiosk state uses local coordinates within the rotated estate group
    kioskState[config.name] = { count: 0, baseX: -6, baseZ: 16, estateGroup: estate }
  }

  // Expose methods for main.js
  group.userData.addKiosk = (essayId, estateName = 'Planning') => {
    const state = kioskState[estateName]
    if (!state || state.count >= MAX_KIOSKS) return null
    const kiosk = createKiosk(
      state.baseX + state.count * 3.5,
      state.baseZ,
      essayId
    )
    // Add to estate group so kiosk inherits inward rotation
    state.estateGroup.add(kiosk)
    state.count++
    return kiosk
  }

  group.userData.getTrees = () => allEstateTrees
  // Overlays need the estates rotated into place to know which walls face the camera.
  group.updateMatrixWorld(true)
  addArchiveOverlays(group)

  group.userData.estateGroups = estateGroups

  // LOD system — toggle detail visibility based on zoom
  onTick(() => {
    const z = getZoom()
    const show = z < LOD_ZOOM_THRESHOLD
    for (const m of lodMeshes) {
      if (m.visible !== show) m.visible = show
    }
  })

  // Kiosk build-up animations
  onTick((now) => {
    for (const fn of [...kioskAnimTicks]) fn(now)
  })

  // Entrance light pulse — subtle breathing animation
  onTick((now) => {
    const t = now * 0.001
    for (const glow of entranceGlows) {
      glow.material.opacity = 0.45 + Math.sin(t * 0.8 + glow.userData.phase) * 0.15
    }
  })

  return group
}

// ── Wedge geometry helpers ──────────────────────────────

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

function getWedgeLabelPos(index) {
  const o1 = outerVerts[index]
  const o2 = outerVerts[(index + 1) % 5]
  // Place label near outer edge
  return new THREE.Vector3(
    (o1.x + o2.x) / 2,
    0,
    (o1.z + o2.z) / 2
  )
}

// ── Estate ground accent colors ─────────────────────────
// Each estate has a tinted ground visible from above
const ESTATE_GROUND_COLORS = {
  0: 0xC8B090, // Planning — warm sand
  1: 0xA8B898, // Community — sage green tint
  2: 0xB0A8A0, // Economy — cool grey
  3: 0xA0A8B8, // Time — blue-grey
  4: 0xC0A898, // Memory — warm amber
}

function addEstateGround(group, center, estateIndex) {
  const color = ESTATE_GROUND_COLORS[estateIndex] || 0xC8BCA8
  const geo = new THREE.PlaneGeometry(28, 28)
  const mat = new THREE.MeshLambertMaterial({
    color,
    transparent: true,
    opacity: 0.5,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(center.x, 0.008, center.z)
  mesh.receiveShadow = true
  mesh.userData.constructionPhase = 1
  group.add(mesh)
}

// ── Seeded random for reproducible layouts ──────────────

function makeRng(seed) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

// ── PLANNING: Parallel slab rows ────────────────────────

function buildParallelSlabs(center, essayIds, concreteColor) {
  const g = new THREE.Group()
  const rng = makeRng(101)
  addEstateGround(g, center, 0)

  // Forward essay block — prominent, closest to plaza
  g.add(createSlabBlock({ concreteColor,
    width: 14, height: 8, depth: 6,
    x: center.x + 6, z: center.z + 12,
    essayId: essayIds[0],
    accentColor: COLORS.terracotta,
    windowRows: 3,
    skin: 'planning-forward',
  }))

  // Long horizontal slab 1
  g.add(createSlabBlock({ concreteColor,
    width: 22, height: 7, depth: 7,
    x: center.x + 2, z: center.z - 4,
    essayId: essayIds[1],
    accentColor: null,
    windowRows: 3,
    skin: 'planning-slab',
  }))

  // Long horizontal slab 2 (offset)
  g.add(createSlabBlock({ concreteColor,
    width: 12, height: 10, depth: 6,
    x: center.x - 8, z: center.z + 8,
    essayId: essayIds[2],
    accentColor: null,
    windowRows: 4,
    skin: 'planning-tall',
  }))

  // Connecting pathway
  addPath(g, center.x - 2, center.z + 1, 6, 16)

  // Trees + life details
  addEstateTrees(g, center, 10, rng, 0)
  addEstateLife(g, center, rng)

  // Default construction phase for untagged children
  g.traverse((child) => {
    if ((child.isMesh || child.isLine) && child.userData.constructionPhase === undefined) {
      // Ground-level items (y near 0) get phase 1, everything else phase 6
      const worldY = child.position?.y ?? 0
      child.userData.constructionPhase = worldY < 0.5 ? 1 : 6
    }
  })

  return g
}

// ── COMMUNITY: Courtyard U-shape ────────────────────────

function buildCourtyard(center, essayIds, concreteColor) {
  const g = new THREE.Group()
  const rng = makeRng(202)
  addEstateGround(g, center, 1)

  // Three blocks forming a U, opening toward the center of the pentagon
  // Back wall (long)
  g.add(createSlabBlock({ concreteColor,
    width: 20, height: 5, depth: 5,
    x: center.x, z: center.z - 6,
    essayId: essayIds[0],
    accentColor: null,
    windowRows: 2,
    skin: 'community-back',
  }))

  // Left wing
  g.add(createSlabBlock({ concreteColor,
    width: 5, height: 5, depth: 14,
    x: center.x - 10, z: center.z + 2,
    essayId: null,
    accentColor: null,
    windowRows: 2,
    skin: 'community-left',
  }))

  // Right wing (essay building, with sage accent)
  g.add(createSlabBlock({ concreteColor,
    width: 5, height: 6, depth: 14,
    x: center.x + 10, z: center.z + 2,
    essayId: essayIds[1],
    accentColor: COLORS.sage,
    windowRows: 3,
    skin: 'community-right',
  }))

  // Courtyard ground (lighter concrete)
  addPath(g, center.x, center.z + 2, 18, 12)

  // Trees along the opening and sides + life details
  addEstateTrees(g, center, 8, rng, 1)
  addEstateLife(g, center, rng)

  return g
}

// ── ECONOMY: L-shape blocks ─────────────────────────────

function buildLShape(center, essayIds, concreteColor) {
  const g = new THREE.Group()
  const rng = makeRng(303)
  addEstateGround(g, center, 2)

  // Horizontal wing
  g.add(createSlabBlock({ concreteColor,
    width: 22, height: 4, depth: 6,
    x: center.x + 2, z: center.z - 3,
    essayId: essayIds[0],
    accentColor: null,
    windowRows: 2,
    skin: 'economy-long',
  }))

  // Vertical wing (perpendicular, with terracotta)
  g.add(createSlabBlock({ concreteColor,
    width: 6, height: 7, depth: 16,
    x: center.x - 8, z: center.z + 5,
    essayId: essayIds[1],
    accentColor: COLORS.terracotta,
    windowRows: 3,
    skin: 'economy-wing',
  }))

  // Corner junction — small connecting block
  g.add(createSlabBlock({ concreteColor,
    width: 6, height: 5, depth: 6,
    x: center.x - 8, z: center.z - 3,
    essayId: null,
    accentColor: COLORS.concreteDark,
    windowRows: 2,
    skin: 'economy-corner',
  }))

  addPath(g, center.x + 2, center.z + 5, 10, 8)
  addEstateTrees(g, center, 8, rng, 2)
  addEstateLife(g, center, rng)

  return g
}

// ── TIME: Tower cluster ─────────────────────────────────

function buildTowerCluster(center, essayIds, concreteColor) {
  const g = new THREE.Group()
  const rng = makeRng(404)
  addEstateGround(g, center, 3)

  // Tall tower
  g.add(createSlabBlock({ concreteColor,
    width: 8, height: 18, depth: 8,
    x: center.x - 2, z: center.z - 2,
    essayId: essayIds[0],
    accentColor: null,
    windowRows: 6,
    skin: 'time-tower',
  }))

  // Low podium block wrapping the base
  g.add(createSlabBlock({ concreteColor,
    width: 16, height: 4, depth: 10,
    x: center.x + 2, z: center.z + 6,
    essayId: essayIds[1],
    accentColor: COLORS.sage,
    windowRows: 2,
    skin: 'time-podium',
  }))

  // Walkway bridge (raised slab connecting tower to podium)
  const bridgeGeo = new THREE.BoxGeometry(4, 0.4, 8)
  const bridge = new THREE.Mesh(bridgeGeo, getMaterial(COLORS.concreteDark))
  bridge.position.set(center.x - 2, 4.2, center.z + 2)
  bridge.castShadow = true
  g.add(bridge)
  skinBox(bridge, 'time-bridge', { py: 'surface', px: 'parapet', nx: 'parapet', pz: 'parapet', nz: 'parapet' })

  // Bridge supports
  for (const offset of [-2.5, 2.5]) {
    const pillarGeo = new THREE.BoxGeometry(0.5, 4, 0.5)
    const pillar = new THREE.Mesh(pillarGeo, getMaterial(COLORS.concreteDark))
    pillar.position.set(center.x - 2, 2, center.z + 2 + offset)
    pillar.castShadow = true
    g.add(pillar)
  }

  addPath(g, center.x + 4, center.z - 2, 8, 6)
  addEstateTrees(g, center, 10, rng, 3)
  addEstateLife(g, center, rng)

  return g
}

// ── MEMORY: Terraced steps ──────────────────────────────

function buildTerraced(center, essayIds, concreteColor) {
  const g = new THREE.Group()
  const rng = makeRng(505)
  addEstateGround(g, center, 4)

  // Three cascading blocks, each lower and closer to center
  g.add(createSlabBlock({ concreteColor,
    width: 18, height: 7, depth: 5,
    x: center.x, z: center.z - 6,
    essayId: essayIds[0],
    accentColor: null,
    windowRows: 3,
    skin: 'memory-top',
  }))

  const midSlab = createSlabBlock({ concreteColor,
    width: 16, height: 5, depth: 5,
    x: center.x + 1, z: center.z,
    essayId: null,
    accentColor: COLORS.concreteDark,
    windowRows: 2,
    skin: 'memory-mid',
  })
  midSlab.rotation.y = 0.04  // slight rotation for spatial tension
  g.add(midSlab)

  g.add(createSlabBlock({ concreteColor,
    width: 14, height: 3.5, depth: 5,
    x: center.x + 2, z: center.z + 6,
    essayId: essayIds[1],
    accentColor: COLORS.terracotta,
    windowRows: 1,
    skin: 'memory-low',
  }))

  // Connecting stairs between levels (decorative)
  for (let step = 0; step < 4; step++) {
    const stepGeo = new THREE.BoxGeometry(3, 0.3, 1.2)
    const stepMesh = new THREE.Mesh(stepGeo, getMaterial(COLORS.concreteLight))
    stepMesh.position.set(
      center.x - 5,
      0.15 + step * 0.5,
      center.z - 4 + step * 2.5
    )
    stepMesh.castShadow = true
    g.add(stepMesh)
  }

  addPath(g, center.x + 6, center.z, 6, 16)
  addEstateTrees(g, center, 8, rng, 4)
  addEstateLife(g, center, rng)

  return g
}

// ── Shared building primitives ──────────────────────────

function createSlabBlock({ concreteColor, width, height, depth, x, z, essayId, accentColor, windowRows, skin }) {
  const building = new THREE.Group()
  // An archive skin's photos already show windows, panels and lights, so the
  // painted-on versions of those are left off; the 3D form stays.
  const painted = !skin
  const parts = {}
  building.position.set(x, 0, z)

  // Main body (uses estate-specific concrete tint)
  const bodyGeo = new THREE.BoxGeometry(width, height, depth)
  const body = new THREE.Mesh(bodyGeo, getMaterial(concreteColor || COLORS.concrete))
  body.position.y = height / 2
  body.castShadow = true
  body.receiveShadow = true
  body.userData.constructionPhase = 2
  building.add(body)
  parts.body = body

  // Roof slab (overhang)
  const roofGeo = new THREE.BoxGeometry(width + 0.8, 0.35, depth + 0.8)
  const roof = new THREE.Mesh(roofGeo, getMaterial(COLORS.concreteDark))
  roof.position.y = height + 0.175
  roof.castShadow = true
  roof.userData.constructionPhase = 3
  building.add(roof)
  parts.roof = roof

  // ── Window strips ─────────────────────────────────────
  for (let row = 0; painted && row < windowRows; row++) {
    const wy = 1.5 + row * (height - 1.5) / windowRows
    const windowGeo = new THREE.BoxGeometry(width - 1.5, 0.5, 0.15)
    const windowMat = getMaterial(COLORS.windowGlass)

    const wFront = new THREE.Mesh(windowGeo, windowMat)
    wFront.position.set(0, wy, depth / 2 + 0.08)
    wFront.userData.constructionPhase = 3
    building.add(wFront)

    const wBack = new THREE.Mesh(windowGeo, windowMat)
    wBack.position.set(0, wy, -depth / 2 - 0.08)
    wBack.userData.constructionPhase = 3
    building.add(wBack)
  }

  // ── Balcony slabs (front face, every other floor) ─────
  const floorHeight = (height - 1) / Math.max(windowRows, 1)
  if (width > 8) {
    const balconyCount = Math.floor(width / 5)
    for (let row = 0; row < windowRows; row += 2) {
      const by = 1.5 + row * (height - 1.5) / windowRows - 0.1
      for (let b = 0; b < balconyCount; b++) {
        const bx = -width / 2 + 2.5 + b * (width / balconyCount)
        // Balcony slab
        const slabGeo = new THREE.BoxGeometry(2.2, 0.15, 1.2)
        const slab = new THREE.Mesh(slabGeo, getMaterial(COLORS.concreteLight))
        slab.position.set(bx, by, depth / 2 + 0.6)
        slab.castShadow = true
        slab.userData.constructionPhase = 4
        building.add(slab)
        // Balcony railing (thin strip)
        const railGeo = new THREE.BoxGeometry(2.2, 0.6, 0.08)
        const rail = new THREE.Mesh(railGeo, getMaterial(COLORS.concreteDark))
        rail.position.set(bx, by + 0.35, depth / 2 + 1.15)
        rail.userData.constructionPhase = 4
        building.add(rail)
      }
    }
  }

  // ── Deck-access walkway (back face, continuous) ───────
  if (height > 4 && width > 10) {
    const walkwayY = Math.min(height * 0.6, 4)
    const walkGeo = new THREE.BoxGeometry(width + 1, 0.2, 1.5)
    const walk = new THREE.Mesh(walkGeo, getMaterial(COLORS.concreteLight))
    walk.position.set(0, walkwayY, -depth / 2 - 0.75)
    walk.castShadow = true
    walk.userData.constructionPhase = 4
    building.add(walk)
    parts.walk = walk
    // Walkway railing
    const walkRailGeo = new THREE.BoxGeometry(width + 1, 0.5, 0.06)
    const walkRail = new THREE.Mesh(walkRailGeo, getMaterial(COLORS.concreteDark))
    walkRail.position.set(0, walkwayY + 0.3, -depth / 2 - 1.45)
    walkRail.userData.constructionPhase = 4
    building.add(walkRail)
    parts.walkRail = walkRail
    // Support columns under walkway
    const colSpacing = Math.max(4, width / 4)
    for (let cx = -width / 2; cx <= width / 2; cx += colSpacing) {
      const colGeo = new THREE.BoxGeometry(0.3, walkwayY, 0.3)
      const col = new THREE.Mesh(colGeo, getMaterial(COLORS.concreteDark))
      col.position.set(cx, walkwayY / 2, -depth / 2 - 0.75)
      col.castShadow = true
      col.userData.constructionPhase = 4
      building.add(col)
    }
  }

  // ── External stairwell (on one side) ──────────────────
  if (height > 5) {
    const stairX = width / 2 + 0.8
    const stairDepth = Math.min(depth * 0.5, 3)
    // Stair tower
    const stairGeo = new THREE.BoxGeometry(1.6, height, stairDepth)
    const stair = new THREE.Mesh(stairGeo, getMaterial(COLORS.concreteDark))
    stair.position.set(stairX, height / 2, 0)
    stair.castShadow = true
    stair.userData.constructionPhase = 4
    building.add(stair)
    parts.stair = stair
    // Stair tower cap
    const stairCapGeo = new THREE.BoxGeometry(2, 0.25, stairDepth + 0.4)
    const stairCap = new THREE.Mesh(stairCapGeo, getMaterial(COLORS.concreteDark))
    stairCap.position.set(stairX, height + 0.125, 0)
    stairCap.userData.constructionPhase = 4
    building.add(stairCap)
  }

  // ── Panel lines / expansion joints (surface detail) ───
  const panelMat = getMaterial(COLORS.concreteDark)
  // Horizontal panel lines on front face
  const panelLineSpacing = Math.max(2, height / 3)
  for (let py = panelLineSpacing; painted && py < height; py += panelLineSpacing) {
    const lineGeo = new THREE.BoxGeometry(width, 0.04, 0.12)
    const line = new THREE.Mesh(lineGeo, panelMat)
    line.position.set(0, py, depth / 2 + 0.06)
    line.userData.constructionPhase = 5
    building.add(line)
  }
  // Vertical panel joints on front face
  const vjointSpacing = Math.max(3, width / 5)
  for (let px = -width / 2 + vjointSpacing; painted && px < width / 2; px += vjointSpacing) {
    const jointGeo = new THREE.BoxGeometry(0.04, height, 0.12)
    const joint = new THREE.Mesh(jointGeo, panelMat)
    joint.position.set(px, height / 2, depth / 2 + 0.06)
    joint.userData.constructionPhase = 5
    building.add(joint)
  }

  // ── Drainage pipe (one side) ──────────────────────────
  if (height > 4) {
    const pipeGeo = new THREE.CylinderGeometry(0.08, 0.08, height + 0.5, 4)
    const pipe = new THREE.Mesh(pipeGeo, getMaterial(COLORS.concreteDark))
    pipe.position.set(-width / 2 - 0.15, height / 2, depth / 2 - 0.5)
    pipe.userData.constructionPhase = 5
    building.add(pipe)
  }

  // ── Accent panel ──────────────────────────────────────
  if (painted && accentColor && accentColor !== COLORS.concreteDark) {
    const accentGeo = new THREE.BoxGeometry(width * 0.3, height - 0.5, 0.2)
    const accent = new THREE.Mesh(accentGeo, getMaterial(accentColor))
    accent.position.set(width * 0.25, height / 2, depth / 2 + 0.12)
    accent.userData.constructionPhase = 5
    building.add(accent)
  }

  // ── Entrance recess (essay buildings) ─────────────────
  if (essayId) {
    const entranceGeo = new THREE.BoxGeometry(2.5, 3.5, 1.2)
    const entrance = new THREE.Mesh(entranceGeo, getMaterial(COLORS.windowDark))
    entrance.position.set(0, 1.75, depth / 2 - 0.4)
    entrance.userData.constructionPhase = 3
    building.add(entrance)
    // Entrance canopy
    const canopyGeo = new THREE.BoxGeometry(3.5, 0.15, 1.8)
    const canopy = new THREE.Mesh(canopyGeo, getMaterial(COLORS.concreteDark))
    canopy.position.set(0, 3.6, depth / 2 + 0.2)
    canopy.castShadow = true
    canopy.userData.constructionPhase = 3
    building.add(canopy)

    // Warm entrance light — visible at distance as a discovery signal
    // Glowing panel inside the recess (pulsing)
    const glowGeo = new THREE.BoxGeometry(2.0, 2.8, 0.1)
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xFFD8A0,
      transparent: true,
      opacity: 0.5,
    })
    const glow = new THREE.Mesh(glowGeo, glowMat)
    glow.position.set(0, 1.6, depth / 2 - 0.9)
    glow.userData.phase = Math.abs(x * 3.7 + z * 2.1) % (Math.PI * 2)
    glow.userData.constructionPhase = 3
    building.add(glow)
    entranceGlows.push(glow)

    // Light spill on the ground in front of entrance
    const spillGeo = new THREE.PlaneGeometry(3.0, 2.5)
    const spillMat = new THREE.MeshBasicMaterial({
      color: 0xFFD8A0,
      transparent: true,
      opacity: 0.2,
    })
    const spill = new THREE.Mesh(spillGeo, spillMat)
    spill.rotation.x = -Math.PI / 2
    spill.position.set(0, 0.02, depth / 2 + 1.2)
    spill.userData.constructionPhase = 3
    building.add(spill)
  }

  // ── Base plinth ───────────────────────────────────────
  const plinthGeo = new THREE.BoxGeometry(width + 0.3, 0.3, depth + 0.3)
  const plinth = new THREE.Mesh(plinthGeo, getMaterial(COLORS.concreteDark))
  plinth.position.y = 0.15
  plinth.receiveShadow = true
  plinth.userData.constructionPhase = 1
  building.add(plinth)

  // ── Lit windows (warm glow, random selection) ─────────
  const litWindowMat = new THREE.MeshLambertMaterial({
    color: 0xFFE8A0,
    emissive: 0xFFD870,
    emissiveIntensity: 0.4,
    transparent: true,
    opacity: 0.85,
  })
  const litSeed = Math.abs(x * 1000 + z * 7) | 0
  let litRng = litSeed
  function litRand() {
    litRng = (litRng * 16807) % 2147483647
    return (litRng - 1) / 2147483646
  }
  for (let row = 0; row < windowRows; row++) {
    const wy = 1.5 + row * (height - 1.5) / windowRows
    const winCount = Math.floor(width / 3)
    for (let w = 0; w < winCount; w++) {
      if (litRand() > 0.35) continue // ~35% of windows lit
      const wx = -width / 2 + 1.5 + w * (width / winCount)
      const litGeo = new THREE.BoxGeometry(1.0, 0.4, 0.08)
      const lit = new THREE.Mesh(litGeo, litWindowMat)
      lit.position.set(wx, wy, depth / 2 + 0.14)
      lit.userData.constructionPhase = 6
      // Still drawn from the RNG when skinned, so the dish and washing line
      // below come out the same as before.
      if (painted) building.add(lit)
    }
  }

  // ── Satellite dish (on roof, larger buildings) ────────
  if (height > 4 && litRand() > 0.3) {
    const dishGeo = new THREE.CircleGeometry(0.35, 6)
    const dishMat = getMaterial(COLORS.concreteLight)
    const dish = new THREE.Mesh(dishGeo, dishMat)
    dish.position.set(width * 0.3, height + 0.5, depth * 0.2)
    dish.rotation.x = -0.6
    dish.rotation.y = 0.3
    dish.userData.constructionPhase = 6
    building.add(dish)
    // Dish arm
    const armGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.8, 4)
    const arm = new THREE.Mesh(armGeo, getMaterial(COLORS.concreteDark))
    arm.position.set(width * 0.3, height + 0.4, depth * 0.2)
    arm.rotation.z = 0.3
    arm.userData.constructionPhase = 6
    building.add(arm)
  }

  // ── Washing line (between balconies, if building is wide) ──
  if (width > 12 && windowRows >= 2) {
    const lineY = 1.5 + 1 * (height - 1.5) / windowRows + 0.6
    const lineMat = new THREE.LineBasicMaterial({ color: 0xCCBBAA })
    const lineStart = new THREE.Vector3(-width * 0.3, lineY, depth / 2 + 1.0)
    const lineEnd = new THREE.Vector3(width * 0.3, lineY, depth / 2 + 1.0)
    const lineGeo = new THREE.BufferGeometry().setFromPoints([lineStart, lineEnd])
    const washLine = new THREE.Line(lineGeo, lineMat)
    washLine.userData.constructionPhase = 6
    building.add(washLine)
    // Hanging items (small rectangles)
    for (let li = 0; li < 4; li++) {
      if (litRand() > 0.6) continue
      const lx = -width * 0.25 + li * (width * 0.5 / 4)
      const clothGeo = new THREE.PlaneGeometry(0.4, 0.3)
      const clothMat = new THREE.MeshLambertMaterial({
        color: litRand() > 0.5 ? 0xE8E0D0 : 0xC8B8A0,
        side: THREE.DoubleSide,
      })
      const cloth = new THREE.Mesh(clothGeo, clothMat)
      cloth.position.set(lx, lineY - 0.2, depth / 2 + 1.0)
      cloth.userData.constructionPhase = 6
      building.add(cloth)
    }
  }

  // ── LOD details (visible only when zoomed in) ────────
  // Door numbers on ground floor
  const doorCount = Math.max(1, Math.floor(width / 4))
  for (let d = 0; d < doorCount; d++) {
    const doorX = -width / 2 + 2 + d * ((width - 2) / doorCount)
    const numPlane = createTextPlane(`${d + 1}`, 0.4, 0.35, '#5A4A3A', '#D4C9A8')
    numPlane.position.set(doorX, 1.3, depth / 2 + 0.16)
    numPlane.visible = false
    numPlane.userData.constructionPhase = 7
    building.add(numPlane)
    lodMeshes.push(numPlane)
  }

  // Floor number markers (side face)
  for (let row = 0; row < windowRows; row++) {
    const fy = 1.5 + row * (height - 1.5) / windowRows
    const floorPlane = createTextPlane(`L${row}`, 0.35, 0.25, '#8A8278', '#BEB8AC')
    floorPlane.position.set(width / 2 + 0.16, fy, 0)
    floorPlane.rotation.y = Math.PI / 2
    floorPlane.visible = false
    floorPlane.userData.constructionPhase = 7
    building.add(floorPlane)
    lodMeshes.push(floorPlane)
  }

  // Essay title on facade (essay buildings only)
  if (essayId) {
    const titleLabel = essayId.replace(/-/g, ' ').replace(/\d+$/, '').trim().toUpperCase()
    const titlePlane = createTextPlane(titleLabel, 3.0, 0.4, '#C4785A', '#E8E0D0')
    titlePlane.position.set(0, 3.95, depth / 2 + 0.2)
    titlePlane.visible = false
    titlePlane.userData.constructionPhase = 7
    building.add(titlePlane)
    lodMeshes.push(titlePlane)

    // Lintel inscription above entrance
    const lintelPlane = createTextPlane('EST. MMXXVI', 2.0, 0.25, '#6A6258', '#C8BCA8')
    lintelPlane.position.set(0, 3.55, depth / 2 + 0.22)
    lintelPlane.visible = false
    lintelPlane.userData.constructionPhase = 7
    building.add(lintelPlane)
    lodMeshes.push(lintelPlane)
  }

  if (skin) addArchiveSkin(skin, parts)

  // Mark clickable if it has an essay
  if (essayId) {
    Object.assign(building.userData, { essayId, clickable: true, type: 'canonical' })
    building.traverse((child) => {
      if (child.isMesh || child.isLine) {
        Object.assign(child.userData, { essayId, clickable: true, type: 'canonical' })
      }
    })
  }

  return building
}

function createKiosk(x, z, essayId) {
  const group = new THREE.Group()
  group.position.set(x, 0, z)

  const postGeo = new THREE.BoxGeometry(0.3, 2.2, 0.3)
  const post = new THREE.Mesh(postGeo, getMaterial(COLORS.concreteDark))
  post.position.y = 1.1
  post.castShadow = true
  group.add(post)

  const boardGeo = new THREE.BoxGeometry(2, 1.6, 0.15)
  const board = new THREE.Mesh(boardGeo, getMaterial(COLORS.mutedYellow))
  board.position.set(0, 2.0, 0.15)
  board.castShadow = true
  group.add(board)

  const capGeo = new THREE.BoxGeometry(2.3, 0.12, 0.6)
  const cap = new THREE.Mesh(capGeo, getMaterial(COLORS.concreteDark))
  cap.position.set(0, 2.85, 0.1)
  group.add(cap)

  // Warm light on the board face (like the entrance light)
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xFFD8A0,
    transparent: true,
    opacity: 0.4,
  })
  const glowGeo = new THREE.BoxGeometry(1.6, 1.2, 0.08)
  const glow = new THREE.Mesh(glowGeo, glowMat)
  glow.position.set(0, 2.0, 0.3)
  group.add(glow)

  group.userData = { essayId, clickable: true, type: 'user' }
  group.traverse((child) => {
    if (child.isMesh) {
      child.userData = { essayId, clickable: true, type: 'user' }
    }
  })

  // ── Build-up animation: scale from 0 to 1 ──────────
  group.scale.set(0, 0, 0)
  const startTime = performance.now()
  const GROW_MS = 800
  const animTick = (now) => {
    const t = Math.min(1, (now - startTime) / GROW_MS)
    // Overshoot ease: goes slightly past 1.0 then settles
    const ease = t < 1 ? 1 - Math.pow(1 - t, 3) * (1 - t * 0.3) : 1
    const s = Math.min(ease, 1.05)
    group.scale.set(s, s, s)
    if (t >= 1) {
      group.scale.set(1, 1, 1)
      // Remove tick after animation done
      const idx = kioskAnimTicks.indexOf(animTick)
      if (idx !== -1) kioskAnimTicks.splice(idx, 1)
    }
  }
  kioskAnimTicks.push(animTick)

  return group
}

function addPath(group, x, z, w, h) {
  const geo = new THREE.PlaneGeometry(w, h)
  const mesh = new THREE.Mesh(geo, getMaterial(COLORS.concreteDark))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(x, 0.015, z)
  mesh.receiveShadow = true
  mesh.userData.constructionPhase = 1
  group.add(mesh)

  // Grid paving lines
  const gridMat = new THREE.LineBasicMaterial({
    color: COLORS.groundLines,
    transparent: true,
    opacity: 0.3,
  })
  const step = 1.5
  for (let gx = -w / 2; gx <= w / 2; gx += step) {
    const pts = [
      new THREE.Vector3(x + gx, 0.018, z - h / 2),
      new THREE.Vector3(x + gx, 0.018, z + h / 2),
    ]
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gridMat))
  }
  for (let gz = -h / 2; gz <= h / 2; gz += step) {
    const pts = [
      new THREE.Vector3(x - w / 2, 0.018, z + gz),
      new THREE.Vector3(x + w / 2, 0.018, z + gz),
    ]
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gridMat))
  }
}

// ── Estate life details (bicycles, noticeboards) ────────

function addEstateLife(group, center, rng) {
  // Bicycle rack with bikes
  const rackCount = 2
  for (let r = 0; r < rackCount; r++) {
    const angle = rng() * Math.PI * 2
    const dist = 5 + rng() * 6
    const rx = center.x + Math.cos(angle) * dist
    const rz = center.z + Math.sin(angle) * dist
    group.add(createBicycleRack(rx, rz, angle))
  }

  // Communal noticeboard
  const nbAngle = rng() * Math.PI * 2
  const nbDist = 4 + rng() * 5
  group.add(createNoticeboard(
    center.x + Math.cos(nbAngle) * nbDist,
    center.z + Math.sin(nbAngle) * nbDist,
    nbAngle
  ))
}

function createBicycleRack(x, z, rotation) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = rotation

  // Rack bar
  const barGeo = new THREE.BoxGeometry(2.0, 0.06, 0.06)
  const bar = new THREE.Mesh(barGeo, getMaterial(COLORS.concreteDark))
  bar.position.y = 0.5
  g.add(bar)

  // Rack legs
  for (const lx of [-0.8, 0, 0.8]) {
    const legGeo = new THREE.BoxGeometry(0.06, 0.5, 0.06)
    const leg = new THREE.Mesh(legGeo, getMaterial(COLORS.concreteDark))
    leg.position.set(lx, 0.25, 0)
    g.add(leg)
  }

  // 2-3 parked bicycles (simplified: wheel circles + frame line)
  for (let i = 0; i < 3; i++) {
    const bx = -0.7 + i * 0.7
    const bike = new THREE.Group()
    bike.position.set(bx, 0, 0.15)
    bike.rotation.y = (Math.random() - 0.5) * 0.3

    // Two wheels (thin torus-like rings via edges of a circle)
    for (const wx of [-0.2, 0.2]) {
      const wheelGeo = new THREE.RingGeometry(0.22, 0.25, 8)
      const wheel = new THREE.Mesh(wheelGeo, getMaterial(COLORS.concreteDark))
      wheel.position.set(wx, 0.25, 0)
      bike.add(wheel)
    }

    // Frame (simple triangle line)
    const frameMat = new THREE.LineBasicMaterial({ color: 0x6A6258 })
    const framePts = [
      new THREE.Vector3(-0.2, 0.25, 0),
      new THREE.Vector3(0, 0.5, 0),
      new THREE.Vector3(0.2, 0.25, 0),
    ]
    bike.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(framePts),
      frameMat
    ))

    g.add(bike)
  }

  return g
}

function createNoticeboard(x, z, rotation) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = rotation

  // Two posts
  for (const px of [-0.6, 0.6]) {
    const postGeo = new THREE.BoxGeometry(0.1, 1.8, 0.1)
    const post = new THREE.Mesh(postGeo, getMaterial(COLORS.concreteDark))
    post.position.set(px, 0.9, 0)
    post.castShadow = true
    g.add(post)
  }

  // Board
  const boardGeo = new THREE.BoxGeometry(1.4, 1.0, 0.08)
  const board = new THREE.Mesh(boardGeo, getMaterial(COLORS.concreteLight))
  board.position.set(0, 1.3, 0.05)
  g.add(board)

  // Pinned notices (small colored rectangles)
  const colors = [0xE8D8B8, 0xD8C8A8, 0xC8E0D0, 0xE0D0C0]
  for (let i = 0; i < 4; i++) {
    const nx = -0.4 + (i % 2) * 0.5
    const ny = 1.1 + Math.floor(i / 2) * 0.4
    const noteGeo = new THREE.PlaneGeometry(0.3, 0.25)
    const noteMat = new THREE.MeshLambertMaterial({ color: colors[i] })
    const note = new THREE.Mesh(noteGeo, noteMat)
    note.position.set(nx, ny, 0.1)
    g.add(note)
  }

  // Header text
  const headerGeo = new THREE.BoxGeometry(1.2, 0.15, 0.02)
  const header = new THREE.Mesh(headerGeo, getMaterial(COLORS.concreteDark))
  header.position.set(0, 1.75, 0.06)
  g.add(header)

  return g
}

// Estate-specific preferred species
const ESTATE_SPECIES = {
  0: 'round',    // Planning — standard round trees
  1: 'round',    // Community — round (social, familiar)
  2: 'conical',  // Economy — conical (structured, efficient)
  3: 'conical',  // Time — conical (evergreen, enduring)
  4: 'birch',    // Memory — birch (delicate, elegiac)
}

function addEstateTrees(group, center, count, rng, estateIndex) {
  const preferred = ESTATE_SPECIES[estateIndex] || 'round'
  const spread = 18

  // ── Row planting (avenue of trees along one axis) ─────
  const rowCount = 4
  const rowSpacing = 4
  const rowStartX = center.x - (rowCount - 1) * rowSpacing / 2
  const rowZ = center.z + 14 // along the southern edge of the estate
  for (let i = 0; i < rowCount; i++) {
    const tx = rowStartX + i * rowSpacing
    const tree = createTree(tx, rowZ, preferred)
    const s = 0.85 + rng() * 0.15
    tree.scale.set(s, s, s)
    tree.castShadow = true
    group.add(tree)
    allEstateTrees.push(tree)
  }

  // ── Courtyard garden (cluster near building center) ───
  const gardenCount = 3
  for (let i = 0; i < gardenCount; i++) {
    const angle = (i / gardenCount) * Math.PI * 2 + rng() * 0.5
    const dist = 3 + rng() * 2
    const tx = center.x + Math.cos(angle) * dist
    const tz = center.z + Math.sin(angle) * dist
    // Mix species in courtyard
    const variants = ['round', 'birch', 'bush', preferred]
    const variant = variants[Math.floor(rng() * variants.length)]
    const tree = createTree(tx, tz, variant)
    const s = 0.6 + rng() * 0.3
    tree.scale.set(s, s, s)
    tree.castShadow = true
    group.add(tree)
    allEstateTrees.push(tree)
  }

  // ── Scattered trees (reduced count, using preferred species) ──
  const scatterCount = Math.max(0, count - rowCount - gardenCount)
  for (let i = 0; i < scatterCount; i++) {
    const angle = rng() * Math.PI * 2
    const dist = 8 + rng() * spread
    const tx = center.x + Math.cos(angle) * dist
    const tz = center.z + Math.sin(angle) * dist
    // 70% preferred species, 30% random
    const variant = rng() < 0.7 ? preferred : (rng() < 0.5 ? 'round' : 'conical')
    const tree = createTree(tx, tz, variant)
    const s = 0.7 + rng() * 0.4
    tree.scale.set(s, s, s)
    tree.castShadow = true
    group.add(tree)
    allEstateTrees.push(tree)
  }
}

function createTextPlane(text, w, h, textColor, bgColor) {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 32
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = bgColor
  ctx.fillRect(0, 0, 128, 32)
  ctx.font = 'bold 16px Georgia, serif'
  ctx.fillStyle = textColor
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 64, 16)

  const texture = new THREE.CanvasTexture(canvas)
  texture.minFilter = THREE.LinearFilter

  const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true })
  const geo = new THREE.PlaneGeometry(w, h)
  return new THREE.Mesh(geo, mat)
}

function createEstateLabel(name) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const ctx = canvas.getContext('2d')

  ctx.font = '22px Georgia, serif'
  ctx.fillStyle = '#8A8278'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(name.toUpperCase(), 128, 32)

  const texture = new THREE.CanvasTexture(canvas)
  texture.minFilter = THREE.LinearFilter

  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  })
  const geo = new THREE.PlaneGeometry(10, 2.5)
  const mesh = new THREE.Mesh(geo, mat)
  mesh.rotation.x = -Math.PI / 2
  return mesh
}
