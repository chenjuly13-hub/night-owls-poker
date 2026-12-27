import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempDisposableSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {createGameServer} from '../friends-host/bundle/server.mjs'
import {runRequest} from '../friends-host/bundle/context.mjs'
import {openDB} from '../friends-host/bundle/db.mjs'
import {table,archive} from '../friends-host/bundle/services/poker.mjs'

const workspace=resolve(import.meta.dirname,'..')
const temp=mkdtempDisposableSync(join(tmpdir(),'night-owls-orca-'))
const live=createGameServer({dataDir:join(temp.path,'device'),publicUrl:''})
const db=openDB(join(temp.path,'mock.sqlite'),resolve(workspace,'friends-host/bundle/services/poker'))
// Isolated fixture for the original platform's authentication contract.
// Only synthetic test IDs are valid here. Never used by start or build.
const compat=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://127.0.0.1')
    const route=url.pathname==='/api/table'?table:url.pathname==='/api/archive'?archive:null
    if(!route?.[req.method]) {res.writeHead(404).end();return}
    const uid=req.headers['oai-authenticated-user-id']
    const id=/^local_[a-f0-9-]+$/.test(uid)&&req.headers['oai-authenticated-user-email']===uid+'@sites.test'?uid:null
    const request=new Request(url,{method:req.method,body:req.method==='POST'?req:undefined,duplex:'half',headers:req.headers})
    const reply=await runRequest(db,id,()=>route[req.method](request))
    res.writeHead(reply.status,Object.fromEntries(reply.headers))
    res.end(await reply.text())
  } catch(err){console.error(err.message);res.writeHead(500).end()}
})
async function run(server,files){
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const BASE='http://127.0.0.1:'+server.address().port
  const child=spawn(process.execPath,['--test',...files],{
    cwd:temp.path,env:{...process.env,BASE},stdio:'inherit'
  })
  const [code]=await once(child,'exit')
  if(code!==0)process.exitCode=1
}
const filters=process.argv.slice(2)
const pick=files=>filters.length?files.filter(f=>filters.some(q=>f.includes(q))):files
const cases=dir=>readdirSync(join(workspace,dir)).filter(f=>f.endsWith('.test.mjs')).map(f=>join(workspace,dir,f))
const accountTest=join(workspace,'night-table/game/personal-http.test.mjs')
const liveFiles=pick([...cases('night-table/game').filter(file=>file!==accountTest),...cases('friends-host/test')])
const compatFiles=pick([accountTest])
if(!liveFiles.length&&!compatFiles.length)throw new Error('未匹配到测试文件: '+filters.join(' '))
try{
  if(liveFiles.length)await run(live,liveFiles)
  if(compatFiles.length)await run(compat,compatFiles)
} finally {
  for(const s of [live,compat])if(s.listening)await new Promise(done=>s.close(done))
  db.close()
  temp.remove()
}
