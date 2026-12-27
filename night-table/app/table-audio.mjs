// The gesture in the session owns audio activation. Effects are short mono PCM
// clips so a full-table sweep and a single chip both cost one playback node.
import {victoryTier} from '../game/victory.mjs'

export const defaultMix=Object.freeze({master:1,music:.80,voice:.85})
let ctx, master, mixBus, voiceUntil=0, volume=defaultMix.master, pressure=false
let playing=false, music, musicGain, voiceMix=defaultMix.voice, musicMix=defaultMix.music
let actionPCM=null, voicePromise=null, audioEpoch=0
export function loadDealerVoice(){
  if(actionPCM)return Promise.resolve(actionPCM)
  if(!voicePromise){
    voicePromise=import('./dealer-voice.mjs')
      .then(mod=>(actionPCM=mod.actionPCM))
      .catch(()=>{voicePromise=null;return null})
  }
  return voicePromise
}
const samples=new Map(), loading=new Set(), speech=new Set()
const femaleAvatars=new Set([1,3,4,7])
const voiceFor=avatar=>avatar==null||femaleAvatars.has(avatar)?'female':'male'
const clips=new Map(), last=new Map()
const cooldown={deal:.24,fold:.08,check:.17,flip:.055,bet:.085,allin:.1,sweep:.2,win:.6,turn:.24,chatSent:.26,chatReceived:.48,warning:.6,tick:.6,urgent:.6}

// Load from the game origin, independently of the table's network requests.
// A delayed or unavailable recording falls back to the local sound effects.
async function load(name){
  if(!ctx?.decodeAudioData||loading.has(name)||samples.has(name)||globalThis.location?.protocol==='file:')return
  const context=ctx
  loading.add(name)
  try{
    const response=await fetch('/audio/'+name+'.mp3',{signal:AbortSignal.timeout(20000)})
    if(!response.ok)return
    const buffer=await context.decodeAudioData(await response.arrayBuffer())
    if(ctx===context){
      samples.set(name,buffer)
      if(name==='lounge'||name==='allin')updateMusic()
    }
  }catch{ /* Sound files are optional when offline. */ }
  finally{loading.delete(name)}
}
function hushSpeech(){
  for(const node of speech)try{node.stop()}catch{}
  speech.clear()
  voiceUntil=0
}
// The public view stays in 'runout' until chips actually reach the winners.
export function hasLiveAllIn(game){
  return !!game&&game.street!=='done'&&game.log.some(event=>event.allIn)
}
export function setTablePressure(active){
  if(pressure===active)return
  pressure=active
  updateMusic()
}
function mixMusic(t){
  if(!music)return
  const gain=musicGain.gain
  const normal=musicMix*(music.buffer===samples.get('allin') ? .78 : .62)
  gain.cancelScheduledValues(t)
  if(t<voiceUntil){
    gain.setTargetAtTime(musicMix*.19,t,.028)
    gain.setTargetAtTime(normal,voiceUntil,.14)
  }else gain.setTargetAtTime(normal,t,.105)
}
function updateMusic(){
  try{
    const active=playing&&master&&musicMix&&!globalThis.document?.hidden
    if(active){
      load('lounge')
      if(pressure)load('allin')
    }
    // Keep the lounge playing until the second track has actually decoded.
    const next=active&&((pressure&&samples.get('allin'))||samples.get('lounge'))
    if(music&&music.buffer!==next){
      const old=music, oldGain=musicGain
      oldGain.gain.cancelScheduledValues(ctx.currentTime)
      oldGain.gain.setTargetAtTime(0,ctx.currentTime,active ? .085 : .045)
      old.onended=()=>{old.disconnect?.();oldGain.disconnect?.()}
      old.stop(ctx.currentTime+(active ? .48 : .26))
      music=null
    }
    if(!next)return
    if(!music){
      music=ctx.createBufferSource()
      music.buffer=next
      music.loop=true
      musicGain=ctx.createGain()
      musicGain.gain.value=0
      music.connect(musicGain)
      musicGain.connect(mixBus)
      music.start(ctx.currentTime)
    }
    mixMusic(ctx.currentTime)
  }catch{music=null}
}
export function setTablePlaying(active){
  playing=active
  if(active&&ctx&&master&&ctx.state!=='running')ctx.resume?.().catch(()=>{})
  if(!active)hushSpeech()
  updateMusic()
}
export function setTableMix({master:overall,music:background,voice:dealer}){
  setTableVolume(overall)
  if(Number.isFinite(background))musicMix=Math.max(0,Math.min(1,background))
  if(Number.isFinite(dealer))voiceMix=Math.max(0,Math.min(1,dealer))
  if(!voiceMix)hushSpeech()
  updateMusic()
}

