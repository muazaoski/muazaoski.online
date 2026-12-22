import { encode } from 'uqr'

const form = document.querySelector('form')
const el = id => document.getElementById(id)
const ink = el('ink'), paper = el('paper'), logo = el('logo')
let link, logoData = '', busy = false
const sample = location.origin + '/qr'
const api = ['www.muazaoski.site','muazaoski.site'].includes(location.hostname)
  ? 'https://frog.muazaoski.site' : location.origin

function draw() {
  const { data } = encode(link ? api + '/q/' + link.id : sample, { ecc: 'H', border: 0 })
  const n = data.length, size = (n + 8) * 10
  const radius = Number(form.elements.shape.value)
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 ${size} ${size}">`,
    `<rect width="100%" height="100%" fill="${paper.value}"/><g fill="${ink.value}">`]
  data.forEach((row, y) => row.forEach((dark, x) => {
    if (!dark) return
    const finder = (x < 7 && (y < 7 || y >= n-7)) || (x >= n-7 && y < 7)
    parts.push(`<rect x="${40+x*10}" y="${40+y*10}" width="10" height="10" rx="${finder ? 0 : radius}"/>`)
  }))
  parts.push('</g>')
  if (logoData) {
    const w = Math.floor(n * .17) * 10
    const pos = (size-w)/2
    parts.push(`<rect x="${pos-6}" y="${pos-6}" width="${w+12}" height="${w+12}" rx="9" fill="${paper.value}"/>`,
      `<image x="${pos}" y="${pos}" width="${w}" height="${w}" href="${logoData}"/>`)
  }
  parts.push('</svg>')
  el('preview').innerHTML = parts.join('')
  el('status').textContent = link ? 'Your QR code' : 'Sample preview'
  el('submit').querySelector('span').textContent = busy ? 'Preparing…' : link ? 'Download ' + form.elements.format.value.toUpperCase() : 'Generate & download'
  for (const color of [ink,paper]) color.nextElementSibling.value = color.value.toUpperCase()
  message(link ? 'Expires ' + new Date(link.expires).toLocaleString() : 'Expiry starts when you generate your code.')
}

function message(text, error = false) {
  el('note').textContent = text
  el('note').classList.toggle('error', error)
}

function lightness(hex) {
  return hex.slice(1).match(/../g).reduce((sum, value, i) => {
    const c = parseInt(value,16)/255
    return sum + [0.2126,0.7152,0.0722][i] * (c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4)
  },0)
}

function removeLogo() {
  logo.value = logoData = ''
  el('filename').textContent = 'Add center logo'
  el('remove').hidden = true
  draw()
}
el('remove').onclick = removeLogo
el('reset').onclick = () => {
  ink.value = ink.defaultValue
  paper.value = paper.defaultValue
  form.elements.shape.value = '0'
  removeLogo()
}
logo.onchange = async () => {
  const file = logo.files[0]
  if (!file) return removeLogo()
  try {
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5000000) throw Error()
    const img = await createImageBitmap(file)
    if (logo.files[0] !== file) return
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 400
    const scale = 400 / Math.max(img.width,img.height)
    const w = img.width*scale, h = img.height*scale
    canvas.getContext('2d').drawImage(img,(400-w)/2,(400-h)/2,w,h)
    img.close()
    logoData = canvas.toDataURL()
    el('filename').textContent = file.name
    el('remove').hidden = false
    draw()
  } catch {
    removeLogo()
    message('Use a PNG, JPG or WebP logo under 5 MB.', true)
  }
}
form.oninput = event => {
  if (event.target === el('url') || event.target.name === 'months') link = null
  el('url').setCustomValidity('')
  draw()
}

async function download() {
  const format = form.elements.format.value
  const svg = new Blob([el('preview').innerHTML], { type: 'image/svg+xml' })
  const anchor = document.createElement('a')
  anchor.download = 'muazaoski-qr.' + format
  anchor.href = URL.createObjectURL(svg)
  try {
    if (format !== 'svg') {
      const img = new Image()
      img.src = anchor.href
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 2048
      canvas.getContext('2d').drawImage(img,0,0)
      anchor.href = canvas.toDataURL(format === 'jpg' ? 'image/jpeg' : 'image/png', .98)
    }
    anchor.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(anchor.href), 30000)
  }
}

form.onsubmit = async event => {
  event.preventDefault()
  if (busy) return
  const input = el('url')
  const raw = input.value.trim()
  let url
  try { url = new URL(/^[a-z][\w+.-]*:/i.test(raw) ? raw : 'https://' + raw) } catch {}
  if (!url || !['https:','http:'].includes(url.protocol) || !url.hostname.includes('.') ||
      url.username || url.password || url.href.length > 2048) {
    input.setCustomValidity('Enter a valid website link, e.g. https://example.com')
    return input.reportValidity()
  }
  if ((lightness(paper.value)+.05)/(lightness(ink.value)+.05) < 4.5)
    return message('Use a darker QR color or lighter background for reliable scans.', true)
  busy = true
  form.inert = true
  el('submit').disabled = true
  draw()
  let error
  try {
    if (!link) {
      const result = await fetch(api + '/api/qr', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ url:url.href, months:Number(form.elements.months.value) })
      })
      if (result.status === 429) throw Error('limit')
      if (!result.ok) throw Error()
      const saved = await result.json()
      if (!saved.id) throw Error()
      link = saved
      draw()
    }
    await download()
  } catch (e) {
    error = e.message === 'limit' ? 'Too many codes. Try again in a minute.' : 'Could not prepare your QR. Please try again.'
  } finally {
    busy = false
    form.inert = false
    el('submit').disabled = false
    draw()
    if (error) message(error,true)
  }
}
draw()
