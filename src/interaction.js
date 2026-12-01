import * as THREE from 'three'
import { scene, renderer } from './scene.js'
import { COLORS } from './palette.js'

const DRAG_THRESHOLD = 3

// ── InteractionSystem ─────────────────────────────────────
// Handles building hover-glow, tooltip, and click-to-essay.
// Receives a CameraSystem (for essay-mode guard) and a UISystem
// (for tooltip display). onClickBuilding is called with (essayId, worldPos).

export class InteractionSystem {
  constructor(cameraSystem, onClickBuilding, uiSystem) {
    this._cameraSystem    = cameraSystem
    this._uiSystem        = uiSystem
    this._hoveredEssayId  = null
    this._originalMaterials = new Map()
    this._raycaster       = new THREE.Raycaster()
    this._mouse           = new THREE.Vector2()
    this._setupListeners(onClickBuilding)
  }

  isHoveringBuilding() { return this._hoveredEssayId !== null }

  // ── Private ───────────────────────────────────────────

  _getClickables() {
    const result = []
    scene.traverse((obj) => {
      if (obj.isMesh && obj.userData.clickable) result.push(obj)
    })
    return result
  }

  _findBuildingGroup(obj) {
    let current = obj
    while (current) {
      if (current.userData && current.userData.essayId && !current.isMesh) return current
      current = current.parent
    }
    return null
  }

  _applyGlow(buildingGroup) {
    buildingGroup.traverse((child) => {
      if (child.isMesh && child.material && child.material.emissive) {
        this._originalMaterials.set(child, child.material)
        const glowMat = child.material.clone()
        glowMat.emissive.set(COLORS.glowEmissive)
        // On top of whatever light the material already gives off: photo
        // faces are self-lit, so a flat 0.3 left them looking unchanged.
        glowMat.emissiveIntensity = (child.material.emissiveIntensity || 0) + 0.3
        child.material = glowMat
      }
    })
  }

  _removeGlow() {
    for (const [mesh, mat] of this._originalMaterials) mesh.material = mat
    this._originalMaterials.clear()
  }

  _setupListeners(onClickBuilding) {
    const canvas   = renderer.domElement
    const worldPos = new THREE.Vector3()
    let pointerDownPos = null

    // Hover detection + tooltip
    canvas.addEventListener('pointermove', (e) => {
      if (this._cameraSystem.isEssayMode()) return

      this._mouse.x = (e.clientX / window.innerWidth)  *  2 - 1
      this._mouse.y = (e.clientY / window.innerHeight) * -2 + 1

      this._raycaster.setFromCamera(this._mouse, this._cameraSystem.camera)
      const hits = this._raycaster.intersectObjects(this._getClickables(), false)

      if (hits.length > 0) {
        const hitMesh = hits[0].object
        const essayId = hitMesh.userData.essayId

        if (essayId && essayId !== this._hoveredEssayId) {
          this._removeGlow()
          canvas.style.cursor   = 'pointer'
          this._hoveredEssayId  = essayId

          const group = this._findBuildingGroup(hitMesh)
          if (group) this._applyGlow(group)

          this._uiSystem.showTooltip(essayId, e.clientX, e.clientY)
        } else if (essayId) {
          this._uiSystem.showTooltip(essayId, e.clientX, e.clientY)
        }
      } else {
        if (this._hoveredEssayId) {
          this._removeGlow()
          this._hoveredEssayId   = null
          canvas.style.cursor    = 'default'
          this._uiSystem.hideTooltip()
        }
      }
    })

    // Hide tooltip on pointer-leave
    canvas.addEventListener('pointerleave', () => {
      this._removeGlow()
      this._hoveredEssayId = null
      canvas.style.cursor  = 'default'
      this._uiSystem.hideTooltip()
    })

    // Click detection with drag threshold
    canvas.addEventListener('pointerdown', (e) => {
      if (e.target !== canvas) return
      pointerDownPos = { x: e.clientX, y: e.clientY }
    })

    canvas.addEventListener('pointerup', (e) => {
      if (!pointerDownPos || this._cameraSystem.isEssayMode()) return

      const dx   = e.clientX - pointerDownPos.x
      const dy   = e.clientY - pointerDownPos.y
      const dist = Math.sqrt(dx * dx + dy * dy)
      pointerDownPos = null

      if (dist > DRAG_THRESHOLD) return

      this._mouse.x = (e.clientX / window.innerWidth)  *  2 - 1
      this._mouse.y = (e.clientY / window.innerHeight) * -2 + 1
      this._raycaster.setFromCamera(this._mouse, this._cameraSystem.camera)

      const hits = this._raycaster.intersectObjects(this._getClickables(), false)
      if (hits.length > 0) {
        const essayId = hits[0].object.userData.essayId
        if (essayId) {
          this._uiSystem.hideTooltip()
          this._removeGlow()
          this._hoveredEssayId = null
          canvas.style.cursor  = 'default'

          const group = this._findBuildingGroup(hits[0].object)
          if (group) group.getWorldPosition(worldPos)
          onClickBuilding(essayId, worldPos.clone())
        }
      }
    })
  }
}
