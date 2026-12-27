import {STANDALONE_HOST} from './host-mode.mjs'
import {saveMatch,readMatch,listMatches} from '../game/archive.mjs'

let identity
async function api(url,options){
  const response=await fetch('/api/archive'+url,{signal:AbortSignal.timeout(9500),cache:'no-store',...options})
  if(!response.ok)throw Error(STANDALONE_HOST?'战绩保存失败':'账号同步失败')
  return response.json()
}
export function who(){
  if(globalThis.location?.protocol==='file:')return Promise.resolve({owner:'',offline:true})
  if(identity)return identity
  const pending=api('?account').then(data=>{
    if(identity===pending&&data?.unavailable)identity=undefined
    return data
  }).catch(()=>{
    if(identity===pending)identity=undefined
    return {owner:'',unavailable:true}
  })
  identity=pending
  return pending
}
const scoped=(owner,id)=>owner?owner+'~'+id:id
const external=id=>id.split('~').at(-1)
export async function readDevice(id,account=who()){
  const {owner}=await account
  const m=await readMatch(scoped(owner,id))
  return m&&{...m,id}
}
export async function storeDevice(m,account=who()){
  const {owner}=await account
  await saveMatch({...m,id:scoped(owner,m.id)})
}
export async function upload(match,subset,account=who()){
  const {owner}=await account
  if(!owner)return
  const {hands,...meta}=match
  meta.seatName??=hands.flatMap(h=>h.players).find(p=>p.id===meta.me)?.name||'旁观玩家'
  meta.minutes??=0
  const parts=subset||hands
  for(let i=0;i<Math.max(1,parts.length);i+=8){
    const body=JSON.stringify({owner,meta,hands:parts.slice(i,i+8)})
    await api('',{method:'POST',headers:{'Content-Type':'application/json'},body,keepalive:body.length<18000})
  }
}
export async function library(){
  const account=await who()
  const {owner}=account
  let local=[],cloud=[],deviceError=false,cloudError=!!account.unavailable
  try{local=await listMatches()}catch{deviceError=true}
  if(owner)try{
    const data=await api('')
    if(data.owner!==owner)throw Error()
    cloud=data.items
  }catch{cloudError=true}
  const byId=new Map(cloud.map(m=>[m.id,{...m,cloud:true}]))
  const guest=[]
  for(const row of local){
    const id=external(row.id)
    if(row.id!==scoped(owner,id)){
      if(owner&&id===row.id&&row.count&&!byId.has(id))guest.push(id)
      continue
    }
    const saved=byId.get(id)
    if(!saved||row.count>saved.count||row.count===saved.count&&row.updatedAt>saved.updatedAt){
      if(owner&&!cloudError)try{
        await upload(await readDevice(id))
      }catch{cloudError=true}
      byId.set(id,{...row,id,cloud:!!saved||!!owner&&!cloudError})
    }
  }
  const items=Array.from(byId.values()).sort((a,b)=>b.updatedAt-a.updatedAt)
  return {account,items,guest,deviceError,cloudError}
}
export async function importGuest(ids){
  let missed=0
  for(const id of ids){
    try{
      const m=await readMatch(id)
      if(m){await upload(m);await storeDevice(m)}
    }catch{missed++}
  }
  return missed
}
