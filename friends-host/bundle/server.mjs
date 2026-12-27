import {createServer} from 'node:http'
import {createHash, randomBytes} from 'node:crypto'
import {existsSync, mkdirSync, readFileSync, statSync} from 'node:fs'
import {homedir} from 'node:os'
import {resolve,extname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {brotliCompressSync, constants as zlibConstants, gzipSync} from 'node:zlib'
import {openDB} from './db.mjs'
import {runRequest} from './context.mjs'
import * as games from './games.mjs'
import {snapshot} from './backup.mjs'

const root=import.meta.dirname
const types={'.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg',
  '.ico':'image/x-icon','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8',
  '.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.woff2':'font/woff2',
  '.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.json':'application/json'}
function tag(data,coding=''){
  return '"'+createHash('sha256').update(data).digest('base64url').slice(0,16)+(coding?'-'+coding:'')+'"'
}
function device(req,res,secure) {
  const key=secure?'__Host-owl':'owl_local'
  const found=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(v=>v.startsWith(key+'='))?.slice(key.length+1)
  if(/^[a-f0-9]{64}$/.test(found||''))return found
  const value=randomBytes(32).toString('hex')
  res.setHeader('Set-Cookie',key+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000'+(secure?'; Secure':''))
  return value
}
function error(res,status,message) {
  if (res.headersSent) return res.destroy()
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
  res.end(JSON.stringify({error:message}))
}
async function requestBody(req,limit) {
  if(Number(req.headers['content-length'])>limit)return null
  const pieces=[]
  let size=0
  for await(const part of req.iterator({destroyOnReturn:false})){
    size+=part.length
    if(size>limit)return null
    pieces.push(part)
  }
  return Buffer.concat(pieces)
}
export function createGameServer({dataDir=resolve(homedir(),'.night-owls'),publicUrl='',pruneMs=15*60*1000}={}){
  if(publicUrl && (!publicUrl.startsWith('https://')||new URL(publicUrl).origin!==publicUrl)) throw new Error('PUBLIC_URL must be an HTTPS origin without a trailing slash')
  const secure=Boolean(publicUrl)
  mkdirSync(dataDir,{recursive:true,mode:0o700})
  const databases={}
  const files=new Map()
  const routes=new Map()
  for(const [game,service] of Object.entries(games)){
    databases[game]=openDB(resolve(dataDir,game+'.sqlite'),resolve(root,'services',game))
    const prefix=game==='mj'?'/mj':''
    for(const [api,module] of Object.entries(service)) routes.set(prefix+'/api/'+api,{game,module,api})
  }
  async function handler(req,res){
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob: data:; connect-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; worker-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'; object-src 'none'")
    const host=req.headers.host||''
    if(!req.url?.startsWith('/')||req.url.startsWith('//')||req.url.includes('\\'))return error(res,400,'无效地址')
    const origin=publicUrl||'http://'+host
    if(secure?host.toLowerCase()!==new URL(publicUrl).host:! /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i.test(host))return error(res,421,'请使用指定域名')
    const url=new URL(req.url,origin)
    if(url.origin!==origin)return error(res,400,'无效来源')
    const path=url.pathname
    const method=req.method
    const route=routes.get(path)
    if(route){
      if(!['GET','POST'].includes(method)||!route.module[method])return error(res,405,'请求方式不支持')
      if((req.headers.origin && req.headers.origin!==origin)||req.headers['sec-fetch-site']==='cross-site')return error(res,403,'请在游戏页面内操作')
      let body
      const headers=new Headers()
      if(method==='POST'){
        body=await requestBody(req,route.api==='archive'?256000:4096)
        if(body===null){req.resume();return error(res,413,'请求内容过长')}
        headers.set('content-type',req.headers['content-type']||'')
        headers.set('content-length',String(body.byteLength))
      }
      const request=new Request(url,{method,body,headers})
      const response=await runRequest(databases[route.game],device(req,res,secure),()=>route.module[method](request))
      const data=Buffer.from(await response.arrayBuffer())
      const zip=data.length>1024&&/\bgzip\b/.test(req.headers['accept-encoding']||'')
      res.writeHead(response.status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Vary':'Accept-Encoding',...(zip?{'Content-Encoding':'gzip'}:{})})
      return res.end(zip?gzipSync(data,{level:1}):data)
    }
    if(!['GET','HEAD'].includes(method))return error(res,405,'请求方式不支持')
    if(path==='/healthz'){
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
      return res.end(JSON.stringify({ok:true,games:Object.keys(games)}))
    }
    if(path==='/mj'&&games.mj){
      res.writeHead(308,{Location:'/mj/'+url.search})
      return res.end()
    }
    const asset=['/','/agent','/agent/'].includes(path)?'/index.html':path==='/mj/'?'/mj/index.html':path
    if(!/^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-][a-z0-9_.-]*$/i.test(asset)||!types[extname(asset)]||(!games.mj&&asset.startsWith('/mj/')))return error(res,404,'页面不存在')
    const key=asset.endsWith('.mjs')?origin+asset:asset
    let entry=files.get(key)
    if(!entry){
      const absolute=resolve(root,'www',asset.slice(1))
      if(!existsSync(absolute)||!statSync(absolute).isFile())return error(res,404,'页面不存在')
      let raw=readFileSync(absolute)
      if(asset.endsWith('.mjs')) raw=Buffer.from(raw.toString().replaceAll('https://games.example.invalid',origin))
      entry={raw,etags:{'':tag(raw)}}
      if(/\.(js|mjs|svg|html|css)$/.test(asset)){
        entry.gzip=gzipSync(raw)
        entry.br=brotliCompressSync(raw,{params:{[zlibConstants.BROTLI_PARAM_QUALITY]:5}})
        entry.etags.gzip=tag(raw,'gzip')
        entry.etags.br=tag(raw,'br')
      }
      files.set(key,entry)
    }
    const isHtml=asset.endsWith('.html')
    const accept=req.headers['accept-encoding']||''
    const encoding=!isHtml&&entry.br&&/\bbr\b/.test(accept)?'br':!isHtml&&entry.gzip&&/\bgzip\b/.test(accept)?'gzip':''
    let data=encoding?entry[encoding]:entry.raw
    if(isHtml){
      const room=(url.searchParams.get('room')||'').toUpperCase()
      data=Buffer.from(data.toString().replaceAll('__ROOM_CODE__',/^[A-Z2-9]{16}$/.test(room)?room:''))
      if(method==='GET'&&!['/agent','/agent/'].includes(path)&&url.searchParams.get('agent')!=='1')device(req,res,secure)
    }
    const etag=isHtml?tag(data):entry.etags[encoding]
    const cache=isHtml||asset.endsWith('.mjs')||/^\/(?:mj\/)?(?:game\.js|game\.css)$/.test(asset)?'private, no-cache'
      :/^\/(?:mj\/)?chunk-[A-Za-z0-9_-]+\.js$/.test(asset)?'public, max-age=31536000, immutable'
      :/^\/audio\/.*\.mp3$/.test(asset)?'public, max-age=604800':'public, max-age=3600'
    const matched=(req.headers['if-none-match']||'').split(',').map(s=>s.trim().replace(/^W\//,'')).some(v=>v===etag||v==='*')
    const headers={'Content-Type':types[extname(asset)],'Cache-Control':cache,'ETag':etag,'Vary':'Accept-Encoding',...(encoding?{'Content-Encoding':encoding}:{})}
    if(!res.hasHeader('Set-Cookie')&&matched){
      res.writeHead(304,headers)
      return res.end()
    }
    res.writeHead(200,{'Content-Length':data.length,...headers})
    res.end(method==='HEAD'?undefined:data)
  }
  let closed=false
  async function pruneExpired(){
    if(closed)return
    const now=Date.now()
    for(const db of Object.values(databases)){
      try{await db.prepare('DELETE FROM rooms WHERE room IN (SELECT room FROM rooms WHERE expires > 0 AND expires < ? LIMIT 50)').bind(now).run()}catch{}
    }
  }
  const pruneTimer=pruneMs>0?setInterval(()=>pruneExpired().catch(()=>{}),pruneMs).unref():null
  const server=createServer({requestTimeout:15000,headersTimeout:10000},(req,res)=>{
    handler(req,res).catch(e=>{console.error('Request failed',e.code||e.name);error(res,500,'请求失败，请稍后重试')})
  })
  server.keepAliveTimeout=5000
  server.on('close',()=>{
    closed=true
    if(pruneTimer)clearInterval(pruneTimer)
    Object.values(databases).forEach(db=>db.close())
  })
  return server
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const {DATA_DIR,PORT='3080',PUBLIC_URL='',HOST='127.0.0.1'}=process.env
  if(!PUBLIC_URL && HOST!=='127.0.0.1')throw new Error('Set PUBLIC_URL before enabling external access')
  const server=createGameServer({dataDir:DATA_DIR,publicUrl:PUBLIC_URL})
  if (PUBLIC_URL && DATA_DIR) {
    const save=()=>snapshot(DATA_DIR).catch(e=>console.error('Backup failed',e.code||e.name))
    setTimeout(save,60000).unref()
    setInterval(save,24*3600*1000).unref()
  }
  server.listen(Number(PORT),HOST,()=>console.log('Night Owls ready on',PUBLIC_URL||'http://127.0.0.1:'+PORT))
  let closing=false
  for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{
    if(closing)return
    closing=true
    server.close(()=>process.exit(0))
    server.closeIdleConnections?.()
    setTimeout(()=>{server.closeAllConnections?.();process.exit(0)},3000).unref()
  })
}
