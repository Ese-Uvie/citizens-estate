import * as THREE from 'three'
import { skinMaterial, loadTexture, edgeMaterial } from './archive-skin.js'
import SILHOUETTES from './shape-silhouettes.json'

// ── Shape studies (dev only) ─────────────────────────────
// Four interpretive takes on the pilot block (the Planning estate's long
// slab), bringing the geometry toward the rough, photocopied textures. Switch
// with the panel, or keys 1–4 (0 = the original block); ?study=N preselects.
// Only the dev server loads this file; it isn't in the build.

const SKIN = 'planning-slab'
const W = 22, H = 7, D = 7, FLOORS = 3     // the pilot block
const WALK_Y = 4, STAIR_W = 1.6, STAIR_D = 3
const GAP = 0.015

const BOARD = new THREE.MeshLambertMaterial({ color: 0xE4DDCB })      // mount board
const CONCRETE = new THREE.MeshLambertMaterial({ color: 0x9C9488 })
const SHADOW = new THREE.MeshLambertMaterial({ color: 0x3A352F })
const DOORWAY = new THREE.MeshLambertMaterial({ color: 0x2A2622 })
// Misregistration in the linework: a faint second print of each edge, off by a hair.
const OFFSET_INK = new THREE.LineBasicMaterial({ color: 0xA8432C, transparent: true, opacity: 0.5 })
const INK_SHIFT = new THREE.Vector3(0.05, 0.035, 0.04)

function seeded(seed) {
  // mulberry32: the same seed gives the same shapes on every reload.
  return () => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function outline(mesh, { doubled = false, angle = 10 } = {}) {
  const geo = new THREE.EdgesGeometry(mesh.geometry, angle)
  mesh.add(new THREE.LineSegments(geo, edgeMaterial))
  if (doubled) {
    const ghost = new THREE.LineSegments(geo, OFFSET_INK)
    ghost.position.copy(INK_SHIFT)
    mesh.add(ghost)
  }
  return mesh
}

function photoMaterial(map) {
  return new THREE.MeshLambertMaterial({ map, emissive: 0xFFFFFF, emissiveMap: map, emissiveIntensity: 0.3 })
}

// A pilot face texture repeated `times` across the face.
function repeatedPhoto(face, times) {
  const { base, whenLoaded } = loadTexture(`${SKIN}-${face}.jpg`)
  const map = base.clone()
  map.wrapS = THREE.RepeatWrapping
  map.repeat.x = times
  whenLoaded(() => { map.needsUpdate = true })
  return photoMaterial(map)
}

function add(parent, obj, [x, y, z] = [0, 0, 0], [rx, ry, rz] = [0, 0, 0], phase) {
  obj.position.set(x, y, z)
  obj.rotation.set(rx, ry, rz)
  if (phase !== undefined) obj.traverse((o) => { if (o.isMesh || o.isLine) o.userData.constructionPhase = phase })
  parent.add(obj)
  return obj
}

// ── 1. Paper maquette ────────────────────────────────────
// Photocopies glued onto board: every face a bowed card with visible
// thickness, the corners not quite meeting, the whole thing on a base board.

function bend(geo, length, bow) {
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + bow * Math.cos(Math.PI * p.getX(i) / length))
  geo.computeVertexNormals()
  return geo
}

function card(face, fw, fh, { bow = 0.28, t = 0.12 } = {}) {
  const g = new THREE.Group()
  g.add(outline(new THREE.Mesh(bend(new THREE.BoxGeometry(fw, fh, t, 10, 1, 1), fw, bow), BOARD), { doubled: true }))
  if (face) {
    const print = new THREE.Mesh(bend(new THREE.PlaneGeometry(fw * 0.985, fh * 0.985, 10, 1), fw, bow),
      skinMaterial(SKIN, face, fw, fh))
    print.position.z = t / 2 + 0.006
    g.add(print)
  }
  return g
}

