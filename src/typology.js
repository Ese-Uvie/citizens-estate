import * as THREE from 'three'
import { COLORS, getMaterial } from './palette.js'
import { skinMaterial, ownCopyMaterial, edgeMaterial, registerSkinnedBody } from './archive-skin.js'

// ── Exaggerated typology ─────────────────────────────────
// Every block is drawn as a caricature of a deck-access slab rather than a
// survey of one: bays repeated harder, cross-wall fins marching along the
// front, walkway decks pulled out into ribbons on every floor that run past
// the ends and curl up, stair towers pushed above the roof. Faces carry the
// block's archive photos (tools/archive-skin/<block>.json); ribbons carry
// the wet walkway set (tools/archive-skin/walkways.json).
//
// Blocks are built in a canonical frame: long axis along x, decks on the
// back (-z), front (+z) facing out. Wings that are deeper than they are wide
// are turned so their decks face the courtyard (cfg.deckSide).
//
// The estates are tightly packed, so each block checks its neighbours'
// footprints: ribbons shrink or drop where the gap is too narrow, overshoots
// shorten, and stair towers are left off where they'd run into a neighbour.

const GAP = 0.015
const CURL = 0.06                   // how hard ribbons curl up past the ends
const OVERSHOOT_BACK = 5, OVERSHOOT_FRONT = 2
const BACK_DECK = 2, FRONT_DECK = 1, MIN_DECK = 0.8   // deck depths
const FIN_STEP = 3.2, FIN_DEPTH = 0.5     // every other bay, so the photos show between
const STAIR_W = 1.6, STAIR_D = 3, TOWER_RISE = 2.5
const ROOF_OVERHANG = 0.75

// Misregistration in the linework: a faint second print of edges, off by a hair.
const OFFSET_INK = new THREE.LineBasicMaterial({ color: 0xA8432C, transparent: true, opacity: 0.5 })
const INK_SHIFT = new THREE.Vector3(0.05, 0.035, 0.04)

export function outline(mesh, { doubled = false, angle = 10 } = {}) {
  const geo = new THREE.EdgesGeometry(mesh.geometry, angle)
  mesh.add(new THREE.LineSegments(geo, edgeMaterial))
  if (doubled) {
    const ghost = new THREE.LineSegments(geo, OFFSET_INK)
    ghost.position.copy(INK_SHIFT)
    mesh.add(ghost)
  }
  return mesh
}

// A face texture repeated `times` across its face: narrower, more insistent bays.
function repeatedPhoto(skin, face, times) {
  if (times <= 1) return skinMaterial(skin, face, 1, 1)
  return ownCopyMaterial(`${skin}-${face}.webp`, (map) => {
    map.wrapS = THREE.RepeatWrapping
    map.repeat.x = times
  })
}

// 'walkways:surface' is a face of the walkway set; anything else a face of `skin`.
function faceMaterial(skin, face, w, h) {
  const [s, key] = face.includes(':') ? face.split(':') : [skin, face]
  return skinMaterial(s, key, w, h)
}

function place(parent, obj, [x, y, z] = [0, 0, 0], ry = 0, phase) {
  obj.position.set(x, y, z)
  obj.rotation.y = ry
  if (phase !== undefined) obj.traverse((o) => { if (o.isMesh || o.isLine) o.userData.constructionPhase = phase })
  parent.add(obj)
  return obj
}

// ── Ribbons ──────────────────────────────────────────────

// Straight between -half and +half along x, curling up beyond.
function curl(geo, half) {
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const over = Math.max(0, Math.abs(p.getX(i)) - half)
    p.setY(i, p.getY(i) + CURL * over * over)
  }
  geo.computeVertexNormals()
  return geo
}

