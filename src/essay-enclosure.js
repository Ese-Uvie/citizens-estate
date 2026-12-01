import * as THREE from 'three'
import { scene, onTick } from './scene.js'
import { COLORS, getMaterial } from './palette.js'
import { COMMON_CENTER, COMMON_HALF } from './commons.js'

// ── The Enclosure sequence ────────────────────────────────
// Runs when Essay 04 (The Commons) is opened. The common is
// first shown in use, then surveyed, then hedged, then held in
// severalty, and finally hoarded. The interaction is the
// argument: you do not read about enclosure, you watch the
// rights come off the land one at a time.

const T_USE     = 0
const T_SURVEY  = 16000
const T_ENCLOSE = 29000
const T_AFTER   = 45000
const T_HOARD   = 58000
const T_END     = 72000

const PHASES = [
  { at: T_USE,     year: 'c. 1750', title: 'The common in use',
    line: 'Firewood, turf, pannage, grazing, gleaning. Nobody owns it. Everybody has a right in it.' },
  { at: T_SURVEY,  year: '1801',    title: 'The surveyor sets out the lines',
    line: 'The General Inclosure Act standardises the paperwork. A commissioner rules straight lines across a field that has never had one.' },
  { at: T_ENCLOSE, year: '1809',    title: 'The award',
    line: 'Hedge, ditch and post. The rights are extinguished on paper first, then in quickthorn.' },
  { at: T_AFTER,   year: '1830',    title: 'Held in severalty',
    line: 'The land yields more. What it no longer yields has no column in the ledger.' },
  { at: T_HOARD,   year: '2013',    title: 'A new piece of London',
    line: 'The hoarding goes up around the Heygate. The same sentence, in a different material.' },
]

// Grid of the award: two lines north–south, one east–west
const LINES_X = [-5.5, 6.0]
const LINES_Z = [0.0]
const BOUND   = { x: 15.5, z: 12.5 }

const CHALK      = 0xF2ECDC
const HEDGE_COL  = 0x5E7440
const POST_COL   = 0x8A7454
const HOARD_COL  = 0xE8DFCE

const _v = new THREE.Vector3()

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v }
function ramp(elapsed, from, dur) { return clamp01((elapsed - from) / dur) }
function easeOut(t) { return 1 - Math.pow(1 - t, 3) }

function makeRng(seed) {
  let s = seed
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
}

// ── Figures and animals ───────────────────────────────────

const _bodyGeo = new THREE.BoxGeometry(0.36, 0.62, 0.22)
const _headGeo = new THREE.SphereGeometry(0.16, 5, 4)

function makeFigure(color, prop) {
  const g = new THREE.Group()
  const mat = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 1 })
  const body = new THREE.Mesh(_bodyGeo, mat)
  body.position.y = 0.31
  body.castShadow = true
  g.add(body)
  const head = new THREE.Mesh(_headGeo, new THREE.MeshLambertMaterial({
    color: 0xC8B89A, transparent: true, opacity: 1,
  }))
  head.position.y = 0.76
  g.add(head)
  if (prop) addProp(g, prop)

  g.userData.body = body
  g.userData.mats = [mat, head.material]
  return g
}

// A figure with nothing in its hands is just a figure. The prop is
// what names the right: a faggot of wood, a gleaning basket, a
// turf spade, a pail from the pond.

function addProp(g, kind) {
  if (kind === 'bundle') {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.3, 0.26), getMaterial(0x8A7050))
    b.position.set(0, 0.62, -0.2)
    b.rotation.z = 0.2
    b.castShadow = true
    g.add(b)
  } else if (kind === 'basket') {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.15, 0.24, 6), getMaterial(0x9A8460))
    b.position.set(0.27, 0.34, 0.06)
    g.add(b)
  } else if (kind === 'spade') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 4), getMaterial(0x8A7458))
    shaft.position.set(0.26, 0.42, 0.16)
    shaft.rotation.x = 0.55
    g.add(shaft)
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.04), getMaterial(0x7A7670))
    blade.position.set(0.26, 0.06, 0.42)
    blade.rotation.x = 0.55
    g.add(blade)
  } else if (kind === 'pail') {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.2, 6), getMaterial(0x8A8078))
    p.position.set(0.3, 0.26, 0)
    g.add(p)
  }
}

