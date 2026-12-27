import { deal, act, legal, evaluate } from './rules.mjs'
import { decide } from './bot.mjs'
import {showdownClock,SHOW_MS} from './showdown.mjs'
import {TURN_SECONDS} from './turn-clock.mjs'

const playerNames = ['星野','苏菲','维克托','艾拉','小满','阿洛','马可','若希','健一']
const code = size => Array.from(crypto.getRandomValues(new Uint8Array(size)), n => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]).join('')
const find = (r,id) => r.seats.find(s=>s.id === id)
const playing = r => r.game?.actor != null
const OFFLINE_MS=40000
const SEEN_MS=3000
// Spectators retain their room membership and host rights for three full
// minutes without a heartbeat. Only seated members occupy physical chairs.
const seatExpired=(seat,now)=>now-seat.seen>3*60_000
const HUMAN_TURN_MS=TURN_SECONDS*1000
const expired = (r,now) => !!r.endsAt && now>=r.endsAt
const nextDeal=r=>Math.max(r.lastResult.at+showdownClock(r.game).deal,r.game.showUntil||0)
const watching = (r,s) => !!s.sittingOut || s.id===r.observer
const waiting = (r,s) => !!r.hand && s?.rejoinHand===r.hand
const seatOrder=[0,4,6,2,3,5,1,7]
const players = r => r.seats.filter(s=>!watching(r,s)&&!s.left&&(s.bot||s.stack>0))
  .sort((a,b)=>a.seatIndex-b.seatIndex)
// A pre-upgrade table has only a clockwise member list. Preserve that order
// without touching an in-progress deal, its actor, or any of its timers.
function upgradeSeats(r){
  if(!r.seats.some(s=>s.seatIndex===undefined))return
  const members=r.seats.filter(s=>!s.left)
  for(const s of r.seats){
    const index=members.indexOf(s)
    const pos=index<0?null:Math.round(index*8/members.length)
    const standing=watching(r,s)
    s.seatIndex=standing?null:pos
    if(standing)s.lastSeatIndex=pos
    if(r.game?.button===s.id)r.buttonSeat=pos
  }
}
function vacantSeat(r,requested,previous){
  const free=index=>!r.seats.some(s=>!s.left&&s.seatIndex===index)
  if(requested!==undefined){
    requireThat(seatOrder.includes(requested),'座位编号无效')
    requireThat(free(requested),'此座位已有人，请选择其他空位')
    return requested
  }
  if(seatOrder.includes(previous)&&free(previous))return previous
  const next=seatOrder.find(free)
  requireThat(next!==undefined,'房间已满，最多 8 人在座')
  return next
}
function freeSeat(s){
  if(s.seatIndex!=null)s.lastSeatIndex=s.seatIndex
  s.seatIndex=null
}
function sit(r,s,requested){
  if(!watching(r,s)){
    requireThat(requested===undefined||s.seatIndex===requested,'请先站起围观，再选择空位')
    return
  }
  s.seatIndex=vacantSeat(r,requested,s.lastSeatIndex)
  s.sittingOut=false
  if(r.observer===s.id)r.observer=null
  // The actor list and wagers live on the hand, keyed by player ID. Moving
  // must neither undo a queued fold nor revoke a live all-in player's cards,
  // while switching seats during settlement keeps the participant's hand visible.
  const p=r.game?.players.find(p=>p.id===s.id)
  if(r.hand&&(!p||(playing(r)&&(p.folded||p.stack>0))))s.rejoinHand=r.hand
}
const canRebuy = (r,s) => !s.bot && !s.left && !!r.matchId && s.stack===0
  && (!playing(r)||!r.game.players.some(p=>p.id===s.id))
// Include spectators and offline seats. A departed player may still have a live hand.
function isAgentOnlyHost(r,id) {
  if(r.local || !id || r.host!==id)return false
  const host=find(r,id)
  if(!host || host.left || host.bot || host.agent)return false
  const others=r.seats.filter(s=>s.id!==id)
  return others.some(s=>!s.left) && others.every(s=>s.agent===true && !s.bot)
}

// Check the dealt hand as well as the current seats. Standing up mid-hand
// cannot reveal an opponent. A departed human can still be in the settlement.
function allAgentHand(r) {
  if(!r.game)return false
  const participants=r.lastResult?.hand===r.hand ? r.lastResult.players : r.seats
  return r.game.players.every(p=>{
    const seat=participants.find(s=>s.id===p.id)
    return seat?.agent===true && !seat.bot
  })
}

