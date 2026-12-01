import * as THREE from 'three'
import { onTick } from './scene.js'

const TOTAL_MS = 240_000
const FIG_OP = 0.35
const FIG_COL = 0x808080
const FADE = 3000
const DURATIONS = { solo: 16000, dog: 18000, pair: 17000, graffiti: 23000, litter: 18000 }

// ── module state ────────────────────────────────────────────
let active = false, t0 = 0, grp = null
const added = []
const glowEntries = []
const occluderEntries = []

let cracks, rusts, waters
let schedule, figures, tags, litterPieces
let intercomMat, flickerEnd, nextFlicker
let mosses, weeds, bpGroup, bpDone

function resetState() {
  cracks = []; rusts = []; waters = []
  schedule = []; figures = []; tags = []; litterPieces = []
  intercomMat = null; flickerEnd = 0; nextFlicker = 5000
  mosses = []; weeds = []
  bpGroup = null; bpDone = false
  occluderEntries.length = 0
}
resetState()

// ── seeded RNG ──────────────────────────────────────────────
function makeRng(seed) {
  let s = seed
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
}

// ── helpers ─────────────────────────────────────────────────
function track(obj) {
  grp.add(obj)
  added.push(obj)
  obj.renderOrder = 999
  obj.traverse((c) => {
    c.renderOrder = 999
    if (c.material) c.material.depthTest = false
  })
  return obj
}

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

// Walking routes (estate-local coords)
const ROUTES = [
  [[-8, 0, 3], [6, 0, 3]],
  [[-6, 0, 5], [10, 0, 5]],
  [[-4, 0, 12], [12, 0, 12]],
  [[-6, 0, 0], [8, 0, 10]],
  [[-6, 0, -1], [6, 0, -1]],
  [[-5, 0, -4], [-5, 0, 6]],
]

// Litter accumulation points
const ACCUM = [[-6, 0, -2], [10, 0, 11], [3, 0, -2]]

// ═════════════════════════════════════════════════════════════
//  OCCLUDER HIDING (hide trees + monument so building facade is fully visible)
// ═════════════════════════════════════════════════════════════

function hideOccluders(monument) {
  // Hide all trees in the estate group
  grp.traverse((child) => {
    if (child.userData.isTree) {
      occluderEntries.push({ obj: child, wasVisible: child.visible })
      child.visible = false
    }
  })
  // Hide monument (it projects onto the facade center with ortho camera)
  if (monument) {
    occluderEntries.push({ obj: monument, wasVisible: monument.visible })
    monument.visible = false
  }
}

function restoreOccluders() {
  for (const entry of occluderEntries) {
    entry.obj.visible = entry.wasVisible
  }
  occluderEntries.length = 0
}

// ═════════════════════════════════════════════════════════════
//  PUBLIC API
// ═════════════════════════════════════════════════════════════

let entropyMonument = null

export function startEntropy(estateGroup, options = {}) {
  if (!estateGroup) return
  stopEntropy()
  active = true
  t0 = performance.now()
  grp = estateGroup
  entropyMonument = options.monument || null

  const rng = makeRng(777)
  buildCracks(rng)
  buildStains(rng)
  buildSchedule(rng)
  findGlows()
  buildIntercom()
  buildVegetation(rng)
  hideOccluders(entropyMonument)
}

export function stopEntropy() {
  if (!active) return
  restoreOccluders()
  for (const o of added) cleanObj(o)
  added.length = 0
  for (const e of glowEntries) e.mesh.material.opacity = e.base
  glowEntries.length = 0
  resetState()
  grp = null
  active = false
}

// ═════════════════════════════════════════════════════════════
//  SYSTEM A — Structural Stress (cracks, rust, water stains)
// ═════════════════════════════════════════════════════════════

