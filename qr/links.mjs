import { randomBytes } from 'node:crypto'

export function expiry(start, months) {
  const date = new Date(start)
  date.setUTCMonth(date.getUTCMonth() + months, 1)
  const last = new Date(date)
  last.setUTCMonth(last.getUTCMonth() + 1, 0)
  date.setUTCDate(Math.min(start.getUTCDate(), last.getUTCDate()))
  return date.toISOString()
}

export async function handleQR(request, store, now = new Date()) {
  const { pathname } = new URL(request.url)
  const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' }
  const error = (status, message) => new Response(message, { status, headers })
  if (pathname === '/api/qr') {
    if (request.method !== 'POST') return error(405, 'POST required')
    if (!request.headers.get('content-type')?.startsWith('application/json'))
      return error(403, 'Invalid request')
    const body = await request.json().catch(() => null)
    if (![1,3,9,12].includes(body?.months) || typeof body.url !== 'string' || body.url.length > 2048)
      return error(400, 'Invalid link or duration')
    let url
    try { url = new URL(body.url) } catch {}
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        !url.hostname.includes('.') || url.href.length > 2048)
      return error(400, 'Invalid link')
    const expires = expiry(now, body.months)
    const id = randomBytes(12).toString('hex')
    store.set(id, { url: url.href, expires })
    return Response.json({ id, expires }, { headers })
  }
  const id = pathname.match(/^\/q\/([a-f0-9]{24})\/?$/)?.[1]
  if (!id) return error(404, 'Unknown QR code')
  if (!['GET','HEAD'].includes(request.method)) return error(405, 'GET required')
  const link = store.get(id)
  if (!link || link.expires <= now.toISOString()) return error(410, 'This QR code has expired or is unavailable.')
  return new Response(null, { status: 302, headers: { ...headers, Location: link.url, 'Referrer-Policy': 'no-referrer' } })
}