function makeAnimal(kind) {
  const g = new THREE.Group()
  const col = kind === 'pig' ? 0xC9A296 : 0x8A7660
  const mat = new THREE.MeshLambertMaterial({ color: col, transparent: true, opacity: 1 })
  const s   = kind === 'pig' ? 0.62 : 1.0
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.85 * s, 0.44 * s, 0.36 * s), mat)
  body.position.y = 0.42 * s
  body.castShadow = true
  g.add(body)
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.3 * s, 0.28 * s, 0.28 * s), mat)
  head.position.set(0.52 * s, 0.36 * s, 0)
  g.add(head)
  const legMat = getMaterial(kind === 'pig' ? 0xA88478 : 0x6E5E4C)
  for (const [lx, lz] of [[-0.28, -0.13], [0.28, -0.13], [-0.28, 0.13], [0.28, 0.13]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09 * s, 0.42 * s, 0.09 * s), legMat)
    leg.position.set(lx * s, 0.21 * s, lz * s)
    g.add(leg)
  }
  g.userData.head = head
  g.userData.mats = [mat]
  return g
}

// ── EnclosureEffect ───────────────────────────────────────

export class EnclosureEffect {
  constructor() {
    this._active   = false
    this._start    = 0
    this._group    = null
    this._actors   = []
    this._felled   = []
    this._caption  = this._buildCaption()
    this._phaseIdx = -1
    onTick((now, dt) => this._tick(now, dt))
  }

  isRunning() { return this._active }

  start(commonTrees = []) {
    this.stop()
    this._active = true
    this._start  = performance.now()
    this._phaseIdx = -1

    const g = new THREE.Group()
    g.position.set(COMMON_CENTER.x, 0, COMMON_CENTER.z)
    scene.add(g)
    this._group = g

    const rng = makeRng(1809)
    this._buildActors(g, rng)
    this._buildSurvey(g)
    this._buildHedges(g, rng)
    this._buildParcels(g)
    this._buildHoarding(g)
    this._pickFelled(commonTrees)

    this._caption.el.classList.add('open')
  }

  stop() {
    this._active = false
    if (this._group) {
      this._group.traverse((o) => {
        if (o.isMesh) {
          if (o.geometry && o.geometry !== _bodyGeo && o.geometry !== _headGeo) o.geometry.dispose()
        }
      })
      scene.remove(this._group)
      this._group = null
    }
    for (const f of this._felled) {
      f.tree.rotation.z = f.rot
      f.tree.position.y = 0
    }
    this._felled = []
    this._actors = []
    this._caption.el.classList.remove('open')
  }

  // ── Caption ─────────────────────────────────────────────

  _buildCaption() {
    const el = document.createElement('div')
    el.id = 'enclosure-caption'
    el.innerHTML = `
      <div class="ec-head">
        <span class="ec-year"></span>
        <span class="ec-title"></span>
      </div>
      <p class="ec-line"></p>
      <div class="ec-steps">${PHASES.map(() => '<i></i>').join('')}</div>
      <button class="ec-replay" type="button">Again</button>
    `
    document.body.appendChild(el)
    el.querySelector('.ec-replay').addEventListener('click', () => {
      if (this._active) { this._start = performance.now(); this._phaseIdx = -1 }
    })
    return {
      el,
      year:  el.querySelector('.ec-year'),
      title: el.querySelector('.ec-title'),
      line:  el.querySelector('.ec-line'),
      steps: [...el.querySelectorAll('.ec-steps i')],
    }
  }

  _setCaption(idx) {
    const p = PHASES[idx]
    this._caption.year.textContent  = p.year
    this._caption.title.textContent = p.title
    this._caption.line.textContent  = p.line
    this._caption.steps.forEach((s, i) => s.classList.toggle('on', i <= idx))
    this._caption.el.classList.remove('flash')
    void this._caption.el.offsetWidth
    this._caption.el.classList.add('flash')
  }

  // ── Builders ────────────────────────────────────────────