export function setTableVolume(value){
  if(!Number.isFinite(value))return
  volume=Math.max(0,Math.min(1,value))
  if(!volume)hushSpeech()
  if(master)master.gain.setTargetAtTime(volume,ctx.currentTime,.012)
}

// Route every source through the same chain. The volume fader goes last so
// turning it down also turns down compressed peaks by the requested amount.
function connectOutput(context){
  const mobile=globalThis.matchMedia?.('(pointer: coarse)')?.matches||
    /Android|iPhone|iPad|iPod|Mobile/i.test(globalThis.navigator?.userAgent||'')
  const output=context.createGain()
  output.gain.value=volume
  const bus=context.createGain()
  bus.gain.value=mobile?2.15:.85
  let tail=bus
  if(context.createDynamicsCompressor){
    const limiter=context.createDynamicsCompressor()
    limiter.threshold.value=mobile?-11:-8
    limiter.knee.value=5
    limiter.ratio.value=9
    limiter.attack.value=.002
    limiter.release.value=.095
    tail.connect(limiter)
    tail=limiter
  }
  if(mobile&&context.createWaveShaper){
    // Ease the rare coincident peaks into a ceiling, leaving quiet sounds linear.
    const ceiling=context.createWaveShaper()
    ceiling.curve=Float32Array.from({length:2049},(_,i)=>{
      const x=i/1024-1, a=Math.abs(x)
      return a<=.75?x:Math.sign(x)*(.75+.18*Math.tanh((a-.75)/.18))
    })
    tail.connect(ceiling)
    tail=ceiling
  }
  tail.connect(output)
  output.connect(context.destination)
  mixBus=bus
  master=output
}

export function unlockTableAudio(){
  try{
    const Audio=globalThis.AudioContext||globalThis.webkitAudioContext
    if(!Audio)return
    if(!ctx||ctx.state==='closed'){
      ctx=new Audio({latencyHint:'interactive'})
      master=mixBus=music=null
      samples.clear()
      clips.clear()
      last.clear()
      voiceUntil=0
    }
    if(!master){
      connectOutput(ctx)
      for(const name of ['chips','chips-large','chips-allin'])load(name)
      updateMusic()
    }
    loadDealerVoice()
    if(ctx.state!=='running')ctx.resume().catch(()=>{})
  }catch{ /* Optional sound must never block play. */ }
}

// Fade all playing clips, including the dealer. On reactivation a fresh bus
// takes over so the old tail cannot come back even on a fast double toggle.
export function muteTableAudio(){
  audioEpoch++
  if(!master)return
  const old=master
  master=mixBus=null
  hushSpeech()
  updateMusic()
  last.clear()
  try{
    old.gain.cancelScheduledValues(ctx.currentTime)
    old.gain.setTargetAtTime(0,ctx.currentTime,.003)
  }catch{ old.gain.value=0 }
}

function play(buffer,time,level,speed=1,after){
  const source=ctx.createBufferSource()
  source.buffer=buffer
  source.playbackRate.value=speed
  const gain=ctx.createGain()
  gain.gain.value=level
  source.connect(gain)
  gain.connect(mixBus)
  source.onended=()=>{after?.(source);source.disconnect?.();gain.disconnect?.()}
  source.start(time)
  return source
}

