import * as THREE from 'three'
import OVERLAYS from './archive-overlays.json'

// ── Archive skin ─────────────────────────────────────────
// Photocopied archive photographs pasted onto a block's faces: the archive
// standing in for the estate. Textures are made by tools/archive_skin.py from
// the per-block specs in tools/archive-skin/; credits are in sources/credits.md.
//
// Each photo is a thin plane laid just proud of the face it covers rather
// than a material on the box itself. The essay effects clone and swap
// `mesh.material` freely, which only works with one material per mesh.

const TEXTURE_DIR = './textures/archive/'
const OVERLAY_DIR = TEXTURE_DIR + 'overlays/'
const SKIN_GAP = 0.015          // how far a photo sits off its face
const EDGE_COLOR = 0x2A2622     // linework so the form still reads
const SELF_LIGHT = 0.3          // keeps photos legible on faces in shade
const PLACEHOLDER = 0x9C9488     // concrete grey shown until a face's photo loads

// Faces that repeat along their length instead of being cropped to fit.
const TILED = new Set(['deck', 'parapet', 'mural', 'fascia'])
// Faces covered in a seamless material swatch (grain and colour sampled from
// a photo, no picture) repeated both ways, one swatch per MATERIAL_UNITS.
const MATERIALS = new Set(['roof', 'surface'])
const MATERIAL_UNITS = 3

const loader = new THREE.TextureLoader()
const textures = new Map()
export const edgeMaterial = new THREE.LineBasicMaterial({ color: EDGE_COLOR })

// Each skinned block's body, so overlays can find it once the estates are placed.
const skinnedBodies = new Map()

// Blocks built elsewhere (src/typology.js) register their bodies here too.
// `floors` lets overlays sit between the decks on each storey.
// `parapets` are deck parapets overlays can hang from as banners.
export function registerSkinnedBody(skin, body, { floors, parapets = [] } = {}) {
  body.userData.floors = floors
  body.userData.parapets = parapets
  skinnedBodies.set(skin, body)
}

// One load per file. `whenLoaded` runs now if the image is in, else on load.
export function loadTexture(file) {
  let entry = textures.get(file)
  if (!entry) {
    const waiting = []
    const base = loader.load(TEXTURE_DIR + file, () => waiting.splice(0).forEach((fn) => fn()))
    base.colorSpace = THREE.SRGBColorSpace
    base.anisotropy = 8      // decks are often seen at a grazing angle in walkway views
    entry = { base, whenLoaded: (fn) => (base.image?.width ? fn() : waiting.push(fn)) }
    textures.set(file, entry)
  }
  return entry
}

// Every photo material, so the lighting can lift them all when the scene
// darkens (winter): photographs stay legible as photographs.
const selfLit = new Set()
let selfLight = SELF_LIGHT
function track(material) {
  material.emissiveIntensity = selfLight
  selfLit.add(material)
  return material
}
export function setSelfLight(v) {
  if (Math.abs(v - selfLight) < 0.005) return
  selfLight = v
  for (const m of selfLit) m.emissiveIntensity = v
}

function photoMaterial(map) {
  return track(new THREE.MeshLambertMaterial({ map, emissive: 0xFFFFFF, emissiveMap: map }))
}

// A material with its own copy of a texture (sharing the image), for faces
// that set their own repeat. three.js flags every copy for upload, so a copy
// made before the image arrives would be uploaded with nothing in it, every
// frame until load. Instead the face shows plain concrete until the image is
// in, then gets its copy. `setup(map, image)` sets wrapping and repeat.
export function ownCopyMaterial(file, setup) {
  const { base, whenLoaded } = loadTexture(file)
  const material = track(new THREE.MeshLambertMaterial({ color: PLACEHOLDER }))
  whenLoaded(() => {
    const map = base.clone()
    setup(map, base.image)
    material.color.set(0xFFFFFF)
    material.emissive.set(0xFFFFFF)
    material.map = material.emissiveMap = map
    material.needsUpdate = true
  })
  return material
}

export function skinMaterial(skin, face, faceW, faceH) {
  const file = `${skin}-${face}.webp`
  if (TILED.has(face)) {
    // Tile across the face at the photo's own proportions, never stretched.
    return ownCopyMaterial(file, (map, image) => {
      map.wrapS = THREE.RepeatWrapping
      map.repeat.x = faceW / (faceH * image.width / image.height)
    })
  }
  if (MATERIALS.has(face)) {
    return ownCopyMaterial(file, (map) => {
      map.wrapS = map.wrapT = THREE.RepeatWrapping
      map.repeat.set(faceW / MATERIAL_UNITS, faceH / MATERIAL_UNITS)
    })
  }
  return photoMaterial(loadTexture(file).base)
}

