import {STANDALONE_HOST} from './host-mode.mjs'
import {useState,useEffect,useMemo} from 'react'
import {ChevronDown,History,Trophy} from 'lucide-react'
import {library,importGuest} from './library'
import {money} from '../game/wagers.mjs'
import {bestFive} from '../game/best-five.mjs'
import {tableScores} from '../game/standings.mjs'
import {Avatar,Cards} from './art'

const delta=n=>(n>0?'+':'')+money(n)
const tone=n=>n>0?'gain':n<0?'loss':'even'
const stamp=(ms,day=false)=>new Date(ms).toLocaleString('zh-CN',{...(day?{year:'numeric',month:'2-digit',day:'2-digit'}:{}),hour:'2-digit',minute:'2-digit',hour12:false})
const kind=m=>m.local?'本地 AI':'好友房'
const label=m=>(m.shortDeck?'短牌 · ':'')+kind(m)
export const filterMatches=(items,filter='全部')=>items?.filter(m=>m.count>0&&(filter==='全部'||kind(m)===filter))
function Actions({log,seats}){
  return <div className="rActions">{log.map((x,i)=><div key={i}>
    <b>{x.id?seats.find(p=>p.id===x.id)?.name||'已离座':'公共牌'}</b><span>{x.text}</span>
  </div>)}</div>
}
function Hand({h,me,expanded,toggle}){
  const mine=h.players.find(p=>p.id===me)
  const winners=h.players.filter(p=>p.won)
  return <article className="rHand">
    <button className="rToggle" aria-expanded={expanded} onClick={toggle}>
      <span className="rHead"><b>第 {h.round} 手</b><time>{stamp(h.at)}</time>
        <strong className={tone(mine?.net)}>{mine?'我 '+delta(mine.net):'未参战'}</strong>
        <ChevronDown size={17}/></span>
      {winners.map(p=><span className="rWinner" key={p.id}><Trophy size={15}/><b title={p.name}>{p.name}</b>
        <em>{p.handName==='未摊牌'?'未摊牌获胜':p.handName}</em><strong>{money(p.won)}</strong></span>)}
    </button>
    {expanded&&<div className="rDetail">
      <div className="rBoard"><span>底池 <b>{money(h.pot)}</b></span>{h.board.length?<Cards cards={h.board}/>:<span>翻牌前结束</span>}</div>
      <div className="rLine rLegend"><span>玩家</span><span>亮牌及牌型</span><span>净输赢</span></div>
      {h.players.map(p=><div key={p.id} className="rLine">
        <div className="rPlayer"><Avatar n={p.avatar}/><b>{p.name}{p.id===me?'（我）':''}</b></div>
        <div className="rType">{!!p.cards.length&&<Cards cards={p.cards}/>}<span>{p.handName}</span></div>
        <strong className={tone(p.net)}>{delta(p.net)}</strong>
        {p.cards.length===2&&<div className="rBest"><span>最佳五张</span><Cards cards={bestFive([...p.cards,...h.board],h.shortDeck)}/></div>}
      </div>)}
      <details><summary>查看本手行动</summary><Actions log={h.log} seats={h.players}/></details>
    </div>}
  </article>
}

function Results({match}){
  const hands=match?.hands||[]
  const [expanded,expand]=useState(null)
  const [limit,more]=useState(20)
  const self=hands.map(h=>h.players.find(p=>p.id===match.me)).filter(Boolean)
  const net=self.reduce((n,p)=>n+p.net,0)
  const active=expanded===null?hands.at(-1)?.hand:expanded
  return <>
    <div className="rStats">
      <span>已结算<b>{hands.length} 手</b></span><span>我赢下<b>{self.filter(p=>p.net>0).length} 手</b></span>
      <span>我的净输赢<b className={tone(net)}>{self.length?delta(net):'—'}</b></span>
    </div>
    {match?.buyIn>match?.stack&&<p className="rNote">累计带入 {money(match.buyIn)} · 再次带入 {Math.round(match.buyIn/match.stack)-1} 次</p>}
    {match?.unfinished&&<p className="rNote">第 {match.unfinished.round} 手进行中离桌，未计入成绩。</p>}
    {!hands.length?<p className="rBlank">还没有已结算的手牌</p>:<>
      <div className="rList">{hands.slice(-limit).reverse().map(h=><Hand key={h.hand} h={h} me={match.me} expanded={active===h.hand} toggle={()=>expand(active===h.hand?false:h.hand)}/>)}</div>
      {hands.length>limit&&<button className="quiet" onClick={()=>more(limit+20)}>查看更早的手牌</button>}
      <p className="rNote">奖杯旁是分得的底池。净输赢已扣除投入。只展示摊牌时公开的底牌。</p>
    </>}
  </>
}