function buildCracks(rng) {
  const defs = [
    { x: -3.5, y: 4.0, z: 2.15, dx: 0.4, dy: -1, n: 6 },
    { x: 2.8, y: 12, z: 2.15, dx: 0.5, dy: 1, n: 7 },
    { x: -2, y: 4.4, z: 2.15, dx: -0.3, dy: -1, n: 5 },
    { x: 2, y: 3.0, z: 11.15, dx: 0.2, dy: -1, n: 5 },
    { x: -4, y: 0.5, z: 2.15, dx: 1, dy: 0.1, n: 5 },
  ]
  for (const d of defs) {
    const pts = [new THREE.Vector3(d.x, d.y, d.z)]
    let cx = d.x, cy = d.y
    for (let i = 0; i < d.n; i++) {
      cx += d.dx * (0.3 + rng() * 0.4)
      cy += d.dy * (0.2 + rng() * 0.3)
      pts.push(new THREE.Vector3(cx, Math.max(0, cy), d.z))
    }
    const mat = new THREE.LineBasicMaterial({ color: 0x4A4A50, transparent: true, opacity: 0 })
    track(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat))
    cracks.push(mat)
  }
}

function buildStains(rng) {
  // Rust stains (orange-brown near drainage, stairwell, podium base)
  const rustPos = [
    [-6.2, 5, 2.16], [2.8, 8, -2.16], [10, 0.5, 11.16],
  ]
  for (const p of rustPos) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x8A5A30, transparent: true, opacity: 0, side: THREE.DoubleSide,
    })
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.8), mat)
    m.position.set(p[0], p[1], p[2])
    track(m); rusts.push(mat)
  }
  // Water stains (dark grey under roofs and canopy)
  const waterPos = [
    [-2, 17.5, 2.16], [2, 3.8, 11.16], [-2, 3.5, 2.16],
  ]
  for (const p of waterPos) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x6A6868, transparent: true, opacity: 0, side: THREE.DoubleSide,
    })
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.4), mat)
    m.position.set(p[0], p[1], p[2])
    track(m); waters.push(mat)
  }
}

// ═════════════════════════════════════════════════════════════
//  SYSTEMS B+C — Human Figures (walkers, graffiti, litter)
// ═════════════════════════════════════════════════════════════

function buildSchedule(rng) {
  const weights = [0.30, 0.20, 0.20, 0.15, 0.15]
  const types = ['solo', 'dog', 'pair', 'graffiti', 'litter']

  for (let i = 0; i < 14; i++) {
    const startMs = 15000 + i * 17000 + rng() * 8000
    // Weighted random type
    let r = rng(), cum = 0, type = 'solo'
    for (let j = 0; j < weights.length; j++) {
      cum += weights[j]
      if (r < cum) { type = types[j]; break }
    }
    const routeIdx = Math.floor(rng() * ROUTES.length)
    const reversed = rng() > 0.5
    schedule.push({ startMs, type, routeIdx, reversed, spawned: false, seed: 1000 + i * 37 })
  }
}

