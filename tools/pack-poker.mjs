import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {mkdirSync, readdirSync, readFileSync, statSync} from 'node:fs'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=resolve(import.meta.dirname,'..')
const forbidden=f=>f==='games.mjs'||f.startsWith('games.')||f.startsWith('mj/')||f.startsWith('services/mj')||f.startsWith('www/mj/')

export function collectPokerAssets(bundleDir=resolve(root,'friends-host/bundle')){
  const entries=[]
  function add(rel){
    if(forbidden(rel))throw new Error('Refusing shared/mahjong path in poker pack: '+rel)
    const full=resolve(bundleDir,rel)
    if(!statSync(full).isFile())throw new Error('Missing bundle file: '+rel)
    entries.push(rel)
  }
  const wwwFiles=readdirSync(resolve(bundleDir,'www')).sort()
  for(const name of ['index.html','game.js','game.css','owl-agent.mjs','favicon.svg']){
    if(wwwFiles.includes(name))add('www/'+name)
  }
  for(const name of wwwFiles){
    if(name.endsWith('.webp')||/^chunk-[\w-]+\.js$/.test(name))add('www/'+name)
  }
  for(const name of readdirSync(resolve(bundleDir,'www/audio')).sort()){
    add('www/audio/'+name)
  }
  add('services/poker.mjs')
  for(const name of readdirSync(resolve(bundleDir,'services/poker')).sort()){
    if(name.endsWith('.sql'))add('services/poker/'+name)
  }
  return entries
}

export function packPoker({bundleDir=resolve(root,'friends-host/bundle'),outFile=resolve(root,'release/poker-incremental.tar.gz')}={}){
  const files=collectPokerAssets(bundleDir)
  mkdirSync(dirname(outFile),{recursive:true})
  execFileSync('tar',['-czf',outFile,'-C',bundleDir,...files],{stdio:'pipe'})
  const listed=execFileSync('tar',['-tzf',outFile],{encoding:'utf8'}).split(/\r?\n/).filter(Boolean)
  for(const entry of listed){
    if(forbidden(entry))throw new Error('Forbidden path detected inside archive: '+entry)
  }
  const checksums=Object.fromEntries(files.map(file=>[
    file,
    createHash('sha256').update(readFileSync(resolve(bundleDir,file))).digest('hex')
  ]))
  return {outFile,files:listed,checksums}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const idx=process.argv.indexOf('--out')
  const outFile=idx>=0&&process.argv[idx+1]?resolve(process.argv[idx+1]):resolve(root,'release/poker-incremental.tar.gz')
  const {files,checksums}=packPoker({outFile})
  console.log('Packed',files.length,'poker files ->',outFile)
  for(const [file,digest] of Object.entries(checksums))console.log(digest.slice(0,12),file)
}
