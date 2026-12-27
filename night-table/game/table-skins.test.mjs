import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync, readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {buildSync} from 'esbuild'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {DEFAULT_SKIN, SKINS, normalizeSkin} from '../app/skins.mjs'
import {previewArt, skinArt} from '../app/skin-art.mjs'
import {command, createRoom} from './room.mjs'

const appDir = resolve(import.meta.dirname, '../app')
const pubDir = resolve(import.meta.dirname, '../public')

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

test('SKINS exposes all 4 table themes and normalizeSkin safely falls back', () => {
  assert.deepEqual(SKINS.map(s => s.id), ['club', 'walnut', 'harbour', 'vip'])
  for (const id of ['club', 'walnut', 'harbour', 'vip']) assert.equal(normalizeSkin(id), id)
  assert.equal(normalizeSkin('unknown'), DEFAULT_SKIN)
  assert.equal(normalizeSkin(null), DEFAULT_SKIN)
  assert.equal(normalizeSkin(''), DEFAULT_SKIN)
})

test('each table uses a distinct self-contained print for the deck and felt', () => {
  for (const property of ['--night-back', '--seal']) {
    const prints = SKINS.map(({id}) => {
      assert.equal(previewArt[id][property], skinArt[id][property])
      return skinArt[id][property]
    })
    assert.equal(new Set(prints).size, SKINS.length)
    for (const print of prints) {
      const [,data] = print.match(/^url\("data:image\/svg\+xml,([^"]+)"\)$/)
      const svg = decodeURIComponent(data)
      assert.match(svg, /^<svg .*<\/svg>$/s)
      assert.doesNotMatch(svg, /<script|<image|href="(?!#)/i)
    }
  }
})

test('covered cards, dealing and both flips fit the same print to the card bounds', () => {
  const css = readFileSync(resolve(appDir, 'backs.css'), 'utf8')
  const [selectors, style] = css.split('{')
  for (const part of ['.card.back', '.movingCards', '.movingCards:after', '.flop .card.face:after', '.card.flipPocket:after', '.sampleBack']) {
    assert.ok(selectors.includes(part), part)
  }
  assert.match(style, /var\(--night-back\) center\/100% 100% no-repeat/)
})

test('settings show the four actual surfaces with one selected skin, alongside the live table', () => {
  const {Felt} = bundleApp('oval.jsx')
  const {Dialog} = bundleApp('dialogs.jsx')
  const table = renderToStaticMarkup(createElement(Felt))
  for (const {id:skin} of SKINS) {
    const session = {modal:'sound', skin, mix:{master:1,voice:1,music:1}}
    const dialog = renderToStaticMarkup(createElement(Dialog, {session}))
    const choices = [...dialog.matchAll(/<button [^>]*aria-pressed="(true|false)"[^>]*data-skin="(\w+)"/g)]
    assert.deepEqual(choices.map(([,pressed,id]) => [id, pressed]), SKINS.map(({id}) => [id, String(id===skin)]))
    assert.equal((dialog.match(/class="sampleBack"/g) || []).length, SKINS.length)
    for (const {id} of SKINS) assert.ok(dialog.includes('class="oval" data-skin="'+id+'"'))
    const ids = [...(table + dialog).matchAll(/\bid="([^"]+)"/g)].map(m => m[1])
    assert.equal(new Set(ids).size, ids.length, 'preview definitions must not shadow the playing surface')
  }
})

test('Felt renders dual orientation SVGs with distinct ids for club and image containers for WebP skins', () => {
  const {Felt} = bundleApp('oval.jsx')
  const clubHtml = renderToStaticMarkup(createElement(Felt, {skin: 'club'}))
  assert.match(clubHtml, /class="feltWide" viewBox="0 0 1200 560"/)
  assert.match(clubHtml, /class="feltTall" viewBox="0 0 680 980"/)
  assert.match(clubHtml, /id="rW" d="M300 23H900A277 257/)
  assert.match(clubHtml, /id="rT" d="M24 290A316 266/)
  const ids = [...clubHtml.matchAll(/\bid="([^"]+)"/g)].map(m => m[1])
  assert.equal(new Set(ids).size, ids.length, 'SVG defs ids must not collide across wide and tall Felt')

  for (const skin of ['walnut', 'harbour', 'vip']) {
    const plateHtml = renderToStaticMarkup(createElement(Felt, {skin}))
    assert.match(plateHtml, new RegExp(`data-skin="${skin}"`))
    assert.doesNotMatch(plateHtml, /<svg/)
  }
})

test('Home, Table, and App skin switcher wire all 4 skins cleanly', () => {
  const {Table} = bundleApp('table.jsx')
  const {Home} = bundleApp('home.jsx')
  const r = createRoom({key: 'A', name: '甲', bb: 20, stack: 2000, level: 'normal'}, 1000)
  command(r, {op: 'join', name: '乙', key: 'B'}, 1000)
  const state = {...command(r, {op: 'start', key: 'A', hand: 0}, 1000), received: Date.now()}

  for (const skin of ['club', 'walnut', 'harbour', 'vip']) {
    const tHtml = renderToStaticMarkup(createElement(Table, {session: {state, skin}}))
    assert.match(tHtml, new RegExp(`data-table="${skin}"`))
    const hHtml = renderToStaticMarkup(createElement(Home, {profile: {name: '夜猫', avatar: 0}, open() {}, skin}))
    assert.match(hHtml, new RegExp(`data-skin="${skin}"`))
  }
})

test('oval.css removes matrix rotation and references valid public WebP assets only', () => {
  const ovalCss = readFileSync(resolve(appDir, 'oval.css'), 'utf8')
  const mobileCss = readFileSync(resolve(appDir, 'mobile.css'), 'utf8')
  assert.doesNotMatch(ovalCss, /matrix\(/)
  assert.doesNotMatch(ovalCss + mobileCss, /lake\.webp/)

  const refs = [...ovalCss.matchAll(/url\(['"]?\/([\w-]+\.webp)['"]?\)/g)].map(m => m[1])
  assert.equal(new Set(refs).size, 7)
  for (const file of refs) {
    assert.ok(existsSync(resolve(pubDir, file)), `missing WebP plate: ${file}`)
  }
  assert.ok(!existsSync(resolve(pubDir, 'lake.webp')), 'obsolete lake.webp should be removed')
  assert.match(mobileCss, /container-type:\s*size;\s*--table-width:\s*min\(80cqw,\s*68cqh/, 'portrait table width must stay bounded by both width and height')
  assert.match(mobileCss, /container-type:\s*normal;\s*--table-width:\s*58vw/, 'short landscape must restore horizontal table width')
  assert.match(ovalCss, /lobbyOval\s*\{inset:\s*9\.5%\s+7\.5%\s+10\.5%\}/, 'portrait lobby oval must leave horizontal side margins')
  assert.match(ovalCss, /\.shell\[data-skin=vip\]\s+\.game\s+\.arena\s+\.board\s+\.pot\s*\{[^}]*color:\s*#ffebc2/, 'vip pot must keep light text contrast')
  assert.match(ovalCss, /\.showHands>div:not\(\.topHand\)/, 'mobile skin override must preserve golden topHand highlight')
  assert.match(ovalCss, /\.shell:not\(\[data-skin=club\]\)\s+\.roomChat\b/, 'desktop/global chat must theme across all 4 skins')
})
