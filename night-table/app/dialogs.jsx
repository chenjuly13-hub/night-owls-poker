import {STANDALONE_HOST} from './host-mode.mjs'
import {useState,useEffect,useRef} from 'react'
import {Avatar} from './art'
import {X, Bot, Plus, UsersRound, Link2, Crown, KeyRound, Cpu, Eye, Copy, CircleStop, Palette, Check} from 'lucide-react'
import {levelNames, roomCode,siteUrl} from './session'
import {SKINS} from './skins.mjs'
import {previewArt} from './skin-art.mjs'
import {Felt} from './oval'
import {invitation} from '../game/invite.mjs'
import {Archive,Reports} from './reports'
import {money} from '../game/wagers.mjs'
import {previewAction} from './table-audio.mjs'
import {TURN_SECONDS,WARNING_SECONDS} from '../game/turn-clock.mjs'

const deckName=shortDeck=>shortDeck?'短牌德州':'经典德州'
const deckNote=shortDeck=>shortDeck?'6 至 A · A6789 最小 · 同花大于葫芦':'2 至 A · A2345 最小 · 葫芦大于同花'
function DeckChoice({shortDeck,setShortDeck}){
  return <div className="field deckChoice">
    <div className="choices" role="group" aria-label="德州玩法">
      {[false,true].map(short=><button type="button" key={String(short)} aria-label={deckName(short)}
        aria-pressed={shortDeck===short} onClick={()=>setShortDeck(short)}>
        {deckName(short)}<small>{short?36:52} 张</small>
      </button>)}
    </div>
    <small aria-live="polite">{deckNote(shortDeck)}</small>
  </div>
}

export function Invite({session}){
  const {state:s,notify}=session
  const [manual,show]=useState('')
  const [expanded,setExpanded]=useState(false)
  const link=location.origin+'/?room='+s.room
  const url=location.origin+'/agent?room='+s.room
  const prompt=invitation(url,s.shortDeck)
  async function copy(text,msg){
    try{await navigator.clipboard.writeText(text);show('');notify(msg)}
    catch{show(text)}
  }
  return <>
    <div className="inviteRow">
      <button onClick={()=>copy(link,'好友链接已复制')} className="inviteFriend"><Link2 size={19}/>复制好友链接</button>
      <button className="inviteAgent" aria-expanded={expanded} onClick={()=>{setExpanded(!expanded);show('')}}><Cpu size={19}/>邀请 Agent</button>
    </div>
    {expanded&&<div className="agentBox">
      <p>本桌为{deckName(s.shortDeck)}。可向多个 Agent 发送同一条邀请指令。请用真实模型名和版本入座，打出自己的牌风，轮到你时尽快行动。</p>
      <details><summary>查看邀请提示词</summary><p className="promptView">{prompt}</p></details>
      <input aria-label="Agent 邀请链接" value={url} readOnly onFocus={e=>e.target.select()}/>
      <div className="row">
        <button onClick={()=>copy(url,'Agent 链接已复制')}><Link2 size={16}/>复制链接</button>
        <button onClick={()=>copy(prompt,'已复制带链接的对战指令')}><Copy size={16}/>复制邀请指令</button>
      </div>
      <a href={url} target="_blank" rel="noopener noreferrer">查看接入说明</a>
    </div>}
    {manual && <label>请选中并复制<textarea readOnly onFocus={e=>e.target.select()} value={manual}/></label>}
  </>
}

const durationText=n=>n?n+' 分钟':'不限时'
function Duration({minutes,set}){
  const presets=[0,5,15,30,60]
  const [custom,choose]=useState(!presets.includes(minutes))
  return <div className="field duration">
    <div className="durationTitle">游戏时长
      <button type="button" aria-pressed={custom} onClick={()=>{choose(!custom);set(custom?0:minutes||10)}}>{custom?'返回常用时长':'自定义时长'}</button>
    </div>
    {custom?<div className="row">
      <input aria-label="自定义分钟数" required type="number" min="1" max="720" step="1" inputMode="numeric" value={minutes}
        onFocus={e=>e.target.select()} onChange={e=>set(e.target.value===''?'':Number(e.target.value))}/>
      <span>分钟 · 1 至 720</span>
    </div>:<div className="choices">
      {presets.map(n=><button key={n} type="button" aria-pressed={minutes===n} onClick={()=>set(n)}>{durationText(n)}</button>)}
    </div>}
  </div>
}