function dissolve(r,me,matchId,now) {
  requireThat(me.id===r.host&&!me.agent,'只有房主可以解散房间')
  requireThat(matchId===(r.matchId??null),'牌局已变化，请刷新后再试')
  requireThat(isAgentOnlyHost(r,me.id),'只有其他座位全是外部 Agent 时才能解散房间')
  const removedAgents=r.seats.filter(s=>s.agent&&!s.left).length
  const lastResult=r.lastResult??null
  // Keep only the archive marker. No deck, seat keys or incomplete bets survive.
  const archive={room:r.room,closedAt:now,removedAgents,settled:lastResult?.hand??((r.firstHand||1)-1),
    voidHand:playing(r)?r.hand:null,seats:[],game:null,host:null,paused:true,nextAt:0,until:0,endsAt:now}
  for(const key of Object.keys(r))delete r[key]
  Object.assign(r,archive)
  return {left:true,ended:true,dissolved:true,removedAgents,lastResult}
}
function resetLedger(r,s){
  Object.assign(s,{stack:r.stack,buyIn:r.stack,net:0,played:0,wins:0})
}
function topUp(r,s){
  s.buyIn=(s.buyIn??r.stack)+r.stack
  s.stack=r.stack
}

// Sample once per turn. Neither the hand nor the selected move affects the delay.
export function botDelay(rng=Math.random) {
  const u=rng()
  if(u<.9) return 1000+Math.floor(9001*(u/.9)**1.35)
  return Math.min(30000,10001+Math.floor(20000*((u-.9)/.1)**1.65))
}

function duration(minutes) {
  requireThat(Number.isInteger(minutes)&&minutes>=0&&minutes<=720,'游戏时长应为 1 至 720 分钟，或选择不限时')
  return minutes
}

export function requireThat(test, message) {
  if (!test) {
    const e = new Error(message)
    e.publicMessage = message
    throw e
  }
}

// Keep a departed player's live bets in the hand until it settles. Only then
// detach the updated ledger. No seat credentials or hole cards are archived.
function remember(r,s){
  if(r.local||!r.matchId||s.bot||s.agent||!s.owner)return
  const {owner,id,name,avatar,stack,buyIn,net,played,wins,lastSeatIndex}=s
  r.departed=(r.departed??[]).filter(p=>p.owner!==owner)
  r.departed.push({owner,id,name,avatar,stack,buyIn,net,played,wins,lastSeatIndex})
}

function release(r,s,now){
  freeSeat(s)
  s.left=true
  s.timedOut=true
  delete s.key
  delete s.reconnectKeys
  const p=playing(r)&&r.game.players.find(p=>p.id===s.id)
  if(p){
    if(!p.folded&&p.stack>0)s.foldOnTurn=true
    if(r.game.actor===s.id)r.until=now
  }else{
    remember(r,s)
    r.seats.splice(r.seats.indexOf(s),1)
  }
}

// The owner is resolved by the server, never taken from a join payload.
export function returningPlayer(r,owner){
  if(!owner||r.local||!r.matchId)return
  return r.seats.find(s=>s.left&&!s.agent&&!s.bot&&s.owner===owner)
    ?? r.departed?.find(s=>s.owner===owner)
}

function seat(r, req, now, bot=false, owner='') {
  const occupied=r.seats.filter(s=>!s.left&&!watching(r,s))
  const agent=!r.local && !bot && req.op==='join' && req.agent===true
  const saved=!agent&&!bot&&returningPlayer(r,owner)
  const seatIndex=vacantSeat(r,req.seatIndex,saved?.lastSeatIndex)
  if(saved){
    const live=find(r,saved.id)
    const s=live??{...saved,bot:false,agent:false}
    if(!live)r.seats.push(s)
    if(r.departed)r.departed=r.departed.filter(p=>p.owner!==owner)
    Object.assign(s,{key:req.key,seen:now,left:false,timedOut:false,sittingOut:false,rejoinHand:r.hand,seatIndex})
    delete s.reconnectKeys
    const p=playing(r)&&r.game.players.find(p=>p.id===s.id)
    if(p&&!p.folded&&p.stack>0)s.foldOnTurn=true
    return s
  }
  const used = new Set(occupied.map(s=>s.avatar))
  let avatar = Number.isInteger(req.avatar) && req.avatar>=0 && req.avatar<9 ? req.avatar : 0
  if (bot || used.has(avatar)) {
    const choices = playerNames.map((_,i)=>i).filter(i=>!used.has(i))
    avatar = choices[Math.floor(Math.random()*choices.length)]
  }
  let name = bot ? playerNames[avatar] : typeof req.name === 'string' && req.name.trim()
  const limit=agent?64:10
  requireThat(name && Array.from(name).length <= limit && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name),'请输入 1 到 '+limit+' 个字的'+(agent?'模型名称':'昵称'))
  const base = name
  const names=new Set([...r.seats,...(r.departed??[])].map(s=>s.name))
  for(let n=2;names.has(name);n++){
    const suffix=(agent?'·':'')+n
    name=Array.from(base).slice(0,limit-suffix.length).join('')+suffix
  }
  const s={id:code(10), name, avatar, bot, agent, stack:r.stack, key:bot?null:req.key, seen:now,seatIndex}
  if(r.hand)s.rejoinHand=r.hand
  resetLedger(r,s)
  r.seats.push(s)
  return s
}