const noHands=[]
function Scoreboard({state:s,match}){
  const hands=match?.id===s.matchId+'.'+s.me?match.hands:noHands
  const pending=s.runout||s.game.street!=='done'?1:0
  const last=s.hand-pending
  const count=s.round-pending
  const {loaded,rows}=useMemo(()=>tableScores(hands,last,count),[hands,last,count])
  const seats=new Map(s.seats.filter(p=>!p.left).map(p=>[p.id,p]))
  const left=rows.filter(p=>!seats.has(p.id)).length
  if(loaded<count)return <div className="rScoreWait" role="status">
    <b>正在补齐已结算的手牌</b>
    <progress aria-label="战报同步进度" value={loaded} max={count}/>
    <span>已同步 {loaded} / {count} 手，完成后显示总分</span>
  </div>
  if(!rows.length)return <div className="rScoreWait">
    <Trophy size={28} aria-hidden="true"/>
    <b>{s.runout?'正在摊牌':'首手尚未结算'}</b>
    <span>分配底池后，这里会显示所有参战玩家的累计输赢。</span>
  </div>
  return <>
    <div className="rScoreSummary">
      <span><Trophy size={16} aria-hidden="true"/>已结算 <b>{count}</b> 手</span>
      <span>{rows.length} 人参战{left>0&&' · '+left+' 人已离桌'}</span>
    </div>
    <table className="rScores" aria-label="全桌累计净输赢排名">
      <thead><tr>
        <th scope="col">排名</th><th scope="col">玩家</th>
        <th scope="col">胜手 / 参战</th><th scope="col">净输赢</th>
      </tr></thead>
      <tbody>{rows.map(p=>{
        const seat=seats.get(p.id)
        const status=!seat?'已离桌':seat.offline?'离线':seat.sittingOut?'围观中':seat.canRebuy?'待带入':seat.waitingNext?'等待下一手':'在桌'
        return <tr key={p.id} className={p.id===s.me?'rScoreMe':undefined}>
          <td><span className="rPlace" data-rank={p.rank}>{p.rank}</span></td>
          <th scope="row"><div className="rScoreIdentity">
            <Avatar n={p.avatar}/>
            <div><b title={p.name}>{p.name}</b><small>{p.id===s.me&&<em>我</em>}{status}</small></div>
          </div></th>
          <td>{p.wins}<span className="rSlash">/</span>{p.played}</td>
          <td className={tone(p.net)}>{delta(p.net)}</td>
        </tr>
      })}</tbody>
    </table>
    <p className="rNote rScoreNote">总分为各手净输赢之和。每手分得的底池超过投入，记一胜。补充筹码不算盈利，离桌或续局保留总分。{pending===1&&'本手结算后更新。'}</p>
  </>
}

