import {memo,useCallback,useMemo,useState,useEffect,useRef} from 'react'
import {playTableSound} from './table-audio.mjs'
import {turnCue} from '../game/turn-clock.mjs'
import {Avatar,Card,Cards} from './art'
import {evaluate} from '../game/rules.mjs'
import {bestFive} from '../game/best-five.mjs'
import {History,Trophy,UsersRound,Eye,Crown,Armchair,Plus} from 'lucide-react'
import {Flights,ChipBank,ChipStack,Wager,useMotion} from './chips'
import {Action} from './actions'
import {money} from '../game/wagers.mjs'
import {places} from './places.mjs'
import {Reaction} from './social'
import {Felt} from './oval'
import {AllInFire,Celebration} from './celebration'
import {PocketChoice} from './pocket-choice'

function useSeconds(s,deadline){
  const [now,time]=useState(()=>Date.now())
  useEffect(()=>{
    if(!deadline)return
    const id=setInterval(()=>time(Date.now()),250)
    return ()=>clearInterval(id)
  },[deadline])
  return Math.max(0,Math.ceil((deadline-s.now-Math.max(0,now-s.received))/1000))
}
export function MatchClock({s}){
  const left=useSeconds(s,s.ended?0:s.endsAt)
  const digits=n=>String(n).padStart(2,'0')
  const label=s.ended?'已结束':!s.endsAt?'不限时':!left?'最后一手':digits(Math.floor(left/60))+':'+digits(left%60)
  return <b className={'timeLeft'+(s.endsAt&&left<=60?' ending':'')} title="本场剩余时间">{label}</b>
}
function NextHand({s,enough}){
  if(s.ended)return '本场结束 · 共 '+s.round+' 手'
  if(!enough)return '等待玩家加入'
  if(s.paused)return '自动发牌已暂停'
  if(!s.nextAt)return s.endsAt?'本场即将结束':'第 '+s.round+' 手结束'
  return '本手结算'
}
function Clock({s,audible=false}){
  const seconds=useSeconds(s,s.until)
  const cue=turnCue(seconds)
  const last=useRef(Infinity)
  useEffect(()=>{
    if(!audible||!cue||seconds>=last.current)return
    last.current=seconds
    playTableSound(cue)
  },[seconds,audible,cue])
  return <span className={'turnSeconds'+(cue?' danger':'')} data-urgent={cue==='urgent'||undefined}>
    <span>{seconds}s</span>
  </span>
}
function Countdown({s}){
  // A sync updates server time, but the animation is already ticking.
  const [duration]=useState(()=>Math.max(0,s.until-s.now+s.received-Date.now()))
  return <i className="countdown" style={{'--clock':duration+'ms'}}/>
}
const Seat=memo(function Seat({s,p,i,moving,bet,shown,refund,open,best,position,board,send,mobile}){
  const g=s.game,me=p.id===s.me,active=p.id===g.actor
  const dealt=g.players.find(x=>x.id===p.id)
  const player=p.waitingNext&&!dealt?.shownCards?.length&&!(g.showdown&&dealt&&!dealt.folded)?null:dealt
  const award=g.payouts.find(x=>x.id===p.id)
  const stack=p.stack-(moving&&award?award.amount:0)-refund
  const win=award&&!moving
  const leader=s.leaders?.some(w=>w.id===p.id)
  const profit=award?award.amount-dealt.total:0
  const label=win?(profit>0?'净赢 +'+money(profit):profit===0?'平分 · 持平':'分池 '+money(award.amount)):p.left?'离开':p.offline?'离线':p.sittingOut?'围观':p.canRebuy?'待带入':!player?'下一手':active?'行动中':player.action
  const n=moving?bet:dealt?.bet
  const faceUp=me||s.agentView||!moving||shown
  const showing=g.street==='done'&&!!player?.shownCards?.length
  const automatic=g.showdown&&!player?.folded
  const canPick=me&&!p.waitingNext&&player?.cards.length===2&&!automatic
  const status=active?'active':win?'winner':player?.folded?'folded':''
  const message=s.chat?.findLast(m=>m.from===p.id)
  const handName=!me&&player?.cards.length===2&&!player.folded&&faceUp&&board.length>=3&&!moving?evaluate([...player.cards,...board],s.shortDeck).hand:null
  const showLabel=label&&(!showing||me||win)&&(!g.showdown||win||player?.folded||label==='全下'||!player)
  const blind=p.id===g.sb?'SB':p.id===g.bb?'BB':null
  // During the public runout, keep the cards and the leading hand unobstructed.
  // A player who was refunded chips still needs their real balance here.
  const allInBalance=mobile&&s.runout&&showLabel&&label==='全下'&&stack===0
  const pushed=!(mobile&&s.runout)&&player&&!player.folded&&(g.street!=='done'||moving)
    &&(player.action==='全下'||(player.stack===0&&player.total>0)||(s.runout&&g.log.some(e=>e.id===p.id&&e.allIn)))
  return <><Wager amount={n} id={p.id} i={i} style={position.wager}/><div style={position.seat} data-seat={p.seatIndex} data-edge={position.edge} className={'seat pos'+i+' '+status+(me?' mine':'')+(leader?' leading':'')}>
    {/* A chat id can equal the hand number. Keep these sibling keys distinct
        so a new deal always unmounts the previous cards and reveal controls. */}
    {player&&<div key={'hand:'+s.matchId+':'+s.hand} data-point={'h'+p.id} className={'hand'+(!me&&(player.cards.length===2||showing)?' exposed':'')+(showing?' volunteered':'')} aria-hidden={player.folded&&!me&&!s.agentView&&!showing}>
      {[0,1].map(j=>{
        const publicCard=showing&&player.shownCards.find(c=>c.index===j)?.card
        const face=publicCard||(faceUp&&player.cards[j])
        const reveal=!!publicCard||(!me&&!s.agentView&&automatic)
        return <Card key={j+(reveal?'-reveal':'')} face={face} back={!me} compact={mobile} best={best} reveal={reveal}/>
      })}
      {canPick&&<PocketChoice s={s} player={player} send={send}/>}
      {showing&&!me?<span className="handName voluntaryLabel"><span>{player.folded?'弃牌后':''}</span>秀牌</span>:handName&&<span className="handName">{handName}</span>}
      {win&&me&&g.showdown&&<ChipBank compact/>}
    </div>}
    <button className={'badge'+(pushed&&!win?' pushed':'')} onClick={()=>open('seat:'+p.id)} title={(p.seatIndex+1)+' 号位 · 查看'+p.name+'的本局输赢'} aria-label={p.name+'，查看本局输赢'} data-point={'s'+p.id}>
      {pushed&&!win&&<AllInFire key={'fire'+s.hand}/>}
      {win&&profit>0&&<Celebration key={s.hand} net={profit} bb={s.bb} state={s}/>}
      {active&&!p.bot&&!p.agent&&s.until>0&&<Countdown key={s.turn} s={s}/>}
      {me&&active&&s.until>0&&<span className="clockDial"><Clock key={s.turn} s={s} audible/></span>}
      <Avatar n={p.avatar}/>
      <span className="who">
        <b title={p.name} className={p.name.length>=8?'longName':undefined}>{me?'你 · '+(p.seatIndex+1)+'号位':p.name}</b>
        <span className={allInBalance?'allInBalance':undefined}>{allInBalance?'全下':money(stack)}</span>
      </span>
      {g.button===p.id&&<em className="dealer">D</em>}
      {blind&&p.id!==g.button&&<em className="blindMarker">{blind}</em>}
      {p.bot&&<small>AI</small>}
      {p.agent&&<small className="agentTag">Agent</small>}
    </button>
    {showLabel&&!allInBalance&&<span key={label} className={'tag '+(label==='全下'?'allin':label==='加注'||label==='下注'?'betting':label==='跟注'?'calling':'')}>{label}{active&&!me&&!p.bot&&!p.agent&&s.until>0&&<Clock s={s}/>}</span>}
    {message&&<Reaction key={'chat:'+message.id} message={message} s={s}/>}
  </div></>
})

