import test from 'node:test'
import assert from 'node:assert/strict'
import {motionPlan,spokenMove,soundDelay} from './motion.mjs'
import {victoryTier} from './victory.mjs'
import {deal,act} from './rules.mjs'
import {command,createRoom,expireOffline,tick,view} from './room.mjs'
function table(){
 const r=createRoom({key:'a',name:'a',stack:2000,bb:20,level:'normal'})
 command(r,{op:'join',name:'b',key:'b'})
 return {
   room:r,
   start:()=>command(r,{op:'start',hand:r.hand,key:'a'}),
   move:(key,move,amount)=>command(r,{op:'move',key,move,amount,turn:r.turn})
 }
}
test('deal two blinds, only animate incremental payment, collect committed chips before revealing board',()=>{
 const {start,move}=table(), a=start()
 const track=motionPlan(null,a)
 assert.deepEqual(track.flights.filter(e=>e.kind==='put').map(f=>f.amount),[10,20])
 const b=move('a','raise',63)
 assert.equal(motionPlan(a,b).flights[0].amount,53)
 const c=move('b','call')
 const {flights,frames}=motionPlan(b,c)
 assert.deepEqual(flights.map(x=>x.amount),[43,63,63])
 assert.deepEqual(frames.filter(x=>x.count>0).map(x=>x.count),[1,2,3])
 assert.ok(frames.find(x=>x.count===1).time>=flights.at(-1).time+390)
 assert.equal(frames.at(-1).pot,c.game.pot)
 assert.equal(motionPlan(c,c),null)
 assert.equal(motionPlan(null,c),null)
 assert.equal(a.game.board.length,0)
})
test('refund and net pot remain distinct, even if a client misses a raise',()=>{
 const {start,move}=table(),a=start()
 move('a','raise',2000)
 const b=move('b','fold')
 const {flights,frames,cues}=motionPlan(a,b)
 assert.equal(flights.find(x=>x.kind==='refund').amount,1980)
 assert.equal(frames.find(x=>x.phase==='退回未跟注筹码').pendingRefund.amount,1980)
 assert.equal(frames.find(x=>x.phase==='筹码归池').pendingRefund,null)
 assert.equal(flights.filter(x=>x.kind==='collect').reduce((n,x)=>n+x.amount,0),40)
 assert.equal(flights.at(-1).amount,40)
 assert.equal(cues.find(c=>c.kind==='win').amount,20)
})
test('a late poll still announces the closing fold without replaying a previous hand on join',()=>{
 const {start,move}=table()
 const opening=start()
 const call=move('a','call')
 const lobby={room:opening.room,hand:0}
 assert.deepEqual(motionPlan(lobby,call).cues.map(c=>c.word).filter(Boolean),['call'])
 assert.equal(motionPlan(null,call),null)
 const bet=move('b','raise',100)
 const final=move('a','fold')
 const plan=motionPlan(bet,{...final,now:final.lastResult.at+560})
 const fold=plan.cues.find(c=>c.word==='fold')
 assert.equal(soundDelay(fold,plan),0)
 assert.equal(soundDelay({time:0,kind:'sweep'},plan),null)
 assert.equal(soundDelay(fold,{...plan,elapsed:2500}),null)
})
test('forced runout fully reveals five cards before awards',()=>{
 const {start,move}=table()
 start()
 const a=move('a','raise',2000)
 const b=move('b','call')
 const {frames,flights,cues}=motionPlan(a,b)
 assert.equal(cues.filter(c=>c.kind==='flip').length,5)
 assert.equal(frames.at(-1).count,5)
 assert.ok(flights.at(-1).time>frames.at(-1).time)
 assert.equal(flights.filter(x=>x.kind==='award').reduce((n,x)=>n+x.amount,0),4000)
})
test('a tied board sends one award to each winner after collection',()=>{
 const {room,start,move}=table()
 start()
 room.game.players[0].cards=['2d','3h']
 room.game.players[1].cards=['4c','5h']
 room.game.deck=['6c','Ts','Js','Qs','7c','Ks','8c','As'].reverse()
 const a=move('a','raise',2000)
 const b=move('b','call')
 const {flights,duration,cues}=motionPlan(a,b)
 const awards=flights.filter(x=>x.kind==='award')
 assert.deepEqual(awards.map(x=>x.amount),[2000,2000])
 assert.equal(new Set(awards.map(x=>x.dst)).size,2)
 assert.ok(awards[0].time>flights.filter(x=>x.kind==='collect').at(-1).time+390)
 assert.ok(awards[1].time+awards[1].duration<=duration)
 assert.ok(!cues.some(c=>c.kind==='win'))
})
test('side pots play a single celebration for my profit, or the biggest net gain if watching',()=>{
 const game=deal([10,35,50,90].map((stack,i)=>({id:'ABCD'[i],stack})),'A',10)
 game.players.forEach((p,i)=>{p.cards=['AKQT'[i]+'s','AKQT'[i]+'h']})
 game.deck=['6c','2c','4d','7s','5c','9h','8c','Jc'].reverse()
 const before={game:structuredClone(game),hand:1}
 act(game,game.actor,'raise',90)
 while(game.actor)act(game,game.actor,'call')
 const awards=me=>motionPlan(before,{game,me,hand:1,now:100,bb:10}).cues.filter(c=>c.kind==='win').map(c=>c.amount)
 assert.deepEqual(awards('A'),[30])
 assert.deepEqual(awards('B'),[40])
 assert.deepEqual(awards('C'),[40])
 assert.deepEqual(awards('spectator'),[40])
})
test('win tiers use big blinds and exclude break-even returns',()=>{
 const net=[-1,0,1,99,100,399,400,1199,1200,50000]
 assert.deepEqual(net.map(n=>victoryTier(n,20)),[0,0,1,1,2,2,3,3,4,4])
 assert.deepEqual(net.map(n=>victoryTier(n*5,100)),net.map(n=>victoryTier(n,20)))
})
test('an opening, check, shove and all-in call each have their own cue',()=>{
 const {start,move,room}=table()
 const opening=start()
 room.game.players[0].cards=['As','Ad']
 room.game.players[1].cards=['Kh','Kd']
 room.game.deck=['6c','Ts','Js','2s','7c','Ks','8c','Ah'].reverse()
 const kinds=(a,b)=>motionPlan(a,b).cues.map(c=>c.kind)
 assert.equal(kinds(null,opening)[0],'deal')
 const limp=move('a','call')
 const flop=move('b','check')
 assert.equal(kinds(limp,flop)[0],'check')
 const push=move('b','raise',1980)
 assert.deepEqual(kinds(flop,push),['allin'])
 const done=move('a','call')
 assert.equal(kinds(push,done)[0],'allin')
 assert.deepEqual(motionPlan(push,done).cues.map(c=>c.word).filter(Boolean),['allin'])
 assert.equal(kinds(push,done).filter(k=>k==='win').length,1)
})

