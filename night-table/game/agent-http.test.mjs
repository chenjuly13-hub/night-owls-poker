import assert from 'node:assert/strict'
import test from 'node:test'
import {randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
const exec=promisify(execFile)
const base=process.env.BASE
const cli=fileURLToPath(new URL('../public/owl-agent.mjs',import.meta.url))

test('two independent local CLI sessions join the same web link and play a complete hand', {skip:!base},async()=>{
  assert.match(base,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/)
  const key=randomUUID()
  let room
  async function host(op,extra={}){
    const resp=await fetch(base+'/api/table',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({op,room,key,...extra}),signal:AbortSignal.timeout(12000)})
    assert.equal(resp.status,200)
    const data=await resp.json()
    assert.equal(JSON.stringify(data).includes(key),false)
    return data
  }
  const sessions=[randomUUID(),randomUUID()]
  const run=async(i,...args)=>{
    const {stdout}=await exec(process.execPath,[cli,...args,sessions[i]],{timeout:35000})
    const s=JSON.parse(stdout)
    assert.ok(!stdout.includes('"key"')&&!stdout.includes('"deck"')&&!s.error)
    return s
  }
  room=(await host('create',{name:'房主',avatar:0,level:'normal',bb:20,stack:2000})).room
  try{
    const invite=base+'/agent?room='+room
    const resp=await fetch(invite)
    assert.equal(resp.status,200)
    const html=await resp.text()
    assert.ok(html.includes(room)&&html.includes('/api/table')&&html.includes('poker_join'))
    const a=await run(0,'join',invite,'Agent A')
    const b=await run(1,'join',invite,'Agent B')
    assert.notEqual(a.me,b.me)
    assert.equal(b.seats.filter(p=>p.agent&&!p.bot).length,2)
    await host('observe',{enabled:true})
    let state=await host('start',{hand:0})
    for(let i=0;i<8;i++){
      const idx=state.game.actor===a.me?0:1
      assert.equal(state.agentView,true)
      assert.ok(state.game.players.every(p=>p.cards.length===2))
      const agent=await run(idx,'wait')
      assert.ok(agent.yourTurn)
      assert.deepEqual(state.game.players.find(p=>p.id===agent.me).cards,agent.game.players.find(p=>p.id===agent.me).cards)
      for(const p of agent.game.players)assert.equal(p.cards.length,p.id===agent.me?2:0)
      const moved=await run(idx,'move',String(agent.turn),agent.legal.call?'call':'check')
      if(i===7){
        assert.equal(moved.game.street,'done')
        assert.equal(moved.nextAt,moved.now+1950+950+3000)
        await delay(moved.nextAt-moved.now+30)
      }
      state=await host('sync')
    }
    assert.equal(state.hand,2)
    assert.equal(state.lastResult.board.length,5)
    assert.equal(state.lastResult.hand,1)
    for(let i=0;i<2;i++){
      const s=await run(i,'sync')
      assert.deepEqual(s.lastResult.payouts,state.lastResult.payouts)
      assert.ok(s.lastResult.players.every(p=>!('name' in p)))
      assert.ok(!JSON.stringify(s).includes('房主')&&!JSON.stringify(s).includes('Agent A'))
    }
  }finally{
    await Promise.allSettled([run(0,'leave'),run(1,'leave')])
    await host('leave')
  }
})
