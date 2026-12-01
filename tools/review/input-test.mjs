// Drives the dev site with synthetic mouse, trackpad, touch and keyboard
// input through headless Chrome and checks the camera responds as designed.
//
//   node tools/review/input-test.mjs [url]
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const url = process.argv[2] || 'http://localhost:5190/'
const PORT = 9400 + Math.floor(Math.random() * 500)
const profile = mkdtempSync(join(tmpdir(), 'citizens-input-'))
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${PORT}`,
  '--window-size=1200,800', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })
process.on('exit', () => { try { chrome.kill() } catch {} ; try { rmSync(profile, { recursive: true, force: true }) } catch {} })
setTimeout(() => { console.log('TIMEOUT'); process.exit(2) }, 240000)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ws
for (let i = 0; i < 80 && !ws; i++) {
  try { const t = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); ws = new WebSocket(t.find((x) => x.type === 'page').webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j }) } catch { ws = null; await sleep(250) }
}
let id = 0; const pending = new Map()
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) pending.get(d.id)?.(d) }
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
const js = async (e) => (await send('Runtime.evaluate', { expression: `(() => { const app = window.__citizens; const cam = app._camera; ${e} })()`, returnByValue: true })).result?.result?.value
const goal = () => js('const g = cam._goal; return { x: +g.target.x.toFixed(2), z: +g.target.z.toFixed(2), az: +(g.az * 180 / Math.PI).toFixed(1), el: +(g.el * 180 / Math.PI).toFixed(1), zoom: +g.zoom.toFixed(2) }')
const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra })

await send('Runtime.enable'); await send('Page.navigate', { url })
for (let i = 0; i < 60; i++) { await sleep(500); if (await js('return !!cam')) break }
await sleep(4500)
await js("cam._arriving = false; document.body.classList.add('arrived'); cam.overview()")
await sleep(1500)

const results = []
const check = (name, ok, detail) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`) }
const near = (a, b, t = 0.05) => Math.abs(a - b) <= t

let a = await goal()
await mouse('mousePressed', 600, 400); await mouse('mouseMoved', 700, 450); await mouse('mouseReleased', 700, 450)
let b = await goal()
check('mouse drag pans', !near(a.x, b.x) || !near(a.z, b.z), `${a.x},${a.z} → ${b.x},${b.z}`)

a = b
await mouse('mousePressed', 600, 400, { button: 'right', buttons: 2 }); await mouse('mouseMoved', 700, 380, { button: 'right', buttons: 2 }); await mouse('mouseReleased', 700, 380, { button: 'right', buttons: 0 })
b = await goal()
check('right-drag turns', !near(a.az, b.az, 0.5) && a.zoom === b.zoom, `az ${a.az} → ${b.az}, el ${a.el} → ${b.el}`)

a = b
await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 300, y: 300, deltaX: 0, deltaY: -100 })
b = await goal()
check('mouse wheel zooms at the cursor', b.zoom < a.zoom && (!near(a.x, b.x) || !near(a.z, b.z)), `zoom ${a.zoom} → ${b.zoom}`)

a = b
await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 600, y: 400, deltaX: 0, deltaY: 6, modifiers: 2 })
b = await goal()
check('trackpad pinch (ctrl+wheel) zooms', b.zoom > a.zoom, `zoom ${a.zoom} → ${b.zoom}`)

a = b
await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 600, y: 400, deltaX: 14, deltaY: 3.5 })
b = await goal()
check('trackpad two-finger scroll pans', near(a.zoom, b.zoom) && (!near(a.x, b.x) || !near(a.z, b.z)), `${a.x},${a.z} → ${b.x},${b.z}`)

a = b
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
const tp = (pts) => pts.map(([x, y], i) => ({ x, y, id: i }))
await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp([[600, 400]]) })
await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp([[650, 430]]) })
await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
b = await goal()
check('one-finger touch pans', !near(a.x, b.x) || !near(a.z, b.z), `${a.x},${a.z} → ${b.x},${b.z}`)

a = b
await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp([[550, 400], [650, 400]]) })
await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp([[500, 380], [700, 420]]) })
await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
b = await goal()
check('two-finger pinch zooms and twist turns', b.zoom < a.zoom && !near(a.az, b.az, 0.3), `zoom ${a.zoom} → ${b.zoom}, az ${a.az} → ${b.az}`)
await send('Emulation.setTouchEmulationEnabled', { enabled: false })

a = b
await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyE', key: 'e' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyE', key: 'e' })
b = await goal()
check('E turns', !near(a.az, b.az, 1), `az ${a.az} → ${b.az}`)

await js("cam.frameEstate('Community')"); await sleep(200)
await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'BracketRight', key: ']' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'BracketRight', key: ']' })
let v = await js('return cam.view')
check('] steps to a walkway view', v.mode === 'along' && v.walkway === 1, JSON.stringify(v))
await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyV', key: 'v' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyV', key: 'v' })
v = await js('return cam.view')
check('V swaps along/across', v.mode === 'across', JSON.stringify(v))
await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyO', key: 'o' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyO', key: 'o' })
b = await goal()
check('O returns to the overview', (await js('return cam.view.mode')) === 'overview' && near(b.az, 45, 0.1), JSON.stringify(b))

// Clicking a building opens its essay, and closing returns the camera.
// Wait for the camera to settle first, so the click lands where projected.
for (let i = 0; i < 40; i++) {
  await sleep(250)
  if (await js('const p = cam._pose, g = cam._goal; return p.target.distanceTo(g.target) < 0.05 && Math.abs(p.zoom - g.zoom) < 0.05')) break
}
const before = await goal()
const pt = await js(`let g; app._estates.traverse((o) => { if (!g && o.isGroup && o.userData.essayId === 'planning-004') g = o })
  const p = new (g.position.constructor)(); g.getWorldPosition(p); p.y = 3; p.project(cam.camera)
  return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight }`)
await mouse('mouseMoved', pt.x, pt.y, { buttons: 0 }); await mouse('mousePressed', pt.x, pt.y); await mouse('mouseReleased', pt.x, pt.y)
await sleep(500)
const open = await js(`return document.getElementById('essay-panel').classList.contains('open') && cam.isEssayMode()`)
check('clicking a building opens its essay', open, `at ${Math.round(pt.x)},${Math.round(pt.y)}`)
await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Escape', key: 'Escape' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Escape', key: 'Escape' })
await sleep(300)
const after = await goal()
check('closing the essay restores the view', !(await js('return cam.isEssayMode()')) && near(before.zoom, after.zoom, 0.01) && near(before.az, after.az, 0.1), `${JSON.stringify(before)} vs ${JSON.stringify(after)}`)

console.log(`${results.filter(Boolean).length} of ${results.length} passed`)
process.exit(results.every(Boolean) ? 0 : 1)
