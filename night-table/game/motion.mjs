import {showdownClock,FLIGHT_MS,STAGGER_MS} from './showdown.mjs'

export function spokenMove(event){
  if(event.kind==='blind')return null
  if(event.allIn)return 'allin'
  if(event.kind==='raise')return event.text?.startsWith('下注')?'bet':'raise'
  return ['call','check','fold'].includes(event.kind)?event.kind:null
}

export function soundDelay(cue,plan){
  const delay=cue.time*plan.scale-plan.elapsed
  // A normal 560 ms poll can arrive after the settlement animation starts.
  // Catch up with the last decision while skipping stale card and chip sounds.
  const tolerance=cue.word&&!plan.reconnect?1100:180
  return delay < -tolerance ? null : Math.max(0,delay)
}

// Older snapshots list portraits on seats and results only. Always use the
// actor's public id because seats can change hands between consecutive polls.
function actorAvatar(state,id){
  return state.game?.players?.find(p=>p.id===id)?.avatar
    ?? state.seats?.find(p=>p.id===id)?.avatar
    ?? (state.lastResult?.hand===state.hand?state.lastResult?.players?.find(p=>p.id===id)?.avatar:undefined)
}

/**
 * Derive a short, public animation track from two consecutive personal views.
 * A reconnect never replays an old hand. All timers belong to the view, not the
 * game engine. Newer server turns can always supersede this track.
 */
export function motionPlan(prev,s){
  const g=s.game
  const opening=!prev?.game || s.hand!==prev.hand
  const old=opening?null:prev.game
  const from=old?.log.length??0
  const updates=g.log.slice(from)
  const reconnect=opening&&(!prev||prev.room!==s.room||s.hand!==prev.hand+1)
  // A quick player can act before the first sync after a new deal.
  if(!updates.length || updates.length>40 || (opening&&updates.length>(reconnect?2:5)&&g.runoutFrom==null) || updates.some(x=>!x.kind))return null
  const flights=[], cues=[], frames=[]
  const bets=Object.fromEntries((old?.players||[]).map(x=>[x.id,x.bet]))
  let count=old?.board.length||0
  let pot=old?.pot||0
  let t=0
  let phase=''
  let shown=false
  let pendingRefund=updates.find(e=>e.kind==='refund')
  let action
  const at=()=>frames.push({time:t,phase,count,bets:{...bets},pot,shown,opening,pendingRefund,action})
  const cue=(kind,time=t,amount=0,event)=>{
    const sound={kind,time,amount}
    if(event){
      sound.id=event.id
      sound.word=spokenMove(event)
      sound.avatar=actorAvatar(s,event.id)??(old?actorAvatar(prev,event.id):undefined)
    }
    cues.push(sound)
  }
  const fly=(kind,src,dst,amount,time,duration)=>flights.push({kind,src,dst,amount,time,duration})
  const pad=id=>'w'+id, seat=id=>'s'+id
  if(opening) {
    phase='发牌中'
    at()
    cue('deal')
    g.players.forEach((p,i)=>{
      fly('deal','pot',seat(p.id),0,i*31,245)
    })
    t=160
  }
  // Missing polls may contain several wagers. Compress them so that the
  // player does not need to wait through a replay before acting.
  const multiple=updates.filter(e=>e.paid>0).length>1
  const settle=g.street==='done'
  const clock=showdownClock(g)
  const elapsed=settle?Math.max(0,s.now-(s.lastResult?.at??s.now)):0
  if(settle&&elapsed>=clock.still)return null
  const collect=()=>{
    // Leave the last caller's pile on the felt briefly before sweeping it in.
    if(flights.at(-1)?.kind==='put')t+=150
    action=null
    if(pendingRefund){
      const {id,amount}=pendingRefund
      bets[id]=Math.max(0,(bets[id]||0)-amount)
      pot-=amount
      phase='退回未跟注筹码'
      at()
      fly('refund',pad(id),seat(id),amount,t,340)
      t+=340
      pendingRefund=null
    }
    const entries=Object.entries(bets).filter(([,value])=>value>0)
    if(!entries.length)return
    phase='筹码归池'
    cue('sweep')
    for(const [i,[id,amount]] of entries.entries()){
      fly('collect',pad(id),'pot',amount,t+i*18,390)
      bets[id]=0
    }
    at()
    t+=460+entries.length*18
  }
  if(!opening)at()
  for(const event of updates){
    const {kind,id,paid,bet}=event
    if(paid>0){
      if(!opening){action=event;phase='';at()}
      const dt=multiple?210:305
      fly('put',seat(id),pad(id),paid,t,dt)
      if(event.allIn)cue('allin',t,paid,event)
      else cue('bet',opening?t+dt-65:t,paid,event)
      t+=dt
      bets[id]=bet
      pot+=paid
      at()
    }else if(kind==='check'||kind==='fold'){
      action=event
      phase=''
      at()
      cue(kind,t,0,event)
      if(kind==='fold')fly('fold',seat(id),'pot',0,t,280)
      t+=kind==='fold'?230:110
    }else if(kind==='street'){
      collect()
      phase='翻开公共牌'
      while(count<event.count){
        const beat=clock.flips[count-g.runoutFrom]
        if(beat!=null){
          // Compress only missed wagers before the first scheduled reveal.
          if(count===g.runoutFrom&&t>beat){
            const scale=(beat-60)/t
            for(const item of [...flights,...frames,...cues])item.time*=scale
            for(const flight of flights)flight.duration*=scale
          }
          t=beat
        }
        count++
        at()
        cue('flip')
        t+=135
      }
      t+=180
    }
  }
  if(settle){
    collect()
    if(clock.award&&!clock.flips.length&&t>clock.lead){
      const ratio=clock.lead/t
      for(const item of [...flights,...frames,...cues])item.time*=ratio
      for(const flight of flights)flight.duration*=ratio
      t=clock.lead
    }
    shown=true
    phase=g.showdown?'摊牌':'结算'
    at()
    t=clock.award||t+160
    let mine=0,largest=0
    for(const [i,p] of g.payouts.entries()){
      fly('award','pot',seat(p.id),p.amount,t+i*STAGGER_MS,FLIGHT_MS)
      const net=p.amount-g.players.find(x=>x.id===p.id).total
      if(p.id===s.me&&net>0)mine=net
      largest=Math.max(largest,net)
    }
    cue('sweep')
    t+=FLIGHT_MS+15+Math.max(0,g.payouts.length-1)*STAGGER_MS
    // One flourish for the whole award wave, even with multiple side pots.
    // Tied players receiving only their original stacks hear the sweep alone.
    if(largest>0)cue('win',t,mine||largest)
  }else if(s.legal)cue('turn',t)
  const scale=settle?Math.min(1,clock.still/t):1
  return {flights,frames,cues,duration:t,settle,opening,reconnect,scale,elapsed,bb:s.bb}
}