function paperMaquette() {
  const g = new THREE.Group()
  const r = seeded(11)
  const wob = (a) => (r() - 0.5) * 2 * a
  const t = 0.12, gap = 0.5

  add(g, outline(new THREE.Mesh(new THREE.BoxGeometry(W + 4, 0.06, D + 5), BOARD)), [0, 0.03, -0.6], [0, 0, 0], 1)

  add(g, card('front', W - gap, H), [wob(0.12), H / 2 + wob(0.1), D / 2 + t / 2 + 0.1], [wob(0.03), wob(0.015), wob(0.02)], 2)
  add(g, card('back', W - gap, H), [wob(0.12), H / 2 + wob(0.1), -D / 2 - t / 2 - 0.1], [wob(0.03), Math.PI + wob(0.015), wob(0.02)], 2)
  add(g, card('end', D - gap, H), [W / 2 + t / 2, H / 2, wob(0.05)], [0, Math.PI / 2 + wob(0.01), wob(0.01)], 2)
  add(g, card('end', D - gap, H), [-W / 2 - t / 2, H / 2, wob(0.05)], [0, -Math.PI / 2 + wob(0.01), wob(0.01)], 2)
  add(g, card('roof', W + 0.5, D + 0.5, { bow: 0.15 }), [wob(0.4), H + t / 2 + 0.15, wob(0.3)], [-Math.PI / 2 + wob(0.02), wob(0.02), wob(0.05)], 3)

  const sx = W / 2 + t + STAIR_W / 2 + 0.05
  add(g, card('stair-side', STAIR_D - 0.1, H, { bow: 0.03 }), [sx + STAIR_W / 2 + t / 2, H / 2, 0], [0, Math.PI / 2, wob(0.01)], 4)
  add(g, card('stair-front', STAIR_W, H, { bow: 0.02 }), [sx, H / 2, STAIR_D / 2 + t / 2], [0, 0, wob(0.01)], 4)
  add(g, card('stair-front', STAIR_W, H, { bow: 0.02 }), [sx, H / 2, -STAIR_D / 2 - t / 2], [0, Math.PI, wob(0.01)], 4)
  add(g, card(null, STAIR_W + 0.3, STAIR_D + 0.3, { bow: 0.02 }), [sx, H + t / 2, 0], [-Math.PI / 2, 0, wob(0.03)], 4)

  // Walkway: a strip of card on folded struts, parapet glued to its edge.
  add(g, card('deck', W + 1, 1.5, { bow: 0.04 }), [0, WALK_Y, -D / 2 - 0.8], [-Math.PI / 2, 0, wob(0.01)], 4)
  add(g, card('parapet', W + 1, 0.55, { bow: 0.03 }), [0, WALK_Y + 0.3, -D / 2 - 1.55], [0, Math.PI, wob(0.006)], 4)
  for (let x = -W / 2; x <= W / 2 + 0.01; x += W / 4) {
    add(g, card(null, 1.2, WALK_Y, { bow: 0 }), [x + wob(0.1), WALK_Y / 2, -D / 2 - 0.8], [0, Math.PI / 2, wob(0.02)], 4)
  }

  // Balconies: card trays, each glued on slightly differently.
  for (const y of [1.4, 1.4 + 2 * (H - 1.5) / FLOORS]) {
    for (let b = 0; b < 4; b++) {
      const tray = outline(new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 1.1), BOARD))
      add(g, tray, [-W / 2 + 2.5 + b * (W / 4) + wob(0.08), y + wob(0.05), D / 2 + 0.62], [wob(0.02), 0, wob(0.03)], 4)
    }
  }
  add(g, new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.3), DOORWAY), [0, 1.75, D / 2 + t + 0.02], [0, 0, wob(0.02)], 3)
  return g
}

// ── 2. Cut-out silhouettes ───────────────────────────────
// The outlines come from the photos, not the model: each wall is a shallow
// slab cut to a skyline traced from an archive photo (tools/silhouettes.py),
// set up around the footprint like flats on a stage.

