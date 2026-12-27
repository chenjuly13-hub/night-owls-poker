import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, readdir, readFile, rm, stat} from 'node:fs/promises'
import {once} from 'node:events'
import {request} from 'node:http'
import {resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {createGameServer} from '../bundle/server.mjs'
import {openDB} from '../bundle/db.mjs'
import {snapshot} from '../bundle/backup.mjs'
import {packPoker} from '../../tools/pack-poker.mjs'

const bundleDir=resolve(import.meta.dirname,'../bundle/www')

function rawGet(port,path,headers={}){
  return new Promise((ok,fail)=>{
    request({hostname:'127.0.0.1',port,path,headers:{host:'127.0.0.1:'+port,...headers}},res=>{
      const chunks=[]
      res.on('data',c=>chunks.push(c))
      res.on('end',()=>ok({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}))
    }).on('error',fail).end()
  })
}

test('client bundle splits dealer voice, minifies CSS, and omits legacy say-*.mp3 files',async()=>{
  const files=await readdir(bundleDir)
  const chunks=files.filter(f=>/^chunk-[\w-]+\.js$/.test(f))
  assert.ok(chunks.length>=1)
  const gameJs=await stat(resolve(bundleDir,'game.js'))
  const sizes=await Promise.all(chunks.map(async f=>(await stat(resolve(bundleDir,f))).size))
  const cssStat=await stat(resolve(bundleDir,'game.css'))
  const cssText=await readFile(resolve(bundleDir,'game.css'),'utf8')
  assert.ok(gameJs.size<450_000,'main bundle must stay lean without dealer-voice')
  assert.ok(sizes.some(size=>size>250_000),'dealer-voice should live in split chunk')
  assert.ok(cssStat.size<132_000&&!cssText.includes('/*'),'game.css should be minified')
  const html=await readFile(resolve(bundleDir,'index.html'),'utf8')
  assert.match(html,/<script type="module" src="\/game\.js"><\/script>/)
  const audio=await readdir(resolve(bundleDir,'audio'))
  assert.ok(!audio.some(f=>f.startsWith('say-')))
  assert.ok(audio.includes('lounge.mp3')&&audio.includes('chips-allin.mp3'))
})

test('static assets serve strong ETag, 304 Not Modified, and immutable headers for split chunks',async t=>{
  const dataDir=await mkdtemp(resolve(tmpdir(),'night-perf-'))
  const server=createGameServer({dataDir})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{await new Promise(ok=>server.close(ok));await rm(dataDir,{recursive:true,force:true})})
  const port=server.address().port
  const files=await readdir(bundleDir)
  const chunk=files.find(f=>/^chunk-[\w-]+\.js$/.test(f))

  const first=await rawGet(port,'/game.css',{'accept-encoding':'br, gzip'})
  assert.equal(first.status,200)
  assert.equal(first.headers['content-encoding'],'br')
  assert.equal(first.headers['cache-control'],'private, no-cache')
  assert.ok(first.headers.etag)

  const cached=await rawGet(port,'/game.css',{'accept-encoding':'br, gzip','if-none-match':first.headers.etag})
  assert.equal(cached.status,304)
  assert.equal(cached.body.length,0)

  const chunkRes=await rawGet(port,'/'+chunk,{'accept-encoding':'gzip'})
  assert.equal(chunkRes.status,200)
  assert.equal(chunkRes.headers['content-encoding'],'gzip')
  assert.equal(chunkRes.headers['cache-control'],'public, max-age=31536000, immutable')
  const chunkCached=await rawGet(port,'/'+chunk,{'accept-encoding':'gzip','if-none-match':chunkRes.headers.etag})
  assert.equal(chunkCached.status,304)
  const audioRes=await rawGet(port,'/audio/allin.mp3')
  assert.equal(audioRes.status,200)
  assert.equal(audioRes.headers['cache-control'],'public, max-age=604800')
})

test('expired rooms are pruned periodically while active rooms and dissolved archives stay intact',async t=>{
  const dataDir=await mkdtemp(resolve(tmpdir(),'night-prune-'))
  const server=createGameServer({dataDir,pruneMs:25})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  let db
  t.after(async()=>{db?.close();await new Promise(ok=>server.close(ok));await rm(dataDir,{recursive:true,force:true})})
  db=new DatabaseSync(resolve(dataDir,'poker.sqlite'))
  const now=Date.now()
  db.prepare('INSERT INTO rooms(room,payload,expires,rev) VALUES(?,?,?,?)').run('EXPIREDROOM23456','{}',now-5000,1)
  db.prepare('INSERT INTO rooms(room,payload,expires,rev) VALUES(?,?,?,?)').run('ARCHIVEDROOM2345','{}',0,1)
  db.prepare('INSERT INTO rooms(room,payload,expires,rev) VALUES(?,?,?,?)').run('ACTIVEROOOM23456','{}',now+60000,1)
  const deadline=Date.now()+2000
  while(Date.now()<deadline){
    const gone=!db.prepare('SELECT 1 FROM rooms WHERE room=?').get('EXPIREDROOM23456')
    if(gone)break
    await new Promise(ok=>setTimeout(ok,20))
  }
  const rows=db.prepare('SELECT room FROM rooms ORDER BY room').all().map(r=>r.room)
  assert.deepEqual(rows,['ACTIVEROOOM23456','ARCHIVEDROOM2345'])
})

