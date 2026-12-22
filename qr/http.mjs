import { createServer } from 'node:http'
import { handleQR } from './links.mjs'
import { openLinks } from './sqlite.mjs'

const store = openLinks('/data/links.sqlite')
const clients = new Map()
const origins = new Set(['https://www.muazaoski.site', 'https://muazaoski.site'])
const purge = () => store.purge(new Date())
purge()
setInterval(purge, 3600000)
setInterval(() => clients.clear(), 60000)

// Only reachable through Caddy, which overwrites X-Real-IP.
createServer(async (req, res) => {
  res.setHeader('Cache-Control','no-store')
  const reject = status => { res.writeHead(status).end() }
  try {
    if (req.url === '/api/qr') {
      const origin = req.headers.origin
      if (!origins.has(origin)) return reject(403)
      res.setHeader('Vary','Origin')
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Access-Control-Allow-Methods','POST')
      res.setHeader('Access-Control-Allow-Headers','Content-Type')
      if (req.method === 'OPTIONS') return reject(204)
      if (req.method !== 'POST') return reject(405)
      const ip = req.headers['x-real-ip']
      const count = clients.get(ip) || 0
      if (count >= 10) return reject(429)
      clients.set(ip, count + 1)
    } else if (!/^\/q\/[a-f0-9]+\/?$/.test(req.url)) return reject(404)
    else if (!['GET','HEAD'].includes(req.method)) return reject(405)

    const chunks = []
    let bytes = 0
    for await (const chunk of req) {
      bytes += chunk.length
      if (bytes > 16384) return reject(413)
      chunks.push(chunk)
    }
    const request = new Request('https://frog.muazaoski.site' + req.url, {
      method: req.method, headers: req.headers,
      body: req.method === 'POST' ? Buffer.concat(chunks) : undefined
    })
    const result = await handleQR(request, store)
    res.writeHead(result.status, Object.fromEntries(result.headers))
    res.end(await result.text())
  } catch (err) {
    console.error('QR request failed', err.code || err.name)
    if (!res.headersSent) reject(500)
    else res.end()
  }
}).listen(3052, '0.0.0.0')