function spawnFigure(ev) {
  const rng = makeRng(ev.seed)
  const fg = new THREE.Group()
  const mats = []
  const legs = []

  const mkMat = () => {
    const m = new THREE.MeshBasicMaterial({ color: FIG_COL, transparent: true, opacity: 0 })
    mats.push(m); return m
  }

  function addPerson(ox) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), mkMat())
    head.position.set(ox, 1.5, 0); fg.add(head)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.5, 0.2), mkMat())
    torso.position.set(ox, 1.1, 0); fg.add(torso)
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.12, 0.5, 0.12)
      g.translate(0, -0.25, 0)
      const leg = new THREE.Mesh(g, mkMat())
      leg.position.set(ox + s * 0.1, 0.7, 0)
      fg.add(leg); legs.push(leg)
    }
  }

  let arm = null, dogGrp = null, dogAhead = 0

  if (ev.type === 'solo' || ev.type === 'litter') {
    addPerson(0)
  } else if (ev.type === 'graffiti') {
    addPerson(0)
    const ag = new THREE.BoxGeometry(0.08, 0.3, 0.08)
    ag.translate(0, -0.15, 0)
    arm = new THREE.Mesh(ag, mkMat())
    arm.position.set(0.25, 1.2, 0); fg.add(arm)
  } else if (ev.type === 'pair') {
    const cnt = 2 + (rng() > 0.6 ? 1 : 0)
    for (let i = 0; i < cnt; i++) addPerson((i - (cnt - 1) / 2) * 0.5)
  } else if (ev.type === 'dog') {
    addPerson(0)
    dogGrp = new THREE.Group()
    dogAhead = rng() > 0.5 ? 1.2 : -0.8
    dogGrp.position.set(0.3, 0, dogAhead)
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.15), mkMat())
    body.position.y = 0.2; dogGrp.add(body)
    const dh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), mkMat())
    dh.position.set(0, 0.25, 0.1); dogGrp.add(dh)
    for (const dx of [-0.1, 0.1]) {
      for (const dz of [-0.05, 0.05]) {
        const stub = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.1, 0.04), mkMat())
        stub.position.set(dx, 0.05, dz); dogGrp.add(stub)
      }
    }
    // Leash
    const lm = new THREE.LineBasicMaterial({ color: FIG_COL, transparent: true, opacity: 0 })
    mats.push(lm)
    const lpts = [new THREE.Vector3(0.2, 0.9, 0), new THREE.Vector3(0.3, 0.3, dogAhead)]
    fg.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(lpts), lm))
    fg.add(dogGrp)
  }

  // Position and orient
  const route = ROUTES[ev.routeIdx]
  const s = ev.reversed ? route[1] : route[0]
  const e = ev.reversed ? route[0] : route[1]
  fg.position.set(s[0], s[1], s[2])
  fg.rotation.y = Math.atan2(e[0] - s[0], e[2] - s[2])

  track(fg)
  figures.push({
    group: fg, mats, legs, arm, dog: dogGrp, dogAhead,
    type: ev.type, startMs: ev.startMs, dur: DURATIONS[ev.type],
    sx: s[0], sz: s[2], ex: e[0], ez: e[2],
    actionDone: false, rng: makeRng(ev.seed + 100),
  })
}

function placeGraffitiTag(f) {
  const midX = (f.sx + f.ex) / 2
  const midZ = (f.sz + f.ez) / 2
  const wallZ = midZ < 7 ? 2.16 : 11.16

  // Dim older tags
  for (const t of tags) t.target = Math.max(0.05, t.target - 0.03)

  // Create scribble texture
  const canvas = document.createElement('canvas')
  canvas.width = 64; canvas.height = 32
  const ctx = canvas.getContext('2d')
  const rng = f.rng
  ctx.strokeStyle = `hsl(${rng() * 360}, 40%, 40%)`
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let i = 0; i < 6; i++) {
    const px = rng() * 64, py = rng() * 32
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)
  }
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(rng() * 64, rng() * 32, 5 + rng() * 8, 0, Math.PI * 2)
  ctx.stroke()

  const tex = new THREE.CanvasTexture(canvas)
  tex.minFilter = THREE.LinearFilter
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, opacity: 0, side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), mat)
  mesh.position.set(midX, 1.2 + rng() * 2, wallZ)
  track(mesh)
  tags.push({ mat, target: 0.5, born: 0 })
}

function dropLitter(f) {
  const px = f.group.position.x, pz = f.group.position.z
  const mat = new THREE.MeshBasicMaterial({ color: 0xB0A090, transparent: true, opacity: 0.4 })
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.2), mat)
  mesh.position.set(px, 0.05, pz)

  // Nearest accumulation point
  let best = ACCUM[0], bestD = Infinity
  for (const a of ACCUM) {
    const d = (px - a[0]) ** 2 + (pz - a[2]) ** 2
    if (d < bestD) { bestD = d; best = a }
  }
  track(mesh)
  litterPieces.push({ mesh, tx: best[0], tz: best[2] })
}

// ═════════════════════════════════════════════════════════════
//  SYSTEM D — Infrastructure Fatigue
// ═════════════════════════════════════════════════════════════

function findGlows() {
  grp.traverse((c) => {
    if (c.isMesh && c.material && c.material.color &&
        c.material.color.getHex() === 0xFFD8A0 && c.userData.constructionPhase === 3) {
      glowEntries.push({ mesh: c, base: c.material.opacity })
    }
  })
}

function buildIntercom() {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x40FF60, transparent: true, opacity: 0.15,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.5), mat)
  mesh.position.set(-1.2, 1.2, 2.15)
  intercomMat = mat
  track(mesh)
}

// ═════════════════════════════════════════════════════════════
//  SYSTEM E — Vegetation Encroachment
// ═════════════════════════════════════════════════════════════

