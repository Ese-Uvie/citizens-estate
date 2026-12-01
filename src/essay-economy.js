import * as THREE from 'three'
import { onTick } from './scene.js'

// ═════════════════════════════════════════════════════════════
//  ECONOMY ESTATE — CYBERNETIC ARCHITECTURAL MODEL
//  Two axes: Investment (1-4) × Technocratic Control (1-4)
//  All effects are structural geometry, not just material overlays.
// ═════════════════════════════════════════════════════════════

const TRANS_MS = 50_000 // ~50s transitions
const MORPH_MS = 1000    // 1s wireframe ghost on slider change
const FIG_OP = 0.35
const FIG_COL = 0x808080

// ── module state ────────────────────────────────────────────
let active = false, grp = null, econStart = 0
const added = []
const matEntries = [] // { mesh, original, cloned }

let investT = 0.33, controlT = 0.33
let investFrom = 0.33, investTo = 0.33, investStart = 0, investDone = true
let controlFrom = 0.33, controlTo = 0.33, controlStart = 0, controlDone = true

// Morph transition state
let morphStart = 0, morphActive = false
const morphMats = [] // materials to morph (wireframe → solid)

function levelToT(level) { return (level - 1) / 3 }

// ── overlay refs (Investment) ───────────────────────────────
let stainMats = [], crackMats = [], groundCrackMats = []
let infillVoids = []     // { mesh, mat } — dark voids at Neglect
let puddleMats = []      // reflective ground planes
let patchPlates = []     // { mesh, mat } — repair plates at Maintenance
let liftShaft = null     // group — external lift at Renewal
let liftShaftMats = []
let canopyExt = null     // mesh — canopy extrusion at Renewal
let canopyExtMat = null
let cladding3D = []      // { mesh, mat } — extruded boxes at Surge
let rooftopBox = null    // group — mechanical unit at Surge
let rooftopBoxMats = []
let groundTiles = null   // group — patterned tiles at Surge
let groundTileMats = []
let ledStrips = []       // { mesh, mat } — under-balcony LEDs
let signageMat = null

// ── overlay refs (Control) ──────────────────────────────────
let bpGroup = null, bpMats = []
let bpFlashStart = 0, bpFlashing = false

// ── existing mesh refs ──────────────────────────────────────
let litWindows = []      // { mesh, baseOp, origX, origY, origZ }
let entranceGlows = []   // { mesh, baseOp }
let dishMeshes = []      // { mesh, wasVisible }
let railMeshes = []      // { mesh }
let balconySlabs = []    // { mesh, origRotX }
let estateTrees = []     // { obj, origX, origZ }
let stairGlows = []      // { mesh, baseOp }

// ── figures ─────────────────────────────────────────────────
let figures = [], figureSchedule = []

// ── seeded RNG ──────────────────────────────────────────────
function makeRng(seed) {
  let s = seed
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
}

// ── helpers ─────────────────────────────────────────────────
function track(obj) { grp.add(obj); added.push(obj); return obj }

function cleanObj(o) {
  if (o.parent) o.parent.remove(o)
  const fn = (c) => {
    if (c.geometry) c.geometry.dispose()
    if (c.material) {
      if (c.material.map) c.material.map.dispose()
      c.material.dispose()
    }
  }
  if (o.traverse) o.traverse(fn); else fn(o)
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function mkMat(color, opts = {}) {
  return new THREE.MeshLambertMaterial({
    color, transparent: true, opacity: 0, ...opts,
  })
}

function mkBasicMat(color, opts = {}) {
  return new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0, side: THREE.DoubleSide, ...opts,
  })
}

function resetState() {
  stainMats = []; crackMats = []; groundCrackMats = []
  infillVoids = []; puddleMats = []; patchPlates = []
  liftShaft = null; liftShaftMats = []
  canopyExt = null; canopyExtMat = null
  cladding3D = []; rooftopBox = null; rooftopBoxMats = []
  groundTiles = null; groundTileMats = []; ledStrips = []
  signageMat = null
  bpGroup = null; bpMats = []; bpFlashStart = 0; bpFlashing = false
  litWindows = []; entranceGlows = []; dishMeshes = []; railMeshes = []
  balconySlabs = []; estateTrees = []; stairGlows = []
  figures = []; figureSchedule = []
  morphMats.length = 0; morphActive = false
  matEntries.length = 0
}

// ═════════════════════════════════════════════════════════════
//  MESH CATEGORISATION
// ═════════════════════════════════════════════════════════════