function AgentWatch({actor,game,board,children}){
  const player=game.players.find(p=>p.id===actor?.id)
  const cards=player?.cards
  const hand=cards?.length===2&&board.length>=3?evaluate([...cards,...board],game.shortDeck).hand:null
  return <div className="waiting watchBar agentWatch">
    {cards?.length===2&&<Cards cards={cards}/>}
    <div className="watchActor">
      <strong title={actor?.name}>{actor?.name}</strong>
      <span>{actor?.offline?'已离线':'行动中'}{hand&&' · '+hand}</span>
    </div>
    {children}
  </div>
}

function Runout({s,find}){
  const {board,players}=s.game
  const live=players.filter(p=>!p.folded&&p.cards.length===2)
  return <div className={'showHands'+(live.length>4?' crowded':'')} style={{'--cols':Math.min(4,live.length)}}>
    {live.map(p=>{
      const member=find(p.id),unseated=member?.seatIndex==null
      const leader=s.leaders?.some(w=>w.id===p.id)
      const name=member?.name??s.lastResult?.players.find(m=>m.id===p.id)?.name
      return <div key={p.id} data-unseated={unseated||undefined} className={leader?'topHand':''}>
        {leader&&<Crown size={17} aria-label="最大牌"/>}
        <span>{p.id===s.me?'你':name||'已离座'}</span>
        {(unseated||live.length<=4)&&<Cards cards={p.cards}/>}
        <b>{board.length<3?'已亮牌':evaluate([...p.cards,...board],s.shortDeck).hand}</b>
      </div>
    })}
  </div>
}

