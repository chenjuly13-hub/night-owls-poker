import {env} from 'cloudflare:workers'
import {chatGPTSignInPath,chatGPTSignOutPath} from '../../chatgpt-auth'
import {account,storeHand} from '../personal'

export const dynamic='force-dynamic'
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
const idOK=id=>typeof id==='string'&&/^[A-Z2-9]{24}\.[A-Z2-9]{10}$/.test(id)
const invalid=()=>json({error:'记录格式有误'},400)

export async function GET(request){
  const q=new URL(request.url).searchParams
  const owner=await account()
  if(q.has('account'))return json({owner,login:chatGPTSignInPath('/?archive=1'),logout:chatGPTSignOutPath('/')})
  if(!owner)return json({error:'请登录后查看云端记录'},401)
  const db=env.DB
  const id=q.get('id')
  if(id!==null){
    if(!idOK(id))return invalid()
    const after=Number(q.get('after')||0)
    if(!Number.isSafeInteger(after)||after<0)return invalid()
    const {results}=await db.prepare('SELECT summary FROM personal_hands WHERE owner=? AND match=? AND hand>? ORDER BY hand LIMIT 40')
      .bind(owner,id,after).all()
    return json({owner,hands:results.map(row=>JSON.parse(row.summary))})
  }
  // SQLite selects the meta field from the row carrying the highest stamp.
  const [matches,players]=await db.batch([
    db.prepare(`SELECT match,meta,MAX(stamp) AS saved,SUM(net) AS net,SUM(played) AS played,
      SUM(hand>0) AS n FROM personal_hands WHERE owner=? GROUP BY match ORDER BY saved DESC LIMIT 150`).bind(owner),
    db.prepare(`SELECT h.match, json_extract(p.value,'$.id') AS seat,
      json_extract(p.value,'$.name') AS name, json_extract(p.value,'$.avatar') AS avatar,
      SUM(json_extract(p.value,'$.net')) AS net
      FROM personal_hands h, json_each(h.summary,'$.players') p
      WHERE h.owner=? AND h.hand>0 AND h.match IN (
        SELECT match FROM personal_hands WHERE owner=? GROUP BY match ORDER BY MAX(stamp) DESC LIMIT 150
      ) GROUP BY h.match,seat`).bind(owner,owner)
  ])
  const items=new Map(matches.results.map(r=>[r.match,{...JSON.parse(r.meta),updatedAt:r.saved,count:r.n,played:r.played,net:r.net,standings:[]}]))
  for(const p of players.results)items.get(p.match)?.standings.push({id:p.seat,name:p.name,avatar:p.avatar,net:p.net})
  return json({owner,items:[...items.values()]})
}

const int=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e15
const cards=(arr,max)=>Array.isArray(arr)&&arr.length<=max&&arr.every(c=>typeof c==='string'&&/^[2-9TJQKA][shdc]$/.test(c))
const validHand=h=>h&&int(h.hand)&&h.hand>0&&int(h.at)&&int(h.pot)&&int(h.round)&&cards(h.board,5)
  &&Array.isArray(h.players)&&h.players.length>=2&&h.players.length<=8
  &&h.players.every(p=>p&&typeof p.id==='string'&&typeof p.name==='string'&&typeof p.handName==='string'
    &&int(p.avatar)&&int(p.total)&&int(p.won)&&p.net===p.won-p.total&&cards(p.cards,h.showdown&&!p.folded?2:0))
  &&h.players.reduce((a,p)=>a+p.net,0)===0&&Array.isArray(h.log)&&h.log.every(e=>e&&typeof e.text==='string')

// Offline AI results and explicitly imported device histories are private to
// this account. An uploaded hand cannot overwrite a settled server record.
export async function POST(request){
  const owner=await account()
  if(!owner)return json({error:'请先登录'},401)
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json'||Number(request.headers.get('content-length'))>256000)return invalid()
  const raw=await request.text()
  if(raw.length>256000)return invalid()
  let body
  try{body=JSON.parse(raw)}catch{return invalid()}
  const {meta:m,hands}=body||{}
  if(body?.owner!==owner||!m||!idOK(m.id)||m.me!==m.id.split('.')[1]||!int(m.startedAt)||!int(m.updatedAt)
    ||!int(m.bb)||!int(m.stack)||!int(m.minutes)||typeof m.seatName!=='string'||m.seatName.length>150
    ||!Array.isArray(hands)||hands.length>20||!hands.every(validHand))return invalid()
  const db=env.DB
  const meta={id:m.id,me:m.me,seatName:m.seatName,local:!!m.local,shortDeck:m.shortDeck===true,startedAt:m.startedAt,updatedAt:m.updatedAt,
    bb:m.bb,stack:m.stack,buyIn:int(m.buyIn)?m.buyIn:m.stack,minutes:m.minutes,left:!!m.left,ended:!!m.ended}
  const batch=hands.map(h=>storeHand(db,owner,meta,h))
  batch.push(db.prepare(`INSERT INTO personal_hands(owner,match,hand,stamp,net,played,meta,summary)
    VALUES(?,?,0,?,0,0,?,'{}') ON CONFLICT(owner,match,hand) DO UPDATE SET stamp=excluded.stamp,meta=excluded.meta
    WHERE excluded.stamp>=personal_hands.stamp`).bind(owner,m.id,m.updatedAt,JSON.stringify(meta)))
  await db.batch(batch)
  return json({saved:true})
}
