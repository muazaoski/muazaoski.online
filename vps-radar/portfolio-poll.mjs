import fs from 'node:fs'
import path from 'node:path'
import { createHash, timingSafeEqual } from 'node:crypto'

const malaysiaDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' })
const emptyCounts = () => ({ talent: 0, user: 0 })
const origins = new Set(['https://www.muazaoski.site', 'https://muazaoski.site'])
const digest = value => createHash('sha256').update(value).digest()

export function createPortfolioPoll(dataDir, sendJson) {
  const file = path.join(dataDir, 'portfolio-poll.json')
  const keyFile = path.join(dataDir, 'portfolio-poll.key')
  const rates = new Map()
  const load = () => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { total: emptyCounts(), days: {}, votes: {}, pending: {} }
  const save = state => {
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(state), { mode: 0o600 })
    fs.renameSync(`${file}.tmp`, file)
  }
  const authorised = req => fs.existsSync(keyFile) && timingSafeEqual(digest(req.headers.authorization || ''), digest(`Bearer ${fs.readFileSync(keyFile, 'utf8').trim()}`))

  return async (req, res, action) => {
    try {
      if (action !== 'vote' && !authorised(req)) return sendJson(res, 401, { error: 'Unauthorized' })
      const day = malaysiaDay.format(new Date())
      if (action === 'vote' && req.method === 'POST') {
        if (!origins.has(req.headers.origin)) return sendJson(res, 403, { error: 'Origin not allowed' })
        let body = ''
        for await (const chunk of req) {
          body += chunk
          if (Buffer.byteLength(body) > 512) { sendJson(res, 413, { error: 'Payload too large' }); return }
        }
        let vote
        try { vote = JSON.parse(body) } catch { return sendJson(res, 400, { error: 'Invalid vote' }) }
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(vote?.id) || !['talent', 'user'].includes(vote?.role)) return sendJson(res, 400, { error: 'Invalid vote' })
        const state = load()
        if (Object.hasOwn(state.votes, vote.id)) return sendJson(res, 200, { success: true })
        const now = Date.now()
        for (const [key, rate] of rates) if (rate.until <= now) rates.delete(key)
        // Caddy supplies the proxy address chain. Nothing from it is stored on disk.
        const client = digest(String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',').at(-1).trim()).toString('hex')
        const rate = rates.get(client) || { count: 0, until: now + 600000 }
        if (rate.count >= 6) return sendJson(res, 429, { error: 'Try again later' })
        state.votes[vote.id] = day
        state.total[vote.role]++
        const today = state.days[day] ||= emptyCounts()
        today[vote.role]++
        if (vote.role === 'talent') state.pending[vote.id] = { id: vote.id, day, ...today }
        save(state)
        rate.count++
        rates.set(client, rate)
        return sendJson(res, 201, { success: true })
      }
      if (req.method === 'GET' && action === 'stats') {
        const state = load()
        return sendJson(res, 200, { day, today: state.days[day] || emptyCounts(), total: state.total })
      }
      if (req.method === 'GET' && action === 'pending') return sendJson(res, 200, { alerts: Object.values(load().pending).slice(0, 20) })
      if (req.method === 'POST' && /^ack\/[0-9a-f-]{36}$/i.test(action)) {
        const state = load()
        delete state.pending[action.slice(4)]
        save(state)
        return sendJson(res, 200, { success: true })
      }
      return sendJson(res, 404, { error: 'Not found' })
    } catch (error) {
      console.error('Portfolio poll:', error.message)
      if (!res.headersSent) sendJson(res, 500, { error: 'Survey unavailable' })
    }
  }
}
