import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { COLORS } from './palette.js'
import { PrintShader } from './print-shader.js'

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

// Everything is rendered, tone-mapped, then printed: one treatment over the
// whole frame (see print-shader.js) so buildings, ground, trees and sky read
// as the same scanned sheet.
let composer = null
let printPass = null

function sizeComposer() {
  if (!composer) return
  const ratio = Math.min(window.devicePixelRatio, 2)
  composer.setPixelRatio(ratio)
  composer.setSize(window.innerWidth, window.innerHeight)
  printPass.uniforms.resolution.value.set(window.innerWidth * ratio, window.innerHeight * ratio)
}

export function startLoop(camera) {
  let prev = performance.now()
  composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  composer.addPass(new OutputPass())
  printPass = new ShaderPass(PrintShader)
  composer.addPass(printPass)
  sizeComposer()

  function animate() {
    const now = performance.now()
    const dt = (now - prev) / 1000
    prev = now

    for (const cb of callbacks) cb(now, dt)
    composer.render(dt)
    requestAnimationFrame(animate)
  }

  animate()
}

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight)
  sizeComposer()
})