export function Reports({session}){
  const {state:s,journal,close}=session
  const [tab,select]=useState('scores')
  return <div className="reports">
    <div className="rTabs">
      <button onClick={()=>select('scores')} aria-pressed={tab==='scores'}>全桌总分</button>
      <button onClick={()=>select('hands')} aria-pressed={tab==='hands'}>逐手战报</button>
      <button onClick={()=>select('actions')} aria-pressed={tab==='actions'}>本手行动</button>
    </div>
    {s.legal&&<button className="yourMove" onClick={close}>轮到你行动 · 返回牌桌</button>}
    {journal.cloudError&&<p className="rNote">{STANDALONE_HOST?'暂时无法将战报保存到服务器':'暂时无法同步到账号'}，重新打开历史牌局时会重试。</p>}
    {journal.failed&&<p className="rNote">本机存储不可用，离桌后战报可能丢失。</p>}
    <div className="rScroll" key={tab}>
      {tab==='scores'&&<Scoreboard state={s} match={journal.match}/>}
      {tab==='hands'&&<Results key={s.matchId} match={journal.match}/>}
      {tab==='actions'&&<><h3>第 {s.round} 手 · 底池 {money(s.game.pot)}</h3><Actions log={s.game.log} seats={s.seats}/></>}
    </div>
  </div>
}

export function Archive(){
  const [data,set]=useState(null)
  const [error,fail]=useState('')
  const [busy,lock]=useState(false)
  const [filter,choose]=useState('全部')
  useEffect(()=>{library().then(set).catch(()=>fail('暂时无法读取历史记录。'))},[])
  async function copy(){
    lock(true)
    fail('')
    try{
      const missed=await importGuest(data.guest)
      set(await library())
      if(missed)fail('还有 '+missed+' 场未能导入，原记录仍保留在本机。')
    }
    catch{fail('导入未完成。请检查网络后重试，已保存的手牌不会重复计入。')}
    finally{lock(false)}
  }
  const items=filterMatches(data?.items,filter)
  const played=items?.filter(m=>m.played>0)||[]
  const total=played.reduce((n,m)=>n+m.net,0)
  const a=data?.account
  return <div className="reports">
    {error&&<p className="rNote">{error}</p>}
      {a&&<div className="archiveAccount">
        {STANDALONE_HOST
          ?<span>{data.cloudError?'暂时无法连接服务器，仅显示本机战绩':a.owner?'战绩仅限当前浏览器查看，清除网站数据后无法找回':'仅保存在当前浏览器'}</span>
          :data.cloudError?<span>云端暂不可用，请稍后重试</span>:a.owner?<><span>已登录 · 云端战报</span><a target="_top" href={a.logout}>退出登录</a></>:
            a.offline?<span>仅保存在本机浏览器</span>:<><span>游客 · 仅本机保存</span><a target="_top" href={a.login}>登录 ChatGPT 同步战报</a></>}
      </div>}
      {data?.deviceError&&<p className="rNote">浏览器存储不可用，无法读取本机记录。</p>}
      {items&&<><div className="rTabs">{['全部','本地 AI','好友房'].map(x=><button key={x} onClick={()=>choose(x)} aria-pressed={filter===x}>{x}</button>)}</div>
      <div className="rStats totals">
        <span>参与牌局<b>{played.length} 场</b></span>
        <span>历史总输赢<b className={tone(total)}>{delta(total)}</b></span>
      </div></>}
      {!!data?.guest?.length&&!data.cloudError&&<button className="yourMove" disabled={busy} onClick={copy}>{busy?'正在读取…':'导入本机 '+data.guest.length+(STANDALONE_HOST?' 场离线战绩':' 场游客记录到此账号')}</button>}
      <div className="rScroll" key={filter}>
        {!items&&!error&&<p>正在读取…</p>}
        {items?.length===0&&<div className="rBlank"><History size={30}/><p>还没有牌局记录</p></div>}
        {items?.map(m=><article className="matchScore" key={m.id}>
          <header>
            <div><b>{label(m)}</b><time>{stamp(m.startedAt,true)}</time></div>
            {m.played?<span>我 <strong className={tone(m.net)}>{delta(m.net)}</strong></span>:<span>仅围观</span>}
          </header>
          {m.standings.filter(p=>p.id!==m.me).sort((a,b)=>b.net-a.net).map(p=>
            <div className="scoreRow" key={p.id}>
              <Avatar n={p.avatar}/><span>{p.name}</span><strong className={tone(p.net)}>{delta(p.net)}</strong>
            </div>
          )}
        </article>)}
      </div>
  </div>
}