test('six spoken actions match the actor and actual move, with no speech for blinds or settlement',()=>{
 const {start,move}=table()
 const opening=start()
 assert.ok(motionPlan(null,opening).cues.every(c=>!c.word))
 assert.equal(spokenMove({kind:'blind',allIn:true}),null)
 let previous=opening
 const steps=[
   ['a','call',undefined,'call'],
   ['b','check',undefined,'check'],
   ['b','raise',100,'bet'],
   ['a','raise',300,'raise'],
   ['b','raise',1980,'allin'],
   ['a','fold',undefined,'fold']
 ]
 for(const [key,action,amount,word] of steps){
   const next=move(key,action,amount)
   const actor=previous.game.actor
   const log=next.game.log.slice(previous.game.log.length)
   assert.deepEqual(log.map(spokenMove).filter(Boolean),[word])
   const cues=motionPlan(previous,next).cues.filter(c=>c.word)
   assert.deepEqual(cues.map(c=>[c.id,c.word]),[[actor,word]])
   assert.equal(cues[0].avatar,previous.seats.find(p=>p.id===actor).avatar)
   previous=next
 }
 assert.equal(previous.game.street,'done')
 assert.equal(motionPlan(previous,previous),null)
})

test('batched calls and auto-folds keep distinct public portraits even when avatar zero leaves',()=>{
 const room=createRoom({key:'a',name:'a',avatar:1,stack:2000,bb:20,level:'normal'})
 // B must be first to act after A in physical seat order.
 const b=command(room,{op:'join',name:'b',key:'b',avatar:0,seatIndex:2}).me
 command(room,{op:'join',name:'c',key:'c',avatar:3,seatIndex:4})
 command(room,{op:'join',name:'d',key:'d',avatar:4,seatIndex:6})
 const a=command(room,{op:'start',hand:0,key:'a'}).me
 command(room,{op:'leave',key:'b'})
 const prev=command(room,{op:'sync',key:'a'})
 assert.ok(!prev.seats.some(p=>p.id===b))
 const gone=prev.game.players.find(p=>p.id===b)
 assert.equal(gone.avatar,0)
 assert.deepEqual(gone.cards,[])
 const next=command(room,{op:'move',key:'a',move:'call',turn:room.turn})
 const actions=motionPlan(prev,next).cues.filter(c=>c.word)
 assert.deepEqual(actions.map(c=>[c.id,c.word,c.avatar]),[[a,'call',1],[b,'fold',0]])
 assert.equal(motionPlan(null,next),null)
})

