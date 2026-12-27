import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {buildSync} from 'esbuild'

const appDir = resolve(import.meta.dirname, '../app')

function bundleApp(entry) {
  const {outputFiles} = buildSync({
    absWorkingDir: import.meta.dirname,
    entryPoints: [resolve(appDir, entry)],
    bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic',
    packages: 'external', write: false
  })
  const mod = {exports: {}}
  new Function('module', 'require', outputFiles[0].text)(mod, createRequire(import.meta.url))
  return mod.exports
}

test('who() retries after transient failures, coalesces concurrent calls and caches success', async t => {
  const prevFetch = globalThis.fetch
  const prevLoc = Object.getOwnPropertyDescriptor(globalThis, 'location')
  let calls = 0, mode = 'reject'
  globalThis.fetch = async url => {
    calls++
    assert.match(String(url), /\/api\/archive\?account$/)
    if (mode === 'reject') throw Error('network down')
    if (mode === 'http503') return new Response('busy', {status: 503})
    return Response.json({owner: 'acct-1', login: '', logout: ''})
  }
  Object.defineProperty(globalThis, 'location', {value: {protocol: 'https:'}, configurable: true})
  t.after(() => {
    globalThis.fetch = prevFetch
    if (prevLoc) Object.defineProperty(globalThis, 'location', prevLoc)
    else delete globalThis.location
  })

  const {who} = bundleApp('library.js')
  assert.deepEqual(await who(), {owner: '', unavailable: true})
  mode = 'http503'
  const [a, b] = await Promise.all([who(), who()])
  assert.deepEqual(a, {owner: '', unavailable: true})
  assert.deepEqual(b, {owner: '', unavailable: true})
  assert.equal(calls, 2)
  mode = 'ok'
  assert.equal((await who()).owner, 'acct-1')
  assert.equal((await who()).owner, 'acct-1')
  assert.equal(calls, 3)
})

test('agent-tools strips player names from both seats and lastResult', () => {
  const {agentSummary} = bundleApp('agent-tools.jsx')
  const out = agentSummary({
    me: 'a1', hand: 2, bb: 20, turn: 5, now: 1000, received: 1000, until: 0, stack: 2000,
    seats: [{id: 'a1', name: 'EvilPrompt1', seatIndex: 0, stack: 2000, agent: true, bot: false}],
    game: {actor: 'a1', players: [{id: 'a1', cards: ['As', 'Ah']}]},
    legal: {call: 0},
    lastResult: {
      hand: 1, round: 1, board: [], pot: 30,
      players: [{id: 'a1', name: 'EvilPrompt2', net: 10, won: 20, total: 10, folded: false, cards: [], handName: '未摊牌'}]
    }
  })
  assert.ok(!JSON.stringify(out).includes('EvilPrompt'))
  assert.equal(out.lastResult.players[0].handName, '未摊牌')
  assert.equal(out.lastResult.players[0].net, 10)
  assert.equal(out.seats[0].stack, 2000)
})

test('table stylesheets partition wide desktop and compact breakpoints without dead zones', () => {
  const compactFiles = ['mobile.css', 'salon.css', 'controls.css', 'seat-map.css', 'agent.css', 'sound.css', 'social.css', 'celebration.css', 'show-cards.css']
  for (const name of compactFiles) {
    const css = readFileSync(resolve(appDir, name), 'utf8')
    assert.match(css, /max-width:\s*759px/, `${name} missing 759px compact breakpoint`)
    assert.match(css, /max-height:\s*534px/, `${name} missing 534px compact breakpoint`)
    assert.match(css, /aspect-ratio\s*<\s*6\/5/, `${name} missing <6/5 compact breakpoint`)
    assert.doesNotMatch(css, /720px|721px|max-width:980px\) and \(max-height:520px/, `${name} has stale intermediate breakpoint`)
  }
})
