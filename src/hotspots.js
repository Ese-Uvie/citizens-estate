import * as THREE from 'three'
import { renderer, onTick } from './scene.js'
import { getMaterial } from './palette.js'

// ── Hotspot data ──────────────────────────────────────────
// fragmentHtml: tour-guide prose with external links.
// labelY: world-space height used to anchor the floating name label.

const HOTSPOT_DATA = [
  {
    name: 'Faraday Memorial',
    x: 6, z: -16,
    labelY: 1.55,
    line: 'The state decides what it preserves. The memorial is listed. The housing was not.',
    fragmentHtml: `The Faraday Memorial stands at the centre of the roundabout where Kennington Lane meets Kennington Road. Designed by Rodney Gordon of the Owen Luder Partnership and completed in 1961, it takes the form of a six-metre stainless steel box raised on legs above the pavement — echoing, in miniature, the language of Brutalist housing design. Inside the casing is a working London Underground electrical substation. Historic England lists it Grade II, protecting it from demolition or alteration on the grounds that Michael Faraday, the physicist, was born nearby. The Heygate Estate, built in the same architectural tradition a decade later, had no such protection and was demolished between 2011 and 2014. <a href="https://historicengland.org.uk/listing/the-list/list-entry/1357039" target="_blank" rel="noopener">Historic England listing ↗</a>`,
  },
  {
    name: 'The Coronet, New Kent Road',
    x: 18, z: -46,
    labelY: 1.6,
    line: 'This project asks why one era\'s architecture is heritage and another\'s is a problem to be cleared.',
    fragmentHtml: `The Coronet sits on New Kent Road, roughly 300 metres south-east of the main roundabout. Built in 1872 as a theatre and later converted to an Odeon cinema, it is now a live music and events venue. When the Elephant &amp; Castle Shopping Centre immediately to its north was demolished in 2020 as part of the wider regeneration, the Coronet was one of the few buildings on the block to survive. Campaigners, including the Save the Coronet group, successfully argued for its preservation on architectural and cultural grounds. It is not formally listed but is retained within the new development masterplan. <a href="https://thecoronet.co.uk" target="_blank" rel="noopener">The Coronet ↗</a>`,
  },
  {
    name: 'Castle Square Market',
    x: 42, z: -2,
    labelY: 0.78,
    line: 'Regeneration, in Elephant & Castle as on the Heygate, has consistently meant the removal of existing communities under the language of improvement.',
    fragmentHtml: `Castle Square is a temporary outdoor market established in 2020 on what was the Elephant &amp; Castle Shopping Centre car park. It was created to rehouse traders displaced when the Shopping Centre was demolished — a community of over 100 small businesses, many of them serving Elephant &amp; Castle's Latin American community, which had traded from the centre for decades. Container-style market units were provided. Of the original traders, 61 were assessed as eligible for relocation spaces. Many did not return because rents in the new market were higher than they had been paying. The 35% Campaign has tracked the displacement in detail. <a href="https://35percent.org/heygate-estate/" target="_blank" rel="noopener">35% Campaign ↗</a>`,
  },
  {
    name: 'Aylesbury Estate',
    x: 28, z: 38,
    labelY: 2.45,
    line: 'The Aylesbury is the Heygate\'s unfinished sentence — the same political bet, the same retraction, still playing out.',
    fragmentHtml: `The Aylesbury Estate, roughly 800 metres east of Elephant &amp; Castle, is one of the largest council housing developments ever built in Europe. Constructed between 1963 and 1977, it contains 2,700 homes across a series of deck-access blocks covering around 30 acres. Tony Blair chose the Aylesbury as the location for his first speech as Prime Minister in May 1997, promising to address areas of concentrated deprivation. Demolition of the first phase began in 2010. The remaining blocks are still inhabited. The full redevelopment — managed by Southwark Council in a long-running phased programme — is expected to continue into the 2030s. <a href="https://en.wikipedia.org/wiki/Aylesbury_Estate" target="_blank" rel="noopener">Wikipedia ↗</a>`,
  },
  {
    name: 'Strata Tower',
    x: 0, z: 46,
    labelY: 4.1,
    line: 'It was built as the Heygate was being emptied — the market\'s answer arriving before the public sector\'s question had been properly closed.',
    fragmentHtml: `Strata SE1, completed in 2010 to designs by BFLS Architects, is a 43-storey residential tower containing 408 apartments. It stands 148 metres tall. The three circular apertures at the crown house wind turbines, which were required as a condition of planning permission. The turbines have been reported as generating approximately 8% of the building's electricity — considerably less than was projected at the planning stage. Strata was completed and marketed as luxury housing at the same time that the Heygate Estate, a few hundred metres to the north, was being cleared of its remaining residents. <a href="https://en.wikipedia.org/wiki/Strata_SE1" target="_blank" rel="noopener">Wikipedia ↗</a>`,
  },
  {
    name: 'Ministry of Sound, Gaunt Street',
    x: -24, z: 38,
    labelY: 1.05,
    line: 'The legal instruments of planning protect what can afford to use them. The Heygate\'s tenants could not.',
    fragmentHtml: `The Ministry of Sound has occupied its warehouse unit on Gaunt Street, off Newington Causeway, since opening in 1991. It is one of the longest-running clubs in the UK. The building's design — thick walls, no external windows, a single entrance — was intended from the outset to manage sound containment. In 2013, when a residential tower was proposed for a nearby site, the club objected on the grounds that future residents would complain about noise and could potentially force it to reduce its hours or close. The planning inspector accepted the argument. Heygate leaseholders, whose compulsory purchase orders were being confirmed in the same period, had no comparable legal mechanism. <a href="https://www.ministryofsound.com/" target="_blank" rel="noopener">Ministry of Sound ↗</a>`,
  },
  {
    name: 'Metropolitan Tabernacle',
    x: -42, z: 2,
    labelY: 1.62,
    line: 'Some institutions endure across every wave of change. The communities that lived around them are not always so durable.',
    fragmentHtml: `The Metropolitan Tabernacle stands at the Elephant &amp; Castle roundabout and has occupied this site since 1861. The building was constructed for the Baptist preacher Charles Haddon Spurgeon, whose Sunday congregations reportedly numbered in the thousands. It seats approximately 5,000 people and remains one of the largest Baptist churches in the world. The Tabernacle has survived two world wars and multiple rounds of urban redevelopment: the shopping centre opened in 1965, the Heygate was built in 1974, and the current regeneration scheme began in the early 2000s. Services continue. The congregation remains active. <a href="https://www.metropolitantabernacle.org/" target="_blank" rel="noopener">Metropolitan Tabernacle ↗</a>`,
  },
  {
    name: 'Elephant & Castle Tube Station',
    x: -16, z: -30,
    labelY: 1.95,
    line: 'Public infrastructure, built over a century by collective investment, is being reconfigured to serve a private development.',
    fragmentHtml: `Elephant &amp; Castle Underground station opened in 1890 and is served by the Bakerloo and Northern lines, making it one of the oldest stations on the network. Its existing street-level entrance has long opened onto the New Kent Road. As part of the Elephant &amp; Castle regeneration scheme led by developer Lendlease, the station is being substantially rebuilt. The new entrance is designed to connect directly to Elephant Park — the housing and commercial district built on the former Heygate Estate site. Transport for London is a formal partner in the wider regeneration. The original entrance closed in 2022 during the rebuilding works. <a href="https://tfl.gov.uk/" target="_blank" rel="noopener">Transport for London ↗</a>`,
  },
  {
    name: 'Elephant Park Hoarding',
    x: -2, z: 6,
    labelY: 2.25,
    line: 'The story a development tells about itself is a political act. This project is an attempt to tell the other story.',
    fragmentHtml: `Elephant Park is the name given by developer Lendlease to the mixed-use development built on the 10.5-hectare Heygate Estate site. Southwark Council sold the land to Lendlease in 2012. The construction hoardings erected around the site carried the phrase "A new piece of London" and imagery of young professionals, restaurants and green space. The Heygate's original population — predominantly low-income tenants in social housing — did not appear in the marketing materials. The site is now largely complete and contains 2,923 new homes, of which a minority are at social rent. <a href="https://www.elephantpark.co.uk/" target="_blank" rel="noopener">Elephant Park ↗</a>`,
  },
  {
    name: 'Heygate Street',
    x: 12, z: -12,
    labelY: 1.55,
    line: 'The Citizens\' Estate project begins here — at the point where a place disappears from the map but not from the memory of the people who lived on it.',
    fragmentHtml: `Heygate Street was a residential road in the Walworth district of south London. It was compulsorily purchased by the London Borough of Southwark and demolished in 1971 to make way for the Heygate Estate, which took the street's name. The street appears on Ordnance Survey mapping until approximately 1970 and then disappears. There is no plaque or public marker on the site to indicate that the street existed, or that the community who lived there was displaced. The estate built over it was itself demolished between 2011 and 2014 and has since been built over again. The 35% Campaign has documented the full history of displacement. <a href="https://35percent.org/heygate-estate/" target="_blank" rel="noopener">35% Campaign ↗</a>`,
  },
]

