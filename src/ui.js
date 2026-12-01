import { getEssayById, addUserEssay, canonicalEssays, ESTATE_NAMES } from './essays.js'
import { initEssayTypography } from './essay-typography.js'

// ── UISystem ──────────────────────────────────────────────
// Owns every DOM panel, tooltip, and form. Methods replace the
// former named exports so callers receive an instance reference.

export class UISystem {
  constructor() {
    // Panel refs
    this._essayPanel       = document.getElementById('essay-panel')
    this._essayContent     = document.getElementById('essay-content')
    this._essayClose       = document.getElementById('essay-close')
    this._economyControls  = document.getElementById('economy-controls')
    this._submitPanel      = document.getElementById('submit-panel')
    this._submitToggle     = document.getElementById('submit-toggle')
    this._submitCancel     = document.getElementById('submit-cancel')
    this._submitBackdrop   = document.getElementById('submit-backdrop')
    this._seasonIndicator  = document.getElementById('season-indicator')
    this._libraryPanel     = document.getElementById('library-panel')
    this._libraryToggle    = document.getElementById('library-toggle')
    this._libraryClose     = document.getElementById('library-close')
    this._libraryList      = document.getElementById('library-list')

    // Tooltip
    this._tooltip        = document.createElement('div')
    this._tooltip.id     = 'essay-tooltip'
    document.body.appendChild(this._tooltip)
    this._tooltipVisible = false

    // Callbacks
    this._onEssayCloseFn = null
    this._typewriterTimer = null

    this._setupEssayClose()
    this._setupKeyHandlers()
  }

  // ── Tooltip ───────────────────────────────────────────

  showTooltip(essayId, screenX, screenY) {
    const essay = getEssayById(essayId)
    if (!essay) { this.hideTooltip(); return }

    const typeLabel = essay.type === 'canonical' ? 'Canonical' : 'Resident'
    this._tooltip.innerHTML = `
      <span class="tooltip-estate">${essay.estate}</span>
      <span class="tooltip-type">${typeLabel}</span>
      <strong>${escapeHtml(essay.title)}</strong>
      <em>by ${escapeHtml(essay.author)}</em>
    `
    const TOOLTIP_W = 256
    const left = Math.min(screenX + 16, window.innerWidth - TOOLTIP_W - 8)
    this._tooltip.style.left = `${left}px`
    this._tooltip.style.top  = `${screenY - 8}px`
    this._tooltip.classList.add('visible')
    this._tooltipVisible = true
  }

  hideTooltip() {
    if (this._tooltipVisible) {
      this._tooltip.classList.remove('visible')
      this._tooltipVisible = false
    }
  }

  // ── Essay panel ───────────────────────────────────────

  showEssay(essayId) {
    const essay = getEssayById(essayId)
    if (!essay) return

    if (this._typewriterTimer) {
      clearInterval(this._typewriterTimer)
      this._typewriterTimer = null
    }

    const typeLabel = essay.type === 'canonical' ? 'Canonical' : 'Resident'
    const typeClass = essay.type === 'canonical' ? 'canonical' : 'user'

    const metaHtml = `
      <div class="essay-meta">
        <span class="estate-tag">${essay.estate}</span>
        <span class="essay-type-tag ${typeClass}">${typeLabel}</span>
        <span class="date">${essay.date}</span>
      </div>
      <h2>${escapeHtml(essay.title)}</h2>
      <p class="author">by ${escapeHtml(essay.author)}</p>
    `

    this._essayPanel.classList.add('open')

    if (essay.estate === 'Economy') {
      this._economyControls.classList.remove('hidden')
    } else {
      this._economyControls.classList.add('hidden')
    }

    // HTML essay: expressive typography mode
    if (essay.html) {
      this._essayContent.innerHTML = metaHtml + `<div class="essay-body-html">${essay.body}</div>`
      initEssayTypography(this._essayContent)
      return
    }

    // Plain-text essay: typewriter reveal
    const paragraphs = essay.body.split('\n\n').map(p => escapeHtml(p))

    this._essayContent.innerHTML = metaHtml + `
      <div class="essay-body">
        ${paragraphs.map((_, i) => `<p class="essay-para" data-idx="${i}"></p>`).join('')}
      </div>
    `

    const paraEls = this._essayContent.querySelectorAll('.essay-para')
    let currentPara = 0

    const revealNext = () => {
      if (currentPara >= paragraphs.length) {
        clearInterval(this._typewriterTimer)
        this._typewriterTimer = null
        return
      }
      const el = paraEls[currentPara]
      el.textContent = paragraphs[currentPara]
      el.classList.add('revealed')
      currentPara++
    }

    revealNext()
    this._typewriterTimer = setInterval(revealNext, 400)
  }

