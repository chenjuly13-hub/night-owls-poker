import {resolve} from 'node:path'
import {createGameServer} from '../friends-host/bundle/server.mjs'

const port=Number(process.argv[2]??3080)
if (!Number.isInteger(port)||port<1||port>65535) throw Error('请指定有效端口')
const dataDir=resolve(import.meta.dirname,'../.local')
const server=createGameServer({dataDir,publicUrl:''})
server.on('error',err=>{
  console.error(err.code==='EADDRINUSE'?'端口已占用，试试 npm start -- 3081':err.message)
  process.exitCode=1
})
server.listen(port,'127.0.0.1',()=>console.log('夜猫德州  http://127.0.0.1:'+port+'/  本机预览  Ctrl+C 停止'))
for (const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close())
