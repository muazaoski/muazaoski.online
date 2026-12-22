import { handleQR } from './links.mjs'

// Local previews never write to the production store.
const store = new Map()
export async function previewQR(req, res, next) {
  if (req.url !== '/api/qr' && !req.url.startsWith('/q/')) return next()
  try {
    const request = new Request('http://' + req.headers.host + req.url, {
      method: req.method, headers: req.headers,
      body: req.method === 'POST' ? req : undefined, duplex: 'half'
    })
    const result = await handleQR(request, store)
    res.writeHead(result.status, Object.fromEntries(result.headers))
    res.end(await result.text())
  } catch (e) { next(e) }
}
