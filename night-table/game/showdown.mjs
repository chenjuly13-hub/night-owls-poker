import {evaluate} from './rules.mjs'

// All times are relative to the last action. The same schedule drives the
// table, sound track, and server-side deadline, including after reconnection.
export const RESULT_MS=3000
export const SHOW_MS=6000
export const AWARD_MS=950
export const FLIGHT_MS=550
export const STAGGER_MS=38
const noFlips=[]
const beats={
  0:[1200,1550,1900,3500,5100],
  3:[1200,2800],
  4:[1200]
}
export function showdownClock(game){
  const flips=beats[game?.runoutFrom]||noFlips
  const river=flips.at(-1)??0
  const lead=game?.showdown?river+1100:0
  const award=game?.showdown?river+1950:0
  const land=award?award+FLIGHT_MS+Math.max(0,game.payouts.length-1)*STAGGER_MS:0
  const still=award+AWARD_MS
  const voluntary=game?.street==='done'&&game.players.some(p=>p.showMask&&(p.folded||!game.showdown))
  return {flips,lead,award,land,still,deal:still+(voluntary?SHOW_MS:RESULT_MS)}
}

// A short stack can beat everyone for the main pot while a weaker hand
// takes a bigger side pot. Only rank the actual face-up contenders here.
function strongest(g){
  const ranks=g.players.filter(p=>!p.folded&&p.cards.length===2)
    .map(p=>({id:p.id,...evaluate([...p.cards,...g.board],g.shortDeck)}))
  const top=Math.max(...ranks.map(p=>p.score))
  return ranks.filter(p=>p.score===top).map(({id,hand})=>({id,hand}))
}

// Settlement stays atomic for the engine and the ledger. During the public
// reveal, present only what is on the felt, including in seat stats and logs.
export function revealView(s,elapsed){
  const g=s?.game
  if(g?.street!=='done'||!s.lastResult)return s
  const {flips,lead,land}=showdownClock(g)
  if(!land||elapsed>=land)return s
  const count=flips.length?g.runoutFrom+flips.filter(time=>time<=elapsed).length:g.board.length
  const results=s.lastResult.players
  const seats=s.seats.map(p=>{
    const result=results.find(r=>r.id===p.id)
    if(!result)return p
    const hand=g.players.find(player=>player.id===p.id)
    const stack=hand.stack-result.won
    return {...p,stack,buyIn:p.buyIn-(p.stack-hand.stack),net:p.net-result.net,canRebuy:false,
      played:Math.max(0,p.played-1),wins:Math.max(0,p.wins-Number(result.net>0))}
  })
  const players=g.players.map(p=>{
    const stack=p.stack-(g.payouts.find(w=>w.id===p.id)?.amount||0)
    const visible={...p,stack,action:p.folded?'弃牌':stack===0?'全下':'摊牌'}
    delete visible.shownCards
    if(p.id!==s.me)delete visible.showMask
    return visible
  })
  const log=g.log.filter(e=>e.kind!=='payout'&&(e.kind!=='street'||e.count<=count))
  return {...s,seats,lastResult:null,ended:false,runout:true,leaders:elapsed>=lead?strongest(g):null,
    game:{...g,players,board:g.board.slice(0,count),log,payouts:[],street:'runout'}}
}