// Both casts are available from the first action, including local offline games.
function actionClip(word,gender){
  const key=gender+'-'+word
  if(!samples.has(key)){
    const bytes=atob(actionPCM[gender][word])
    const buffer=ctx.createBuffer(1,bytes.length/2,16000)
    const pcm=buffer.getChannelData(0)
    for(let i=0;i<pcm.length;i++){
      const sample=bytes.charCodeAt(i*2)|(bytes.charCodeAt(i*2+1)<<8)
      pcm[i]=((sample<<16)>>16)/32768
    }
    samples.set(key,buffer)
  }
  return samples.get(key)
}
function announce(t,word,actor,gender){
  if(!voiceMix||!actionPCM||!Object.hasOwn(actionPCM[gender]??{},word))return
  const shove=word==='allin'
  if(shove&&!actor&&t<voiceUntil)return
  const clip=actionClip(word,gender)
  // Never accelerate a voice when several seats act in the same poll.
  const at=Math.max(t+.018,voiceUntil)
  if(at-t>2.8)return
  const node=play(clip,at,voiceMix*(shove ? .8 : .63),1,source=>speech.delete(source))
  speech.add(node)
  voiceUntil=at+clip.duration+.035
  mixMusic(t)
  return at
}

export function previewAction(word, gender){
  if(!master||!volume||ctx?.state!=='running'||!voiceMix||!['female','male'].includes(gender))return
  if(!actionPCM){
    const epoch=audioEpoch
    loadDealerVoice().then(clips=>{
      if(epoch===audioEpoch&&master&&volume&&ctx?.state==='running'&&voiceMix&&clips&&Object.hasOwn(clips[gender]??{},word)){
        hushSpeech()
        announce(ctx.currentTime+.005,word,'preview',gender)
      }
    })
    return
  }
  if(!Object.hasOwn(actionPCM[gender],word))return
  hushSpeech()
  announce(ctx.currentTime+.005,word,'preview',gender)
}

const variation=()=>.94+Math.random()*.12
const lengths={deal:.384,flip:.145,fold:.268,check:.27,bet:.315,allin:.599,sweep:.435,turn:.334,chatSent:.14,chatReceived:.265,warning:.39,tick:.13,urgent:.24}
const flourishes=[
  {notes:[392,587.33,784],beat:.075,duration:.58},
  {notes:[392,493.88,587.33,784,987.77],beat:.074,duration:.79},
  {notes:[392,493.88,587.33,784,987.77,1174.66,1568],beat:.082,duration:1.18},
  {notes:[392,493.88,587.33,784,987.77,1174.66,1568,1174.66,1975.53,1568],beat:.09,duration:1.6}
]