// ── Per-type geometry builders ────────────────────────────
// Each receives (group, ambMat) where ambMat(hex) creates a fresh
// MeshLambertMaterial with amber emissive tracked for pulse animation.

function buildFaraday(g, ambMat) {
  const legGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.9, 4)
  const legMat = getMaterial(0x1A1818)
  for (const [lx, lz] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) {
    const leg = new THREE.Mesh(legGeo, legMat)
    leg.position.set(lx, 0.45, lz)
    g.add(leg)
  }
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.62, 1.1), ambMat(0xC8C8C8))
  box.position.y = 1.02
  g.add(box)
}

function buildCoronet(g, ambMat) {
  const facade = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 0.7), ambMat(0xC8A070))
  facade.position.y = 0.5
  g.add(facade)
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.36, 0.84), getMaterial(0xA88050))
  roof.position.y = 1.18
  g.add(roof)
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.42, 0.08), getMaterial(0x2A2018))
  door.position.set(0, 0.21, 0.37)
  g.add(door)
}

function buildCastleSquare(g, ambMat) {
  const mat = ambMat(0x8A8A82)
  for (let i = 0; i < 3; i++) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.52, 0.72), mat)
    box.position.set((i - 1) * 0.95, 0.26, 0)
    g.add(box)
  }
}

