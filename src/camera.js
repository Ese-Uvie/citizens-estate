import * as THREE from 'three'
import { onTick } from './scene.js'

// ── Camera ────────────────────────────────────────────────
// One perspective camera whose lens changes with the view. Overview and
// estate views use a long lens (12°), which reads almost like the measured,
// orthographic drawing the site started as: decks stay level and parallel,
// nothing bends at the edges. Walkway views widen to an eye-level lens, the
// only way to see a deck *along* its length (an orthographic view collapses
// it into slivers). A transition animates lens and distance together so the
// view height at the subject stays put, like a slow dolly-zoom.
//
// Pose: target point + azimuth (compass bearing) + elevation (angle above the
// ground) + zoom (half the view height at the target, in world units) + fov
// + cut (how much of the scene in front of the target is kept: anything
// nearer the camera is cut away, like a section drawing, so a deck can be
// seen side-on without the block in front hiding it).
//
// Every input only moves a *goal* pose; the actual pose eases toward it each
// frame. That one mechanism gives smooth transitions for buttons, keys,
// drags, pinches and essays alike, and an input arriving mid-transition
// just redirects it.
//
// Views:
//   overview   the whole site from a gentle three-quarter angle
//   estate     one estate, from the side that shows its decks
//   along      looking down the length of a deck or bridge, cut away
//   across     side-on to the same deck or bridge, cut away
//
// Input:
//   mouse      drag to pan · right-drag or shift-drag to turn · wheel to zoom at the cursor
//   trackpad   two-finger scroll to pan · pinch to zoom
//   touch      one finger to pan · two fingers to pinch-zoom and twist to turn
//   keys       WASD/arrows pan · Q/E turn · +/- zoom · O overview · [ ] previous/next walkway · V along/across

const DEG = Math.PI / 180

const LONG_LENS = 12            // degrees: overview, estate, essays
const OVERVIEW = { az: 45 * DEG, el: 38 * DEG }
const EL_MIN = 4 * DEG, EL_MAX = 70 * DEG
const ZOOM_MIN = 2, ZOOM_MAX = 110
const NO_CUT = 1e6
const WALK = {
  // Standing on the deck at eye height, looking along it.
  along:  { el: 5 * DEG, fov: 62, ahead: 7, eye: 1.6 },
  // Side-on, with everything more than `cut` in front of the deck removed.
  across: { el: 16 * DEG, fov: 28, cut: 5 },
}
const ESTATE_EL = 32 * DEG
const ARRIVAL_MS = 3600
const EASE = 7                 // how quickly the pose catches its goal (per second)
const PAN_SPEED = 1.1          // keyboard pan, in view-heights per second
const PANEL_PX = 420           // width the essay panel covers on wide screens

const lerpAngle = (a, b, t) => {
  let d = (b - a) % (2 * Math.PI)
  if (d > Math.PI) d -= 2 * Math.PI
  if (d < -Math.PI) d += 2 * Math.PI
  return a + d * t
}

function dirFrom(az, el, out = new THREE.Vector3()) {
  return out.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az))
}

// View height needed to fit a box seen from a direction, leaving `panelPx`
// of screen width free for the essay panel.
function zoomToFit(size, dir, panelPx, fill) {
  const aspect = window.innerWidth / window.innerHeight
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize()
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0)
  const up = new THREE.Vector3().crossVectors(dir, right).normalize()
  let w = 0, h = 0
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const p = new THREE.Vector3(sx * size.x / 2, sy * size.y / 2, sz * size.z / 2)
    w = Math.max(w, Math.abs(p.dot(right)))
    h = Math.max(h, Math.abs(p.dot(up)))
  }
  const avail = Math.max(0.35, (window.innerWidth - panelPx) / window.innerWidth)
  return Math.max(h / fill, w / (aspect * avail * fill))
}

let _instance = null
export function getZoom() { return _instance ? _instance.getZoom() : 40 }

