import { env } from 'cloudflare:workers'
import {account,roomLedgers} from '../personal'
import { command, createRoom, requireThat, tick, view, expireOffline, returningPlayer } from '../../../game/room.mjs'

const TTL = 12*60*60*1000
const utf8=new TextEncoder()
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}})

async function viewSignature(state){
  const {now,...rest}=state
  const buf=await crypto.subtle.digest('SHA-256',utf8.encode(JSON.stringify(rest)))
  return Array.from(new Uint8Array(buf,0,12),b=>b.toString(16).padStart(2,'0')).join('')
}

async function replyView(req,state){
  if(state.left||state.unseated||state.dissolved)return json(state)
  const sig=await viewSignature(state)
  if(req.op==='sync'&&typeof req.sig==='string'&&req.sig===sig){
    return json({unchanged:true,room:state.room,sig,now:state.now})
  }
  return json({...state,sig})
}

// Reopening a room in a new tab loses the tab key but keeps the server-issued
// browser identity. Never use a display name, avatar or client-provided owner.
// The original key remains usable by an already open tab. Secondary keys also
// require the matching browser identity and expire with this particular seat.
async function resolveSeat(r,input,owner){
  const {key,op}=input
  const resume=op==='resume'
  const direct=r.seats.find(s=>!s.left&&!s.bot&&s.key===key)
  if(direct){
    if(resume&&direct.agent)return null
    return resume?{...input,op:'sync'}:input
  }
  const secondary=r.seats.find(s=>!s.left&&!s.bot&&!s.agent&&s.reconnectKeys?.includes(key))
  if(secondary){
    const verified=owner||await account()
    requireThat(verified&&verified===secondary.owner&&!input.agent,'请用原浏览器重新加入')
    return {...input,op:resume?'sync':op,key:secondary.key}
  }
  if(owner&&(op==='join'||resume)){
    const seat=r.seats.find(s=>!s.left&&!s.agent&&!s.bot&&s.owner===owner)
    if(seat){
      seat.reconnectKeys=[...(seat.reconnectKeys??[]).slice(-11),key]
      return {...input,op:'sync',key:seat.key}
    }
  }
  return resume?null:input
}

