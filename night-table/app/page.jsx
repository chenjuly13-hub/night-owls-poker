'use client'
import {useSyncExternalStore} from 'react'
import {BookOpen,SlidersHorizontal,LogOut,UserPlus,History} from 'lucide-react'
import {Home} from './home'
import {skinArt} from './skin-art.mjs'
import {ChipSymbols} from './chip-art'
import {Dialog,Lobby,DissolveButton} from './dialogs'
import {Table,MatchClock} from './table'
import {RoomChat} from './social'
import {useSession,siteUrl} from './session'
import {AgentPortal,useAgentTools} from './agent-tools'

// The same breakpoint as mobile.css, including phones held sideways.
const compact=typeof window!=='undefined'&&window.matchMedia('(max-width:759px), (max-height:534px), (aspect-ratio < 6/5)')
function subscribeLayout(update){
  compact.addEventListener('change',update)
  return ()=>compact.removeEventListener('change',update)
}

export default function App({agentRoom=''}={}){
  const mobile=useSyncExternalStore(subscribeLayout,()=>compact.matches,()=>false)
  const session=useSession(agentRoom)
  useAgentTools(agentRoom,session)
  const {profile,modal,open,state:s,sound,skin}=session
  function menu(item){
    if(location.protocol==='file:'&&item==='online')return location.assign(siteUrl+'/?create=1')
    open(item)
  }
  return <div className="shell" data-skin={skin} style={skinArt[skin]}>
    <ChipSymbols/>
    {s&&<div className="gameTop">
      <button className="tool" title="离开牌桌" aria-label="离开牌桌" onClick={()=>open('leave')}><LogOut size={20}/></button>
      <div className="mode">{s.game?<><span className="matchName">{s.local?'AI 对战':'好友房'} · </span>
        <strong className="roundCount">{s.shortDeck&&<em className="shortFlag">短牌</em>}第 {s.round} 手</strong>
        <span className="blinds" title="盲注"><i>盲注 </i>{s.bb/2}/{s.bb}</span>
        <MatchClock s={s}/></>:s.shortDeck?'短牌好友房':'好友房'}</div>
      <DissolveButton session={session}/>
    </div>}
    <div className="tools">
      {!s&&!agentRoom&&<button className="tool archiveLink" onClick={()=>open('archive')} title="历史牌局" aria-label="历史牌局"><History size={20}/><strong>历史牌局</strong></button>}
      {s?.game&&!s.local&&!mobile&&<button className="tool" title="邀请好友" onClick={()=>open('members')}><UserPlus size={20}/><span>邀请好友</span></button>}
      <button className="tool" onClick={()=>open('help')} title="游戏规则"><BookOpen size={21}/><span>游戏规则</span></button>
      <button className="tool" onClick={()=>open('sound')} data-muted={!sound||undefined} aria-label="牌桌设置" title="牌桌设置（皮肤与声音）"><SlidersHorizontal size={21}/><span>牌桌设置</span></button>
    </div>
    {!s?(agentRoom?<AgentPortal room={agentRoom} session={session}/>:<Home profile={profile} open={menu} skin={skin}/>):s.game?<Table session={session} mobile={mobile}/>:<Lobby session={session}/>}
    {s&&<RoomChat key={s.room||s.matchId} session={session} mobile={mobile}/>}
    {modal&&<Dialog key={modal} session={session} mobile={mobile}/>}
    {session.bad&&<div className="toast" role="status">网络中断，正在重连…</div>}
    {!modal&&session.alert&&<div className="toast" role="status">{session.alert}</div>}
  </div>
}
