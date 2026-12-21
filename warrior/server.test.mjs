import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arena } from './server.mjs'
import { locate } from './http.mjs'
import { resolve, initialStats, revealMs, reward } from './rules.js'

const players = [{stats:initialStats()},{stats:initialStats()}]
const stroke = [[0,9,[23,45,67,89]]]
const save = (name,country) => ({op:'save',name,country,head:stroke,sword:stroke})
function fixture(t,country='JP') {
  let clock = 0
  const api = arena(':memory:',()=>clock)
  t.after(api.close)
  const call = (id,op='state',params={}) => api.request(id,{op,...params},id==='a'?'MY':country)
  call('a','save',save('Ab','MY'))
  call('b','save',save('Cd',country))
  const tick = ms => {clock+=ms;api.tick()}
  function match() {
    call('a','join')
    call('b','join')
    tick(1)
    return call('a').game.id
  }
  return {call,tick,match}
}

test('all 9 action pairs, critical hit, double KO and fractional tiebreak',()=>{
  const base = [[10,0,24],[18,0,0],[0,30,15]]
  for(let a=0;a<3;a++) for(let b=0;b<3;b++) {
    const r=resolve(players,[100,100],[a,b],[0,0],1,()=>1)
    assert.deepEqual(r.hp,[100-base[b][a],100-base[a][b]])
  }
  assert.equal(resolve(players,[100,100],[0,2],[0,0],1,()=>0).hp[1],70)
  assert.equal(resolve(players,[5,5],[0,0],[0,0],1).result.winner,-1)
  const tank = {stats:{...initialStats(),VIT:10}}
  assert.equal(resolve([tank,players[1]],[59,50],[1,1],[0,0],10).result.winner,1)
})

test('hidden moves, reload, immutable locks, replay rejection and one settlement',t=>{
  const {call,tick,match}=fixture(t)
  const game=match()
  for(let round=1;round<=5;round++) {
    const play=(id,move)=>call(id,'move',{game,round,move}).game
    assert.equal(play('a',0).locked,0)
    assert.equal(play('a',1).locked,0)
    const other=call('b').game
    assert.equal(other.locked,null)
    assert.ok(!('choices' in other))
    if (round===1) assert.equal(other.last,undefined)
    const g=play('b',2)
    assert.deepEqual(g.last.choices,[0,2])
    tick(revealMs+1)
    if(g.result) break
    assert.equal(play('a',2).locked,null)
  }
  for(let i=0;i<4;i++) assert.equal(call('a').game.reward.xp,100)
  assert.equal(call('b').game.reward.xp,35)
  const board=call('a','rank')
  assert.deepEqual(board.players.map(p=>p.rating),[1012,988])
  assert.equal(board.countries.find(c=>c.code==='MY').iw,1)
  assert.equal(board.countries.find(c=>c.code==='JP').il,1)
  call('a','report',{game})
  call('a','report',{game})
  assert.throws(()=>call('third','report',{game}))
  assert.equal(call('a','leave',{game}).player.level,2)
  assert.equal(call('a','upgrade',{stat:'DEX'}).player.stats.DEX,1)
  assert.throws(()=>call('a','upgrade',{stat:'DEX'}))
  assert.equal(call('a','save',save('Ab','JP')).player.country,'MY')
  assert.equal(call('a','upgrade',{stat:'reset'}).player.stats.DEX,0)
})

test('ten guard rounds create a domestic draw without international results',t=>{
  const {call,tick,match}=fixture(t,'MY')
  const game=match()
  for(let round=1;round<=10;round++) {
    for(const id of ['a','b']) call(id,'move',{game,round,move:1})
    tick(revealMs+1)
  }
  assert.equal(call('b').game.reward.xp,50)
  const [country]=call('a','rank').countries
  assert.equal(country.d,2)
  assert.equal(country.idraw,0)
})

test('two missed rounds forfeit, simultaneous absence voids, practice never pays',t=>{
  const {call,tick,match}=fixture(t)
  let game=match()
  for(const round of [1,2]) {
    call('a','move',{game,round,move:1})
    tick(6600)
    tick(revealMs+1)
  }
  assert.equal(call('b').game.reward.xp,0)
  for(const id of ['a','b']) call(id,'leave',{game})
  game=match()
  tick(6600);tick(revealMs+1);tick(5100)
  assert.equal(call('a').game.result,'void')
  call('a','leave',{game})
  call('a','practice')
  tick(6600);tick(revealMs+1);tick(5100)
  assert.equal(call('a').game.reward,undefined)
  assert.equal(call('a','rank').players[0].wins,1)
})

test('invalid art, stale queue and cross-level XP carry',t=>{
  const {call,tick}=fixture(t)
  assert.throws(()=>call('a','save',{...save('Ab','MY'),head:[[0,9,[999,2]]]}))
  call('a','join')
  tick(6100)
  assert.equal(call('a').waiting,undefined)
  const p={level:1,xp:0,losses:0,rating:1000}
  for(let i=0;i<3;i++)reward(p,35,-12,'losses')
  assert.equal(p.level,2)
  assert.equal(p.xp,5)
  reward(p,100000,0,'losses')
  assert.equal(p.level,30)
  assert.equal(p.xp,0)
})

