import * as THREE from 'three'
import { onTick } from './scene.js'

// Isometric direction: (1, sqrt(2), 1) normalized
const ISO_DIR = new THREE.Vector3(1, Math.sqrt(2), 1).normalize()

// Screen-space to world-space axis mapping for isometric view
const SCREEN_RIGHT = new THREE.Vector3(1, 0, -1).normalize()
const SCREEN_UP    = new THREE.Vector3(-1, 0, -1).normalize()

// ── Constants ─────────────────────────────────────────────
const ARRIVAL_MS          = 4000
const ARRIVAL_ZOOM_START  = 110
const ARRIVAL_ZOOM_END    = 40
const ARRIVAL_TARGET_START = new THREE.Vector3(65, 0, -35)
const ARRIVAL_TARGET_END   = new THREE.Vector3(0, 0, 0)
const ZOOM_MIN             = 10
const ZOOM_MAX             = 120
const PAN_SPEED            = 30
const ESSAY_ZOOM_TARGET    = 13
const ESSAY_TRANSITION_MS  = 1500

// ── Pure helpers ──────────────────────────────────────────

function easeInOutCubic(t) {
  return t < 0.5
    ? 4 * t * t * t
    : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3)
}

// Compute ortho zoom needed to fit a bounding box on screen, given
// the final camera direction and the essay panel stealing pixels.
function computeZoomToFitBox(boxSize, cameraDir, panelPx, fill) {
  const aspect = window.innerWidth / window.innerHeight
  const worldUp = new THREE.Vector3(0, 1, 0)
  const camX = new THREE.Vector3().crossVectors(worldUp, cameraDir).normalize()
  const camY = new THREE.Vector3().crossVectors(cameraDir, camX).normalize()

  const hx = boxSize.x / 2, hy = boxSize.y / 2, hz = boxSize.z / 2

  let minR = Infinity, maxR = -Infinity
  let minU = Infinity, maxU = -Infinity
  for (let sx = -1; sx <= 1; sx += 2) {
    for (let sy = -1; sy <= 1; sy += 2) {
      for (let sz = -1; sz <= 1; sz += 2) {
        const px = hx * sx, py = hy * sy, pz = hz * sz
        const r = camX.x * px + camX.y * py + camX.z * pz
        const u = camY.x * px + camY.y * py + camY.z * pz
        if (r < minR) minR = r; if (r > maxR) maxR = r
        if (u < minU) minU = u; if (u > maxU) maxU = u
      }
    }
  }

  const screenW = maxR - minR
  const screenH = maxU - minU
  const zoomH = screenH / (2 * fill)
  const availFrac = (window.innerWidth - panelPx) / window.innerWidth
  const zoomW = screenW / (2 * aspect * availFrac * fill)
  return Math.max(zoomH, zoomW)
}

// ── Module-level singleton reference ─────────────────────
// Allows legacy imports (e.g. estates.js) to call getZoom()
// as a named function without knowing the CameraSystem instance.
let _instance = null

export function getZoom() { return _instance ? _instance.getZoom() : 40 }

// ── CameraSystem ──────────────────────────────────────────
// Creates and owns the OrthographicCamera. Manages arrival
// animation, essay-mode transitions, WASD/drag/scroll controls,
// and smooth pan. All state is encapsulated as instance vars.

export class CameraSystem {
  constructor() {
    // Arrival state
    this._arriving          = true
    this._arrivalStartTime  = performance.now()
    this._zoom              = ARRIVAL_ZOOM_START
    this._cameraDistance    = 200
    this._target            = ARRIVAL_TARGET_START.clone()
    this._currentDir        = ISO_DIR.clone()

    // Essay mode state
    this._essayMode         = false
    this._essayAnimating    = false
    this._essayAnimExiting  = false
    this._preEssayZoom      = 0
    this._preEssayDistance  = 200
    this._preEssayTarget    = new THREE.Vector3()
    this._essayAnimFrom     = { zoom: 0, target: new THREE.Vector3(), dir: new THREE.Vector3(), distance: 200 }
    this._essayAnimTo       = { zoom: 0, target: new THREE.Vector3(), dir: new THREE.Vector3(), distance: 200 }
    this._essayAnimStart    = 0

    // Smooth pan state
    this._panTarget         = null

    // Register singleton so named export getZoom() works
    _instance = this

    // Build camera and register all tick/event handlers
    this._camera = this._createCamera()
    this._setupControls()
  }

  // ── Public API ──────────────────────────────────────────