const Board=memo(function Board({s,frame,board,best,combo,mobile}){
  const g=s.game
  const pot=frame?frame.pot:g.pot
  const allIn=g.runoutFrom!=null||(g.showdown&&g.log.some(item=>item.allIn))
  const reveal=!frame&&(s.runout||g.street==='done'&&g.showdown)
  const winner=s.leaders?.[0]??g.payouts[0]
  const stage=g.street==='done'&&!frame?'结算':({0:'翻牌前',3:'翻牌',4:'转牌',5:'河牌'}[board.length]||'翻牌')
  return <div className={'board'+(reveal?' showing':'')}>
    <div className="pot" data-point="pot">
      {/* Keep the bank mounted. Only the number below should restart on a bet. */}
      {pot>0&&<span className="potStacks" aria-hidden="true"><ChipStack n={pot}/><ChipBank amount={pot}/></span>}
      {reveal&&<strong className="showRibbon">{s.leaders?(s.leaders.length>1?'并列最大':'最大牌'):(allIn?'全下摊牌':'摊牌')}</strong>}
      底池 <b key={pot}>{money(pot)}</b>
    </div>
    <div className="flop" key={s.hand}>{Array.from({length:5},(_,j)=><Card key={board[j]||j} face={board[j]} compact={mobile} best={best}/>)}</div>
    <div className="stage">{s.leaders?'最大牌型':reveal&&winner?'获胜牌型':stage}{combo&&<b>{combo}</b>}</div>
  </div>
})


function usePositions(watch){
  return useMemo(()=>Array.from({length:8},(_,i)=>places(8,i,watch)),[watch])
}

const OpenSeat=memo(function OpenSeat({position,index,choosing,busy,pick}){
  const label=(index+1)+' 号位'
  return <button type="button" className={'openSeat'+(choosing?' available':'')}
    style={position.seat} data-seat={index} disabled={busy}
    aria-label={choosing?'坐到 '+label:label+'，空座，站起后可换座'}
    title={choosing?'坐到 '+label:'站起围观后可换座'} onClick={()=>pick(index)}>
    {choosing?<Plus aria-hidden="true"/>:<Armchair aria-hidden="true"/>}
    <span>{index+1} 号{choosing?'入座':'位'}</span>
  </button>
})

function useBest(visible,shortDeck){
  // A hand has at most seven two-character codes. Cache across bets, chat
  // and motion ticks even when the server serializes fresh arrays.
  return useMemo(()=>{
    if(!visible)return {best:null,combo:null}
    const five=bestFive(visible.match(/../g),shortDeck)
    return {best:new Set(five),combo:evaluate(five,shortDeck).hand}
  },[visible,shortDeck])
}

function ContinueGame({session,enough,self,sitButton}){
  const {state:s,open,send,busy,skin}=session
  const delay=useSeconds(s,s.restartAt||s.now)
  if(self.agent)return <b>等待真人续局</b>
  return <div className="dealControls continueGame">
    {(self.canRebuy||self.sittingOut)&&sitButton}
    {enough?<button className="big gold" disabled={busy||delay>0}
      title="沿用原房间、剩余筹码与累计输赢"
      onClick={()=>s.local?open('restart'):send('restart')}>再来一局{delay>0?' · '+delay+'s':''}</button>
      :!self.canRebuy&&!self.sittingOut&&<button className="quiet" onClick={()=>open('members')}>等待玩家 · 邀请</button>}
  </div>
}