export function createRoom(req, now=Date.now(), local=false) {
  const {bb,stack,level} = req
  requireThat([10,20,50,100].includes(bb) && [1000,2000,5000,10000].includes(stack) && ['easy','normal','hard'].includes(level),'牌桌设置无效')
  const r={room:code(16),local,bb,stack,level,shortDeck:req.shortDeck===true,seats:[],game:null,hand:0,turn:0,until:0,
    minutes:duration(req.minutes===undefined?0:req.minutes),endsAt:0,nextAt:0,paused:false,firstHand:1}
  r.host=seat(r,req,now).id
  return r
}

function startHand(r,now,restartMinutes=null) {
  const participants=players(r)
  requireThat(participants.length>=2,'至少需要 2 人参战才能开局')
  if(!r.hand){
    r.matchId=code(24)
    r.startedAt=now
    r.lastResult=null
    r.firstHand=1
  }
  // A new clock period is still the same game. Keep all former seats, the
  // last hand and the original firstHand boundary used to fetch its history.
  if(restartMinutes!==null){
    r.restartedFrom=r.hand
    r.minutes=restartMinutes
  }
  if(!r.hand||restartMinutes!==null){
    r.endsAt=r.minutes?now+r.minutes*60000:0
    r.paused=false
  }
  for(const s of r.seats)delete s.rejoinHand
  for(const s of participants)if(s.bot&&!s.stack)topUp(r,s)
  const n=participants.length
  // Advance from the last physical button, even if its owner moved or left.
  const next=participants.find(s=>s.seatIndex>(r.buttonSeat??-1))
  const dealer=r.hand===0?participants[n===2?0:n-3]:next??participants[0]
  r.buttonSeat=dealer.seatIndex
  r.game=deal(participants,dealer.id,r.bb,!!r.shortDeck)
  r.hand++
  schedule(r,now)
}

// Save only information that was public at the moment of settlement.
function resultFor(r,at){
  const g=r.game
  const results=g.players.map(p=>{
    const seat=find(r,p.id)
    const shown=g.showdown&&!p.folded
    const won=g.payouts.find(x=>x.id===p.id)?.amount||0
    return {id:p.id,name:seat?.name||'已离座',avatar:seat?.avatar||0,agent:!!seat?.agent,bot:!!seat?.bot,
      total:p.total,won,net:won-p.total,folded:p.folded,cards:shown?[...p.cards]:[],
      handName:p.folded?'弃牌':shown?evaluate([...p.cards,...g.board],!!r.shortDeck).hand:'未摊牌'}
  })
  return {hand:r.hand,round:r.hand-(r.firstHand||1)+1,at,shortDeck:!!r.shortDeck,board:[...g.board],pot:g.pot,showdown:g.showdown,
    players:results,payouts:g.payouts.map(({id,hand,amount})=>({id,hand,amount})),
    log:g.log.map(({id,text})=>({id,text}))}
}

function schedule(r, now) {
  r.turn++
  r.nextAt=0
  const g=r.game
  for(const p of g.players) {
    const s=find(r,p.id)
    if(s) s.stack=p.stack
  }
  const actor = find(r,g.actor)
  if (!actor) {
    r.until=0
    r.lastResult=resultFor(r,now)
    for(const p of r.lastResult.players){
      const s=find(r,p.id)
      if(!s)continue
      s.net=(s.net??0)+p.net
      s.played=(s.played??0)+1
      s.wins=(s.wins??0)+Number(p.net>0)
      s.foldOnTurn=false
    }
    for(const s of r.seats)if(s.left)remember(r,s)
    r.seats=r.seats.filter(s=>!s.left)
    if(!r.paused&&!expired(r,now))r.nextAt=nextDeal(r)
  } else if(actor.foldOnTurn) {
    // Stand up without folding out of turn or forfeiting live all-in chips.
    move(r,{move:'fold'},now)
  } else {
    const reveal=g.log.at(-1)?.kind==='street'
    r.until=actor.left ? now : actor.bot ? now+Math.max(reveal?2000:1000,botDelay()) : actor.agent ? 0 : now+HUMAN_TURN_MS
  }
}

