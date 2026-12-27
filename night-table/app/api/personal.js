import {getChatGPTUser} from '../chatgpt-auth'

// A site-scoped account, never a nickname, room key, or client-supplied ID.
export async function account() {
  const user=await getChatGPTUser()
  if(!user)return ''
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(user.userId))
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
}

export function storeHand(db,owner,meta,h,guard){
  const player=h.players.find(p=>p.id===meta.me)
  const args=[owner,meta.id,h.hand,h.at,player?.net??0,player?1:0,JSON.stringify(meta),JSON.stringify(h)]
  // The room write and its ledgers must all win the same compare-and-swap.
  const condition=guard?' FROM rooms WHERE room=? AND rev=?':''
  if(guard)args.push(...guard)
  return db.prepare('INSERT OR IGNORE INTO personal_hands (owner,match,hand,stamp,net,played,meta,summary) SELECT ?,?,?,?,?,?,?,?'+condition).bind(...args)
}

export function roomLedgers(db,r,people,guard){
  const h=r.lastResult
  return people.filter(s=>s.owner&&!s.agent&&!s.bot).map(s=>{
    const meta={id:r.matchId+'.'+s.id,me:s.id,seatName:s.name,local:false,shortDeck:!!r.shortDeck,startedAt:r.startedAt,
      bb:r.bb,stack:r.stack,buyIn:s.buyIn??r.stack,minutes:r.minutes||0,updatedAt:h.at,
      ended:!!r.endsAt&&h.at>=r.endsAt,left:!!s.left}
    return storeHand(db,s.owner,meta,h,guard)
  })
}