// Economy L-shape local coordinates:
// Horizontal wing: x=2, z=-3, 22w×4h×6d (front face at z=0)
// Vertical wing:   x=-8, z=5, 6w×7h×16d (front face at z=13)
// Corner junction:  x=-8, z=-3, 6w×5h×6d

function categoriseMeshes() {
  grp.traverse((c) => {
    // Trees
    if (c.userData.isTree) {
      estateTrees.push({ obj: c, origX: c.position.x, origZ: c.position.z })
      return
    }

    if (!c.isMesh) return
    const phase = c.userData.constructionPhase
    const params = c.geometry?.parameters

    // Balcony railings: phase 4, thin depth ≤ 0.1, short height
    if (phase === 4 && params && params.depth <= 0.1 && params.height < 1) {
      const original = c.material
      c.material = original.clone()
      matEntries.push({ mesh: c, original, cloned: true })
      railMeshes.push({ mesh: c })
    }

    // Balcony slabs: phase 4, wider, flat (height ~0.15)
    if (phase === 4 && params && params.height <= 0.2 && params.width > 1.5) {
      balconySlabs.push({ mesh: c, origRotX: c.rotation.x })
    }

    // Lit windows: phase 6 with emissive
    if (phase === 6 && c.material?.emissive) {
      const hex = c.material.emissive.getHex()
      if (hex === 0xFFD870 || hex === 0xFFE870) {
        const original = c.material
        c.material = original.clone()
        matEntries.push({ mesh: c, original, cloned: true })
        litWindows.push({
          mesh: c, baseOp: c.material.opacity,
          origX: c.position.x, origY: c.position.y, origZ: c.position.z,
        })
      }
    }

    // Entrance glows: color 0xFFD8A0
    if (c.material?.color && c.material.color.getHex() === 0xFFD8A0 && phase === 3) {
      const original = c.material
      c.material = original.clone()
      matEntries.push({ mesh: c, original, cloned: true })
      entranceGlows.push({ mesh: c, baseOp: c.material.opacity })
    }

    // Stairwell glows (phase 3, warm glow inside stairwell)
    if (c.material?.color && c.material.color.getHex() === 0xFFD8A0 && phase !== 3) {
      stairGlows.push({ mesh: c, baseOp: c.material.opacity })
    }

    // Satellite dishes: phase 6, circle-like
    if (phase === 6 && params?.radius !== undefined && params.radius < 0.5) {
      dishMeshes.push({ mesh: c, wasVisible: c.visible })
    }
  })
}

// ═════════════════════════════════════════════════════════════
//  INVESTMENT GEOMETRY BUILDERS
// ═════════════════════════════════════════════════════════════

function buildStains(rng) {
  const positions = [
    [6, 2.5, 0.06], [-2, 1.5, 0.06], [-8.2, 3, 13.06],
    [-4, 3.5, 0.06], [10, 1, 0.06],
  ]
  for (const p of positions) {
    const mat = mkBasicMat(0x8A6A40)
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(0.8 + rng() * 0.6, 0.5 + rng() * 0.4), mat
    )
    m.position.set(p[0], p[1], p[2])
    track(m); stainMats.push(mat)
  }
}

function buildCracks(rng) {
  const defs = [
    { x: 4, y: 3.5, z: 0.06, dx: 0.3, dy: -1, n: 5 },
    { x: -6, y: 2, z: 0.06, dx: -0.4, dy: -0.8, n: 4 },
    { x: -7, y: 5, z: 13.06, dx: 0.3, dy: -1, n: 6 },
    { x: 8, y: 1, z: 0.06, dx: 0.5, dy: 0.8, n: 4 },
  ]
  for (const d of defs) {
    const pts = [new THREE.Vector3(d.x, d.y, d.z)]
    let cx = d.x, cy = d.y
    for (let i = 0; i < d.n; i++) {
      cx += d.dx * (0.2 + rng() * 0.4)
      cy += d.dy * (0.2 + rng() * 0.3)
      pts.push(new THREE.Vector3(cx, Math.max(0, cy), d.z))
    }
    const mat = new THREE.LineBasicMaterial({ color: 0x4A4A50, transparent: true, opacity: 0 })
    track(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat))
    crackMats.push(mat)
  }
}

