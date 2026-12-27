import {createRequire} from 'node:module'
import {mkdir, readdir, copyFile, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
const here=import.meta.dirname
const out=resolve(here,'bundle')
const {build}=createRequire(resolve(here,'../night-table/package.json'))('esbuild')
const games=process.argv.includes('--poker-only')?['poker']:['poker','mj']
for (const name of games){
  const root=resolve(here,name==='poker'?'../night-table':'../moon-mahjong')
  const dest=resolve(out,'services',name)
  await mkdir(dest,{recursive:true})
  const sql=(await readdir(resolve(root,'drizzle'))).filter(n=>n.endsWith('.sql')).sort()
  for(const file of sql) await copyFile(resolve(root,'drizzle',file),resolve(dest,file))
  const contents="export * as table from './app/api/table/route.js';" +
    (name==='poker'?"export * as archive from './app/api/archive/route.js';":"")
  await build({stdin:{contents,resolveDir:root,loader:'js'},platform:'node',target:'node24',
    format:'esm',bundle:true,outfile:dest+'.mjs',plugins:[{name:'native',setup(b){
      b.onResolve({filter:/^(cloudflare:workers|.*\/chatgpt-auth)$/},()=>({path:'../context.mjs',external:true}))
    }}]})
  console.log(name,sql.length,'migrations')
}
await writeFile(resolve(out,'games.mjs'),games.map(n=>"export * as "+n+" from './services/"+n+".mjs'\n").join(''))
for (const file of await readdir(resolve(here,'server'))) await copyFile(resolve(here,'server',file),resolve(out,file))
