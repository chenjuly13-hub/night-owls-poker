import {DatabaseSync,backup} from 'node:sqlite'
import {existsSync} from 'node:fs'
import {mkdir,rename,readdir,unlink} from 'node:fs/promises'
import {homedir} from 'node:os'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import * as games from './games.mjs'

export async function snapshot(data=resolve(homedir(),'.night-owls'),when=new Date()){
  const dir=resolve(data,'snapshots')
  await mkdir(dir,{recursive:true,mode:0o700})
  const stamp=when.toISOString().slice(0,10)
  for(const name of Object.keys(games)){
    const source=resolve(data,name+'.sqlite')
    if(!existsSync(source))continue
    const db=new DatabaseSync(source,{readOnly:true})
    const dest=resolve(dir,name+'-'+stamp+'.sqlite')
    try{
      await backup(db,dest+'.part')
      await rename(dest+'.part',dest)
    }finally{db.close()}
    const list=(await readdir(dir)).filter(file=>file.startsWith(name+'-')&&/^\w+-\d{4}-\d\d-\d\d\.sqlite$/.test(file)).sort()
    for(const file of list.slice(0,-7))await unlink(resolve(dir,file))
  }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  await snapshot(process.env.DATA_DIR||resolve(homedir(),'.night-owls'))
  console.log('Backup complete')
}
