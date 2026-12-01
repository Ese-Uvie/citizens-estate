import * as THREE from 'three'
import { onTick } from './scene.js'

// ═════════════════════════════════════════════════════════════
//  MEMORY ESTATE — DOCUMENTARY OBSERVATION SYSTEM
//  Central camera apparatus. Flash→headline sequences expose
//  the construction of narrative from observation.
// ═════════════════════════════════════════════════════════════

// ── Constants ────────────────────────────────────────────────
const SEQ_MIN_MS = 15000
const SEQ_MAX_MS = 25000
const FLASH_DUR = 200
const FREEZE_DUR = 500
const NEWS_FADE_IN = 500
const NEWS_HOLD = 4000        // fade 0.65 → 0.15
const NEWS_DISSOLVE = 1000    // fade 0.15 → 0
const NEWS_PEAK_OP = 0.65
const NEWS_RESIDUE_OP = 0.15
const BRACKET_LEAD = 500      // brackets appear before flash
const BLOOM_PEAK = 0.15
const FACADE_BOOST = 0.08
const EXPOSURE_BOOST = 0.03
const PAUSE_MIN = 800
const PAUSE_MAX = 1200
const FIGURE_ROT = 12 * Math.PI / 180
const GRAIN_OP = 0.05
const GRAIN_REFRESH = 4
const LETTERBOX_OP = 0.10
const FIG_OP = 0.35
const FIG_COL = 0x606060
const ENTER_MS = 2000
const EXIT_MS = 1500
const CAMERA_POS = { x: 0, z: 12 }
const CAMERA_TRACK = 0.4      // forward lean during headline

// ── Newspaper Data ───────────────────────────────────────────
const NEWSPAPERS = [
  {
    masthead: 'SOUTH LONDON PRESS',
    date: 'Tuesday 4 September 2012',
    headline: 'Don\u2019t Make Us Live in Estate\u2019s Shadow',
    sub: 'Residents claim proposed high-rise buildings will block light to their homes. \u2018The council just doesn\u2019t care what we think\u2019',
  },
  {
    masthead: 'THE GUARDIAN',
    date: 'Friday 4 March 2011',
    headline: 'Homes Under the Hammer',
    sub: '\u2018There is nothing wrong with the buildings \u2014 they have to find an excuse to regenerate the place, i.e. knock it down and replace it\u2019',
  },
  {
    masthead: 'SOUTHWARK NEWS',
    date: 'Thursday 6 March 2008',
    headline: 'Give Us Better Choices, Say Heygate Residents',
    sub: '\u2018We did not ask to be moved, yet we still have to and we are just not being treated with any decency and respect\u2019',
  },
  {
    masthead: 'THE GUARDIAN',
    date: 'Tuesday 8 February 2011',
    headline: 'Anger Surrounds Demise of 1970s Estate',
    sub: '\u2018The community has been decimated. It was so callous and I\u2019m truly disgusted\u2019',
  },
  {
    masthead: 'EVENING STANDARD',
    date: 'Thursday 17 January 2013',
    headline: 'New Heygate: \u2018It Looks Nice, But \u2014\u2019',
    sub: 'Over 850 social rented units will be lost. The so-called affordable rents are way beyond what most people in Southwark can afford',
  },
  {
    masthead: 'SOUTH LONDON TODAY',
    date: 'Friday 26 October 2012',
    headline: 'The Great Divide: Row Erupts Over Affordable Housing',
    sub: 'MP claims just eight of 235 homes in first phase will be for low-income families',
  },
  {
    masthead: 'SOUTH LONDON PRESS',
    date: 'Tuesday 22 January 2013',
    headline: '\u00a31.5bn Revamp Approved',
    sub: '\u2018The committee gave us five minutes for 300 objectors to state their case. We have been silenced\u2019',
  },
  {
    masthead: 'EVENING STANDARD',
    date: 'Friday 2 August 2013',
    headline: 'Residents of Estate Forced to Move',
    sub: 'Homeowners say the offers they received did not cover buying locally. Homes marketed in China, Malaysia, Hong Kong and Singapore',
  },
  {
    masthead: 'SOUTHWARK NEWS',
    date: 'Thursday 18 September 2014',
    headline: '600 New Homes on the Way',
    sub: 'Independent analysis showed less than ten per cent of affordable housing was \u2018viable\u2019 for the scheme',
  },
  {
    masthead: 'SOUTHWARK NEWS',
    date: 'Date unknown',
    headline: 'Heygate\u2019s Original Architect Defends Sprawling Estate',
    sub: '\u2018If it were not for decades of poor management and low maintenance, Heygate would be a jewel in any residential property portfolio\u2019',
  },
]