// A deck ribbon from x0 to x1 (deck top at y = 0, parapet on the -z edge),
// curling up wherever it runs past ±half.
export function ribbon(x0, x1, depth, { half = (x1 - x0) / 2, rail = 0.6, concrete, surface = 'surface' } = {}) {
  const length = x1 - x0, mid = (x0 + x1) / 2
  const segs = Math.max(8, Math.round(length * 1.5))
  const bent = (geo) => curl(geo.translate(mid, 0, 0), half)
  const deck = outline(new THREE.Mesh(bent(new THREE.BoxGeometry(length, 0.16, depth, segs, 1, 1).translate(0, -0.08, 0)), concrete), { angle: 20 })
  const top = bent(new THREE.PlaneGeometry(length, depth, segs, 1).rotateX(-Math.PI / 2).translate(0, GAP, 0))
  deck.add(new THREE.Mesh(top, faceMaterial(null, `walkways:${surface}`, length, depth)))
  const railY = rail / 2
  const wall = outline(new THREE.Mesh(bent(new THREE.BoxGeometry(length, rail, 0.08, segs, 1, 1).translate(0, railY, -depth / 2)), concrete), { angle: 20 })
  for (const side of [1, -1]) {
    const face = new THREE.PlaneGeometry(length, rail, segs, 1)
    if (side < 0) face.rotateY(Math.PI)
    wall.add(new THREE.Mesh(bent(face.translate(0, railY, -depth / 2 + side * (0.04 + GAP))), faceMaterial(null, 'walkways:parapet', length, rail)))
  }
  deck.add(wall)
  return deck
}

// ── Footprints ───────────────────────────────────────────
// Rectangles are [x0, x1, z0, z1]. A block's frame is turned by `rotation`
// (0 or ±π/2) about its centre (cx, cz) in the estate.

const overlaps = (a, b, m = 0.25) => a[0] < b[1] + m && a[1] > b[0] - m && a[2] < b[3] + m && a[3] > b[2] - m

export function blockShape(cfg) {
  const along = cfg.depth > cfg.width
  const length = cfg.length || Math.max(cfg.width, cfg.depth)
  const depth = Math.min(cfg.width, cfg.depth)
  const rotation = along ? (cfg.deckSide > 0 ? -Math.PI / 2 : Math.PI / 2) : 0
  return { along, length, depth, rotation }
}

// Estate footprint of a block's body.
function footprint(cfg) {
  const { along, length, depth } = blockShape(cfg)
  const [hx, hz] = along ? [depth / 2, length / 2] : [length / 2, depth / 2]
  return [cfg.x - hx, cfg.x + hx, cfg.z - hz, cfg.z + hz]
}

// An estate rectangle expressed in a block's own frame.
function toFrame([x0, x1, z0, z1], cfg, rotation) {
  const dx0 = x0 - cfg.x, dx1 = x1 - cfg.x, dz0 = z0 - cfg.z, dz1 = z1 - cfg.z
  if (rotation === 0) return [dx0, dx1, dz0, dz1]
  // Frame → estate is (fx, fz) → (fz, -fx) for +π/2 and (-fz, fx) for -π/2.
  return rotation > 0 ? [-dz1, -dz0, dx0, dx1] : [dz0, dz1, -dx1, -dx0]
}

// ── Blocks ───────────────────────────────────────────────