  get camera()      { return this._camera }
  isEssayMode()     { return this._essayMode }
  getZoom()         { return this._zoom }
  getTarget()       { return this._target }

  enterEssayMode(worldPos, options = {}) {
    if (this._essayMode || this._arriving) return
    this._essayMode        = true
    this._essayAnimating   = true
    this._essayAnimExiting = false

    this._preEssayZoom     = this._zoom
    this._preEssayDistance = this._cameraDistance
    this._preEssayTarget.copy(this._target)

    const toCenter  = new THREE.Vector3(-worldPos.x, 0, -worldPos.z).normalize()
    const essayDir  = options.direction
      ? options.direction.clone().normalize()
      : options.frontal
        ? toCenter.clone().normalize()
        : new THREE.Vector3(toCenter.x, 0.35, toCenter.z).normalize()
    const essayScreenRight = new THREE.Vector3(essayDir.z, 0, -essayDir.x).normalize()

    let targetZoom     = ESSAY_ZOOM_TARGET
    let targetDistance = 200

    if (options.buildingSize) {
      targetZoom = computeZoomToFitBox(options.buildingSize, essayDir, 420, 0.80)
    } else if (options.buildingHeight) {
      targetZoom = options.buildingHeight / (2 * 0.75)
    }

    if (options.frontal) {
      const distToCenter = Math.sqrt(worldPos.x * worldPos.x + worldPos.z * worldPos.z)
      targetDistance = Math.max(8, distToCenter * 0.35)
    }

    const panelOffset  = 420 * targetZoom / window.innerHeight
    const offsetTarget = worldPos.clone().add(essayScreenRight.multiplyScalar(panelOffset))
    offsetTarget.y = options.buildingCenterY !== undefined
      ? options.buildingCenterY
      : (options.frontal ? 9 : 4)

    this._essayAnimFrom.zoom = this._zoom
    this._essayAnimFrom.target.copy(this._target)
    this._essayAnimFrom.dir.copy(this._currentDir)
    this._essayAnimFrom.distance = this._cameraDistance
    this._essayAnimTo.zoom = targetZoom
    this._essayAnimTo.target.copy(offsetTarget)
    this._essayAnimTo.dir.copy(essayDir)
    this._essayAnimTo.distance = targetDistance
    this._essayAnimStart = performance.now()
  }

  exitEssayMode() {
    if (!this._essayMode) return
    this._essayAnimating   = true
    this._essayAnimExiting = true

    this._essayAnimFrom.zoom = this._zoom
    this._essayAnimFrom.target.copy(this._target)
    this._essayAnimFrom.dir.copy(this._currentDir)
    this._essayAnimFrom.distance = this._cameraDistance
    this._essayAnimTo.zoom = this._preEssayZoom
    this._essayAnimTo.target.copy(this._preEssayTarget)
    this._essayAnimTo.dir.copy(ISO_DIR)
    this._essayAnimTo.distance = this._preEssayDistance
    this._essayAnimStart = performance.now()
  }

  panTo(worldX, worldZ) {
    if (this._arriving || this._essayMode) return
    this._panTarget = new THREE.Vector3(worldX, 0, worldZ)
  }

  // ── Private ──────────────────────────────────────────────

  _createCamera() {
    const aspect = window.innerWidth / window.innerHeight
    const cam = new THREE.OrthographicCamera(
      -this._zoom * aspect,  this._zoom * aspect,
       this._zoom,           -this._zoom,
      0.1, 1000
    )
    this._updatePosition(cam)
    return cam
  }

  _updatePosition(cam) {
    const c   = cam || this._camera
    const pos = this._target.clone().add(this._currentDir.clone().multiplyScalar(this._cameraDistance))
    c.position.copy(pos)
    c.lookAt(this._target)
  }

  _updateFrustum(cam) {
    const c      = cam || this._camera
    const aspect = window.innerWidth / window.innerHeight
    c.left   = -this._zoom * aspect
    c.right  =  this._zoom * aspect
    c.top    =  this._zoom
    c.bottom = -this._zoom
    c.updateProjectionMatrix()
  }