// ── Module State ─────────────────────────────────────────────
let active = false, grp = null, t0 = 0
const added = []
const matEntries = []

// Sequence
let seqActive = false, seqStart = 0, seqIndex = 0
let seqFreezeTriggered = false
let nextSeqTime = 0

// DOM refs
let grainCanvas = null
let letterboxTop = null, letterboxBottom = null
let bloomDiv = null
let newspaperDiv = null
let newsMasthead = null, newsDate = null, newsHeadline = null, newsSub = null
let grainFrameCount = 0

// 3D refs
let cameraGroup = null, cameraNeutralZ = 0
let recIndicator = null
let flashLight = null
let bracketGroup = null, bracketMat = null
let figures = []

// Transitions
let isEntering = false, enterStart = 0
let isExiting = false, exitStart = 0
let overlayOpacity = 0

// ── Seeded RNG ───────────────────────────────────────────────
function makeRng(seed) {
  let s = seed
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
}
let rng = makeRng(999)

// ── Helpers ──────────────────────────────────────────────────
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

function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3) }
function lerp(a, b, t) { return a + (b - a) * t }

// ═════════════════════════════════════════════════════════════
//  DOM OVERLAYS
// ═════════════════════════════════════════════════════════════

function createOverlays() {
  // ── Grain ──
  grainCanvas = document.createElement('canvas')
  grainCanvas.width = 256; grainCanvas.height = 256
  Object.assign(grainCanvas.style, {
    position: 'fixed', top: '0', left: '0',
    width: '100%', height: '100%',
    pointerEvents: 'none', zIndex: '6',
    mixBlendMode: 'overlay', opacity: '0',
  })
  document.body.appendChild(grainCanvas)
  refreshGrain()

  // ── Letterbox ──
  letterboxTop = document.createElement('div')
  letterboxBottom = document.createElement('div')
  for (const bar of [letterboxTop, letterboxBottom]) {
    Object.assign(bar.style, {
      position: 'fixed', left: '0', width: '100%',
      height: '6vh', background: 'black',
      pointerEvents: 'none', zIndex: '6', opacity: '0',
    })
    document.body.appendChild(bar)
  }
  letterboxTop.style.top = '0'
  letterboxBottom.style.bottom = '0'

  // ── Flash bloom ──
  bloomDiv = document.createElement('div')
  Object.assign(bloomDiv.style, {
    position: 'fixed', inset: '0',
    background: 'white', pointerEvents: 'none',
    zIndex: '9', opacity: '0',
  })
  document.body.appendChild(bloomDiv)

  // ── Newspaper front page ──
  newspaperDiv = document.createElement('div')
  Object.assign(newspaperDiv.style, {
    position: 'fixed', top: '50%', left: '50%',
    transform: 'translate(-50%, -50%)',
    width: '50vw', maxWidth: '600px',
    padding: '2.5rem 3rem',
    background: 'rgba(255, 252, 245, 0.92)',
    border: '2px solid rgba(0, 0, 0, 0.25)',
    pointerEvents: 'none', zIndex: '8',
    opacity: '0',
    fontFamily: 'Georgia, "Times New Roman", serif',
    boxShadow: '0 4px 30px rgba(0,0,0,0.15)',
  })

  newsMasthead = document.createElement('div')
  Object.assign(newsMasthead.style, {
    textAlign: 'center', fontSize: '0.9rem',
    letterSpacing: '0.4em', textTransform: 'uppercase',
    color: '#1a1a1a', paddingBottom: '0.4rem',
    borderBottom: '3px double #1a1a1a', marginBottom: '0.3rem',
  })
  newspaperDiv.appendChild(newsMasthead)

  newsDate = document.createElement('div')
  Object.assign(newsDate.style, {
    textAlign: 'center', fontSize: '0.65rem',
    color: '#666', margin: '0.3rem 0 0.8rem',
    letterSpacing: '0.1em',
  })
  newspaperDiv.appendChild(newsDate)

  newsHeadline = document.createElement('div')
  Object.assign(newsHeadline.style, {
    textAlign: 'center', fontSize: '1.8rem',
    fontWeight: 'bold', lineHeight: '1.15',
    color: '#0a0a0a', margin: '0 0 0.8rem',
  })
  newspaperDiv.appendChild(newsHeadline)

  const rule = document.createElement('hr')
  Object.assign(rule.style, {
    border: 'none', borderTop: '1px solid rgba(0,0,0,0.25)',
    margin: '0 0 0.6rem',
  })
  newspaperDiv.appendChild(rule)

  newsSub = document.createElement('div')
  Object.assign(newsSub.style, {
    textAlign: 'center', fontSize: '0.85rem',
    fontStyle: 'italic', color: '#333', lineHeight: '1.4',
  })
  newspaperDiv.appendChild(newsSub)

  document.body.appendChild(newspaperDiv)
}