// Builds the typology for one block into `frame` (already positioned at the
// block's centre). `others` are the other blocks in the estate. Returns the
// shape, plus the decks it ended up with so the walkway network can find them.
export function buildTypology(frame, cfg, others) {
  const { skin, height: H, windowRows } = cfg
  const { along, length: L, depth: D, rotation } = blockShape(cfg)
  frame.rotation.y = rotation
  const concrete = getMaterial(cfg.concreteColor || COLORS.concrete)
  // Neighbours' footprints in this block's frame, with their heights.
  const neighbours = others.filter((o) => o !== cfg).map((o) => ({ rect: toFrame(footprint(o), cfg, rotation), height: o.height }))
  // Is a rectangle clear of every neighbour that reaches up to height y?
  // (Merged junctions share faces, so only real overlaps count: margin 0.)
  const blocked = (rect, y = 0, margin = 0.25) =>
    neighbours.some((n) => n.height + 0.3 > y && overlaps(rect, n.rect, margin))
  // How far a ribbon can run past each end before hitting something.
  const overshoot = (zMin, zMax, y, max) => [-1, 1].map((end) => {
    for (let o = max; o > 0; o--) {
      const rect = end > 0 ? [L / 2, L / 2 + o, zMin, zMax] : [-L / 2 - o, -L / 2, zMin, zMax]
      if (!blocked(rect, y)) return o
    }
    return 0
  })
  // The best deck that fits off `face` at height y: as deep as possible (up
  // to `want`), and where a neighbour cuts across it, the longest clear run.
  // Returns { depth, x0, x1 } or null.
  const deckRun = (face, side, want, y) => {
    for (const depth of [want, 1.5, 1.2, 1, MIN_DECK].filter((d) => d <= want)) {
      const z0 = Math.min(face, face + side * depth), z1 = Math.max(face, face + side * depth)
      let runs = [[-L / 2, L / 2]]
      for (const n of neighbours) {
        const [nx0, nx1, nz0, nz1] = n.rect
        if (n.height + 0.3 <= y || nz1 <= z0 || nz0 >= z1) continue
        runs = runs.flatMap(([a, b]) => [[a, Math.min(b, nx0 - 0.2)], [Math.max(a, nx1 + 0.2), b]]).filter(([a, b]) => b - a > 0.01)
      }
      const [best] = runs.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))
      if (best && best[1] - best[0] >= Math.max(4, L * 0.4)) return { depth, x0: best[0], x1: best[1] }
    }
    return null
  }

  // Body, with the archive photos on it.
  const body = outline(new THREE.Mesh(new THREE.BoxGeometry(L, H, D), concrete), { doubled: true })
  const origLong = along ? cfg.depth : cfg.width
  const times = Math.max(1, Math.round((2 * L) / origLong))
  const [longFront, longBack, shortEnd] = along ? ['end', 'end', 'front'] : ['front', 'back', 'end']
  const faces = [
    [repeatedPhoto(skin, longFront, times), L, [0, 0, D / 2 + GAP], 0],
    [repeatedPhoto(skin, longBack, times), L, [0, 0, -D / 2 - GAP], Math.PI],
    [skinMaterial(skin, shortEnd, D, H), D, [L / 2 + GAP, 0, 0], Math.PI / 2],
    [skinMaterial(skin, along ? 'back' : 'end', D, H), D, [-L / 2 - GAP, 0, 0], -Math.PI / 2],
  ]
  for (const [mat, w, pos, ry] of faces) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, H), mat)
    plane.position.set(...pos)
    plane.rotation.y = ry
    body.add(plane)
  }
  place(frame, body, [0, H / 2, 0], 0, 2)

  // Roof slab with a sampled material, not a picture.
  const roof = outline(new THREE.Mesh(new THREE.BoxGeometry(L + 2 * ROOF_OVERHANG, 0.4, D + 2 * ROOF_OVERHANG), concrete))
  const roofTop = new THREE.Mesh(new THREE.PlaneGeometry(L + 2 * ROOF_OVERHANG, D + 2 * ROOF_OVERHANG),
    skinMaterial(skin, 'roof', L + 2 * ROOF_OVERHANG, D + 2 * ROOF_OVERHANG))
  roofTop.rotation.x = -Math.PI / 2
  roofTop.position.y = 0.2 + GAP
  roof.add(roofTop)
  place(frame, roof, [0, H + 0.2, 0], 0, 3)

  // Cross-wall fins: deeper bays, where nothing stands in front of the block.
  const fins = !blocked([-L / 2, L / 2, D / 2, D / 2 + FIN_DEPTH], 0, 0.1)
  if (fins) {
    for (let x = -L / 2 + FIN_STEP; x < L / 2 - 0.1; x += FIN_STEP) {
      if (cfg.essayId && Math.abs(x) < 1.7) continue   // gap for the essay entrance
      place(frame, outline(new THREE.Mesh(new THREE.BoxGeometry(0.14, H + 0.3, FIN_DEPTH), concrete)), [x, (H + 0.3) / 2, D / 2 + FIN_DEPTH / 2], 0, 4)
    }
  }

  // Ribbon decks at each floor line (one part-way up on single-storey
  // blocks), back and front, each level checked against the neighbours.
  const levels = windowRows > 1 ? Array.from({ length: windowRows - 1 }, (_, i) => ((i + 1) * H) / windowRows) : [H * 0.55]
  const decks = []
  if (cfg.decks !== false) {
    const frontFace = D / 2 + (fins ? FIN_DEPTH : 0)
    for (const y of levels) {
      // Access decks run along the back at every floor. The front gets one
      // low balcony ribbon only, and above it the wall is left as a photo wall.
      const sides = [[-1, -D / 2, BACK_DECK, OVERSHOOT_BACK]]
      if (y === levels[0]) sides.push([1, frontFace, FRONT_DECK, OVERSHOOT_FRONT])
      for (const [side, face, want, max] of sides) {
        const run = deckRun(face, side, want, y)
        if (!run) continue
        const { depth } = run
        const z = face + (side * depth) / 2
        // Run on past an end only where the deck reaches it unobstructed.
        // Low decks overshoot less: curling up near the ground they read as ramps.
        let [oL, oR] = overshoot(z - depth / 2, z + depth / 2, y, y < 3 ? Math.min(max, 2) : max)
        if (run.x0 > -L / 2) oL = 0
        if (run.x1 < L / 2) oR = 0
        const x0 = Math.max(run.x0, -L / 2) - oL, x1 = Math.min(run.x1, L / 2) + oR
        // Ribbons are built with their parapet on -z; front ones are turned round.
        const opts = { half: L / 2, concrete, surface: cfg.walkSurface }
        const deck = side < 0 ? ribbon(x0, x1, depth, opts) : ribbon(-x1, -x0, depth, opts)
        place(frame, deck, [0, y, z], side < 0 ? 0 : Math.PI, 4)
        decks.push({ y, z, depth, x0, x1, side })
        // Long overshoots get a pylon near each free end, so they don't float.
        for (const [over, end] of [[oL, -1], [oR, 1]]) {
          if (over < 2) continue
          const px = end * (L / 2 + over * 0.55)
          const lift = CURL * (over * 0.55) ** 2
          place(frame, outline(new THREE.Mesh(new THREE.BoxGeometry(0.16, y + lift, 0.16), concrete)), [px, (y + lift) / 2, z], 0, 4)
        }
      }
    }
  }

  // Stair towers at the ends, pushed above the roof, where there's room.
  const towers = []
  if (H > 5) {
    const towerH = H + TOWER_RISE
    for (const end of [1, -1]) {
      const cx = end * (L / 2 + STAIR_W / 2 + 0.1)
      if (blocked([cx - STAIR_W / 2, cx + STAIR_W / 2, -STAIR_D / 2, STAIR_D / 2], 0)) continue
      const tower = outline(new THREE.Mesh(new THREE.BoxGeometry(STAIR_W, towerH, STAIR_D), concrete), { doubled: true })
      for (const [face, fw, pos, ry] of [
        ['stair-side', STAIR_D, [end * (STAIR_W / 2 + GAP), 0, 0], end * Math.PI / 2],
        ['stair-front', STAIR_W, [0, 0, STAIR_D / 2 + GAP], 0],
        ['stair-front', STAIR_W, [0, 0, -STAIR_D / 2 - GAP], Math.PI],
      ]) {
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(fw, towerH), skinMaterial(skin, face, fw, towerH))
        plane.position.set(...pos)
        plane.rotation.y = ry
        tower.add(plane)
      }
      place(frame, tower, [cx, towerH / 2, 0], 0, 4)
      towers.push(cx)
    }
  }

  // Each deck's outer parapet, for overlay banners to hang from: the straight
  // run along the block, in the body's own coordinates.
  const parapets = decks.map((d) => ({
    x0: Math.max(d.x0, -L / 2), x1: Math.min(d.x1, L / 2),
    top: d.y + 0.6 - H / 2, bottom: Math.max(0.2, d.y - 1.6) - H / 2,
    z: d.z + d.side * d.depth / 2, side: d.side,
  })).filter((p) => p.x1 - p.x0 > 3)
  registerSkinnedBody(skin, body, { floors: windowRows, parapets })

  return { along, length: L, depth: D, rotation, fins, decks, towers }
}

