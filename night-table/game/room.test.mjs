import test from 'node:test'
import assert from 'node:assert/strict'
import {createRoom,command,tick,view,expireOffline} from './room.mjs'

const config={key:'A',name:'猫',avatar:0,bb:20,level:'hard',stack:2000}
test('offline practice gives the human 18 seconds per turn and bots finish each hand',()=>{
 for(let n=1;n<=7;n++){
   const r=createRoom(config,0,true)
   for(let i=0;i<n;i++)command(r,{op:'add',key:'A'},0)
   let now=1000
   command(r,{op:'start',hand:0,key:'A'},now)
   for(let i=0;i<10;i++){
     if(i){
       if(!r.seats[0].stack)command(r,{op:'rebuy',key:'A',matchId:r.matchId},now+1)
       now=r.nextAt
       tick(r,now)
     }
     assert.equal(r.hand,i+1)
     let limit=200
     while(r.game.actor&&limit-->0){
       if(r.game.actor===r.host){
         assert.equal(r.until,now+18000)
         now=r.until-1
         tick(r,now)
         assert.equal(r.game.actor,r.host)
         const legal=view(r,r.host,now).legal
         command(r,{op:'move',turn:r.turn,key:'A',move:legal.call?'call':'check'},now)
       } else {
         now=r.until
         tick(r,now)
       }
     }
     assert.ok(limit>0)
     assert.equal(r.game.street,'done')
   }
 }
})
test('local countdown folds facing a call with no extra payment and deals once after settlement',()=>{
  const r=createRoom(config,0,true)
  command(r,{op:'add',key:'A'},0)
  const s=command(r,{op:'start',hand:0,key:'A'},1000)
  assert.equal(s.legal.call,10)
  assert.equal(s.until,19000)
  const pick=command(r,{op:'showCards',key:'A',matchId:s.matchId,hand:1,mask:1},18000)
  assert.equal(pick.until,s.until)
  tick(r,s.until-1)
  assert.equal(r.turn,s.turn)
  tick(r,s.until)
  assert.equal(r.game.street,'done')
  const mine=r.lastResult.players.find(p=>p.id===s.me)
  assert.equal(mine.folded,true)
  assert.equal(mine.net,-10)
  assert.equal(r.lastResult.log.find(e=>e.text==='超时自动弃牌')?.id,s.me)
  tick(r,s.until)
  assert.equal(r.seats[0].played,1)
  assert.equal(r.seats[0].net,-10)
  tick(r,r.nextAt)
  assert.equal(r.hand,2)
})

test('a free check at zero cannot be replaced by a late raise, even on consecutive turns',()=>{
  const r=createRoom(config,0,true)
  const other=command(r,{op:'join',key:'B',name:'客人'},0)
  const first=command(r,{op:'start',hand:0,key:'A'},1000)
  const called=command(r,{op:'move',key:'A',turn:first.turn,move:'call'},first.until-1)
  assert.equal(called.game.actor,other.me)
  assert.equal(called.until,first.until-1+18000)
  const late={op:'move',key:'B',turn:called.turn,move:'raise',amount:2000}
  const flop=command(r,late,called.until)
  assert.equal(flop.game.street,'flop')
  assert.equal(flop.game.actor,other.me)
  assert.equal(flop.game.pot,40)
  assert.equal(flop.until,called.until+18000)
  assert.equal(flop.game.log.find(e=>e.timedOut)?.text,'超时自动过牌')
  assert.throws(()=>command(r,late,called.until+1))
  tick(r,flop.until)
  assert.equal(r.game.actor,r.host)
  tick(r,r.until)
  assert.equal(r.game.street,'turn')
  assert.equal(r.game.pot,40)
  assert.equal(r.game.log.filter(e=>e.timedOut&&e.kind==='check').length,3)
})

test('online deadline, host grace period, reconnect, late join, leave',()=>{
 const r=createRoom(config,0)
 const owner=r.host
 const guest=command(r,{op:'join',key:'B',name:'猫'},0)
 command(r,{op:'start',hand:0,key:'A'},0)
 const visitor=command(r,{op:'join',key:'C',name:'猫'},1)
 assert.equal(visitor.game.players.length,2)
 assert.equal(visitor.game.players.some(p=>p.cards.length),false)
 tick(r,18000)
 assert.equal(r.game.payouts[0].id,guest.me)
 command(r,{op:'sync',key:'B'},61000)
 assert.equal(r.host,owner)
 tick(r,61001)
 assert.equal(r.hand,2)
 assert.equal(r.game.players.length,3)
 const actor=r.seats.find(s=>s.id===r.game.actor)
 command(r,{op:'leave',key:actor.key},62000)
 tick(r,62001)
 assert.notEqual(r.game.actor,actor.id)
})