function move(r,req,now,timedOut=false) {
  const index=r.game.log.length
  try { act(r.game,r.game.actor,req.move,req.amount) }
  catch(e) { requireThat(false,e.message) }
  if(timedOut){
    // A check or fold may also append a street, refund or payout.
    const action=r.game.log[index]
    action.timedOut=true
    action.text='超时自动'+action.text
  }
  schedule(r,now)
}

// Online syncs and the local timer use the same turn deadline.
export function tick(r,now=Date.now()) {
  upgradeSeats(r)
  if(r.game&&!r.matchId){
    r.matchId=code(24)
    r.startedAt=now
    if(!playing(r)){
      r.lastResult=resultFor(r,now)
      if(!r.paused)r.nextAt=nextDeal(r)
    }
  }
  if(!playing(r)){
    if(!r.game)return
    if(expired(r,now)){r.nextAt=0;return}
    if(!r.paused&&r.nextAt&&now>=r.nextAt&&players(r).length>=2)startHand(r,now)
    return
  }
  const actor=find(r,r.game.actor)
  // Also clear stale deadlines in rooms created before unlimited Agent turns.
  if(actor.agent&&!actor.left){r.until=0;return}
  if(!actor.left&&(!r.until||now<r.until))return
  const auto=actor.bot ? decide(r.game,r.level) : {move:actor.foldOnTurn||legal(r.game).call?'fold':'check'}
  move(r,auto,now,!actor.bot&&!actor.left&&!actor.foldOnTurn)
}

// Apply the network presence policy before authorizing a reconnect and before
// dealing. Keep only the internal record needed to settle the current hand.
// A player who is already all-in cannot fold and remains eligible for the pot.
export function expireOffline(r,now){
  if(r.local)return
  upgradeSeats(r)
  let evicted=false
  for(const seat of [...r.seats]){
    if(seat.bot||seat.left||!seatExpired(seat,now))continue
    release(r,seat,now)
    evicted=true
  }
  if(!evicted)return
  rotateHost(r,now)
}

function rotateHost(r,now) {
  const current=find(r,r.host)
  if(!current || current.left || seatExpired(current,now)) {
    const next=r.seats.find(s=>!s.bot && !s.agent && !s.left && !seatExpired(s,now))
    if(next) r.host=next.id
    else if(current?.left||!current) r.host=null
    r.observer=find(r,r.host)?.sittingOut?r.host:null
  }
}

// IDs increase in commit order within a room, even for simultaneous sends.
// Keep messages independent from the hand log, settlements and turn counter.
function appendChat(r,sender,text,at){
  const chat=r.chat??[]
  const id=(chat.at(-1)?.id??0)+1
  const {id:from,name,avatar}=sender
  r.chat=[...chat.slice(-39),{id,from,name,avatar,text,at}]
}

function postChat(r,me,value,now){
  const text=typeof value==='string'?value.trim():''
  requireThat(/[^\s\p{Cf}\p{M}]/u.test(text)&&!/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u.test(text),'请输入有效的聊天内容')
  requireThat(Array.from(text).length<=80,'消息最多 80 个字')
  const previous=r.chat?.findLast(m=>m.from===me.id)
  requireThat(!previous||now-previous.at>=650,'发得太快啦，请稍后再发')
  appendChat(r,me,text,now)
}

// The choice belongs to a dealt hand, never to a seat or its public history.
function showCards(r,me,{matchId,hand,mask},now){
  const g=r.game
  requireThat(g&&r.matchId&&matchId===r.matchId&&hand===r.hand,'牌局已变化，请刷新后再试')
  const p=g.players.find(player=>player.id===me.id)
  requireThat(p&&!waiting(r,me),'本手没有你的底牌')
  requireThat(Number.isInteger(mask)&&mask>=0&&mask<=3,'请选择要亮出的底牌')
  if(g.street==='done'){
    requireThat(!g.showdown||p.folded,'本手已自动摊牌')
    const shown=p.showMask??0
    requireThat((mask&shown)===shown,'已亮出的底牌不能收回')
    if(mask===shown)return
    // A new card gets a full viewing window even just before the next deal.
    // Keep this separate from lastResult so payouts and history never replay.
    g.showUntil=Math.max(g.showUntil||0,now+SHOW_MS)
  }
  if(mask)p.showMask=mask
  else delete p.showMask
  if(g.street==='done'&&!r.paused&&!expired(r,now))r.nextAt=nextDeal(r)
}

