import * as THREE from 'three'

export const COLORS = {
  // ── Ground ─────────────────────────────────────────────
  ground:         0xCEC8A8,  // warm sand
  groundLines:    0xB0A286,
  plazaGround:    0xC8C2A0,

  // ── Buildings (base — estates override with tints) ─────
  concrete:       0xA8A098,
  concreteDark:   0x8A8278,
  concreteLight:  0xBEB8AC,
  terracotta:     0xC87A58,  // slightly richer for pop against concrete
  windowDark:     0x5A5852,
  windowGlass:    0x8898AA,  // cooler blue — suggests sky reflection

  // ── Monument ───────────────────────────────────────────
  monumentStone:  0xC8C4BC,  // slightly warmer stone
  monumentDark:   0x8A8A88,

  // ── Estate concrete tints ──────────────────────────────
  // Each estate has a distinct character; these tints should
  // reinforce it without shouting. Subtle but legible.
  concretePlanning:   0x9EA8A4,  // cool slate — post-war modernist clarity
  concreteCommunity:  0xB29A84,  // warm sandstone — communal, approachable
  concreteEconomy:    0x9698A8,  // blue-grey metallic — commercial cool
  concreteTime:       0x9E9080,  // warm weathered stone — aged, worn
  concreteMemory:     0xAEA4A2,  // muted dusty rose-grey — faded, nostalgic

  // ── Accents ────────────────────────────────────────────
  sage:           0x8AA26C,  // slightly richer green accent
  mutedYellow:    0xD4C478,
  cream:          0xFAF0E0,
  placeholder:    0xC8BCA8,
  placeholderEdge:0x9A8E78,

  // ── Trees ──────────────────────────────────────────────
  treeSummer:     0x5D7048,  // print green: muted so it sits with the photos
  treeAutumn:     0xC47830,  // deeper amber — reads through golden light
  treeWinter:     0x786858,  // slightly warmer bare branch
  treeSpring:     0xD6A2B0,  // blossom, a little chalky like a print
  treeTrunk:      0x6A5848,  // slightly lighter — less likely to go black under ACESFilmic

  // ── Lighting (initial values — overridden each frame by SEASON_LIGHTING) ──
  ambientSummer:  0xF0ECE0,
  ambientAutumn:  0xF0E0C0,
  ambientWinter:  0x9AA0B0,
  ambientSpring:  0xF0E8E8,
  sunSummer:      0xF0E8C0,
  sunAutumn:      0xF0D098,
  sunWinter:      0x8A95A8,
  sunSpring:      0xF0E0D8,

  // ── Interaction ────────────────────────────────────────
  glowEmissive:   0xFFD0A0,

  // ── Sky (initial — overridden each frame by updateLighting) ────────────
  sky:            0xE4DBC4,

  // ── Paths ──────────────────────────────────────────────
  pathBright:     0x9A9490,
}

// Cached material factory
const cache = new Map()

export function getMaterial(color, opts = {}) {
  const key = `${color}-${JSON.stringify(opts)}`
  if (!cache.has(key)) {
    cache.set(key, new THREE.MeshLambertMaterial({ color, ...opts }))
  }
  return cache.get(key)
}