export function Table({session,mobile=false}){
  const {state:s,open,send,busy,skin}=session
  const frame=useMotion(session)
  const [editor,edit]=useState({})
  const mode=editor.turn===s.turn?editor.mode:'quick'
  const g=s.game, done=g.street==='done'
  const find=id=>s.seats.find(x=>x.id===id)
  const actor=find(g.actor)
  const self=find(s.me)
  // The physical order never compacts. Only rotate the view for the person
  // taking a seat. A spectator continues to look from their last seat.
  const anchor=self.seatIndex??self.lastSeatIndex??0
  const occupied=new Map(s.seats.filter(p=>Number.isInteger(p.seatIndex)&&!p.left).map(p=>[p.seatIndex,p]))
  const enough=s.seats.filter(p=>!p.sittingOut&&!p.left&&(p.bot||p.stack>0)).length>=2
  const rebuy=self.canRebuy
  const watching=self.sittingOut
  const full=watching&&occupied.size>=8
  const sit=useCallback(index=>{
    if(!watching&&index!=null)return open('stand')
    if(rebuy)return open(index==null?'rebuy':'rebuy:'+index)
    return send('observe',{enabled:false,seatIndex:index})
  },[watching,rebuy,send,open])
  const sitButton=<button className="quiet returnSeat" disabled={busy||full} onClick={()=>sit()}>{full?'座位已满':rebuy?'重新带入 '+money(s.stack):'自动入座'}</button>
  const me=self.waitingNext?null:g.players.find(p=>p.id===s.me)
  const count=frame?.count??g.board.length
  const board=useMemo(()=>g.board.slice(0,count),[g.board,count])
  const positions=usePositions(s.agentView)
  // Only score visible cards. At showdown prefer our own share of a split,
  // otherwise switch to the revealed winner and identify them in the summary.
  const winners=s.leaders||(done&&!frame&&g.showdown?g.payouts:[])
  const payout=winners.find(w=>w.id===s.me)??winners[0]
  const focus=payout?g.players.find(p=>p.id===payout.id):me
  const {best,combo}=useBest(focus&&!focus.folded&&focus.cards.length===2&&count>=3?focus.cards.concat(board).join(''):'',s.shortDeck)
  const lastMove=frame?.action
  const previous=s.lastResult
  const lastWin=frame?.opening&&previous?.players.filter(p=>p.won).map(p=>p.name+' '+(p.handName==='未摊牌'?'未摊牌获胜':p.handName)+' · '+money(p.won)).join(' / ')
  const motionText=lastMove?(find(lastMove.id)?.name||'玩家')+' '+lastMove.text:frame?.opening?(lastWin?'上手 '+lastWin:'第 '+s.round+' 手 · 盲注 '+s.bb/2+' / '+s.bb):'底池 '+money(frame?.pot||0)
  const status=s.agentView?g.players.filter(p=>!p.folded).length+' 人在局':rebuy?'筹码已用完':watching?'正在围观':!me?'下一手加入':s.legal?'轮到你行动':(actor?.name||'对手')+' 正在思考…'
  const invested=(mobile&&me?.bet>=100?'已投 ':'本轮已投入 ')+money(me?.bet||0)
  const prompt=mode==='custom'?invested:mode==='callAll'?'确认跟注':s.legal?.canRaise?(g.price?'快捷加注至':'快捷下注')+' · 点金额即下':status
  return <main className="game" data-agent-view={s.agentView||undefined} data-table={skin} data-choosing={watching||undefined}>
    <div className="play">
      <div className="arena" data-players={occupied.size} data-capacity="8">
        <Felt skin={skin}/>
        <Board s={s} frame={frame} board={board} best={best} combo={combo??payout?.hand} mobile={mobile}/>
        {positions.map((position,i)=>{
          const index=(anchor+i)%8
          const p=occupied.get(index)
          if(!p)return <OpenSeat key={'open:'+index} index={index} position={position} choosing={watching}
            busy={busy||s.runout} pick={sit}/>
          return <Seat board={board} key={p.id} best={p.id===focus?.id?best:null} open={open} p={p} s={s} send={p.id===s.me?send:null}
            moving={!!frame} bet={frame?.bets[p.id]} shown={frame?.shown} refund={frame?.pendingRefund?.id===p.id?frame.pendingRefund.amount:0}
            position={position} i={i} mobile={mobile}/>
        })}
        <Flights plan={session.plan}/>
      </div>
    </div>
    <div className="dock">
      {!mobile&&best&&<div className="bestFive" aria-live="polite"><b><Crown aria-hidden="true"/><span>{payout&&focus.id!==s.me?(find(focus.id)?.name||'赢家'):'最佳五张'}</span>{combo}</b>
        <div>{Array.from(best,face=><Card key={face} face={face} back/>)}</div>
      </div>}
      <div className="dockTop">
        <div className="seatMenu">
          <button onClick={()=>open('members')} title={s.local?'牌桌成员与座位':'牌桌成员、座位与邀请'}
            aria-label={'牌桌成员，已坐 '+occupied.size+'/8'+(s.local?'':'，邀请好友')}><UsersRound size={18}/>{mobile&&!watching&&'成员 '}{occupied.size}/8</button>
          {!mobile&&!s.runout&&!watching&&<button onClick={()=>open('stand')}><Eye size={16}/>站起围观</button>}
          {watching&&!s.ended&&<b>{s.agentView?<><Eye size={15}/>明牌观战</>:'围观中'}</b>}
        </div>
        <span aria-live="polite">
          <span className="turnPrompt">{s.runout?(s.leaders?(s.leaders.length>1?'并列最大':'最大牌 · '+s.leaders[0].hand):g.runoutFrom!=null?'全下摊牌':'摊牌比大小'):done?<NextHand s={s} enough={enough}/>:frame?(frame.phase||'行动中…'):s.legal&&mode==='quick'?<><span className="widePrompt">{prompt}</span><span className="shortPrompt" title={prompt}>轮到你</span></>:prompt}</span>
          {!done&&s.until>0&&!actor?.bot&&!actor?.agent&&<Clock key={s.turn} s={s}/>}
        </span>
        <button onClick={()=>open('log')} title="查看每一手的胜负和牌型"><History size={18}/>战报{previous?' '+previous.round:''}</button>
      </div>
      {s.runout?<Runout s={s} find={find}/>:done?<div className="settled">
        <div className="wins">{g.payouts.map(w=><span key={w.id}><Trophy size={17}/>{find(w.id)?.name||previous?.players.find(p=>p.id===w.id)?.name||'已离座'} 获得 {money(w.amount)} · {w.hand}</span>)}</div>
        {s.ended?<ContinueGame session={session} enough={enough} self={self} sitButton={sitButton}/>:
        (rebuy||watching)?<div className="dealControls">{sitButton}</div>:s.me===s.host?<div className="dealControls">
          {!enough?<button className="quiet" onClick={()=>open('members')}>管理成员</button>:
          s.nextAt||s.paused?<button className="quiet" disabled={busy} onClick={()=>send('pause',{enabled:!s.paused})}>{s.paused?'恢复发牌':'暂停发牌'}</button>:
          !s.endsAt?<button className="big gold" disabled={busy} onClick={()=>send('start')}>下一手</button>:null}
        </div>:null}
      </div>:s.agentView?<AgentWatch actor={actor} game={g} board={board}>{sitButton}</AgentWatch>:(rebuy||watching)?<div className="waiting watchBar">
        {watching&&me&&!me.folded&&me.stack===0&&me.cards.length===2?<><Cards cards={me.cards}/><span>全下待结算</span></>:
          <span>{watching&&!full?'点选空位入座，下一手加入':(actor?.name||'对手')+' 正在思考…'}</span>}{sitButton}
      </div>:!me?<div className="waiting"><Armchair size={20}/>已坐到 {self.seatIndex+1} 号位，下一手加入</div>:s.legal&&!frame?<Action key={s.turn} session={session} mobile={mobile} mode={mode} change={mode=>edit({turn:s.turn,mode})}/>:<div className="waiting">
        <span className="dots">● ● ●</span>{frame?<span>{motionText}</span>:actor?.agent&&actor.offline&&s.me===s.host?<button className="quiet" onClick={()=>open('members')}>Agent 已离线 · 管理成员</button>:g.log.slice(-1).map(x=><span key={g.log.length}>{x.id?find(x.id)?.name:'公共牌'}　{x.text}</span>)}
      </div>}
    </div>
  </main>
}