  _setupControls() {
    const keys = {}
    window.addEventListener('keydown', (e) => { keys[e.code] = true })
    window.addEventListener('keyup',   (e) => { keys[e.code] = false })

    // ── Arrival animation ──────────────────────────────
    onTick((now) => {
      if (!this._arriving) return
      const elapsed = now - this._arrivalStartTime
      const t       = Math.min(1, elapsed / ARRIVAL_MS)
      const ease    = easeOutCubic(t)

      this._zoom = ARRIVAL_ZOOM_START + (ARRIVAL_ZOOM_END - ARRIVAL_ZOOM_START) * ease
      this._target.lerpVectors(ARRIVAL_TARGET_START, ARRIVAL_TARGET_END, ease)

      this._updateFrustum()
      this._updatePosition()

      if (t >= 1) {
        this._arriving = false
        const overlay = document.getElementById('arrival-overlay')
        if (overlay) overlay.classList.add('done')
        document.body.classList.add('arrived')
      }
    })

    // ── Essay mode animation ───────────────────────────
    onTick((now) => {
      if (!this._essayAnimating) return
      const elapsed = now - this._essayAnimStart
      const t       = Math.min(1, elapsed / ESSAY_TRANSITION_MS)
      const ease    = easeInOutCubic(t)

      this._zoom           = this._essayAnimFrom.zoom + (this._essayAnimTo.zoom - this._essayAnimFrom.zoom) * ease
      this._cameraDistance = this._essayAnimFrom.distance + (this._essayAnimTo.distance - this._essayAnimFrom.distance) * ease
      this._target.lerpVectors(this._essayAnimFrom.target, this._essayAnimTo.target, ease)
      this._currentDir.lerpVectors(this._essayAnimFrom.dir, this._essayAnimTo.dir, ease).normalize()

      this._updateFrustum()
      this._updatePosition()

      if (t >= 1) {
        this._essayAnimating = false
        if (this._essayAnimExiting) {
          this._essayMode = false
          this._currentDir.copy(ISO_DIR)
        }
      }
    })

    // ── WASD panning ───────────────────────────────────
    onTick((_now, dt) => {
      if (this._arriving || this._essayMode) return
      let moved = false
      const step = PAN_SPEED * dt

      if (keys['KeyW'] || keys['ArrowUp'])    { this._target.add(SCREEN_UP.clone().multiplyScalar(step));    moved = true }
      if (keys['KeyS'] || keys['ArrowDown'])  { this._target.add(SCREEN_UP.clone().multiplyScalar(-step));   moved = true }
      if (keys['KeyA'] || keys['ArrowLeft'])  { this._target.add(SCREEN_RIGHT.clone().multiplyScalar(-step)); moved = true }
      if (keys['KeyD'] || keys['ArrowRight']) { this._target.add(SCREEN_RIGHT.clone().multiplyScalar(step));  moved = true }

      if (moved) this._updatePosition()
    })

    // ── Mouse drag panning ─────────────────────────────
    let dragging    = false
    let dragStart   = { x: 0, y: 0 }
    let targetStart = new THREE.Vector3()
    const canvas    = document.getElementById('citizens-canvas')

    canvas.addEventListener('pointerdown', (e) => {
      if (this._arriving || this._essayMode) return
      if (e.target !== canvas) return
      dragging    = true
      dragStart.x = e.clientX
      dragStart.y = e.clientY
      targetStart.copy(this._target)
      canvas.setPointerCapture(e.pointerId)
    })

    window.addEventListener('pointermove', (e) => {
      if (!dragging) return
      const dx    = e.clientX - dragStart.x
      const dy    = e.clientY - dragStart.y
      const scale = (this._zoom * 2) / window.innerHeight

      this._target.copy(targetStart)
      this._target.add(SCREEN_RIGHT.clone().multiplyScalar(-dx * scale))
      this._target.add(SCREEN_UP.clone().multiplyScalar(dy * scale))
      this._updatePosition()
    })

    window.addEventListener('pointerup', () => { dragging = false })

    // ── Scroll zoom ────────────────────────────────────
    canvas.addEventListener('wheel', (e) => {
      if (this._arriving || this._essayMode) return
      e.preventDefault()
      this._zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this._zoom + e.deltaY * 0.05))
      this._updateFrustum()
      this._updatePosition()
    }, { passive: false })

    // ── Resize ─────────────────────────────────────────
    window.addEventListener('resize', () => { this._updateFrustum() })

    // ── Smooth pan ─────────────────────────────────────
    onTick(() => {
      if (!this._panTarget || this._arriving || this._essayMode) return
      const dx   = this._panTarget.x - this._target.x
      const dz   = this._panTarget.z - this._target.z
      const dist = Math.sqrt(dx * dx + dz * dz)

      if (dist < 0.1) {
        this._target.copy(this._panTarget)
        this._panTarget = null
      } else {
        this._target.x += dx * 0.06
        this._target.z += dz * 0.06
      }
      this._updatePosition()
    })
  }
}
