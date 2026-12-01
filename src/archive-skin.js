import * as THREE from 'three'

// ── Archive skin ─────────────────────────────────────────
// Photocopied archive photographs pasted onto a block's faces: the archive
// standing in for the estate. Textures are made by tools/archive_skin.py from
// the per-block specs in tools/archive-skin/; credits are in sources/credits.md.
//
// Each photo is a thin plane laid just proud of the face it covers rather
// than a material on the box itself. The essay effects clone and swap
// `mesh.material` freely, which only works with one material per mesh.

const TEXTURE_DIR = './textures/archive/'
const SKIN_GAP = 0.015          // how far a photo sits off its face
const EDGE_COLOR = 0x2A2622     // linework so the form still reads
const SELF_LIGHT = 0.3          // keeps photos legible on faces in shade

// Faces that repeat along their length instead of being cropped to fit.
const TILED = new Set(['deck', 'parapet'])
// Faces covered in a seamless material swatch (grain and colour sampled from
// a photo, no picture) repeated both ways, one swatch per MATERIAL_UNITS.
const MATERIALS = new Set(['roof'])
const MATERIAL_UNITS = 3

const loader = new THREE.TextureLoader()
const textures = new Map()
const edgeMaterial = new THREE.LineBasicMaterial({ color: EDGE_COLOR })

function skinMaterial(skin, face, faceW, faceH) {
  const file = `${skin}-${face}.jpg`
  let texture = textures.get(file)
  if (!texture) {
    texture = loader.load(TEXTURE_DIR + file, (t) => {
      if (!TILED.has(face)) return
      // Tile across the face at the photo's own proportions, never stretched.
      const aspect = t.image.width / t.image.height
      t.repeat.x = faceW / (faceH * aspect)
      t.needsUpdate = true
    })
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 4
    if (TILED.has(face)) texture.wrapS = THREE.RepeatWrapping
    if (MATERIALS.has(face)) {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping
      texture.repeat.set(faceW / MATERIAL_UNITS, faceH / MATERIAL_UNITS)
    }
    textures.set(file, texture)
  }
  return new THREE.MeshLambertMaterial({
    map: texture,
    emissive: 0xFFFFFF,
    emissiveMap: texture,
    emissiveIntensity: SELF_LIGHT,
  })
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
function skinBox(mesh, skin, faces) {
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
  // The roof slab hides the top of the body, and a stair tower's inner
  // face is against the end wall, so neither is skinned.
  skinBox(body, skin, { pz: 'front', nz: 'back', px: 'end', nx: 'end' })
  skinBox(roof, skin, { py: 'roof' })
  if (stair) skinBox(stair, skin, { px: 'stair-side', pz: 'stair-front', nz: 'stair-front' })
  if (walk) skinBox(walk, skin, { py: 'deck' })
  if (walkRail) skinBox(walkRail, skin, { pz: 'parapet', nz: 'parapet' })
}
