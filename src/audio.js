import { onTick } from './scene.js'

// ── Season intensities ────────────────────────────────────

const WIND_INTENSITY = {
  summer: 0.040,
  autumn: 0.060,
  winter: 0.120,
  spring: 0.050,
}

const ACTIVITY_LEVEL = {
  summer: 0.012,
  autumn: 0.008,
  winter: 0.003,
  spring: 0.010,
}

// ── AudioSystem ───────────────────────────────────────────
// Lazily initialises an AudioContext on the first user gesture
// (browsers block AudioContext until interaction). Exposes
// setRainIntensity() and setSeasonState() for weather/seasons.

export class AudioSystem {
  constructor() {
    this._ctx          = null
    this._rainGain     = null
    this._windGain     = null
    this._activityGain = null

    this._rainCur = 0;  this._rainTgt = 0
    this._windCur = 0;  this._windTgt = WIND_INTENSITY.summer
    this._actCur  = 0;  this._actTgt  = ACTIVITY_LEVEL.summer
    this._trackGain = null

    // Smooth gain targets every frame — no-ops until audio starts
    onTick((_now, dt) => {
      if (!this._ctx || this._ctx.state !== 'running') return
      const fast = 1 - Math.exp(-dt / 0.4)
      const slow = 1 - Math.exp(-dt / 2.0)
      this._rainCur += (this._rainTgt - this._rainCur) * fast
      this._windCur += (this._windTgt - this._windCur) * slow
      this._actCur  += (this._actTgt  - this._actCur)  * slow
      this._rainGain.gain.value     = this._rainCur
      this._windGain.gain.value     = this._windCur
      this._activityGain.gain.value = this._actCur
    })

    // Build graph on first user gesture
    const start = () => {
      if (this._ctx) return
      this._ctx = new AudioContext()
      this._ctx.resume()
      this._buildGraph()
    }
    document.addEventListener('click',      start, { once: true })
    document.addEventListener('keydown',    start, { once: true })
    document.addEventListener('touchstart', start, { once: true })
  }

  // ── Audio graph ─────────────────────────────────────────

  _buildGraph() {
    const ctx = this._ctx

    const master = ctx.createGain()
    master.gain.value = 0.85
    master.connect(ctx.destination)

    // Shared white-noise buffer (2 s, looped by all noise sources)
    const bufLen   = 2 * ctx.sampleRate
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate)
    const data     = noiseBuf.getChannelData(0)
    for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1

    const noiseSource = () => {
      const src  = ctx.createBufferSource()
      src.buffer = noiseBuf
      src.loop   = true
      src.start()
      return src
    }

    // City hum: three detuned sine oscillators
    const humGain      = ctx.createGain()
    humGain.gain.value = 0.028
    humGain.connect(master)
    for (const hz of [65, 68.5, 72.3]) {
      const osc           = ctx.createOscillator()
      osc.type            = 'sine'
      osc.frequency.value = hz
      osc.connect(humGain)
      osc.start()
    }

    // Wind: lowpass noise with a slow LFO for gusts
    const windFilter           = ctx.createBiquadFilter()
    windFilter.type            = 'lowpass'
    windFilter.frequency.value = 180
    windFilter.Q.value         = 0.8
    this._windGain             = ctx.createGain()
    this._windGain.gain.value  = 0
    const lfo           = ctx.createOscillator()
    lfo.type            = 'sine'
    lfo.frequency.value = 0.07
    const lfoDepth      = ctx.createGain()
    lfoDepth.gain.value = 0.012
    lfo.connect(lfoDepth)
    lfoDepth.connect(this._windGain.gain)
    lfo.start()
    noiseSource().connect(windFilter)
    windFilter.connect(this._windGain)
    this._windGain.connect(master)

    // Rain: highpass → bandpass filtered noise
    const rainHp            = ctx.createBiquadFilter()
    rainHp.type             = 'highpass'
    rainHp.frequency.value  = 1400
    const rainBp            = ctx.createBiquadFilter()
    rainBp.type             = 'bandpass'
    rainBp.frequency.value  = 3500
    rainBp.Q.value          = 0.4
    this._rainGain           = ctx.createGain()
    this._rainGain.gain.value = 0
    noiseSource().connect(rainHp)
    rainHp.connect(rainBp)
    rainBp.connect(this._rainGain)
    this._rainGain.connect(master)

    // Activity layer: mid-band noise, scales with season
    const actFilter            = ctx.createBiquadFilter()
    actFilter.type             = 'bandpass'
    actFilter.frequency.value  = 600
    actFilter.Q.value          = 1.2
    this._activityGain           = ctx.createGain()
    this._activityGain.gain.value = 0
    noiseSource().connect(actFilter)
    actFilter.connect(this._activityGain)
    this._activityGain.connect(master)

    // Backing track: decoded MP3, looped, fades in over 4 seconds
    this._trackGain = ctx.createGain()
    this._trackGain.gain.value = 0
    this._trackGain.connect(master)
    fetch('/backing-track.mp3')
      .then(r => r.arrayBuffer())
      .then(buf => ctx.decodeAudioData(buf))
      .then(decoded => {
        const src    = ctx.createBufferSource()
        src.buffer   = decoded
        src.loop     = true
        src.connect(this._trackGain)
        src.start()
        // Fade in to 0.22 over 4 seconds
        this._trackGain.gain.setValueAtTime(0, ctx.currentTime)
        this._trackGain.gain.linearRampToValueAtTime(0.22, ctx.currentTime + 4)
      })
      .catch(() => { /* file missing in dev — fail silently */ })
  }

  // ── Public API ──────────────────────────────────────────

  // Called from WeatherSystem each tick — v is rain opacity 0–1
  setRainIntensity(v) {
    this._rainTgt = v * 0.18
  }

  // Called from SeasonSystem each tick — drives wind and street activity
  setSeasonState(season, nextSeason, t) {
    const fw = WIND_INTENSITY[season]     ?? 0.04
    const tw = WIND_INTENSITY[nextSeason] ?? 0.04
    this._windTgt = fw + (tw - fw) * t

    const fa = ACTIVITY_LEVEL[season]     ?? 0.008
    const ta = ACTIVITY_LEVEL[nextSeason] ?? 0.008
    this._actTgt = fa + (ta - fa) * t
  }
}
