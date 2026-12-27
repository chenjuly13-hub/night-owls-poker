import {useState,useEffect,useLayoutEffect,useRef} from 'react'
import {MessageCircleMore,SendHorizontal,X,Smile,MessageSquareText} from 'lucide-react'
import {Avatar} from './art'
import {playTableSound} from './table-audio.mjs'
import {arrivals,quickFaces,faces,phrases,address,bubbleSlot} from './chat.mjs'

const lengthOf=t=>Array.from(t).length
const empty=[]

function placeBubble(node){
  const seat=node.parentElement
  const badge=seat.querySelector('.badge')
  const anchor=badge.getBoundingClientRect(),origin=seat.getBoundingClientRect()
  const obstacles=[]
  const protect=(selector,weight)=>{
    for(const el of document.querySelectorAll(selector)){
      if(el===badge||el===node)continue
      const {left,right,top,bottom}=el.getBoundingClientRect()
      if(right>left&&bottom>top)obstacles.push({left,right,top,bottom,weight})
    }
  }
  protect('.game .hand,.game .handName,.game .flop,.game .dock button,.game .dock input,.game .bestFive',20)
  protect('.game .badge,.game .pot,.game .clockDial,.tools,.gameTop,.roomChat .chatToggle,.quickFaces,.mobileEmoji,.showHint,.dockTop>span',6)
  protect('.game .pile,.game .tag,.game .stage,.game .reaction[data-side]',2)
  const bounds={width:document.documentElement.clientWidth,height:window.innerHeight}
  const fit=()=>bubbleSlot(anchor,node.offsetWidth,node.offsetHeight,bounds,obstacles)
  node.classList.remove('compact')
  let spot=fit()
  if(!spot||spot.cost>600){
    node.classList.add('compact')
    const tighter=fit()
    if(tighter&&(!spot||tighter.cost<spot.cost))spot=tighter
    else node.classList.remove('compact')
  }
  if(!spot)return
  node.style.left=Math.round(spot.left-origin.left)+'px'
  node.style.top=Math.round(spot.top-origin.top)+'px'
  node.style.setProperty('--tail',spot.tail+'px')
  node.dataset.side=spot.side
}

export function Reaction({s,message}){
  const [gone,hide]=useState(false)
  const bubble=useRef(null)
  const emoji=faces.includes(message.text)
  const duration=emoji?3900:Math.min(8500,4700+lengthOf(message.text)*65)
  useEffect(()=>{
    const age=s.now-message.at+Date.now()-s.received
    const timer=setTimeout(()=>hide(true),Math.max(0,duration-age))
    return ()=>clearTimeout(timer)
  },[message.at,s.received,s.now,duration])
  const expired=gone||s.now-message.at>=duration
  useLayoutEffect(()=>{
    if(expired)return
    const update=()=>placeBubble(bubble.current)
    update()
    window.addEventListener('resize',update)
    return ()=>window.removeEventListener('resize',update)
  },[expired,s.turn,s.seats.length,s.game?.street,s.agentView,message.text])
  if(expired)return null
  return <span ref={bubble} className={'reaction'+(emoji?' jumbo':'')} aria-hidden="true"><span>{message.text}</span></span>
}

