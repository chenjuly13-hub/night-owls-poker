import {useRef,useState} from 'react'
import {Eye,Check} from 'lucide-react'

// The two hit areas share one queue for this hand. A second tap can arrive
// before the first reply, including when selecting both cards after a fold.
export function PocketChoice({s,player,send}){
  const [pending,setPending]=useState(null)
  const queue=useRef(null)
  const ending=s.runout||s.game.street==='done'
  const confirmed=player.showMask||0
  const selected=pending??confirmed
  const locked=ending?confirmed:0
  async function toggle(bit){
    const next=ending?selected|bit:selected^bit
    if(selected===next)return
    setPending(next)
    if(queue.current){
      queue.current.mask=next
      return
    }
    const work=queue.current={mask:next}
    try{
      while(true){
        const mask=work.mask
        const result=await send('showCards',{mask,matchId:s.matchId,hand:s.hand})
        if(!result||result.error||result.matchId!==s.matchId||result.hand!==s.hand||mask===work.mask)break
      }
    }finally{
      queue.current=null
      setPending(null)
    }
  }
  const hint=selected?(s.game.street==='done'&&pending===null?'已亮牌':ending?'将亮牌':'已选秀牌'):(ending?'点牌亮出':'点牌可秀')
  return <>
    {[1,2].map(bit=>{
      const picked=!!(selected&bit)
      const fixed=!!(locked&bit)
      const label=(bit===1?'左牌':'右牌')+' · '+(fixed?(s.runout?'结算时亮出':'已公开'):s.runout?'结算时向全桌亮出':ending?'立即向全桌亮出':picked?'取消秀牌':'本手结束时向全桌亮出')
      return <button type="button" key={bit} className="showPick" title={label} aria-label={label}
        aria-pressed={picked} disabled={fixed} onClick={()=>toggle(bit)}>
        {picked&&<i>{fixed?<Eye/>:<Check/>}</i>}
      </button>
    })}
    <span className="showHint" data-picked={!!selected} aria-live="polite">{hint}</span>
  </>
}
