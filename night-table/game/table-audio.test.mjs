import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {turnCue} from './turn-clock.mjs'
import {setImmediate as nextTurn} from 'node:timers/promises'
import {defaultMix,loadDealerVoice,muteTableAudio,playTableSound,previewAction,setTableMix,setTablePlaying,setTableVolume,unlockTableAudio,hasLiveAllIn,setTablePressure} from '../app/table-audio.mjs'

function table(t,rate=48000,decode){
  const events=[], gains=[], disconnects=[]
  const param=()=>({value:0,targets:[],setTargetAtTime(value,time){this.value=value;this.targets.push({value,time})},cancelScheduledValues(){}})
  const audio=globalThis.AudioContext,doc=globalThis.document
  globalThis.document={hidden:false}
  globalThis.AudioContext=class {
    constructor(){
      globalThis.AudioContext.active=this
      this.currentTime=0
      this.state='running'
      this.destination={}
      this.sampleRate=rate
      this.decodeAudioData=decode
      this.resumeCount=0
    }
    resume(){this.resumeCount++;this.state='running';return Promise.resolve()}
    createBuffer(channels,length,sampleRate){
      assert.equal(channels,1)
      const samples=new Float32Array(length)
      return {duration:length/sampleRate,sampleRate,getChannelData:()=>samples}
    }
    createBufferSource(){
      const src={playbackRate:param(),connect(gain){this.gain=gain},disconnect(){disconnects.push(this)},stop(time=0){this.stoppedAt=time;this.onended?.()},
        start(time){events.push({time,buffer:this.buffer,level:this.gain.gain.value,speed:this.playbackRate.value,source:this})}}
      return src
    }
    createGain(){
      const gain=param()
      gains.push(gain)
      return {gain,connect(next){this.next=next},disconnect(){disconnects.push(this)}}
    }
    createDynamicsCompressor(){
      return {threshold:param(),knee:param(),ratio:param(),attack:param(),release:param(),connect(next){this.next=next}}
    }
    createWaveShaper(){return {connect(next){this.next=next}}}
  }
  unlockTableAudio()
  const context=globalThis.AudioContext.active
  t.after(()=>{
    muteTableAudio()
    setTablePlaying(false)
    setTablePressure(false)
    setTableMix(defaultMix)
    context.state='closed'
    if(audio===undefined)delete globalThis.AudioContext
    else globalThis.AudioContext=audio
    if(doc===undefined)delete globalThis.document
    else globalThis.document=doc
  })
  return {events,gains,context,disconnects}
}

// Only mock browser I/O and decoding. Pass the bytes of the shipped clips
// through the asynchronous loader so missing assets cannot pass as fallbacks.
async function recordedTable(t){
  const urls=[], files=new WeakMap()
  t.mock.method(globalThis,'fetch',async url=>{
    urls.push(url)
    const bytes=readFileSync(new URL('../public'+url,import.meta.url))
    const data=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length)
    files.set(data,url)
    return {ok:true,arrayBuffer:async()=>data}
  })
  const mock=table(t,48000,async data=>{
    if(data.byteLength<1024||Buffer.from(data,0,3).toString()!=='ID3')throw Error('Missing MP3 header')
    return {url:files.get(data),duration:.5,sampleRate:48000}
  })
  await Promise.all([nextTurn(),loadDealerVoice()])
  return {...mock,urls}
}

test('chip cues play immediately before the lazy voice chunk finishes loading',async t=>{
  const {events,context}=table(t)
  playTableSound('allin',2000,20,'allin','p1',0)
  assert.equal(events.length,1)
  assert.notEqual(events[0].buffer.sampleRate,16000)
  await loadDealerVoice()
  context.currentTime+=1
  previewAction('allin','female')
  assert.equal(events.length,2)
  assert.equal(events[1].buffer.sampleRate,16000)
})