function buildGroundCracks(rng) {
  const defs = [
    { x: 0, z: -2, dx: 1, dz: 0.3, n: 5 },
    { x: 5, z: 3, dx: -0.2, dz: 1, n: 4 },
    { x: -6, z: -1, dx: 0.8, dz: -0.5, n: 4 },
  ]
  for (const d of defs) {
    const pts = [new THREE.Vector3(d.x, 0.02, d.z)]
    let cx = d.x, cz = d.z
    for (let i = 0; i < d.n; i++) {
      cx += d.dx * (0.3 + rng() * 0.5)
      cz += d.dz * (0.3 + rng() * 0.5)
      pts.push(new THREE.Vector3(cx, 0.02, cz))
    }
    const mat = new THREE.LineBasicMaterial({ color: 0x5A5A50, transparent: true, opacity: 0 })
    track(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat))
    groundCrackMats.push(mat)
  }
}

function buildInfillVoids() {
  // Missing facade panels — dark voids at Neglect
  const voids = [
    { x: 7, y: 2.5, z: 0.04, w: 1.5, h: 1.2 },
    { x: -3, y: 1.2, z: 0.04, w: 1.2, h: 1.0 },
  ]
  for (const v of voids) {
    const mat = mkMat(0x2A2828)
    const m = new THREE.Mesh(new THREE.BoxGeometry(v.w, v.h, 0.25), mat)
    m.position.set(v.x, v.y, v.z)
    track(m); infillVoids.push({ mesh: m, mat })
  }
}

function buildPuddles() {
  // Ground puddle reflections at Neglect
  const positions = [[3, 0.015, -3], [-4, 0.015, 1], [8, 0.015, -1]]
  for (const p of positions) {
    const mat = mkBasicMat(0x6A7A8A, { opacity: 0 })
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.6, 8), mat)
    m.rotation.x = -Math.PI / 2
    m.position.set(p[0], p[1], p[2])
    track(m); puddleMats.push(mat)
  }
}

function buildPatchPlates() {
  // Repair plates — small concrete patches at Maintenance
  const plates = [
    { x: 5, y: 2, z: 0.08, w: 0.8, h: 0.6 },
    { x: -1, y: 3, z: 0.08, w: 1.0, h: 0.5 },
    { x: 9, y: 1.5, z: 0.08, w: 0.7, h: 0.8 },
    { x: -7.5, y: 4, z: 13.08, w: 0.9, h: 0.6 },
  ]
  for (const p of plates) {
    const mat = mkMat(0xB0A898) // slightly lighter concrete
    const m = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, 0.12), mat)
    m.position.set(p.x, p.y, p.z)
    track(m); patchPlates.push({ mesh: m, mat })
  }
}

function buildLiftShaft() {
  // External lift shaft on vertical wing side — appears at Renewal
  const g = new THREE.Group()
  liftShaftMats = []

  // Main shaft
  const shaftMat = mkMat(0x8A8A90)
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.8, 7, 1.5), shaftMat)
  shaft.position.set(-11.2, 3.5, 5)
  shaft.castShadow = true
  g.add(shaft); liftShaftMats.push(shaftMat)

  // Frame rails
  const frameMat = mkMat(0x6A6A70)
  for (const dz of [-0.65, 0.65]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 7.5, 0.12), frameMat)
    rail.position.set(-11.2, 3.75, 5 + dz)
    g.add(rail)
  }
  liftShaftMats.push(frameMat)

  // Glass panels
  const glassMat = mkBasicMat(0x8A9AA8, { opacity: 0 })
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 6.5), glassMat)
  glass.position.set(-11.2, 3.5, 5 + 0.76)
  g.add(glass); liftShaftMats.push(glassMat)

  liftShaft = track(g)
}

function buildCanopyExtrusion() {
  // Extended entrance canopy — appears at Renewal
  canopyExtMat = mkMat(0x8A8278)
  canopyExt = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 0.15, 1.2), canopyExtMat
  )
  // Position in front of horizontal wing entrance
  canopyExt.position.set(2, 3.6, 1.5)
  canopyExt.castShadow = true
  track(canopyExt)
}

function buildCladding3D() {
  // Extruded facade cladding panels — appear at Capital Surge
  // Real 3D boxes, not flat planes
  const panels = [
    { x: -2, y: 2, z: 0.2, w: 5, h: 3.5, d: 0.25 },
    { x: 5, y: 2, z: 0.2, w: 6, h: 3.5, d: 0.25 },
    { x: 11, y: 2, z: 0.2, w: 4, h: 3.5, d: 0.25 },
    { x: -7.8, y: 3.5, z: 13.2, w: 4, h: 6, d: 0.25 },
  ]
  for (const p of panels) {
    const mat = mkMat(0xB8C0C8)
    const m = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, p.d), mat)
    m.position.set(p.x, p.y, p.z)
    m.castShadow = true
    track(m); cladding3D.push({ mesh: m, mat })
  }
}