// ── Walkway network ──────────────────────────────────────
// Bridges between the blocks' decks, a stair core and a ramp to the ground,
// in the same language: ribbons that overshoot their landings and curl, held
// up on tall thin pylons. Spans are [x0, z0, x1, z1, y0, y1] in estate space.

const CORE_W = 2.4

function spanLength([x0, z0, x1, z1, y0, y1 = y0]) {
  return Math.hypot(x1 - x0, z1 - z0, y1 - y0)
}

function bridge(span, concrete, surface) {
  const [x0, z0, x1, z1, y0, y1 = y0] = span
  const len = spanLength(span)
  const g = new THREE.Group()
  g.add(ribbon(-len / 2 - 1.5, len / 2 + 1.5, 1.8, { half: len / 2, rail: 0.9, concrete, surface }))
  if (y0 === y1) {
    // Pylons roughly every 4 units, none on short hops.
    const n = Math.round(len / 4)
    for (let i = 1; i < n; i++) {
      const x = -len / 2 + (i * len) / n
      g.add(outline(new THREE.Mesh(new THREE.BoxGeometry(0.18, y0 + 1.5, 0.18).translate(x, (1.5 - y0) / 2, 0), concrete)))
    }
  }
  const run = Math.hypot(x1 - x0, z1 - z0)
  g.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  g.rotation.set(0, Math.atan2(-(z1 - z0), x1 - x0), Math.atan2(y1 - y0, run))
  return g
}

