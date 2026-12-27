import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,readdir} from 'node:fs/promises'
import {once} from 'node:events'
import {resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {createGameServer} from '../bundle/server.mjs'
import {snapshot} from '../bundle/backup.mjs'
import {DatabaseSync} from 'node:sqlite'
import {request} from 'node:http'

async function local(t,publicUrl=''){
  const dataDir=await mkdtemp(resolve(tmpdir(),'night-access-'))
  const s=createGameServer({dataDir,publicUrl})
  s.listen(0,'127.0.0.1')
  await once(s,'listening')
  t.after(async()=>{await new Promise(ok=>s.close(ok));await rm(dataDir,{recursive:true,force:true})})
  return {url:'http://127.0.0.1:'+s.address().port,dataDir,port:s.address().port}
}
test('Only public files and same-origin API requests are served',async t=>{
  const {url}=await local(t)
  for(const p of ['/services/mj.mjs','/server.mjs','/.env','/poker.sqlite','/mj.sqlite','/mj/../context.mjs','/../.ssh/config','/api/table?room=Y']){
    const r=await fetch(url+p)
    assert.ok([404,405].includes(r.status),p)
  }
  assert.equal((await fetch(url+'/api/archive',{headers:{Origin:'https://other.invalid'}})).status,403)
  assert.equal((await fetch(url+'/api/table',{method:'POST',body:'a'.repeat(4097)})).status,413)
  const health=await (await fetch(url+'/healthz')).json()
  assert.deepEqual(health.games.sort(),['poker'])
  assert.equal((await fetch(url+'/mj/')).status,404)
})
test('A browser keeps its own history identity, unrelated browsers get distinct accounts',async t=>{
  const {url}=await local(t)
  const a=await fetch(url+'/api/archive?account')
  const cookie=a.headers.get('set-cookie')
  assert.match(cookie,/HttpOnly; SameSite=Lax/)
  const user=(await a.json()).owner
  assert.match(user,/^[a-f0-9]{64}$/)
  const b=await fetch(url+'/api/archive?account',{headers:{Cookie:cookie.split(';')[0]}})
  const c=await fetch(url+'/api/archive?account',{headers:{'X-ChatGPT-User':user}})
  assert.equal((await b.json()).owner,user)
  assert.notEqual((await c.json()).owner,user)
})
test('HTTPS deployment enforces host, cookie and script destination',async t=>{
  const {port}=await local(t,'https://table.example.org')
  function get(path,host='table.example.org'){
    return new Promise((ok,fail)=>{
      request({hostname:'127.0.0.1',port,headers:{host},path},r=>{
        let text=''
        r.on('data',chunk=>text+=chunk)
        r.on('end',()=>ok({status:r.statusCode,headers:r.headers,text}))
      }).on('error',fail).end()
    })
  }
  assert.equal((await get('/','other.invalid')).status,421)
  const r=await get('/api/archive?account')
  assert.match(r.headers['set-cookie'][0],/^__Host-owl=.*; Secure$/)
  for(const path of ['/owl-agent.mjs']){
    const script=await get(path)
    assert.equal(script.status,200)
    assert.ok(script.text.includes('https://table.example.org'))
    assert.doesNotMatch(script.text,/chatgpt\.site|example\.invalid/)
  }
  for(const path of ['/','/agent']){
    const r=await get(path+'?agent=1&room=ABCDEFGH23456789')
    assert.equal(r.status,200)
    assert.ok(r.text.includes('ABCDEFGH23456789'))
    assert.doesNotMatch(r.text,/__ROOM_CODE__/)
  }
})
test('SQLite hot snapshots retain the latest seven days and pass integrity verification',async t=>{
  const {dataDir}=await local(t)
  for(let i=1;i<=8;i++)await snapshot(dataDir,new Date(Date.UTC(2026,10,i)))
  const dir=resolve(dataDir,'snapshots')
  const files=await readdir(dir)
  assert.equal(files.length,7)
  for(const game of ['poker'])assert.equal(files.filter(file=>file.startsWith(game+'-')).length,7)
  assert.ok(!files.some(f=>f.includes('-01.sqlite')))
  for(const file of files){
    const db=new DatabaseSync(resolve(dir,file),{readOnly:true})
    try{assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok')}finally{db.close()}
  }
})