function buildRooftopBox() {
  // Mechanical rooftop unit — appears at Capital Surge
  const g = new THREE.Group()
  rooftopBoxMats = []

  const baseMat = mkMat(0x7A7A80)
  const base = new THREE.Mesh(new THREE.BoxGeometry(3, 1.5, 2), baseMat)
  base.position.set(4, 5.5, -3)
  base.castShadow = true
  g.add(base); rooftopBoxMats.push(baseMat)

  // Vent grille
  const ventMat = mkMat(0x5A5A60)
  const vent = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.8, 0.08), ventMat)
  vent.position.set(4, 5.5, -2)
  g.add(vent); rooftopBoxMats.push(ventMat)

  // Railing around unit
  const railMat = mkMat(0x8A8A88)
  const rail = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.5, 0.06), railMat)
  rail.position.set(4, 6.55, -2)
  g.add(rail); rooftopBoxMats.push(railMat)

  rooftopBox = track(g)
}

function buildGroundTiles() {
  // Patterned civic plaza tiles — appear at Capital Surge
  const g = new THREE.Group()
  groundTileMats = []
  const tileMat = mkMat(0x9A9490)
  const accentMat = mkMat(0xA8A098)

  // Grid of small raised tiles
  for (let x = -6; x <= 12; x += 1.2) {
    for (let z = -5; z <= 1; z += 1.2) {
      const isAccent = (Math.floor(x) + Math.floor(z)) % 3 === 0
      const mat = isAccent ? accentMat : tileMat
      const tile = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 1.0), mat)
      tile.position.set(x, 0.03, z)
      tile.receiveShadow = true
      g.add(tile)
    }
  }
  groundTileMats.push(tileMat, accentMat)
  groundTiles = track(g)
}

function buildLedStrips() {
  // Under-balcony LED strips — appear at Capital Surge
  // Positioned under existing balconies on horizontal wing front
  const positions = [
    { x: -2, y: 1.9, z: 0.5, w: 2.0 },
    { x: 3, y: 1.9, z: 0.5, w: 2.0 },
    { x: 8, y: 1.9, z: 0.5, w: 2.0 },
    { x: -2, y: 3.7, z: 0.5, w: 2.0 },
    { x: 3, y: 3.7, z: 0.5, w: 2.0 },
    { x: 8, y: 3.7, z: 0.5, w: 2.0 },
  ]
  for (const p of positions) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xFFE8C0, transparent: true, opacity: 0, side: THREE.DoubleSide,
    })
    const m = new THREE.Mesh(new THREE.BoxGeometry(p.w, 0.06, 0.06), mat)
    m.position.set(p.x, p.y, p.z)
    track(m); ledStrips.push({ mesh: m, mat })
  }
}

function buildSignage() {
  const canvas = document.createElement('canvas')
  canvas.width = 128; canvas.height = 32
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#B8C0C8'
  ctx.fillRect(0, 0, 128, 32)
  ctx.font = 'bold 14px sans-serif'
  ctx.fillStyle = '#3A3A40'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('ESTATE RENEWAL', 64, 16)
  const tex = new THREE.CanvasTexture(canvas)
  tex.minFilter = THREE.LinearFilter
  signageMat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, opacity: 0, side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.75), signageMat)
  mesh.position.set(2, 4.5, 0.16)
  track(mesh)
}

function buildBlueprintOverlay() {
  bpGroup = new THREE.Group()
  const z = 0.12
  for (let i = 0; i <= 4; i++) {
    const mat = new THREE.LineBasicMaterial({ color: 0x4A7AB0, transparent: true, opacity: 0 })
    const pts = [new THREE.Vector3(-9, i, z), new THREE.Vector3(13, i, z)]
    bpGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat))
    bpMats.push(mat)
  }
  for (let i = 0; i <= 11; i++) {
    const x = -9 + i * 2
    const mat = new THREE.LineBasicMaterial({ color: 0x4A7AB0, transparent: true, opacity: 0 })
    const pts = [new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 4, z)]
    bpGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat))
    bpMats.push(mat)
  }
  track(bpGroup)
}

// ═════════════════════════════════════════════════════════════
//  HUMAN FIGURES
// ═════════════════════════════════════════════════════════════