function flat(id, width, { t = 0.35, tallest = H * 1.1 } = {}) {
  const s = SILHOUETTES[id]
  const natural = width / s.aspect
  const peak = Math.max(...s.polygon.map((p) => p[1]))
  // Stretch upward a little if the photo's building is too low; never more than 1.6x.
  const h = natural * Math.min(1.6, Math.max(1, tallest / (peak * natural)))
  const shape = new THREE.Shape(s.polygon.map(([x, y]) => new THREE.Vector2((x - 0.5) * width, y * h)))
  const g = new THREE.Group()
  g.add(outline(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false }), CONCRETE), { angle: 20, doubled: true }))
  const capGeo = new THREE.ShapeGeometry(shape)
  const uv = capGeo.attributes.uv, pos = capGeo.attributes.position
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / width + 0.5, pos.getY(i) / h)
  const cap = new THREE.Mesh(capGeo, photoMaterial(loadTexture(`studies/${id}.jpg`).base))
  cap.position.z = t + GAP
  g.add(cap)
  return g
}

function cutOuts() {
  const g = new THREE.Group()
  const t = 0.35
  add(g, flat('front', W, { t }), [0, 0, D / 2 - t], [0, 0, 0], 2)
  add(g, flat('back', W, { t }), [0, 0, -D / 2 + t], [0, Math.PI, 0], 2)
  add(g, flat('end', D, { t }), [W / 2 - t, 0, 0], [0, Math.PI / 2, 0], 2)
  add(g, flat('end', D, { t }), [-W / 2 + t, 0, 0], [0, -Math.PI / 2, 0], 2)
  // A dark core behind the flats, so the set reads as a block from above.
  const coreH = H * 0.4
  const core = outline(new THREE.Mesh(new THREE.BoxGeometry(W - 2 * t, coreH, D - 2 * t), SHADOW))
  const coreRoof = new THREE.Mesh(new THREE.PlaneGeometry(W - 2 * t, D - 2 * t), skinMaterial(SKIN, 'roof', W - 2 * t, D - 2 * t))
  coreRoof.rotation.x = -Math.PI / 2
  coreRoof.position.y = coreH / 2 + GAP
  core.add(coreRoof)
  add(g, core, [0, coreH / 2, 0], [0, 0, 0], 2)
  // Walkway as a plain strip in front of the back flat.
  const deck = outline(new THREE.Mesh(new THREE.BoxGeometry(W + 1, 0.2, 1.5), CONCRETE))
  const top = new THREE.Mesh(new THREE.PlaneGeometry(W + 1, 1.5), skinMaterial(SKIN, 'deck', W + 1, 1.5))
  top.rotation.x = -Math.PI / 2
  top.position.y = 0.1 + GAP
  deck.add(top)
  add(g, deck, [0, 2.6, -D / 2 - 0.8], [0, 0, 0], 4)
  return g
}

// ── 3. Wobbly hand-built ─────────────────────────────────
// The same massing as a quick block-out: corners nudged, floors stacked a
// little out of line, the slab leaning off plumb. Seeded, so it's stable.

