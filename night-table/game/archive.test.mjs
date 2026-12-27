import test from 'node:test'
import assert from 'node:assert/strict'
import { saveMatch, readMatch, listMatches } from './archive.mjs'

function storage(t) {
  const items = new Map([['unrelated','not-json']])
  const local = {
    get length() { return items.size },
    key(i) { return [...items.keys()][i] ?? null },
    getItem(key) { return items.get(key) ?? null },
    setItem(key, value) { items.set(key, value) }
  }
  for (const [key, value] of Object.entries({localStorage:local, indexedDB:undefined})) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    t.after(()=>{
      if (descriptor) Object.defineProperty(globalThis,key,descriptor)
      else delete globalThis[key]
    })
  }
  return local
}

function hand(n, net) {
  return {hand:n, round:n, at:n*100, board:['7s'], pot:100, players:[
    {id:'b', net:-net}, {id:'a', net}
  ]}
}
function match(updatedAt, hands, extras={}) {
  return {id:'table:a', startedAt:1, local:false, bb:20, stack:2000, minutes:30,
    me:'a', ended:false, left:false, updatedAt, hands, ...extras}
}

test('stale tab backfills missing hands without rolling back a newer result', async t=>{
  const local = storage(t)
  assert.deepEqual(await listMatches(), [])
  assert.equal(await readMatch('unknown'), null)
  const latest = match(500,[hand(5,20),hand(2,-50)],{ended:true})
  await saveMatch(latest)
  await saveMatch(match(300,[hand(2,99),hand(1,10),hand(1,10)]))
  await saveMatch(latest)
  const expected = [hand(1,10),hand(2,-50),hand(5,20)]
  assert.deepEqual(await readMatch(latest.id), {...latest,hands:expected})
  const {hands,...meta}=latest
  const [{standings,...saved}]=await listMatches()
  assert.deepEqual(saved,{...meta,count:3,net:-20,played:3})
  assert.deepEqual(standings.map(p=>[p.id,p.net]),[['b',20],['a',-20]])
  assert.equal(local.getItem('unrelated'),'not-json')
})

test('sessions and viewpoints are isolated, summaries include only the seat’s net', async t=>{
  storage(t)
  await saveMatch(match(200,[hand(1,1),hand(2,-9)]))
  await saveMatch(match(300,[hand(2,5)]))
  await saveMatch(match(400,[hand(1,1)],{id:'table:b',me:'b',left:true}))
  await saveMatch(match(100,[hand(1,99)],{id:'other',local:true,me:'observer'}))
  const list = await listMatches()
  assert.deepEqual(list.map(m=>[m.id,m.count,m.net]),[
    ['table:b',1,-1],['table:a',2,6],['other',1,0]
  ])
  assert.ok(list.every(m=>!('hands' in m) && !('entries' in m)))
  assert.equal(list[0].left,true)
  assert.equal(list[2].local,true)
  const row=await readMatch('table:b')
  row.hands[0].board.push('Kh')
  assert.deepEqual((await readMatch('table:b')).hands[0].board,['7s'])
})

test('simultaneous tabs writing independent hands cannot clobber one another', async t=>{
  const local = storage(t)
  const pending = []
  const set = local.setItem
  // Model two writers who both read the same initial snapshot.
  local.setItem = (...args)=>pending.push(args)
  await Promise.all([saveMatch(match(200,[hand(2,6)])),saveMatch(match(100,[hand(1,-3)]))])
  for (const pair of pending) set(...pair)
  const game=await readMatch('table:a')
  assert.equal(game.updatedAt,200)
  assert.deepEqual(game.hands,[hand(1,-3),hand(2,6)])
  assert.equal((await listMatches())[0].net,3)
})

test('storage failures propagate without destroying the previously saved history', async t=>{
  const local=storage(t)
  const before=match(100,[hand(1,20)])
  await saveMatch(before)
  local.setItem=()=>{throw Error('quota exceeded')}
  await assert.rejects(saveMatch(match(200,[hand(2,30)])),/quota/)
  assert.deepEqual(await readMatch(before.id),before)
  local.getItem=()=>{throw Error('storage blocked')}
  await assert.rejects(listMatches(), /blocked/)
  await assert.rejects(readMatch(before.id), /blocked/)
})