const ROUTES = [
  [[-6, 0, 2], [12, 0, 2]],
  [[-4, 0, -4], [10, 0, -4]],
  [[-6, 0, 8], [6, 0, 8]],
  [[-3, 0, -2], [-3, 0, 14]],
  [[0, 0, -3], [0, 0, 10]],   // vertical path
  [[-8, 0, 0], [8, 0, 0]],    // horizontal path
]

function buildFigureSchedule(rng) {
  for (let i = 0; i < 8; i++) {
    const startMs = 3000 + i * 10000 + rng() * 5000
    const routeIdx = Math.floor(rng() * ROUTES.length)
    const reversed = rng() > 0.5
    figureSchedule.push({ startMs, routeIdx, reversed, spawned: false, seed: 2000 + i * 37 })
  }
}

function spawnFigure(ev) {
  const rng = makeRng(ev.seed)
  const fg = new THREE.Group()
  const mats = []
  const legs = []

  const mkFigMat = () => {
    const m = new THREE.MeshBasicMaterial({ color: FIG_COL, transparent: true, opacity: 0 })
    mats.push(m); return m
  }

  function addPerson(ox) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), mkFigMat())
    head.position.set(ox, 1.5, 0); fg.add(head)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.5, 0.2), mkFigMat())
    torso.position.set(ox, 1.1, 0); fg.add(torso)
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.12, 0.5, 0.12)
      g.translate(0, -0.25, 0)
      const leg = new THREE.Mesh(g, mkFigMat())
      leg.position.set(ox + s * 0.1, 0.7, 0)
      fg.add(leg); legs.push(leg)
    }
  }

  let arm = null
  const figType = investT < 0.2 ? 'tagger'
    : investT < 0.45 ? 'cleaner'
    : investT < 0.75 ? 'group'
    : 'suit'

  if (figType === 'group' && rng() > 0.4) {
    // Pair/trio at Renewal
    const cnt = 2 + (rng() > 0.6 ? 1 : 0)
    for (let i = 0; i < cnt; i++) addPerson((i - (cnt - 1) / 2) * 0.5)
  } else {
    addPerson(0)
    if (figType === 'tagger' && rng() > 0.4) {
      const ag = new THREE.BoxGeometry(0.08, 0.3, 0.08)
      ag.translate(0, -0.15, 0)
      arm = new THREE.Mesh(ag, mkFigMat())
      arm.position.set(0.25, 1.2, 0); fg.add(arm)
    } else if (figType === 'cleaner' && rng() > 0.5) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.2, 0.06), mkFigMat())
      br.position.set(0.3, 0.6, 0); fg.add(br)
    }
  }

  // Route selection — at Optimised control, prefer axis-aligned routes (last 2)
  let routeIdx = ev.routeIdx
  if (controlT > 0.67 && rng() > 0.4) {
    routeIdx = ROUTES.length - 2 + Math.floor(rng() * 2)
  }

  const route = ROUTES[routeIdx]
  const s = ev.reversed ? route[1] : route[0]
  const e = ev.reversed ? route[0] : route[1]
  fg.position.set(s[0], s[1], s[2])
  fg.rotation.y = Math.atan2(e[0] - s[0], e[2] - s[2])

  // Speed varies with investment
  const baseDur = figType === 'tagger' ? 20000
    : figType === 'cleaner' ? 16000
    : figType === 'group' ? 18000
    : 12000
  const dur = baseDur + rng() * 4000

  // Loiter pause for Neglect figures
  const loiterMs = figType === 'tagger' ? 3000 + rng() * 2000 : 0

  track(fg)
  figures.push({
    group: fg, mats, legs, arm, figType,
    startMs: performance.now(), dur, loiterMs,
    sx: s[0], sz: s[2], ex: e[0], ez: e[2],
  })
}

// ═════════════════════════════════════════════════════════════
//  PUBLIC API
// ═════════════════════════════════════════════════════════════

export function startEconomy(estateGroup) {
  if (!estateGroup) return
  stopEconomy()
  active = true
  grp = estateGroup
  econStart = performance.now()

  const rng = makeRng(555)
  categoriseMeshes()

  // Investment geometry
  buildStains(rng)
  buildCracks(rng)
  buildGroundCracks(rng)
  buildInfillVoids()
  buildPuddles()
  buildPatchPlates()
  buildLiftShaft()
  buildCanopyExtrusion()
  buildCladding3D()
  buildRooftopBox()
  buildGroundTiles()
  buildLedStrips()
  buildSignage()

  // Control geometry
  buildBlueprintOverlay()
  buildFigureSchedule(rng)

  applyInvestmentEffects(performance.now())
  applyControlEffects(performance.now())
}

