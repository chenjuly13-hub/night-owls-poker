import {memo,useId,useState} from 'react'
import {showdownClock} from '../game/showdown.mjs'
import {victoryTier} from '../game/victory.mjs'

// The two flames share an illustration but rise independently. A stable hand
// key lets a sync, street change or chat message leave the animation running.
export const AllInFire=memo(function AllInFire(){
  const id=useId()
  return <span className="allInFire" aria-hidden="true">
    {[0,1].map(side=><svg key={side} viewBox="0 0 112 160" preserveAspectRatio="none" focusable="false">
      {!side&&<defs>
        <linearGradient id={id} x1="0" y1="0" x2=".1" y2="1">
          <stop stopColor="#fd5a18"/><stop offset=".35" stopColor="#eb3315"/>
          <stop offset=".76" stopColor="#ff840a"/><stop offset="1" stopColor="#ffe175"/>
        </linearGradient>
        <g id={id+'-plume'}>
          <path fill={'url(#'+id+')'} d="M111 151C80 155 51 148 34 135S21 108 9 92Q26 98 32 110C36 86 5 70 22 41Q21 56 39 66C37 46 58 40 46 16C67 25 72 49 66 64C86 48 65 23 97 2C82 27 109 31 100 56Q109 50 111 41Z"/>
          <path fill="#ff971c" d="M108 151C75 155 33 143 25 115Q34 121 41 121C44 95 22 85 27 63Q34 78 50 83C39 63 59 53 55 34C73 62 52 65 66 86C92 60 72 49 88 28C87 55 110 59 108 86Z"/>
          <path fill="#ffe36c" d="M105 147C73 149 44 135 36 126Q49 129 51 116C54 103 37 98 41 88Q45 95 61 99Q61 83 53 77C69 78 73 96 75 103C91 88 72 75 92 53Q90 63 102 79Z"/>
          <path fill="#fff9c9" d="M99 143Q48 137 57 109Q61 119 72 118Q74 109 69 99Q83 103 88 119L99 86Z"/>
        </g>
        <g id={id+'-sparks'}>
          <path fill="#ff8b24" d="M5 72q8 3 6 16Q1 80 5 72M32 29q7 3 2 15q-4-6-2-15M65 15l4 4-1 6-4-5Z"/>
          <path fill="#ffe585" d="M3 112l6 2 4 8-7-5Zm40-63q3 9-4 13q-1-9 4-13M79 11l4-6 1 7-4 5Zm-59 5 2-4 2 4-2 5Z"/>
        </g>
      </defs>}
      <use href={'#'+id+'-plume'} className="firePlume"/>
      <use href={'#'+id+'-sparks'} className="fireEmbers"/>
    </svg>)}
  </span>
})

// Painted as one layer per wave. The open centre keeps cards and names legible.
const sparks=<svg className="prizeSparks" viewBox="-100 -100 200 200" preserveAspectRatio="none" fill="#ffe8a1">
  <path d="M-79 -32q2 12 9 14-7 1-9 14-1-13-9-14 8-2 9-14M69 19q2 14 10 16-8 2-10 16-2-14-10-16 8-2 10-16M43-87q1 12 8 13-7 2-8 13-2-11-9-13 7-1 9-13M-33 61q2 12 9 13-7 2-9 13-1-11-8-13 7-1 8-13"/>
  <path fill="#fffbe2" d="M-58-68l4 9-4 9-4-9ZM77-36l4 8-4 8-4-8ZM-68 27l4 8-4 8-4-8ZM21 72l4 7-4 7-4-7ZM-14-92l3 7-3 7-3-7Z"/>
  <path stroke="#ffcd56" strokeWidth="3" strokeLinecap="round" d="M-82 19h.1M60-55h.1M-41-69h.1M42 62h.1M-55 51h.1M8-71h.1M-5 82h.1M87 4h.1"/>
</svg>

// Two sweeps around the outside, drawn on one animated surface. The centre
// stays clear so even at full brightness no sparkle passes over a face index.
const shower=<svg viewBox="0 0 360 130" className="prizeShower" fill="none">
  {['','translate(360 0) scale(-1 1)'].map(side=>
    <g key={side} transform={side}>
      <path fill="#ffca56" opacity=".56" d="M129 124Q51 118 17 61Q57 112 129 124M120 122Q54 91 50 27Q58 92 120 122M128 121Q90 91 85 48Q99 95 128 121M114 124Q53 123 18 102Q61 121 114 124"/>
      <path stroke="#fff2ae" strokeLinecap="round" strokeDasharray="2 9 1 5 .1 3" strokeWidth="1.35"
        d="M116 118Q53 100 31 37M114 125Q62 131 10 100M120 114Q76 86 68 14M115 121Q31 86 12 47"/>
      <path fill="#ffdb77" d="M30 52l3 8 7 3-7 2-3 9-2-9-7-2 7-3ZM72 63l2 7 5 2-5 2-2 7-2-7-5-2 5-2ZM20 88l2 5 5 2-5 1-2 5-1-5-5-1 5-2ZM86 104l3 7 6 2-6 2-3 8-2-8-6-2 6-2Z"/>
      <path fill="#fff9c7" d="M52 12l1.5 8 6 1.5-6 2-1.5 8-2-8-5-2 5-1.5ZM49 80l2 5 5 1-5 1.5-2 5-1-5-5-1.5 5-1ZM90 36l1.5 5 4.5 2-4.5 1-1.5 5-1.5-5-5-1 5-2Z"/>
      <path stroke="#ffce53" strokeWidth="3" strokeLinecap="round" d="M12 75h.1M33 25h.1M49 107h.1M81 25h.1M82 90h.1M99 81h.1M38 94h.1M57 39h.1M10 114h.1"/>
    </g>
  )}
</svg>

export function Celebration({net,bb,state}){
  const tier=victoryTier(net,bb)
  // Freeze on mount so a routine room sync never rewinds the animation.
  const [delay]=useState(()=>{
    const {award,still}=showdownClock(state.game)
    const elapsed=state.now-(state.lastResult?.at??state.now)+(state.received?Date.now()-state.received:0)
    if(elapsed>=still||globalThis.document?.hidden)return null
    return Math.round((award?award+380:590)-elapsed)
  })
  if(!tier||delay===null)return null
  return <span className="prize" aria-hidden="true" data-tier={tier} style={{'--arrival':delay+'ms'}}>
    {sparks}
    {tier>=3&&shower}
    {tier===4&&<span className="encore">{sparks}</span>}
    {tier>=3&&<><i/><i/>{tier===4&&<><i/><i/></>}</>}
  </span>
}
