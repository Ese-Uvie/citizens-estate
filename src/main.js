import * as THREE from 'three'
import { scene, startLoop } from './scene.js'
import { createGround, outerVerts, innerVerts } from './ground.js'
import { createPlaza, getPlazaTrees, updateMonument } from './plaza.js'
import { createAllEstates } from './estates.js'
import { createVegetation, getVegetationTrees, getGrassPatches } from './vegetation.js'
import { createInfrastructure } from './infrastructure.js'
import { createUrbanContext } from './urban-context.js'
import { getUserEssays, getEssayCount } from './essays.js'
import { createCommon, COMMON_CENTER } from './commons.js'

import { AudioSystem }        from './audio.js'
import { LightingSystem }     from './lighting.js'
import { InhabitantSystem }   from './inhabitants.js'
import { WeatherSystem }      from './weather.js'
import { CameraSystem }       from './camera.js'
import { UISystem }           from './ui.js'
import { InteractionSystem }  from './interaction.js'
import { SeasonSystem }       from './seasons.js'
import { EstateGroundSystem } from './estate-grounds.js'
import { HotspotSystem }      from './hotspots.js'
import { ConstructionEffect } from './essay-construction.js'
import { AtmosphereEffect }   from './essay-atmosphere.js'
import { EntropyEffect }      from './essay-entropy.js'
import { EconomyEffect }      from './essay-economy.js'
import { MemoryEffect }       from './essay-memory.js'
import { EnclosureEffect }    from './essay-enclosure.js'

// ── CitizensEstate ────────────────────────────────────────
// Top-level coordinator. Instantiates all systems, wires their
// dependencies together, then starts the render loop.

class CitizensEstate {
  constructor() {
    this._buildScene()
    this._buildSystems()
    this._buildInteraction()
    this._buildSeasons()
    this._buildNavigation()
    startLoop(this._camera.camera)
  }

  // ── Scene geometry ────────────────────────────────────

  _buildScene() {
    // Ground
    const { group: groundGroup, groundMaterial } = createGround()
    scene.add(groundGroup)
    this._groundMaterial = groundMaterial

    // Urban context (distant blocks — behind estates)
    scene.add(createUrbanContext())

    // Plaza
    const { group: plaza, trees: plazaTrees, monument } = createPlaza()
    scene.add(plaza)
    this._plazaTrees = plazaTrees
    this._monument   = monument

    // All 5 estates
    this._estates = createAllEstates()
    scene.add(this._estates)
    // Dev-only switcher for the pilot block's shape studies; not in the build.
    if (import.meta.env.DEV) import('./shape-studies.js').then((m) => m.initShapeStudies(this._estates))

    // Infrastructure (paths, benches, lamps, bollards)
    scene.add(createInfrastructure())

    // Vegetation (hedges, grass, bushes, birches)
    const vegetation = createVegetation()
    scene.add(vegetation)

    // The Common — unenclosed land lying outside the pentagon,
    // beyond the Planning edge. Home of Essay 04.
    const common = createCommon()
    scene.add(common.group)
    this._common = common

    // Combine all trees for season system
    this._allTrees = [
      ...plazaTrees,
      ...(this._estates.userData.getTrees?.() || []),
      ...getVegetationTrees(),
      ...common.trees,
    ]
    this._grassPatches = [...getGrassPatches(), ...common.grassPatches]
  }

  // ── System instantiation ──────────────────────────────

  _buildSystems() {
    this._audio    = new AudioSystem()
    this._lighting = new LightingSystem()

    // Inhabitants
    const inhabitants = new InhabitantSystem()
    scene.add(inhabitants.group)
    this._inhabitants = inhabitants

    // Weather (needs audio for rain sound sync)
    this._weather = new WeatherSystem(this._audio)

    // Estate ground detail (cars, play equipment, surface zones)
    new EstateGroundSystem(this._estates.userData.estateGroups)

    // Camera and UI (no interdependencies)
    this._camera = new CameraSystem()
    this._ui     = new UISystem()

    // Effect wrappers (constructed now; .start()/.stop() called on demand)
    this._construction = new ConstructionEffect()
    this._atmosphere   = new AtmosphereEffect()
    this._entropy      = new EntropyEffect()
    this._economy      = new EconomyEffect()
    this._memory       = new MemoryEffect()
    this._enclosure    = new EnclosureEffect()

    // Restore session user essays as kiosks
    for (const essay of getUserEssays()) {
      this._estates.userData.addKiosk(essay.id, essay.estate)
    }
  }

  // ── Interaction wiring ────────────────────────────────

