import './warrior.css'
import { sound } from './warrior-sound.js'
import { health, movePreviewMs, moves, practiceName, stats, xpNeeded } from '../warrior/rules.js'
import { colors, drawingTool, editableDrawing, fighter, battle, livePreview, thumbnail } from './warrior-art.js'

const arenaURL = ['www.muazaoski.site','muazaoski.site'].includes(location.hostname)
  ? 'https://frog.muazaoski.site/api/warrior' : '/api/warrior'
const $ = selector => document.querySelector(selector)
const main = $('main')
const regions = new Intl.DisplayNames('en',{type:'region'})
const countryName = code => regions.of(code)
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const localFlags = new Set('AU CA DE FR GB ID JP KR MY NL SG US'.split(' '))
function flag(code) {
  if (!code) return 'CPU'
  if (code === 'ZZ') return 'Neutral'
  const key = code.toLowerCase()
  const url = localFlags.has(code) ? '/flags/'+key+'.svg' : 'https://flagcdn.com/w40/'+key+'.png'
  return `<span class="flag"><img alt="${countryName(code)}" src="${url}"> ${code}</span>`
}
const figure = id => `<canvas class="figure" id="${id}" width="800" height="800"></canvas>`
const button = (id,text,style='') => `<button id="${id}" class="${style}">${text}</button>`
const bind = (id,fn) => { $('#'+id).onclick = fn }
const back = () => button('back','← Back','plain')
const points = p => p.level-1-Object.values(p.stats).reduce((a,b)=>a+b,0)
let player, art, draft, matchArt, known, poll, busy, pending, view, hidden = false, toastTimer

bind('help',()=> $('body > dialog').showModal())
function toast(text) {
  clearTimeout(toastTimer)
  $('#toast').textContent = text
  toastTimer = setTimeout(()=> $('#toast').textContent='',3500)
}
function screen(key,html) {
  view = key
  main.innerHTML = html
  window.scrollTo(0,0)
}
function storeDraft() {
  try { localStorage.setItem('warrior-draft',JSON.stringify(draft)) }
  catch { toast('This draft only lasts until you refresh.') }
}
const parts = ['head','sword','shield']
const steps = ['Head','Sword','Shield','Name']
function creator() {
  const page = draft.page
  const part = parts[page]
  const editing = player && draft.editing
  if (part) draft[part] = editableDrawing(draft[part] ?? [])
  screen('creator',`
    ${editing?'':`<div class="steps">${steps.map((label,i)=>`<span class="${i===page?'current':i<page?'done':''}"><b>${i<page?'✓':i+1}</b> ${label}</span>`).join('')}</div>`}
    <div class="intro"><div>
      <h1>${part?'Draw your '+part:'Meet your warrior'}</h1>
      <p>${['Draw any shape. The circle will disappear.','Draw the whole weapon. The guide will disappear.','Draw your shield. Hold it up with Guard.','Give your warrior a name.'][page]}</p>
    </div>
    ${part?'<aside><canvas id="live" width="360" height="360" aria-label="Live warrior preview"></canvas><b>LIVE</b></aside>':''}
    </div>
    ${part ? drawing(part) : identity()}
    <div class="row actions">${editing?button('back','Cancel','plain'):page || player ? back() : ''}${button('next',editing?'Save changes':part?'Next · '+steps[page+1]+' →':player?'Save warrior':'Enter lobby →','primary')}</div>
  `)
  if (!part) {
    fighter($('#preview'),draft)
    bind('swing',()=>{
      sound('swing')
      fighter($('#preview'),draft,0)
    })
    bind('guard',()=>{
      sound('guard')
      fighter($('#preview'),draft,1)
    })
    $('#name').oninput = e => {draft.name=e.target.value; storeDraft()}
  } else tools(part)
  if ($('#back')) bind('back',()=>{
    if (editing) {
      clearDraft()
      return lobby()
    }
    if (page) {draft.page--; storeDraft(); creator()}
    else {storeDraft(); lobby()}
  })
  bind('next',()=>{
    if (part) {
      const {layers,hidden} = draft[part]
      if (!layers.some((strokes,i)=>!hidden[i] && strokes.some(s=>s[0]!==-1))) return toast('Add ink to a visible layer first!')
    } else if (!$('#name').reportValidity()) return
    if (editing || !part) {
      return send('save',{head:draft.head,sword:draft.sword,shield:draft.shield,name:part?player.name:$('#name').value})
    }
    draft.page++
    storeDraft()
    creator()
  })
}