test('mobile music, speech, chips and synthesized cues share the boost, peak guard and master fader',async t=>{
  const original=globalThis.matchMedia
  globalThis.matchMedia=q=>({matches:q==='(pointer: coarse)'})
  t.after(()=>{if(original)globalThis.matchMedia=original;else delete globalThis.matchMedia})
  const {events,context}=await recordedTable(t)
  setTablePlaying(true)
  await nextTurn()
  playTableSound('bet',40,20,'call','seat',1)
  playTableSound('tick')
  assert.equal(events.length,4)
  const bus=events[0].source.gain.next
  assert.ok(events.every(e=>e.source.gain.next===bus))
  assert.ok(bus.gain.value>=2*.85)
  const limiter=bus.next, ceiling=limiter.next, fader=ceiling.next
  assert.ok(limiter.ratio.value>1)
  assert.equal(fader.next,context.destination)
  assert.equal(fader.gain.value,1)
  assert.equal(ceiling.curve[1024],0)
  assert.ok(ceiling.curve.every((v,i,c)=>Math.abs(v)<.93&&(!i||v>=c[i-1])))
  setTableMix({master:.35})
  assert.equal(fader.gain.value,.35)
  setTableMix({master:0})
  assert.equal(fader.gain.value,0)
  previewAction('check','male')
  playTableSound('turn')
  assert.equal(events.length,4)
  setTableMix({master:1})
  playTableSound('turn')
  assert.equal(events.length,5)
  assert.equal(events.at(-1).source.gain.next,bus)
})

test('the desktop mix starts at its previous gain and mute does not stack output stages',t=>{
  const {events,context}=table(t)
  playTableSound('deal')
  const bus=events[0].source.gain.next
  assert.equal(bus.gain.value,.85)
  const fader=bus.next.next
  assert.equal(fader.next,context.destination)
  setTableMix({master:.6})
  muteTableAudio()
  unlockTableAudio()
  playTableSound('deal')
  assert.equal(fader.gain.value,0)
  assert.equal(events[1].source.gain.next.next.next.gain.value,.6)
})

test('each action plays one recorded word, and wagers play the corresponding real chip sample',async t=>{
  const {events,context,urls}=await recordedTable(t)
  const steps=[
    ['check','check',0,null],
    ['fold','fold',0,null],
    ['call','bet',20,'chips'],
    ['bet','bet',119,'chips'],
    ['raise','bet',120,'chips-large'],
    ['allin','allin',80,'chips-allin']
  ]
  const levels=[]
  for(const [word,kind,paid,chip] of steps){
    const index=events.length
    playTableSound(kind,paid,20,word)
    const cue=events.slice(index)
    assert.equal(cue.length,2,word)
    const speech=cue.find(e=>e.buffer.sampleRate===16000)
    assert.ok(speech?.level>0,word)
    const effect=cue.find(e=>e!==speech)
    assert.equal(effect.buffer.url,chip?'/audio/'+chip+'.mp3':undefined)
    if(chip)levels.push(effect.level)
    context.currentTime++
  }
  assert.ok(levels.every((level,i)=>level>(levels[i-1]??0)))
  playTableSound('sweep')
  assert.equal(events.at(-1).buffer.url,'/audio/chips-large.mp3')
  assert.equal(urls.length,3)
  assert.equal(new Set(urls).size,3)
  assert.ok(!urls.includes('/audio/say-allin.mp3'))
})

test('all six offline actions use the actor portrait even after switching preview or restoring legacy settings',async t=>{
  const {events,context}=table(t)
  await loadDealerVoice()
  const voices=new Set()
  for(const word of ['check','call','bet','raise','fold','allin']){
    const clips={}
    for(const gender of ['female','male']){
      previewAction(word,gender)
      const clip=events.at(-1).buffer
      clips[gender]=clip
      assert.ok(clip.duration>.3&&clip.duration<1.25)
      const pcm=clip.getChannelData(0)
      assert.ok(pcm.some(v=>Math.abs(v)>.45))
      assert.ok(pcm.every(v=>Math.abs(v)<.98))
      voices.add(Buffer.from(pcm.buffer).toString('base64'))
      context.currentTime+=2
    }
    for(const [avatar,gender] of ['male','female','male','female','female','male','male','female','male'].entries()){
      setTableMix({allIn:gender==='male'?'female':'male'})
      const kind=['call','raise'].includes(word)?'bet':word
      playTableSound(kind,20,20,word,'p'+avatar,avatar)
      assert.equal(events.at(-2).buffer,clips[gender])
      assert.equal(events.at(-2).speed,1)
      context.currentTime+=2
    }
  }
  assert.equal(voices.size,12)
})