function removeOverlays() {
  for (const el of [grainCanvas, letterboxTop, letterboxBottom, bloomDiv, newspaperDiv]) {
    if (el && el.parentNode) el.parentNode.removeChild(el)
  }
  grainCanvas = letterboxTop = letterboxBottom = bloomDiv = newspaperDiv = null
  newsMasthead = newsDate = newsHeadline = newsSub = null
}

function refreshGrain() {
  if (!grainCanvas) return
  const ctx = grainCanvas.getContext('2d')
  const img = ctx.createImageData(256, 256)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255
    img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
}

function setNewspaperContent(idx) {
  const paper = NEWSPAPERS[idx % NEWSPAPERS.length]
  if (newsMasthead) newsMasthead.textContent = paper.masthead
  if (newsDate) newsDate.textContent = paper.date
  if (newsHeadline) newsHeadline.textContent = paper.headline
  if (newsSub) newsSub.textContent = paper.sub
  const rot = (rng() - 0.5) * 6 // ±3°
  if (newspaperDiv) {
    newspaperDiv.style.transform = `translate(-50%, -50%) rotate(${rot}deg)`
  }
}

// ═════════════════════════════════════════════════════════════
//  3D ELEMENTS
// ═════════════════════════════════════════════════════════════

function buildCamera() {
  cameraGroup = new THREE.Group()
  const darkMat = new THREE.MeshLambertMaterial({
    color: 0x2A2A2A, transparent: true, opacity: 0.7,
  })
  const metalMat = new THREE.MeshLambertMaterial({
    color: 0x4A4A4A, transparent: true, opacity: 0.6,
  })

  // Tripod legs
  const legGeo = new THREE.BoxGeometry(0.06, 1.6, 0.06)
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2
    const leg = new THREE.Mesh(legGeo, metalMat)
    leg.position.set(Math.sin(angle) * 0.25, 0.8, Math.cos(angle) * 0.25)
    leg.rotation.z = Math.sin(angle) * 0.12
    leg.rotation.x = Math.cos(angle) * 0.12
    cameraGroup.add(leg)
  }

  // Mount plate
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.4), metalMat)
  plate.position.y = 1.6
  cameraGroup.add(plate)

  // Camera body
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.3), darkMat)
  body.position.y = 1.8
  cameraGroup.add(body)

  // Lens barrel (facing -z, toward building)
  const lensMat = new THREE.MeshLambertMaterial({
    color: 0x1A1A2A, transparent: true, opacity: 0.8,
  })
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.2, 8), lensMat)
  lens.rotation.x = Math.PI / 2
  lens.position.set(0, 1.8, -0.25)
  cameraGroup.add(lens)

  // REC indicator
  const recMat = new THREE.MeshBasicMaterial({
    color: 0xFF2020, transparent: true, opacity: 0.9,
  })
  recIndicator = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), recMat)
  recIndicator.position.set(0.2, 2.0, 0)
  cameraGroup.add(recIndicator)

  cameraNeutralZ = CAMERA_POS.z
  cameraGroup.position.set(CAMERA_POS.x, 0, cameraNeutralZ)
  track(cameraGroup)
}