// Practice reactions depend only on public messages, never on a bot's cards.
export function reactLocally(r,now=Date.now()){
  const last=r.chat?.at(-1)
  if(!r.local||last?.from!==r.host||now-last.at>5000)return
  const bots=r.seats.filter(s=>s.bot&&!s.left)
  if(!bots.length||r.chat.some(m=>m.from!==r.host&&now-m.at<3000))return
  const replies=/你好|大家好|哈[喽啰]/.test(last.text)?['🤝','😀']:
    /好运|🍀/.test(last.text)?['🍀','🤝']:
    /偷鸡|诈唬|😏/.test(last.text)?['😎','🙈','😏']:['👍','😎','😀','👏','🤝']
  const pick=items=>items[Math.floor(Math.random()*items.length)]
  appendChat(r,pick(bots),pick(replies),now)
  return r.chat
}

export function command(r,req,now=Date.now(),owner='') {
  const {op,key}=req
  requireThat(r.closedAt==null,'房主已解散房间')
  upgradeSeats(r)
  if(r.observer&&find(r,r.observer))find(r,r.observer).sittingOut=true
  let me=r.seats.find(s=>s.key===key && !s.left && !s.bot)
  if(!me && op==='join') me=seat(r,req,now,false,owner)
  requireThat(me,'未入座或已离开，请重新加入')
  if(op==='dissolve')return dissolve(r,me,req.matchId,now)
  if(op==='showCards'){
    showCards(r,me,req,now)
    return view(r,me.id,now)
  }
  if(op==='chat'){
    postChat(r,me,req.text,now)
    return view(r,me.id,now)
  }
  if(!r.local&&(op!=='sync'||now-(me.seen??-Infinity)>=SEEN_MS||now<me.seen))me.seen=now
  rotateHost(r,now)
  const running=playing(r)
  if(op==='leave'){
    release(r,me,now)
    if(running&&r.game.actor===me.id)move(r,{move:'fold'},now)
    rotateHost(r,now)
    return {left:true}
  }
  if(op==='observe'){
    requireThat(typeof req.enabled==='boolean','旁观设置无效')
    if(req.enabled){
      freeSeat(me)
      me.sittingOut=true
      if(me.id===r.host)r.observer=me.id
    }else sit(r,me,req.seatIndex)
    const p=running&&r.game.players.find(p=>p.id===me.id)
    if(req.enabled&&p&&!p.folded&&p.stack>0){
      me.foldOnTurn=true
      if(r.game.actor===me.id)move(r,{move:'fold'},now)
    }
  } else if(op==='rebuy'){
    requireThat(req.matchId===r.matchId && canRebuy(r,me),'仅筹码用完且本手已结算时可重新带入')
    sit(r,me,req.seatIndex)
    topUp(r,me)
  } else if(op==='move'){
    requireThat(!waiting(r,me)&&req.turn===r.turn && r.game?.actor===me.id,'当前行动已变化，请等牌桌更新')
    // If the click races the timer, commit just the automatic action. The same
    // player can be first to act again immediately after a street change.
    tick(r,now)
    if(req.turn===r.turn)move(r,req,now)
  } else if(op==='restart'){
    requireThat(!me.agent,'请由真人玩家续局')
    // A second player can click while the first request is being committed.
    // Acknowledge the same renewal without resetting the timer or re-dealing.
    if(req.hand===r.restartedFrom&&r.hand===req.hand+1)return view(r,me.id,now)
    requireThat(req.hand===r.hand,'本手已经开始')
    requireThat(!running&&r.lastResult&&expired(r,now),'本场尚未结束')
    requireThat(now>=nextDeal(r),'请等本手结算展示结束')
    const minutes=r.local&&req.minutes!==undefined?duration(req.minutes):r.minutes
    startHand(r,now,minutes)
  } else if(op!=='sync' && op!=='join') {
    requireThat(!me.agent && me.id===r.host,'请等待房主操作')
    if(op==='pause'){
      requireThat(r.game&&req.hand===r.hand&&typeof req.enabled==='boolean','请刷新牌桌')
      r.paused=req.enabled
      r.nextAt=!r.paused&&!running&&!expired(r,now)?nextDeal(r):0
      if(r.nextAt&&now>=r.nextAt&&players(r).length>=2)startHand(r,now)
    } else if(op==='disconnect'){
      const s=find(r,req.id)
      requireThat(running&&s?.id===r.game.actor&&s.agent&&!s.left&&now-s.seen>OFFLINE_MS&&req.turn===r.turn,'只能移除当前已离线的 Agent')
      release(r,s,now)
      tick(r,now)
    } else {
      requireThat(!running,'牌局进行中，请在本手结束后操作')
      if(op==='duration'){
        requireThat(!r.hand,'开局后不能修改本场时长')
        r.minutes=duration(req.minutes)
      } else if(op==='add') seat(r,{},now,true)
      else if(op==='remove') {
        const s=find(r,req.id)
        requireThat(s && (s.bot || s.agent) && s!==me,'只能手动移除机器人或 Agent，真人离线超过 3 分钟后自动离桌')
        release(r,s,now)
      } else if(op==='start') {
        requireThat(req.hand===r.hand,'本手已经开始')
        requireThat(!r.lastResult||now>=nextDeal(r),'请等本手结算展示结束')
        requireThat(!expired(r,now),'本场时间已到')
        startHand(r,now)
      } else requireThat(false,'未知操作')
    }
  }
  return view(r,me.id,now)
}

