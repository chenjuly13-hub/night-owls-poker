import {useMemo,useState} from 'react'
import {SlidersHorizontal,Minus,Plus,Check,ChevronsUp,Undo2} from 'lucide-react'
import {money,wagerOptions} from '../game/wagers.mjs'
import {ChipStack} from './chips'

export function Action({session,mode,change,mobile}){
  const {state:s,busy,send}=session
  const {call,min,max,canRaise}=s.legal
  const g=s.game
  const me=g.players.find(p=>p.id===s.me)
  const [amount,set]=useState(min)
  const valid=Number.isSafeInteger(amount)&&amount>=min&&amount<=max
  const disabled=busy
  const act=(move,n)=>{if(!disabled)send('move',{move,amount:n,turn:s.turn})}
  const cap=n=>Math.max(min,Math.min(max,n))
  const all=amount===max, verb=g.price?'加注':'下注'
  const options=useMemo(()=>wagerOptions(s),[s])
  const shift=delta=>set(cap((Number(amount)||min)+delta))
  const fill={'--filled':(valid&&max>min?(amount-min)/(max-min)*100:0)+'%'}

  if(mode==='callAll')return <div className="actionBox">
    <div className="callWarning">跟注需要投入全部剩余筹码 <b>{money(call)}</b></div>
    <div className="actions"><button className="big fold" onClick={()=>change('quick')}>取消</button>
      <button className="big gold confirm" disabled={disabled} onClick={()=>act('call')}>确认全下跟注 {money(call)}</button></div>
  </div>

  if(mode==='foldFree')return <div className="actionBox">
    <div className="callWarning">当前可以免费过牌，确定要直接<b>弃牌</b>吗？</div>
    <div className="actions"><button className="big mint" disabled={disabled} onClick={()=>act('check')}>过牌</button>
      <button className="big fold confirm" disabled={disabled} onClick={()=>act('fold')}>确认弃牌</button></div>
  </div>

  if(mode==='custom')return <div className="actionBox">
    <div className="customize">
      <div className="amountEditor">
        <button aria-label="减少 1 筹码" disabled={valid&&amount<=min} onClick={()=>shift(-1)}><Minus size={17}/></button>
        <input aria-label="本轮下注总额" inputMode="numeric" type="number" min={min} max={max} step="1" value={amount}
          onFocus={e=>e.target.select()} onChange={e=>set(e.target.value===''?'':Number(e.target.value))}/>
        <button aria-label="增加 1 筹码" disabled={valid&&amount>=max} onClick={()=>shift(1)}><Plus size={17}/></button>
      </div>
      <div className="limits">
        <div><button onClick={()=>set(min)}>最小 {money(min)}</button><button onClick={()=>set(max)}>全下 {money(max)}</button></div>
        <input aria-label="调整下注额" type="range" style={fill} min={min} max={max} step={1} value={valid?amount:min} onChange={e=>set(Number(e.target.value))}/>
      </div>
    </div>
    <div className="actions"><button className="big fold" disabled={busy} onClick={()=>{set(min);change('quick')}}>取消</button>
      <button className="big gold confirm" disabled={disabled||!valid} onClick={()=>act('raise',amount)}>
        {valid?<span>{all?'确认全下':verb+'至'} {money(amount)}<small>本次投入 {money(amount-me.bet)}</small></span>:'请输入 '+money(min)+' 至 '+money(max)+' 的整数'}
      </button></div>
  </div>

  return <div className="actionBox quickActions">
    <div className="presets">
      {options.length?options.map(o=>{
        const shove=o.label==='全下'
        const hint=o.reason?o.label+'为 '+money(o.amount)+'，'+o.reason+'（最小 '+money(min)+'，全下 '+money(max)+'）':undefined
        return <button className={shove?'shove':''} key={o.label} disabled={disabled||!!o.reason} title={hint}
          aria-label={hint||(shove?'全下 '+money(max)+'，需确认':verb+'至 '+money(o.amount)+'，'+o.label+'，点击即下')}
          onClick={o.reason?undefined:()=>{if(shove){set(max);change('custom')}else act('raise',o.amount)}}>
          <small>{o.label}{mobile&&!o.reason&&<span className="quickHint">{shove?'需确认':' · 即下'}</span>}</small>
          {o.reason?<small>{o.reason}</small>:<strong className={o.amount>=100000?'sixDigits':''}><ChipStack n={o.amount}/>{money(o.amount)}</strong>}
        </button>
      }):<span>{me.stack===call?'剩余筹码仅够全下跟注':'本轮不能继续加注'}</span>}
    </div>
    {canRaise&&<div className="raisePicker">
      <button aria-label="减少 1 筹码" disabled={busy||valid&&amount<=min} onClick={()=>shift(-1)}><Minus/></button>
      <input type="range" aria-label="调整下注额" style={fill} min={min} max={max} value={valid?amount:min} onChange={e=>set(Number(e.target.value))}/>
      <button aria-label="增加 1 筹码" disabled={busy||valid&&amount>=max} onClick={()=>shift(1)}><Plus/></button>
      <input type="number" aria-label="本轮下注总额" inputMode="numeric" min={min} max={max} value={amount}
        onFocus={e=>e.target.select()} onChange={e=>set(e.target.value===''?'':Number(e.target.value))}/>
    </div>}
    <div className="actions">
      <button disabled={disabled} className="big fold" onClick={()=>call?act('fold'):change('foldFree')}><Undo2 aria-hidden="true"/>弃牌</button>
      <button disabled={disabled} className="big mint" onClick={()=>me.stack===call?change('callAll'):act(call?'call':'check')}>
        {call?<>{me.stack===call?'全下跟注':'跟注'} <b>{money(call)}</b></>:<><Check aria-hidden="true"/>过牌</>}
      </button>
      <button disabled={disabled||!canRaise} className="big gold custom" onClick={()=>{set(min);change('custom')}}><SlidersHorizontal size={17}/>自定义{verb}</button>
      <button disabled={disabled||!canRaise||!valid} className="big gold placeBet" onClick={()=>all?change('custom'):act('raise',amount)}>
        {!canRaise?'不能加注':!valid?money(min)+' – '+money(max):<><ChevronsUp aria-hidden="true"/>{all?'全下':verb+'至'} <b>{money(amount)}</b></>}
      </button>
    </div>
  </div>
}
