import {memo} from 'react'
import {Court} from './court'

export function Avatar({n=0}){
  return <span className="avatar" style={{backgroundPosition:(n%3)*50+'% '+Math.floor(n/3)*50+'%'}}/>
}

export function Cards({cards}){
  return <span className="rCards">{cards.map(c=><b key={c} className={'hd'.includes(c[1])?'redPip':''}><span className="cardRank">{c[0]==='T'?'10':c[0]}</span>{suits[c[1]]}</b>)}</span>
}
const suits={s:'♠',d:'♦',h:'♥',c:'♣'}

// Ignore unrelated turn updates even if best is a freshly computed Set.
const highlighted=({face,best})=>best?.size===5?(best.has(face)?' bestCard':' spareCard'):''
export const Card=memo(function Card({face,back=false,compact=false,best,reveal=false}){
  if(!face) return <span className={'card '+(back?'back':'space')} aria-hidden="true"/>
  const rank=face[0]==='T'?'10':face[0],suit=face[1]
  const crimson=suit==='h'||suit==='d'
  const highlight=highlighted({face,best})
  return <span className={'card face'+(crimson?' red':'')+highlight+(reveal?' flipPocket':'')} role="img"
    aria-label={suits[suit]+rank+(highlight===' bestCard'?' 最佳五张':'')}>
    <Court rank={rank} suit={suit} compact={compact||back}/>
  </span>
},(a,b)=>a.face===b.face&&a.back===b.back&&a.compact===b.compact&&a.reveal===b.reveal&&highlighted(a)===highlighted(b))
