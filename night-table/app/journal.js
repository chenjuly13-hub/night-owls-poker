import {useRef,useState} from 'react'
import {readDevice,storeDevice,upload,who} from './library.js'

function combine(a,b){
  const unique=new Map(a.map(h=>[h.hand,h]))
  for(const h of b)unique.set(h.hand,h)
  return Array.from(unique.values()).sort((x,y)=>x.hand-y.hand)
}

// The archive merges by hand number. Pass only immutable hands that have not
// been stored yet, including corrections and backfills after reconnection.
// Advance this checkpoint only after the queued write has succeeded.
export async function storeChanges(entry,snapshot,store=storeDevice){
  const hands=snapshot.hands.filter(hand=>!entry.saved?.has(hand))
  await store({...snapshot,hands},entry.account)
  entry.saved=new Set(snapshot.hands)
}

// Each tab keeps only its current match in memory. IndexedDB stores separate
// completed matches and persists each hand even before the player leaves.
export function useJournal(request,notify,agentRoom){
  const [match,show]=useState(null)
  const current=useRef(null)
  const [failed,error]=useState(false)
  const [cloudError,cloud]=useState(false)
  function record(entry,patch){
    entry.data={...entry.data,...patch}
    if(current.current===entry)show(entry.data)
    const snapshot=entry.data
    entry.write=entry.write.then(()=>storeChanges(entry,snapshot)).catch(()=>{
      if(!entry.failed)notify('本机存储不可用，本场战报暂时只能在牌桌查看')
      entry.failed=true
      if(current.current===entry)error(true)
    })
    entry.sync=entry.sync.then(async()=>{
      if(agentRoom)return
      let account=await entry.account
      if(account.unavailable){
        account=await (entry.account=who())
        if(account.unavailable){
          if(current.current===entry)cloud(true)
          return
        }
        if(account.owner){
          entry.write=entry.write.then(()=>{
            entry.saved?.clear()
            return storeChanges(entry,snapshot)
          }).catch(()=>{})
        }
      }
      if(!account.owner)return
      const pending=snapshot.hands.filter(h=>!entry.uploaded.has(h.hand))
      await upload(snapshot,pending,entry.account)
      for(const h of pending)entry.uploaded.add(h.hand)
      if(current.current===entry)cloud(false)
    }).catch(()=>{if(current.current===entry)cloud(true)})
  }
  async function recover(entry,s,key){
    const old=await readDevice(entry.data.id,entry.account).catch(()=>null)
    if(old?.hands?.length)record(entry,{hands:combine(entry.data.hands,old.hands)})
    if(s.local)return
    let after=s.hand-s.round
    const last=s.lastResult?.hand||0
    // Fill gaps left by reconnection or by a fast Agent-only table.
    while(after<last&&current.current===entry){
      const known=entry.data.hands.filter(h=>h.hand>after&&h.hand<=last)
      if(known.length===last-after)return
      const {hands}=await request({op:'history',room:s.room,matchId:s.matchId,key,after})
      if(!hands?.length||hands.at(-1).hand<=after)return
      record(entry,{hands:combine(entry.data.hands,hands)})
      after=hands.at(-1).hand
    }
  }
  function update(s,key){
    if(!s?.matchId||!s.game)return
    const id=s.matchId+'.'+s.me
    let entry=current.current
    const fresh=id!==entry?.data.id
    if(fresh){
      const {startedAt,local,bb,stack,minutes,me}=s
      const seatName=s.seats.find(p=>p.id===me)?.name
      entry=current.current={data:{id,startedAt,local,shortDeck:!!s.shortDeck,bb,stack,minutes,me,seatName,hands:[],left:false},
        write:Promise.resolve(),sync:Promise.resolve(),uploaded:new Set(),account:agentRoom?{owner:'agent'}:who()}
      error(false)
      cloud(false)
    }
    const result=s.lastResult
    const changed=result&&result.hand!==entry.data.hands.at(-1)?.hand
    const buyIn=s.seats.find(p=>p.id===s.me)?.buyIn
    if(fresh||changed||entry.data.ended!==s.ended||entry.data.buyIn!==buyIn){
      record(entry,{updatedAt:s.now,buyIn,ended:s.ended,hands:changed?combine(entry.data.hands,[result]):entry.data.hands})
    }
    if(!entry.loading&&result&&entry.data.hands.length<result.round&&s.now>=(entry.retry||0)){
      entry.loading=recover(entry,s,key).catch(()=>{entry.retry=s.now+4000}).finally(()=>{entry.loading=null})
    }
  }
  function finish(s,result,dissolved=false){
    const entry=current.current
    current.current=null
    show(null)
    if(!entry)return
    const hands=result?combine(entry.data.hands,[result]):entry.data.hands
    const partial=!dissolved&&!!s?.game?.actor&&s.hand!==hands.at(-1)?.hand
    const unfinished=partial?{round:s.round,board:s.game.board,pot:s.game.pot}:null
    record(entry,{hands,left:true,ended:dissolved||entry.data.ended,unfinished,updatedAt:Math.max(s.now,s.now+Date.now()-s.received)})
    return entry.write
  }
  return {match,failed,cloudError,update,finish}
}
