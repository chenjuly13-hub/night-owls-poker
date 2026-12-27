// Verify the unmodified review snapshot. Extra local state or dependencies
// created by the reviewer are outside this manifest.
import {readFile, lstat} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
const root=resolve(import.meta.dirname,'..')
const rows=(await readFile(resolve(root,'SHA256SUMS.txt'),'utf8')).trimEnd().split(/\r?\n/)
const seen=new Set()
let errors=0
for(const row of rows){
  const match=/^([a-f0-9]{64})  ([A-Za-z0-9_.\/-]+)$/.exec(row)
  if(!match||match[2].split('/').some(part=>!part||part==='.'||part==='..')||seen.has(match[2]))throw Error('清单格式不正确')
  const [,hash,path]=match
  seen.add(path)
  try{
    const full=resolve(root,path)
    if(!(await lstat(full)).isFile())throw Error('非普通文件')
    const value=createHash('sha256').update(await readFile(full)).digest('hex')
    if(value!==hash)throw Error('内容不一致')
  }catch(e){
    console.error(path, e.code??e.message)
    errors++
  }
}
if(errors){console.error(errors+' 个文件未通过校验');process.exitCode=1}
else console.log('校验通过，'+seen.size+' 个清单文件均与打包时一致。')
