import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {buildSync} from 'esbuild'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'

const {outputFiles}=buildSync({
  absWorkingDir:import.meta.dirname,entryPoints:['../app/reports.jsx'],bundle:true,
  platform:'node',format:'cjs',jsx:'automatic',packages:'external',write:false
})
const entry={}
new Function('module','require',outputFiles[0].text)(entry,createRequire(import.meta.url))

const settled={hand:1,players:[
  {id:'me',name:'常客',avatar:1,net:-50},
  {id:'gone',name:'离开的玩家',avatar:2,net:50}
]}
const latest={hand:2,players:[
  {id:'me',name:'常客',avatar:1,net:900},
  {id:'new',name:'新玩家',avatar:3,net:-900}
]}
function render({hands=[settled,latest],street='done',id='match.me',hand=2}={}){
  const state={me:'me',matchId:'match',seats:[{id:'me'},{id:'new'}],
    game:{street},round:hand,hand,runout:street==='runout'}
  return renderToStaticMarkup(createElement(entry.exports.Reports,{session:{state,journal:{match:{id,hands}}}}))
}

test('reports open on all players with stable-ID scores and mark former participants',()=>{
  const html=render()
  assert.match(html,/aria-pressed="true">全桌总分/)
  assert.match(html,/逐手战报/)
  assert.match(html,/本手行动/)
  assert.match(html,/<em>我<\/em>/)
  assert.match(html,/离开的玩家<\/b><small>已离桌/)
  assert.match(html,/\+850/)
  assert.match(html,/\+50/)
  assert.match(html,/-900/)
})

test('the current hand cannot change ranks during play or a runout, even with a complete raw journal',()=>{
  for(const street of ['turn','runout']){
    const html=render({street})
    assert.match(html,/-50/)
    assert.match(html,/\+50/)
    assert.doesNotMatch(html,/850|900|新玩家/)
  }
  assert.match(render({street:'runout',hand:1}),/正在摊牌/)
})

test('a partial or mismatched journal never shows provisional totals',()=>{
  for(const html of [render({hands:[latest]}),render({id:'old.me'})]){
    assert.match(html,/正在补齐/)
    assert.doesNotMatch(html,/全桌累计净输赢排名|新玩家|900/)
  }
})

test('archive filters keep short-deck matches under their room category tabs',()=>{
  const sample=[
    {id:'1',count:2,local:true,shortDeck:false},
    {id:'2',count:3,local:true,shortDeck:true},
    {id:'3',count:1,local:false,shortDeck:false},
    {id:'4',count:4,local:false,shortDeck:true},
    {id:'5',count:0,local:true,shortDeck:true}
  ]
  const pick=f=>entry.exports.filterMatches(sample,f).map(m=>m.id)
  assert.deepEqual(pick('全部'),['1','2','3','4'])
  assert.deepEqual(pick('本地 AI'),['1','2'])
  assert.deepEqual(pick('好友房'),['3','4'])
})