function buildFlashLight() {
  flashLight = new THREE.PointLight(0xFFFFFF, 0, 20)
  flashLight.position.set(CAMERA_POS.x, 1.8, CAMERA_POS.z)
  track(flashLight)
}

function cloneFacadeMaterials() {
  grp.traverse((c) => {
    if (c.isMesh && c.userData.constructionPhase === 2 && c.material) {
      const original = c.material
      c.material = original.clone()
      matEntries.push({ mesh: c, original })
    }
  })
}

// ── Focus brackets ───────────────────────────────────────────
const BRACKET_TARGETS = [
  { x: -3, y: 3, z: 8 },
  { x: 2, y: 4.5, z: 8 },
  { x: -1, y: 2.5, z: -1 },
  { x: 4, y: 3.5, z: -1 },
  { x: 0, y: 5, z: -8 },
]

function buildBrackets() {
  bracketGroup = new THREE.Group()
  bracketMat = new THREE.LineBasicMaterial({
    color: 0xFFFFFF, transparent: true, opacity: 0,
  })
  const s = 0.35, hw = 0.9, hh = 0.7
  const corners = [
    [[-hw, hh, 0], [-hw + s, hh, 0]], [[-hw, hh, 0], [-hw, hh - s, 0]],
    [[hw, hh, 0], [hw - s, hh, 0]],   [[hw, hh, 0], [hw, hh - s, 0]],
    [[-hw, -hh, 0], [-hw + s, -hh, 0]], [[-hw, -hh, 0], [-hw, -hh + s, 0]],
    [[hw, -hh, 0], [hw - s, -hh, 0]],   [[hw, -hh, 0], [hw, -hh + s, 0]],
  ]
  for (const [a, b] of corners) {
    const pts = [new THREE.Vector3(...a), new THREE.Vector3(...b)]
    bracketGroup.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts), bracketMat
    ))
  }
  bracketGroup.visible = false
  track(bracketGroup)
}

function positionBrackets() {
  const t = BRACKET_TARGETS[Math.floor(rng() * BRACKET_TARGETS.length)]
  bracketGroup.position.set(t.x, t.y, t.z)
  bracketGroup.visible = true
}

// ── Figures ──────────────────────────────────────────────────
const ROUTES = [
  [[-8, 0, -8], [8, 0, -8]],
  [[-7, 0, -1], [7, 0, -1]],
  [[-6, 0, 8], [6, 0, 8]],
  [[-9, 0, -8], [-9, 0, 8]],
  [[9, 0, -8], [9, 0, 8]],
]

function buildFigures() {
  const figRng = makeRng(1234)
  for (let i = 0; i < 5; i++) {
    const fg = new THREE.Group()
    const mats = []
    const legs = []
    const mkMat = () => {
      const m = new THREE.MeshBasicMaterial({
        color: FIG_COL, transparent: true, opacity: 0,
      })
      mats.push(m); return m
    }

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), mkMat())
    head.position.y = 1.5; fg.add(head)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.5, 0.2), mkMat())
    torso.position.y = 1.1; fg.add(torso)
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.12, 0.5, 0.12)
      g.translate(0, -0.25, 0)
      const leg = new THREE.Mesh(g, mkMat())
      leg.position.set(s * 0.1, 0.7, 0)
      fg.add(leg); legs.push(leg)
    }

    const route = ROUTES[i]
    const frac = figRng()
    const sx = route[0][0], sz = route[0][2]
    const ex = route[1][0], ez = route[1][2]
    fg.position.set(sx + (ex - sx) * frac, 0, sz + (ez - sz) * frac)
    fg.rotation.y = Math.atan2(ex - sx, ez - sz)
    track(fg)

    figures.push({
      group: fg, mats, legs, torso,
      progress: frac, direction: 1,
      sx, sz, ex, ez,
      pauseUntil: 0, torsoTargetY: 0, torsoCurrentY: 0,
    })
  }
}

// ═════════════════════════════════════════════════════════════
//  SEQUENCE SYSTEM (flash → headline core loop)
// ═════════════════════════════════════════════════════════════