function jitterer(seed, amount) {
  // Keyed on position, so a corner shared by several faces moves together.
  const r = seeded(seed)
  const cache = new Map()
  return (x, y, z) => {
    const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`
    if (!cache.has(key)) cache.set(key, new THREE.Vector3((r() - 0.5) * 2 * amount, (r() - 0.5) * 2 * amount, (r() - 0.5) * 2 * amount))
    return cache.get(key)
  }
}

// Corners of each box face as seen from outside: bottom-left, bottom-right,
// top-right, top-left, plus the outward normal.
const QUADS = {
  pz: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], [0, 0, 1]],
  nz: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1], [0, 0, -1]],
  px: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1], [1, 0, 0]],
  nx: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, 0, 0]],
  py: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1], [0, 1, 0]],
}

// A rough box with photos on chosen faces. `faces` maps a side to
// [material, [u0, v0, u1, v1]] so a face can show one band of a photo.
function roughBox(w, h, d, jitter, { lean = 0, faces = {}, material = CONCRETE } = {}) {
  const corner = (x, y, z) => {
    const j = jitter(x, y, z)
    return new THREE.Vector3(x + j.x + lean * (y + h / 2), y + j.y, z + j.z)
  }
  const geo = new THREE.BoxGeometry(w, h, d)
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...corner(p.getX(i), p.getY(i), p.getZ(i)).toArray())
  geo.computeVertexNormals()
  const box = outline(new THREE.Mesh(geo, material), { doubled: true, angle: 20 })

  for (const [side, [mat, [u0, v0, u1, v1] = [0, 0, 1, 1]]] of Object.entries(faces)) {
    const [a, b, c, e, n] = QUADS[side]
    const normal = new THREE.Vector3(...n)
    const pts = [a, b, c, e].map(([sx, sy, sz]) => corner(sx * w / 2, sy * h / 2, sz * d / 2).addScaledVector(normal, GAP))
    const quad = new THREE.BufferGeometry()
    quad.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((v) => v.toArray()), 3))
    quad.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v1], 2))
    quad.setIndex([0, 1, 2, 0, 2, 3])
    quad.computeVertexNormals()
    box.add(new THREE.Mesh(quad, mat))
  }
  return box
}

function wobbly() {
  const g = new THREE.Group()
  const r = seeded(23)
  const wob = (a) => (r() - 0.5) * 2 * a
  const lean = 0.05
  const fh = H / FLOORS
  const mat = {
    front: skinMaterial(SKIN, 'front', W, H), back: skinMaterial(SKIN, 'back', W, H), end: skinMaterial(SKIN, 'end', D, H),
  }

  for (let i = 0; i < FLOORS; i++) {
    // Each floor shows its own band of the photos.
    const band = [0, i / FLOORS, 1, (i + 1) / FLOORS]
    const floor = roughBox(W, fh, D, jitterer(5 + i, 0.3), {
      lean,
      faces: { pz: [mat.front, band], nz: [mat.back, band], px: [mat.end, band], nx: [mat.end, band] },
    })
    add(g, floor, [lean * fh * i + wob(0.6), fh * i + fh / 2, wob(0.35)], [0, wob(0.03), wob(0.01)], 2)
  }
  add(g, roughBox(W + 0.8, 0.35, D + 0.8, jitterer(7, 0.18), { faces: { py: [skinMaterial(SKIN, 'roof', W + 0.8, D + 0.8)] } }),
    [lean * H + wob(0.5), H + 0.25, wob(0.3)], [0, wob(0.04), wob(0.02)], 3)

  add(g, roughBox(STAIR_W, H, STAIR_D, jitterer(9, 0.08), {
    lean: 0.04,
    faces: { px: [skinMaterial(SKIN, 'stair-side', STAIR_D, H)], pz: [skinMaterial(SKIN, 'stair-front', STAIR_W, H)], nz: [skinMaterial(SKIN, 'stair-front', STAIR_W, H)] },
  }), [W / 2 + 0.9, H / 2, wob(0.1)], [0, wob(0.03), 0], 4)

  // Walkway with a sag in it, parapet and columns out of true.
  add(g, roughBox(W + 1, 0.2, 1.5, jitterer(13, 0.22), { faces: { py: [skinMaterial(SKIN, 'deck', W + 1, 1.5)] } }),
    [wob(0.1), WALK_Y - 0.05, -D / 2 - 0.8], [wob(0.02), 0, wob(0.008)], 4)
  add(g, roughBox(W + 1, 0.5, 0.06, jitterer(17, 0.03), {
    faces: { pz: [skinMaterial(SKIN, 'parapet', W + 1, 0.5)], nz: [skinMaterial(SKIN, 'parapet', W + 1, 0.5)] },
  }), [wob(0.1), WALK_Y + 0.3, -D / 2 - 1.5], [0, wob(0.01), wob(0.01)], 4)
  for (let x = -W / 2; x <= W / 2 + 0.01; x += W / 4) {
    add(g, roughBox(0.3, WALK_Y, 0.3, jitterer(Math.round(x * 10) + 40, 0.05), { lean: wob(0.03) }),
      [x, WALK_Y / 2, -D / 2 - 0.8], [0, 0, 0], 4)
  }
  for (const y of [1.4, 1.4 + 2 * (H - 1.5) / FLOORS]) {
    for (let b = 0; b < 4; b++) {
      add(g, roughBox(2.2, 0.15, 1.2, jitterer(60 + b + y * 10, 0.05)),
        [-W / 2 + 2.5 + b * (W / 4) + wob(0.15), y + wob(0.08), D / 2 + 0.6], [0, wob(0.04), 0], 4)
    }
  }
  add(g, roughBox(2.5, 3.5, 1.2, jitterer(90, 0.06), { material: DOORWAY }), [0, 1.75, D / 2 - 0.35], [0, 0, 0], 3)
  return g
}

// ── 4. Exaggerated typology ──────────────────────────────
// A caricature: the slab stretched, the walkway decks pulled out into long
// ribbons that run past the ends and curl up, the bays repeated harder, the
// stair towers pushed up above the roof.

const L = 32, D4 = 6, CURL = 0.06

// Ribbons run straight along the slab, then curl up beyond its ends.
function curl(geo) {
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const over = Math.max(0, Math.abs(p.getX(i)) - L / 2)
    p.setY(i, p.getY(i) + CURL * over * over)
  }
  geo.computeVertexNormals()
  return geo
}

function ribbon(length, depth) {
  const deck = outline(new THREE.Mesh(curl(new THREE.BoxGeometry(length, 0.16, depth, 40, 1, 1)), CONCRETE), { angle: 20 })
  const top = curl(new THREE.PlaneGeometry(length, depth, 40, 1).rotateX(-Math.PI / 2).translate(0, 0.08 + GAP, 0))
  deck.add(new THREE.Mesh(top, skinMaterial(SKIN, 'deck', length, depth)))
  const rail = outline(new THREE.Mesh(curl(new THREE.BoxGeometry(length, 0.6, 0.08, 40, 1, 1).translate(0, 0.38, -depth / 2)), CONCRETE), { angle: 20 })
  for (const side of [1, -1]) {
    const face = new THREE.PlaneGeometry(length, 0.6, 40, 1)
    if (side < 0) face.rotateY(Math.PI)
    rail.add(new THREE.Mesh(curl(face.translate(0, 0.38, -depth / 2 + side * (0.04 + GAP))), skinMaterial(SKIN, 'parapet', length, 0.6)))
  }
  deck.add(rail)
  return deck
}

function exaggerated() {
  const g = new THREE.Group()
  const body = outline(new THREE.Mesh(new THREE.BoxGeometry(L, H, D4), CONCRETE), { doubled: true })
  const faces = [
    [repeatedPhoto('front', 3), [L, H], [0, 0, D4 / 2 + GAP], 0],
    [repeatedPhoto('back', 2), [L, H], [0, 0, -D4 / 2 - GAP], Math.PI],
    [skinMaterial(SKIN, 'end', D4, H), [D4, H], [L / 2 + GAP, 0, 0], Math.PI / 2],
    [skinMaterial(SKIN, 'end', D4, H), [D4, H], [-L / 2 - GAP, 0, 0], -Math.PI / 2],
  ]
  for (const [mat, [fw, fh], pos, ry] of faces) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), mat)
    plane.position.set(...pos)
    plane.rotation.y = ry
    body.add(plane)
  }
  add(g, body, [0, H / 2, 0], [0, 0, 0], 2)

  // Deeper bays: cross-wall fins marching along the front.
  for (let x = -L / 2 + 1.6; x < L / 2; x += 1.6) {
    add(g, outline(new THREE.Mesh(new THREE.BoxGeometry(0.14, H + 0.3, 0.8), CONCRETE)), [x, H / 2 + 0.15, D4 / 2 + 0.4], [0, 0, 0], 4)
  }

  const roof = outline(new THREE.Mesh(new THREE.BoxGeometry(L + 1.5, 0.4, D4 + 1.5), CONCRETE))
  const roofTop = new THREE.Mesh(new THREE.PlaneGeometry(L + 1.5, D4 + 1.5), skinMaterial(SKIN, 'roof', L + 1.5, D4 + 1.5))
  roofTop.rotation.x = -Math.PI / 2
  roofTop.position.y = 0.2 + GAP
  roof.add(roofTop)
  add(g, roof, [0, H + 0.2, 0], [0, 0, 0], 3)

  // Decks as ribbons on every upper floor at the back, balcony ribbons at the front.
  for (const y of [H / FLOORS, (2 * H) / FLOORS]) {
    add(g, ribbon(L + 10, 2), [0, y, -D4 / 2 - 1], [0, 0, 0], 4)
    add(g, ribbon(L + 4, 1), [0, y, D4 / 2 + 1.3], [0, Math.PI, 0], 4)
  }

  // Stair towers at both ends, pushed up past the roof.
  const towerH = H + 2.5
  for (const side of [1, -1]) {
    const tower = outline(new THREE.Mesh(new THREE.BoxGeometry(STAIR_W, towerH, STAIR_D), CONCRETE), { doubled: true })
    for (const [face, fw, pos, ry] of [
      ['stair-side', STAIR_D, [side * (STAIR_W / 2 + GAP), 0, 0], side * Math.PI / 2],
      ['stair-front', STAIR_W, [0, 0, STAIR_D / 2 + GAP], 0],
      ['stair-front', STAIR_W, [0, 0, -STAIR_D / 2 - GAP], Math.PI],
    ]) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(fw, towerH), skinMaterial(SKIN, face, fw, towerH))
      plane.position.set(...pos)
      plane.rotation.y = ry
      tower.add(plane)
    }
    add(g, tower, [side * (L / 2 + STAIR_W / 2 + 0.1), towerH / 2, 0], [0, 0, 0], 4)
  }
  add(g, new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.3), DOORWAY), [0, 1.75, D4 / 2 + 0.85], [0, 0, 0], 3)
  return g
}

// ── Switcher ─────────────────────────────────────────────

const STUDIES = [
  ['Original block', null],
  ['1 · Paper maquette', paperMaquette],
  ['2 · Cut-out silhouettes', cutOuts],
  ['3 · Wobbly hand-built', wobbly],
  ['4 · Exaggerated typology', exaggerated],
]

export function initShapeStudies(estates) {
  let pilot = null
  estates.traverse((o) => { if (!pilot && o.isGroup && o.userData.essayId === 'planning-004') pilot = o })
  if (!pilot) return

  const panel = document.createElement('div')
  panel.style.cssText = 'position:fixed;top:12px;right:12px;z-index:50;background:rgba(244,240,230,.92);' +
    'border:1px solid #8a8278;padding:6px 8px;font:12px/1.3 system-ui,sans-serif;color:#2a2622'
  const select = document.createElement('select')
  STUDIES.forEach(([name], i) => select.add(new Option(name, i)))
  panel.append('Shape study (keys 0–4) ', select)
  document.body.append(panel)

  const built = []
  const show = (n) => {
    if (n > 0 && !built[n]) {
      const g = STUDIES[n][1]()
      g.position.copy(pilot.position)
      g.rotation.copy(pilot.rotation)
      g.traverse((o) => {
        if (o.isMesh || o.isLine) Object.assign(o.userData, { essayId: pilot.userData.essayId, clickable: true, type: 'canonical' })
      })
      pilot.parent.add(g)
      built[n] = g
    }
    pilot.visible = n === 0
    built.forEach((g, i) => { if (g) g.visible = i === n })
    select.value = String(n)
  }

  select.addEventListener('change', () => show(Number(select.value)))
  window.addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea, select')) return
    const n = '01234'.indexOf(e.key)
    if (n >= 0) show(n)
  })
  show(Math.min(4, Number(new URLSearchParams(location.search).get('study')) || 0))
}
