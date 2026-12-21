import practiceArt from './warrior-teloq.json'

export const colors = ['#24232b','#f24c38','#ff9631','#ffcf32','#40b379','#3681ea','#9057d9','#f576ab']
const inkColor = color => typeof color==='string' ? color : colors[color] || 'black'

function line(ctx, points, color, size) {
  ctx.strokeStyle = color
  ctx.lineWidth = size
  ctx.lineJoin = ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(points[0], points[1])
  if (points.length === 2) ctx.lineTo(points[0]+0.1, points[1])
  for (let i=2; i<points.length; i+=2) ctx.lineTo(points[i], points[i+1])
  ctx.stroke()
}

function paint(canvas, strokes) {
  const ctx = canvas.getContext('2d')
  ctx.setTransform(canvas.width/400,0,0,canvas.height/400,0,0)
  ctx.clearRect(0,0,400,400)
  for (const [color,size,points] of strokes) {
    ctx.globalCompositeOperation = color === -1 ? 'destination-out' : 'source-over'
    if (size===0) {
      // Fill spans use the same 400-unit coordinate system as pen strokes.
      ctx.fillStyle = inkColor(color)
      ctx.beginPath()
      for (let i=0;i<points.length;i+=3) {
        ctx.rect(points[i+1],points[i],points[i+2]-points[i+1],1)
      }
      ctx.fill()
    } else line(ctx, points, inkColor(color), size)
  }
  ctx.globalCompositeOperation = 'source-over'
}

// Sample the visible ink once, without the editor guide. Store the region
// itself so subsequent outline edits or layer swaps can't change its shape.
function fillRegion(slots,hidden,x,y,color) {
  const sample = document.createElement('canvas')
  sample.width = sample.height = 400
  const ctx = sample.getContext('2d')
  slots.forEach(({surface},i)=>{
    if (!hidden[i]) ctx.drawImage(surface,0,0,400,400)
  })
  const {data} = ctx.getImageData(0,0,400,400)
  const start = Math.min(y,399)*400+Math.min(x,399)
  const seed = start*4
  if (data[seed+3]===255 && parseInt(inkColor(color).slice(1),16)===
    (data[seed]<<16 | data[seed+1]<<8 | data[seed+2])) return []
  const pixels = new Uint8Array(400*400)
  const queue = new Uint32Array(pixels.length)
  let end = 0
  function visit(index) {
    if (pixels[index]) return
    const p = index*4
    if (data[seed+3]<100 ? data[p+3]>=100 :
      data[p+3]<100 || Math.abs(data[p]-data[seed])+Math.abs(data[p+1]-data[seed+1])+Math.abs(data[p+2]-data[seed+2])>48) return
    pixels[index] = 1
    queue[end++] = index
  }
  visit(start)
  for (let i=0;i<end;i++) {
    const p = queue[i]
    if (p%400) visit(p-1)
    if (p%400<399) visit(p+1)
    if (p>=400) visit(p-400)
    if (p<159600) visit(p+400)
  }
  const spans = []
  for (let row=0;row<400;row++) {
    for (let col=0;col<400;) {
      if (!pixels[row*400+col]) {col++;continue}
      const left = col++
      while (col<400 && pixels[row*400+col]) col++
      spans.push(row,left,col)
    }
  }
  return spans
}

function guide(canvas) {
  const ctx = canvas.getContext('2d')
  ctx.save()
  ctx.globalCompositeOperation = 'destination-over'
  ctx.globalAlpha = 0.4
  ctx.strokeStyle = colors[0]
  ctx.lineWidth = 7
  if (canvas.id === 'head') {
    ctx.beginPath()
    ctx.arc(200,215,137,0,Math.PI*2)
    ctx.stroke()
  } else if (canvas.id === 'shield') {
    ctx.beginPath()
    ctx.moveTo(200,36)
    ctx.quadraticCurveTo(258,74,340,78)
    ctx.bezierCurveTo(340,224,324,296,200,364)
    ctx.bezierCurveTo(76,296,60,224,60,78)
    ctx.quadraticCurveTo(142,74,200,36)
    ctx.closePath()
    ctx.stroke()
  } else {
    line(ctx,[200,20,233,78,225,294,270,294,270,316,213,316,
      213,378,187,378,187,316,130,316,130,294,175,294,167,78,200,20],colors[0],7)
  }
  ctx.restore()
}