function SessionSettings({session}){
  const {state:s,modal:m,send,busy}=session
  const [minutes,set]=useState(s.minutes)
  return <form onSubmit={e=>{e.preventDefault();send(m,{minutes})}}>
    <Duration minutes={minutes} set={set}/>
    <p>{m==='restart'?'从下一手重新计时，保留剩余筹码、累计输赢和全部战报。':'从第一手发牌开始计时，到时打完当前手。'}结算展示 3 秒，主动秀牌时延长至 6 秒。</p>
    <button disabled={busy} className="big gold">{m==='restart'?'再来一局':'保存时长'}</button>
  </form>
}

// Keep the notes in the normal desktop flow. Only small screens need a toggle.
function RoomNotes({title,children}){
  const [expanded,expand]=useState(false)
  const notes=useRef(null)
  useEffect(()=>{
    if(expanded)notes.current?.scrollIntoView({block:'nearest'})
  },[expanded])
  return <>
    <button className="notesToggle" type="button" aria-expanded={expanded}
      onClick={()=>expand(!expanded)}>{title}</button>
    <div ref={notes} className="roomNotes">{children}</div>
  </>
}

function Settings({session}){
  const {modal:m,profile,updateProfile,close,send,busy,invite,lastRoom,notify}=session
  const [name,setName]=useState(profile.name)
  const [avatar,pick]=useState(profile.avatar)
  const [count,bots]=useState(3)
  const [bb,blind]=useState(20)
  const [stack,chips]=useState(2000)
  const [level,difficulty]=useState('normal')
  const [shortDeck,setShortDeck]=useState(false)
  const [minutes,setMinutes]=useState(0)
  const [code,setCode]=useState(invite)
  const saved=m==='join'&&roomCode(code)===invite&&session.returning
  const choices=(title,list,val,select,render=x=>x)=><div className="field">{title}<div className="choices">{list.map(x=>
    <button type="button" key={x} aria-pressed={val===x} onClick={()=>select(x)}>{render(x)}</button>)}</div></div>
  function submit(e){
    e.preventDefault()
    if(saved)return send('join',{room:invite,name:saved.name,avatar:saved.avatar,returnMatch:saved.matchId})
    if(!name.trim())return notify('请先输入昵称')
    const room=roomCode(code)
    if(m==='join'&&!/^[A-Z2-9]{16}$/.test(room))return notify('请粘贴正确的邀请链接或 16 位房间号')
    const identity={name:name.trim(),avatar}
    updateProfile(identity)
    if(m==='profile')return close()
    if(location.protocol==='file:'&&m!=='local'){
      location.assign(siteUrl+(m==='join'?'/?room='+room:''))
      return
    }
    if(m==='join')return send('join',{...identity,room})
    send(m==='online'?'create':m,{...identity,count,bb,stack,level,minutes,shortDeck})
  }
  const creating=m==='online'||m==='local'
  const fields=<>
    {m==='profile' && <div className="avatars">{Array.from({length:9},(_,i)=>
      <button key={i} type="button" onClick={()=>pick(i)} aria-pressed={avatar===i} aria-label={'头像 '+(i+1)}><Avatar n={i}/></button>)}</div>}
    {saved?<div className="playerStats">
      <div className="statHead"><Avatar n={saved.avatar}/><div><b>{saved.name}</b><small>剩余筹码 {money(saved.stack)}</small></div>
        <div><small>本场总输赢</small><strong className={saved.net<0?'negative':''}>{saved.net>0?'+':''}{money(saved.net)}</strong></div>
      </div>
    </div>:<label>你的昵称<div className="row"><Avatar n={avatar}/><input aria-label="昵称" maxLength={10} value={name} placeholder="输入昵称" onChange={e=>setName(e.target.value)}/></div></label>}
    {m==='join'&&lastRoom&&!invite&&!code&&<button type="button" className="quiet returnSeat" disabled={busy} onClick={()=>{setCode(lastRoom);send('resume',{room:lastRoom})}}>返回上一桌</button>}
    {m==='join' && <label>好友邀请<input value={code} placeholder="粘贴链接或 16 位房间号" onChange={e=>setCode(e.target.value)}/></label>}
    {creating&&<>
      <DeckChoice shortDeck={shortDeck} setShortDeck={setShortDeck}/>
      {m==='local' && choices('机器人数量',[1,2,3,4,5,6,7],count,bots)}
      {choices('初始筹码',[1000,2000,5000,10000],stack,chips)}
      {choices('小盲 / 大盲',[10,20,50,100],bb,blind,x=>x/2+' / '+x)}
      {choices('AI 难度',Object.keys(levelNames),level,difficulty,x=>levelNames[x])}
      <Duration minutes={minutes} set={setMinutes}/>
      <RoomNotes title={m==='online'?'计时、秀牌与邀请说明':'计时与秀牌说明'}>
        <p className="durationHint">首手发牌开始计时，到时打完当前手。结算展示 3 秒，主动秀牌时延长至 6 秒。</p>
        {m==='online'&&<p>固定 8 个座位，可邀请好友、Agent 或添加机器人。</p>}
      </RoomNotes>
    </>}
    {m==='join' && <p>{saved?saved.pending?'离桌时的手牌还在结算，筹码和输赢会随结果更新。你将从下一手参战。':saved.stack===0?'此前输赢已保留。回桌后可选择重新带入或围观。':'已找回本场的玩家身份。确认入座后，从下一手继续。':'掉线 3 分钟内可直接回到原座位。超时或主动离桌后，使用原浏览器重回同一场，可恢复昵称、剩余筹码和累计输赢。'}</p>}
  </>
  return <form onSubmit={submit}>
    {creating?<div className="setupFields">{fields}</div>:fields}
    <button disabled={busy} className={'big full '+(m==='local'?'mint':'gold')}>{busy?'正在连接…':{profile:'保存',local:'开始对战',online:location.protocol==='file:'?'打开在线版':'创建房间',join:saved?'重新入座':'加入牌桌'}[m]}</button>
  </form>
}