  _buildInteraction() {
    // Build essay world-position lookup
    this._essayWorldPositions = {}
    const _wpTemp = new THREE.Vector3()
    scene.traverse((obj) => {
      if (obj.isGroup && obj.userData.essayId && !obj.isMesh) {
        obj.getWorldPosition(_wpTemp)
        this._essayWorldPositions[obj.userData.essayId] = _wpTemp.clone()
      }
    })

    // The Commons essay is anchored on the common itself, not on
    // the Planning block that also carries its id.
    this._essayWorldPositions['planning-002'] =
      new THREE.Vector3(COMMON_CENTER.x, 0, COMMON_CENTER.z)

    // Interaction system — hover glow + click-to-essay
    this._interaction = new InteractionSystem(
      this._camera,
      (essayId, worldPos) => this._activateEssay(essayId, worldPos),
      this._ui
    )

    // Hotspots
    const hotspots = new HotspotSystem(this._camera, this._interaction)
    scene.add(hotspots.group)

    // Essay library
    this._ui.setupLibrary((essayId) => this._activateEssay(essayId))

    // Essay close — restore camera and stop all effects
    this._ui.setOnEssayClose(() => {
      this._camera.exitEssayMode()
      this._entropy.stop()
      this._economy.stop()
      this._memory.stop()
      this._enclosure.stop()
      this._atmosphere.deactivate()
      this._construction.stop()
    })

    // Economy slider controls
    this._ui.setupEconomyControls(
      (level) => this._economy.setInvestment(level),
      (level) => this._economy.setControl(level)
    )

    // Submission form
    this._ui.setupSubmitForm((essay) => {
      this._estates.userData.addKiosk(essay.id, essay.estate)
      updateMonument(undefined, getEssayCount())
    })
  }

  // ── Season cycle ──────────────────────────────────────

  _buildSeasons() {
    new SeasonSystem(
      this._allTrees,
      (season, progress) => {
        this._ui.updateSeasonIndicator(season)
        this._weather.update(season)
        this._inhabitants.updateSeason(season)
        updateMonument(season, getEssayCount(), progress)
      },
      this._grassPatches,
      this._groundMaterial,
      this._lighting,
      this._audio
    )
  }

  // ── Estate navigation buttons ─────────────────────────

  _buildNavigation() {
    const ESTATE_NAMES = ['Planning', 'Community', 'Economy', 'Time', 'Memory']
    const estateCenters = {}

    for (let i = 0; i < 5; i++) {
      const o1 = outerVerts[i]
      const o2 = outerVerts[(i + 1) % 5]
      const i1 = innerVerts[i]
      const i2 = innerVerts[(i + 1) % 5]
      estateCenters[ESTATE_NAMES[i]] = {
        x: (o1.x + o2.x + i1.x + i2.x) / 4,
        z: (o1.z + o2.z + i1.z + i2.z) / 4,
      }
    }

    // The common sits outside the pentagon and has no wedge
    estateCenters['Common'] = { x: COMMON_CENTER.x, z: COMMON_CENTER.z }

    const navButtons = document.querySelectorAll('#estate-nav button')
    navButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const name   = btn.dataset.estate
        const center = estateCenters[name]
        if (center) {
          this._camera.panTo(center.x, center.z)
          navButtons.forEach(b => b.classList.remove('active'))
          btn.classList.add('active')
        }
      })
    })
  }

  // ── Essay activation (shared by click and library) ────

  _activateEssay(essayId, worldPos) {
    let pos         = worldPos || this._essayWorldPositions[essayId]
    const isEntropy = essayId === 'time-001' || essayId === 'time-002'
    const isEconomy = essayId === 'economy-001' || essayId === 'economy-002'
    const isMemory  = essayId === 'memory-001' || essayId === 'memory-002'
    const isCommons = essayId === 'planning-002'
    let cameraOpts  = { frontal: isEntropy }

    if (isCommons) {
      pos = new THREE.Vector3(COMMON_CENTER.x, 0, COMMON_CENTER.z)
      cameraOpts.direction       = new THREE.Vector3(1, Math.sqrt(2), 1)
      cameraOpts.buildingSize    = new THREE.Vector3(33, 14, 27)
      cameraOpts.buildingCenterY = 3
    }

    if (isEntropy) {
      const estateGroup = this._estates.userData.estateGroups['Time']
      const box         = new THREE.Box3().setFromObject(estateGroup)
      const size        = new THREE.Vector3()
      const center      = new THREE.Vector3()
      box.getSize(size)
      box.getCenter(center)
      cameraOpts.buildingSize    = size.clone()
      cameraOpts.buildingCenterY = center.y
    }

    if (isEconomy) {
      const eg     = this._estates.userData.estateGroups['Economy']
      const box    = new THREE.Box3().setFromObject(eg)
      const size   = new THREE.Vector3()
      const center = new THREE.Vector3()
      box.getSize(size)
      box.getCenter(center)
      cameraOpts.buildingSize    = size.clone()
      cameraOpts.buildingCenterY = center.y
      pos = center.clone()
    }

    if (pos) this._camera.enterEssayMode(pos, cameraOpts)
    this._ui.showEssay(essayId)

    if (isCommons) {
      this._enclosure.start(this._common.trees)
    } else {
      const group = this._atmosphere.findBuildingGroup(essayId)
      if (group) this._atmosphere.activate(essayId, group)
    }

    if (essayId === 'planning-003') {
      this._construction.start(this._estates.userData.estateGroups['Planning'])
    }
    if (isEntropy) {
      this._entropy.start(this._estates.userData.estateGroups['Time'], { monument: this._monument })
    }
    if (isEconomy) {
      this._economy.start(this._estates.userData.estateGroups['Economy'])
    }
    if (isMemory) {
      this._memory.start(this._estates.userData.estateGroups['Memory'])
    }
  }
}

new CitizensEstate()