function scheduleNextSeq(now) {
  nextSeqTime = now + SEQ_MIN_MS + rng() * (SEQ_MAX_MS - SEQ_MIN_MS)
}

function startSequence(now) {
  seqActive = true
  seqStart = now
  seqFreezeTriggered = false
  setNewspaperContent(seqIndex)
  seqIndex = (seqIndex + 1) % NEWSPAPERS.length
  positionBrackets()
}

function updateSequence(now, dt) {
  const t = now - seqStart
  const flashStart = BRACKET_LEAD
  const flashEnd = flashStart + FLASH_DUR
  const newsStart = flashEnd
  const newsFadeInEnd = newsStart + NEWS_FADE_IN
  const newsLingerEnd = newsFadeInEnd + NEWS_HOLD
  const newsDissolveEnd = newsLingerEnd + NEWS_DISSOLVE
  const seqEnd = newsDissolveEnd + 200

  // ── Brackets: fade in before flash, fade out after ────
  if (t < flashEnd) {
    const bp = Math.min(1, t / BRACKET_LEAD)
    if (bracketMat) bracketMat.opacity = easeOutCubic(bp) * 0.7
  } else {
    const fade = Math.max(0, 1 - (t - flashEnd) / 500)
    if (bracketMat) bracketMat.opacity = fade * 0.7
    if (fade <= 0 && bracketGroup) bracketGroup.visible = false
  }

  // ── Flash burst ───────────────────────────────────────
  if (t >= flashStart && t < flashEnd) {
    const fp = (t - flashStart) / FLASH_DUR
    const intensity = fp < 0.5 ? fp * 2 : (1 - fp) * 2
    if (bloomDiv) bloomDiv.style.opacity = String(intensity * BLOOM_PEAK)
    if (flashLight) flashLight.intensity = intensity * 4
    for (const entry of matEntries) {
      if (entry.mesh.material.emissive) {
        entry.mesh.material.emissive.setHex(0xFFFFFF)
        entry.mesh.material.emissiveIntensity = intensity * FACADE_BOOST
      }
    }
  } else if (t >= flashEnd && t < flashEnd + 200) {
    // Fade emissive back
    if (bloomDiv) bloomDiv.style.opacity = '0'
    if (flashLight) flashLight.intensity = 0
    const fadeP = (t - flashEnd) / 200
    for (const entry of matEntries) {
      if (entry.mesh.material.emissive) {
        entry.mesh.material.emissiveIntensity = FACADE_BOOST * (1 - fadeP)
      }
    }
  } else if (t >= flashEnd + 200 && t < newsStart + 50) {
    // Ensure clean state after fade
    for (const entry of matEntries) {
      if (entry.mesh.material.emissive) entry.mesh.material.emissiveIntensity = 0
    }
  }

  // ── Figure freeze (once at flash start) ───────────────
  if (t >= flashStart && !seqFreezeTriggered) {
    seqFreezeTriggered = true
    const pauseRng = makeRng(Math.floor(now) % 10000)
    for (const f of figures) {
      f.pauseUntil = now + FREEZE_DUR + PAUSE_MIN + pauseRng() * (PAUSE_MAX - PAUSE_MIN)
      const dx = CAMERA_POS.x - f.group.position.x
      const dz = CAMERA_POS.z - f.group.position.z
      const toCamera = Math.atan2(dx, dz)
      let delta = toCamera - f.group.rotation.y
      while (delta > Math.PI) delta -= Math.PI * 2
      while (delta < -Math.PI) delta += Math.PI * 2
      delta = Math.max(-FIGURE_ROT, Math.min(FIGURE_ROT, delta))
      f.torsoTargetY = delta
    }
  }

  // ── Newspaper ─────────────────────────────────────────
  if (t >= newsStart) {
    const nt = t - newsStart
    let newsOp = 0
    if (nt < NEWS_FADE_IN) {
      newsOp = (nt / NEWS_FADE_IN) * NEWS_PEAK_OP
    } else if (nt < NEWS_FADE_IN + NEWS_HOLD) {
      const lp = (nt - NEWS_FADE_IN) / NEWS_HOLD
      newsOp = lerp(NEWS_PEAK_OP, NEWS_RESIDUE_OP, lp)
    } else if (nt < NEWS_FADE_IN + NEWS_HOLD + NEWS_DISSOLVE) {
      const dp = (nt - NEWS_FADE_IN - NEWS_HOLD) / NEWS_DISSOLVE
      newsOp = lerp(NEWS_RESIDUE_OP, 0, dp)
    }
    if (newspaperDiv) newspaperDiv.style.opacity = String(Math.max(0, newsOp))
  }

  // ── Exposure lift during headline ─────────────────────
  if (t > flashEnd + 200 && t < newsLingerEnd) {
    const nt = t - newsStart
    const ep = nt < NEWS_FADE_IN
      ? nt / NEWS_FADE_IN
      : Math.max(0, 1 - (nt - NEWS_FADE_IN) / NEWS_HOLD)
    for (const entry of matEntries) {
      if (entry.mesh.material.emissive) {
        entry.mesh.material.emissiveIntensity = ep * EXPOSURE_BOOST
      }
    }
  } else if (t >= newsLingerEnd) {
    for (const entry of matEntries) {
      if (entry.mesh.material.emissive) entry.mesh.material.emissiveIntensity = 0
    }
  }

  // ── Camera track forward during headline ──────────────
  if (cameraGroup) {
    let trackOffset = 0
    if (t >= newsStart && t < newsDissolveEnd) {
      const nt = t - newsStart
      let tp = 0
      if (nt < NEWS_FADE_IN) tp = nt / NEWS_FADE_IN
      else if (nt < NEWS_FADE_IN + NEWS_HOLD) tp = 1
      else tp = Math.max(0, 1 - (nt - NEWS_FADE_IN - NEWS_HOLD) / NEWS_DISSOLVE)
      trackOffset = -tp * CAMERA_TRACK
    }
    cameraGroup.position.z = cameraNeutralZ + trackOffset
  }

  // ── Sequence complete ─────────────────────────────────
  if (t >= seqEnd) {
    seqActive = false
    if (bracketGroup) bracketGroup.visible = false
    if (bracketMat) bracketMat.opacity = 0
    if (newspaperDiv) newspaperDiv.style.opacity = '0'
    if (cameraGroup) cameraGroup.position.z = cameraNeutralZ
    for (const entry of matEntries) {
      if (entry.mesh.material.emissive) entry.mesh.material.emissiveIntensity = 0
    }
    scheduleNextSeq(now)
  }
}