function buildVegetation(rng) {
  // Moss patches at wall bases and under bridge
  const mossPos = [
    [-4, 0.1, 2.1], [-6.1, 0.1, -2], [-2, 0.1, 4],
    [6, 0.1, 11.1], [2.8, 0.1, -4],
  ]
  for (const p of mossPos) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x3A5A30, transparent: true, opacity: 0, side: THREE.DoubleSide,
    })
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), mat)
    m.rotation.x = -Math.PI / 2
    m.position.set(p[0], p[1], p[2])
    track(m); mosses.push(mat)
  }

  // Weed triangles at pavement cracks
  const weedPos = [[0, 0.02, -2], [4, 0.02, -2], [4, 0.02, 8], [-2, 0.02, 6]]
  for (const p of weedPos) {
    const verts = new Float32Array([-0.075, 0, 0, 0.075, 0, 0, 0, 0.4, 0])
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3))
    geo.computeVertexNormals()
    const mat = new THREE.MeshBasicMaterial({
      color: 0x4A6A38, transparent: true, opacity: 0, side: THREE.DoubleSide,
    })
    const m = new THREE.Mesh(geo, mat)
    m.position.set(p[0], p[1], p[2])
    m.rotation.y = rng() * Math.PI
    m.scale.set(0.1, 0.1, 0.1)
    track(m); weeds.push({ mat, mesh: m })
  }
}

// ═════════════════════════════════════════════════════════════
//  SYSTEM F — Blueprint Ghost
// ═════════════════════════════════════════════════════════════

function makeBlueprintGroup() {
  const g = new THREE.Group()
  const z = 2.2
  // Tower front spans x: -6 to 2, y: 0 to 18
  for (let i = 0; i <= 6; i++) {
    const y = i * 3
    const mat = new THREE.LineBasicMaterial({ color: 0x4A7AB0, transparent: true, opacity: 0 })
    const pts = [new THREE.Vector3(-6, y, z), new THREE.Vector3(2, y, z)]
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat))
  }
  for (let i = 0; i <= 4; i++) {
    const x = -6 + i * 2
    const mat = new THREE.LineBasicMaterial({ color: 0x4A7AB0, transparent: true, opacity: 0 })
    const pts = [new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 18, z)]
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat))
  }
  return g
}

// ═════════════════════════════════════════════════════════════
//  MAIN TICK
// ═════════════════════════════════════════════════════════════