// Where each box face sits and which way it points, for a box w × h × d.
const FACES = {
  pz: (w, h, d) => ({ size: [w, h], pos: [0, 0, d / 2 + SKIN_GAP], rot: [0, 0, 0] }),
  nz: (w, h, d) => ({ size: [w, h], pos: [0, 0, -d / 2 - SKIN_GAP], rot: [0, Math.PI, 0] }),
  px: (w, h, d) => ({ size: [d, h], pos: [w / 2 + SKIN_GAP, 0, 0], rot: [0, Math.PI / 2, 0] }),
  nx: (w, h, d) => ({ size: [d, h], pos: [-w / 2 - SKIN_GAP, 0, 0], rot: [0, -Math.PI / 2, 0] }),
  py: (w, h, d) => ({ size: [w, d], pos: [0, h / 2 + SKIN_GAP, 0], rot: [-Math.PI / 2, 0, 0] }),
}

// Pastes photos onto a box mesh. `faces` maps a box face (pz, nz, px, nx,
// py) to a texture key from the block's spec. Planes are children of the
// mesh, so they follow it through the construction animation.
export function skinBox(mesh, skin, faces) {
  const { width: w, height: h, depth: d } = mesh.geometry.parameters
  const phase = mesh.userData.constructionPhase
  for (const [side, face] of Object.entries(faces)) {
    const { size, pos, rot } = FACES[side](w, h, d)
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(...size), skinMaterial(skin, face, ...size))
    plane.position.set(...pos)
    plane.rotation.set(...rot)
    plane.receiveShadow = true
    plane.userData.constructionPhase = phase
    mesh.add(plane)
  }

  // Edges drawn just outside the photos so they aren't hidden behind them.
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), edgeMaterial)
  edges.scale.set((w + 3 * SKIN_GAP) / w, (h + 3 * SKIN_GAP) / h, (d + 3 * SKIN_GAP) / d)
  edges.userData.constructionPhase = phase
  mesh.add(edges)
}

// Skins a slab block. `parts` holds the meshes createSlabBlock built; any
// that a block doesn't have (no walkway on short blocks, say) are skipped.
export function addArchiveSkin(skin, { body, roof, stair, walk, walkRail }) {
  skinnedBodies.set(skin, body)
  // 'end' covers both ±x faces: the short ends on most blocks, the long sides
  // on wings that are deeper than they are wide. The roof slab hides the top
  // of the body, and a stair tower's inner face is against the end wall, so
  // neither is skinned.
  skinBox(body, skin, { pz: 'front', nz: 'back', px: 'end', nx: 'end' })
  skinBox(roof, skin, { py: 'roof' })
  if (stair) skinBox(stair, skin, { px: 'stair-side', pz: 'stair-front', nz: 'stair-front' })
  if (walk) skinBox(walk, skin, { py: 'deck' })
  if (walkRail) skinBox(walkRail, skin, { pz: 'parapet', nz: 'parapet' })
}

// ── Overlays ─────────────────────────────────────────────
// Torn-paper fragments (protest slogans, signs, graffiti characters) pasted
// onto the blocks. Placements come from tools/archive-overlays.json via
// src/archive-overlays.json. A fragment goes first where a real one would:
// hung as a banner from a deck parapet (the outermost surface on these
// blocks, so it can be read), and otherwise pasted on a wall between the
// decks. Either way it must be visible from the overview: the centre and at
// least two corners have a clear line to the camera.

// Direction to the overview camera (azimuth 45°, elevation 38°; see camera.js).
const OVERVIEW_EL = 38 * Math.PI / 180
const TO_CAMERA = new THREE.Vector3(Math.cos(OVERVIEW_EL) * Math.SQRT1_2, Math.sin(OVERVIEW_EL), Math.cos(OVERVIEW_EL) * Math.SQRT1_2)
const VIEW = new THREE.Vector3(1, 0, 1).normalize()
const NORMALS = {
  pz: new THREE.Vector3(0, 0, 1), nz: new THREE.Vector3(0, 0, -1),
  px: new THREE.Vector3(1, 0, 0), nx: new THREE.Vector3(-1, 0, 0),
}
// Spots tried across (u) and up (v) a surface.
const TRY_U = [0.15, 0.3, 0.5, 0.7, 0.85]
const TRY_V = [0.25, 0.5, 0.75]
const BANNER_GAP = 0.08          // banners hang just clear of the parapet face