// ═════════════════════════════════════════════════════════════
//  FIGURE + CAMERA UPDATE
// ═════════════════════════════════════════════════════════════

function updateFigures(now, dt) {
  const speed = 2.0
  const dtSec = dt / 1000
  for (const f of figures) {
    const targetOp = FIG_OP * overlayOpacity
    for (const m of f.mats) {
      m.opacity += (targetOp - m.opacity) * Math.min(1, dtSec * 2)
    }
    const paused = now < f.pauseUntil
    if (!paused) {
      const dx = f.ex - f.sx, dz = f.ez - f.sz
      const routeLen = Math.sqrt(dx * dx + dz * dz)
      f.progress += (speed * dtSec / routeLen) * f.direction
      if (f.progress >= 1) { f.progress = 1; f.direction = -1 }
      if (f.progress <= 0) { f.progress = 0; f.direction = 1 }
      f.group.position.x = f.sx + dx * f.progress
      f.group.position.z = f.sz + dz * f.progress
      f.group.rotation.y = Math.atan2(
        (f.ex - f.sx) * f.direction,
        (f.ez - f.sz) * f.direction
      )
      for (let li = 0; li < f.legs.length; li++) {
        f.legs[li].rotation.x = Math.sin(now * 0.006 + li * Math.PI) * 0.3
      }
      f.torsoCurrentY += (0 - f.torsoCurrentY) * Math.min(1, dtSec * 2)
    } else {
      for (const leg of f.legs) leg.rotation.x = 0
      f.torsoCurrentY += (f.torsoTargetY - f.torsoCurrentY) * Math.min(1, dtSec * 4)
    }
    if (f.torso) f.torso.rotation.y = f.torsoCurrentY
  }
}