export function stopEconomy() {
  if (!active) return

  for (const o of added) cleanObj(o)
  added.length = 0

  // Restore cloned materials
  for (const entry of matEntries) {
    if (entry.cloned) {
      entry.mesh.material.dispose()
      entry.mesh.material = entry.original
    }
  }

  // Restore dish visibility
  for (const d of dishMeshes) d.mesh.visible = d.wasVisible

  // Restore balcony rotations
  for (const b of balconySlabs) b.mesh.rotation.x = b.origRotX

  // Restore tree positions
  for (const t of estateTrees) {
    t.obj.position.x = t.origX
    t.obj.position.z = t.origZ
  }

  // Restore lit window positions
  for (const w of litWindows) {
    w.mesh.position.set(w.origX, w.origY, w.origZ)
  }

  resetState()
  grp = null
  active = false

  investT = 0.33; controlT = 0.33
  investFrom = 0.33; investTo = 0.33; investDone = true
  controlFrom = 0.33; controlTo = 0.33; controlDone = true
}

export function setInvestment(level) {
  if (!active) return
  investFrom = investT
  investTo = levelToT(level)
  investStart = performance.now()
  investDone = false
  triggerMorph()
}

export function setControl(level) {
  if (!active) return
  controlFrom = controlT
  controlTo = levelToT(level)
  controlStart = performance.now()
  controlDone = false
  if (level === 4) { bpFlashStart = performance.now(); bpFlashing = true }
  triggerMorph()
}

function triggerMorph() {
  morphStart = performance.now()
  morphActive = true
  // Collect all economy-added materials for wireframe ghost
  morphMats.length = 0
  for (const o of added) {
    o.traverse?.((c) => {
      if (c.material && c.material.transparent) morphMats.push(c.material)
    })
  }
}

// ═════════════════════════════════════════════════════════════
//  INVESTMENT EFFECTS
// ═════════════════════════════════════════════════════════════

function applyInvestmentEffects(now) {
  const neglectF = Math.max(0, 1 - investT / 0.33) // 1 at Neglect, 0 at Maintenance+
  const maintF = investT < 0.33 ? 0 : (investT < 0.67 ? (investT - 0.33) / 0.34 : 1)
  const renewF = Math.max(0, (investT - 0.5) / 0.5)
  const surgeF = Math.max(0, (investT - 0.67) / 0.33)

  // ── Neglect ────────────────────────────────────────────
  for (const m of stainMats) m.opacity = neglectF * 0.5
  for (const m of crackMats) m.opacity = neglectF * 0.6
  for (const m of groundCrackMats) m.opacity = neglectF * 0.4
  for (const v of infillVoids) v.mat.opacity = neglectF * 0.8
  for (const m of puddleMats) m.opacity = neglectF * 0.3

  // Balcony sag — micro-rotation at Neglect
  for (let i = 0; i < balconySlabs.length; i++) {
    const b = balconySlabs[i]
    const sag = neglectF * (0.02 + (i % 3) * 0.015)
    b.mesh.rotation.x = b.origRotX + sag
  }

  // Railing rust
  const rustColor = new THREE.Color(0x8A5A30)
  const normalColor = new THREE.Color(0x8A8278)
  for (const r of railMeshes) {
    r.mesh.material.color.copy(normalColor).lerp(rustColor, neglectF)
  }

  // Entrance glow: flicker at Neglect, stable at Maintenance, pride pulse at Renewal+
  for (const e of entranceGlows) {
    if (neglectF > 0.5) {
      e.mesh.material.opacity = e.baseOp * (0.3 + Math.random() * 0.4)
    } else if (renewF > 0.3) {
      // Pride lighting pulse at Renewal+
      const pulse = 0.1 * Math.sin(now * 0.002) * renewF
      e.mesh.material.opacity = e.baseOp + 0.15 * renewF + pulse
    } else {
      e.mesh.material.opacity = e.baseOp
    }
  }

  // Stairwell light off at Neglect
  for (const s of stairGlows) {
    s.mesh.material.opacity = s.baseOp * (1 - neglectF * 0.8)
  }

  // ── Maintenance ────────────────────────────────────────
  const patchF = maintF > 0.3 ? Math.min(1, (maintF - 0.3) / 0.4) : 0
  const patchFade = surgeF > 0.3 ? 1 - (surgeF - 0.3) / 0.7 : 1
  for (const p of patchPlates) p.mat.opacity = patchF * patchFade * 0.7

  // ── Renewal ────────────────────────────────────────────
  for (const m of liftShaftMats) m.opacity = renewF * 0.8
  if (canopyExtMat) canopyExtMat.opacity = renewF * 0.7

  // Planters remain from earlier (driven by renewF)
  // (planterMats removed — planters are now integrated into buildPlanters which uses liftShaftMats pattern)

  // ── Capital Surge ──────────────────────────────────────
  for (const c of cladding3D) c.mat.opacity = surgeF * 0.85
  for (const m of rooftopBoxMats) m.opacity = surgeF * 0.8
  for (const m of groundTileMats) m.opacity = surgeF * 0.5
  for (const l of ledStrips) l.mat.opacity = surgeF * 0.6
  if (signageMat) signageMat.opacity = surgeF * 0.6
}