function buildAylesbury(g, ambMat) {
  const mat = ambMat(0x9A9890)
  const heights  = [2.2, 1.75, 1.45]
  const xOffsets = [-0.68, 0, 0.62]
  for (let i = 0; i < 3; i++) {
    const h = heights[i]
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.48, h, 0.78), mat)
    slab.position.set(xOffsets[i], h / 2, 0)
    g.add(slab)
  }
}

function buildStrata(g, ambMat) {
  const tower = new THREE.Mesh(new THREE.BoxGeometry(0.6, 3.5, 0.6), ambMat(0x787878))
  tower.position.y = 1.75
  g.add(tower)
  const discMat = getMaterial(0xA0A0A0)
  for (let i = 0; i < 3; i++) {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.07, 8), discMat)
    disc.position.y = 3.28 + i * 0.19
    g.add(disc)
  }
}

function buildMinistryOfSound(g, ambMat) {
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.82, 1.4), ambMat(0x2E2E2E))
  body.position.y = 0.41
  g.add(body)
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.36, 0.07), getMaterial(0x181818))
  door.position.set(0, 0.18, 0.72)
  g.add(door)
}

function buildTabernacle(g, ambMat) {
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.2, 0.9), ambMat(0xE8E0CC))
  body.position.y = 0.6
  g.add(body)
  const colGeo = new THREE.CylinderGeometry(0.07, 0.07, 1.2, 6)
  const colMat = getMaterial(0xD5CDBA)
  for (const cx of [-0.76, -0.25, 0.25, 0.76]) {
    const col = new THREE.Mesh(colGeo, colMat)
    col.position.set(cx, 0.6, 0.5)
    g.add(col)
  }
  const pedMat = getMaterial(0xDAD2BE)
  const lp = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.08, 0.82), pedMat)
  lp.position.set(-0.52, 1.34, 0)
  lp.rotation.z = 0.22
  g.add(lp)
  const rp = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.08, 0.82), pedMat)
  rp.position.set(0.52, 1.34, 0)
  rp.rotation.z = -0.22
  g.add(rp)
}

function buildTubeStation(g, ambMat) {
  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 1.2, 6),
    getMaterial(0x2A2A2A)
  )
  post.position.y = 0.6
  g.add(post)
  const torus = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.1, 6, 16), ambMat(0xE31E24))
  torus.position.y = 1.45
  g.add(torus)
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 0.12), ambMat(0x003A8A))
  bar.position.y = 1.45
  g.add(bar)
}

function buildHoarding(g, ambMat) {
  const postMat = getMaterial(0x505050)
  for (const px of [-0.7, 0.7]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.4, 4), postMat)
    post.position.set(px, 0.7, 0)
    g.add(post)
  }
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.0, 0.06), ambMat(0xF2F2EE))
  board.position.y = 1.55
  g.add(board)
  const band = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.26, 0.08), getMaterial(0x4A7AB0))
  band.position.set(0, 1.18, 0)
  g.add(band)
}