onTick((now, dt) => {
  if (!active) return
  const elapsed = now - t0
  const progress = Math.min(1, elapsed / TOTAL_MS)

  // ── System A: structural stress ─────────────────────────
  for (const m of cracks) m.opacity = progress * 0.6
  for (const m of rusts) m.opacity = progress * 0.4
  for (const m of waters) m.opacity = progress * 0.35

  // ── Systems B+C: figures ────────────────────────────────
  // Spawn scheduled figures
  for (const ev of schedule) {
    if (!ev.spawned && elapsed >= ev.startMs) {
      ev.spawned = true
      spawnFigure(ev)
    }
  }

  // Update active figures
  for (let i = figures.length - 1; i >= 0; i--) {
    const f = figures[i]
    const t = elapsed - f.startMs
    if (t > f.dur) {
      if (f.group.parent) f.group.parent.remove(f.group)
      figures.splice(i, 1)
      continue
    }

    // Opacity fade in/out
    let op = FIG_OP
    if (t < FADE) op = (t / FADE) * FIG_OP
    else if (t > f.dur - FADE) op = ((f.dur - t) / FADE) * FIG_OP
    for (const m of f.mats) m.opacity = op

    // Walk progress
    const walkMs = f.dur - FADE * 2
    const wt = Math.max(0, Math.min(walkMs, t - FADE))
    let pathT

    if (f.type === 'graffiti') {
      const pauseMs = 5000
      const halfWalk = (walkMs - pauseMs) / 2
      if (wt < halfWalk) {
        pathT = 0.5 * (wt / halfWalk)
      } else if (wt < halfWalk + pauseMs) {
        pathT = 0.5
        if (!f.actionDone) { f.actionDone = true; placeGraffitiTag(f) }
        if (f.arm) f.arm.rotation.z = Math.sin(now * 0.008) * 0.4
      } else {
        pathT = 0.5 + 0.5 * ((wt - halfWalk - pauseMs) / halfWalk)
      }
    } else if (f.type === 'litter') {
      pathT = wt / walkMs
      if (pathT > 0.45 && pathT < 0.55 && !f.actionDone) {
        f.actionDone = true
        dropLitter(f)
      }
    } else {
      pathT = wt / walkMs
    }
    pathT = Math.max(0, Math.min(1, pathT))

    // Lerp position
    f.group.position.x = f.sx + (f.ex - f.sx) * pathT
    f.group.position.z = f.sz + (f.ez - f.sz) * pathT

    // Leg animation
    const moving = pathT > 0 && pathT < 1 && !(f.type === 'graffiti' && wt >= (walkMs - 5000) / 2 && wt < (walkMs + 5000) / 2)
    if (moving) {
      for (let li = 0; li < f.legs.length; li++) {
        f.legs[li].rotation.x = Math.sin(now * 0.006 + li * Math.PI) * 0.3
      }
    }

    // Dog wobble
    if (f.dog) {
      f.dog.position.z = f.dogAhead + Math.sin(now * 0.003) * 0.15
      f.dog.position.x = 0.3 + Math.sin(now * 0.004) * 0.1
      f.dog.position.y = Math.sin(now * 0.005) * 0.03
    }
  }

  // Update graffiti tags (fade in over 3s)
  for (const tag of tags) {
    if (tag.mat.opacity < tag.target) {
      tag.mat.opacity = Math.min(tag.target, tag.mat.opacity + dt * 0.17)
    } else if (tag.mat.opacity > tag.target + 0.01) {
      tag.mat.opacity = Math.max(tag.target, tag.mat.opacity - dt * 0.05)
    }
  }

  // Update litter drift
  for (const l of litterPieces) {
    const dx = l.tx - l.mesh.position.x
    const dz = l.tz - l.mesh.position.z
    const dist = Math.sqrt(dx * dx + dz * dz)
    if (dist > 0.1) {
      l.mesh.position.x += (dx / dist) * 0.08 * dt
      l.mesh.position.z += (dz / dist) * 0.08 * dt
    }
  }

  // ── System D: infrastructure fatigue ────────────────────
  // Entrance glow flicker
  if (elapsed >= nextFlicker) {
    flickerEnd = elapsed + 100
    const cooldown = 5000 - progress * 3000
    nextFlicker = elapsed + cooldown + Math.random() * 1000
  }
  if (elapsed < flickerEnd) {
    for (const e of glowEntries) e.mesh.material.opacity = 0.1
  }

  // Intercom fluctuation
  if (intercomMat) {
    intercomMat.opacity = 0.15 + Math.sin(elapsed * 0.005) * 0.05
    if (Math.sin(elapsed * 0.0037) > 0.95) intercomMat.opacity = 0.02
  }

  // ── System E: vegetation (second half only) ─────────────
  const vegP = Math.max(0, (progress - 0.5) * 2)
  for (const m of mosses) m.opacity = vegP * 0.4
  for (const w of weeds) {
    w.mat.opacity = vegP * 0.5
    const s = 0.1 + 0.9 * vegP
    w.mesh.scale.set(s, s, s)
  }

  // ── System F: blueprint ghost (once at 200s, 2s duration) ─
  if (!bpDone && elapsed >= 200_000) {
    if (!bpGroup) {
      bpGroup = makeBlueprintGroup()
      bpGroup.userData._bpStart = elapsed
      track(bpGroup)
    }
    const bt = elapsed - bpGroup.userData._bpStart
    if (bt > 2000) {
      if (bpGroup.parent) bpGroup.parent.remove(bpGroup)
      bpDone = true
    } else {
      const op = bt < 1000 ? (bt / 1000) * 0.15 : ((2000 - bt) / 1000) * 0.15
      bpGroup.traverse((c) => { if (c.material) c.material.opacity = op })
    }
  }
})

export class EntropyEffect {
  start(estateGroup, options) { startEntropy(estateGroup, options) }
  stop()                      { stopEntropy() }
}
