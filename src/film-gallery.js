import './film-gallery.css'

export function createFilmGallery(project, [film, ...stills], descriptions) {
  const dialog = document.createElement('dialog')
  dialog.className = 'film-gallery'
  dialog.setAttribute('aria-labelledby', 'film-gallery-title')
  dialog.innerHTML = `
    <div class="film-gallery-header">
      <p>Kasut U / Film & production artwork</p>
      <form method="dialog"><button autofocus aria-label="Close project">×</button></form>
    </div>
    <div class="film-gallery-hero">
      <div class="film-gallery-intro">
        <p class="film-gallery-label">Back to School Campaign</p>
        <h2 id="film-gallery-title"></h2>
        <p data-film-description></p>
        <div class="film-gallery-actions"><a href="#film-gallery-screening">Watch the film</a><a href="#film-gallery-stills">Explore ${stills.length} BTS images ↓</a></div>
      </div>
      <figure class="film-gallery-cover"><img alt="" /><figcaption>Portal Arrival · Cinematic still</figcaption></figure>
    </div>
    <section class="film-gallery-artwork" aria-labelledby="film-gallery-stills">
      <h3 id="film-gallery-stills" tabindex="-1">Behind the scenes</h3>
      <section class="film-gallery-tools" aria-labelledby="film-gallery-tools-title">
        <h4 id="film-gallery-tools-title">Tools used</h4>
        <ul>
          <li><img src="/about/openai.svg" alt="" width="32" height="32" loading="lazy" /><span>ChatGPT <small>Creative ideation · OpenAI</small></span></li>
          <li><img src="/creative-icons/claude.png" alt="" width="32" height="32" loading="lazy" /><span>Claude <small>Writing assistant · Anthropic</small></span></li>
          <li><img src="/creative-icons/higgsfield.svg" alt="" width="32" height="32" loading="lazy" /><span>Higgsfield <small>AI video platform</small></span></li>
          <li><img src="/creative-icons/sand-ai.svg" alt="" width="32" height="32" loading="lazy" /><span>MAGI-2 <small>Video model · Sand.ai</small></span></li>
          <li><img src="/creative-icons/gemini.png" alt="" width="32" height="32" loading="lazy" /><span>Nano Banana 2.1 <small>Image model · Google Gemini</small></span></li>
          <li><img src="/creative-icons/elevenlabs.png" alt="" width="32" height="32" loading="lazy" /><span>ElevenLabs <small>AI voice generation</small></span></li>
          <li><img src="/creative-icons/capcut.svg" alt="" width="32" height="32" loading="lazy" /><span>CapCut <small>Video editing</small></span></li>
        </ul>
      </section>
    </section>
    <section class="film-gallery-story" aria-labelledby="film-gallery-screening">
      <h3 id="film-gallery-screening" tabindex="-1">Watch the short film</h3>
      <video controls playsinline preload="none" aria-label="Back to School short film"></video>
    </section>`
  dialog.querySelector('h2').textContent = project.title
  dialog.querySelector('[data-film-description]').textContent = project.description
  dialog.querySelector('.film-gallery-cover img').src = stills.find(item => item.id === project.posterId)?.src || film.poster

  const video = dialog.querySelector('video')
  video.poster = film.poster
  const artwork = dialog.querySelector('.film-gallery-artwork')
  const groups = new Map()
  for (const item of stills) {
    if (!groups.has(item.category)) groups.set(item.category, [])
    groups.get(item.category).push(item)
  }
  const chapterOrder = ['02 Cinematic Stills', '03 Character Design', '04 Environment Design', '05 Product Stills', '01 Campaign Artwork']
  const featuredStills = new Set(['274', '279', '292'])
  for (const category of chapterOrder) {
    const images = groups.get(category)
    if (!images?.length) continue
    const group = document.createElement('section')
    const heading = document.createElement('h4')
    heading.textContent = category.replace(/^\d+\s+/, '')
    const grid = document.createElement('div')
    grid.className = 'film-gallery-grid'
    for (const item of images) {
      const title = descriptions[item.id]?.title || item.source.split('/').pop().replace(/\.[^.]+$/, '')
      const link = document.createElement('a')
      link.classList.toggle('film-gallery-keyframe', featuredStills.has(item.id))
      link.href = item.src
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.setAttribute('aria-label', `Open ${title} at full size in a new tab`)
      const image = new Image(item.width, item.height)
      image.loading = 'lazy'
      image.decoding = 'async'
      image.alt = ''
      image.src = item.src
      const caption = document.createElement('span')
      caption.textContent = title
      link.append(image, caption)
      grid.append(link)
    }
    group.append(heading, grid)
    artwork.append(group)
  }

  for (const link of dialog.querySelectorAll('.film-gallery-actions a')) {
    link.addEventListener('click', event => {
      event.preventDefault()
      const heading = dialog.querySelector(link.hash)
      heading.focus({ preventScroll: true })
      heading.scrollIntoView({ block: 'start' })
    })
  }
  dialog.addEventListener('close', () => video.pause())

  return () => {
    if (!dialog.isConnected) document.body.append(dialog)
    if (!video.hasAttribute('src')) video.src = film.src
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
  }
}
