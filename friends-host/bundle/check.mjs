import {get} from 'node:http'
const port=Number(process.env.PORT||3080)
const host=process.env.PUBLIC_URL?new URL(process.env.PUBLIC_URL).host:'127.0.0.1:'+port
const request=get({hostname:'127.0.0.1',port,path:'/healthz',headers:{host}},r=>{
  let text=''
  r.on('data',chunk=>text+=chunk)
  r.on('end',()=>{
    try{
      const data=JSON.parse(text)
      process.exitCode=r.statusCode===200&&data.ok===true&&Array.isArray(data.games)&&data.games.includes('poker')?0:1
    }catch{process.exitCode=1}
  })
  r.on('error',()=>{process.exitCode=1})
})
request.setTimeout(3000,()=>request.destroy())
request.on('error',()=>{process.exitCode=1})