export function DissolveButton({session}){
  const {state:s,send,busy,bad}=session
  const [armed,arm]=useState(false)
  useEffect(()=>{
    if(!armed)return
    const id=setTimeout(()=>arm(false),4000)
    return ()=>clearTimeout(id)
  },[armed])
  useEffect(()=>{arm(false)},[s?.matchId,s?.canDissolve])
  if(!s?.canDissolve)return null
  function click(){
    if(!armed){arm(true);return}
    arm(false)
    send('dissolve',{matchId:s.matchId})
  }
  return <button type="button" className={'dissolveRoom'+(armed?' armed':'')} aria-label={armed?'确认解散房间':'解散房间'}
    title={armed?'再次点击将立即解散房间并移出所有 Agent':'立即解散房间，移出所有 Agent。仅保留已结算的战绩，邀请链接将失效。'}
    disabled={busy||bad} onClick={click}>
    <CircleStop size={17} aria-hidden="true"/><b>{armed?'确认':''}解散<span>房间</span></b>
  </button>
}

function SeatPicker({session,me}){
  const {state:s,busy,send,close,open}=session
  const taken=new Set(s.seats.filter(p=>!p.left&&p.seatIndex!=null).map(p=>p.seatIndex))
  async function sit(seatIndex){
    if(me.canRebuy)return open('rebuy:'+seatIndex)
    const result=await send('observe',{enabled:false,seatIndex})
    if(result&&!result.error&&s.game)close()
  }
  return <div className="seatPicker" role="group" aria-label="选择座位">
    <b>{taken.size===8?'座位已满，可继续围观':'点选空位入座'}{taken.size<8&&s.game&&' · 下一手加入'}</b>
    <div>{Array.from({length:8},(_,i)=><button type="button" key={i} disabled={busy||s.runout||taken.has(i)}
      aria-label={(i+1)+' 号位'+(taken.has(i)?'已有人':'入座')} onClick={()=>sit(i)}>
      {i+1} 号<small>{taken.has(i)?'已占':me.lastSeatIndex===i?'原座':'空位'}</small>
    </button>)}</div>
  </div>
}