export class CameraSystem {
  constructor() {
    _instance = this
    this._pose = { target: new THREE.Vector3(70, 0, -40), az: OVERVIEW.az + 0.5, el: 55 * DEG, zoom: 110, fov: LONG_LENS, cut: NO_CUT }
    this._goal = { target: new THREE.Vector3(), az: OVERVIEW.az, el: OVERVIEW.el, zoom: this._fitOverviewZoom(), fov: LONG_LENS, cut: NO_CUT }
    this._arriving = true
    this._arrivalStart = performance.now()
    this._essayMode = false
    this._preEssay = null
    this._view = { mode: 'overview', estate: null, walkway: 0 }
    this._estates = {}          // name → { center, outward, walkways: [{ a, b, y, label }] }
    this._listeners = []
    this._dir = new THREE.Vector3()
    this._camera = new THREE.PerspectiveCamera(LONG_LENS, 1, 0.1, 3000)
    this._apply()
    this._setupInput()
    onTick((now, dt) => this._tick(now, dt))
  }

  // ── Public API ──────────────────────────────────────────

  get camera() { return this._camera }
  isEssayMode() { return this._essayMode }
  getZoom() { return this._pose.zoom }
  getTarget() { return this._pose.target }
  get view() { return { ...this._view, walkways: this._view.estate ? this._estates[this._view.estate]?.walkways.length || 0 : 0 } }
  onViewChange(fn) { this._listeners.push(fn) }

  // Per-estate data for framing and walkway views, in world coordinates.
  setEstates(estates) {
    this._estates = estates
  }

  overview() {
    this._setView({ mode: 'overview', estate: null, walkway: 0 })
    Object.assign(this._goal, { az: OVERVIEW.az, el: OVERVIEW.el, zoom: this._fitOverviewZoom(), fov: LONG_LENS, cut: NO_CUT })
    this._goal.target.set(0, 0, 0)
  }

  // Frame one estate from outside, so its back decks and bridges face the camera.
  frameEstate(name) {
    const e = this._estates[name]
    if (!e) return
    this._setView({ mode: 'estate', estate: name, walkway: 0 })
    this._goal.target.copy(e.center)
    this._goal.az = Math.atan2(e.outward.x, e.outward.z) + 30 * DEG
    this._goal.el = ESTATE_EL
    this._goal.zoom = Math.max(e.radius * this._mobileFactor(), 12)
    this._goal.fov = LONG_LENS
    this._goal.cut = NO_CUT
  }

  // Look along (or across) walkway `index` of the current estate.
  walkway(mode, index = this._view.walkway) {
    const name = this._view.estate || this._nearestEstate()
    const e = this._estates[name]
    if (!e || !e.walkways.length) return
    const n = e.walkways.length
    const i = ((index % n) + n) % n
    const w = e.walkways[i]
    const along = new THREE.Vector3().subVectors(w.b, w.a).setY(0).normalize()
    const mid = new THREE.Vector3().addVectors(w.a, w.b).multiplyScalar(0.5)
    const spec = WALK[mode]
    this._setView({ mode, estate: name, walkway: i })
    if (mode === 'along') {
      // Stand at end a, at eye height, and look toward b.
      const ahead = Math.min(spec.ahead, w.a.distanceTo(w.b) / 2)
      const rise = (w.b.y - w.a.y) / Math.max(1, w.a.distanceTo(w.b))
      this._goal.target.copy(w.a).addScaledVector(along, ahead).setY(w.a.y + spec.eye + rise * ahead)
      this._goal.az = Math.atan2(-along.x, -along.z)
      this._goal.zoom = ahead * Math.tan((spec.fov / 2) * DEG) / Math.cos(spec.el)
      this._goal.cut = NO_CUT
    } else {
      // Side-on from the outer side of the deck (away from the estate centre).
      const side = new THREE.Vector3(along.z, 0, -along.x)
      if (side.dot(new THREE.Vector3().subVectors(mid, e.center)) < 0) side.negate()
      this._goal.target.set(mid.x, (w.a.y + w.b.y) / 2 + 0.6, mid.z)
      this._goal.az = Math.atan2(side.x, side.z)
      this._goal.zoom = Math.max(4.5, w.a.distanceTo(w.b) / (2.1 * this._aspect()))
      this._goal.cut = spec.cut
    }
    this._goal.el = spec.el
    this._goal.fov = spec.fov
  }