test('full phrase previews and real shoves use the same local voice, natural speed and delayed clatter',async t=>{
  const {events,context}=await recordedTable(t)
  let previous
  for(const id of ['female','male']){
    const avatar=id==='female'?1:0
    previewAction('allin',id)
    const preview=events.at(-1)
    assert.notEqual(preview.buffer,previous)
    assert.ok(preview.buffer.duration>.5&&preview.buffer.duration<1.25)
    const pcm=preview.buffer.getChannelData(0)
    assert.ok(pcm.some(v=>Math.abs(v)>.5))
    previous=preview.buffer
    context.currentTime++
    playTableSound('allin',2000,20,'allin','p1',avatar)
    const [word,chips]=events.slice(-2)
    assert.equal(word.buffer,preview.buffer)
    assert.equal(chips.buffer.url,'/audio/chips-allin.mp3')
    assert.ok(chips.time-word.time>=.3&&chips.time-word.time<word.buffer.duration)
    if(id==='female'){
      const lastSyllable=pcm.findLastIndex(v=>Math.abs(v)>.05)/word.buffer.sampleRate
      assert.ok(chips.time-word.time>=lastSyllable,'chips must leave the entire second word audible')
    }
    context.currentTime+=.12
    playTableSound('allin',2000,20,'allin','p2',1-avatar)
    const second=events.at(-2)
    assert.notEqual(second.buffer,word.buffer)
    assert.equal(second.speed,1)
    assert.ok(second.time>=word.time+word.buffer.duration)
    context.currentTime+=2
  }
  setTableMix({voice:0})
  const n=events.length
  previewAction('allin','female')
  playTableSound('allin',2000,20,'allin','p1')
  assert.equal(events.length,n+1)
  assert.ok(events.at(-1).time<context.currentTime+.02)
})

test('two different players who fold in one update each get one turn in the voice queue',async t=>{
  const {events}=await recordedTable(t)
  for(const id of ['a','b','b'])playTableSound('fold',0,20,'fold',id)
  const calls=events.filter(e=>e.buffer.sampleRate===16000)
  assert.equal(calls.length,2)
  assert.ok(calls[1].time>calls[0].time)
})

test('table music loops once, ducks for queued speech, and respects voice, music and master mute',async t=>{
  const {events,context,gains,urls}=await recordedTable(t)
  const songs=()=>events.filter(e=>e.buffer.url==='/audio/lounge.mp3')
  const calls=()=>events.filter(e=>e.buffer.sampleRate===16000)
  assert.equal(events.length,0)
  setTablePlaying(true)
  await nextTurn()
  setTablePlaying(true)
  assert.equal(songs().length,1)
  const song=songs()[0].source
  assert.equal(song.loop,true)
  const volume=song.gain.gain
  const normal=volume.value
  assert.equal(normal,.8*.62)
  playTableSound('check',0,20,'check')
  context.currentTime=.1
  playTableSound('fold',0,20,'fold')
  const [first,second]=calls()
  assert.ok(second.time>=first.time+first.buffer.duration/first.speed)
  const [low,restore]=volume.targets.slice(-2)
  assert.ok(low.value<normal&&low.time<second.time)
  assert.ok(restore.time>=second.time+second.buffer.duration/second.speed)
  assert.equal(restore.value,normal)
  setTableMix({voice:0})
  assert.ok(calls().every(e=>e.source.stoppedAt!==undefined))
  context.currentTime=1
  playTableSound('allin',1000)
  assert.equal(calls().length,2)
  assert.equal(events.at(-1).buffer.url,'/audio/chips-allin.mp3')
  setTableMix({music:0})
  assert.equal(volume.value,0)
  assert.ok(song.stoppedAt>=context.currentTime)
  setTableMix({music:.5,voice:.6})
  assert.equal(songs().length,2)
  playTableSound('check',0,20,'check')
  assert.equal(calls().length,3)
  muteTableAudio()
  assert.equal(gains[0].value,0)
  assert.ok(calls().at(-1).source.stoppedAt!==undefined)
  assert.ok(songs().at(-1).source.stoppedAt!==undefined)
  const n=events.length
  playTableSound('fold',0,20,'fold')
  assert.equal(events.length,n)
  unlockTableAudio()
  assert.equal(songs().length,3)
  assert.equal(urls.filter(url=>url==='/audio/lounge.mp3').length,1)
  setTablePlaying(false)
  assert.ok(songs().at(-1).source.stoppedAt!==undefined)
})