function buildHeygate(g, ambMat) {
  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 1.1, 6),
    getMaterial(0x686860)
  )
  post.position.y = 0.55
  g.add(post)
  const sign = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.32, 0.06), ambMat(0x909888))
  sign.position.y = 1.22
  sign.rotation.z = 0.14
  g.add(sign)
}

const BUILDERS = [
  buildFaraday,
  buildCoronet,
  buildCastleSquare,
  buildAylesbury,
  buildStrata,
  buildMinistryOfSound,
  buildTabernacle,
  buildTubeStation,
  buildHoarding,
  buildHeygate,
]

// ── HotspotSystem ─────────────────────────────────────────
// Manages the 10 Elephant & Castle landmark markers.
// Takes a CameraSystem and an InteractionSystem for mode checks.

export class HotspotSystem {
  constructor(cameraSystem, interactionSystem) {
    this._cameraSystem      = cameraSystem
    this._interactionSystem = interactionSystem
    this._hotspots          = []
    this._hotspotMeshes     = []
    this._hoveredIdx        = -1
    this._activeIdx         = -1
    this._mouse             = new THREE.Vector2()
    this._raycaster         = new THREE.Raycaster()
    this._worldPos          = new THREE.Vector3()
    this._labelVec          = new THREE.Vector3()

    this.group = new THREE.Group()

    HOTSPOT_DATA.forEach((data, i) => {
      this._hotspots.push(this._makeHotspotObject(data, i))
    })

    this._modal = this._buildModal()
    this._setupModalListeners()
    this._setupCanvasListeners()
    this._registerTick()
  }

  // ── Private — object factory ──────────────────────────

