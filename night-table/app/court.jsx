import {memo,useId} from 'react'
import {Portrait} from './portraits'

// Fit the wider ten and court letters inside the same index on both corners.
function Rank({rank}){
  const width=rank==='10' ? .61 : 'AQK'.includes(rank) ? .74 : 1
  // Reserve space below the baseline for the Q's tail.
  return <text className="cardRank" textAnchor="middle" y={rank==='Q' ? 28 : 30}
    fontSize={rank==='Q' ? 38 : 41} transform={`translate(11 0) scale(${width} 1)`}>{rank}</text>
}

const suits={
  s:'M50 1C36 22 4 36 4 58C4 80 30 89 46 69Q44 88 30 97H70Q56 88 54 69C70 89 96 80 96 58C96 36 64 22 50 1Z',
  h:'M50 97C41 77 3 55 3 28C3 3 36 -5 50 19C64 -5 97 3 97 28C97 55 59 77 50 97Z',
  c:'M50 1C30 1 20 24 36 41C18 32 2 45 2 62C2 85 32 93 46 69Q45 87 31 97H69Q55 87 54 69C68 93 98 85 98 62C98 45 82 32 64 41C80 24 70 1 50 1Z',
  d:'M50 0Q67 26 90 50Q67 74 50 100Q33 74 10 50Q33 26 50 0Z'
}
const pair=y=>[[37,y],[63,y]]
const four=[...pair(21),...pair(119)]
const six=[...four,...pair(70)]
const eight=[...pair(16),...pair(52),...pair(88),...pair(124)]
const spots={
  2:[[50,24],[50,116]],3:[[50,24],[50,70],[50,116]],
  4:four,5:[...four,[50,70]],6:six,7:[...six,[50,45.5]],
  8:[...six,[50,45.5],[50,94.5]],9:[...eight,[50,70]],10:[...eight,[50,34],[50,106]]
}
function Pip({suit,x,y,size}){
  return <path d={suits[suit]} transform={`translate(${x} ${y}) scale(${size/100}) translate(-50 -50)`}/>
}

function Ace({suit}){
  if(suit!=='s')return <Pip suit={suit} x={50} y={70} size={54}/>
  return <g transform="translate(17 37) scale(.66)">
    <path d={suits.s}/>
    <path d={suits.s} transform="translate(5 5) scale(.9)" stroke="#e8be68" strokeWidth="1.6" fill="none"/>
    <path fill="#ffedb5" d="M50 25L54 33L50 41L46 33ZM25 44Q36 45 50 55Q64 45 75 44L71 57Q72 71 50 81Q28 71 29 57ZM33 54Q38 66 47 63Q44 56 33 54ZM67 54Q56 56 53 63Q62 66 67 54ZM46 67L50 74L54 67Z" fillRule="evenodd"/>
  </g>
}

export const Court=memo(function Court({rank,suit,compact}){
  const id=useId()
  const mark=<Rank rank={rank}/>
  if(compact)return <svg aria-hidden="true" className="compactPrint" viewBox="0 0 100 140" fill="currentColor">
    <g transform="translate(28 9) scale(2 1.9)">{mark}</g>
    <Pip suit={suit} x={50} y={104} size={54}/>
  </svg>
  const size=+rank<=3?32:+rank<=6?23:+rank<=8?21:18
  return <svg aria-hidden="true" className="deckPrint" viewBox="0 0 100 140" fill="currentColor">
    <g id={id} className="corner">
      <g transform="translate(3 5) scale(.88 .94)">{mark}</g>
      <Pip suit={suit} x={12.7} y={47} size={19}/>
    </g>
    <use href={'#'+id} transform="rotate(180 50 70)"/>
    {spots[rank]?spots[rank].map(([x,y])=>
      <Pip key={x+'-'+y} suit={suit} x={x} y={y} size={y>70?-size:size}/>
    ):rank==='A'?<Ace suit={suit}/>:<g transform="translate(24 11) scale(.52 .59)">
      <g id={id+'-bust'}><Portrait rank={rank} suit={suit}/></g>
      <use href={'#'+id+'-bust'} transform="rotate(180 50 100)"/>
      <rect width="100" height="200" fill="none" stroke="#111d30" strokeWidth="2.5"/>
    </g>}
  </svg>
})
