import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {buildSync} from 'esbuild'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {command,createRoom,tick,view} from './room.mjs'
import {revealView} from './showdown.mjs'

// Compile the actual table in memory, sharing React with the server renderer.
const {outputFiles}=buildSync({
  absWorkingDir:import.meta.dirname,entryPoints:['../app/table.jsx'],bundle:true,
  platform:'node',format:'cjs',jsx:'automatic',packages:'external',write:false
})
const entry={}
const require=createRequire(import.meta.url)
// Static markup alone cannot detect a duplicate key. React can leave an old
// hand mounted when two siblings have the same key, even for a hidden bubble.
function checkedRequire(name){
  const runtime=require(name)
  if(name!=='react/jsx-runtime')return runtime
  return {...runtime,jsxs(type,props,key){
    if(type==='div'&&props.className?.startsWith('seat ')){
      const keys=props.children.map(child=>child?.key).filter(k=>k!=null)
      assert.equal(new Set(keys).size,keys.length,'duplicate seat keys: '+keys.join(', '))
    }
    return runtime.jsxs(type,props,key)
  }}
}
new Function('module','require',outputFiles[0].text)(entry,checkedRequire)

test('chat #1 cannot strand the revealed cards from hand #1 when hand #2 is dealt',()=>{
  const r=createRoom({key:'A',name:'甲',bb:20,stack:2000,level:'normal'},1000)
  const b=command(r,{op:'join',name:'乙',key:'B'},1000).me
  const first=command(r,{op:'start',key:'A',hand:0},1000)
  command(r,{op:'chat',key:'A',text:'👍'},1100)
  command(r,{op:'move',key:'A',turn:first.turn,move:'fold'},1200)
  command(r,{op:'showCards',key:'A',hand:first.hand,matchId:first.matchId,mask:3},1300)
  const render=now=>{
    const state={...view(r,b,now),received:Date.now()}
    return renderToStaticMarkup(createElement(entry.exports.Table,{session:{state}}))
  }
  assert.equal(r.chat[0].id,first.hand)
  assert.match(render(r.nextAt-1),/voluntaryLabel/)
  tick(r,r.nextAt)
  assert.equal(r.hand,2)
  const next=render(r.lastResult.at+8000)
  assert.doesNotMatch(next,/volunteered|voluntaryLabel|flipPocket/)
  assert.equal(next.match(/class="card back"/g)?.length,2)
})