// Legacy drawings are flat stroke lists. The editor always has three slots.
export function editableDrawing(drawing) {
  if (!Array.isArray(drawing)) return drawing
  return {layers:[drawing,[],[]],hidden:[false,false,false]}
}

function composite(canvas,drawing,surfaces) {
  const ctx = canvas.getContext('2d')
  ctx.resetTransform()
  ctx.clearRect(0,0,canvas.width,canvas.height)
  surfaces.forEach((surface,i)=>{
    if (!drawing.hidden[i]) ctx.drawImage(surface,0,0)
  })
}

export function drawingTool(canvas, drawing, initial, change, preview, notify) {
  let color = 0, width = 9, pointer, current, bucket = false
  let pickColor = null
  const slots = drawing.layers.map(strokes=>({
    strokes, history:[], redo:[], surface:layer(strokes,canvas.width)
  }))
  let active = initial
  const count = () => slots.reduce((sum,slot)=>sum+slot.strokes.length,0)
  const refresh = () => {
    const {surface,strokes} = slots[active]
    paint(surface,strokes)
    composite(canvas,drawing,slots.map(slot=>slot.surface))
    preview(canvas)
    canvas.getContext('2d').setTransform(canvas.width/400,0,0,canvas.height/400,0,0)
    guide(canvas)
  }
  const done = () => {
    refresh()
    change(active,slots)
  }
  const append = event => {
    const rect = canvas.getBoundingClientRect()
    const coord = v => Math.max(0,Math.min(400,Math.round(v*400/rect.width)))
    const x = coord(event.clientX-rect.left), y = coord(event.clientY-rect.top)
    if (current.at(-2) !== x || current.at(-1) !== y) current.push(x,y)
  }
  canvas.onpointerdown = e => {
    if (pointer != null || e.button !== 0) return
    if (pickColor) {
      // Read the visible layer stack before the editor guide is added.
      const rect = canvas.getBoundingClientRect()
      const x = Math.floor((e.clientX-rect.left)*canvas.width/rect.width)
      const y = Math.floor((e.clientY-rect.top)*canvas.height/rect.height)
      const sample = document.createElement('canvas')
      sample.width = sample.height = 1
      const ctx = sample.getContext('2d')
      slots.forEach(({surface},i)=>{
        if (!drawing.hidden[i]) ctx.drawImage(surface,x,y,1,1,0,0,1,1)
      })
      const [r,g,b,a] = ctx.getImageData(0,0,1,1).data
      if (!a) return notify('Tap a painted area to pick a color.')
      pickColor('#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join(''))
      return
    }
    if (drawing.hidden[active]) return notify('Show this layer to draw on it.')
    if (count() >= 256) return notify('Stroke limit reached. Undo or clear a layer.')
    const {strokes,history,redo} = slots[active]
    current = []
    append(e)
    if (bucket) {
      const spans = fillRegion(slots,drawing.hidden,...current,color)
      if (!spans.length) return
      const fill = [color,0,spans]
      if (JSON.stringify(drawing).length+JSON.stringify(fill).length+1>262144) return notify('Too much detail to fill. Undo a stroke first.')
      history.push(strokes.slice())
      redo.length = 0
      strokes.push(fill)
      done()
      return
    }
    canvas.setPointerCapture(e.pointerId)
    pointer = e.pointerId
    history.push(strokes.slice())
    redo.length = 0
    strokes.push([color,color === -1 ? 18 : width,current])
    refresh()
  }
  canvas.onpointermove = e => {
    if (e.pointerId !== pointer) return
    for (const point of e.getCoalescedEvents?.() || []) append(point)
    append(e)
    refresh()
  }
  canvas.onlostpointercapture = e => {
    if (pointer !== e.pointerId) return
    pointer = null
    const {strokes,history} = slots[active]
    if (JSON.stringify(drawing).length > 262144) {
      strokes.pop()
      history.pop()
      notify('Drawing too large. Last stroke removed.')
    }
    done()
  }
  function restore(source,target) {
    const {strokes,[source]:from,[target]:to} = slots[active]
    if (pointer != null || !from.length) return
    const next = from.at(-1)
    const layers = drawing.layers.slice()
    layers[active] = next
    if (count()-strokes.length+next.length>256 || JSON.stringify({...drawing,layers}).length>262144) {
      return notify('Free up space on another layer first.')
    }
    to.push(strokes.slice())
    strokes.splice(0,strokes.length,...from.pop())
    done()
  }
  done()
  return {
    eyedropper: callback => { pickColor = callback },
    bucket: value => { bucket = value },
    ink: value => { color = value },
    width: value => { width = value },
    select(i) {
      if (pointer != null) return
      active = i
      done()
    },
    transfer(i,swap) {
      if (pointer != null || i===active) return
      // Move the slot together with its visibility and independent history.
      for (const list of [slots,drawing.layers,drawing.hidden]) {
        if (swap) [list[active],list[i]] = [list[i],list[active]]
        else list.splice(i,0,list.splice(active,1)[0])
      }
      active = i
      done()
    },
    toggle() {
      if (pointer != null) return
      drawing.hidden[active] = !drawing.hidden[active]
      done()
    },
    undo: () => restore('history','redo'),
    redo: () => restore('redo','history'),
    clear() {
      if (pointer != null) return
      const {strokes,history,redo} = slots[active]
      history.push(strokes.slice())
      redo.length = 0
      strokes.length = 0
      done()
    }
  }
}


function layer(drawing,size=600) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  if (Array.isArray(drawing)) paint(canvas,drawing)
  else composite(canvas,drawing,drawing.layers.map(strokes=>layer(strokes,size)))
  return canvas
}