// Only explicitly listed fields leave the server.
export function view(r,me,now=Date.now()) {
  upgradeSeats(r)
  const {room,host,local,bb,stack,level,hand,turn,until,game:g}=r
  const agentOnlyHost=isAgentOnlyHost(r,me)
  const agentView=agentOnlyHost && watching(r,find(r,me)) && allAgentHand(r)
  const rejoining=waiting(r,find(r,me))
  const seats=r.seats.filter(s=>!s.left).map(s=>{
    const {id,name,avatar,agent,bot,stack,seen,left,net=0,buyIn=r.stack,played=0,wins=0}=s
    return {id,name,avatar,bot,agent:!!agent,stack,seatIndex:s.seatIndex,lastSeatIndex:s.lastSeatIndex??null,
      offline:!bot&&!local&&(left||now-seen>OFFLINE_MS),left:!!left,
      net,buyIn,played,wins,waitingNext:waiting(r,s),sittingOut:watching(r,s),canRebuy:canRebuy(r,s)}
  })
  const game=g && {
    shortDeck:!!r.shortDeck,
    board:g.board.slice(), runoutFrom:g.runoutFrom, button:g.button, sb:g.sb,bb:g.bb,actor:g.actor,street:g.street,price:g.price,
    pot:g.pot,payouts:g.payouts.slice(),showdown:g.showdown,log:g.log.slice(),
    players:g.players.map(({id,bet,total,action,stack,folded,cards,showMask})=>{
      const automatic=g.showdown&&!folded
      const own=id===me&&!rejoining
      // A departing actor can fold in the very update that releases their seat.
      const avatar=find(r,id)?.avatar??(r.lastResult?.hand===hand?r.lastResult.players?.find(p=>p.id===id)?.avatar:undefined)
      const p={id,avatar,bet,total,action,stack,folded,cards:agentView||own||automatic?cards.slice():[]}
      if(showMask&&!automatic){
        const done=g.street==='done'
        if(own||done)p.showMask=showMask
        if(done)p.shownCards=cards.flatMap((card,index)=>showMask&(1<<index)?[{index,card}]:[])
      }
      return p
    })
  }
  const ended=!!g&&!playing(r)&&expired(r,now)
  const restartAt=ended&&r.lastResult?Math.max(r.endsAt,nextDeal(r)):0
  const nextAt=!ended&&!r.paused&&players(r).length>=2&&(!r.endsAt||r.nextAt<r.endsAt)?r.nextAt||0:0
  return {room,host,me,observer:r.observer??null,local,bb,stack,level,shortDeck:!!r.shortDeck,hand,turn,until,now,seats,game,
    canDissolve:agentOnlyHost,agentView,chat:r.chat??[],
    matchId:r.matchId||null,startedAt:r.startedAt||0,lastResult:r.lastResult||null,
    minutes:r.minutes||0,endsAt:r.endsAt||0,ended,restartAt,nextAt,paused:!!r.paused,round:hand-(r.firstHand||1)+1,
    legal:!rejoining&&g?.actor===me?legal(g):null}
}