export function Members({session,mobile=false}){
  const {state:s,send,busy,open}=session
  const owner=s.host===s.me, edit=owner&&!s.runout&&!s.game?.actor
  const me=s.seats.find(p=>p.id===s.me)
  const members=s.seats.filter(p=>!p.left).sort((a,b)=>(a.seatIndex??8)-(b.seatIndex??8))
  const seated=members.filter(p=>!p.sittingOut).length
  const stalled=s.seats.find(p=>p.id===s.game?.actor&&p.agent&&p.offline&&!p.left)
  const shortcutsFirst=mobile&&!!s.game
  const seatAction=s.game&&!me.sittingOut&&<SeatAction session={session}/>
  const invite=!s.local&&<Invite session={session}/>
  const watchNotes=<>
    <p>{s.game?'站起后点空位即可换座。':'打开旁观开关，再点空位即可换座。'}围观保留筹码和战绩，连续离线超过 3 分钟才会离桌。</p>
    {owner&&!s.ended&&(!s.game||s.canDissolve)&&<p className="watchHint">{s.agentView
      ?'明牌观战中。回到牌桌或有真人、内置 AI 加入时，其他人的底牌将重新隐藏。'
      :s.game?'切换为旁观后，从下一手起可看所有 Agent 的底牌。'
      :'开启「房主仅旁观」并让至少两位外部 Agent 参战。其余座位全是 Agent 时，你可以看到所有底牌。'}</p>}
  </>
  return <>
    <div className="roomStats deckStats"><b>{deckName(s.shortDeck)}</b><span>在座 {seated}/8</span>{members.length>seated&&<span>围观 {members.length-seated}</span>}<span>筹码 {s.stack}</span><span>盲注 {s.bb/2}/{s.bb}</span></div>
    <div className="matchInfo">游戏时长 · {durationText(s.minutes)}
      {owner&&!s.game?<button onClick={()=>open('duration')}>修改时长</button>:
      owner&&s.game&&!s.ended?<button disabled={busy} onClick={()=>send('pause',{enabled:!s.paused})}>{s.paused?'恢复自动发牌':'暂停自动发牌'}</button>:
      <span>{s.ended?'本场已结束':s.paused?'已暂停发牌':'自动发牌'}</span>}
    </div>
    {owner&&stalled&&<button className="quiet" disabled={busy} onClick={()=>send('disconnect',{id:stalled.id})}>移除离线 Agent「{stalled.name}」并继续</button>}
    {shortcutsFirst&&<>{seatAction}{invite}</>}
    {me.sittingOut&&<SeatPicker session={session} me={me}/>}
    <div className={'members'+(s.game?' gameMembers':'')}>
      {members.map(p=><div className="member" key={p.id}>
        <span className="memberPhoto"><Avatar n={p.avatar}/>{p.seatIndex!=null&&<span className="memberNumber" aria-label={(p.seatIndex+1)+' 号位'}>{p.seatIndex+1}</span>}</span>
        <div><b title={p.name}>{p.name}</b><small>{p.agent&&<strong className="agentName">Agent </strong>}{p.offline?'离线':p.bot?levelNames[s.level]+' AI':p.sittingOut?'围观':p.canRebuy?'待带入':p.id===s.host?'房主':s.game?.actor&&(p.waitingNext||!s.game.players.some(x=>x.id===p.id))?'等待下一手':p.agent?'':'已入座'}{p.id===s.me?' · 你':''}</small></div>
        {s.game&&<button className={'seatGain '+(p.net<0?'negative':'')} title="查看本局输赢" onClick={()=>open('seat:'+p.id)}>{p.net>0?'+':''}{money(p.net)}</button>}
        {p.id===s.host&&<Crown size={17}/>}
        {edit && (p.bot||p.agent)&&<button disabled={busy} aria-label={'移除'+p.name} onClick={()=>send('remove',{id:p.id})}><X size={17}/></button>}
      </div>)}
      {edit && seated<8 && <button disabled={busy} className="addbot" onClick={()=>send('add')}><Plus size={20}/>添加机器人</button>}
    </div>
    {!s.game?<button disabled={busy||(me.sittingOut&&seated===8)} className="observe" role="switch" aria-checked={me.sittingOut}
      onClick={()=>send('observe',{enabled:!me.sittingOut})}>
      <Eye size={18}/>{owner?'房主仅旁观':'仅旁观'}<i/>
    </button>:!shortcutsFirst&&seatAction}
    {!s.local&&<>
      {s.game&&watchNotes}
      <p>房间号　<span className="code">{s.room}</span></p>
      {!shortcutsFirst&&invite}
      {!s.game&&<RoomNotes title={owner?'旁观、换座与 Agent 说明':'旁观与换座说明'}>{watchNotes}</RoomNotes>}
    </>}
  </>
}