test('all-in music follows the visible hand through runout, crossfades once and ducks under speech',async t=>{
  const {events,context,urls}=await recordedTable(t)
  const songs=()=>events.filter(e=>e.source.loop)
  const update=(street,...log)=>setTablePressure(hasLiveAllIn({street,log}))
  const shove={kind:'raise',allIn:true}
  assert.equal(hasLiveAllIn(null),false)
  setTablePlaying(true)
  await nextTurn()
  update('flop',{kind:'raise'})
  assert.ok(!urls.includes('/audio/allin.mp3'))
  previewAction('allin','male')
  assert.equal(songs().length,1)
  assert.equal(songs()[0].buffer.url,'/audio/lounge.mp3')
  update('flop',shove)
  update('runout',shove,{kind:'call',allIn:true})
  await nextTurn()
  const [,battle]=songs()
  assert.equal(songs().length,2)
  assert.equal(battle.buffer.url,'/audio/allin.mp3')
  const [low,high]=battle.source.gain.gain.targets
  assert.ok(low.value<high.value&&high.time>events[1].time+events[1].buffer.duration)
  assert.ok(songs()[0].source.stoppedAt>battle.time)
  context.currentTime=3
  setTableMix({music:0})
  assert.equal(battle.source.gain.gain.value,0)
  setTableMix({music:.3})
  assert.equal(songs().at(-1).buffer,battle.buffer)
  update('done',shove)
  update('preflop')
  assert.equal(songs().length,4)
  assert.equal(songs().at(-1).buffer.url,'/audio/lounge.mp3')
  assert.equal(urls.filter(u=>u==='/audio/allin.mp3').length,1)
})

test('only the last six seconds alert, with a stronger double chime for the final three',t=>{
  const {events,context}=table(t)
  assert.equal(turnCue(0),null)
  for(let seconds=18;seconds>0;seconds--){
    const kind=turnCue(seconds)
    if(seconds>6){assert.equal(kind,null);continue}
    playTableSound(kind)
    context.currentTime+=.25
    playTableSound(kind)
    context.currentTime+=.75
  }
  assert.equal(events.length,6)
  const alert=events[0],tick=events[1],urgent=events[3]
  assert.ok(alert.level>tick.level&&alert.buffer.duration>.3)
  assert.ok(events.slice(1,3).every(e=>e.buffer===tick.buffer))
  assert.ok(events.slice(3).every(e=>e.buffer===urgent.buffer))
  assert.ok(urgent.level>tick.level&&urgent.buffer.duration>tick.buffer.duration)
  const tail=({buffer})=>buffer.getChannelData(0).slice(.09*buffer.sampleRate)
  assert.ok(tail(urgent).some(v=>Math.abs(v)>.25))
  assert.ok(tail(alert).some(v=>Math.abs(v)>.25))
  assert.ok(tail(tick).every(v=>Math.abs(v)<.03))
  document.hidden=true
  playTableSound('urgent')
  document.hidden=false
  muteTableAudio()
  playTableSound('tick')
  assert.equal(events.length,6)
})

