import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../public/owl-agent.mjs', import.meta.url))
const url = 'https://night-owls-holdem-k7m2.adored-moss-5874.chatgpt.site/agent?room=ABCDEFGHIJKLMNOP'
const mock = `
  import fs from 'node:fs'
  import timers from 'node:timers/promises'
  import {syncBuiltinESMExports} from 'node:module'
  import assert from 'node:assert/strict'
  const key='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
  const file='.owl-agent-bob.json'
  const room='ABCDEFGHIJKLMNOP'
  const origin='https://night-owls-holdem-k7m2.adored-moss-5874.chatgpt.site'
  let created=false, deleted=false, elapsed=0, requests=0
  Date.now=()=>500+elapsed
  timers.setTimeout=async ms=>{assert.ok(ms>=1000);elapsed+=ms}
  const mode=process.env.OWL_TEST
  const session=JSON.stringify({origin, room, name:'Bob',key})
  const args=process.argv.slice(2)
  const read=fs.readFileSync
  fs.readFileSync=(path,...opts)=>path===file?session:read(path,...opts)
  const stat=fs.lstatSync
  fs.lstatSync=(path,...opts)=>path===file?{isFile:()=>true,size:session.length}:stat(path,...opts)
  fs.writeFileSync=(path,data,opt)=>{
    assert.equal(path,file)
    assert.equal(opt.flag,'wx')
    assert.equal(opt.mode,0o600)
    if(mode!=='fresh') throw {code:'EEXIST'}
    created=true
  }
  fs.unlinkSync=path=>{assert.equal(path,file);deleted=true}
  syncBuiltinESMExports()
  globalThis.fetch=async (endpoint,opt)=>{
    assert.ok(++requests<=25)
    assert.equal(endpoint,origin+'/api/table')
    assert.equal(opt.redirect,'error')
    assert.equal(opt.method,'POST')
    const req=JSON.parse(opt.body)
    if(mode==='fresh') assert.ok(created)
    else assert.equal(req.key,key)
    assert.equal(req.room,room)
    const expectedOp=args[0]==='wait'||(args[0]==='rebuy'&&requests===1)?'sync':args[0]
    assert.equal(req.op,expectedOp)
    if(req.op==='join')assert.ok(req.agent===true&&req.name===args[2].trim())
    if(req.op==='move')assert.ok(req.turn===12&&req.move==='raise'&&req.amount===100)
    if(mode==='denied')return Response.json({error:'failed'},{status:400})
    if(mode==='expired')return Response.json({error:'房间不存在或已过期'},{status:404})
    if(mode==='dissolved'){
      if(args[0]==='wait'&&requests===1)return Response.json({room,me:'hero',seats:[{id:'hero'}],game:{actor:'other'}})
      return Response.json({error:'房主已解散房间',ended:true,dissolved:true,key},{status:404})
    }
    if(req.op==='leave')return Response.json({left:true})
    const base={key,room,me:'hero',hand:7,turn:12,now:Date.now(),until:0,minutes:30,endsAt:1800100,ended:false,nextAt:0,legal:{call:5},game:{actor:'hero'},seats:[{id:'hero',name:'NEVER_PRINT',key}]}
    const done={...base,legal:null,game:{street:'done',actor:null,payouts:[{id:'hero',amount:100}]}}
    if(mode==='busted'||mode==='rebuy'||mode==='mismatch'||mode==='allin'||mode==='spectate'){
      const matchId='GH43JT59WT83YS72FH35LC37'
      const seat={id:'hero',stack:0,agent:true,canRebuy:mode!=='allin',sittingOut:false,net:-2000,buyIn:2000,played:3,wins:0}
      const table={...done,matchId,stack:2000,seats:[{id:'other',canRebuy:true},seat]}
      if(req.op==='rebuy'){
        assert.equal(req.matchId,matchId)
        assert.ok(!('amount' in req))
        if(mode==='mismatch')return Response.json({error:'场次已变'},{status:400})
        Object.assign(seat,{stack:2000,canRebuy:false,buyIn:4000})
      }
      if(req.op==='observe'){
        assert.equal(req.enabled,args[1]==='on')
        Object.assign(seat,{canRebuy:false,stack:2000,sittingOut:req.enabled})
      }
      return Response.json(table)
    }
    const result={hand:7,round:3,board:['Ks','Qh','2c'],pot:100,players:[{id:'hero',name:'NEVER_PRINT',amount:100},{id:'other',name:'NEVER_PRINT_TWO',amount:0}]}
    const dealt={...base,hand:8,round:4,turn:13,lastResult:result}
    if(mode==='direct')return Response.json(dealt)
    if(mode==='skipped')return Response.json({...(elapsed?dealt:base),legal:null,game:{actor:'other'}})
    if(mode==='already')return Response.json({...dealt,legal:null,game:{actor:'other'}})
    if(mode==='advanced')return Response.json(elapsed?dealt:done)
    if(mode==='final')return Response.json({...base,endsAt:400})
    if(mode==='finished')return Response.json({...done,ended:true})
    if(mode==='paused')return Response.json({...done,paused:true,round:3})
    if(mode==='legacy')return Response.json(elapsed?{...base,hand:8,turn:13}:done)
    if(mode==='settling')return Response.json(elapsed?done:{...base,legal:null,game:{actor:'other'}})
    return Response.json({...base,until:4000})
  }
  process.on('exit',()=>{
    assert.equal(deleted,args[0]==='leave'&&['leave','expired','dissolved'].includes(mode))
    if(mode==='dissolved')assert.equal(requests,args[0]==='wait'?2:1)
    if(['busted','allin','spectate'].includes(mode))assert.equal(requests,1)
    if(['rebuy','mismatch'].includes(mode))assert.equal(requests,2)
  })
`