export async function POST(request) {
  try {
    const db=env.DB
    requireThat(request.headers.get('content-type')?.split(';')[0]==='application/json','请求格式不正确')
    requireThat(Number(request.headers.get('content-length'))<=4096,'请求过长')
    const data=await request.text()
    requireThat(data.length<=4096,'请求过长')
    const req=JSON.parse(data)
    requireThat(typeof req?.key==='string' && /^[a-zA-Z0-9_-]{32,80}$/.test(req.key),'身份信息无效')
    const now=Date.now()
    const owner=(req.op==='create'||req.op==='join'||req.op==='resume')&&req.agent!==true?await account():''
    if(req.op==='create'){
      const r=createRoom(req,now)
      if(owner)r.seats[0].owner=owner
      // Zero marks a sealed archive. Deleting its row would cascade to settled hands.
      await db.batch([
        db.prepare('DELETE FROM rooms WHERE room IN (SELECT room FROM rooms WHERE expires > 0 AND expires < ? LIMIT 50)').bind(now),
        db.prepare('INSERT INTO rooms(room,payload,expires,rev) VALUES(?,?,?,1)').bind(r.room,JSON.stringify(r),now+TTL)
      ])
      return await replyView(req,view(r,r.host,now))
    }
    requireThat(typeof req.room==='string' && /^[A-Z2-9]{16}$/.test(req.room),'房间号无效，请检查邀请链接')
    // Optimistic versioning keeps polls, joins and moves linearizable across workers.
    for(let attempt=0;attempt<12;attempt++){
      const [roomRes,presenceRes]=await db.batch([
        db.prepare('SELECT payload,rev,expires FROM rooms WHERE room=? AND (expires=0 OR expires>?)').bind(req.room,now),
        db.prepare('SELECT seat,seen FROM room_presence WHERE room=?').bind(req.room)
      ])
      const row=roomRes.results[0]
      if(!row) return json({error:'房间不存在或已过期，请索取新邀请'},404)
      if(row.expires===0)return json({error:'房主已解散房间',dissolved:true,ended:true},404)
      const r=JSON.parse(row.payload)
      const payloadSeen=new Map(r.seats.map(s=>[s.id,s.seen]))
      const tableSeen=new Map(presenceRes.results.map(p=>[p.seat,p.seen]))
      for(const s of r.seats){
        const persisted=tableSeen.get(s.id)
        if(persisted!==undefined&&persisted>(s.seen??-Infinity))s.seen=persisted
      }
      const time=Date.now()
      expireOffline(r,time)
      const resolved=await resolveSeat(r,req,owner)
      if(!resolved){
        // Opening an invitation never consumes a vacant seat. Only the
        // returning browser can preview its own balance before confirming.
        const saved=returningPlayer(r,owner)
        const returning=saved?{name:saved.name,avatar:saved.avatar,stack:saved.stack,net:saved.net,
          pending:!!saved.left,matchId:r.matchId}:undefined
        return json({room:r.room,unseated:true,returning})
      }
      if(req.op==='dissolve'){
        // Cancel before tick can time out the host or deal a new hand. A racing join
        // or move changes rev and forces a fresh authorization check on retry.
        const state=command(r,resolved,time)
        const [closed]=await db.batch([
          db.prepare('UPDATE rooms SET payload=?,expires=0,rev=rev+1 WHERE room=? AND rev=? AND expires>?')
            .bind(JSON.stringify(r),req.room,row.rev,time),
          db.prepare('DELETE FROM room_presence WHERE room=? AND (SELECT expires FROM rooms WHERE room=?)=0')
            .bind(req.room,req.room)
        ])
        if(closed.meta.changes)return json(state)
        continue
      }
      if(req.op==='history'){
        requireThat(r.seats.some(p=>!p.bot&&!p.left&&p.key===resolved.key),'请先入座')
        requireThat(req.matchId&&req.matchId===r.matchId,'本场已发生变化')
        requireThat(Number.isSafeInteger(req.after)&&req.after>=0,'无效记录位置')
        const rows=await db.prepare('SELECT summary FROM hand_results WHERE room=? AND hand>? AND hand<=? ORDER BY hand LIMIT 50')
          .bind(r.room,Math.max(req.after,(r.firstHand||1)-1),r.lastResult?.hand||0).all()
        return json({room:r.room,hands:rows.results.map(row=>JSON.parse(row.summary))})
      }
      const previous=r.lastResult?.hand
      const people=r.seats.slice()
      // A chat write participates in the same revision check as a move, but
      // only gameplay requests and regular syncs should advance the table.
      // A move checks its deadline inside command so the timeout can commit
      // even if a late click reaches us before the next poll.
      if(req.op!=='chat'&&req.op!=='move')tick(r,time)
      if(req.op==='join'&&req.returnMatch){
        requireThat(req.returnMatch===r.matchId,'上一场已结束，请重新打开邀请链接加入新场')
        requireThat(owner&&(returningPlayer(r,owner)||r.seats.some(s=>s.owner===owner&&!s.left)),'请用原浏览器重新打开邀请链接')
      }
      const state=command(r,resolved,time,owner)
      if(req.op==='chat'||req.op==='showCards'){
        const sender=r.seats.find(s=>!s.left&&s.key===resolved.key)
        if(sender)sender.seen=time
      }
      if(owner&&req.op==='join'){
        const seat=r.seats.find(p=>p.id===state.me)
        if(!seat.agent&&!seat.owner)seat.owner=owner
      }
      if(state.left&&r.lastResult)state.lastResult=r.lastResult
      const seenChanges=[]
      for(const s of r.seats){
        if(s.bot||s.left||typeof s.seen!=='number')continue
        const latest=Math.max(payloadSeen.get(s.id)??-Infinity,tableSeen.get(s.id)??-Infinity)
        if(s.seen>latest)seenChanges.push([s.id,s.seen])
      }
      const rollbackSeen=[]
      for(const s of r.seats){
        if(!s.bot&&!s.left&&payloadSeen.has(s.id)){
          const stored=payloadSeen.get(s.id)
          if(s.seen!==stored){
            rollbackSeen.push([s,s.seen])
            s.seen=stored
          }
        }
      }
      let payload=JSON.stringify(r)
      if(payload===row.payload){
        if(seenChanges.length){
          await db.batch(seenChanges.map(([seatId,seenVal])=>
            db.prepare('INSERT INTO room_presence(room,seat,seen) SELECT ?,?,? FROM rooms WHERE room=? AND expires>0 ON CONFLICT(room,seat) DO UPDATE SET seen=excluded.seen WHERE excluded.seen>room_presence.seen')
              .bind(req.room,seatId,seenVal,req.room)
          ))
        }
        return await replyView(req,state)
      }
      for(const [s,currentSeen] of rollbackSeen)s.seen=currentSeen
      payload=JSON.stringify(r)
      // Keep a started match recoverable until its normal room expiry, even
      // when the final human leaves. Empty pre-game lobbies still disappear.
      const empty=!r.departed?.length&&!r.seats.some(s=>!s.bot&&(!s.left||(r.matchId&&s.owner)))
      const write=empty ?
        db.prepare('DELETE FROM rooms WHERE room=? AND rev=?').bind(req.room,row.rev) :
        db.prepare('UPDATE rooms SET payload=?,rev=rev+1,expires=? WHERE room=? AND rev=?').bind(payload,now+TTL,req.room,row.rev)
      const activeIds=new Set(r.seats.filter(s=>!s.left&&!s.bot).map(s=>s.id))
      const removedPresence=empty?[]:[...tableSeen.keys()].filter(id=>!activeIds.has(id)).map(seatId=>
        db.prepare('DELETE FROM room_presence WHERE room=? AND seat=? AND EXISTS(SELECT 1 FROM rooms WHERE room=? AND rev=?)')
          .bind(req.room,seatId,req.room,row.rev+1)
      )
      // A losing concurrent request must not publish its own version of the result.
      const changed=r.lastResult&&r.lastResult.hand!==previous
      const result=changed?(await db.batch([
        ...roomLedgers(db,r,people,[req.room,row.rev]),
        db.prepare('INSERT OR IGNORE INTO hand_results(room,hand,summary) SELECT room,?,? FROM rooms WHERE room=? AND rev=?')
          .bind(r.lastResult.hand,JSON.stringify(r.lastResult),req.room,row.rev),
        write,
        ...removedPresence
      ])).at(-1-removedPresence.length):removedPresence.length?(await db.batch([write,...removedPresence]))[0]:await write.run()
      if(result.meta.changes) return await replyView(req,state)
    }
    return json({error:'牌桌忙，请再试一次'},409)
  } catch(e) {
    if(e.publicMessage || e instanceof SyntaxError) return json({error:e.publicMessage||'请求格式有误'},400)
    console.error('table:',e.message)
    return json({error:'连接牌桌失败，请稍后重试'},503)
  }
}
