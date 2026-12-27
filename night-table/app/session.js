import {LEGACY_SITE_URL} from './host-mode.mjs'
import {useState,useEffect,useRef,useEffectEvent} from 'react'
import {createRoom,command,reactLocally,tick,view} from '../game/room.mjs'
import {motionPlan} from '../game/motion.mjs'
import {showdownClock,revealView} from '../game/showdown.mjs'
import {useJournal} from './journal.js'
import {who} from './library.js'
import {defaultMix,unlockTableAudio,playTableSound,muteTableAudio,setTableMix,setTablePlaying,setTablePressure,hasLiveAllIn} from './table-audio.mjs'
import {DEFAULT_SKIN,normalizeSkin} from './skins.mjs'

export const siteUrl=LEGACY_SITE_URL
export const levelNames={easy:'简单',normal:'普通',hard:'困难'}
export function roomCode(text){
  return (text.split(/[?&#]room=/i).pop()||'').split(/[?#&]/)[0].trim().replace(/[- ]/g,'').toUpperCase()
}
const read=(key,def)=>{try{return JSON.parse(localStorage.getItem('owl-'+key))??def}catch{return def}}
const save=(key,data)=>{try{localStorage.setItem('owl-'+key,JSON.stringify(data))}catch{}}
const newKey=()=>Array.from(crypto.getRandomValues(new Uint8Array(20)),x=>x.toString(16).padStart(2,'0')).join('')
async function request(data){
  const res=await fetch('/api/table',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(11000)})
  const reply=await res.json()
  if (!res.ok) throw Object.assign(new Error(reply.error), {status:res.status,dissolved:reply.dissolved===true})
  if (!reply.room&&!reply.left) throw Error()
  return reply
}

// Clock labels advance locally. Keep their original anchor across network jitter,
// but correct larger drift (for example, after a tab was suspended). Compare the
// full public view recursively since chat, seat changes and pauses do not advance the turn.
function sameValue(a,b,root=false){
  if(Object.is(a,b))return true
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false
  if(Array.isArray(a)!==Array.isArray(b))return false
  if(Array.isArray(a)){
    if(a.length!==b.length)return false
    for(let i=0;i<a.length;i++)if(!sameValue(a[i],b[i]))return false
    return true
  }
  let count=0
  for(const key of Object.keys(a)){
    if(root&&(key==='now'||key==='received'||key==='sig'))continue
    if(a[key]!==undefined){
      if(!Object.hasOwn(b,key)||!sameValue(a[key],b[key]))return false
      count++
    }
  }
  for(const key of Object.keys(b)){
    if(root&&(key==='now'||key==='received'||key==='sig'))continue
    if(b[key]!==undefined)count--
  }
  return count===0
}
export function unchangedPoll(current,next,received){
  if(current.turn!==next.turn||Math.abs(received-next.now-(current.received-current.now))>350)return false
  return sameValue(current,next,true)
}
export const retryDelay=retries=>Math.min(15000,1200*2**Math.min(4,Math.max(0,retries|0)))
export function pollDelay(s){
  const normal=s.game?.actor?560:s.game?.street==='done'&&s.nextAt?360:1400
  const due=s.game?.actor?s.until:s.nextAt||(!s.ended&&s.endsAt)
  if(s.nextAt&&s.nextAt<=s.now)return 0
  return due?Math.min(normal,Math.max(60,due-s.now+8)):normal
}
export function useSession(agentRoom=''){
  const [profile,setProfile]=useState({name:'夜猫玩家',avatar:0})
  const [state,setState]=useState(null)
  const [echo,setEcho]=useState(null)
  const [modal,open]=useState('')
  const [sound,setSound]=useState(true)
  const [mix,mixState]=useState(defaultMix)
  const [skin,setSkin]=useState(DEFAULT_SKIN)
  const [invite,setInvite]=useState('')
  const [returning,setReturning]=useState(null)
  const [lastRoom,setLastRoom]=useState('')
  const [alert,message]=useState('')
  const [bad,setBad]=useState(false)
  const [busy,setBusy]=useState(false)
  const [dissolved,setDissolved]=useState(false)
  const ctx=useRef({seq:0,showSeq:0,retry:0,locked:false})
  const ref=ctx.current
  const journal=useJournal(request,notify,agentRoom)
  const storageName=id=>(agentRoom?'owl-agent-':'owl-')+id
  function notify(msg){
    clearTimeout(ref.timer);message(msg);ref.timer=setTimeout(()=>message(''),3200)
  }
  function updateProfile(next){
    save('profile',next);setProfile(next)
  }
  function audioToggle(){
    save('sound',!sound);setSound(!sound);ref.play=!sound
    if(!sound){unlockTableAudio();playTableSound('turn')}
    else muteTableAudio()
  }
  function adjustMix(part,value){
    const next={...mix,[part]:value}
    save('mix',next)
    mixState(next)
    setTableMix(next)
  }
  function changeSkin(next){
    const valid=normalizeSkin(next)
    save('skin',valid)
    setSkin(valid)
  }
  const inGame=!!state?.game&&!agentRoom
  useEffect(()=>{
    const refresh=()=>setTablePlaying(inGame&&!document.hidden)
    refresh()
    document.addEventListener('visibilitychange',refresh)
    return ()=>{document.removeEventListener('visibilitychange',refresh);setTablePlaying(false)}
  },[inGame])
  function apply(next,played){
    const prev=ref.state
    if(next?.local&&next.nextAt&&next.nextAt<=Date.now()){
      tick(ref.offline)
      next=view(ref.offline,next.me)
    }
    if(next)journal.update(next,ref.key)
    if(next?.game && next.turn!==prev?.turn){
      if(prev?.room===next.room&&prev.hand===next.hand&&prev.legal){
        const action=next.game.log[prev.game.log.length]
        if(action?.timedOut&&action.id===next.me)notify(action.text)
      }
      ref.plan=motionPlan(prev,next)
      if(played&&ref.plan){
        const index=ref.plan.cues.findIndex(x=>x.kind===played&&x.id===next.me)
        if(index>=0)ref.plan.cues.splice(index,1)
      }
    }
    if(!next?.game)ref.plan=null
    if(next)next.received=Date.now()
    ref.retry=0
    ref.state=next;setState(next);setBad(false)
  }
  function setRoom(id){
    if(agentRoom)return
    if(location.protocol!=='file:'){
      const url=new URL(location.href)
      if(id) url.searchParams.set('room',id)
      else url.searchParams.delete('room')
      history.replaceState(null,'',url)
    }
  }
  function reset(lastResult,closed=false){
    const saved=journal.finish(ref.state,lastResult,closed)
    const room=ref.state?.room||agentRoom
    if(!agentRoom&&!ref.offline)setLastRoom(!closed&&ref.state?.matchId?room:'')
    setReturning(null)
    if(room&&!ref.offline){
      try{sessionStorage.removeItem(storageName(room))}catch{}
    }
    if(agentRoom&&closed)setDissolved(true)
    ref.seq++
    ref.showSeq++
    ref.retry=0
    clearTimeout(ref.reaction);setEcho(null)
    ref.offline=null;ref.key=null;ref.locked=false
    setBusy(false);setInvite('');setRoom('');apply(null);open('')
    return saved
  }
  function finishClosed(result){
    const saved=reset(result?.lastResult,true)
    notify(result?`房间已解散，已移出 ${result.removedAgents} 个 Agent`:'房主已解散房间')
    return saved
  }
  function close(){
    if (!state && modal==='join'){setRoom('');setInvite('');setReturning(null)}
    open('')
  }
  useEffect(()=>{
    const activate=()=>{if(ctx.current.play)unlockTableAudio()}
    document.addEventListener('pointerdown',activate)
    document.addEventListener('keydown',activate)
    return ()=>{document.removeEventListener('pointerdown',activate);document.removeEventListener('keydown',activate)}
  },[])
  const restore=useEffectEvent(()=>{
    setProfile(read('profile',profile))
    if(!agentRoom)who()
    ref.play=read('sound',true)
    setSound(ref.play)
    setSkin(normalizeSkin(read('skin',DEFAULT_SKIN)))
    const savedMix=read('mix',null)
    if(savedMix){
      const restored={...defaultMix}
      for(const part of Object.keys(defaultMix)){
        if(Number.isFinite(savedMix[part]))restored[part]=Math.max(0,Math.min(1,savedMix[part]))
      }
      mixState(restored)
      setTableMix(restored)
    }
    const id=agentRoom||new URL(location.href).searchParams.get('room')
    if(id){
      setInvite(id)
      let key
      try{key=sessionStorage.getItem(storageName(id))}catch{}
      if(!agentRoom){
        // A room link is only an invitation. Ask for an existing human seat
        // first; a visitor without one must still explicitly choose to join.
        ref.key=key||newKey()
        send('resume',{room:id})
      }else if(key){
        ref.key=key
        send('sync',{room:id})
      }
    } else if(new URL(location.href).searchParams.get('archive')==='1'){
      open('archive')
      history.replaceState(null,'',location.pathname)
    } else if(new URL(location.href).searchParams.get('create')==='1'){
      open('online')
      history.replaceState(null,'',location.pathname)
    }
  })
  useEffect(()=>{
    const current=ctx.current
    // Restore the room once the client mount is stable, including Strict Mode.
    let cancelled=false
    queueMicrotask(()=>{if(!cancelled)restore()})
    return ()=>{cancelled=true;current.seq++;current.locked=false;clearTimeout(current.timer);clearTimeout(current.reaction)}
  },[agentRoom])
  // Chat never acquires the action lock or resets polling, turn or reveal timers.
  // A late acknowledgement can update messages only, not the current hand.
  async function chat(text){
    const current=ref.state
    if(!current)return {error:'请先进入牌桌'}
    const {room,me,local}=current
    const req={op:'chat',room,key:ref.key,text}
    const practice=ref.offline
    function show(messages){
      if(ref.state?.room!==room||ref.state.me!==me||!messages?.length)return
      setEcho(previous=>previous?.room===room&&previous.chat.at(-1).id>=messages.at(-1).id
        ?previous:{room,chat:messages})
    }
    try{
      const result=local?command(practice,req):await request(req)
      show(result.chat)
      if(local){
        clearTimeout(ref.reaction)
        ref.reaction=setTimeout(()=>{
          if(ref.offline===practice)show(reactLocally(practice))
        },800+Math.random()*600)
      }
      return {ok:true}
    }catch(e){
      return {error:e.publicMessage||(e.status?e.message:'消息未发出，请重试')}
    }
  }
  async function show(details){
    const current=ref.state
    if(!current)return {error:'请先进入牌桌'}
    const {room,matchId,hand}=current
    const practice=ref.offline
    const req={op:'showCards',room,matchId:details.matchId??matchId,hand:details.hand??hand,mask:details.mask,key:ref.key}
    const seq=++ref.showSeq
    try{
      const next=practice?command(practice,req):await request(req)
      if(seq===ref.showSeq&&ref.offline===practice&&ref.state?.room===room&&ref.state.matchId===next.matchId&&ref.state.hand===next.hand&&next.turn>=ref.state.turn){
        apply(next)
      }
      return next
    }catch(e){
      if(e.dissolved){await finishClosed();return {left:true,dissolved:true,ended:true}}
      const error=e.publicMessage||(e.status?e.message:'网络连接失败，请重试')
      notify(error)
      return {error}
    }
  }
  async function send(op,details={}){
    if(op==='chat')return chat(details.text)
    if(op==='showCards')return show(details)
    if(ref.locked)return {error:'正在处理上一步，请稍后重试'}
    const seq=++ref.seq
    ref.locked=true;setBusy(true)
    const current=ref.state
    let lastResult
    try {
      if(op==='resume'&&!ref.key)ref.key=newKey()
      if(op==='create'||op==='join'||op==='local'){
        if(!agentRoom||!ref.key)ref.key=newKey()
        if(agentRoom)try{sessionStorage.setItem(storageName(agentRoom),ref.key)}catch{}
        if(ref.play)unlockTableAudio()
      }
      const req={op,room:current?.room,turn:current?.turn,hand:current?.hand,...details,key:ref.key}
      let played
      // Near zero, play the confirmed action only. A last-moment all-in may
      // arrive too late, or the browser may just have resumed a suspended tab.
      if(op==='move'&&ref.play&&current?.legal&&req.turn===current.turn&&
        (!current.until||current.until-current.now-(Date.now()-current.received)>1000)){
        const {call,max,canRaise}=current.legal
        const {stack,avatar}=current.seats.find(p=>p.id===current.me)??{}
        if(req.move==='check'&&!call)played='check'
        else if((req.move==='raise'&&canRaise&&req.amount===max)||(req.move==='call'&&call===stack))played='allin'
        if(played)playTableSound(played,stack,current.bb,played,current.me,avatar)
      }
      if(op==='local'){
        const r=createRoom(req,Date.now(),true)
        for(let i=0;i<req.count;i++) command(r,{op:'add',key:ref.key})
        ref.offline=r
        apply(command(r,{op:'start',key:ref.key,hand:0}))
      } else if(ref.offline) {
        if(op!=='leave')apply(command(ref.offline,req),played)
      } else {
        const next=await request(req)
        if(seq!==ref.seq)return
        if(op==='resume'&&next.unseated){
          ref.key=null
          setInvite(next.room)
          setReturning(next.returning??null)
          open('join')
          return next
        }
        if(next.dissolved){
          await finishClosed(next)
          return next
        }
        if(op==='leave')lastResult=next.lastResult
        if(op!=='leave'){
          if(next.room!==current?.room){
            try{sessionStorage.setItem(storageName(next.room),ref.key)}catch{}
            setRoom(next.room)
          }
          apply(next,played)
          if(!agentRoom&&(op==='resume'||op==='join')){
            const me=next.seats.find(p=>p.id===next.me)
            if(me?.waitingNext)notify(me.name+' · 已恢复筹码和战绩'+(me.canRebuy?'，可重新带入':next.ended?'':'，下一手加入'))
            else if(me&&(op==='resume'||next.game?.players.some(p=>p.id===next.me)))notify('已回到原座位 · '+me.name)
            setReturning(null)
          }
        }
      }
      if(op==='leave')await reset(lastResult)
      else if(!['add','remove','observe','pause','showCards'].includes(op))open('')
      return op==='leave'?{left:true}:ref.state
    } catch(e) {
      if(seq!==ref.seq)return
      if(e.dissolved){
        await finishClosed()
        return {left:true,dissolved:true,ended:true}
      }
      if(op==='leave'&&!agentRoom)return reset()
      if((op==='sync'||op==='resume')&&!agentRoom)open('join')
      const error=e.publicMessage||(e.status?e.message:'网络连接失败，请重试')
      notify(error)
      return {error}
    } finally {
      if(seq===ref.seq){setBusy(false);ref.locked=false}
    }
  }
  const poll=useEffectEvent(()=>{
    if(!state)return
    let stop=false, timer
    const sync=async()=>{
      const seq=ref.seq
      let delay=bad?retryDelay(ref.retry):950
      if(!ref.locked){
        try {
          if(state.local){
            tick(ref.offline)
            apply(view(ref.offline,state.me))
          } else {
            const next=await request({op:'sync',room:state.room,key:ref.key,...(!agentRoom&&!bad&&state.sig?{sig:state.sig}:{})})
            if(!stop&&seq===ref.seq){
              ref.retry=0
              // Agent tools expose server time, even between actions.
              if(!agentRoom&&next.unchanged){
                const received=Date.now()
                if(!bad&&Math.abs(received-next.now-(state.received-state.now))<=350){
                  journal.update(state,ref.key)
                  delay=pollDelay({...state,now:next.now})
                }else apply({...state,now:next.now,sig:next.sig})
              }else if(!agentRoom&&!bad&&unchangedPoll(state,next,Date.now())){
                journal.update(next,ref.key)
                delay=pollDelay(next)
              }else apply(next)
            }
          }
        } catch(e) {
          if(stop||seq!==ref.seq)return
          if(e.dissolved){finishClosed();return}
          if([400,404].includes(e.status)){
            reset()
            if(e.status===400&&!agentRoom&&state.matchId){
              setInvite(state.room)
              send('resume',{room:state.room})
            }else notify(e.message)
            return
          }
          ref.retry=(ref.retry||0)+1
          delay=retryDelay(ref.retry)
          setBad(true)
        }
      }
      if(!stop)timer=setTimeout(sync,delay)
    }
    const schedule=ms=>{
      if(stop)return
      clearTimeout(timer)
      timer=setTimeout(sync,ms)
    }
    const wake=()=>{
      if(!document.hidden&&!state.local)schedule(25)
    }
    if(state.local){
      const wakeAt=state.game?.actor?state.until:state.nextAt||(!state.ended&&state.endsAt)
      if(wakeAt)timer=setTimeout(sync,Math.max(15,wakeAt-Date.now()+5))
    }else{
      timer=setTimeout(sync,bad?retryDelay(ref.retry):pollDelay(state))
      document.addEventListener('visibilitychange',wake)
      window.addEventListener('online',wake)
    }
    return ()=>{
      stop=true;clearTimeout(timer)
      document.removeEventListener('visibilitychange',wake)
      window.removeEventListener('online',wake)
    }
  })
  useEffect(()=>poll(),[state,bad])
  const revealed=useReveal(state)
  const pressure=inGame&&hasLiveAllIn(revealed?.game)
  useEffect(()=>{setTablePressure(pressure)},[pressure])
  const display=echo&&echo.room===revealed?.room&&echo.chat.at(-1).id>(revealed.chat?.at(-1)?.id??0)
    ?{...revealed,chat:echo.chat}:revealed
  const visibleJournal=display?.runout&&journal.match?{...journal,match:{...journal.match,
    hands:journal.match.hands.filter(h=>h.hand<display.hand)}}:journal
  return {profile,updateProfile,state:display,modal,open,close,send,busy,sound,audioToggle,mix,adjustMix,skin,changeSkin,bad,dissolved,invite,lastRoom,returning,alert,notify,plan:ref.plan,journal:visibleJournal}
}

function useReveal(state){
  const [now,redraw]=useState(()=>Date.now())
  const at=state?.game?.street==='done'&&state.lastResult
    ?state.received+state.lastResult.at-state.now:0
  const timing=showdownClock(state?.game)
  useEffect(()=>{
    if(!at||!timing.land)return
    const timers=[]
    const refresh=()=>redraw(Date.now())
    for(const beat of [...timing.flips,timing.lead,timing.land]){
      const delay=at+beat-Date.now()
      if(delay>=-15)timers.push(setTimeout(refresh,Math.max(1,delay+2)))
    }
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      timers.forEach(clearTimeout)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[at,timing.flips,timing.lead,timing.land])
  return at?revealView(state,Math.max(now,state.received)-at):state
}
