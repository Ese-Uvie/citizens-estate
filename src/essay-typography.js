import './essay-typography.css'

let activeObserver = null

// Shared lamp cursor element — created once, reused across essays
let lampCursor = null

function getLampCursor() {
  if (!lampCursor) {
    lampCursor = document.createElement('div')
    lampCursor.className = 'et-lamp-cursor'
    document.body.appendChild(lampCursor)
  }
  return lampCursor
}

/**
 * Initialise expressive typography for an HTML essay.
 * Called once after the essay's innerHTML is set.
 *
 * @param {HTMLElement} contentEl  — the #essay-content element
 */
export function initEssayTypography(contentEl) {
  if (activeObserver) {
    activeObserver.disconnect()
    activeObserver = null
  }

  // Reset lamp cursor from any previous essay
  const cursor = getLampCursor()
  cursor.classList.remove('visible')

  const sections = contentEl.querySelectorAll('section')
  if (!sections.length) return

  // ── 1. Escalating fragment scatter ────────────────────
  const fragments = contentEl.querySelectorAll(
    '[data-state="withdrawn"] .fragment'
  )

  fragments.forEach((frag, i, arr) => {
    const count = arr.length
    const t = count > 1 ? i / (count - 1) : 0
    const scale = 0.25 + t * 0.75

    const seed = (i + 1) * 2.618033
    const dx      = Math.sin(seed)        * 14 * scale   // ±14px max
    const dy      = Math.cos(seed * 0.71) * 10 * scale   // ±10px max
    const rot     = Math.sin(seed * 0.31) * 10 * scale   // ±10deg max — rotation carries more
    const opacity = 1 - t * 0.22

    frag.style.setProperty('--frag-x',       `${dx.toFixed(2)}px`)
    frag.style.setProperty('--frag-y',       `${dy.toFixed(2)}px`)
    frag.style.setProperty('--frag-rot',     `${rot.toFixed(2)}deg`)
    frag.style.setProperty('--frag-opacity', `${opacity.toFixed(3)}`)
  })

  // ── 2. Warm span undulation delays ───────────────────
  const warmSpans = contentEl.querySelectorAll('.warm')
  warmSpans.forEach((span, i) => {
    const delay = (i * 0.65 + (i % 3) * 0.18).toFixed(2)
    span.style.setProperty('--warm-delay', `${delay}s`)
  })

  // (Withdrawn paragraph jitter removed — scatter carries the collapse)

  // ── 4. Dark section lamp cursor ───────────────────────
  // Text in dark sections is hidden behind a panel-coloured overlay.
  // Moving the lamp cursor reveals text in a circular beam.
  // CSS handles the mask; JS updates --lamp-x/y on the section element.

  // ── 4a. Cold section shiver delays (desynchronised) ──
  const coldSections = contentEl.querySelectorAll('[data-state="cold"]')
  coldSections.forEach((section, i) => {
    // Offset each cold section so they don't shiver in unison
    const delay = (0.4 + i * 2.3).toFixed(2)
    section.style.setProperty('--shiver-delay', `${delay}s`)
  })

  const lampSections = contentEl.querySelectorAll('[data-state="dark"]')

  lampSections.forEach((section) => {
    // Initialise beam off-screen so overlay is fully opaque
    section.style.setProperty('--lamp-x', '-400px')
    section.style.setProperty('--lamp-y', '-400px')

    section.addEventListener('mouseenter', () => {
      cursor.classList.add('visible')
    })

    section.addEventListener('mousemove', (e) => {
      // Lamp cursor: screen coordinates
      cursor.style.left = `${e.clientX}px`
      cursor.style.top  = `${e.clientY}px`

      // Beam mask: coordinates relative to the section element
      const rect = section.getBoundingClientRect()
      section.style.setProperty('--lamp-x', `${(e.clientX - rect.left).toFixed(1)}px`)
      section.style.setProperty('--lamp-y', `${(e.clientY - rect.top).toFixed(1)}px`)
    })

    section.addEventListener('mouseleave', () => {
      cursor.classList.remove('visible')
      section.style.setProperty('--lamp-x', '-400px')
      section.style.setProperty('--lamp-y', '-400px')
    })
  })

  // ── 5. Scroll-triggered reveal ─────────────────────────
  const panel = document.getElementById('essay-panel')

  activeObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const section = entry.target
          section.classList.add('revealed')
          activeObserver.unobserve(section)

          // Inflection jerk fires after the 0.2s reveal transition
          if (section.dataset.state === 'withdrawn') {
            setTimeout(() => {
              section.classList.add('inflection')
              setTimeout(() => section.classList.remove('inflection'), 560)
            }, 240)
          }
        }
      })
    },
    {
      root:       panel,
      threshold:  0.06,
      rootMargin: '0px 0px -20px 0px',
    }
  )

  sections.forEach((s) => activeObserver.observe(s))

  // ── 6. Plain-reading toggle ───────────────────────────
  const toggleBtn = contentEl.querySelector('.plain-reading-toggle')
  if (toggleBtn) {
    const current = document.body.classList.contains('plain-reading')
    toggleBtn.setAttribute('aria-pressed', String(current))
    toggleBtn.textContent = current ? 'Expressive reading' : 'Plain reading'

    toggleBtn.addEventListener('click', () => {
      const on = document.body.classList.toggle('plain-reading')
      toggleBtn.setAttribute('aria-pressed', String(on))
      toggleBtn.textContent = on ? 'Expressive reading' : 'Plain reading'

      // Hide lamp cursor when entering plain reading
      if (on) cursor.classList.remove('visible')
    })
  }
}