export function thumbnail(drawing) {
  return layer(drawing,144)
}

function layers(art) {
  return {head:layer(art.head), sword:layer(art.sword), shield:art.shield ? layer(art.shield) : null}
}

// The editor supplies the fresh ink before it composites the 40% guide.
export function livePreview(canvas, art, key) {
  const parts = layers(art)
  const actors = [{parts,move:3}]
  const surface = parts[key].getContext('2d')
  surface.resetTransform()
  play(canvas,actors)
  return ink => {
    // Keep guide-free ink for idle frames between strokes.
    surface.clearRect(0,0,600,600)
    surface.drawImage(ink,0,0,600,600)
    render(canvas,actors,1,motion.matches ? 0 : performance.now())
  }
}

function ease(t,from,to) {
  const x = Math.max(0,Math.min(1,(t-from)/(to-from)))
  return x*x*(3-2*x)
}

// Two equal-length bones, bent to the specified side of the root-to-target line.
function joint(x,y,targetX,targetY,length,side) {
  const dx = targetX-x, dy = targetY-y
  const distance = Math.max(0.001,Math.hypot(dx,dy))
  const reach = Math.min(distance,2*length)
  const offset = side*Math.sqrt(length*length-reach*reach/4)
  return [
    x+(dx*reach/2-dy*offset)/distance, y+(dy*reach/2+dx*offset)/distance,
    x+dx*reach/distance, y+dy*reach/distance
  ]
}

const parryAt = 0.30

