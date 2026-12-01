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

// 'front' is one of the pilot's faces; 'walkways:surface' one of the walkway set's.
function mat(face, w, h) {
  const [skin, key] = face.includes(':') ? face.split(':') : [SKIN, face]
  return skinMaterial(skin, key, w, h)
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
    const print = new THREE.Mesh(bend(new THREE.PlaneGeometry(fw * 0.985, fh * 0.985, 10, 1), fw, bow), mat(face, fw, fh))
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
  add(g, card('walkways:surface', W + 1, 1.5, { bow: 0.04 }), [0, WALK_Y, -D / 2 - 0.8], [-Math.PI / 2, 0, wob(0.01)], 4)
  add(g, card('walkways:parapet', W + 1, 0.55, { bow: 0.03 }), [0, WALK_Y + 0.3, -D / 2 - 1.55], [0, Math.PI, wob(0.006)], 4)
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
  const top = new THREE.Mesh(new THREE.PlaneGeometry(W + 1, 1.5), mat('walkways:surface', W + 1, 1.5))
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
  const photo = {
    front: skinMaterial(SKIN, 'front', W, H), back: skinMaterial(SKIN, 'back', W, H), end: skinMaterial(SKIN, 'end', D, H),
  }

  for (let i = 0; i < FLOORS; i++) {
    // Each floor shows its own band of the photos.
    const band = [0, i / FLOORS, 1, (i + 1) / FLOORS]
    const floor = roughBox(W, fh, D, jitterer(5 + i, 0.3), {
      lean,
      faces: { pz: [photo.front, band], nz: [photo.back, band], px: [photo.end, band], nx: [photo.end, band] },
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
  add(g, roughBox(W + 1, 0.2, 1.5, jitterer(13, 0.22), { faces: { py: [mat('walkways:surface', W + 1, 1.5)] } }),
    [wob(0.1), WALK_Y - 0.05, -D / 2 - 0.8], [wob(0.02), 0, wob(0.008)], 4)
  add(g, roughBox(W + 1, 0.5, 0.06, jitterer(17, 0.03), {
    faces: { pz: [mat('walkways:parapet', W + 1, 0.5)], nz: [mat('walkways:parapet', W + 1, 0.5)] },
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

const L = 28, D4 = 6, CURL = 0.06

// Ribbons run straight along the slab, then curl up beyond its ends.
function curl(geo, half) {
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const over = Math.max(0, Math.abs(p.getX(i)) - half)
    p.setY(i, p.getY(i) + CURL * over * over)
  }
  geo.computeVertexNormals()
  return geo
}

function ribbon(length, depth, { half = L / 2, rail = 0.6 } = {}) {
  const bent = (geo) => curl(geo, half)
  const deck = outline(new THREE.Mesh(bent(new THREE.BoxGeometry(length, 0.16, depth, 40, 1, 1)), CONCRETE), { angle: 20 })
  const top = bent(new THREE.PlaneGeometry(length, depth, 40, 1).rotateX(-Math.PI / 2).translate(0, 0.08 + GAP, 0))
  deck.add(new THREE.Mesh(top, mat('walkways:surface', length, depth)))
  const railY = 0.08 + rail / 2
  const wall = outline(new THREE.Mesh(bent(new THREE.BoxGeometry(length, rail, 0.08, 40, 1, 1).translate(0, railY, -depth / 2)), CONCRETE), { angle: 20 })
  for (const side of [1, -1]) {
    const face = new THREE.PlaneGeometry(length, rail, 40, 1)
    if (side < 0) face.rotateY(Math.PI)
    wall.add(new THREE.Mesh(bent(face.translate(0, railY, -depth / 2 + side * (0.04 + GAP))), mat('walkways:parapet', length, rail)))
  }
  deck.add(wall)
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

// ── Walkways ─────────────────────────────────────────────
// The raised network: the pilot's deck, a stair core at its west end, and
// bridges to the decks of its two Planning neighbours, so you could walk a
// loop from block to block without touching the ground. Coordinates are the
// Planning estate's own; every existing deck in it sits at y = 4.

const DECK = 4
const CORE_W = 2.4, CORE_H = 8
// Spans are [x0, z0, x1, z1, y0, y1] (y defaults to deck level).
const NETWORK = {
  core: [-11.5, -8.25],
  spans: [
    [-9.5, -8.25, -10.3, -8.25],   // pilot deck → stair core
    [-11.5, -7.05, -11.5, 3.5],    // stair core → tall slab's deck
    [-1.5, 4.25, 1.05, 4.25],      // tall slab's deck, out past its stair tower...
    [0.3, 4.25, 0.3, 7.5],         // ...and across to the forward block's deck
    [13.8, 7.5, 13.8, -2.5],       // forward block's deck → pilot's stair tower
    [13.8, -5.5, 13.8, -7.5],      // pilot's stair tower → pilot deck
  ],
  ramp: [-12.7, -8.25, -22, -8.25, DECK, 0],   // stair core down to the ground
}
// Study 4's longer slab (x -12..16) pushes the core west; its back ribbons run
// into the core, and the return bridge lands on a front balcony ribbon.
const NETWORK_4 = {
  core: [-14.6, -8],
  spans: [
    [-14.6, -6.8, -14.6, 3.5],
    [-1.5, 4.25, 1.05, 4.25],
    [0.3, 4.25, 0.3, 7.5],
    [12.5, 7.5, 12.5, 0.8, DECK, (2 * H) / FLOORS],
  ],
  ramp: [-15.8, -8, -23, -8, DECK, 0],
}

const spanLength = ([x0, z0, x1, z1, y0 = DECK, y1 = y0]) => Math.hypot(x1 - x0, z1 - z0, y1 - y0)

// Lays a bridge (built centred along +x, deck top at y = 0) onto a span.
function placeSpan(obj, [x0, z0, x1, z1, y0 = DECK, y1 = y0]) {
  const run = Math.hypot(x1 - x0, z1 - z0)
  obj.position.set((x0 + x1) / 2, (y0 + y1) / 2 + 0.1, (z0 + z1) / 2)
  obj.rotation.set(0, Math.atan2(-(z1 - z0), x1 - x0), Math.atan2(y1 - y0, run))
  return obj
}

// Leg positions along a span: roughly every 4 units, none on short hops.
function legSpots(len) {
  const n = Math.round(len / 4)
  return Array.from({ length: Math.max(0, n - 1) }, (_, i) => -len / 2 + ((i + 1) * len) / n)
}

// 1 · Card bridge: a deck card, parapet cards glued to its edges, folded struts.
function cardBridge(len, { legH, seed }) {
  const g = new THREE.Group()
  const r = seeded(seed)
  const wob = (a) => (r() - 0.5) * 2 * a
  add(g, card('walkways:surface', len - 0.15, 1.5, { bow: 0.05 }), [0, -0.06, wob(0.04)], [-Math.PI / 2, 0, wob(0.01)])
  for (const side of [1, -1]) {
    add(g, card('walkways:parapet', len - 0.15, 0.6, { bow: 0.03 }), [0, 0.3, side * 0.78], [wob(0.02), side > 0 ? 0 : Math.PI, wob(0.01)])
  }
  if (legH) for (const x of legSpots(len)) add(g, card(null, 1.2, legH - 0.12, { bow: 0 }), [x + wob(0.1), -legH / 2, 0], [0, Math.PI / 2, wob(0.02)])
  return g
}

function cardCore() {
  const g = new THREE.Group()
  const t = 0.12, half = CORE_W / 2 + t / 2
  for (const [face, x, z, ry] of [
    ['walkways:core', half, 0, Math.PI / 2], ['walkways:core', -half, 0, -Math.PI / 2],
    ['walkways:core-stair', 0, half, 0], ['walkways:core-side', 0, -half, Math.PI],
  ]) add(g, card(face, CORE_W - 0.15, CORE_H, { bow: 0.04 }), [x, CORE_H / 2, z], [0, ry, 0])
  add(g, card(null, CORE_W + 0.4, CORE_W + 0.4, { bow: 0.03 }), [0.05, CORE_H + t / 2, -0.04], [-Math.PI / 2, 0, 0.04])
  return g
}

// 2 · Cut-out bridge: side flats cut to the outline of a Heygate bridge
// photographed side-on (legs and all), repeated along the span.
const BRIDGE = SILHOUETTES.bridge
const FASCIA_V = 0.386, TOP_V = 0.929      // fascia bottom and parapet top in the photo
function bridgeY(v, legH) {
  // The photo's own proportions above the deck; its legs stretched to reach the ground.
  return v >= FASCIA_V ? -0.45 + ((v - FASCIA_V) * 1.55) / (TOP_V - FASCIA_V) : -0.45 - ((FASCIA_V - v) / FASCIA_V) * (legH - 0.45)
}

function bridgeFlat(len, legH, t) {
  const g = new THREE.Group()
  const modules = Math.max(1, Math.round(len / 6))
  const mw = len / modules
  const polygon = legH ? BRIDGE.polygon : BRIDGE.polygon.filter(([, v]) => v >= FASCIA_V)
  const map = loadTexture('studies/bridge.jpg').base
  for (let i = 0; i < modules; i++) {
    const x0 = -len / 2 + i * mw
    const shape = new THREE.Shape(polygon.map(([u, v]) => new THREE.Vector2(x0 + u * mw, bridgeY(v, legH))))
    g.add(outline(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false }), CONCRETE), { angle: 20, doubled: true }))
    const capGeo = new THREE.ShapeGeometry(shape)
    const uv = capGeo.attributes.uv, pos = capGeo.attributes.position
    for (let k = 0; k < uv.count; k++) {
      const y = pos.getY(k)
      const v = y >= -0.45 ? FASCIA_V + ((y + 0.45) * (TOP_V - FASCIA_V)) / 1.55 : FASCIA_V - ((-0.45 - y) / (legH - 0.45)) * FASCIA_V
      uv.setXY(k, (pos.getX(k) - x0) / mw, v)
    }
    const cap = new THREE.Mesh(capGeo, photoMaterial(map))
    cap.position.z = t + GAP
    g.add(cap)
  }
  return g
}

function cutBridge(len, { legH }) {
  const g = new THREE.Group()
  const t = 0.2
  add(g, bridgeFlat(len, legH, t), [0, 0, 0.78 - t])
  add(g, bridgeFlat(len, legH, t), [0, 0, -0.78 + t], [0, Math.PI, 0])
  const deck = outline(new THREE.Mesh(new THREE.BoxGeometry(len, 0.2, 1.2), CONCRETE))
  const top = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.2), mat('walkways:surface', len, 1.2))
  top.rotation.x = -Math.PI / 2
  top.position.y = 0.1 + GAP
  deck.add(top)
  add(g, deck, [0, -0.1, 0])
  return g
}

function cutCore() {
  // Four flat slabs with the stairwell photos on their faces.
  const g = new THREE.Group()
  const t = 0.25
  for (const [face, x, z, ry] of [
    ['walkways:core', CORE_W / 2 - t, 0, Math.PI / 2], ['walkways:core', -CORE_W / 2 + t, 0, -Math.PI / 2],
    ['walkways:core-stair', 0, CORE_W / 2 - t, 0], ['walkways:core-side', 0, -CORE_W / 2 + t, Math.PI],
  ]) {
    const slab = new THREE.Group()
    slab.add(outline(new THREE.Mesh(new THREE.BoxGeometry(CORE_W, CORE_H, t).translate(0, CORE_H / 2, t / 2), CONCRETE), { doubled: true }))
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(CORE_W, CORE_H), mat(face, CORE_W, CORE_H))
    photo.position.set(0, CORE_H / 2, t + GAP)
    slab.add(photo)
    add(g, slab, [x, 0, z], [0, ry, 0])
  }
  return g
}

// 3 · Rough bridge: short planks laid end to end, sagging between the ends
// and a little out of line, on leaning posts.
function roughBridge(len, { legH, seed }) {
  const g = new THREE.Group()
  const r = seeded(seed)
  const wob = (a) => (r() - 0.5) * 2 * a
  const n = Math.max(1, Math.ceil(len / 2.6))
  const pl = len / n
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + pl * (i + 0.5)
    const sag = -0.35 * Math.sin(Math.PI * ((i + 0.5) / n))
    add(g, roughBox(pl + 0.06, 0.22, 1.5, jitterer(seed * 10 + i, 0.07), { faces: { py: [mat('walkways:surface', pl, 1.5)] } }),
      [x, sag - 0.11, wob(0.08)], [wob(0.02), wob(0.025), wob(0.03)])
    for (const side of [1, -1]) {
      const para = mat('walkways:parapet', pl, 0.55)
      add(g, roughBox(pl + 0.04, 0.55, 0.07, jitterer(seed * 10 + 50 + i + side, 0.03), { faces: { pz: [para], nz: [para] } }),
        [x + wob(0.05), sag + 0.28 + wob(0.05), side * 0.74], [wob(0.03), wob(0.02), wob(0.03)])
    }
    if (legH && i % 2 === 1) {
      add(g, roughBox(0.28, legH + sag - 0.2, 0.28, jitterer(seed * 10 + 90 + i, 0.05), { lean: wob(0.04) }), [x, (sag - 0.2 - legH) / 2, 0])
    }
  }
  return g
}

