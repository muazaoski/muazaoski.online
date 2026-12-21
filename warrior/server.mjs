import { DatabaseSync } from 'node:sqlite'
import { randomUUID, randomInt } from 'node:crypto'
import { countries, health, initialStats, practiceName, resolve, revealMs, reward, stats } from './rules.js'

function check(ok, message = 'Invalid request') {
  if (!ok) throw Object.assign(new Error(message), { status: 400 })
}

function validateDrawing(drawing) {
  const legacy = Array.isArray(drawing)
  const layers = legacy ? [drawing] : drawing?.layers
  const hidden = legacy ? [false] : drawing?.hidden
  check(Array.isArray(layers) && layers.length === (legacy?1:3) && layers.every(Array.isArray),'Invalid layers')
  check(Array.isArray(hidden) && hidden.length === layers.length && hidden.every(h=>typeof h==='boolean'),'Invalid visibility')
  check(layers.reduce((n,s)=>n+s.length,0)<=256 && JSON.stringify(drawing).length<=262144,'Drawing too large')
  check(layers.map(validateStrokes).some((ink,i)=>ink && !hidden[i]),'Draw something on a visible layer')
}

function validateStrokes(strokes) {
  let ink = false
  for (const stroke of strokes) {
    check(Array.isArray(stroke) && stroke.length === 3)
    const [color, size, points] = stroke
    const custom = typeof color==='string' && /^#[0-9a-f]{6}$/i.test(color)
    check((custom || (Number.isInteger(color) && color >= -1 && color < 8)) && [0,4,9,18].includes(size))
    check(Array.isArray(points) && points.length >= 2 &&
      points.every(p => Number.isInteger(p) && p >= 0 && p <= 400))
    if (size===0) {
      check(color!==-1 && points.length%3===0)
      let previousEnd = 0
      for (let i=0;i<points.length;i+=3) {
        const row = points[i]*400
        check(points[i]<400 && points[i+1]<points[i+2] && row+points[i+1]>=previousEnd)
        previousEnd = row+points[i+2]
      }
    } else check(points.length%2===0)
    if (color !== -1) ink = true
  }
  return ink
}

function visibleArt(art) {
  if (!art) return null
  const visible = part => Array.isArray(part) ? part : {
    layers:part.layers.map((strokes,i)=>part.hidden[i]?[]:strokes),hidden:part.hidden
  }
  return {head:visible(art.head),sword:visible(art.sword),shield:art.shield && visible(art.shield)}
}