// Build each take at most once. Source playback supplies small variations
// between passes without allocating oscillators for individual impacts.
function render(kind,step){
  const music=kind==='win'?flourishes[step-1]:null
  const size=step/8
  const rate=Math.min(ctx.sampleRate,music?24000:44100)
  const buffer=ctx.createBuffer(1,Math.ceil(rate*(music?.duration??lengths[kind])),rate)
  const out=buffer.getChannelData(0)

  // Damped resonance with a short attack and a pitch bend as tension releases.
  function tone(t,hz,level,decay,bend=0,attack=.001){
    const start=Math.round(t*rate), step=2*Math.PI*hz/rate
    const end=Math.min(out.length-start,7*decay*rate)
    const damping=Math.exp(-1/(decay*rate))
    const rise=1/(rate*attack)
    // A damped oscillator avoids per-sample trigonometry on long bell tails.
    if(!bend){
      const a=2*damping*Math.cos(step), b=damping*damping
      let previous=0, sample=Math.sin(step)*level*damping
      for(let i=1;i<end;i++){
        out[start+i]+=sample*Math.min(1,i*rise)
        const next=a*sample-b*previous
        previous=sample
        sample=next
      }
      return
    }
    for(let i=0;i<end;i++,level*=damping)
      out[start+i]+=level*Math.min(1,i*rise)*Math.sin(i*step*(1+bend*i/end))
  }

  // Two low-pass poles isolate a moving band of paper or fabric noise.
  function rub(t,duration,high,low,level,attack){
    const start=Math.round(t*rate), count=Math.round(duration*rate)
    const cut=hz=>1-Math.exp(-2*Math.PI*hz/rate)
    const from=cut(high), slope=(cut(low)-from)/count
    const rise=1/(attack*rate), fall=1/(count-attack*rate)
    let fast=0,slow=0
    for(let i=0;i<count;i++){
      const f=from+i*slope
      fast+=f*(Math.random()*2-1-fast)
      slow+=f*.24*(fast-slow)
      const shape=Math.min(i*rise,(count-i)*fall)
      out[start+i]+=(fast-slow)*level*shape*shape
    }
  }

  function card(t,pitch,strength){
    // The paper first separates from the pack, then bends and skates on felt.
    rub(t,.029,6500*pitch,3200,.37*strength,.002)
    tone(t,880*pitch,.052*strength,.005,-.24)
    rub(t+.006,.119,4100*pitch,580,.43*strength,.024)
    tone(t+.071,398*pitch,.116*strength,.011,-.26)
    rub(t+.068,.043,1700,440,.32*strength,.003)
  }

  function knock(t,pitch,strength){
    rub(t,.018,3600,920,.31*strength,.0008)
    rub(t,.046,1250,380,.28*strength,.0011)
    tone(t,252*pitch,.19*strength,.018,-.092)
    tone(t,583*pitch,.101*strength,.009,-.035)
    tone(t,1360*pitch,.046*strength,.005)
    tone(t+.003,116*pitch,.069*strength,.019,-.07)
  }

  function impact(t,strength){
    const pitch=.84+Math.random()*.3, hardness=.74+Math.random()*.51
    // Clay body, rim and the two brief, dissonant upper partials.
    rub(t,.006,7900,2200,.68*strength*hardness,.00022)
    tone(t,372*pitch,.19*strength,.0075,-.08,.00045)
    tone(t,1160*pitch,.19*strength,.0031,0,.00032)
    tone(t,2050*pitch,.32*strength,.0028,0,.00019)
    tone(t,3410*pitch,.29*strength*hardness,.0022,0,.0002)
    tone(t,5310*pitch,.14*strength*hardness,.0018,0,.00015)
  }

  // A soft attack and a quiet, non-integer overtone distinguish the musical
  // cues from the harder chip transients, especially on small phone speakers.
  function chime(t,hz,strength,decay){
    tone(t,hz,strength,decay,0,.004)
    tone(t+.001,hz*2.012,strength*.31,decay*.51,0,.002)
    tone(t,hz*3.47,strength*.103,decay*.24,0,.001)
  }

  switch(kind){
    case 'warning':
      chime(0,784,.62,.038)
      chime(.14,1174,.7,.038)
      break
    case 'tick':
      tone(0,850,.57,.017,0,.002)
      tone(.002,1700,.26,.009)
      break
    case 'urgent':
      chime(0,1174,.57,.017)
      chime(.09,1397,.51,.017)
      break
    case 'deal':
      for(const [dt,strength] of [[0,.95],[.073,.77],[.151,.88],[.234,1]])
        card(dt,variation(),strength)
      break
    case 'flip':
      rub(0,.071,1250,5900,.42,.035)
      tone(.044,954,.086,.006,-.18)
      rub(.057,.06,4200,580,.32,.003)
      tone(.058,478,.175,.012,-.28)
      break
    case 'fold':
      rub(0,.237,1920,400,.43,.053)
      rub(.048,.183,3540,530,.24,.024)
      tone(.136,229,.032,.016,-.2)
      break
    case 'check':
      knock(0,variation(),1)
      knock(.117*variation(),1.07*variation(),.77)
      break
    case 'bet':
    case 'allin': {
      const all=kind==='allin'
      const slide=(all ? .124:.046)+size*.085
      const settle=(all ? .128:.081)+size*.07
      const count=(all?3:1)+Math.round(size*4)
      rub(0,slide,1600,2450,.22,slide*.49)
      for(let i=0;i<count;i++){
        const time=slide*(i+Math.random()*.65)/count
        impact(time,.46+.23*Math.random())
        if(i%2===0)impact(time+.003+.005*Math.random(),.3)
      }
      impact(slide,1)
      impact(slide+.005+.007*Math.random(),.6)
      for(let i=0;i<count;i++){
        const u=(i+.2+Math.random()*.8)/count
        impact(slide+.014+settle*u,.69-.46*u)
      }
      if(all){
        tone(slide,146.83,.26,.05,-.19,.004)
        chime(slide+.009,293.66,.12,.048)
        chime(slide+.054,440,.085,.045)
      }
      break
    }
    case 'sweep':
      // Three converging trails with a final low table contact.
      rub(0,.35,750,2350,.4,.17)
      for(const dt of [0,.035,.086]){
        for(const [time,strength] of [[0,.42],[.092,.56],[.154,.78],[.215,.56],[.267,.31]])
          impact(dt+time*variation(),strength)
      }
      tone(.268,212,.17,.02,-.05)
      break
    case 'turn':
      chime(0,659.25,.64,.032)
      chime(.075,880,.54,.036)
      break
    case 'chatSent':
      // A short rising pop for a committed message, distinct from an action cue.
      tone(0,490,.62,.018,.68,.004)
      tone(.002,980,.16,.012,.45,.003)
      break
    case 'chatReceived':
      chime(0,1174.66,.46,.019)
      chime(.062,880,.61,.028)
      break
    case 'win': {
      const {notes,beat}=music
      const end=(notes.length-1)*beat
      for(const [i,hz] of notes.entries()){
        const final=i===notes.length-1
        chime(i*beat,hz,final ? .94:.84-i*.035,.038+step*.01+(final ? .026:0))
      }
      tone(0,196,.35,.041+.016*step,0,.012)
      if(step>=3){
        chime(end,784,.52,.095)
        tone(end,392,.44,.088,0,.018)
      }
      if(step===4){
        // A soft rising wash resolves into a bright G-major chord.
        rub(.08,end,850,4300,.14,end*.85)
        chime(end,987.77,.31,.105)
        chime(end+.053,1174.66,.44,.097)
        tone(end,196,.49,.106,0,.016)
      }
      break
    }
  }
  let peak=.001
  for(let i=0;i<out.length;i++)peak=Math.max(peak,Math.abs(out[i]))
  for(let i=0;i<out.length;i++)out[i]/=peak
  return buffer
}