function stairCore(height, concrete) {
  // A tall core with fins, rising past everything around it.
  const g = new THREE.Group()
  const core = outline(new THREE.Mesh(new THREE.BoxGeometry(CORE_W, height, CORE_W), concrete), { doubled: true })
  for (const [face, pos, ry] of [
    ['walkways:core', [CORE_W / 2 + GAP, 0, 0], Math.PI / 2], ['walkways:core', [-CORE_W / 2 - GAP, 0, 0], -Math.PI / 2],
    ['walkways:core-stair', [0, 0, CORE_W / 2 + GAP], 0], ['walkways:core-side', [0, 0, -CORE_W / 2 - GAP], Math.PI],
  ]) {
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(CORE_W, height), faceMaterial(null, face, CORE_W, height))
    photo.position.set(...pos)
    photo.rotation.y = ry
    core.add(photo)
  }
  place(g, core, [0, height / 2, 0])
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    place(g, outline(new THREE.Mesh(new THREE.BoxGeometry(0.12, height + 0.6, 0.6), concrete)), [x * (CORE_W / 2 + 0.06), (height + 0.6) / 2, z * 0.6])
  }
  return g
}

// network: { spans: [...], cores: [[x, z, height], ...], ramps: [...] }
export function buildWalkways(network, concreteColor, surface = 'surface') {
  const concrete = getMaterial(concreteColor || COLORS.concrete)
  const g = new THREE.Group()
  for (const span of [...network.spans, ...(network.ramps || [])]) g.add(bridge(span, concrete, surface))
  for (const [x, z, h] of network.cores || []) place(g, stairCore(h, concrete), [x, 0, z])
  g.traverse((o) => { if (o.isMesh || o.isLine) o.userData.constructionPhase = 4 })
  return g
}