test('paper, impact and musical cues each use a single bounded clip',t=>{
  const {events,context}=table(t)
  const kinds=['deal','fold','flip','check','bet','sweep','turn','win']
  for(const kind of kinds)playTableSound(kind)
  assert.equal(events.length,kinds.length)
  for(const {buffer,level,speed} of events){
    assert.ok(level>0&&level<.5)
    assert.ok(buffer.duration/speed<1)
    const pcm=buffer.getChannelData(0)
    assert.ok(pcm.every(v=>Number.isFinite(v)&&Math.abs(v)<=1))
    assert.ok(pcm.some(v=>Math.abs(v)>.99))
  }
  const knock=events[3].buffer,taps=knock.getChannelData(0)
  const peak=(a,b)=>Math.max(...taps.slice(a*knock.sampleRate,b*knock.sampleRate).map(Math.abs))
  assert.ok(peak(0,.04)>.45&&peak(.105,.16)>.4)
  assert.ok(peak(.085,.105)<.06)
  context.currentTime=1
  playTableSound('sweep')
  assert.equal(events.at(-1).buffer,events[5].buffer)
})

test('larger bets raise the level and extend the clatter relative to the blind',t=>{
  const {events,context}=table(t,32000)
  playTableSound('bet',20,20)
  context.currentTime+=.2
  playTableSound('bet',2000,20)
  context.currentTime+=.2
  playTableSound('bet',100,100)
  const [small,big,same]=events
  assert.equal(small.buffer,same.buffer)
  assert.ok(big.level>small.level)
  const end=event=>event.buffer.getChannelData(0).findLastIndex(v=>Math.abs(v)>.02)
  assert.ok(end(big)>end(small)+.08*32000)
})

test('net win tiers play progressively fuller single clips and reuse the same tier across limits',t=>{
  const {events,context}=table(t)
  for(const net of [20,100,400,1200]){
    playTableSound('win',net,20)
    context.currentTime+=2
  }
  assert.equal(events.length,4)
  for(const [i,event] of events.entries()){
    const {buffer,level}=event
    assert.ok(buffer.duration>(events[i-1]?.buffer.duration??0))
    assert.ok(level>(events[i-1]?.level??0))
    assert.ok(level<.3&&buffer.duration<2)
    const samples=buffer.getChannelData(0)
    assert.ok(samples.every(v=>Number.isFinite(v)&&Math.abs(v)<=1))
    assert.ok(samples.some(v=>Math.abs(v)>.99))
    assert.ok(Math.abs(samples.at(-1))<.01)
  }
  playTableSound('win',6000,100)
  assert.equal(events.at(-1).buffer,events[3].buffer)
})

test('back-to-back all-ins preserve chip sounds without speaking over the call',async t=>{
  const {events,context}=table(t)
  await loadDealerVoice()
  playTableSound('allin',2000)
  playTableSound('allin',2000)
  context.currentTime+=.23
  playTableSound('allin',2000)
  assert.equal(events.length,3)
  const voice=events.filter(x=>x.buffer.sampleRate===16000)
  assert.equal(voice.length,1)
  assert.ok(voice[0].buffer.duration>.5)
  context.currentTime+=.8
  playTableSound('allin',2000)
  assert.equal(events.length,5)
})

test('hidden tabs, mute and volume changes suppress unwanted audio',t=>{
  const {events,context,gains}=table(t)
  document.hidden=true
  playTableSound('deal')
  document.hidden=false
  context.state='suspended'
  playTableSound('flip')
  context.state='running'
  setTableVolume(-1)
  playTableSound('turn')
  assert.equal(gains[0].value,0)
  setTableVolume(.5)
  assert.equal(gains[0].value,.5)
  playTableSound('check')
  muteTableAudio()
  assert.equal(gains[0].value,0)
  playTableSound('win')
  assert.equal(events.length,1)
  unlockTableAudio()
  playTableSound('check')
  assert.equal(events.length,2)
  assert.equal(gains[0].value,0)
})

test('ended clips disconnect nodes cleanly and interrupted mobile contexts resume when play returns',t=>{
  const {events,context,disconnects}=table(t)
  playTableSound('deal')
  const source=events[0].source
  source.onended()
  assert.ok(disconnects.includes(source))
  assert.ok(disconnects.length>=2)
  context.state='interrupted'
  setTablePlaying(true)
  assert.equal(context.resumeCount,1)
  assert.equal(context.state,'running')
})
