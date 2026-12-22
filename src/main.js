import './home.css'
import { initStickyNotes } from './sticky-notes.js'

const apps = [
  { name: 'Meriah', url: 'https://meriah.muazaoski.site', host: 'meriah.muazaoski.site', target: '_blank' },
  { name: 'Unfrog', url: 'https://frog.muazaoski.site', host: 'frog.muazaoski.site', target: '_blank' },
  { name: 'MeruWar', url: 'https://meruwar.muazaoski.site', host: 'meruwar.muazaoski.site', target: '_blank' },
  { name: 'Workout', url: 'https://workout.muazaoski.site', host: 'workout.muazaoski.site', target: '_blank' },
  { name: 'Size Chart', url: 'https://chart.muazaoski.site', host: 'chart.muazaoski.site', target: '_blank' },
  { name: 'FinanceMe', url: 'https://financeme.cc', host: 'financeme.cc', target: '_blank', status: 'Discontinued' },
  { name: 'OCR', url: 'https://ocr.muazaoski.site', host: 'ocr.muazaoski.site', target: '_blank' },
  { name: 'QR Studio', url: '/qr', host: 'muazaoski.site/qr', target: '_self' }
]

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const renderLink = (app) => `
  <li>
    <a class="index-link${app.status ? ' is-retired' : ''}" href="${app.url}"
       ${app.target === '_blank' ? 'target="_blank" rel="noopener"' : ''}>
      <span class="index-name">${escapeHtml(app.name)}</span>
      <span class="index-host">${escapeHtml(app.status || app.host)}</span>
      <span class="index-arrow" aria-hidden="true">${app.target === '_blank' ? '↗' : '→'}</span>
    </a>
  </li>`

document.querySelector('#app').innerHTML = `
  <header class="top">
    <p class="clock"><span>Kuala Lumpur</span> <time id="clock">--:--</time></p>
  </header>

  <main class="home">
    <section class="intro">
      <h1 class="title"><img src="/logo.svg" alt="" width="14" height="19" />muazaoski</h1>
      <p class="lede">Apps, games and tools I build</p>
      <ul class="index" id="index">${apps.map(renderLink).join('')}</ul>
    </section>

    <section class="sticky-room" id="sticky-room" aria-label="Visitor message wall"></section>
  </main>

  <footer class="bottom">
    <nav class="contact" aria-label="Contact and personal links">
      <a href="https://www.linkedin.com/in/muazazri/" target="_blank" rel="noopener noreferrer">LinkedIn</a>
      <button type="button" id="mail-app">Email</button>
      <button type="button" id="music-app" class="radio" aria-pressed="false"><span class="radio-dot" aria-hidden="true"></span><span class="radio-label">Radio off</span></button>
      <a href="/portfolio">Portfolio</a>
      <a href="/resume">Resume</a>
    </nav>
    <p class="fine">© ${new Date().getFullYear()} muazaoski</p>
  </footer>

  <div id="modal-container" class="modal" role="dialog" aria-modal="true" aria-hidden="true">
    <div class="modal-card">
      <button type="button" id="modal-close" class="modal-close" aria-label="Close">×</button>
      <div id="modal-body"></div>
    </div>
  </div>
`

initStickyNotes(document.getElementById('sticky-room'))

// Clock, Malaysia time
const clockEl = document.getElementById('clock')
const clockFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' })
const updateClock = () => { clockEl.textContent = clockFmt.format(new Date()) }
updateClock()
setInterval(updateClock, 15000)

// Radio
const musicStreams = ['https://audio1.syok.my/hitz', 'https://stream.zeno.fm/fyn8eh3h5f8uv']
let streamIndex = 0
let audio = null
let isPlaying = false
const radio = document.getElementById('music-app')
const radioLabel = radio.querySelector('.radio-label')
const setRadio = (state) => {
  radio.dataset.state = state
  radio.setAttribute('aria-pressed', String(state === 'on'))
  radioLabel.textContent = { on: 'Radio on · HITZ', off: 'Radio off', loading: 'Tuning…' }[state]
}

radio.addEventListener('click', () => {
  if (!audio) {
    audio = new Audio(musicStreams[streamIndex])
    audio.crossOrigin = 'anonymous'
    audio.addEventListener('error', () => {
      streamIndex = (streamIndex + 1) % musicStreams.length
      audio.src = musicStreams[streamIndex]
      if (isPlaying) audio.play().catch(() => { isPlaying = false; setRadio('off') })
    })
  }
  if (isPlaying) {
    audio.pause()
    isPlaying = false
    setRadio('off')
    return
  }
  setRadio('loading')
  audio.play()
    .then(() => { isPlaying = true; setRadio('on') })
    .catch((err) => { console.error('Audio play failed:', err); isPlaying = false; setRadio('off') })
})

// Contact modal
const modal = document.getElementById('modal-container')
const modalBody = document.getElementById('modal-body')
let lastFocus = null
const showModal = (html) => {
  lastFocus = document.activeElement
  modalBody.innerHTML = html
  modal.classList.add('is-open')
  modal.setAttribute('aria-hidden', 'false')
  document.getElementById('modal-close').focus()
}
const hideModal = () => {
  modal.classList.remove('is-open')
  modal.setAttribute('aria-hidden', 'true')
  lastFocus?.focus?.()
}
document.getElementById('modal-close').addEventListener('click', hideModal)
modal.addEventListener('click', (e) => { if (e.target === modal) hideModal() })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modal.classList.contains('is-open')) hideModal() })

document.getElementById('mail-app').addEventListener('click', () => {
  showModal(`
    <p class="modal-kicker">Email</p>
    <p class="modal-big">muazaoski@gmail.com</p>
    <a href="mailto:muazaoski@gmail.com" class="modal-action">Write to me →</a>
  `)
})