function run(mode,...args){
  const p=spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(mock),cli,...args],{
    encoding:'utf8',env:{...process.env,OWL_TEST:mode}
  })
  assert.equal(p.stderr,'')
  assert.doesNotMatch(p.stdout,/NEVER_PRINT|aaaaaaaa-bbbb|key/)
  const result=JSON.parse(p.stdout)
  assert.equal(p.status,result.error?1:0)
  return result
}

test('join stores identity before posting and reuses the original private key',()=>{
  assert.equal(run('fresh','join',url,'Bob','bob').me,'hero')
  assert.equal(run('existing','join',url,'Bob','bob').me,'hero')
  assert.equal(run('existing','join',url.replace('/agent?','/?agent=1&'),'Bob','bob').me,'hero')
  assert.match(run('existing','join',url,'Eve','bob').error,/绑定/)
})
test('reject wrong origin, unsafe session, invalid raise',()=>{
  assert.match(run('bad','join',url.replace('.site/','.site.example/'),'Bob','bob').error,/邀请/)
  assert.match(run('bad','sync','..').error,/会话名/)
  assert.match(run('bad','move','12','raise','-1','bob').error,/正整数/)
})
test('model identifiers support spaces and 64 Unicode code points, never truncate',()=>{
  const model='Model X 2.5 '.padEnd(63,'x')+'🚀'
  assert.equal(Array.from(model).length,64)
  assert.equal(run('fresh','join',url,model,'bob').me,'hero')
  assert.match(run('bad','join',url,model+'0','bob').error,/64/)
  assert.match(run('bad','join',url,'  ','bob').error,/昵称/)
})
test('turn, raise, wait, leave and error handling',()=>{
  assert.equal(run('existing','sync','bob').remainingMs,3500)
  assert.equal(run('existing','wait','bob').yourTurn,true)
  assert.equal(run('existing','move','12','raise','100','bob').turn,12)
  assert.equal(run('denied','sync','bob').status,400)
  assert.equal(run('leave','leave','bob').left,true)
})

test('host dissolution stops pending waits and actions without treating missing links as finished games',()=>{
  for(const args of [['wait'],['sync'],['move','12','raise','100'],['observe','on'],['rebuy'],['leave']]){
    const s=run('dissolved',...args,'bob')
    assert.equal(s.dissolved,true)
    assert.equal(s.ended,true)
    assert.equal(s.left,true)
    assert.equal(s.yourTurn,false)
    assert.equal(s.canRebuy,false)
  }
  assert.equal(run('dissolved','join',url,'Bob','bob').status,404)
  assert.equal(run('expired','sync','bob').status,404)
  assert.deepEqual(run('expired','leave','bob'),{left:true})
  assert.equal(run('denied','leave','bob').status,400)
})