export function RoomChat({session,mobile=false}){
  const {state:s,send,busy,modal,notify,sound}=session
  const messages=s.chat??empty
  const last=messages.at(-1)?.id??0
  const [openedOn,setOpenedOn]=useState(null)
  const [draft,write]=useState('')
  const [page,select]=useState('')
  const [target,aim]=useState('')
  const [sending,lock]=useState(false)
  const [read,seen]=useState(last)
  const heard=useRef(last)
  const box=useRef(null),scroll=useRef(null),trigger=useRef(null)
  // Close before paint on a new decision, never on a poll or a manual reopen.
  // Leave the draft intact and don't mark a simultaneous arrival as read.
  const yieldTurn=mobile&&!!s.legal&&openedOn!==null&&openedOn!==s.turn
  const open=openedOn!==null&&!modal&&!yieldTurn
  const atTable=!!s.game
  const hasDraft=mobile&&atTable&&!open&&!!draft.trim()
  const unread=open?0:arrivals(messages,s.me,read).incoming
  const opponents=s.seats.filter(p=>p.id!==s.me&&!p.left)
  const recipient=opponents.find(p=>p.id===target)
  useEffect(()=>{
    if(yieldTurn)setOpenedOn(null)
    if(open)seen(last)
  },[yieldTurn,open,last])
  // Anchor touch controls just above the dock. It can change height with
  // text scaling and safe insets, independently of game turns and polling.
  useLayoutEffect(()=>{
    if(!atTable)return
    const chat=box.current
    const dock=chat.parentElement.querySelector('.game .dock')
    if(!dock)return
    const align=()=>chat.style.setProperty('--dock-height',dock.offsetHeight+'px')
    align()
    const observer=new ResizeObserver(align)
    observer.observe(dock,{box:'border-box'})
    return ()=>observer.disconnect()
  },[atTable])
  // React only to committed messages. Polling, rejoining or unmuting must not replay them.
  useEffect(()=>{
    if(last<=heard.current)return
    const {incoming,sent}=arrivals(messages,s.me,heard.current)
    heard.current=last
    if(!sound)return
    if(sent)playTableSound('chatSent')
    if(incoming)playTableSound('chatReceived')
  },[last,messages,s.me,sound])
  function display(value){
    setOpenedOn(value?s.turn:null)
    if(value){select('');aim('')}
  }
  useEffect(()=>{
    if(!open)return
    const feed=scroll.current
    if(feed)feed.scrollTop=feed.scrollHeight
    const close=()=>setOpenedOn(null)
    const key=e=>{if(e.key==='Escape'){close();trigger.current?.focus()}}
    const outside=e=>{if(!box.current?.contains(e.target))close()}
    document.addEventListener('keydown',key)
    document.addEventListener('pointerdown',outside)
    return ()=>{
      document.removeEventListener('keydown',key)
      document.removeEventListener('pointerdown',outside)
    }
  },[open,last])
  async function post(value,typed=false){
    const text=value.trim()
    if(!text||sending||busy)return
    if(lengthOf(text)>80){notify('消息最多 80 个字');return}
    lock(true)
    try{
      const result=await send('chat',{text})
      if(!result?.error){
        if(typed)write(previous=>previous===value?'':previous)
        select('')
        aim('')
        if(s.game&&!typed&&open)display(false)
      }else notify(result.error)
    }catch{notify('消息未发出，请重试')}
    finally{lock(false)}
  }
  const disabled=busy||sending
  return <aside ref={box} className={'roomChat'+(!s.game?' lobbyChat':'')}>
    {s.game&&!open&&<div className="quickFaces">{quickFaces.map(f=>
      <button key={f} disabled={disabled} aria-label={'发送表情 '+f} onClick={()=>post(f)}>{f}</button>)}</div>}
    <button ref={trigger} className={'chatToggle'+(unread?' hasUnread':'')+(hasDraft?' hasDraft':'')} title="牌桌聊天"
      aria-label={'牌桌聊天'+(hasDraft?'，有草稿':'')+(unread?'，'+unread+' 条未读消息':'')} aria-expanded={open}
      onClick={()=>display(!open)}>{open?<X/>:<MessageCircleMore/>}{!s.game&&'聊天'}
      {hasDraft&&'草稿'}
      {unread>0&&<i key={unread}>{unread}</i>}</button>
    {s.game&&!open&&!hasDraft&&<button className="mobileEmoji" aria-label="快捷表情" onClick={()=>{display(true);select('emoji')}}>😏</button>}
    {open&&<section className="chatPanel" aria-label="牌桌聊天">
      <header><b>牌桌聊天</b><small>{s.local?'本地练习':'仅本桌可见'}</small><button onClick={()=>display(false)} aria-label="收起聊天"><X size={18}/></button></header>
      <div className="chatFeed" ref={scroll} role="log" aria-live="polite">
        {!messages.length&&<div className="chatEmpty"><MessageCircleMore size={31}/><span>{s.local?'本地练习 · 消息仅在本桌显示':'打个招呼吧，消息仅本桌可见'}</span></div>}
        {messages.map(m=><div key={m.id} className={'speech'+(m.from===s.me?' own':'')}>
          <Avatar n={m.avatar}/><div><small>{m.from===s.me?'你':m.name}</small><p className={faces.includes(m.text)?'largeFace':''}>{m.text}</p></div>
        </div>)}
      </div>
      {page==='phrases'&&<div className="addressBar">
        <label>点名<select aria-label="快捷语点名" value={recipient?.id??''} onChange={e=>aim(e.target.value)}>
          <option value="">全桌</option>
          {opponents.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        <small>全桌可见</small>
      </div>}
      {page&&<div className={'chatChoices '+page}>
        {(page==='emoji'?faces:phrases).map(t=><button type="button" disabled={disabled} key={t}
          onClick={()=>post(page==='phrases'?address(t,recipient?.name):t)} aria-label={'发送 '+t}>{t}</button>)}
      </div>}
      <div className="chatTools">
        <button aria-pressed={page==='emoji'} onClick={()=>select(page==='emoji'?'':'emoji')}><Smile size={17}/>表情</button>
        <button aria-pressed={page==='phrases'} onClick={()=>select(page==='phrases'?'':'phrases')}><MessageSquareText size={16}/>牌桌骚话</button>
        <small>{lengthOf(draft)}/80</small>
      </div>
      <form onSubmit={e=>{e.preventDefault();post(draft,true)}}>
        <input value={draft} onChange={e=>write(Array.from(e.target.value).slice(0,80).join(''))}
          placeholder="说点什么…" autoComplete="off" enterKeyHint="send" aria-label="聊天消息"
          onKeyDown={e=>{if(e.key==='Enter'&&e.nativeEvent.isComposing)e.stopPropagation()}}/>
        <button disabled={disabled||!draft.trim()} type="submit" aria-label="发送消息"><SendHorizontal size={19}/></button>
      </form>
    </section>}
  </aside>
}