const levels={deal:.19,flip:.15,fold:.14,check:.25,sweep:.17,turn:.095,chatSent:.09,chatReceived:.082,warning:.28,tick:.19,urgent:.29}
export function playTableSound(kind,amount=0,bb=20,word=kind==='allin'?'allin':null,actor=null,avatar){
  try{
    if(!master||!volume||ctx?.state!=='running'||globalThis.document?.hidden||!Object.hasOwn(cooldown,kind))return
    const now=ctx.currentTime
    let spokenAt
    if(word&&(now!==last.get(kind)||actor!==last.get(kind+'Actor'))){
      spokenAt=announce(now+.005,word,actor,voiceFor(avatar))
      last.set(kind+'Actor',actor)
    }
    if(now-(last.get(kind)??-1)<cooldown[kind])return
    last.set(kind,now)
    const all=kind==='allin', wager=all||kind==='bet'
    const blinds=Number.isFinite(amount)&&amount>0?amount/(Number.isFinite(bb)&&bb>0?bb:20):(all?20:1)
    const size=wager?Math.min(1,Math.log1p(blinds)/Math.log(101)):0
    const step=kind==='win'?victoryTier(amount,bb)||1:Math.round(size*8)
    const sound=all?'chips-allin':kind==='sweep'||kind==='bet'&&blinds>=6?'chips-large':kind==='bet'?'chips':null
    // Land the chips after the accented vowel without delaying the bet.
    const afterCall=all&&spokenAt!=null
    const impact=afterCall?Math.min(now+.9,spokenAt+(voiceFor(avatar)==='male' ? .56 : .78)):now+.006
    const recorded=samples.get(sound)
    if(recorded){
      const gain=all ? .77 : kind==='sweep' ? .36 : .45+.26*size
      play(recorded,impact,gain*(afterCall ? .58 : now<voiceUntil ? .75 : 1),variation())
      return
    }
    const key=kind+step
    if(!clips.has(key))clips.set(key,render(kind,step))
    const t=ctx.currentTime+.005
    const level=wager?(all ? .23:.175)+.096*size:kind==='win' ? .1+.026*step:levels[kind]
    const speed=kind==='win'||kind==='turn'||kind==='chatSent'||kind==='chatReceived'||kind==='warning'||kind==='tick'||kind==='urgent'?1:variation()
    // Leave room for the dealer, even if two players shove back to back.
    play(clips.get(key),afterCall?impact:t,level*(t<voiceUntil ? .68 : 1),speed)
  }catch{ /* Never interrupt a turn for a browser audio error. */ }
}
