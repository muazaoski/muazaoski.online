import samples from './warrior-sfx.mp3'

const Audio = window.AudioContext || window.webkitAudioContext
const button = document.querySelector('#sound')
// Start and duration in seconds within the bundled sample bank.
const clips = {
  lock:[0.1,0.0867], ready:[0.2667,0.6467],
  slash:[0.9934,0.4405], heavy:[1.5139,0.6384], guard:[2.2324,0.3053],
  block:[2.6176,0.72], clash:[3.4176,0.27],
  hit:[3.7676,0.45], hit2:[4.2976,0.4], slam:[4.7776,0.68], crit:[5.5376,0.4545],
  win:[6.0722,1.2232], level:[7.3753,1.5785], lose:[9.0339,1.0024], draw:[10.1163,0.84]
}
let audio, output, bank, muted = false, alternate = false
try { muted = localStorage.getItem('warrior-muted') === '1' } catch {}

function updateButton() {
  button.setAttribute('aria-pressed',String(!muted))
  button.title = muted ? 'Enable sound effects' : 'Mute sound effects'
}

function preload() {
  if (!Audio || bank) return
  bank = fetch(samples).then(async res=>{
    if (!res.ok) throw new Error('Sound bank unavailable')
    const bytes = await res.arrayBuffer()
    audio ??= new Audio()
    return audio.decodeAudioData(bytes)
  }).catch(()=>{
    bank = null
    return null
  })
}

function unlock() {
  if (!Audio || muted) return
  audio ??= new Audio()
  if (audio.state !== 'running') audio.resume().catch(()=>{})
  if (!output) {
    output = audio.createGain()
    output.gain.value = 0.78
    output.connect(audio.destination)
  }
  preload()
}

if (!Audio) button.hidden = true
updateButton()
if (!muted) preload()
document.addEventListener('click',event=>{
  if (event.target.closest('button') !== button) unlock()
},true)
button.onclick = ()=>{
  muted = !muted
  try { localStorage.setItem('warrior-muted',muted?'1':'0') } catch {}
  updateButton()
  if (muted) {
    output?.disconnect()
    output = null
  } else {
    unlock()
    sound('lock')
  }
}

export async function sound(cue, round) {
  if (!output || muted || document.hidden) return
  const target = output
  const requested = performance.now()
  const buffer = await bank
  if (!buffer || target!==output || document.hidden || performance.now()-requested>350) return

  function play(name, volume=1, delay=0, rate=1) {
    const [offset,length] = clips[name]
    const source = audio.createBufferSource()
    const gain = audio.createGain()
    source.buffer = buffer
    source.playbackRate.value = rate
    gain.gain.value = volume
    source.connect(gain).connect(output)
    source.start(audio.currentTime+delay,offset,length)
  }

  if (cue==='swing') {
    const moves = round?.choices || [0]
    if (moves.includes(1)) play('guard',0.65)
    if (moves.includes(0)) play('slash',0.85,0.08)
    else if (moves.includes(2)) play('heavy',1,0.2)
  } else if (cue==='impact') {
    const {choices,hits} = round
    if (!hits.some(hit=>hit.amount)) return
    const clash = choices[0]===choices[1]
    if (clash) play('clash')
    const heavy = hits.some((hit,i)=>hit.amount && choices[i]===2)
    alternate = !alternate
    play(heavy?'slam':alternate?'hit':'hit2',clash?0.55:1,0,alternate?1:0.96)
    if (hits.some(hit=>hit.crit)) play('crit',0.68,0.035)
  } else if (clips[cue]) play(cue)
}
