import './home.css'

const apps = [
  { name: 'Portfolio', icon: '/portfolio.svg', url: '/portfolio', host: 'muazaoski.site/portfolio', target: '_self' },
  { name: 'Resume', icon: '/resume.svg', url: '/resume', host: 'muazaoski.site/resume', target: '_self' },
  { name: 'Meriah', icon: '/meriah.svg', url: 'https://meriah.muazaoski.site', host: 'meriah.muazaoski.site', target: '_blank' },
  { name: 'Unfrog', icon: '/frog.svg', url: 'https://frog.muazaoski.site', host: 'frog.muazaoski.site', target: '_blank' },
  { name: 'MeruWar', icon: '/meruwar.svg', url: 'https://meruwar.muazaoski.site', host: 'meruwar.muazaoski.site', target: '_blank' },
  { name: 'Workout', icon: '/workout.svg', url: 'https://workout.muazaoski.site', host: 'workout.muazaoski.site', target: '_blank' },
  { name: 'Size Chart', icon: '/sizechart.svg', url: 'https://chart.muazaoski.site', host: 'chart.muazaoski.site', target: '_blank' },
  { name: 'FinanceMe', icon: '/financeme-02.svg', url: 'https://financeme.cc', host: 'financeme.cc', target: '_blank', status: 'Discontinued' },
  { name: 'OCR', icon: '/ocr.svg', url: 'https://ocr.muazaoski.site', host: 'ocr.muazaoski.site', target: '_blank' }
]

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const renderLink = (app, i) => `
  <li>
    <a class="index-link${app.status ? ' is-retired' : ''}" href="${app.url}" data-index="${i}"
       ${app.target === '_blank' ? 'target="_blank" rel="noopener"' : ''}>
      <span class="index-name">${escapeHtml(app.name)}</span>
      <span class="index-host">${escapeHtml(app.status || app.host)}</span>
      <span class="index-arrow" aria-hidden="true">${app.target === '_blank' ? '↗' : '→'}</span>
    </a>
  </li>`

document.querySelector('#app').innerHTML = `
  <header class="top">
    <a class="mark" href="/" aria-label="muazaoski home"><img src="/logo.svg" alt="" width="14" height="19" />muazaoski</a>
    <p class="clock"><span>Kuala Lumpur</span> <time id="clock">--:--</time></p>
  </header>

  <main class="home">
    <section class="intro">
      <h1 class="title">muazaoski</h1>
      <p class="lede">Apps, games and tools I build, cast in plaster. Touch one and its colour comes back.</p>
      <ul class="index" id="index">${apps.map(renderLink).join('')}</ul>
    </section>

    <div class="stage" id="stage" aria-hidden="true">
      <canvas id="scene"></canvas>
      <p class="caption" id="caption"></p>
    </div>
  </main>

  <footer class="bottom">
    <nav class="contact" aria-label="Contact">
      <button type="button" id="phone-app">WhatsApp</button>
      <button type="button" id="mail-app">Email</button>
      <button type="button" id="music-app" class="radio" aria-pressed="false"><span class="radio-dot" aria-hidden="true"></span><span class="radio-label">Radio off</span></button>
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

// Clock, Malaysia time
const clockEl = document.getElementById('clock')
const clockFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' })
const updateClock = () => { clockEl.textContent = clockFmt.format(new Date()) }
updateClock()
setInterval(updateClock, 15000)

// 3D scene
const stage = document.getElementById('stage')
const caption = document.getElementById('caption')
const links = [...document.querySelectorAll('.index-link')]
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

const showCaption = (index) => {
  links.forEach((l, i) => l.classList.toggle('is-active', i === index))
  if (index < 0) {
    caption.classList.remove('is-visible')
    return
  }
  const app = apps[index]
  caption.innerHTML = `<strong>${escapeHtml(app.name)}</strong> ${escapeHtml(app.status || app.host)}`
  caption.classList.add('is-visible')
}

const openApp = (index) => {
  const app = apps[index]
  if (!app) return
  if (app.target === '_blank') window.open(app.url, '_blank', 'noopener')
  else window.location.href = app.url
}

const hasWebGL = (() => {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
})()

if (hasWebGL) {
  import('./home-scene.js')
    .then(({ initHomeScene }) =>
      initHomeScene({
        stage,
        canvas: document.getElementById('scene'),
        apps,
        reduceMotion,
        onHover: showCaption,
        onSelect: (index) => setTimeout(() => openApp(index), 160)
      })
    )
    .then((scene) => {
      document.documentElement.classList.add('has-scene')
      links.forEach((link) => {
        const i = Number(link.dataset.index)
        const on = () => { scene.highlight(i); showCaption(i) }
        const off = () => { scene.highlight(-1); showCaption(-1) }
        link.addEventListener('pointerenter', on)
        link.addEventListener('focus', on)
        link.addEventListener('pointerleave', off)
        link.addEventListener('blur', off)
        link.addEventListener('pointerdown', () => scene.press(i))
      })
    })
    .catch((err) => {
      console.error('3D scene failed to start:', err)
      document.documentElement.classList.add('no-scene')
    })
} else {
  document.documentElement.classList.add('no-scene')
}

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

document.getElementById('phone-app').addEventListener('click', () => {
  showModal(`
    <p class="modal-kicker">WhatsApp</p>
    <img src="/qrphone.png" alt="QR code to start a WhatsApp chat" class="modal-qr" width="200" height="200" />
    <a href="https://wa.link/q0lcu2" target="_blank" rel="noopener" class="modal-action">Open chat ↗</a>
  `)
})