  _makeHotspotObject(data, idx) {
    const group = new THREE.Group()
    group.position.set(data.x, 0, data.z)

    const emissiveMats = []
    const ambMat = (col = 0xFFB050) => {
      const m = new THREE.MeshLambertMaterial({
        color: col,
        emissive: new THREE.Color(0xFF8820),
        emissiveIntensity: 0.45,
      })
      emissiveMats.push(m)
      return m
    }

    BUILDERS[idx](group, ambMat)

    // Mark all structural meshes for raycasting
    group.traverse((child) => {
      if (child.isMesh) {
        child.userData.hotspot    = true
        child.userData.hotspotIdx = idx
        this._hotspotMeshes.push(child)
      }
    })

    // Ground halo — added after traverse so excluded from raycast pool
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xFFAA30,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.85, 16), ringMat)
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.014
    group.add(ring)

    // Floating name label
    const labelEl = document.createElement('div')
    labelEl.className  = 'hs-label'
    labelEl.textContent = data.name
    document.body.appendChild(labelEl)

    this.group.add(group)

    return {
      group, emissiveMats, ring, ringMat, labelEl, data,
      phase: (idx * 1.6180339) % (Math.PI * 2),
    }
  }

  // ── Private — modal ───────────────────────────────────

  _buildModal() {
    const el  = document.createElement('div')
    el.id = 'hotspot-modal'
    el.innerHTML = `
      <div class="hs-backdrop"></div>
      <div class="hs-card">
        <button class="hs-close" aria-label="Close">×</button>
        <div class="hs-tag">Elephant &amp; Castle</div>
        <h3 class="hs-name"></h3>
        <p class="hs-line"></p>
        <hr class="hs-divider">
        <p class="hs-fragment"></p>
        <div class="hs-nav">
          <button class="hs-prev" aria-label="Previous site">← Prev</button>
          <span class="hs-counter"></span>
          <button class="hs-next" aria-label="Next site">Next →</button>
        </div>
      </div>
    `
    document.body.appendChild(el)
    return el
  }

  _populateModal(idx) {
    const { data } = this._hotspots[idx]
    this._modal.querySelector('.hs-name').textContent    = data.name
    this._modal.querySelector('.hs-line').textContent    = data.line
    this._modal.querySelector('.hs-fragment').innerHTML  = data.fragmentHtml
    this._modal.querySelector('.hs-counter').textContent = `${idx + 1} / ${HOTSPOT_DATA.length}`
  }

  _openModal(idx) {
    this._activeIdx = idx
    this._populateModal(idx)
    this._modal.classList.add('open')
    this._modal.querySelector('.hs-card').scrollTop = 0
    this._hotspots[idx].group.getWorldPosition(this._worldPos)
    this._cameraSystem.enterEssayMode(this._worldPos)
  }

  _closeModal() {
    if (this._activeIdx === -1) return
    this._activeIdx = -1
    this._modal.classList.remove('open')
    this._cameraSystem.exitEssayMode()
  }

  _navigateModal(dir) {
    const newIdx = (this._activeIdx + dir + HOTSPOT_DATA.length) % HOTSPOT_DATA.length
    this._activeIdx = newIdx
    this._populateModal(newIdx)
    this._modal.querySelector('.hs-card').scrollTop = 0
    this._hotspots[newIdx].group.getWorldPosition(this._worldPos)
    this._cameraSystem.enterEssayMode(this._worldPos)
  }

  _setupModalListeners() {
    this._modal.querySelector('.hs-backdrop').addEventListener('click', () => this._closeModal())
    this._modal.querySelector('.hs-close').addEventListener('click',    () => this._closeModal())
    this._modal.querySelector('.hs-prev').addEventListener('click',     () => this._navigateModal(-1))
    this._modal.querySelector('.hs-next').addEventListener('click',     () => this._navigateModal(1))

    window.addEventListener('keydown', (e) => {
      if (this._activeIdx === -1) return
      if (e.key === 'Escape')     this._closeModal()
      if (e.key === 'ArrowRight') this._navigateModal(1)
      if (e.key === 'ArrowLeft')  this._navigateModal(-1)
    })
  }

  // ── Private — canvas events ───────────────────────────

  _setupCanvasListeners() {
    const canvas = renderer.domElement
    let ptrDown  = null

    canvas.addEventListener('pointermove', (e) => {
      if (this._activeIdx !== -1 || this._cameraSystem.isEssayMode()) return

      this._mouse.x =  (e.clientX / window.innerWidth)  * 2 - 1
      this._mouse.y = -(e.clientY / window.innerHeight) * 2 + 1
      this._raycaster.setFromCamera(this._mouse, this._cameraSystem.camera)

      const hits = this._raycaster.intersectObjects(this._hotspotMeshes, false)
      if (hits.length > 0) {
        const idx = hits[0].object.userData.hotspotIdx
        if (idx !== this._hoveredIdx) this._hoveredIdx = idx
        canvas.style.cursor = 'pointer'
      } else if (this._hoveredIdx !== -1) {
        this._hoveredIdx = -1
        if (!this._interactionSystem.isHoveringBuilding()) canvas.style.cursor = 'default'
      }
    })

    canvas.addEventListener('pointerdown', (e) => {
      ptrDown = { x: e.clientX, y: e.clientY }
    })

    canvas.addEventListener('pointerup', (e) => {
      if (!ptrDown || this._cameraSystem.isEssayMode()) { ptrDown = null; return }

      const dx = e.clientX - ptrDown.x
      const dy = e.clientY - ptrDown.y
      ptrDown  = null
      if (Math.sqrt(dx * dx + dy * dy) > 3) return

      this._mouse.x =  (e.clientX / window.innerWidth)  * 2 - 1
      this._mouse.y = -(e.clientY / window.innerHeight) * 2 + 1
      this._raycaster.setFromCamera(this._mouse, this._cameraSystem.camera)

      const hits = this._raycaster.intersectObjects(this._hotspotMeshes, false)
      if (hits.length > 0) {
        this._hoveredIdx    = -1
        canvas.style.cursor = 'default'
        this._openModal(hits[0].object.userData.hotspotIdx)
      }
    })
  }

  // ── Private — pulse + label tick ──────────────────────

  _registerTick() {
    onTick((now) => {
      const t          = now * 0.001
      const hideLabels = this._cameraSystem.isEssayMode()

      for (let i = 0; i < this._hotspots.length; i++) {
        const hs = this._hotspots[i]

        const hovered  = i === this._hoveredIdx
        const freq     = hovered ? 3.5 : 1.4
        const amp      = hovered ? 0.28 : 0.18
        const base     = hovered ? 0.55 : 0.38
        const pulse    = Math.sin(t * freq + hs.phase)
        const intensity = base + pulse * amp

        for (const mat of hs.emissiveMats) mat.emissiveIntensity = intensity
        hs.ringMat.opacity = 0.22 + pulse * 0.10

        // Always project position so label never snaps on reveal
        this._labelVec.set(hs.data.x, hs.data.labelY, hs.data.z)
        this._labelVec.project(this._cameraSystem.camera)
        hs.labelEl.style.left = `${(this._labelVec.x *  0.5 + 0.5) * window.innerWidth}px`
        hs.labelEl.style.top  = `${(this._labelVec.y * -0.5 + 0.5) * window.innerHeight}px`

        if (!hideLabels && i === this._hoveredIdx) {
          hs.labelEl.classList.remove('hidden')
        } else {
          hs.labelEl.classList.add('hidden')
        }
      }
    })
  }
}
