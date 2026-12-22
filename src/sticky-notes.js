import './sticky-notes.css'

const endpoint = import.meta.env.DEV || ['localhost', '127.0.0.1'].includes(location.hostname)
  ? '/api/radar/sticky-notes'
  : 'https://frog.muazaoski.site/api/radar/sticky-notes'

async function countryCode() {
  for (const [url, field] of [['https://api.country.is', 'country'], ['https://ipwho.is/', 'country_code']]) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3500), cache: 'no-store' })
      if (!response.ok) continue
      const code = (await response.json())[field]
      if (typeof code === 'string' && /^[A-Z]{2}$/.test(code)) return code
    } catch (_) {}
  }
  return 'ZZ'
}

function flagFor(note) {
  if (!/^[A-Z]{2}$/.test(note.code) || note.code === 'ZZ') return document.createTextNode('🌐')
  const flag = document.createElement('img')
  const code = note.code.toLowerCase()
  flag.src = ['my','sg','us','id','gb','jp','au','de','ca','fr','nl','kr'].includes(code) ? `/flags/${code}.svg` : `https://flagcdn.com/w80/${code}.png`
  flag.alt = note.country
  flag.width = 24
  flag.height = 16
  flag.addEventListener('error', () => flag.replaceWith(document.createTextNode('🌐')), { once: true })
  return flag
}

export function initStickyNotes(room) {
  room.innerHTML = `
    <div class="sticky-scene">
      <button class="sticky-table" type="button" aria-label="Write a sticky note"><img src="/guestbook-table.png" alt="" width="188" height="260"><span aria-hidden="true">[write a note]</span></button>
      <div class="sticky-wall" aria-label="Notes from visitors" data-wall></div>
    </div>
    <button type="button" class="sticky-more" data-more hidden>More notes ↓</button>
    <p class="sticky-status" role="status"></p>
    <dialog class="sticky-dialog" data-compose aria-labelledby="sticky-compose-title">
      <form>
        <h2 id="sticky-compose-title">A note for the wall.</h2>
        <label>Your name<input name="name" maxlength="32" autocomplete="nickname" required></label>
        <label>Your message<textarea name="message" maxlength="400" rows="5" required></textarea></label>
        <label class="sticky-trap" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
        <p class="sticky-disclosure">Your note, name and approximate country will be public.</p>
        <p data-error role="status"></p>
        <div class="sticky-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Stick it on the wall ↗</button></div>
      </form>
    </dialog>
    <dialog class="sticky-dialog sticky-read" data-read aria-label="Read note">
      <div data-message></div><div class="sticky-byline" data-byline></div>
      <button type="button" data-close>Close ×</button>
    </dialog>`
  const wall = room.querySelector('[data-wall]')
  const compose = room.querySelector('[data-compose]')
  const read = room.querySelector('[data-read]')
  const form = compose.querySelector('form')
  const status = room.querySelector('.sticky-status')
  const more = room.querySelector('[data-more]')
  let entries = [], shown = 9, submitting = false, loading = false

  function showNote(note) {
    read.querySelector('[data-message]').textContent = note.message
    read.querySelector('[data-byline]').replaceChildren(flagFor(note), document.createTextNode(`${note.name} · ${note.country}`))
    read.showModal()
  }

  function render() {
    wall.replaceChildren()
    for (const [index, note] of entries.slice(0, shown).entries()) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = `sticky-note tone-${index % 4}`
      button.style.setProperty('--tilt', `${[-4, 3, -2, 5, -3, 2][index % 6]}deg`)
      button.setAttribute('aria-label', `Read note from ${note.name}`)
      const message = document.createElement('span'), byline = document.createElement('span')
      message.className = 'sticky-snippet'; message.textContent = note.message
      byline.className = 'sticky-byline'; byline.append(flagFor(note), document.createTextNode(note.name))
      button.append(message, byline)
      button.addEventListener('click', () => showNote(note))
      wall.append(button)
    }
    more.hidden = entries.length <= shown
  }

  async function load() {
    if (loading || submitting || document.hidden) return
    loading = true
    try {
      const response = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(5000) })
      if (!response.ok) throw new Error()
      const data = await response.json()
      if (!Array.isArray(data.entries)) throw new Error()
      if (JSON.stringify(entries) !== JSON.stringify(data.entries) || !wall.children.length) { entries = data.entries; render() }
      status.textContent = ''
    } catch (_) { status.textContent = 'The wall is temporarily unavailable.' }
    finally { loading = false }
  }

  room.querySelector('.sticky-table').addEventListener('click', () => compose.showModal())
  compose.querySelector('[data-cancel]').addEventListener('click', () => compose.close())
  read.querySelector('[data-close]').addEventListener('click', () => read.close())
  more.addEventListener('click', () => { shown += 9; render() })
  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (submitting) return
    const error = form.querySelector('[data-error]'), submit = form.querySelector('[type=submit]')
    submitting = true; submit.disabled = true; error.textContent = 'Saving your note…'
    try {
      const code = await countryCode()
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ name: form.elements.name.value, message: form.elements.message.value, website: form.elements.website.value, code })
      })
      const data = await response.json()
      if (!response.ok || !data.entry) throw new Error(data.error || 'Could not save your note.')
      entries = [data.entry, ...entries.filter(note => note.id !== data.entry.id)]
      render(); form.reset(); compose.close(); status.textContent = 'Your note is on the wall. Thank you!'
      error.textContent = ''
    } catch (err) { error.textContent = err.name === 'TimeoutError' || err.name === 'TypeError' ? 'Connection interrupted. Check the wall before trying again.' : err.message }
    finally { submitting = false; submit.disabled = false }
  })
  load()
  setInterval(load, 20000)
}
