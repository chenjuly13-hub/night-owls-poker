import {evaluate} from './rules.mjs'

// Omit zero, one or two cards. Prefer playing the board on ties.
function* candidates(cards){
  if(cards.length===5){yield cards.slice();return}
  for(let i=0;i<cards.length;i++){
    if(cards.length===6)yield cards.filter((_,k)=>k!==i)
    else for(let j=i+1;j<cards.length;j++)yield cards.filter((_,k)=>k!==i&&k!==j)
  }
}

// At most 21 choices, using only the cards currently visible.
// Arrange pairs and sets first, then kickers in decreasing order.
export function bestFive(cards,shortDeck=false){
  if(cards.length<5||cards.length>7)return []
  const score=evaluate(cards,shortDeck).score
  for(const five of candidates(cards)){
    if(evaluate(five,shortDeck).score!==score)continue
    const category=score>>20
    const low=(category===4||category===8)&&(score&15)===(shortDeck?9:5)
    const rank=c=>low&&c[0]==='A'?-1:'23456789TJQKA'.indexOf(c[0])
    const count=c=>five.filter(x=>x[0]===c[0]).length
    return five.sort((a,b)=>count(b)-count(a)||rank(b)-rank(a))
  }
  return []
}