function updateCameraIdle(now) {
  if (!cameraGroup || seqActive) return
  cameraGroup.rotation.x = Math.sin(now * 0.0004) * 0.015
  cameraGroup.position.x = CAMERA_POS.x + Math.sin(now * 0.0003) * 0.15
}

// ═════════════════════════════════════════════════════════════
//  MAIN TICK
// ═════════════════════════════════════════════════════════════

let lastNow = 0

onTick((now) => {
  if (!active) return
  const dt = lastNow > 0 ? Math.min(now - lastNow, 50) : 16
  lastNow = now

  // REC blink
  if (recIndicator) recIndicator.visible = Math.floor(now / 800) % 2 === 0

  // ── Enter transition ──────────────────────────────────
  if (isEntering) {
    const elapsed = now - enterStart
    overlayOpacity = easeOutCubic(Math.min(1, elapsed / ENTER_MS))
    if (grainCanvas) grainCanvas.style.opacity = String(overlayOpacity * GRAIN_OP)
    if (letterboxTop) letterboxTop.style.opacity = String(overlayOpacity * LETTERBOX_OP)
    if (letterboxBottom) letterboxBottom.style.opacity = String(overlayOpacity * LETTERBOX_OP)
    if (elapsed >= ENTER_MS) {
      isEntering = false
      overlayOpacity = 1
      nextSeqTime = now + 2000 + rng() * 1000
    }
    updateFigures(now, dt)
    updateCameraIdle(now)
    grainFrameCount++
    if (grainFrameCount % GRAIN_REFRESH === 0) refreshGrain()
    return
  }

  // ── Exit transition ───────────────────────────────────
  if (isExiting) {
    const elapsed = now - exitStart
    const fadeOut = Math.max(0, 1 - elapsed / EXIT_MS)
    overlayOpacity = fadeOut
    if (grainCanvas) grainCanvas.style.opacity = String(fadeOut * GRAIN_OP)
    if (letterboxTop) letterboxTop.style.opacity = String(fadeOut * LETTERBOX_OP)
    if (letterboxBottom) letterboxBottom.style.opacity = String(fadeOut * LETTERBOX_OP)
    if (newspaperDiv) {
      const cur = parseFloat(newspaperDiv.style.opacity || '0')
      newspaperDiv.style.opacity = String(cur * fadeOut)
    }
    updateFigures(now, dt)
    if (elapsed >= EXIT_MS) doCleanup()
    return
  }

  // ── Normal operation ──────────────────────────────────
  if (!seqActive && now >= nextSeqTime) startSequence(now)
  if (seqActive) updateSequence(now, dt)
  updateCameraIdle(now)
  updateFigures(now, dt)
  grainFrameCount++
  if (grainFrameCount % GRAIN_REFRESH === 0) refreshGrain()
})

// ═════════════════════════════════════════════════════════════
//  CLEANUP + PUBLIC API
// ═════════════════════════════════════════════════════════════

function doCleanup() {
  for (const o of added) cleanObj(o)
  added.length = 0
  for (const entry of matEntries) {
    entry.mesh.material.dispose()
    entry.mesh.material = entry.original
  }
  matEntries.length = 0
  removeOverlays()
  figures = []
  cameraGroup = null; recIndicator = null
  flashLight = null
  bracketGroup = null; bracketMat = null
  seqActive = false; seqStart = 0; seqIndex = 0; nextSeqTime = 0
  grainFrameCount = 0
  isEntering = false; isExiting = false
  overlayOpacity = 0; lastNow = 0
  grp = null; active = false
}

export function startMemory(estateGroup) {
  if (!estateGroup) return
  if (active) stopMemory()
  active = true
  grp = estateGroup
  t0 = performance.now()
  lastNow = 0
  overlayOpacity = 0
  rng = makeRng(999)

  buildCamera()
  buildFlashLight()
  buildBrackets()
  cloneFacadeMaterials()
  buildFigures()
  createOverlays()

  isEntering = true
  enterStart = performance.now()
  isExiting = false
}

export function stopMemory() {
  if (!active) return
  if (isExiting) { doCleanup(); return }
  isExiting = true
  exitStart = performance.now()
  isEntering = false
  seqActive = false
}

export class MemoryEffect {
  start(estateGroup) { startMemory(estateGroup) }
  stop()             { stopMemory() }
}