// Every surface of a block a fragment could go on, banners first.
function surfaces(body) {
  const { width: w, height: h, depth: d } = body.geometry.parameters
  const facing = (n) => n.clone().transformDirection(body.matrixWorld).dot(VIEW)
  const out = []
  for (const [i, p] of (body.userData.parapets || []).entries()) {
    const f = facing(new THREE.Vector3(0, 0, p.side))
    if (f <= 0.05) continue
    out.push({ key: 'parapet' + i, banner: true, facing: f, size: [p.x1 - p.x0, p.top - p.bottom],
      pos: [(p.x0 + p.x1) / 2, (p.top + p.bottom) / 2, p.z + p.side * BANNER_GAP], rot: [0, p.side < 0 ? Math.PI : 0, 0] })
  }
  for (const side of Object.keys(NORMALS)) {
    const f = facing(NORMALS[side])
    if (f <= 0.05) continue
    const { size, pos, rot } = FACES[side](w, h, d)
    out.push({ key: side, banner: false, facing: f, size, pos, rot })
  }
  // Banners first, then walls; within each, the most square-on first.
  return out.sort((a, b) => (b.banner - a.banner) || (b.facing - a.facing))
}

// Called once the estates are rotated into place, with the group to test
// sight lines against.
export function addArchiveOverlays(root) {
  const occluders = []
  // Thin upright fins and pylons are seen past, not through: a fragment
  // glimpsed between them still counts as visible.
  const size = new THREE.Vector3()
  root.traverseVisible((o) => {
    if (!o.isMesh) return
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
    o.geometry.boundingBox.getSize(size)
    if ((size.x < 0.2 || size.z < 0.2) && size.y > 1) return
    occluders.push(o)
  })
  const ray = new THREE.Raycaster()
  const point = new THREE.Vector3()
  const frames = new Map()  // block + surface -> { frame, placed: [rects] }

  const seen = (frame, x, y) => {
    ray.set(frame.localToWorld(point.set(x, y, 2 * SKIN_GAP)), TO_CAMERA)
    return ray.intersectObjects(occluders, false).length === 0
  }

  for (const o of OVERLAYS) {
    const body = skinnedBodies.get(o.block)
    if (!body) continue

    let spot = null
    for (const surface of surfaces(body)) {
      const key = o.block + surface.key
      if (!frames.has(key)) {
        const frame = new THREE.Object3D()
        frame.position.set(...surface.pos)
        frame.rotation.set(...surface.rot)
        body.add(frame)
        frame.updateMatrixWorld(true)
        frames.set(key, { frame, placed: [] })
      }
      const f = frames.get(key)
      const [fw, fh] = surface.size
      let height, tryV
      if (surface.banner) {
        // Hung from the parapet top: as tall as the drop allows.
        height = Math.min(o.width / o.aspect, fh)
        tryV = [1]
      } else {
        // On a wall with decks at every floor, within a storey, between decks.
        const floors = body.userData.floors
        const storey = floors > 1 ? fh / floors : fh
        height = Math.min(o.width / o.aspect, floors > 1 ? storey * 0.65 : fh * 0.8)
        tryV = floors > 1 ? Array.from({ length: floors }, (_, k) => (k + 0.5) / floors) : TRY_V
      }
      const width = Math.min(height * o.aspect, fw * 0.9)
      const fragH = width / o.aspect
      const clampX = (u) => THREE.MathUtils.clamp((u - 0.5) * fw, -(fw - width) / 2, (fw - width) / 2)
      const clampY = (v) => THREE.MathUtils.clamp((v - 0.5) * fh, -(fh - fragH) / 2, (fh - fragH) / 2)
      const tries = [[o.u, tryV[0]], ...TRY_U.flatMap((u) => tryV.map((v) => [u, v]))]
        .sort((a, b) => Math.hypot(a[0] - o.u, a[1] - o.v) - Math.hypot(b[0] - o.u, b[1] - o.v))
      for (const [u, v] of tries) {
        const x = clampX(u), y = clampY(v)
        const rect = [x - width / 2 - 0.3, y - fragH / 2, x + width / 2 + 0.3, y + fragH / 2]
        if (f.placed.some((r) => rect[0] < r[2] && rect[2] > r[0] && rect[1] < r[3] && rect[3] > r[1])) continue
        const corners = [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]
        if (seen(f.frame, x, y) && corners.filter(([cx, cy]) => seen(f.frame, x + cx * width, y + cy * fragH)).length >= 2) {
          spot = { f, x, y, width, fragH, rect, banner: surface.banner }
          break
        }
      }
      if (spot) break
    }
    if (!spot) continue  // nowhere on this block can the camera see it

    const map = loadTexture('overlays/' + o.id + '.webp').base
    const fragment = new THREE.Mesh(
      new THREE.PlaneGeometry(spot.width, spot.fragH),
      track(new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, emissive: 0xFFFFFF, emissiveMap: map, side: THREE.DoubleSide })),
    )
    fragment.position.set(spot.x, spot.y, SKIN_GAP)
    // Banners hang nearly straight; pasted fragments sit at their own angle.
    fragment.rotation.z = spot.banner ? o.tilt * 0.35 : o.tilt
    fragment.userData = { ...body.userData, archiveOverlay: o.id }
    spot.f.frame.add(fragment)
    spot.f.placed.push(spot.rect)
  }
}