export function arena(path, now = Date.now) {
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, profile TEXT, art TEXT);
    CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, a TEXT, b TEXT, details TEXT);
    CREATE TABLE IF NOT EXISTS reports(game TEXT, reporter TEXT, PRIMARY KEY(game,reporter));
    CREATE TABLE IF NOT EXISTS countries(code TEXT PRIMARY KEY, w INTEGER, l INTEGER, d INTEGER,
      iw INTEGER, il INTEGER, idraw INTEGER);
  `)
  const queue = new Map()
  const active = new Map()
  const online = new Map()
  const profile = id => JSON.parse(db.prepare('SELECT profile FROM players WHERE id=?').get(id)?.profile ?? 'null')
  const artwork = id => JSON.parse(db.prepare('SELECT art FROM players WHERE id=?').get(id).art)
  const save = (id,p) => db.prepare('UPDATE players SET profile=? WHERE id=?').run(JSON.stringify(p), id)
  const bot = { name:practiceName, country:'', level:1, stats:initialStats(), rating:1000 }
  function start(a,b) {
    const players = [profile(a), b ? profile(b) : bot]
    const game = { id:randomUUID(), ids:[a,b], players, art:[artwork(a), b ? artwork(b) : null],
      round:1, until:now()+6500, choices:[null,null], hp:players.map(health), misses:[0,0], log:[] }
    for (const id of game.ids.filter(Boolean)) {
      queue.delete(id)
      active.set(id,game)
    }
  }

  function settle(g) {
    const {players, result} = g
    if (!g.ids[1] || result === 'void') return
    const [a,b] = players
    const score = result.winner === -1 ? 0.5 : result.winner === 0 ? 1 : 0
    const change = Math.round(24 * (score - 1 / (1 + 10 ** ((b.rating-a.rating)/400))))
    const international = a.country !== b.country && !players.some(p=>p.country==='ZZ')
    db.exec('BEGIN IMMEDIATE')
    try {
      const snapshot = JSON.stringify({ players, art:g.art, log:g.log, result, ended:now() })
      db.prepare('INSERT INTO games VALUES(?,?,?,?)').run(g.id,...g.ids,snapshot)
      g.rewards = players.map((p,i) => {
        const outcome = result.winner === -1 ? 'draws' : result.winner === i ? 'wins' : 'losses'
        const xp = outcome === 'wins' ? 100 : outcome === 'draws' ? 50 : result.forfeit ? 0 : 35
        const delta = i ? -change : change
        const updated = profile(g.ids[i])
        reward(updated,xp,delta,outcome)
        save(g.ids[i],updated)
        const counts = ['wins','losses','draws'].map(key => Number(outcome === key))
        if (p.country !== 'ZZ') db.prepare(`INSERT INTO countries VALUES(?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET
          w=w+excluded.w,l=l+excluded.l,d=d+excluded.d,iw=iw+excluded.iw,il=il+excluded.il,idraw=idraw+excluded.idraw`)
          .run(p.country,...counts,...counts.map(n => international ? n : 0))
        return {xp, delta, level:updated.level}
      })
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      g.result = 'void'
      g.rewards = null
      console.error(err)
    }
  }

  function advance(g) {
    if (g.result) return
    if (g.reveal) {
      if (now() < g.until) return
      g.reveal = false
      g.round++
      g.choices = [null,null]
      g.until = now()+5000
    }
    if (now() < g.until && (g.choices[0] == null || (g.ids[1] && g.choices[1] == null))) return
    const choices = g.choices.map((m,i) => g.ids[i] ? m ?? 3 : randomInt(3))
    const before = g.hp
    Object.assign(g,resolve(g.players,g.hp,choices,g.misses,g.round))
    g.log.push({choices,hits:g.hits,before})
    g.until = now()+revealMs
    g.reveal = true
    if (g.result) settle(g)
  }

  function tick() {
    for (const [id,seen] of online) if (now()-seen>30000) online.delete(id)
    for (const g of new Set(active.values())) {
      advance(g)
      if (g.result && now()-g.until > 300000) {
        for (const id of g.ids) if (active.get(id) === g) active.delete(id)
      }
    }
    for (const [id,q] of queue) if (now()-q.seen > 6000) queue.delete(id)
    for (const [id,q] of queue) {
      for (const [other,r] of queue) {
        if (other === id) continue
        const factor = Math.min(now()-q.since,now()-r.since) >= 10000 ? 2 : 1
        if (Math.abs(q.rating-r.rating) <= 100*factor && Math.abs(q.level-r.level) <= 3*factor) {
          start(id,other)
          break
        }
      }
    }
  }

  function request(id, body, detected) {
    const {op} = body
    if (op==='presence') {
      if (profile(id)) online.set(id,now())
      return {online:online.size}
    }
    const g = active.get(id)
    const q = queue.get(id)
    if (q) q.seen = now()
    if (op === 'rank') {
      const players = db.prepare(`SELECT profile, id=? AS me FROM players
        WHERE json_extract(profile,'$.wins')+json_extract(profile,'$.losses')+json_extract(profile,'$.draws')>0
        ORDER BY json_extract(profile,'$.rating') DESC,json_extract(profile,'$.wins') DESC,id`).all(id)
        .map(({profile,me},index) => ({...JSON.parse(profile),me,rank:index+1}))
      return { players:players.filter(p => p.rank<=100 || p.me), countries:db.prepare('SELECT * FROM countries').all() }
    }
    if (op === 'report') {
      check(db.prepare('SELECT 1 FROM games WHERE id=? AND (a=? OR b=?)').get(body.game,id,id))
      db.prepare('INSERT OR IGNORE INTO reports VALUES(?,?)').run(body.game,id)
      return {ok:true}
    }
    if (g) {
      advance(g)
      const i = g.ids.indexOf(id)
      if (op === 'leave' && body.game === g.id && (g.result || !g.ids[1])) {
        active.delete(id)
        return {player:profile(id)}
      }
      if (op === 'move' && body.game === g.id && !g.reveal && g.round === body.round &&
        g.choices[i] == null && [0,1,2].includes(body.move)) {
        g.choices[i] = body.move
        advance(g)
      }
      return {game:{ id:g.id, i, players:g.players, art:body.known === g.id ? undefined :
        g.art.map((art,index)=>index===i?art:visibleArt(art)),
        round:g.round, ms:Math.max(0,g.until-now()), locked:g.choices[i], hp:g.hp,
        reveal:g.reveal, last:g.log.at(-1), result:g.result, reward:g.rewards?.[i], practice:!g.ids[1] }}
    }
    if (op === 'cancel' || op === 'practice') queue.delete(id)
    else if (q) return {waiting:now()-q.since}
    const p = profile(id)
    const country = countries.includes(detected) ? detected : 'ZZ'
    if (op === 'save') {
      const {name,head,sword,shield} = body
      check(typeof name === 'string' && [...name.trim()].length >= 2 && [...name].length <= 18 &&
        !/[\p{Cc}\p{Cf}<>]/u.test(name), 'Use 2–18 characters for your name')
      validateDrawing(head)
      validateDrawing(sword)
      if (shield !== undefined) validateDrawing(shield)
      const savedShield = shield ?? (p ? artwork(id).shield : undefined)
      const player = {rating:1000,level:1,xp:0,wins:0,losses:0,draws:0,stats:initialStats(),...p,name:name.trim(),country}
      db.prepare('INSERT OR REPLACE INTO players VALUES(?,?,?)').run(id,JSON.stringify(player),JSON.stringify({head,sword,shield:savedShield}))
      return {player}
    }
    if (op === 'join' || op === 'practice') {
      check(p)
      if (p.country !== country) {
        p.country = country
        save(id,p)
      }
      if (op === 'practice') start(id,null)
      else queue.set(id,{...p,since:now(),seen:now()})
      return request(id,{op:'state'})
    }
    if (op === 'upgrade') {
      check(p)
      if (body.stat === 'reset') p.stats = initialStats()
      else {
        check(stats.includes(body.stat) && p.stats[body.stat]<10 &&
          Object.values(p.stats).reduce((a,b)=>a+b,0)<p.level-1,'No points available')
        p.stats[body.stat]++
      }
      save(id,p)
    }
    return {player:p, art:p ? artwork(id) : null}
  }

  return {request,tick,close:()=>db.close()}
}