// ═════════════════════════════════════════════════════════════
//  CONTROL EFFECTS
// ═════════════════════════════════════════════════════════════

let windowRandomTimer = 0
const treeRng = makeRng(888)

function applyControlEffects(now) {
  const organicF = Math.max(0, 1 - controlT / 0.33)
  const rationalF = Math.max(0, (controlT - 0.33) / 0.34)
  const optimF = Math.max(0, (controlT - 0.67) / 0.33)

  // ── Window lighting patterns ──────────────────────────
  if (organicF > 0.1) {
    if (now - windowRandomTimer > 2000) {
      windowRandomTimer = now
      for (const w of litWindows) {
        const target = 0.3 + Math.random() * 0.55
        w.mesh.material.opacity = w.baseOp * (0.5 + organicF * (target - 0.5))
      }
    }
  } else {
    const uniformOp = 0.85
    for (const w of litWindows) {
      const target = w.baseOp * (1 - optimF) + uniformOp * optimF
      w.mesh.material.opacity += (target - w.mesh.material.opacity) * 0.03
    }
  }

  // ── Window misalignment (Organic) ─────────────────────
  for (let i = 0; i < litWindows.length; i++) {
    const w = litWindows[i]
    const offset = organicF * 0.08 * Math.sin(i * 7.3 + 0.5)
    w.mesh.position.x = w.origX + offset
    w.mesh.position.y = w.origY + organicF * 0.04 * Math.cos(i * 5.1)
  }

  // ── Balcony alignment correction (Rationalised+) ──────
  for (const b of balconySlabs) {
    // At high control, correct any sag toward 0
    if (rationalF > 0.5) {
      const correction = (rationalF - 0.5) * 2
      b.mesh.rotation.x = b.origRotX * (1 - correction * 0.8)
        + b.mesh.rotation.x * correction * 0.8
    }
  }

  // ── Tree spacing (Control axis) ───────────────────────
  for (let i = 0; i < estateTrees.length; i++) {
    const t = estateTrees[i]
    if (organicF > 0.1) {
      // Organic: uneven scatter
      const jx = Math.sin(i * 3.7) * 0.8 * organicF
      const jz = Math.cos(i * 5.3) * 0.8 * organicF
      t.obj.position.x = t.origX + jx
      t.obj.position.z = t.origZ + jz
    } else if (rationalF > 0.3) {
      // Rationalised+: snap toward grid (round to nearest 3 units)
      const gridSnap = (rationalF - 0.3) / 0.7
      const gridX = Math.round(t.origX / 3) * 3
      const gridZ = Math.round(t.origZ / 3) * 3
      t.obj.position.x = t.origX + (gridX - t.origX) * gridSnap * 0.6
      t.obj.position.z = t.origZ + (gridZ - t.origZ) * gridSnap * 0.6
    } else {
      t.obj.position.x = t.origX
      t.obj.position.z = t.origZ
    }
  }

  // ── Satellite dishes ──────────────────────────────────
  for (const d of dishMeshes) d.mesh.visible = controlT < 0.5

  // ── Blueprint overlay ─────────────────────────────────
  if (bpFlashing) {
    const elapsed = now - bpFlashStart
    if (elapsed > 3000) {
      bpFlashing = false
      for (const m of bpMats) m.opacity = 0
    } else {
      const op = elapsed < 500
        ? (elapsed / 500) * 0.15
        : ((3000 - elapsed) / 2500) * 0.15
      for (const m of bpMats) m.opacity = Math.max(0, op)
    }
  }
  if (optimF > 0.5 && !bpFlashing) {
    for (const m of bpMats) m.opacity = (optimF - 0.5) * 0.08
  }
}