test('unlimited action can continue beyond the table deadline until ended',()=>{
  const s=run('final','wait','bob')
  assert.equal(s.yourTurn,true)
  assert.equal(s.until,0)
  assert.equal(s.remainingMs,null)
  assert.equal(s.minutes,30)
  assert.equal(s.endsAt,400)
  assert.equal(s.now,500)
  assert.equal(s.ended,false)
  assert.equal(s.nextAt,0)
})

test('legacy responses without lastResult retain the prior showdown fallback',()=>{
  const done=run('settling','wait','bob')
  assert.equal(done.game.street,'done')
  assert.equal(done.remainingMs,null)
  const next=run('legacy','wait','bob')
  assert.equal(next.hand,8)
  assert.equal(next.yourTurn,true)
  assert.deepEqual(next.lastResult,{hand:7,payouts:done.game.payouts})
})

test('direct deal includes server lastResult on sync, move and wait even if done is skipped',()=>{
  const result={hand:7,round:3,board:['Ks','Qh','2c'],pot:100,players:[{id:'hero',amount:100},{id:'other',amount:0}]}
  assert.deepEqual(run('direct','sync','bob').lastResult,result)
  assert.deepEqual(run('direct','move','12','raise','100','bob').lastResult,result)
  const next=run('skipped','wait','bob')
  assert.equal(next.hand,8)
  assert.equal(next.yourTurn,false)
  assert.equal(next.now,2000)
  assert.deepEqual(next.lastResult,result)
  assert.deepEqual(run('advanced','wait','bob').lastResult,result)
  const repeated=run('already','wait','bob')
  assert.ok(repeated.now>=20500)
  assert.deepEqual(repeated.lastResult,result)
})

test('a paused deal waits without busy looping, a completed session returns immediately',()=>{
  const paused=run('paused','wait','bob')
  assert.equal(paused.ended,false)
  assert.equal(paused.paused,true)
  assert.equal(paused.round,3)
  assert.equal(paused.nextAt,0)
  assert.ok(paused.now>=20500 && paused.now<=25500)
  const ended=run('finished','wait','bob')
  assert.equal(ended.ended,true)
  assert.equal(ended.now,500)
  assert.equal(ended.yourTurn,false)
})

test('wait reports my empty seat immediately without changing its balance',()=>{
  const s=run('busted','wait','bob')
  assert.equal(s.now,500)
  assert.equal(s.canRebuy,true)
  assert.match(s.rebuyPrompt,/rebuy/)
  assert.equal(s.initialStack,2000)
  const mine=s.seats.find(p=>p.id===s.me)
  assert.equal(mine.stack,0)
  assert.equal(mine.net,-2000)
  assert.equal(mine.buyIn,2000)
  assert.equal(mine.played,3)
  assert.equal(mine.wins,0)
})

test('rebuy explicitly syncs the current match and respects eligibility and stale-match errors',()=>{
  const s=run('rebuy','rebuy','bob')
  assert.equal(s.matchId,'GH43JT59WT83YS72FH35LC37')
  assert.equal(s.canRebuy,false)
  assert.equal(s.rebuyPrompt,undefined)
  const mine=s.seats.find(p=>p.id===s.me)
  assert.equal(mine.buyIn,4000)
  assert.equal(mine.stack,2000)
  assert.equal(mine.net,-2000)
  assert.match(run('allin','rebuy','bob').error,/当前不能/)
  assert.equal(run('mismatch','rebuy','bob').status,400)
})

test('observe is explicit, accepts only on or off and reports my seat state',()=>{
  for (const arg of ['on','off']) {
    const s=run('spectate','observe',arg,'bob')
    assert.equal(s.sittingOut,arg==='on')
    assert.equal(s.seats.find(p=>p.id===s.me).sittingOut,s.sittingOut)
    assert.equal(s.canRebuy,false)
  }
  assert.match(run('bad','observe','maybe','bob').error,/observe/)
})