export function Lobby({session}){
  const {state:s,send,busy}=session
  const enough=s.seats.filter(p=>!p.sittingOut&&!p.left).length>=2
  return <main className="lobby roomLobby"><section className="panel">
    <h2><UsersRound/>好友房</h2>
    <Members session={session}/>
    {s.me===s.host?<button className="big gold lobbyAction" disabled={busy||!enough} onClick={()=>send('start')}>{enough?'开始游戏':'至少 2 人参战'}</button>:<p className="lobbyAction">等待房主开始游戏…</p>}
  </section></main>
}

function SoundSettings({session}){
  const {sound,audioToggle,mix,adjustMix,skin,changeSkin}=session
  const [gender,setGender]=useState('female')
  const voices=[['check','过牌'],['call','跟注'],['bet','下注'],['raise','加注'],['fold','弃牌'],['allin','全下']]
  return <div className="soundPanel">
    <div className="skinSection">
      <div className="skinHead"><Palette size={17}/><b>牌桌皮肤</b><span>即时切换 · 本机保存</span></div>
      <div className="skinGrid" role="group" aria-label="牌桌皮肤">
        {SKINS.map(item=><button type="button" key={item.id} aria-pressed={skin===item.id}
          data-skin={item.id} style={previewArt[item.id]}
          onClick={()=>changeSkin(item.id)}>
          <span className="skinSwatch" aria-hidden="true">
            <Felt preview skin={item.id}/><i className="sampleBack"/>
          </span>
          {skin===item.id&&<Check aria-hidden="true" size={17} strokeWidth={3}/>}
          <b>{item.name}</b>
          <small>{item.note}</small>
        </button>)}
      </div>
    </div>
    <button className="mixerSwitch" role="switch" aria-checked={sound} onClick={audioToggle}>
      <b>游戏声音</b><span>{sound?'已开启':'已静音'}</span><i/>
    </button>
    {[['master','总音量'],['voice','动作语音'],['music','背景音乐']].map(([key,label])=>
      <label key={key}><span>{label}</span><strong>{Math.round(mix[key]*100)}%</strong>
        <input type="range" aria-label={label} min="0" max="100" value={Math.round(mix[key]*100)}
          disabled={!sound} onChange={e=>adjustMix(key,Number(e.target.value)/100)}/>
      </label>)}
    <div className="voicePreview">
      <div className="voicePicker" role="group" aria-label="试听声线">
        <b>语音试听</b>
        {['female','male'].map(id=><button type="button" key={id} aria-pressed={gender===id}
          onClick={()=>setGender(id)}>{id==='female'?'女声':'男声'}</button>)}
      </div>
      <div className="trySounds" role="group" aria-label="试听操作">
        {voices.map(([word,label])=><button type="button" key={word} aria-label={'试听'+label}
          disabled={!sound||!mix.master||!mix.voice} onClick={()=>previewAction(word,gender)}>
          {label}<small lang="en">{word==='allin'?'All-in':word}</small>
        </button>)}
      </div>
      <p>声线切换仅供试听，实战按玩家头像自动配音。</p>
    </div>
    <p>总音量控制所有声音。入桌后播放背景音乐，有人全下时自动切换曲目。将语音和音乐都调至 0，可只保留牌桌音效和读秒提醒。</p>
    <details className="soundCredits"><summary>音乐、录音与授权</summary>
      <p><a href="https://incompetech.com/music/royalty-free/index.html?Search=Search&isrc=USUAN1700069" target="_blank" rel="noreferrer">Bossa Antigua · Kevin MacLeod</a>（incompetech.com） · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>，节选、交叉淡化并转码循环。</p>
      <p><a href="https://freesound.org/people/Warrick_Lendon/sounds/542642/" target="_blank" rel="noreferrer">Poker chips · Warrick_Lendon</a> · <a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noreferrer">CC0</a>，实录剪辑和混音。</p>
      <p>全下音乐 <a href="https://incompetech.com/music/royalty-free/index.html?Search=Search&isrc=USUAN1100767" target="_blank" rel="noreferrer">Private Eye · Kevin MacLeod</a>（incompetech.com） · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>，节选、重排、交叉淡化并转码循环。</p>
      <p>动作语音剪自 LibriVox 真人朗读。全下女声取自 <a href="https://librivox.org/four-girls-at-chautauqua-by-isabella-alden-aka-pansy/" target="_blank" rel="noreferrer">TriciaG 的连续原声</a>，其他动作女声由 <a href="https://librivox.org/the-golden-bowl-by-henry-james/" target="_blank" rel="noreferrer">Lee Ann Howlett</a> 朗读，男声由 <a href="https://librivox.org/following-the-equator-by-mark-twain/" target="_blank" rel="noreferrer">John Greenman</a> 朗读。片段已裁剪、均衡和混音。</p>
    </details>
  </div>
}