test('sync heartbeats update room_presence without bumping rooms.rev and return unchanged short-circuit when sig matches',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const dataDir=await mkdtemp(resolve(tmpdir(),'night-presence-'))
  const server=createGameServer({dataDir,pruneMs:0})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  let db
  t.after(async()=>{db?.close();await new Promise(ok=>server.close(ok));await rm(dataDir,{recursive:true,force:true})})
  const origin='http://127.0.0.1:'+server.address().port
  const key='a'.repeat(40)
  const post=body=>fetch(origin+'/api/table',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({key,...body})}).then(r=>r.json())
  const created=await post({op:'create',name:'甲',bb:20,stack:2000,level:'normal'})
  assert.ok(created.sig)
  db=new DatabaseSync(resolve(dataDir,'poker.sqlite'))
  const beforeRev=db.prepare('SELECT rev FROM rooms WHERE room=?').get(created.room).rev
  t.mock.timers.tick(5000)
  const hb=await post({op:'sync',room:created.room,sig:created.sig})
  assert.equal(hb.unchanged,true)
  assert.equal(hb.room,created.room)
  const afterRev=db.prepare('SELECT rev FROM rooms WHERE room=?').get(created.room).rev
  const presence=db.prepare('SELECT seat,seen FROM room_presence WHERE room=?').get(created.room)
  assert.equal(afterRev,beforeRev)
  assert.equal(presence.seat,created.me)
  assert.ok(presence.seen>created.now)
})

test('openDB caches statements and executes read-only batches without taking a write lock',async t=>{
  const dir=await mkdtemp(resolve(tmpdir(),'night-db-'))
  const file=resolve(dir,'test.sqlite')
  const migrations=resolve(import.meta.dirname,'../bundle/services/poker')
  const db=openDB(file,migrations)
  const writer=new DatabaseSync(file)
  t.after(async()=>{
    if(writer.isTransaction)writer.exec('ROLLBACK')
    writer.close()
    db.close()
    await rm(dir,{recursive:true,force:true})
  })
  await db.prepare('INSERT INTO rooms(room,payload,expires,rev) VALUES(?,?,?,?)').bind('ROOM123456789012','{}',0,1).run()
  // Hold an active write transaction from a second connection.
  writer.exec('BEGIN IMMEDIATE')
  const [rooms,hands]=await db.batch([
    db.prepare('SELECT room,rev FROM rooms WHERE room=?').bind('ROOM123456789012'),
    db.prepare('SELECT COUNT(*) AS n FROM personal_hands WHERE owner=?').bind('nobody')
  ])
  assert.equal(rooms.results[0].rev,1)
  assert.equal(hands.results[0].n,0)
  writer.exec('COMMIT')
})

test('HEAD and agent invite pages do not mint anonymous session cookies',async t=>{
  const dataDir=await mkdtemp(resolve(tmpdir(),'night-cookie-'))
  const server=createGameServer({dataDir})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{await new Promise(ok=>server.close(ok));await rm(dataDir,{recursive:true,force:true})})
  const port=server.address().port
  for(const [method,path] of [['HEAD','/'],['GET','/agent?room=ABCDEFGH23456789'],['GET','/?agent=1&room=ABCDEFGH23456789']]){
    const res=await fetch('http://127.0.0.1:'+port+path,{method,redirect:'error'})
    assert.equal(res.status,200)
    assert.equal(res.headers.get('set-cookie'),null,method+' '+path)
  }
  const home=await fetch('http://127.0.0.1:'+port+'/',{redirect:'error'})
  assert.match(home.headers.get('set-cookie')||'',/^owl_local=/)
})

test('incremental poker deploy pack excludes games.mjs and mj paths and snapshot tolerates missing DBs',async t=>{
  const dir=await mkdtemp(resolve(tmpdir(),'night-pack-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const {files,checksums}=packPoker({outFile:resolve(dir,'poker.tar.gz')})
  assert.ok(files.includes('www/index.html')&&files.includes('www/game.js')&&files.includes('www/game.css')&&files.includes('services/poker.mjs'))
  assert.ok(files.some(f=>/^www\/chunk-[\w-]+\.js$/.test(f)))
  assert.ok(!files.some(f=>f==='games.mjs'||f.startsWith('mj/')||f.startsWith('services/mj')||f.startsWith('www/mj/')))
  assert.ok(Object.values(checksums).every(hex=>/^[a-f0-9]{64}$/.test(hex)))
  await snapshot(dir)
})