function checkPockets(room){
  const state={...view(room,room.host),received:Date.now()}
  const html=renderToStaticMarkup(createElement(entry.exports.Table,{session:{state}}))
  assert.match(html,/data-players="4"/)
  for(const seat of state.seats){
    const player=state.game.players.find(p=>p.id===seat.id)
    const hand=html.split('data-point="h'+seat.id+'"')[1]?.split('</div>')[0]
    if(!player){
      assert.equal(hand,undefined,'A late arrival should not have a hand')
      continue
    }
    const own=state.me===seat.id
    assert.equal(player.cards.length,own?2:0)
    assert.ok(hand)
    assert.doesNotMatch(hand,/^[^>]*aria-hidden="true"/)
    const cards=Array.from(hand.matchAll(/class="card (back|face|space)\b/g),m=>m[1])
    assert.deepEqual(cards,own?['face','face']:['back','back'])
  }
}

test('four seats show two backs per dealt opponent before and after the flop',()=>{
  for(const late of [false,true]){
    const r=createRoom({key:'A',name:'A',bb:100,stack:5000,level:'normal'})
    const join=key=>command(r,{op:'join',name:key,key})
    join('B')
    join('C')
    if(!late)join('D')
    command(r,{op:'start',key:'A',hand:0})
    if(late)join('D')
    checkPockets(r)
    for(let i=0;i<4&&r.game.board.length===0;i++){
      const actor=r.seats.find(p=>p.id===r.game.actor)
      const move=view(r,actor.id).legal.call?'call':'check'
      command(r,{op:'move',key:actor.key,turn:r.turn,move})
    }
    assert.equal(r.game.board.length,3)
    checkPockets(r)
  }
})

test('eight seat anchors stay available when a short deck player stands and changes seats',()=>{
  const r=createRoom({key:'A',name:'甲',bb:20,stack:2000,level:'normal',shortDeck:true})
  for(const key of 'BCD')command(r,{op:'join',key,name:key})
  const render=state=>{
    const html=renderToStaticMarkup(createElement(entry.exports.Table,{session:{state:{...state,received:Date.now()}}}))
    assert.match(html,/data-capacity="8"/)
    assert.deepEqual([...html.matchAll(/data-seat="(\d+)"/g)].map(m=>m[1]).sort(),[...'01234567'])
    return html
  }
  const initial=render(command(r,{op:'start',key:'A',hand:0}))
  assert.equal(initial.match(/class="openSeat"/g)?.length,4)
  const spectator=render(command(r,{op:'observe',key:'A',enabled:true}))
  assert.equal(spectator.match(/class="openSeat available"/g)?.length,5)
  assert.match(spectator,/坐到 1 号位/)
  assert.match(spectator,/坐到 6 号位/)
  const moved=render(command(r,{op:'observe',key:'A',enabled:false,seatIndex:5}))
  assert.match(moved,/已坐到 6 号位，下一手加入/)
  assert.match(moved,/1 号位，空座，站起后可换座/)
  assert.doesNotMatch(moved,/坐到 6 号位"|点牌可秀/)
})

test('the showdown summary keeps a standing all-in hand visible after someone else sits down',()=>{
  for(const count of [2,5,8]){
    const r=createRoom({key:'A',name:'甲',bb:20,stack:2000,level:'normal',shortDeck:true})
    for(const key of 'BCDEFGH'.slice(0,count-1))command(r,{op:'join',key,name:key})
    const start=command(r,{op:'start',key:'A',hand:0})
    const p=r.seats.find(m=>m.id===start.game.actor)
    command(r,{op:'move',key:p.key,turn:r.turn,move:'raise',amount:2000})
    const index=p.seatIndex
    command(r,{op:'observe',key:p.key,enabled:true})
    const guest=command(r,{op:'join',key:'I',name:'新玩家',seatIndex:index})
    for(let j=1;j<count;j++){
      const key=r.seats.find(m=>m.id===r.game.actor).key
      command(r,{op:'move',key,turn:r.turn,move:'call'})
    }
    const state={...revealView(view(r,guest.me),500),received:Date.now()}
    const html=renderToStaticMarkup(createElement(entry.exports.Table,{session:{state}}))
    assert.ok(html.includes('data-unseated="true"'))
    assert.ok(html.includes('<span>'+p.name+'</span><span class="rCards">'))
    assert.ok(!html.includes('data-point="h'+guest.me+'"'))
  }
})

function tableMarkup(view,mobile){
  const session={state:{...view,received:Date.now()}}
  return renderToStaticMarkup(createElement(entry.exports.Table,{session,mobile}))
}

test('mobile keeps private cards hidden and distinguishes instant presets from a confirmed shove',()=>{
  for(const shortDeck of [false,true]){
    const r=createRoom({key:'A',name:'甲',bb:20,stack:2000,level:'normal',shortDeck})
    for(const key of 'BCDEFGH')command(r,{op:'join',key,name:key})
    command(r,{op:'start',key:'A',hand:0})
    const state=view(r,r.game.actor)
    const html=tableMarkup(state,true)
    assert.equal(html.match(/class="card back"/g)?.length,14)
    assert.equal(html.match(/class="card face\b/g)?.length,2)
    assert.doesNotMatch(html,/class="deckPrint"/)
    assert.equal(html.match(/ · 即下/g)?.length,3)
    assert.match(html,/全下<span class="quickHint">需确认/)
    assert.match(html,/牌桌成员，已坐 8\/8/)
    assert.doesNotMatch(html,/站起围观/)
    const desktop=tableMarkup(state,false)
    assert.match(desktop,/站起围观/)
    assert.match(desktop,/class="deckPrint"/)
    assert.doesNotMatch(desktop,/class="quickHint"/)
  }
})

test('mobile runout retires flames and keeps a positive balance after an uncalled raise',()=>{
  const r=createRoom({key:'A',name:'甲',bb:20,stack:2000,level:'normal',shortDeck:true})
  command(r,{op:'join',key:'B',name:'乙'})
  r.seats[1].stack=1200
  command(r,{op:'start',key:'A',hand:0})
  command(r,{op:'move',key:'A',turn:r.turn,move:'raise',amount:2000})
  assert.match(tableMarkup(view(r,r.host),true),/class="allInFire"/)
  command(r,{op:'move',key:'B',turn:r.turn,move:'call'})
  const state=revealView(view(r,r.host),6300)
  assert.ok(state.runout&&state.leaders.length)
  const html=tableMarkup(state,true)
  assert.equal(html.match(/class="allInBalance">全下/g)?.length,1)
  assert.match(html,/你 · 1号位<\/b><span>800<\/span>/)
  assert.doesNotMatch(html,/class="allInFire"|class="tag allin"/)
  assert.equal(html.match(/class="topHand"/g)?.length,state.leaders.length)
  assert.equal(html.match(/class="compactPrint"/g)?.length,9)
  assert.match(tableMarkup(state,false),/class="allInFire"/)
})

test('four-player club styling does not hide dealt hands',()=>{
  const css=readFileSync(new URL('../app/club.css',import.meta.url),'utf8')
  const rules=css.match(/\[data-players=["']?4["']?\][^{]*\.hand\b[^{]*\{[^}]*\}/g)??[]
  for(const rule of rules)assert.doesNotMatch(rule,/visibility\s*:\s*hidden|display\s*:\s*none/)
})