// Two aces beat two kings on a fixed runout, regardless of the shuffle.
function fixedDeal(r) {
  command(r,{op:'start',key:'A',hand:0},1000)
  r.game.players[0].cards=['As','Ac']
  r.game.players[1].cards=['Ks','Kc']
  r.game.deck=['9h','8d','5s','Tc','2d','3d','4s','6d']
}
const player=(state,id)=>state.seats.find(p=>p.id===id)
const action=(r,key,move,now)=>command(r,{op:'move',key,turn:r.turn,move,amount:config.stack},now)

test('a connected spectator stays in the room across hands and can take the next deal',()=>{
  const r=createRoom(config,0)
  const {me}=command(r,{op:'join',key:'B',name:'客人'},0)
  command(r,{op:'join',key:'C',name:'同桌'},0)
  command(r,{op:'start',hand:0,key:'A'},0)
  command(r,{op:'observe',key:'B',enabled:true},10)
  action(r,'A','fold',20)
  const balance=player(r,me).stack
  for(let now=30_000;now<=240_000;now+=30_000){
    expireOffline(r,now)
    tick(r,now)
    for(const key of ['A','B','C'])command(r,{op:'sync',key},now)
    const watching=view(r,me,now)
    assert.equal(player(watching,me).sittingOut,true)
    assert.equal(player(watching,me).offline,false)
    assert.equal(player(watching,me).stack,balance)
    assert.equal(watching.game.players.some(p=>p.id===me),false)
    if(r.game.actor)action(r,player(r,r.game.actor).key,'fold',now+1)
  }
  assert.ok(r.hand>2)
  command(r,{op:'observe',key:'B',enabled:false},240_002)
  const dealAt=r.nextAt
  tick(r,dealAt)
  const seated=view(r,me,dealAt)
  assert.equal(player(seated,me).sittingOut,false)
  assert.equal(seated.game.players.find(p=>p.id===me).cards.length,2)
})

test('a spectator cannot be kicked on the offline badge or the old one-minute timeout',()=>{
  const r=createRoom(config,0)
  const {me}=command(r,{op:'join',key:'B',name:'客人'},0)
  command(r,{op:'observe',key:'B',enabled:true},0)
  for(const now of [41_000,60_000,180_000]){
    expireOffline(r,now)
    assert.equal(player(view(r,r.host,now),me).offline,true)
    assert.throws(()=>command(r,{op:'remove',id:me,key:'A'},now),/3 分钟/)
  }
  const back=command(r,{op:'sync',key:'B'},180_000)
  assert.equal(back.me,me)
  assert.equal(player(back,me).sittingOut,true)
  assert.equal(player(back,me).offline,false)
  expireOffline(r,180_001)
  assert.ok(player(r,me))
})

test('only more than three minutes without a heartbeat releases a watching host and preserves the ledger',()=>{
  const r=createRoom(config,0)
  const host=r.host
  player(r,host).owner='original'
  const guest=command(r,{op:'join',key:'B',name:'同桌'},0)
  command(r,{op:'start',hand:0,key:'A'},0)
  const stood=command(r,{op:'observe',key:'A',enabled:true},1)
  assert.equal(player(stood,host).net,-10)
  for(const now of [60_001,120_001,180_001]){
    expireOffline(r,now)
    const current=command(r,{op:'sync',key:'B'},now)
    assert.equal(current.host,host)
    assert.equal(player(current,host).sittingOut,true)
  }
  expireOffline(r,180_002)
  assert.equal(r.host,guest.me)
  assert.equal(r.observer,null)
  assert.equal(player(r,host),undefined)
  const restored=command(r,{op:'join',key:'new',name:'新昵称'},180_003,'original')
  assert.equal(restored.me,host)
  for(const field of ['name','stack','net','played','wins']){
    assert.equal(player(restored,host)[field],player(stood,host)[field])
  }
})