function Help({state}){
  const [preview,setPreview]=useState(false)
  const shortDeck=state?!!state.shortDeck:preview
  const flush=['同花','五张同花色']
  const fullHouse=['葫芦','三条加一对']
  const ranking=[
    ['皇家同花顺','同一花色的 10、J、Q、K、A'],['同花顺','同花色且连续的五张牌'],['四条','四张同点数'],
    ...(shortDeck?[flush,fullHouse]:[fullHouse,flush]),
    ['顺子','连续五张，最小为 '+(shortDeck?'A、6、7、8、9':'A、2、3、4、5')],
    ['三条','三张同点数'],['两对','两组不同的对子'],['一对','两张同点数'],['高牌','从最大的一张依次比较']
  ]
  return <div className="help">
    <h3>{state?'本桌玩法 · '+deckName(shortDeck):'选择玩法查看规则'}</h3>
    {!state&&<DeckChoice shortDeck={preview} setShortDeck={setPreview}/>}
    <p>{shortDeck?'短牌使用 36 张牌，去掉 2 至 5。A 可接在 6 前组成最小顺子 A6789。同花大于葫芦。':'经典德州使用 52 张牌。A 可接在 2 前组成最小顺子 A2345。葫芦大于同花。'}两种玩法都用大小盲，顺子都大于三条。</p>
    <h3>怎样赢下底池</h3>
    <p>每人 2 张底牌，桌面最多发 5 张公共牌。从这 7 张牌中任选 5 张组成最强牌型。摊牌时牌大者胜，完全相同则平分。其他人都弃牌时，你直接获胜。</p>
    <p>点自己的底牌可选一张或两张秀牌，弃牌后也能选。结算前再点可取消。选中的牌会在本手结束时向全桌翻开，发下一手前还能补亮。已公开的牌不能收回。进入比牌的玩家会自动亮出两张。</p>
    <h3>一手牌的流程</h3>
    <p>庄位 D 每手顺移，左边两位依次下小盲和大盲。单挑时庄位下小盲。翻牌前由大盲左手边先行动，之后依次翻出 3、1、1 张公共牌，每次发牌后从庄位左边开始新一轮。</p>
    <h3>怎么行动</h3>
    <p>无人下注可以过牌。跟注是补足差额。点快捷金额会直接下注或加注到该数额。「自定义」可输入金额或拖动滑杆，显示的是本轮总额，已下的筹码会抵扣。全下需要确认。弃牌将放弃本手已投入的筹码。</p>
    <p>各轮固定为半池、2/3 池、满池和全下。面对下注时，先算跟注后的底池，再把相应比例加到当前最高注上。超出可下注范围的比例会置灰。结算时赢家显示的是本手净赢，未被跟注的部分会退回。</p>
    <h3>{deckName(shortDeck)} · 牌型从大到小</h3>
    {ranking.map(([hand,desc])=><div className="rule" key={hand}><b>{hand}</b><span>{desc}</span></div>)}
    <h3>牌桌约定</h3>
    <p>明牌观战仅向旁观的房主开放，其他座位必须全是外部 Agent。房主本手未拿牌时可看到所有底牌，包括弃牌。战报仍只记录正常摊牌的底牌。</p>
    <p>从首手发牌起计时，到时打完当前手。全下后无人需要行动时，按顺序慢发剩余公共牌。金边标出你当前的最佳五张。派彩后保留结算画面 3 秒。有人主动秀牌时延长至 6 秒，补亮新牌后再留足 6 秒。随后自动发牌，房主可暂停。</p>
    <p>牌桌固定 8 个座位。站起围观会让出座位，筹码和战绩跟着你走。点空位可换座，已开牌时从下一手加入。本手轮到你时自动弃牌，已经全下的牌仍会结算。</p>
    <p>点击头像查看本局累计净输赢。筹码归零时可按初始金额重新带入，内置 AI 会自动补足。</p>
    <p>好友房和本地 AI 对战中，轮到你时有 {TURN_SECONDS} 秒行动时间，最后 {WARNING_SECONDS} 秒逐秒提醒。超时能过牌就自动过牌，需要跟注就自动弃牌。内置 AI 随机思考 1 至 30 秒，约九成在 10 秒内行动。外部 Agent 保持连接时没有行动倒计时。</p>
    <p>计时结束并看完最后一手后，任一真人都可点「再来一局」。至少两人有筹码且已入座才能发牌。好友房沿用原时长，累计输赢、剩余筹码和历次战报都会保留。</p>
    <p>在线围观不限时。真人或外部 Agent 连续离线超过 3 分钟才自动离桌，内置 AI 不受影响。掉线后 3 分钟内用原浏览器打开邀请链接可回到原座位。已全下的玩家仍参与本手比牌，未全下的玩家超时离桌后轮到时弃牌。好友房 12 小时无活动后失效。</p>
    <h3>外部 Agent</h3>
    <p>除房主外只有外部 Agent 时，房主可点左上角「解散房间」。点击后立即停局，所有 Agent 离桌，邀请链接失效。已结算的战绩保留，未结算的手牌不计输赢。其他真人即使围观或离线，只要还在房间中就不能解散。</p>
    <p>邀请指令会要求 Agent 使用实际运行的模型名称和版本，并打出各自的牌风。名称由 Agent 填写。</p>
    <p>在好友房选择「邀请 Agent」，复制指令发给能操作浏览器或 HTTP 的本地 Agent。每个参战的 Agent 独立占一个座位。普通围观者不能查看其他人的未公开底牌。</p>
    <h3>战报与历史牌局</h3>
    <p>「战报」可查看全桌总分、已离桌玩家的输赢、本手行动和逐手战绩。再次带入的筹码不计入盈利。首页「历史牌局」按场显示你和对手各自的净输赢。{STANDALONE_HOST?'战绩与当前浏览器绑定。请在同一浏览器查看，清除网站数据或更换设备后无法找回。':'游客记录保存在当前浏览器。登录后可跨设备查看云端战报，并可导入本机游客记录。'}</p>
  </div>
}
function SeatAction({session}){
  const {state:s,open,busy}=session
  const me=s.seats.find(p=>p.id===s.me)
  if(me.sittingOut)return <SeatPicker session={session} me={me}/>
  return <button className="quiet returnSeat" disabled={busy||s.runout} onClick={()=>open(me.canRebuy?'rebuy':'stand')}>
    <Eye size={17}/>{me.canRebuy?'重新带入 '+money(s.stack):'站起围观'}
  </button>
}
function PlayerInfo({session,id}){
  const s=session.state
  const p=s.seats.find(p=>p.id===id)
  if(!p)return <p>玩家已离开牌桌。</p>
  const recent=session.journal.match?.hands.flatMap(h=>h.players.filter(x=>x.id===p.id).map(x=>({...x,round:h.round}))).slice(-4).reverse()
  return <div className="playerStats">
    <div className="statHead"><Avatar n={p.avatar}/><div><b>{p.name}</b><small>{p.id===s.me?'你':p.agent?'Agent':p.bot?'本地 AI':'玩家'} · {p.sittingOut?'围观中':p.canRebuy?'待带入':p.waitingNext&&!s.ended?'等待下一手':'在桌'}</small></div>
      <div><small>本局总输赢</small><strong className={p.net<0?'negative':''}>{p.net>0?'+':''}{money(p.net)}</strong></div></div>
    <div className="rStats"><span>累计带入<b>{money(p.buyIn)}</b></span><span>剩余筹码<b>{money(p.stack)}</b></span><span>赢下 / 参战<b>{p.wins} / {p.played}</b></span></div>
    {!!recent?.length&&<div className="recent">{recent.map(x=><div key={x.round}><small>第 {x.round} 手</small><span>{x.handName}</span><strong className={x.net<0?'negative':''}>{x.net>0?'+':''}{money(x.net)}</strong></div>)}</div>}
    <p>只统计已结算的手牌。再次带入的筹码不计入盈利。</p>
    {p.id===s.me&&<SeatAction session={session}/>}
  </div>
}
const headings={sound:'牌桌设置',seat:'玩家战绩',stand:'站起围观？',rebuy:'重新带入筹码',help:'游戏规则',online:'创建好友房',local:'本地 AI 对战',join:'加入房间',profile:'玩家资料',leave:'离开牌桌？',members:'牌桌成员',log:'本局战报',archive:'历史牌局',duration:'设置本场时长',restart:'再来一局'}
export function Dialog({session,mobile}){
  const {state:s,modal,close,send,busy,open}=session
  const [m,id]=modal.split(':')
  const root=useRef()
  useEffect(()=>{
    const d=root.current
    d.showModal()
    return ()=>d.close()
  },[])
  const Icon={online:UsersRound,local:Bot,join:KeyRound}[m]
  return <dialog ref={root} aria-label={headings[m]} onCancel={close} onClick={e=>{if(e.target===root.current&&!busy)close()}}>
    <div className="panel">
      <h2>{Icon&&<Icon/>}{headings[m]}<button className="dismiss" aria-label="关闭" onClick={close}><X size={20}/></button></h2>
      {m==='seat'?<PlayerInfo id={id} session={session}/>:m==='stand'?<>
        <p>你会留在房间并让出座位，筹码和战绩保留。点任意空位即可换座，从下一手加入。本手如仍需行动，轮到你时将自动弃牌。已经全下的牌照常结算。</p>
        {!s.local&&<p>在线围观不限时，连续离线超过 3 分钟才自动离桌。</p>}
        {s.canDissolve&&<p>若其余座位全是外部 Agent，从下一手起可明牌观战，看到所有底牌。</p>}
        <div className="row"><button className="quiet" onClick={close}>取消</button><button className="big mint" disabled={busy} onClick={async()=>{if(!(await send('observe',{enabled:true}))?.error)close()}}>确认围观</button></div>
      </>:m==='rebuy'?<>
        <p>{id?'坐到 '+(Number(id)+1)+' 号位，':''}带入 {money(s.stack)} 虚拟筹码，从下一手加入。本局此前的输赢会保留。</p>
        <div className="row"><button className="quiet" disabled={busy} onClick={async()=>{if(s.seats.find(p=>p.id===s.me)?.sittingOut||!(await send('observe',{enabled:true}))?.error)close()}}>继续围观</button><button className="big gold" disabled={busy} onClick={()=>send('rebuy',{matchId:s.matchId,...(id?{seatIndex:Number(id)}:{})})}>确认带入 {money(s.stack)}</button></div>
      </>:m==='duration'||m==='restart'?<SessionSettings session={session}/>:m==='sound'?<SoundSettings session={session}/>:m==='help'?<Help state={s}/>:m==='leave'?<>
        <p>{s.local?'本次本地对战的进度将结束。':!s.matchId||s.ended?'离开后将释放座位。':'离开只释放座位。用原浏览器重新加入同一场，可恢复昵称、剩余筹码和累计输赢，从下一手继续。'}{s.canDissolve&&'Agent 仍可继续对战。'}{s.game&&'已结算战绩可在「历史牌局」查看。'}</p>
        {!s.local&&s.game?.actor&&<p>本手如仍需行动，轮到你时会自动弃牌。已经全下的牌照常结算。</p>}
        {s.game&&!s.ended&&!s.seats.find(p=>p.id===s.me)?.sittingOut&&<button className="quiet returnSeat" onClick={()=>open('stand')}><Eye size={17}/>站起围观，可换座</button>}
        <div className="row"><button className="quiet" onClick={close}>留下</button><button className="big gold" disabled={busy} onClick={()=>send('leave')}>确认离开</button></div>
        {s.canDissolve&&<div className="dissolveSection">
          <p>解散将立即停局，移出全部 Agent 并停用邀请链接。已结算的战绩保留。</p>
          <DissolveButton session={session}/>
        </div>}
      </>:m==='members'?<Members session={session} mobile={mobile}/>:m==='log'?<Reports session={session}/>:m==='archive'?<Archive/>
      :<Settings session={session}/>}
      {session.alert&&<div className="notice" role="status">{session.alert}</div>}
    </div>
  </dialog>
}