test('IP lookup trusts proxy IP only in standalone mode and handles outages',async()=>{
  const req = {socket:{remoteAddress:'127.0.0.1'},headers:{'x-real-ip':'8.8.8.8'}}
  const lookup = async url => ({ok:true,json:async()=>({country:url.endsWith('8.8.8.8')?'US':'MY'})})
  assert.equal(await locate(req,false,lookup),'MY')
  assert.equal(await locate(req,true,lookup),'US')
  assert.equal(await locate(req,true,async()=>{throw Error()}),'ZZ')
  req.headers['x-real-ip']='bad'
  assert.equal(await locate(req,true,lookup),'ZZ')
})

test('three layers per part preserve old art and keep hidden strokes out of rival snapshots',t=>{
  const {call,match}=fixture(t)
  assert.deepEqual(call('a').art.head,stroke)
  const part={layers:[stroke,stroke,[]],hidden:[false,true,false]}
  const body={...save('Ab','MY'),head:part,sword:part}
  call('a','save',body)
  assert.deepEqual(call('a').art.sword,part)
  for(const head of [
    {...part,layers:[stroke,[],[],[]],hidden:[false,false,false,false]},
    {...part,hidden:[true,true,false]},
    {...part,layers:[stroke,[[0,9,[999,0]]],[]]},
    {...part,layers:[Array(256).fill(stroke[0]),stroke,[]]}
  ]) assert.throws(()=>call('a','save',{...body,head}))
  match()
  assert.deepEqual(call('a').game.art[0].head,part)
  assert.deepEqual(call('b').game.art[0].head.layers,[stroke,[],[]])
})

test('unknown IP does not create a country or an international result',t=>{
  const {call,match,tick}=fixture(t,'ZZ')
  const game=match()
  for(const round of [1,2]) {
    call('a','move',{game,round,move:0})
    tick(6600)
    tick(revealMs+1)
  }
  const board=call('a','rank')
  assert.equal(board.countries.length,1)
  assert.equal(board.countries[0].iw,0)
  assert.equal(board.players.length,2)
})

test('online count deduplicates player tabs and expires inactive sessions',t=>{
  const {call,tick}=fixture(t)
  assert.equal(call('guest','presence').online,0)
  assert.equal(call('a','presence').online,1)
  assert.equal(call('a','presence').online,1)
  assert.equal(call('b','presence').online,2)
  tick(30001)
  assert.equal(call('b','presence').online,1)
})

test('fills persist as bounded non-overlapping horizontal spans',t=>{
  const {call}=fixture(t)
  const head=[[2,0,[0,0,400,1,0,400]]]
  call('a','save',{...save('Ab','MY'),head})
  assert.deepEqual(call('a').art.head,head)
  for(const spans of [[0,1],[400,0,1],[0,5,4],[0,1,6,0,4,9]]) {
    assert.throws(()=>call('a','save',{...save('Ab','MY'),head:[[2,0,spans]]}))
  }
})

test('shields survive legacy saves and only visible layers reach opponents',t=>{
  const {call,match}=fixture(t)
  const shield={layers:[stroke,stroke,[]],hidden:[false,true,false]}
  const old=save('Ab','MY')
  assert.throws(()=>call('a','save',{...old,shield:[]}))
  call('a','save',{...old,shield})
  call('a','save',old)
  assert.deepEqual(call('a').art.shield,shield)
  match()
  assert.deepEqual(call('b').game.art[0].shield.layers,[stroke,[],[]])
  assert.equal(call('a').game.art[1].shield,undefined)
})

test('custom ink and fills survive save and matchmaking, invalid colors are rejected',t=>{
  const {call,match}=fixture(t)
  const sword=[['#0Ad1FF',9,[100,100,200,200]],['#000000',0,[1,20,80]]]
  const body={...save('Ab','MY'),sword}
  call('a','save',body)
  assert.deepEqual(call('a').art.sword,sword)
  for (const color of ['blue','#zzzzzz','#fff','#ffffff00',8,-2]) {
    assert.throws(()=>call('a','save',{...body,sword:[[color,4,[2,3]]]}))
  }
  match()
  assert.deepEqual(call('b').game.art[0].sword,sword)
})

test('preview and combat both finish before the next five-second choice window',t=>{
  const {call,tick,match}=fixture(t)
  const game=match()
  for (const id of ['a','b']) call(id,'move',{game,round:1,move:1})
  tick(1000)
  assert.equal(call('a').game.reveal,true)
  assert.equal(call('b').game.ms,1500)
  tick(1499)
  assert.equal(call('a').game.round,1)
  tick(1)
  const next=call('a').game
  assert.equal(next.round,2)
  assert.equal(next.ms,5000)
})
