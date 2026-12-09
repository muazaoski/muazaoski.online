import './portfolio-welcome.css'

const key = 'muazaoski-portfolio-welcome-v1'
const endpoint = 'https://frog.muazaoski.site/api/radar/portfolio-poll/vote'
let state
try { state = JSON.parse(localStorage.getItem(key)) } catch { /* Storage can be unavailable. */ }

function remember(value) {
  state = value
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* The prompt still works. */ }
}

let submitting = false
async function submitPending() {
  if (!state?.pending || submitting) return
  submitting = true
  try {
    const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state.pending), keepalive: true })
    if (response.ok) remember({ done: true })
  } catch { /* Retry when back online or on the next visit. */ }
  finally { submitting = false }
}

addEventListener('online', submitPending)
submitPending()

if (!state) {
  const dialog = document.createElement('dialog')
  dialog.className = 'portfolio-welcome'
  dialog.setAttribute('aria-labelledby', 'portfolio-welcome-title')
  dialog.innerHTML = `
    <button class="portfolio-welcome-close" type="button" aria-label="Skip survey">×</button>
    <img src="/portfolio-favicon.svg" alt="" width="48" height="48" />
    <h2 id="portfolio-welcome-title">Hey, what brings you here?</h2>
    <div class="portfolio-welcome-options">
      <button type="button" data-role="talent">I’m in talent acquisition</button>
      <button type="button" data-role="user">Nah, just wandering~</button>
    </div>
    <p class="portfolio-welcome-note">Optional · One anonymous answer</p>`
  dialog.addEventListener('close', () => {
    if (!state) remember({ done: true })
    dialog.remove()
  })
  dialog.addEventListener('click', event => {
    const button = event.target.closest('button')
    if (event.target === dialog || button?.matches('.portfolio-welcome-close')) dialog.close()
    if (!button?.dataset.role || state) return
    remember({ pending: { id: crypto.randomUUID(), role: button.dataset.role } })
    dialog.querySelector('h2').textContent = 'Enjoy~!'
    dialog.querySelector('h2').setAttribute('aria-live', 'polite')
    dialog.querySelector('.portfolio-welcome-options').hidden = true
    dialog.querySelector('.portfolio-welcome-note').hidden = true
    dialog.querySelector('.portfolio-welcome-close').focus()
    submitPending()
    setTimeout(() => { if (dialog.open) dialog.close() }, 950)
  })
  document.body.append(dialog)
  dialog.showModal()
}