// ═════════════════════════════════════════════════════════════
//  MAIN TICK
// ═════════════════════════════════════════════════════════════

onTick((now) => {
  if (!active) return

  // ── Transition interpolation ─────────────────────────────
  if (!investDone) {
    const elapsed = now - investStart
    const rawT = Math.min(1, elapsed / TRANS_MS)
    investT = investFrom + (investTo - investFrom) * easeInOutCubic(rawT)
    if (rawT >= 1) investDone = true
  }
  if (!controlDone) {
    const elapsed = now - controlStart
    const rawT = Math.min(1, elapsed / TRANS_MS)
    controlT = controlFrom + (controlTo - controlFrom) * easeInOutCubic(rawT)
    if (rawT >= 1) controlDone = true
  }

  // ── Wireframe morph ghost ────────────────────────────────
  if (morphActive) {
    const mt = (now - morphStart) / MORPH_MS
    if (mt >= 1) {
      morphActive = false
      for (const m of morphMats) m.wireframe = false
    } else {
      const wireframeOn = mt < 0.5
      for (const m of morphMats) {
        if (m.opacity > 0.01) m.wireframe = wireframeOn
      }
    }
  }

  // ── Apply effects ─────────────────────────────────────────
  applyInvestmentEffects(now)
  applyControlEffects(now)

  // ── Figures ────────────────────────────────────────────────
  const targetCount = 1 + Math.floor(investT * 5)
  const elapsed = now - econStart

  for (const ev of figureSchedule) {
    if (!ev.spawned && elapsed >= ev.startMs && figures.length < targetCount) {
      ev.spawned = true
      spawnFigure(ev)
    }
  }
  if (figures.length < targetCount && figureSchedule.every(e => e.spawned)) {
    for (const ev of figureSchedule) ev.spawned = false
  }

  const FADE = 2000
  for (let i = figures.length - 1; i >= 0; i--) {
    const f = figures[i]
    const t = now - f.startMs
    if (t > f.dur) {
      if (f.group.parent) f.group.parent.remove(f.group)
      figures.splice(i, 1)
      continue
    }

    // Opacity
    let op = FIG_OP
    if (t < FADE) op = (t / FADE) * FIG_OP
    else if (t > f.dur - FADE) op = ((f.dur - t) / FADE) * FIG_OP
    for (const m of f.mats) m.opacity = op

    // Walk progress with loiter pause
    let walkT
    if (f.loiterMs > 0) {
      const walkDur = f.dur - FADE * 2 - f.loiterMs
      const wt = Math.max(0, t - FADE)
      if (wt < walkDur * 0.5) {
        walkT = wt / (walkDur * 0.5) * 0.5
      } else if (wt < walkDur * 0.5 + f.loiterMs) {
        walkT = 0.5 // paused — loitering
      } else {
        walkT = 0.5 + (wt - walkDur * 0.5 - f.loiterMs) / (walkDur * 0.5) * 0.5
      }
    } else {
      walkT = Math.max(0, Math.min(1, (t - FADE) / (f.dur - FADE * 2)))
    }
    walkT = Math.max(0, Math.min(1, walkT))

    f.group.position.x = f.sx + (f.ex - f.sx) * walkT
    f.group.position.z = f.sz + (f.ez - f.sz) * walkT

    // Leg animation (slower at Neglect)
    const legSpeed = f.figType === 'tagger' ? 0.004 : 0.006
    if (walkT > 0 && walkT < 1 && !(f.loiterMs > 0 && walkT === 0.5)) {
      for (let li = 0; li < f.legs.length; li++) {
        f.legs[li].rotation.x = Math.sin(now * legSpeed + li * Math.PI) * 0.3
      }
    } else {
      // Standing still
      for (const leg of f.legs) leg.rotation.x = 0
    }

    if (f.arm) f.arm.rotation.z = Math.sin(now * 0.008) * 0.4
  }

  while (figures.length > targetCount + 2) {
    const f = figures.pop()
    if (f.group.parent) f.group.parent.remove(f.group)
  }
})

export class EconomyEffect {
  start(estateGroup)     { startEconomy(estateGroup) }
  stop()                 { stopEconomy() }
  setInvestment(level)   { setInvestment(level) }
  setControl(level)      { setControl(level) }
}
