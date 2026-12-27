import test from 'node:test'
import assert from 'node:assert/strict'
import {address,arrivals,bubbleSlot,quickFaces,faces,phrases} from '../app/chat.mjs'
import {playTableSound,unlockTableAudio,muteTableAudio} from '../app/table-audio.mjs'
import {places} from '../app/places.mjs'

test('an outgoing reaction cannot mark previous incoming messages as read',()=>{
  const log=[{id:101,from:'A'},{id:102,from:'B'},{id:103,from:'A'},{id:104,from:'me'}]
  assert.deepEqual(arrivals(log,'me',101),{incoming:2,sent:true})
  assert.deepEqual(arrivals(log,'me',104),{incoming:0,sent:false})
  assert.deepEqual(arrivals(log,'A',102),{incoming:1,sent:true})
})

test('quick chat supports long model names without breaking an emoji or exceeding the room limit',()=>{
  assert.equal(new Set(faces).size,faces.length)
  assert.ok(quickFaces.length>=6&&quickFaces.every(f=>faces.includes(f)))
  assert.equal(address('这手漂亮','小虎'),'@小虎 这手漂亮')
  for(const text of phrases){
    assert.equal(address(text,''),text)
    const named=address(text,'🐱'.repeat(62)+'·3')
    assert.ok(named.includes('…·3 ')&&named.isWellFormed()&&Array.from(named).length<=80)
  }
})

test('every seat can place a cue on screen while keeping cards and the action strip clear',()=>{
  for(const [width,height,mobile] of [[390,844,true],[320,568,true],[1366,768,false],[760,535,false]]){
    const screen={width,height}
    const table={x:.04*width,y:.12*height,w:.92*width,h:.69*height}
    const board={left:width*.29,right:width*.71,top:height*.4,bottom:height*.53,weight:20}
    const dock={left:0,right:width,top:height*.83,bottom:height,weight:20}
    for(let count=2;count<=8;count++)for(let i=0;i<count;i++){
      const {seat}=places(count,i,false)
      const x=table.x+table.w*parseFloat(seat[mobile?'--seat-x':'--sx'])/100
      const y=table.y+table.h*parseFloat(seat[mobile?'--seat-y':'--sy'])/100
      const dx=mobile?37:44,dy=mobile?16:34
      const anchor={left:x-dx,right:x+dx,top:y-dy,bottom:y+dy}
      for(const [w,h] of [[46,44],[100,42]]){
        const {left,top}=bubbleSlot(anchor,w,h,screen,[board,dock])
        assert.ok(left>=0&&left+w<=width&&top>=0&&top+h<=dock.top)
        for(const area of [board,anchor]){
          assert.ok(left>=area.right||left+w<=area.left||top>=area.bottom||top+h<=area.top)
        }
      }
    }
  }
})

test('distinct chat cues share the table bus, rate limit bursts and honor mute',t=>{
  const played=[]
  const audio=globalThis.AudioContext
  globalThis.AudioContext=class {
    state='running'
    currentTime=0
    sampleRate=48000
    createBuffer(channels,length){
      const pcm=new Float32Array(length)
      return {getChannelData:()=>pcm}
    }
    createBufferSource(){return {playbackRate:{},connect(){},start(){played.push(this.buffer.getChannelData(0))}}}
    createGain(){return {gain:{},connect(){}}}
  }
  t.after(()=>{
    muteTableAudio()
    if(audio===undefined)delete globalThis.AudioContext
    else globalThis.AudioContext=audio
  })
  unlockTableAudio()
  for(let i=0;i<4;i++){
    playTableSound('chatSent')
    playTableSound('chatReceived')
  }
  assert.equal(played.length,2)
  assert.ok(played[0].length<played[1].length)
  for(const pcm of played)assert.ok(pcm.some(n=>Math.abs(n)>.95))
  muteTableAudio()
  playTableSound('chatSent')
  playTableSound('chatReceived')
  assert.equal(played.length,2)
})
