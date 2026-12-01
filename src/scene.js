import * as THREE from 'three'
import { COLORS } from './palette.js'

export const scene = new THREE.Scene()
scene.background = new THREE.Color(COLORS.sky)

export const renderer = new THREE.WebGLRenderer({
  canvas: document.getElementById('citizens-canvas'),
  antialias: true,
})
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.0

const callbacks = []

export function onTick(fn) {
  callbacks.push(fn)
}

export function startLoop(camera) {
  let prev = performance.now()

  function animate() {
    const now = performance.now()
    const dt = (now - prev) / 1000
    prev = now

    for (const cb of callbacks) cb(now, dt)
    renderer.render(scene, camera)
    requestAnimationFrame(animate)
  }

  animate()
}

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight)
})
