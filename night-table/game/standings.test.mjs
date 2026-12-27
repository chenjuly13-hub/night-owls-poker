import {test} from 'node:test'
import assert from 'node:assert/strict'
import {standings,tableScores} from './standings.mjs'

const player=(id,name,avatar,net)=>({id,name,avatar,net})
const byId=rows=>[...rows].sort((a,b)=>a.id.localeCompare(b.id))

test('no completed hands means no standings',()=>{
  assert.deepEqual(standings([]),[])
})

test('adds signed net across hands regardless of seat order and keeps one-hand opponents',()=>{
  const hands=[
    {hand:1,players:[player('a','阿柴',1,40),player('b','白桃',2,-30),player('c','小浣',3,-10)]},
    {hand:2,players:[player('b','白桃',2,30),player('a','阿柴',1,-30)]},
    {hand:3,players:[player('d','博士',6,60),player('a','阿柴',1,-60)]}
  ]
  assert.deepEqual(byId(standings(hands)),[
    player('a','阿柴',1,-50),
    player('b','白桃',2,0),
    player('c','小浣',3,-10),
    player('d','博士',6,60)
  ])
})

test('identical nicknames on different seats remain distinct players',()=>{
  const hands=[
    {hand:1,players:[player('a','夜猫',0,50),player('b','夜猫',4,-50)]},
    {hand:2,players:[player('b','夜猫',4,20),player('a','夜猫',0,-20)]}
  ]
  assert.deepEqual(byId(standings(hands)),[player('a','夜猫',0,30),player('b','夜猫',4,-30)])
})

test('live ranks preserve departed players, count profitable hands and give matching scores the same place',()=>{
  const hands=[
    {hand:4,players:[player('a','小猫',0,20),player('b','小猫',1,10),player('c','离桌',2,-30)]},
    {hand:5,players:[player('d','小狗',3,0),player('b','小猫',1,0)]},
    {hand:6,players:[player('d','小狗',3,10),player('a','小猫',0,-10)]},
  ]
  const scores=tableScores(hands,6,3)
  assert.equal(scores.loaded,3)
  assert.deepEqual(scores.rows.map(p=>[p.id,p.net,p.played,p.wins,p.rank]),[
    ['a',10,2,1,1],['b',10,2,1,1],['d',10,2,1,1],['c',-30,1,0,4]
  ])
  assert.equal(scores.rows.reduce((total,p)=>total+p.net,0),0)
  assert.deepEqual(standings(hands)[0],player('a','小猫',0,10))
})

test('out-of-order recovery counts distinct settled hands only and withholds incomplete rankings',()=>{
  const entry=n=>({hand:n,players:[player('a','小猫',0,n),player('b','小狗',1,-n)]})
  const incomplete=[entry(4),entry(2),entry(4),entry(6),entry(1)]
  assert.deepEqual(tableScores(incomplete,4,3),{loaded:2,rows:[]})
  const full=tableScores([...incomplete,entry(3)],4,3)
  assert.equal(full.loaded,3)
  assert.deepEqual(full.rows.map(p=>[p.net,p.wins,p.played]),[[9,3,3],[-9,0,3]])
})