  stepWalkway(delta) {
    const mode = this._view.mode === 'across' ? 'across' : 'along'
    this.walkway(mode, this._view.walkway + delta)
  }

  toggleAcross() {
    this.walkway(this._view.mode === 'along' ? 'across' : 'along')
  }

  rotate(steps) {
    // Quarter-turns from estate and overview views; finer from walkway views.
    this._goal.az += steps * (this._view.mode === 'overview' || this._view.mode === 'estate' ? 45 : 20) * DEG
    if (this._view.mode === 'along' || this._view.mode === 'across') this._freeView()
  }

  zoomBy(factor) {
    this._goal.zoom = THREE.MathUtils.clamp(this._goal.zoom * factor, ZOOM_MIN, ZOOM_MAX)
  }

  panTo(x, z) {
    if (this._essayMode) return
    this._goal.target.set(x, 0, z)
  }

  enterEssayMode(worldPos, options = {}) {
    if (this._essayMode) return
    this._arriving = false
    this._essayMode = true
    this._preEssay = { ...this._goal, target: this._goal.target.clone() }
    this._preEssayView = this._view
    this._setView({ mode: 'essay', estate: options.estate || null, walkway: 0 })

    const toCenter = new THREE.Vector3(-worldPos.x, 0, -worldPos.z).normalize()
    const dir = options.direction
      ? options.direction.clone().normalize()
      : options.frontal
        ? toCenter.clone()
        : new THREE.Vector3(toCenter.x, 0.42, toCenter.z).normalize()
    const panel = this._panelPx()
    let zoom = options.buildingSize
      ? zoomToFit(options.buildingSize, dir, panel, 0.8)
      : options.buildingHeight ? options.buildingHeight / 1.5 : 13
    zoom = Math.min(zoom, ZOOM_MAX)
    // Frontal essays keep only the foreground strip in front of the subject.
    const cut = options.frontal ? Math.max(8, Math.hypot(worldPos.x, worldPos.z) * 0.35) : NO_CUT

    // Shift the subject left so the panel doesn't cover it.
    const screenRight = new THREE.Vector3(dir.z, 0, -dir.x).normalize()
    const target = worldPos.clone().add(screenRight.multiplyScalar((panel / window.innerHeight) * zoom))
    target.y = options.buildingCenterY ?? (options.frontal ? 9 : 4)

    Object.assign(this._goal, { az: Math.atan2(dir.x, dir.z), el: Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)), zoom, fov: LONG_LENS, cut })
    this._goal.target.copy(target)
  }

  exitEssayMode() {
    if (!this._essayMode) return
    this._essayMode = false
    if (this._preEssayView) this._setView(this._preEssayView)
    const p = this._preEssay
    if (p) {
      this._goal.target.copy(p.target)
      Object.assign(this._goal, { az: p.az, el: p.el, zoom: p.zoom, fov: p.fov, cut: p.cut })
    }
  }

  // ── Internals ───────────────────────────────────────────

  _setView(v) {
    this._view = v
    for (const fn of this._listeners) fn(this.view)
  }

  // Any hand-driven change from a walkway view leaves it, keeping the cut-away
  // depth so the view doesn't jump.
  _freeView() {
    if (this._view.mode === 'free') return
    this._setView({ ...this._view, mode: 'free' })
  }

  _aspect() { return window.innerWidth / window.innerHeight }
  // Narrow screens see less width for the same view height, so frame a little wider.
  _mobileFactor() { return this._aspect() < 0.8 ? 1.45 : this._aspect() < 1.2 ? 1.2 : 1 }
  _panelPx() { return window.innerWidth < 720 ? 0 : PANEL_PX }
  _fitOverviewZoom() { return 46 * this._mobileFactor() }

  _nearestEstate() {
    let best = null, bestD = Infinity
    for (const [name, e] of Object.entries(this._estates)) {
      const d = e.center.distanceTo(this._goal.target)
      if (d < bestD && e.walkways.length) { best = name; bestD = d }
    }
    return best
  }

  _tick(now, dt) {
    let k = 1 - Math.exp(-EASE * Math.min(dt, 0.1))
    if (this._arriving) {
      const t = Math.min(1, (now - this._arrivalStart) / ARRIVAL_MS)
      k = 1 - Math.exp(-2.2 * Math.min(dt, 0.1))
      if (t >= 1) {
        this._arriving = false
        document.getElementById('arrival-overlay')?.classList.add('done')
        document.body.classList.add('arrived')
      }
    }
    this._keyPan(dt)
    const p = this._pose, g = this._goal
    p.target.lerp(g.target, k)
    p.az = lerpAngle(p.az, g.az, k)
    p.el += (g.el - p.el) * k
    // Zoom, lens and cut ease on a log scale, so 110 → 3 or 12° → 62° glide.
    const logLerp = (a, b) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * k)
    p.zoom = logLerp(p.zoom, g.zoom)
    p.fov = logLerp(p.fov, g.fov)
    p.cut = logLerp(p.cut, g.cut)
    this._apply()
  }

  // Distance that shows `zoom` half-height at the target through the lens.
  _distance(p = this._pose) { return p.zoom / Math.tan((p.fov / 2) * DEG) }

  _apply() {
    const p = this._pose, c = this._camera
    const d = this._distance()
    dirFrom(p.az, p.el, this._dir)
    c.position.copy(p.target).addScaledVector(this._dir, d)
    c.up.set(0, 1, 0)
    c.lookAt(p.target)
    c.fov = p.fov
    c.aspect = this._aspect()
    c.near = Math.max(0.1, d - p.cut)
    c.far = d + 900
    c.updateProjectionMatrix()
  }

  // Screen axes on the ground plane, for panning.
  _groundAxes() {
    const right = new THREE.Vector3(Math.cos(this._pose.az), 0, -Math.sin(this._pose.az))
    const up = new THREE.Vector3(-Math.sin(this._pose.az), 0, -Math.cos(this._pose.az))
    return { right, up }
  }

  _pan(dxPx, dyPx) {
    const scale = (2 * this._goal.zoom) / window.innerHeight
    const { right, up } = this._groundAxes()
    // Looking down steeply, a screen pixel covers less ground front-to-back.
    const depthScale = 1 / Math.max(0.35, Math.sin(this._pose.el))
    this._goal.target.addScaledVector(right, -dxPx * scale).addScaledVector(up, dyPx * scale * depthScale)
    if (this._view.mode !== 'free' && this._view.mode !== 'overview') this._freeView()
  }

  _turn(dxPx, dyPx) {
    this._goal.az -= dxPx * 0.006
    this._goal.el = THREE.MathUtils.clamp(this._goal.el + dyPx * 0.004, EL_MIN, EL_MAX)
    this._freeView()
  }

  // Zoom keeping the point under (cx, cy) in place.
  _zoomAt(factor, cx, cy) {
    const before = this._goal.zoom
    const after = THREE.MathUtils.clamp(before * factor, ZOOM_MIN, ZOOM_MAX)
    if (after === before) return
    const nx = cx / window.innerWidth * 2 - 1, ny = 1 - cy / window.innerHeight * 2
    const { right, up } = this._groundAxes()
    const depthScale = 1 / Math.max(0.35, Math.sin(this._pose.el))
    const d = before - after
    this._goal.target.addScaledVector(right, nx * d * this._aspect()).addScaledVector(up, ny * d * depthScale)
    this._goal.zoom = after
  }

  _keyPan(dt) {
    if (this._essayMode || this._arriving) return
    const k = this._keys
    const x = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0)
    const y = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0)
    if (!x && !y) return
    const step = PAN_SPEED * window.innerHeight * dt
    this._pan(-x * step, y * step)
  }

  // Keys typed into the submit form, or pressed while an essay is open, aren't camera keys.
  _locked(e) {
    return this._essayMode || Boolean(e.target?.closest?.('input, textarea, select'))
  }

  _setupInput() {
    const canvas = document.getElementById('citizens-canvas')
    this._keys = {}

    window.addEventListener('keydown', (e) => {
      if (this._locked(e)) return
      this._keys[e.code] = true
      const handled = {
        KeyQ: () => this.rotate(-1), KeyE: () => this.rotate(1),
        Equal: () => this.zoomBy(0.8), NumpadAdd: () => this.zoomBy(0.8),
        Minus: () => this.zoomBy(1.25), NumpadSubtract: () => this.zoomBy(1.25),
        KeyO: () => this.overview(),
        BracketLeft: () => this.stepWalkway(-1), BracketRight: () => this.stepWalkway(1),
        KeyV: () => this.toggleAcross(),
      }[e.code]
      if (handled && !e.metaKey && !e.ctrlKey) { this._arriving = false; handled() }
    })
    window.addEventListener('keyup', (e) => { this._keys[e.code] = false })
    window.addEventListener('blur', () => { this._keys = {} })

    // ── Pointers: mouse, pen and touch through one path ──
    const pointers = new Map()
    let last = null          // previous gesture sample: { x, y, dist, angle }
    let turning = false

    const sample = () => {
      const pts = [...pointers.values()]
      const x = pts.reduce((s, p) => s + p.x, 0) / pts.length
      const y = pts.reduce((s, p) => s + p.y, 0) / pts.length
      if (pts.length < 2) return { x, y }
      const dx = pts[1].x - pts[0].x, dy = pts[1].y - pts[0].y
      return { x, y, dist: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) }
    }

    canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    canvas.addEventListener('pointerdown', (e) => {
      if (this._essayMode) return
      this._arriving = false
      canvas.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      turning = e.button === 2 || e.shiftKey
      last = sample()
    })
    canvas.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId) || this._essayMode) return
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const now = sample()
      if (!last || (now.dist === undefined) !== (last.dist === undefined)) { last = now; return }
      const dx = now.x - last.x, dy = now.y - last.y
      if (now.dist !== undefined) {
        // Two fingers: pan with the midpoint, pinch to zoom, twist to turn.
        this._pan(dx, dy)
        if (last.dist > 0) this._zoomAt(last.dist / now.dist, now.x, now.y)
        let da = now.angle - last.angle
        if (da > Math.PI) da -= 2 * Math.PI
        if (da < -Math.PI) da += 2 * Math.PI
        if (Math.abs(da) > 0.002) { this._goal.az -= da; this._freeView() }
      } else if (turning) {
        this._turn(dx, dy)
      } else {
        this._pan(dx, dy)
      }
      last = now
    })
    const end = (e) => {
      pointers.delete(e.pointerId)
      last = pointers.size ? sample() : null
      if (!pointers.size) turning = false
    }
    canvas.addEventListener('pointerup', end)
    canvas.addEventListener('pointercancel', end)

    // ── Wheel: mouse wheel zooms; trackpad scrolls pan and pinches zoom ──
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault()
      if (this._essayMode) return
      this._arriving = false
      const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1
      const dx = e.deltaX * px, dy = e.deltaY * px
      // Pinch arrives as ctrl+wheel. A trackpad scroll has horizontal motion or
      // fine, fractional steps; a mouse wheel moves in coarse vertical notches.
      const trackpadScroll = !e.ctrlKey && (Math.abs(dx) > 0.5 || (e.deltaMode === 0 && Math.abs(dy) < 40 && !Number.isInteger(dy)))
      if (trackpadScroll) {
        this._pan(-dx, -dy)
      } else {
        const factor = Math.exp(dy * (e.ctrlKey ? 0.01 : 0.0015))
        this._zoomAt(factor, e.clientX, e.clientY)
        if (this._view.mode !== 'overview' && this._view.mode !== 'estate') this._freeView()
      }
    }, { passive: false })

    window.addEventListener('resize', () => {
      if (this._view.mode === 'overview') this._goal.zoom = this._fitOverviewZoom()
      this._apply()
    })
  }
}