test('a departing actor keeps their portrait through settlement, including older snapshots',()=>{
 const room=createRoom({key:'a',name:'a',avatar:0,stack:2000,bb:20,level:'normal'},1000)
 const b=command(room,{op:'join',name:'b',key:'b',avatar:4,agent:true},1000).me
 command(room,{op:'start',hand:0,key:'a'},1000)
 const opening=command(room,{op:'move',key:'a',move:'call',turn:room.turn},1000)
 command(room,{op:'sync',key:'a'},180_000)
 expireOffline(room,181_001)
 const pending=view(room,opening.me,181_001)
 tick(room,181_001)
 const done=command(room,{op:'sync',key:'a'},181_001)
 assert.equal(done.game.street,'done')
 assert.ok(!room.seats.some(p=>p.id===b))
 const gone=done.game.players.find(p=>p.id===b)
 assert.equal(gone.avatar,4)
 assert.deepEqual(gone.cards,[])
 const voice=prev=>motionPlan(prev,done).cues.find(c=>c.word==='fold')?.avatar
 assert.equal(voice(pending),4)
 assert.equal(voice(opening),4)
 for(const state of [opening,pending,done])for(const p of state.game.players)delete p.avatar
 assert.equal(voice(pending),4)
 delete done.lastResult
 assert.equal(voice(opening),4)
 assert.equal(voice(pending),undefined)
})

test('leaving on own turn settles immediately while keeping the departed portrait',()=>{
 const room=createRoom({key:'a',name:'a',avatar:4,stack:2000,bb:20,level:'normal'},1000)
 command(room,{op:'join',name:'b',key:'b',avatar:0},1000)
 const a=command(room,{op:'start',hand:0,key:'a'},1000).me
 const opening=command(room,{op:'sync',key:'b'},1000)
 command(room,{op:'leave',key:'a'},1100)
 const done=command(room,{op:'sync',key:'b'},1100)
 assert.equal(done.game.street,'done')
 assert.ok(!room.seats.some(p=>p.id===a))
 assert.equal(done.game.players.find(p=>p.id===a).avatar,4)
 assert.equal(motionPlan(opening,done).cues.find(c=>c.word==='fold')?.avatar,4)
})
