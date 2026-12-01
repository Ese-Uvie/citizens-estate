// Screenshots the dev site from fixed review angles, through headless Chrome.
//
//   node tools/review/shoot.mjs <out-dir> [url]      (dev server must be running)
//
// Uses the dev-only window.__citizens handle (src/main.js) to drive the camera
// API, so every review is taken from the same views. Each run uses its own
// debugging port and profile, gives up after a time limit and always closes
// its browser.
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [out = 'review-shots', url = 'http://localhost:5190/'] = process.argv.slice(2)
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PORT = 9400 + Math.floor(Math.random() * 500)

const SUMMER = 0, WINTER = 72000     // ms into the season cycle
const desktop = [
  { name: 'overview', run: 'cam.overview()' },
  { name: 'planning', run: "cam.frameEstate('Planning')" },
  { name: 'community', run: "cam.frameEstate('Community')" },
  { name: 'economy', run: "cam.frameEstate('Economy')" },
  { name: 'time', run: "cam.frameEstate('Time')" },
  { name: 'memory', run: "cam.frameEstate('Memory')" },
  { name: 'along-planning', run: "cam.frameEstate('Planning'); cam.walkway('along', 0)" },
  { name: 'across-planning', run: "cam.frameEstate('Planning'); cam.walkway('across', 0)" },
  { name: 'along-community-bridge', run: "cam.frameEstate('Community'); cam.walkway('along', 3)" },
  { name: 'across-time', run: "cam.frameEstate('Time'); cam.walkway('across', 0)" },
  { name: 'winter', run: 'cam.overview()', season: WINTER },
  { name: 'banners-economy', run: "cam.frameEstate('Economy'); cam.zoomBy(0.55)" },
  { name: 'banners-memory', run: "cam.frameEstate('Memory'); cam.zoomBy(0.55)" },
  { name: 'essay-time', run: "app._activateEssay('time-001')", wait: 6000 },
  { name: 'essay-planning', run: "app._activateEssay('planning-003')", wait: 6000 },
  { name: 'essay-economy', run: "app._activateEssay('economy-001')", wait: 6000 },
  { name: 'essay-memory', run: "app._activateEssay('memory-001')", wait: 6000 },
  { name: 'essay-commons', run: "app._activateEssay('planning-002')", wait: 6000 },
]
const mobile = [
  { name: 'mobile-overview', run: 'cam.overview()' },
  { name: 'mobile-along', run: "cam.frameEstate('Community'); cam.walkway('along', 0)" },
  { name: 'mobile-essay', run: "app._activateEssay('planning-003')", wait: 5000 },
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function session(size, shots) {
  const profile = mkdtempSync(join(tmpdir(), 'citizens-review-'))
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--window-size=${size}`,
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })
  const cleanup = () => { try { chrome.kill() } catch {} ; try { rmSync(profile, { recursive: true, force: true }) } catch {} }
  process.on('exit', cleanup)
  let ws
  for (let i = 0; i < 80 && !ws; i++) {
    try {
      const tabs = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
      ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl)
      await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
    } catch { ws = null; await sleep(250) }
  }
  let id = 0
  const pending = new Map(), problems = []
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data)
    if (msg.id) pending.get(msg.id)?.(msg)
    if (msg.method === 'Runtime.exceptionThrown') problems.push('exception: ' + msg.params.exceptionDetails.exception?.description?.split('\n')[0])
    if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) problems.push(msg.params.type + ': ' + msg.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 160))
  }
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
  const run = async (js) => (await send('Runtime.evaluate', { expression: `(async () => { const app = window.__citizens; const cam = app._camera; ${js} })()`, awaitPromise: true, returnByValue: true })).result?.result?.value
  await send('Runtime.enable'); await send('Page.enable')
  await send('Page.navigate', { url })
  for (let i = 0; i < 60; i++) { await sleep(500); if (await run('return !!app && app._camera')) break }
  await sleep(4500)   // arrival animation
  const placed = await run(`const p = []; app._estates.traverse((o) => { if (o.userData.archiveOverlay) p.push(o.userData.archiveOverlay) }); return p`)
  console.log(`overlays placed: ${placed?.length}`)
  for (const shot of shots) {
    await run(`app._ui._closeEssay?.(); cam.exitEssayMode(); cam._arriving = false; document.body.classList.add('arrived');
      document.getElementById('arrival-overlay')?.classList.add('done'); document.getElementById('view-hint')?.classList.add('gone')`)
    await sleep(600)
    await run(`app._seasons._startTime = performance.now() - ${shot.season ?? SUMMER}; ${shot.run}`)
    await sleep(shot.wait ?? 3000)
    const { result } = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(out, `${shot.name}.png`), Buffer.from(result.data, 'base64'))
    console.log('shot', shot.name)
  }
  ws.close(); cleanup()
  return problems
}

setTimeout(() => { console.log('TIMEOUT'); process.exit(2) }, 900000)
mkdirSync(out, { recursive: true })
const problems = [...await session('1400,900', desktop), ...await session('390,844', mobile)]
const unique = [...new Set(problems)].filter((p) => !p.includes('favicon'))
console.log(unique.length ? 'PROBLEMS:\n  ' + unique.join('\n  ') : 'no console errors or warnings')
process.exit(0)