function clearDraft() {
  draft = null
  try {localStorage.removeItem('warrior-draft')} catch {}
}

const icons = {
  Pick:'M14 6L18 2Q22 1 22 6L18 10M12 5L19 12M14 7L4 17L3 21L7 20L17 10M8 13H14',
  Fill:'M4 3L12 11M9 4L20 15H6L2 11L9 4ZM6 15L10 19L14 15M20 17Q16 22 20 22Q24 22 20 17Z',
  Eraser:'M3 14L14 3Q15 2 16 3L22 9 11 20H9L3 14M8 9L16 17M10 20H22',
  Undo:'M8 5L2 11 8 17M3 11H14Q22 11 21 20',
  Redo:'M16 5L22 11 16 17M21 11H10Q2 11 3 20',
  Clear:'M3 6H21M9 6V3H15V6M6 6L7 21H17L18 6M10 10V17M14 10V17'
}
const layerNames = ['Back','Mid','Front']
function drawing(part) {
  return `<div class="paper"><canvas id="${part}" width="800" height="800" aria-label="Draw your ${part}"></canvas></div>
    <div class="layers" role="group" aria-label="Drawing layers">
      ${layerNames.map((name,i)=>`<button id="layer${i}" aria-label="${name} layer"><canvas width="80" height="80"></canvas>${name}</button>`).join('')}
      <button id="visibility"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="cross" d="M3 3L21 21"/></svg></button>
      <button id="arrange" aria-label="Move or swap layer" title="Move or swap layer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7H20L15 2M21 17H4L9 22"/></svg></button>
    </div>
    <dialog id="layerMenu" aria-labelledby="layerTitle">
      <form method="dialog"><button aria-label="Close">×</button></form>
      <h2 id="layerTitle"></h2>
      <p>Move shifts the other layers. Swap exchanges two layers.</p>
      <div class="stack"></div>
    </dialog>
    <div class="palette">${colors.map((c,i)=>`<button style="--ink:${c}" aria-label="${['Black','Red','Orange','Yellow','Green','Blue','Purple','Pink'][i]}" aria-pressed="${!i}"></button>`).join('')}
      <button id="custom" aria-label="Custom color" aria-pressed="false"></button>
    </div>
    <dialog id="colorMenu" aria-labelledby="colorTitle">
      <form method="dialog"><button aria-label="Close">×</button></form>
      <h2 id="colorTitle">Custom color</h2>
      <input id="picker" type="color" aria-label="Pick a color">
      <label>HEX<input id="hex" type="text" maxlength="7" required pattern="#?[0-9a-fA-F]{6}" placeholder="#00B4D8" autocomplete="off"></label>
      ${button('applyColor','Use color','primary')}
    </dialog>
    <div class="tools">
      ${[4,9,18].map(s=>`<button aria-label="Brush ${s}" data-width="${s}" aria-pressed="${s===9}"><i style="width:${s}px"></i></button>`).join('')}
      ${Object.entries(icons).map(([id,d])=>button(id,`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${d}"/></svg><small>${id}</small>`)).join('')}
    </div>`
}
function tools(part) {
  const drawing = draft[part]
  const key = part+'Layer'
  const tool = drawingTool($('#'+part),drawing,draft[key]??0,(active,slots)=>{
    draft[key] = active
    const slot = slots[active]
    $('#Undo').disabled = !slot.history.length
    $('#Redo').disabled = !slot.redo.length
    $('#Clear').disabled = !slot.strokes.length
    slots.forEach(({surface},i)=>{
      const button = $('#layer'+i)
      button.setAttribute('aria-pressed',i===active)
      button.classList.toggle('hidden-layer',drawing.hidden[i])
      const ctx = button.querySelector('canvas').getContext('2d')
      ctx.clearRect(0,0,80,80)
      ctx.drawImage(surface,0,0,80,80)
    })
    const visibility = $('#visibility')
    visibility.title = (drawing.hidden[active]?'Show ':'Hide ')+layerNames[active]+' layer'
    visibility.setAttribute('aria-label',visibility.title)
    visibility.classList.toggle('hidden-layer',drawing.hidden[active])
    storeDraft()
  },livePreview($('#live'),draft,part),toast)
  layerNames.forEach((_,i)=>bind('layer'+i,()=>tool.select(i)))
  bind('visibility',tool.toggle)
  bind('arrange',()=>{
    const menu = $('#layerMenu')
    $('#layerTitle').textContent = layerNames[draft[key]]+' layer'
    const list = $('#layerMenu .stack')
    list.replaceChildren()
    layerNames.forEach((name,i)=>{
      if (i===draft[key]) return
      const row = document.createElement('div')
      row.className = 'row'
      for (const swap of [false,true]) {
        const action = document.createElement('button')
        action.textContent = (swap?'Swap with ':'Move to ')+name
        action.onclick = ()=>{
          tool.transfer(i,swap)
          menu.close()
        }
        row.append(action)
      }
      list.append(row)
    })
    menu.showModal()
  })
  const palette = [...document.querySelectorAll('.palette button:not(#custom)')]
  const custom = $('#custom'), picker = $('#picker'), hex = $('#hex')
  let customColor = '#00b4d8'
  try { customColor = localStorage.getItem('warrior-color') || customColor } catch {}
  let selectedColor = 0, brush = $('[data-width][aria-pressed=true]')
  const pick = $('#Pick')
  pick.setAttribute('aria-label','Eyedropper')
  pick.title = 'Pick a color from the drawing'
  function picking(enabled) {
    pick.setAttribute('aria-pressed',enabled)
    $('#'+part).classList.toggle('picking',enabled)
    tool.eyedropper(enabled ? value=>{
      const index = colors.indexOf(value)
      if (index===-1) useCustom(value)
      else choose(index)
      toast(value.toUpperCase())
    } : null)
  }
  pick.onclick=()=>picking(pick.getAttribute('aria-pressed')!=='true')
  function fillMode(enabled) {
    tool.bucket(enabled)
    $('#Fill').setAttribute('aria-pressed',enabled)
    brush.setAttribute('aria-pressed',!enabled)
  }
  function choose(i) {
    picking(false)
    if (i!==-1) selectedColor=i
    tool.ink(i)
    palette.forEach((b,j)=>b.setAttribute('aria-pressed',i===j))
    custom.setAttribute('aria-pressed',typeof i==='string')
    custom.style.setProperty('--ink',customColor)
    $('#Eraser').setAttribute('aria-pressed',i===-1)
  }
  palette.forEach((b,i)=>b.onclick=()=>choose(i))
  custom.onclick=()=>{
    picker.value = customColor
    hex.value = picker.value.toUpperCase()
    $('#colorMenu').showModal()
  }
  picker.oninput=()=>{hex.value=picker.value.toUpperCase()}
  hex.oninput=()=>{
    if (hex.validity.valid) picker.value='#'+hex.value.replace('#','')
  }
  function useCustom(value) {
    customColor=value
    try { localStorage.setItem('warrior-color',customColor) } catch {}
    choose(customColor)
  }
  bind('applyColor',()=>{
    if (!hex.reportValidity()) return
    useCustom(picker.value)
    $('#colorMenu').close()
  })
  document.querySelectorAll('[data-width]').forEach(b=>b.onclick=()=>{
    brush.setAttribute('aria-pressed',false)
    brush=b
    fillMode(false)
    tool.width(+b.dataset.width)
    choose(selectedColor)
  })
  bind('Fill',()=>{
    choose(selectedColor)
    fillMode($('#Fill').getAttribute('aria-pressed')!=='true')
  })
  bind('Eraser',()=>{fillMode(false);choose(-1)})
  bind('Undo',tool.undo)
  bind('Redo',tool.redo)
  bind('Clear',()=>{if (confirm('Clear the '+layerNames[draft[key]]+' layer? You can undo it.')) tool.clear()})
}
function identity() {
  return `${figure('preview')}<div class="row">${button('swing','Try swing','plain')}${button('guard','Try guard','plain')}</div>
    <label>Warrior name<input id="name" required minlength="2" maxlength="18" placeholder="Pisang Lord" autocomplete="off" value="${escape(draft.name)}"></label>
    <small>Your flag is detected automatically using your IP via Country.is. Guest progress stays linked to this browser.</small>`
}
async function updatePresence() {
  if (document.hidden || (!player && !known)) return
  const badge = $('#online')
  try {
    const res = await fetch(arenaURL,{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','X-Warrior':'1'},
      body:JSON.stringify({op:'presence'}),signal:AbortSignal.timeout(5000)})
    const {online} = await res.json()
    if (badge && Number.isInteger(online)) {
      badge.textContent=online
      badge.parentElement.setAttribute('aria-label',online+' players online')
    }
  } catch {
    if (badge) badge.textContent='–'
  }
}
setInterval(updatePresence,10000)
document.addEventListener('visibilitychange',updatePresence)

function lobby() {
  known = null
  screen('lobby',`
    <div class="kicker">${flag(player.country)} · Level ${player.level}</div>
    <h1>${escape(player.name)}</h1>
    <p>${player.wins} wins · ${player.losses} losses · ${player.draws} draws · ${player.rating} Elo</p>
    ${figure('hero')}
    <div class="xp">${player.level===30?'MAX LEVEL':`${player.xp} / ${xpNeeded(player.level)} XP <progress value="${player.xp}" max="${xpNeeded(player.level)}"></progress>`}</div>
    <div class="stack">
      <button id="join" class="primary">Fight Online
        <span class="online-badge" aria-label="Players online"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="6" r="4"/><path d="M2 19a8 8 0 0 1 16 0Z"/></svg><span id="online">–</span></span>
      </button>
      <div class="row">${button('practice','Practice')}<button id="upgrade">Stats${points(player)?`<span class="stat-badge" aria-label="${points(player)} available points">${points(player)}</span>`:''}</button></div>
      <div class="row">${button('rank','Rankings','plain')}${button('edit','Redraw','plain')}</div>
    </div>
    <dialog id="redraw" aria-labelledby="redrawTitle">
      <form method="dialog"><button aria-label="Close">×</button></form>
      <h2 id="redrawTitle">Redraw</h2>
      <p>What do you want to edit?</p>
      <div class="row">${parts.map((key,i)=>button('edit-'+key,steps[i])).join('')}</div>
      ${button('edit-name','Change name','plain')}
    </dialog>`)
  fighter($('#hero'),art)
  updatePresence()
  bind('join',()=>send('join'))
  bind('practice',()=>send('practice'))
  bind('upgrade',upgrades)
  bind('rank',()=>send('rank'))
  bind('edit',()=>$('#redraw').showModal())
  steps.forEach((label,page)=>{
    const key = label.toLowerCase()
    const option = $('#edit-'+key)
    if (key!=='name') option.prepend(thumbnail(art[key]??[]))
    option.onclick=()=>{
      $('#redraw').close()
      draft = {...structuredClone(art),name:player.name,page,editing:true}
      storeDraft()
      creator()
    }
  })
}

function upgrades() {
  screen('stats',`<h1>Upgrade stats</h1><p>Level ${player.level} · ${points(player)} points available</p>
    <div class="panel">${stats.map((stat,i)=>`
      <div class="stat"><div><strong>${stat} · ${player.stats[stat]}/10</strong>
      <small>${['+1% damage','+2 HP','+1% critical chance','−0.75% damage taken'][i]} per point</small></div>
      <button id="${stat}" aria-label="Increase ${stat}" ${!points(player)||player.stats[stat]>=10?'disabled':''}>+</button></div>`).join('')}</div>
    <div class="row">${back()}${button('reset','Reset stats')}</div>`)
  stats.forEach(stat=>bind(stat,()=>send('upgrade',{stat})))
  bind('reset',()=>{if (confirm('Return all points for free?')) send('upgrade',{stat:'reset'})})
  bind('back',lobby)
}

function rankings(data,byCountry=false) {
  const rows = byCountry ? data.countries.map(c=>{
    const n = c.iw+c.il+c.idraw
    return {...c,n,rate:n?c.iw/n:0}
  }).sort((a,b)=>Number(b.n>=50)-Number(a.n>=50)||b.rate-a.rate||b.iw-a.iw||a.code.localeCompare(b.code))
    .map((c,i)=>`<tr><td>${c.n>=50?i+1:'–'}</td><td>${flag(c.code)}<small>${countryName(c.code)}</small></td><td>${c.w}/${c.l}/${c.d}<small>${c.iw}/${c.il}/${c.idraw}</small></td><td>${c.n>=50?(c.rate*100).toFixed(1)+'%':c.n+'/50'}</td></tr>`)
    : data.players.map(p=>`<tr class="${p.me?'me':''}"><td>${p.rank}</td><td>${flag(p.country)} ${escape(p.name)}<small>Lv ${p.level}</small></td><td>${p.wins}/${p.losses}/${p.draws}</td><td>${p.rating}</td></tr>`)
  screen('ranks',`<h1>Rankings</h1>
    <div class="row">${button('players','Players',byCountry?'':'primary')}${button('countries','Countries',byCountry?'primary':'')}</div>
    <p>${byCountry?'All matches above, international below. Win rate unlocks at 50 international games.':'Top 100 by Elo · Ranked duels only'}</p>
    ${rows.length?`<table><thead><tr><th>#</th><th>${byCountry?'Country':'Warrior'}</th><th>W/L/D</th><th>${byCountry?'Win %':'Elo'}</th></tr></thead><tbody>${rows.join('')}</tbody></table>`:'<p>No ranked matches yet.</p>'}
    ${back()}`)
  bind('players',()=>rankings(data))
  bind('countries',()=>rankings(data,true))
  bind('back',lobby)
}

function waiting(ms) {
  if (view !== 'queue') {
    screen('queue',`<h1>Finding a rival…</h1><p id="elapsed"></p>${figure('hero')}
      <p>Looking for a player near your level and rating.</p>
      <div class="row">${button('cancel','Cancel')}${button('practice','Practice instead','primary')}</div>`)
    fighter($('#hero'),art)
    bind('cancel',()=>send('cancel'))
    bind('practice',()=>send('practice'))
  }
  $('#elapsed').textContent = 'Ranked queue · '+Math.floor(ms/1000)+'s'
}

const moveIcons = {
  Slash: `<path stroke="#3681ea" d="M4 22Q7 10 22 5M5 12l5-5"/>
    <path fill="#96ceff" d="M12 25 30 6l8-3-2 9-18 18Z"/>
    <path stroke="white" stroke-width="2" d="m18 23 14-14"/>
    <path fill="#ed8851" d="m4 34 9-9 5 5-9 9-5-1Z"/>
    <path fill="#ffcf32" d="m8 22 3-3 12 12-3 3Z"/>`,
  Guard: `<path fill="#58cf9a" d="M21 3Q29 8 37 8q0 22-16 31Q5 31 5 8q8 0 16-5Z"/>
    <path stroke="white" stroke-width="2.4" d="M11 13q5-1 10-4M11 18l1 4"/>
    <path fill="#ffda52" d="m22 13 3 6 6 2-6 3-3 6-3-6-6-3 6-2Z"/>`,
  Heavy: `<g transform="rotate(38 21 21)">
      <path fill="#ffbd57" d="M18 17h6l1 22h-8Z"/>
      <path fill="#ff7254" d="M7 5h28l2 15H6Z"/>
      <path d="m12 6-1 13M30 6l1 13M18 31l6-3"/>
      <path stroke="white" stroke-width="2" d="M17 10h8"/>
    </g>
    <path stroke="#e84b29" d="m29 30 3 6m1-10 6 3"/>`
}

function moveIcon(name) {
  return `<svg class="move-icon" viewBox="0 0 42 42" aria-hidden="true">${moveIcons[name]}</svg>`
}

let lastSwing, lastImpact, lastParry, previewRound, attackAt
function duel(g) {
  if (g.art) {
    if (!g.reveal && g.round===1) sound('ready')
    known = g.id
    matchArt = g.art
    art = g.art[g.i]
  }
  const order = [g.i,1-g.i]
  const finished = g.result && g.ms<=0
  const contact = g.last?.hits.some(hit=>hit.amount>0)
  const revealText = contact ? 'Clash!' : g.last?.choices.includes(1) ? 'Both guarded' : 'No moves'
  const key = [g.id,g.round,g.locked,g.reveal,finished,hidden].join('/')
  if (view !== key) {
    const voided = g.result === 'void'
    const win = g.result?.winner === g.i
    const draw = g.result?.winner === -1
    const title = finished ? voided?'Match void':draw?'Draw!':win?'Victory!':'Defeat' : 'Round '+g.round+' / 10'
    const recap = g.last && order.map(i=>`${moves[g.last.choices[i]] || 'Idle'} · ${g.last.hits[i].amount}${g.last.hits[i].crit?' CRIT!':''}`).join(' vs ')
    const animating = g.reveal && !finished
    const roundId = g.id+'/'+g.round
    if (finished && !voided) {
      const levelUp = g.reward?.level>g.players[g.i].level
      sound(win ? levelUp?'level':'win' : draw?'draw':'lose')
    }
    screen(key,`
      <div class="kicker">${g.practice?'Practice · Unranked':'Online · Ranked'}</div>
      <h1 aria-live="polite">${title}</h1>
      <div class="duel">
        ${order.map((i,n)=>{
          const p=g.players[i]
          const hp=animating ? g.last.before?.[i] ?? g.hp[i] : g.hp[i]
          return `<div class="side">
            <div>${flag(p.country)} · Lv ${p.level}</div>
            <strong>${hidden&&n?'Rival':escape(g.practice&&n?practiceName:p.name)}</strong>
            <progress value="${hp}" max="${health(p)}"></progress>
            <div class="hp">${hp} HP</div>
          </div>`
        }).join('')}
      </div>
      <div class="arena-stage">
        ${animating ? order.map((i,n)=>{
          const move = moves[g.last.choices[i]]
          return move ? `<span class="move-reveal" id="reveal${n}" role="img" aria-label="${n?'Opponent':'You'}: ${move}">${moveIcon(move)}</span>` : ''
        }).join('') : ''}
        <canvas id="arena" width="1600" height="800" aria-label="Duel"></canvas>
      </div>
      <p class="recap" role="status">${animating?order.map(i=>moves[g.last.choices[i]] || 'Idle').join(' vs '):recap||'Choose a move in secret.'}</p>
      ${finished?`
        <h2>${g.practice?'Practice · No XP':voided?'No rewards':`+${g.reward.xp} XP · ${g.reward.delta>=0?'+':''}${g.reward.delta} Elo`}</h2>
        <p>${g.result.forfeit?'Forfeit · ':''}${g.reward?.level>g.players[g.i].level?'Level up! Spend your new stat point.':g.practice||voided?'':g.players.some(p=>p.country==='ZZ')?'Neutral duel':g.players[0].country===g.players[1].country?'Domestic duel':draw?'International draw':g.players[g.result.winner].country+' defeated '+g.players[1-g.result.winner].country}</p>
        <div class="row">${button('leave','Lobby')}${button('again','Fight again','primary')}</div>
        ${!g.practice&&!voided?button('report','Report rival','plain'):''}
      `:`
        <div id="count"></div>
        <div class="row moves">${moves.map((m,index)=>`
          <button id="m${index}" class="${g.locked===index?'primary':''}" ${g.locked!=null||g.reveal?'disabled':''}>
            ${moveIcon(m)}
            ${m}<small>beats ${moves[(index+2)%3]}</small>
          </button>`).join('')}</div>
        <div class="row">${button('hide',hidden?'Show artwork':'Hide rival art','plain')}${g.practice?button('leave','Exit practice','plain'):''}</div>
      `}`)
    const canvas = $('#arena')
    const actors = order.map((i,n)=>({
      art:hidden&&n?{head:[],sword:[]}:matchArt[i],
      move:animating?g.last.choices[i]:3,
      badge:animating?$('#reveal'+n):null,
      hit:animating?g.last.hits[1-i]:null,
      lost:finished&&g.result.winner===1-i
    }))
    const onImpact = ()=>{
      if(view!==key) return
      if (contact && lastImpact!==roundId) {
        lastImpact = roundId
        sound('impact',g.last)
      }
      $('.recap').textContent=recap
      document.querySelectorAll('.side').forEach((side,n)=>{
        const bar=side.querySelector('progress')
        const hp=g.hp[order[n]]
        if (hp<bar.value) bar.classList.add('damaged')
        bar.value=hp
        side.querySelector('.hp').textContent=hp+' HP'
      })
    }
    const onParry = ()=>{
      if (view===key && lastParry!==roundId) {
        lastParry=roundId
        sound('block')
      }
    }
    if (animating) {
      if (previewRound!==roundId) {
        previewRound = roundId
        // Allow for polling latency, but don't replay the preview on a late reconnect.
        attackAt = performance.now()+Math.max(0,Math.min(movePreviewMs,g.ms-940))
      }
      battle(canvas,actors.map(actor=>({...actor,move:3,hit:null})))
      $('#count').textContent = 'Reveal'
      setTimeout(()=>{
        if (!canvas.isConnected) return
        if (contact && lastSwing!==roundId) {
          lastSwing = roundId
          sound('swing',g.last)
        }
        $('#count').textContent = contact?'Clash!':'No damage'
        $('.recap').textContent = revealText
        battle(canvas,actors,onImpact,onParry)
      },Math.max(0,attackAt-performance.now()))
    } else battle(canvas,actors)
    if ($('#leave')) bind('leave',()=>send('leave',{game:g.id}))
    if (finished) {
      bind('again',async()=>{
        await send('leave',{game:g.id})
        if (view==='lobby') send(g.practice?'practice':'join')
      })
      if ($('#report')) bind('report',()=>send('report',{game:g.id}))
    } else {
      bind('hide',()=>{hidden=!hidden; duel(g)})
      moves.forEach((_,move)=>bind('m'+move,()=>{
        sound('lock')
        send('move',{move,game:g.id,round:g.round})
      }))
    }
  }
  if (!finished) {
    if (!g.reveal) $('#count').textContent = (g.locked!=null?'Locked in · ':'Choose · ')+Math.min(5,Math.ceil(g.ms/1000))+'s'
    poll = setTimeout(()=>send('state'),Math.min(500,g.ms+40))
  }
}

function receive(data,op) {
  if (data.game) return duel(data.game)
  if (data.waiting!=null) {
    waiting(data.waiting)
    poll = setTimeout(()=>send('state'),750)
    return
  }
  if (op==='report') return toast('Report saved for review.')
  if (op==='rank') return rankings(data)
  player = data.player
  if (data.art) art = data.art
  if (op==='save') {
    art = {head:draft.head,sword:draft.sword,shield:draft.shield}
    clearDraft()
  }
  if (op==='upgrade') return upgrades()
  if (!view) {
    try {draft=JSON.parse(localStorage.getItem('warrior-draft'))} catch {}
    if (draft) return creator()
  }
  if (player) lobby()
  else {
    draft = {page:0,head:[],sword:[],name:''}
    creator()
  }
}

async function send(op,params={}) {
  if (busy) {
    if (busy==='state' && op!=='state') pending ??= [op,params]
    return
  }
  busy = op
  clearTimeout(poll)
  try {
    const res = await fetch(arenaURL,{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','X-Warrior':'1'},
      body:JSON.stringify({op,known,...params}),signal:AbortSignal.timeout(5000)})
    const data = await res.json()
    if (!res.ok) {
      toast(data.error || 'Please retry.')
      if (op==='state' || op==='move') poll=setTimeout(()=>send('state'),2000)
      return
    }
    receive(data,op)
  } catch (error) {
    console.error(error)
    toast('Connection lost. Retrying…')
    if (!view || known || view==='queue' || ['join','practice'].includes(op)) poll=setTimeout(()=>send('state'),1500)
    else toast('Could not save or load. Please retry.')
  } finally {
    busy=null
    if (pending) {
      const action = pending
      pending = null
      send(...action)
    }
  }
}
send('state')