function roughCore() {
  return add(new THREE.Group(), roughBox(CORE_W, CORE_H, CORE_W, jitterer(300, 0.12), {
    lean: 0.03,
    faces: {
      px: [mat('walkways:core', CORE_W, CORE_H)], nx: [mat('walkways:core', CORE_W, CORE_H)],
      pz: [mat('walkways:core-stair', CORE_W, CORE_H)], nz: [mat('walkways:core-side', CORE_W, CORE_H)],
    },
  }), [0, CORE_H / 2, 0], [0, 0.05, 0])
}

// 4 · Ribbon bridge: a deck ribbon that overshoots its landings and curls,
// held up on tall thin pylons.
function ribbonBridge(len, { legH }) {
  const g = new THREE.Group()
  add(g, ribbon(len + 3, 1.8, { half: len / 2, rail: 0.9 }), [0, -0.08, 0])
  if (legH) {
    for (const x of legSpots(len)) add(g, outline(new THREE.Mesh(new THREE.BoxGeometry(0.18, legH + 1.5, 0.18), CONCRETE)), [x, -legH / 2 + 0.75, 0])
  }
  return g
}

function ribbonCore() {
  // A tall core with fins, rising past everything else.
  const g = new THREE.Group()
  const h = CORE_H + 3
  const core = outline(new THREE.Mesh(new THREE.BoxGeometry(CORE_W, h, CORE_W), CONCRETE), { doubled: true })
  for (const [face, pos, ry] of [
    ['walkways:core', [CORE_W / 2 + GAP, 0, 0], Math.PI / 2], ['walkways:core', [-CORE_W / 2 - GAP, 0, 0], -Math.PI / 2],
    ['walkways:core-stair', [0, 0, CORE_W / 2 + GAP], 0], ['walkways:core-side', [0, 0, -CORE_W / 2 - GAP], Math.PI],
  ]) {
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(CORE_W, h), mat(face, CORE_W, h))
    photo.position.set(...pos)
    photo.rotation.y = ry
    core.add(photo)
  }
  add(g, core, [0, h / 2, 0])
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    add(g, outline(new THREE.Mesh(new THREE.BoxGeometry(0.12, h + 0.6, 0.6), CONCRETE)), [x * (CORE_W / 2 + 0.06), (h + 0.6) / 2, z * 0.6])
  }
  return g
}

const WALKWAY_STYLES = {
  1: [cardBridge, cardCore], 2: [cutBridge, cutCore], 3: [roughBridge, roughCore], 4: [ribbonBridge, ribbonCore],
}

function walkways(study) {
  const [bridge, core] = WALKWAY_STYLES[study]
  const net = study === 4 ? NETWORK_4 : NETWORK
  const g = new THREE.Group()
  const level = (s) => (s[4] ?? DECK) === (s[5] ?? s[4] ?? DECK)
  net.spans.forEach((span, i) => {
    g.add(placeSpan(bridge(spanLength(span), { legH: level(span) ? DECK + 0.1 : 0, seed: 100 + i }), span))
  })
  g.add(placeSpan(bridge(spanLength(net.ramp), { legH: 0, seed: 200 }), net.ramp))
  add(g, core(), [net.core[0], 0, net.core[1]])
  g.traverse((o) => { if (o.isMesh || o.isLine) o.userData.constructionPhase = 4 })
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
      // The walkway network lives in the estate's own coordinates.
      const net = walkways(n)
      pilot.parent.add(net)
      built[n] = [g, net]
    }
    pilot.visible = n === 0
    built.forEach((parts, i) => { if (parts) parts.forEach((p) => { p.visible = i === n }) })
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
