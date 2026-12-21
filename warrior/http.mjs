import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { isIP } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { arena } from './server.mjs'
import { countries } from './rules.js'

// The standalone service is private and Caddy overwrites X-Real-IP.
export async function locate(req, behindProxy, lookup = fetch) {
  const peer = req.socket.remoteAddress?.replace(/^::ffff:/,'')
  const local = peer === '127.0.0.1' || peer === '::1'
  const ip = behindProxy ? req.headers['x-real-ip'] : peer
  if (!isIP(ip)) return 'ZZ'
  const dev = !behindProxy && local
  if (!dev && /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::|f[cd][\da-f]{2}:|fe80:)/i.test(ip)) return 'ZZ'
  try {
    const res = await lookup('https://api.country.is/' + (dev ? '' : ip), {signal:AbortSignal.timeout(2000)})
    if (res.ok) {
      const {country} = await res.json()
      if (countries.includes(country)) return country
    }
  } catch { /* Play remains available if geolocation is offline. */ }
  return 'ZZ'
}

export function handler(server, path = join(homedir(), '.draw-your-warrior.sqlite'), behindProxy = false) {
  let game
  const limits = new Map()
  const timer = setInterval(() => game?.tick(), 150).unref()
  server?.once('close', () => { clearInterval(timer); game?.close() })
  return async (req,res,next) => {
    if (req.url !== '/api/warrior') return next ? next() : res.writeHead(404).end()
    res.setHeader('Content-Type','application/json')
    res.setHeader('Cache-Control','no-store')
    try {
      const origin = req.headers.origin
      if (behindProxy && ['https://www.muazaoski.site','https://muazaoski.site'].includes(origin)) {
        res.setHeader('Vary','Origin')
        res.setHeader('Access-Control-Allow-Origin',origin)
        res.setHeader('Access-Control-Allow-Credentials','true')
        if (req.method === 'OPTIONS') {
          res.setHeader('Access-Control-Allow-Methods','POST')
          res.setHeader('Access-Control-Allow-Headers','Content-Type, X-Warrior')
          res.setHeader('Access-Control-Max-Age','86400')
          return res.writeHead(204).end()
        }
      } else if (behindProxy || (origin && new URL(origin).host !== req.headers.host)) {
        return res.writeHead(403).end('{}')
      }
      if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json' ||
        req.headers['x-warrior'] !== '1') {
        return res.writeHead(403).end('{}')
      }
      let token = req.headers.cookie?.match(/(?:^|; *)warrior=([a-f0-9-]{36})(?:;|$)/)?.[1]
      if (!token) {
        token = randomUUID()
        res.setHeader('Set-Cookie','warrior='+token+'; HttpOnly; Path=/api/warrior; SameSite=Strict; Max-Age=31536000'+
          (req.headers.origin?.startsWith('https:') ? '; Secure' : ''))
      }
      const id = createHash('sha256').update(token).digest('hex')
      const time = Date.now()
      const rate = limits.get(id)
      if (!rate || rate.until < time) limits.set(id,{count:1,until:time+10000})
      else if (++rate.count > 90) return res.writeHead(429).end('{"error":"Slow down a moment"}')
      if (limits.size > 1000) for (const [key,r] of limits) if (r.until < time) limits.delete(key)
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 3*262144+4096) return res.writeHead(413).end('{"error":"Drawing too large"}')
      }
      const body = JSON.parse(raw)
      if (!body?.op) return res.writeHead(400).end('{}')
      game ??= arena(path)
      let country
      if (['save','join','practice'].includes(body.op)) {
        const entry = limits.get(id)
        entry.location ??= locate(req,behindProxy)
        country = await entry.location
      }
      res.end(JSON.stringify(game.request(id,body,country)))
    } catch (e) {
      const status = e.status || (e instanceof SyntaxError ? 400 : 500)
      if (status === 500) console.error(e)
      res.writeHead(status).end(JSON.stringify({error:e.status ? e.message : 'Could not process request'}))
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createServer()
  server.on('request',handler(server,undefined,true))
  server.listen(3051,process.argv.includes('--container') ? '0.0.0.0' : '127.0.0.1')
}