function pose(ctx, actor, t, flip, solo, time, contact) {
  const {parts,move,hit,lost,interrupted,counter,parried,trade} = actor
  const attack = move===0 || move===2
  const heavy = move===2
  const guard = move===1
  const land = parried ? parryAt : contact
  const release = land-(heavy?0.15:0.12)
  const wind = attack ? ease(t,0,release)-ease(t,release,land) : 0
  const strike = ease(t,release,land)-ease(t,land+0.08,parried?0.6:0.94)
  const block = guard ? ease(t,0.02,0.2)-ease(t,hit?.amount?contact:0.68,hit?.amount?contact+0.14:0.98) : 0
  const stagger = hit?.amount ? ease(t,contact,contact+0.12)-ease(t,contact+0.17,1) : 0
  const force = hit?.crit ? 1.35 : hit?.amount>=30 ? 1.2 : 1
  const push = attack && !interrupted ? strike : 0
  const riposte = counter ? strike : 0
  const recoil = parried ? ease(t,parryAt,0.41)-ease(t,0.41,0.65) : 0
  const follow = attack && !interrupted && !parried ? ease(t,land,land+0.11)-ease(t,land+0.13,0.85) : 0
  const stride = trade ? 58 : heavy ? 162 : 149
  const step = solo ? 0 : stride*push - 22*wind + (counter||hit?.amount?40:0)*block + 115*riposte - 46*stagger*force
  const lean = 39*push - 27*wind - 36*stagger*force + 28*riposte
  const bend = 24*block + (heavy?31:12)*wind + 14*push + 16*follow
  const lift = solo ? 0 : 18*stagger*force + (heavy&&!interrupted ? 30*Math.sin(Math.PI*ease(t,release-0.09,land)) : 0)
  // Absolute time keeps each stance continuous through round changes.
  const clock = time/1000 + (flip ? 1.83 : 0)
  const idle = lost || !time ? 0 : 1-Math.max(push,block,stagger,attack?wind:0)
  const phase = clock*(flip?2.38:2.19)
  const breath = Math.sin(phase)*idle
  const weight = Math.sin(clock*1.24)*idle
  const ready = Math.pow((1+Math.sin(clock*1.04))/2,12)*idle
  const hipX = 162+9*weight+lean*0.35
  const hipY = 301+4*breath+5*ready+bend/2
  const tilt = 0.055+0.06*weight+0.025*breath+lean*0.008
  const neckX = hipX+82*Math.sin(tilt)
  const neckY = hipY-82*Math.cos(tilt)
  const shoulderX = hipX+65*Math.sin(tilt)
  const shoulderY = hipY-65*Math.cos(tilt)
  const wristX = shoulderX+108+5*weight-12*ready+6*push-10*block+20*riposte-17*stagger-24*wind
  const wristY = shoulderY+7+8*idle*Math.sin(phase-0.55)-26*ready-54*block-(heavy?124:38)*wind-42*push+26*stagger+27*follow-58*recoil
  const [elbowX,elbowY,handX,handY] = joint(shoulderX,shoulderY,wristX,wristY,61,1)
  const angle = 0.28+0.08*idle*Math.sin(phase-1.05)-0.19*ready+(heavy?1.24:1.04)*push-(heavy?1.18:0.6)*wind-0.12*block+1.08*riposte+0.55*stagger+0.52*follow-recoil
  const limb = points => line(ctx,points,colors[0],13)
  ctx.save()
  if (flip) {
    ctx.translate(800,0)
    ctx.scale(-1,1)
  }
  ctx.translate(5,31)
  ctx.scale(0.89,0.89)
  ctx.fillStyle = '#28263325'
  ctx.beginPath()
  ctx.ellipse(166+step,368,110-lift,11,0,0,7)
  ctx.fill()
  ctx.translate(step,-lift)
  if (lost) {
    ctx.translate(166,365)
    ctx.rotate(-1.32)
    ctx.scale(0.68,0.68)
    ctx.translate(-166,-365)
    ctx.translate(0,100)
  }
  // Feet stay planted as the pelvis shifts between them.
  for (const side of [-1,1]) {
    const ankle = 164+side*(41+12*push+10*block)
    const footY = 362-(side===1?18*Math.sin(Math.PI*push):lift*0.65)
    limb([hipX,hipY,...joint(hipX,hipY,ankle,footY,46,-side)])
    limb([ankle,footY,ankle+side*20,footY+2])
  }
  limb([hipX,hipY,shoulderX,shoulderY,neckX,neckY])
  const raise = parts.shield ? block*(1-0.55*riposte) : 0
  const fistX = shoulderX+8*breath-12*push+(parts.shield?-57+130*raise:-41+65*block)
  const fistY = shoulderY+60-12*ready-50*wind-(parts.shield?12+77*raise**2:50*block)
  const arm = joint(shoulderX,shoulderY,fistX,fistY,42,1)
  limb([shoulderX,shoulderY,...arm])
  limb([shoulderX,shoulderY,elbowX,elbowY,handX,handY])
  const flutter = clock*4.3
  line(ctx,[neckX,neckY,neckX-57,neckY+10+5*idle*Math.sin(flutter),
    neckX-99,neckY-6-27*push+8*idle*Math.sin(flutter-1.2),
    neckX-138,neckY+6-48*push+13*idle*Math.sin(flutter-2.4)],colors[1],18)
  line(ctx,[neckX-33,neckY-3*weight,neckX+31,neckY+3*weight],colors[1],20)
  ctx.save()
  ctx.translate(handX,handY)
  ctx.rotate(angle)
  if ((push || riposte) && t<land+0.16) {
    ctx.globalAlpha = strike*(1-ease(t,land,land+0.16))
    ctx.strokeStyle = heavy?'#f87536':counter?'#34bb99':'#479bfc'
    ctx.lineWidth = heavy?24:13
    ctx.beginPath()
    ctx.arc(0,0,172,-Math.PI/2-strike*(heavy?1.88:1.25),-Math.PI/2)
    ctx.stroke()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#fffdf6'
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  ctx.drawImage(parts.sword,-131,-224,262,262)
  ctx.restore()
  ctx.save()
  ctx.translate(neckX,neckY)
  ctx.rotate(lean*0.003-stagger*0.18+0.04*idle*Math.sin(phase-0.48)-0.045*weight+0.065*ready)
  ctx.translate(0,-91+2*idle*Math.sin(phase-0.65))
  if (actor.badge) {
    const headX = ctx.getTransform().e / ctx.canvas.width
    actor.badge.style.left = Math.max(7,Math.min(93,headX*100))+'%'
  }
  // Hank faces his opponent. Keep player-drawn lettering readable in PvP.
  if (flip && actor.art != null) ctx.scale(-1,1)
  ctx.drawImage(parts.head,-146,-156,288,288)
  ctx.restore()
  if (parts.shield) {
    ctx.translate(arm[2],arm[3])
    ctx.rotate(-0.12+0.21*raise+0.06*breath-0.24*stagger)
    const size = 158+36*raise
    if (flip) ctx.scale(-1,1)
    ctx.drawImage(parts.shield,-size/2,-size/2,size,size)
  }
  ctx.restore()
}

function impact(ctx,x,y,age,hit) {
  if (age<0 || age>=1) return
  const fade = 1-ease(age,0.45,1)
  const spread = 1-(1-Math.min(1,age*2))**3
  const size = hit?.crit ? 1.4 : hit?.amount>=30 ? 1.2 : 1
  ctx.save()
  ctx.translate(x,y)
  ctx.globalAlpha = fade
  if (age<0.5) {
    ctx.save()
    ctx.scale(size,size)
    ctx.rotate(0.24)
    for (let i=0;i<12;i++) {
      ctx.rotate(Math.PI/6)
      const radius = 4+spread*(i%2?60:85)
      line(ctx,[radius,0,radius+(i%2?45:66)*(1-spread),0],i%2?'#ffcb2c':'#f46532',10*(1-spread))
    }
    ctx.fillStyle = '#fffdf6'
    ctx.beginPath()
    ctx.arc(0,0,29*(1-spread),0,Math.PI*2)
    ctx.fill()
    ctx.restore()
  }
  ctx.font = 'bold 46px Pixel, sans-serif'
  ctx.lineWidth = 9
  ctx.strokeStyle = '#24232b'
  ctx.fillStyle = hit?.crit?'#ffda52':'#fffdf6'
  ctx.textAlign = 'center'
  const label = hit ? (hit.crit?'CRIT! ':'')+'−'+hit.amount : 'CLANK!'
  const rise = -63-60*spread+15*age
  ctx.strokeText(label,0,rise)
  ctx.fillText(label,0,rise)
  ctx.restore()
}

function render(canvas,actors,t,time,contact=0.32) {
  const ctx = canvas.getContext('2d')
  const scale = canvas.height/400
  ctx.setTransform(scale,0,0,scale,0,0)
  ctx.clearRect(0,0,canvas.width/scale,400)
  const solo = actors.length===1
  const parry = actors.findIndex(a=>a.parried)
  const age = (t-contact)/(1-contact)
  const power = actors.some(a=>a.hit?.crit) ? 1.4 : actors.some(a=>a.hit?.amount>=30) ? 1 : 0.6
  ctx.save()
  if (!solo && age>=0 && age<0.35 && actors.some(a=>a.hit?.amount)) {
    const kick = power*(1-age/0.35)**2
    ctx.translate(400+9*kick*Math.cos(age*63),200+6*kick*Math.sin(age*82))
    ctx.scale(1+0.055*kick,1+0.055*kick)
    ctx.translate(-400,-200)
  }
  actors.forEach((actor,i)=>pose(ctx,actor,t,i===1,solo,time,contact))
  ctx.restore()
  if (solo) return
  if (parry>=0) impact(ctx,parry?270:530,196,(t-parryAt)/0.24)
  actors.forEach(({hit,trade},i)=>{
    const x = trade ? 286 : 206
    if (hit?.amount) impact(ctx,i?800-x:x,185,age,hit)
  })
}

const motion = matchMedia('(prefers-reduced-motion: reduce)')
function play(canvas,actors,onImpact,onParry) {
  cancelAnimationFrame(canvas.animation)
  const attacking = actors.some(a=>a.move!==3 || a.hit?.amount)
  const parry = actors.some(a=>a.parried)
  const heavy = actors.some(a=>a.move===2 && !a.interrupted)
  const damaging = actors.some(a=>a.hit?.amount)
  const contact = parry ? 0.56 : heavy ? 0.49 : 0.32
  const pause = actors.some(a=>a.hit?.crit) ? 0.105 : heavy ? 0.085 : 0.055
  const start = performance.now()
  let last = -Infinity
  function frame(time) {
    if (!canvas.isConnected) return
    const elapsed = motion.matches || !attacking ? 1 : Math.min(1,(time-start)/940)
    // Hold the contact pose, then recover before the next server round.
    const t = elapsed<=contact || elapsed===1 || !damaging ? elapsed :
      contact + Math.max(0,elapsed-contact-pause)*(1-contact)/(1-contact-pause)
    if (!motion.matches) canvas.animation = requestAnimationFrame(frame)
    if (t===1 && time-last<32 && !motion.matches && !onImpact) return
    last = time
    if (parry && t>=parryAt && onParry) {
      onParry()
      onParry = null
    }
    if (t>=contact && onImpact) {
      onImpact()
      onImpact = null
    }
    render(canvas,actors,t,motion.matches ? 0 : time,contact)
  }
  frame(start)
}

export function fighter(canvas,art,move=3) {
  play(canvas,[{parts:layers(art),move}])
}

export function battle(canvas,actors,onImpact,onParry) {
  const trade = actors.every(a=>a.hit?.amount)
  play(canvas,actors.map((actor,i)=>({
    ...actor,trade,parts:layers(actor.art ?? practiceArt),
    interrupted:actor.move===2 && actors[1-i].move===0,
    parried:actor.move===0 && actors[1-i].move===1,
    counter:actor.move===1 && actors[1-i].move===0
  })),onImpact,onParry)
}