  _buildActors(g, rng) {
    const ROLES = [
      { role: 'wood',  color: 0x74644F, at: [-7.5, -10],
        targets: [[-14, 2.5], [-7.5, -10], [-1.5, -11], [10.5, -2.5]],
        speed: 1.5, pause: [2.2, 3.6], stoop: true, witness: true, prop: 'bundle' },
      { role: 'glean', color: 0x8A7A64, at: [-10.5, 6.5],
        targets: [[-12, 7], [-8.5, 8], [-4.5, 7.5], [-1, 8.5]],
        speed: 0.5, pause: [1.4, 2.4], stoop: true, prop: 'basket' },
      { role: 'turf',  color: 0x6E6250, at: [-13, 5.4],
        targets: [[-13.2, 5.0], [-12.5, 7.6]],
        speed: 0.7, pause: [2.6, 4.0], stoop: true, prop: 'spade' },
      { role: 'child', color: 0x9A8A70, at: [2, 3],
        targets: [[-3, 5.5], [7.5, -7.5], [1.5, -2], [8.5, 6.5]],
        speed: 3.2, pause: [0.3, 0.9] },
      { role: 'water', color: 0x80705C, at: [-9, 11],
        targets: [[8.5, 6.2], [-9, 11]],
        speed: 1.1, pause: [1.6, 3.0], prop: 'pail' },
    ]

    for (const cfg of ROLES) {
      const mesh = makeFigure(cfg.color, cfg.prop)
      mesh.scale.setScalar(1.8)
      mesh.position.set(cfg.at[0], 0, cfg.at[1])
      g.add(mesh)
      const actor = {
        ...cfg, mesh, mode: 'work', ti: 0, timer: 0.6,
        target: new THREE.Vector3(cfg.targets[0][0], 0, cfg.targets[0][1]),
        exit: [[-11.5, 13.5], [-16, 18]], phase: rng() * 6.28,
      }
      this._actors.push(actor)
    }

    for (const [kind, x, z, r] of [['pig', 7.5, -6.2, 2.4], ['cow', 0.5, 6.0, 6.0]]) {
      const mesh = makeAnimal(kind)
      mesh.scale.setScalar(1.7)
      mesh.position.set(x, 0, z)
      g.add(mesh)
      this._actors.push({
        role: kind, mesh, animal: true, mode: 'work', home: [x, z], roam: r,
        speed: kind === 'pig' ? 0.7 : 0.35, pause: [1.2, 3.0], timer: 0.5,
        target: new THREE.Vector3(x, 0, z), rng, phase: rng() * 6.28,
        exit: [[-12, 13.5], [-17, 19]],
      })
    }

    // Traces that accumulate while the common is in use
    this._traces = { sticks: [], turves: [] }
    const stickMat = getMaterial(0x8A7050)
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.05, 4), stickMat)
      s.rotation.z = Math.PI / 2
      s.rotation.y = (rng() - 0.5) * 0.6
      s.position.set(-9.1 + (rng() - 0.5) * 0.3, 0.28 + Math.floor(i / 3) * 0.12, 7.0 + (i % 3) * 0.14)
      s.visible = false
      g.add(s)
      this._traces.sticks.push(s)
    }
    const turfMat = getMaterial(0x6A5A46)
    for (let i = 0; i < 4; i++) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 0.55), turfMat)
      t.position.set(-12.5 + (i % 2) * 0.06, 0.77 + i * 0.14, 8.0)
      t.rotation.y = (i % 2) * 0.14
      t.visible = false
      g.add(t)
      this._traces.turves.push(t)
    }
  }

  _buildSurvey(g) {
    const lines  = []
    const stakes = []
    const chalkMat = () => new THREE.MeshBasicMaterial({
      color: CHALK, transparent: true, opacity: 0.0, depthWrite: false,
    })

    const addLine = (axis, at, delay) => {
      const mat = chalkMat()
      const geo = axis === 'x'
        ? new THREE.PlaneGeometry(0.18, BOUND.z * 2)
        : new THREE.PlaneGeometry(BOUND.x * 2, 0.18)
      const m = new THREE.Mesh(geo, mat)
      m.rotation.x = -Math.PI / 2
      m.position.set(axis === 'x' ? at : 0, 0.035, axis === 'z' ? at : 0)
      if (axis === 'x') m.scale.y = 0.001; else m.scale.x = 0.001
      g.add(m)
      lines.push({ mesh: m, axis, mat, delay })

      const span = axis === 'x' ? BOUND.z : BOUND.x
      for (let d = -span + 1.5; d <= span - 1.5; d += 3.2) {
        const post = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.62, 0.11),
          getMaterial(POST_COL)
        )
        post.position.set(axis === 'x' ? at : d, 0.31, axis === 'z' ? at : d)
        post.scale.y = 0.001
        g.add(post)
        stakes.push({ mesh: post, delay: delay + 900 + Math.abs(d) * 90 })
      }
    }

    addLine('x', -BOUND.x, 0)
    addLine('x',  BOUND.x, 400)
    addLine('z', -BOUND.z, 800)
    addLine('z',  BOUND.z, 1200)
    for (let i = 0; i < LINES_X.length; i++) addLine('x', LINES_X[i], 2200 + i * 900)
    for (let i = 0; i < LINES_Z.length; i++) addLine('z', LINES_Z[i], 4200 + i * 900)

    // The surveyor and his instrument, standing off the field
    const kit = new THREE.Group()
    kit.position.set(-19.5, 0, -1.5)
    const legMat = getMaterial(0x6A5A48)
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.25, 4), legMat)
      leg.position.set(Math.cos(a) * 0.22, 0.6, Math.sin(a) * 0.22)
      leg.rotation.z = Math.cos(a) * 0.28
      leg.rotation.x = -Math.sin(a) * 0.28
      kit.add(leg)
    }
    const scope = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.14), getMaterial(0x8A8078))
    scope.position.y = 1.32
    kit.add(scope)
    const surveyor = makeFigure(0x4E4A46)
    surveyor.scale.setScalar(1.8)
    surveyor.position.set(0.8, 0, 0.5)
    kit.add(surveyor)
    kit.visible = false
    g.add(kit)

    this._survey = { lines, stakes, kit, point: new THREE.Vector3(-19.5, 0, -1.5) }
  }

  _buildHedges(g, rng) {
    const rows = []
    const addRow = (axis, at, delay) => {
      const span = axis === 'x' ? BOUND.z : BOUND.x
      const mat  = new THREE.MeshLambertMaterial({ color: HEDGE_COL })
      const bank = new THREE.Mesh(
        axis === 'x'
          ? new THREE.BoxGeometry(0.7, 0.26, span * 2)
          : new THREE.BoxGeometry(span * 2, 0.26, 0.7),
        getMaterial(0x9A8A6C)
      )
      bank.position.set(axis === 'x' ? at : 0, 0.13, axis === 'z' ? at : 0)
      bank.scale.y = 0.001
      g.add(bank)
      rows.push({ mesh: bank, delay, height: 1 })

      for (let d = -span; d <= span; d += 0.85) {
        const bush = new THREE.Mesh(new THREE.SphereGeometry(0.52, 5, 4), mat)
        bush.scale.set(1.0, 0.001, 0.72)
        bush.position.set(axis === 'x' ? at : d, 0.5, axis === 'z' ? at : d)
        bush.rotation.y = axis === 'x' ? Math.PI / 2 : 0
        bush.castShadow = true
        g.add(bush)
        rows.push({ mesh: bush, delay: delay + 500 + Math.abs(d) * 110 + rng() * 300, height: 1.05 })
      }
    }

    addRow('x', -BOUND.x, 0)
    addRow('z',  BOUND.z, 700)
    addRow('x',  BOUND.x, 1400)
    addRow('z', -BOUND.z, 2100)
    for (let i = 0; i < LINES_X.length; i++) addRow('x', LINES_X[i], 3200 + i * 1200)
    for (let i = 0; i < LINES_Z.length; i++) addRow('z', LINES_Z[i], 5600 + i * 1200)

    this._hedges = rows
  }

  _buildParcels(g) {
    const xs = [-BOUND.x, LINES_X[0], LINES_X[1], BOUND.x]
    const zs = [-BOUND.z, LINES_Z[0], BOUND.z]
    const COLS = [0xC0A85C, 0x8E9E5E, 0xA88C68, 0x99A45E, 0xBCA860, 0xA89880]
    const parcels = []
    let i = 0
    for (let cx = 0; cx < 3; cx++) {
      for (let cz = 0; cz < 2; cz++) {
        const w = xs[cx + 1] - xs[cx]
        const h = zs[cz + 1] - zs[cz]
        const mat = new THREE.MeshLambertMaterial({
          color: COLS[i % COLS.length], transparent: true, opacity: 0,
        })
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.5, h - 0.5), mat)
        m.rotation.x = -Math.PI / 2
        m.position.set((xs[cx] + xs[cx + 1]) / 2, 0.028, (zs[cz] + zs[cz + 1]) / 2)
        g.add(m)
        parcels.push({ mat, delay: i * 700 })
        i++
      }
    }
    this._parcels = parcels
  }

  _buildHoarding(g) {
    const boards = []
    const mat = new THREE.MeshLambertMaterial({ color: HOARD_COL })
    const z   = BOUND.z + 1.6
    let i = 0
    for (let x = -BOUND.x; x <= BOUND.x; x += 2.3) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.2, 0.14), mat)
      b.position.set(x, 1.6, z)
      b.scale.y = 0.001
      b.castShadow = true
      g.add(b)
      boards.push({ mesh: b, delay: i * 160 })
      i++
    }

    const towers = []
    const tMat = new THREE.MeshLambertMaterial({ color: 0xB6B0A6 })
    for (const [tx, tz, h] of [[-9, -4, 9], [2.5, -6.5, 12.5], [11, -2, 7.5]]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(3.2, h, 3.2), tMat)
      t.position.set(tx, h / 2, tz)
      t.scale.y = 0.001
      t.castShadow = true
      g.add(t)
      towers.push({ mesh: t, delay: 1800 + towers.length * 1100, h })
    }

    this._hoarding = { boards, towers }
  }

  _pickFelled(trees) {
    const near = []
    for (const t of trees) {
      if (!t.userData.fellable) continue
      const x = t.position.x, z = t.position.z
      if (Math.abs(x) > BOUND.x - 0.5 || Math.abs(z) > BOUND.z - 0.5) continue
      const d = Math.min(
        ...LINES_X.map(l => Math.abs(x - l)),
        ...LINES_Z.map(l => Math.abs(z - l))
      )
      if (d < 2.4) near.push({ tree: t, d })
    }
    near.sort((a, b) => a.d - b.d)
    this._felled = near.slice(0, 3).map((n, i) => ({
      tree: n.tree, rot: n.tree.rotation.z, delay: 2400 + i * 2600,
    }))
  }

  // ── Frame update ────────────────────────────────────────

  _tick(now, dt) {
    if (!this._active || !this._group) return
    const e = now - this._start

    let idx = 0
    for (let i = 0; i < PHASES.length; i++) if (e >= PHASES[i].at) idx = i
    if (idx !== this._phaseIdx) { this._phaseIdx = idx; this._setCaption(idx) }

    this._updateActors(e, dt, now)
    this._updateTraces(e)
    this._updateSurvey(e)
    this._updateHedges(e)
    this._updateFelling(e)
    this._updateParcels(e)
    this._updateHoarding(e)
  }

  _step(a, dt) {
    _v.set(a.target.x - a.mesh.position.x, 0, a.target.z - a.mesh.position.z)
    const d = _v.length()
    if (d < 0.14) return true
    _v.normalize()
    a.mesh.position.x += _v.x * a.speed * dt
    a.mesh.position.z += _v.z * a.speed * dt
    a.mesh.rotation.y = Math.atan2(_v.x, _v.z)
    return false
  }

  _nextTarget(a) {
    if (a.animal) {
      const ang = a.rng() * Math.PI * 2
      const r   = a.rng() * a.roam
      a.target.set(a.home[0] + Math.cos(ang) * r, 0, a.home[1] + Math.sin(ang) * r)
    } else {
      a.ti = (a.ti + 1) % a.targets.length
      a.target.set(a.targets[a.ti][0], 0, a.targets[a.ti][1])
    }
  }

  _updateActors(e, dt, now) {
    const t = now * 0.001

    for (let i = 0; i < this._actors.length; i++) {
      const a    = this._actors[i]
      const body = a.mesh.userData.body

      if (a.mode === 'work' && e >= T_SURVEY + i * 600) {
        a.mode = 'watch'
        if (body) { body.rotation.x = 0; body.position.y = 0.31 }
      }
      if (a.mode === 'watch' && e >= T_ENCLOSE + 2000 + i * 1700) {
        a.mode = 'leave'
        a.ei = 0
        a.target.set(a.exit[0][0], 0, a.exit[0][1])
      }

      if (a.mode === 'work') {
        if (a.timer > 0) {
          a.timer -= dt
          if (body) {
            if (a.stoop) {
              body.rotation.x = 0.45 + Math.sin(t * 2.6 + a.phase) * 0.38
              body.position.y = 0.26
            } else {
              body.position.y = 0.31 + Math.sin(t * 1.6 + a.phase) * 0.012
            }
          }
          if (a.animal && a.mesh.userData.head) {
            a.mesh.userData.head.position.y = 0.16 + Math.sin(t * 3 + a.phase) * 0.04
          }
          if (a.timer <= 0) this._nextTarget(a)
        } else {
          if (body) { body.rotation.x = 0; body.position.y = 0.31 + Math.abs(Math.sin(t * 7 + a.phase)) * 0.03 }
          if (this._step(a, dt)) {
            a.timer = a.pause[0] + Math.random() * (a.pause[1] - a.pause[0])
          }
        }
      } else if (a.mode === 'watch') {
        a.mesh.rotation.y = Math.atan2(
          this._survey.point.x - a.mesh.position.x,
          this._survey.point.z - a.mesh.position.z
        )
        if (body) body.position.y = 0.31 + Math.sin(t * 1.2 + a.phase) * 0.008
      } else if (a.mode === 'leave') {
        if (body) body.position.y = 0.31 + Math.abs(Math.sin(t * 6 + a.phase)) * 0.03
        if (this._step(a, dt)) {
          a.ei++
          if (a.witness) {
            a.mode = 'stand'
            a.mesh.rotation.y = Math.atan2(-a.mesh.position.x, -a.mesh.position.z)
          } else if (a.ei >= a.exit.length) {
            a.mode = 'fade'
            a.fade = 1
          } else {
            a.target.set(a.exit[a.ei][0], 0, a.exit[a.ei][1])
          }
        }
      } else if (a.mode === 'fade') {
        a.fade -= dt * 0.8
        for (const m of a.mesh.userData.mats) m.opacity = Math.max(0, a.fade)
        if (a.fade <= 0) { a.mesh.visible = false; a.mode = 'gone' }
      } else if (a.mode === 'stand') {
        if (body) body.position.y = 0.31 + Math.sin(t * 0.9 + a.phase) * 0.006
      }
    }
  }

  _updateTraces(e) {
    const capped = Math.min(e, T_ENCLOSE)
    const sticks = Math.floor(capped / 1700)
    const turves = Math.floor(capped / 3600)
    for (let i = 0; i < this._traces.sticks.length; i++) {
      this._traces.sticks[i].visible = i < sticks
    }
    for (let i = 0; i < this._traces.turves.length; i++) {
      this._traces.turves[i].visible = i < turves
    }
  }

  _updateSurvey(e) {
    const dissolve = 1 - ramp(e, T_ENCLOSE + 5000, 5000)
    for (const l of this._survey.lines) {
      const t = easeOut(ramp(e, T_SURVEY + l.delay, 1400))
      l.mat.opacity = 0.72 * t * dissolve
      if (l.axis === 'x') l.mesh.scale.y = Math.max(0.001, t)
      else                l.mesh.scale.x = Math.max(0.001, t)
    }
    for (const s of this._survey.stakes) {
      const t = easeOut(ramp(e, T_SURVEY + s.delay, 450))
      s.mesh.visible    = t > 0.001
      s.mesh.scale.y    = Math.max(0.001, t)
      s.mesh.position.y = 0.31 * t
    }
    this._survey.kit.visible = e >= T_SURVEY - 600 && e < T_AFTER + 3000
  }

  _updateHedges(e) {
    for (const r of this._hedges) {
      const t = easeOut(ramp(e, T_ENCLOSE + r.delay, 1600))
      r.mesh.visible = t > 0.001
      r.mesh.scale.y = Math.max(0.001, t * r.height)
      if (r.baseY === undefined) r.baseY = r.mesh.position.y
      r.mesh.position.y = r.baseY * Math.max(0.02, t)
    }
  }

  _updateFelling(e) {
    for (const f of this._felled) {
      const t = ramp(e, T_ENCLOSE + f.delay, 1600)
      f.tree.rotation.z = f.rot - (Math.PI / 2) * 0.92 * (t * t)
    }
  }

  _updateParcels(e) {
    for (const p of this._parcels) {
      p.mat.opacity = 0.6 * easeOut(ramp(e, T_AFTER + p.delay, 2200))
    }
  }

  _updateHoarding(e) {
    for (const b of this._hoarding.boards) {
      const t = easeOut(ramp(e, T_HOARD + b.delay, 700))
      b.mesh.visible    = t > 0.001
      b.mesh.scale.y    = Math.max(0.001, t)
      b.mesh.position.y = 1.6 * Math.max(0.001, t)
    }
    for (const w of this._hoarding.towers) {
      const t = easeOut(ramp(e, T_HOARD + w.delay, 2600))
      w.mesh.visible    = t > 0.001
      w.mesh.scale.y    = Math.max(0.001, t)
      w.mesh.position.y = (w.h / 2) * Math.max(0.001, t)
    }
  }
}