for (const agent of [false,true]) {
  test((agent?'external agent':'human')+' busts, waits and can buy in exactly once for the current match',()=>{
    const r=createRoom(config,1000)
    const {me}=command(r,{op:'join',key:'B',name:'访客',agent},1000)
    fixedDeal(r)
    const shove=action(r,'A','raise',1100)
    assert.ok(shove.seats.every(p=>p.net===0 && p.buyIn===config.stack))
    const rebuy={op:'rebuy',key:'B',matchId:r.matchId}
    // An all-in player has no chips behind but has not lost the hand yet.
    assert.throws(()=>command(r,{...rebuy,key:'A'},1101))
    const done=action(r,'B','call',1200)
    assert.equal(player(done,me).stack,0)
    assert.equal(player(done,me).net,-config.stack)
    assert.equal(player(done,r.host).net,config.stack)
    // Wait past the all-in runout and payout even with nobody able to deal.
    const late=done.now+30000
    tick(r,late)
    assert.equal(r.hand,1)
    assert.equal(player(view(r,me,late),me).stack,0)
    assert.throws(()=>command(r,{...rebuy,matchId:'old-match'},late+1))
    const funded=command(r,rebuy,late+2)
    assert.equal(player(funded,me).buyIn,2*config.stack)
    assert.equal(player(funded,me).net,-config.stack)
    assert.throws(()=>command(r,rebuy,late+3))
    const nextAt=Math.max(late+4,funded.nextAt)
    tick(r,nextAt)
    const next=view(r,me,nextAt)
    assert.equal(next.hand,2)
    assert.equal(player(next,me).buyIn,2*config.stack)
    assert.equal(player(next,me).net,-config.stack)
    assert.equal(player(next,me).stack+next.game.players.find(p=>p.id===me).bet,config.stack)
  })
}

test('standing up after shoving keeps the all-in player eligible for the pot',()=>{
  const r=createRoom(config,1000)
  command(r,{op:'join',key:'B',name:'访客'},1000)
  fixedDeal(r)
  action(r,'A','raise',1100)
  command(r,{op:'observe',key:'A',enabled:true},1101)
  const done=action(r,'B','call',1200)
  assert.equal(done.game.showdown,true)
  assert.equal(done.game.payouts[0].id,r.host)
  assert.equal(player(done,r.host).sittingOut,true)
  assert.equal(player(done,r.host).net,config.stack)
  tick(r,done.now+30000)
  assert.equal(r.hand,1)
})

test('renewal keeps a zero balance until a manual buy-in and retains earlier losses across periods',()=>{
  const r=createRoom({...config,minutes:1},1000)
  const {me}=command(r,{op:'join',key:'B',name:'访客'},1000)
  fixedDeal(r)
  // Reach the match deadline while the caller still has time to act.
  action(r,'A','call',14000)
  action(r,'B','check',26000)
  action(r,'B','check',38000)
  command(r,{op:'move',key:'A',turn:r.turn,move:'raise',amount:config.stack-config.bb},50000)
  const end=r.endsAt
  const done=action(r,'B','call',end+1)
  assert.ok(done.ended)
  assert.equal(player(done,me).stack,0)
  assert.equal(player(done,me).canRebuy,true)
  const renewal={op:'restart',key:'A',hand:1}
  assert.throws(()=>command(r,renewal,done.restartAt),/至少需要/)
  assert.equal(player(r,me).buyIn,config.stack)
  const rebuy={op:'rebuy',key:'B',matchId:r.matchId}
  const paid=command(r,rebuy,done.restartAt+1)
  assert.ok(paid.ended)
  assert.equal(player(paid,me).stack,config.stack)
  assert.equal(player(paid,me).net,-config.stack)
  assert.throws(()=>command(r,rebuy,done.restartAt+2))
  const resumed=command(r,renewal,done.restartAt+3)
  assert.equal(player(resumed,me).net,-config.stack)
  assert.equal(player(resumed,me).buyIn,config.stack*2)
  assert.equal(player(resumed,me).played,1)
  assert.equal(player(resumed,resumed.host).net,config.stack)
  assert.equal(player(resumed,resumed.host).wins,1)
  assert.equal(resumed.game.players.find(p=>p.id===me).stack+resumed.game.players.find(p=>p.id===me).bet,config.stack)
})

test('a built-in bot that busts on its last blind is automatically funded next hand',()=>{
  const r=createRoom(config,1000)
  const bot=command(r,{op:'add',key:'A'},1000).seats.find(p=>p.bot)
  player(r,bot.id).stack=config.bb
  fixedDeal(r)
  const done=action(r,'A','call',1100)
  assert.equal(done.game.players.find(p=>p.id===bot.id).stack,0)
  tick(r,done.nextAt)
  const next=view(r,r.host,done.nextAt)
  assert.equal(next.hand,2)
  assert.equal(player(next,bot.id).buyIn,2*config.stack)
  assert.equal(player(next,bot.id).stack+next.game.players.find(p=>p.id===bot.id).bet,config.stack)
})