  // ── Close / callback ──────────────────────────────────

  setOnEssayClose(fn) {
    this._onEssayCloseFn = fn
  }

  // ── Submit form ───────────────────────────────────────

  setupSubmitForm(onNewEssay) {
    this._submitToggle.addEventListener('click', () => {
      this._submitPanel.classList.add('open')
    })
    this._submitCancel.addEventListener('click', () => {
      this._submitPanel.classList.remove('open')
    })
    this._submitBackdrop.addEventListener('click', () => {
      this._submitPanel.classList.remove('open')
    })

    const form = document.getElementById('essay-form')
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      const fd     = new FormData(form)
      const title  = fd.get('title').trim()
      const author = fd.get('author').trim()
      const body   = fd.get('body').trim()

      if (!title || !body) return

      const estate = fd.get('estate') || 'Planning'
      const essay  = addUserEssay(title, author, body, estate)
      onNewEssay(essay)
      this._submitPanel.classList.remove('open')
      form.reset()
    })
  }

  // ── Season indicator ──────────────────────────────────

  updateSeasonIndicator(season) {
    const labels = { summer: 'Summer', autumn: 'Autumn', winter: 'Winter', spring: 'Spring' }
    this._seasonIndicator.textContent = labels[season]
    this._seasonIndicator.className   = `season-${season}`
  }

  // ── Library panel ─────────────────────────────────────

  setupLibrary(onSelectEssay) {
    const grouped = {}
    for (const name of ESTATE_NAMES) grouped[name] = []
    for (const essay of canonicalEssays) {
      if (grouped[essay.estate]) grouped[essay.estate].push(essay)
    }

    let html = ''
    for (const name of ESTATE_NAMES) {
      if (grouped[name].length === 0) continue
      html += `<div class="library-estate-group">
        <div class="library-estate-name">${name}</div>`
      for (const essay of grouped[name]) {
        // Essays still being written are marked, not hidden; their text is left alone.
        const draft = isDraft(essay)
        html += `<div class="library-essay-item${draft ? ' draft' : ''}" data-essay-id="${essay.id}">
          <div class="library-essay-title">${escapeHtml(essay.title)}${draft ? '<span class="draft-mark">In progress</span>' : ''}</div>
          <div class="library-essay-author">by ${escapeHtml(essay.author)}</div>
        </div>`
      }
      html += `</div>`
    }
    this._libraryList.innerHTML = html

    this._libraryList.addEventListener('click', (e) => {
      const item = e.target.closest('.library-essay-item')
      if (!item) return
      const essayId = item.dataset.essayId
      this._libraryPanel.classList.remove('open')
      this._libraryToggle.classList.remove('active')
      onSelectEssay(essayId)
    })

    this._libraryToggle.addEventListener('click', () => {
      const opening = !this._libraryPanel.classList.contains('open')
      this._libraryPanel.classList.toggle('open')
      this._libraryToggle.classList.toggle('active', opening)
    })

    this._libraryClose.addEventListener('click', () => {
      this._libraryPanel.classList.remove('open')
      this._libraryToggle.classList.remove('active')
    })
  }

  // ── View controls ─────────────────────────────────────

  setupViewControls(camera) {
    const bar = document.getElementById('view-controls')
    const status = document.getElementById('view-status')
    const hint = document.getElementById('view-hint')
    const actions = {
      overview: () => camera.overview(),
      along: () => camera.walkway('along'),
      across: () => camera.walkway('across'),
      prev: () => camera.stepWalkway(-1),
      next: () => camera.stepWalkway(1),
      left: () => camera.rotate(-1),
      right: () => camera.rotate(1),
    }
    bar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-view]')
      if (btn) actions[btn.dataset.view]()
    })
    const render = (view) => {
      bar.querySelectorAll('.vc-mode').forEach((b) => b.classList.toggle('active', b.dataset.view === view.mode))
      const walking = view.mode === 'along' || view.mode === 'across'
      bar.classList.toggle('walking', walking)
      status.textContent = walking && view.walkways ? `${view.estate} · walkway ${view.walkway + 1} of ${view.walkways}` : view.estate || ''
    }
    camera.onViewChange(render)
    render(camera.view)
    // The hint goes once someone has moved the camera themselves.
    const dismiss = () => hint.classList.add('gone')
    for (const ev of ['wheel', 'pointerdown', 'keydown']) window.addEventListener(ev, dismiss, { once: true })
  }

  // ── Economy controls ──────────────────────────────────

  setupEconomyControls(onInvestmentChange, onControlChange) {
    const INVESTMENT_LABELS = { 1: 'Neglect', 2: 'Maintenance', 3: 'Renewal', 4: 'Capital Surge' }
    const CONTROL_LABELS    = { 1: 'Organic', 2: 'Managed', 3: 'Rationalised', 4: 'Optimised' }

    const investToggle = this._economyControls.querySelector('[data-axis="investment"]')
    const controlToggle = this._economyControls.querySelector('[data-axis="control"]')
    const investLabel  = document.getElementById('investment-label')
    const controlLabel = document.getElementById('control-label')

    investToggle.addEventListener('click', (e) => {
      const btn = e.target.closest('button')
      if (!btn) return
      const level = parseInt(btn.dataset.level, 10)
      investToggle.querySelectorAll('button').forEach(b => b.classList.remove('active'))
      btn.classList.add('active')
      investLabel.textContent = INVESTMENT_LABELS[level]
      onInvestmentChange(level)
    })

    controlToggle.addEventListener('click', (e) => {
      const btn = e.target.closest('button')
      if (!btn) return
      const level = parseInt(btn.dataset.level, 10)
      controlToggle.querySelectorAll('button').forEach(b => b.classList.remove('active'))
      btn.classList.add('active')
      controlLabel.textContent = CONTROL_LABELS[level]
      onControlChange(level)
    })
  }

  // ── Private ───────────────────────────────────────────

  _setupEssayClose() {
    this._essayClose.addEventListener('click', () => this._closeEssay())
  }

  _closeEssay() {
    if (!this._essayPanel.classList.contains('open')) return
    this._essayPanel.classList.remove('open')
    this._economyControls.classList.add('hidden')
    if (this._onEssayCloseFn) this._onEssayCloseFn()
  }

  _setupKeyHandlers() {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this._essayPanel.classList.contains('open')) {
          this._closeEssay()
        } else {
          this._submitPanel.classList.remove('open')
          this._libraryPanel.classList.remove('open')
        }
      }
    })
  }
}

// ── Utilities ─────────────────────────────────────────────

// An essay whose body is still the placeholder.
function isDraft(essay) {
  return !essay.html && /^\s*\[MORE WORK TO BE DONE\]\s*$/.test(essay.body || '')
}

function escapeHtml(str) {
  const div = document.createElement('div')
  div.textContent = str
  return div.innerHTML
}
