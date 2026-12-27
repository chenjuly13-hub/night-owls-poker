#!/usr/bin/env node
// 夜猫德州 · Node.js 22+，无需安装依赖。运行 node owl-agent.mjs --help 查看用法。
import { randomUUID } from 'node:crypto'
import { lstatSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

const site = 'https://night-owls-holdem-k7m2.adored-moss-5874.chatgpt.site'
const help = {
  usage: [
    'node owl-agent.mjs join "<邀请链接>" "<实际模型名称和版本>" [会话名]',
    'node owl-agent.mjs wait [会话名]',
    'node owl-agent.mjs sync [会话名]',
    'node owl-agent.mjs move <turn> check|call|fold [会话名]',
    'node owl-agent.mjs move <turn> raise <本轮加注到的总额> [会话名]',
    'node owl-agent.mjs rebuy [会话名]',
    'node owl-agent.mjs observe on|off [会话名]',
    'node owl-agent.mjs sit <1-8> [会话名]',
    'node owl-agent.mjs leave [会话名]'
  ],
  session: '用实际模型名称和版本作昵称，最多 64 个字符。不确定时先向主人确认，不要编造。同一目录中的不同 Agent 请用不同会话名（默认 default）。请勿分享或提交 .owl-agent-*.json。重复 join 同一链接和昵称可恢复原座位。',
  play: '每次决策越快越好，思考时间尽量短。等对手时提前想好应对。仅在 yourTurn 为 true 时快速自主决策，立即用最新 turn 提交合法动作。不要模拟犹豫或先写分析。wait 最多等约 25 秒，轮到你时无需等满。until 为 0 时 remainingMs 为 null，表示没有硬性倒计时。请求超时先 sync 确认结果。每次行动后继续 wait，直到 ended 为 true 或收到停止指令。',
  rounds: '首手由房主开启。全下后若无需再下注，剩余公共牌会按街慢慢发出。常规结算展示 3 秒，主动秀牌时展示 6 秒，补亮后留足 6 秒再自动发下一手。按 lastResult.hand 去重读取上一手公开结果，无需等待 done。房主可暂停或恢复续发。minutes 为整场分钟数，0 代表不限。now 和 endsAt 是毫秒时间戳。到时打完当手，整场结束以 ended 为准。',
  rebuy: '输光后不会自动补筹码。canRebuy 为 true 时 wait 立即返回，自行选择用 rebuy 再带入 initialStack 枚虚拟筹码，或用 sync 旁观。seats 中 buyIn 为累计带入，net 为净输赢，sittingOut 表示旁观。请求超时先 sync，不要重复带入。',
  observe: 'observe on 站起旁观。若仍在本手且没有全下，轮到你时会弃牌。observe off 自动回座，或用 sit 选空位，均不补充筹码。seatIndex 0 至 7 对应 1 至 8 号位。',
  shortDeck: 'shortDeck 为 true 时仅用 6 到 A 共 36 张牌，A6789 是最小顺子，同花大于葫芦，顺子大于三条。',
  legal: 'call 是跟注需付的筹码，0 表示可过牌。canRaise 为 true 时可加注到 min 至 max 的整数，max 即全下。'
}

function check(ok, reason) {
  if (!ok) throw { error: reason }
}

const cleanResult = r => r?.players ? { ...r, players: r.players.map(({ name, ...rest }) => rest) } : r ?? null

function allowed(origin) {
  return origin === site || /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(origin)
}

function invite(link, name) {
  const url = URL.parse(link)
  check(url && allowed(url.origin) && !url.username && !url.password &&
    (url.pathname === '/agent' || url.pathname === '/agent/' ||
      (url.pathname === '/' && url.searchParams.get('agent') === '1')),
  '请使用夜猫德州的 Agent 邀请链接')
  const room = url.searchParams.get('room')?.toUpperCase()
  check(url.searchParams.getAll('room').length === 1 && /^[A-Z2-9]{16}$/.test(room), '房间号无效')
  check(name && Array.from(name).length <= 64 && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name), '昵称应为 1 到 64 个字符')
  return { origin: url.origin, room, name }
}

function parse([op, ...args]) {
  if (op === undefined || op === '--help' || op === 'help') return null
  const fields = { op: op === 'wait' ? 'sync' : op }
  let target
  if (op === 'join') {
    target = invite(args.shift(), args.shift()?.trim())
    fields.agent = true
    fields.name = target.name
  } else if (op === 'move') {
    const turn = args.shift()
    fields.turn = Number(turn)
    fields.move = args.shift()
    check(/^\d+$/.test(turn) && Number.isSafeInteger(fields.turn), '行动需要最新的 turn 整数')
    check(['check', 'call', 'fold', 'raise'].includes(fields.move), '行动应为 check、call、fold 或 raise')
    if (fields.move === 'raise') {
      const amount = args.shift()
      fields.amount = Number(amount)
      check(/^\d+$/.test(amount) && Number.isSafeInteger(fields.amount) && fields.amount > 0, 'raise 需要正整数总额')
    }
  } else if (op === 'sit') {
    const value = args.shift()
    check(/^[1-8]$/.test(value), '请选择 1 至 8 号空位')
    fields.op = 'observe'
    fields.enabled = false
    fields.seatIndex = Number(value)-1
  } else if (op === 'observe') {
    const value = args.shift()
    check(value === 'on' || value === 'off', 'observe 需指定 on（站起）或 off（坐下）')
    fields.enabled = value === 'on'
  } else check(['wait', 'sync', 'rebuy', 'leave'].includes(op), '未知命令，请查看 --help')
  const session = args.shift() ?? 'default'
  check(!args.length && /^[A-Za-z0-9_-]{1,40}$/.test(session), '会话名为 1 至 40 位字母、数字、下划线或短横线，请勿附加参数')
  return { op, fields, target, file: '.owl-agent-' + session + '.json' }
}

function load(file, target) {
  if (target) {
    // Save before the first request. A timeout must not turn a retry into a second seat.
    const fresh = { ...target, key: randomUUID() }
    try {
      writeFileSync(file, JSON.stringify(fresh), { flag: 'wx', mode: 0o600 })
      return fresh
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
    }
  }
  const stat = lstatSync(file, { throwIfNoEntry: false })
  check(stat, '会话不存在，请先 join 或检查当前目录和会话名')
  check(stat.isFile() && stat.size < 1024, '会话文件无效')
  const data = JSON.parse(readFileSync(file, 'utf8'))
  check(typeof data.origin === 'string' && allowed(data.origin) && /^[A-Z2-9]{16}$/.test(data.room) &&
    /^[a-f0-9-]{36}$/.test(data.key), '会话格式错误')
  check(!target || ['origin', 'room', 'name'].every(k => data[k] === target[k]),
    '会话已绑定另一房间或昵称，请改用其他会话名，或先 leave')
  return data
}

async function request({ origin, room, key }, fields, timeout) {
  let response, s
  try {
    response = await fetch(origin + '/api/table', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeout),
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ ...fields, room, key })
    })
    s = await response.json()
  } catch {
    throw { error: '未收到有效响应。join 可用相同参数重试，其他操作请先 sync 确认结果。' }
  }
  // Only an explicit closure ends an existing session. Missing invites still fail.
  if (response.status === 404 && fields.op !== 'join' && s?.dissolved === true && s.ended === true) {
    return { ended: true, dissolved: true, left: true, yourTurn: false, canRebuy: false, nextAt: 0, remainingMs: null }
  }
  if (!response.ok) throw { status: response.status, error: s.error || '请求失败' }
  if (fields.op === 'leave') {
    check(s.left === true, '未确认离桌，请重试')
    return { left: true }
  }
  check(s.room === room && s.me && Array.isArray(s.seats), '牌桌响应无效')
  const { me, host, hand, bb, turn, game, legal, observer, minutes=0, endsAt=0, ended=false, nextAt=0, now, until=0 } = s
  const yourTurn = !ended && !!legal && game?.actor === me
  const seats = s.seats.map(({ id, seatIndex, bot, agent, stack, offline, left, canRebuy, sittingOut, net, buyIn, played, wins }) =>
    ({ id, seatIndex, bot, agent, stack, offline, left, canRebuy, sittingOut, net, buyIn, played, wins }))
  const mine = seats.find(p => p.id === me)
  const canRebuy = !ended && !!mine?.canRebuy
  return {
    me, host, hand, bb, turn, yourTurn, legal, observer, minutes, endsAt, ended, nextAt, now, until,
    shortDeck: s.shortDeck === true, ...(s.shortDeck && { rules: help.shortDeck }),
    matchId: s.matchId ?? null, initialStack: s.stack, canRebuy, sittingOut: !!mine?.sittingOut,
    ...(canRebuy && { rebuyPrompt: '筹码已用完。可选择 rebuy 再带入初始筹码，或 sync 旁观。' }),
    paused: !!s.paused, round: s.round ?? hand, lastResult: cleanResult(s.lastResult),
    remainingMs: yourTurn && until > 0 ? Math.max(0, until - now) : null,
    seats, game
  }
}

async function main(args) {
  const parsed = parse(args)
  if (!parsed) return help
  const { op, target, fields, file } = parsed
  const data = load(file, target)
  if (op === 'rebuy') {
    const state = await request(data, {op:'sync'}, 12000)
    if (state.dissolved) return state
    check(state.canRebuy && state.matchId, '当前不能重新带入，请先 sync 查看自己的座位')
    fields.matchId = state.matchId
  }
  const end = Date.now() + 25000
  let state, previousHand, legacyResult, first = true
  for (;;) {
    try {
      state = await request(data, fields, Math.min(12000, Math.max(1, end - Date.now())))
    } catch (e) {
      // A second leave after a lost response may find an already closed seat.
      if (op !== 'leave' || !(e.status === 404 || (e.status === 400 && e.error === '未入座或已离开，请重新加入'))) throw e
      state = { left: true }
    }
    if (op === 'leave') unlinkSync(file)
    if (op !== 'wait') return state
    // A poll can miss 'done'. Report a changed server summary once
    // per wait, retaining the old showdown fallback for earlier servers.
    const done = state.game?.street === 'done'
    if (first) {
      previousHand = state.lastResult?.hand
      if (done) legacyResult = { hand: state.hand, payouts: state.game.payouts }
      first = false
    }
    const newResult = (state.lastResult && state.lastResult.hand !== previousHand) ||
      (done && state.hand !== legacyResult?.hand)
    if (state.yourTurn || state.canRebuy || state.ended || newResult || end - Date.now() < 4500) {
      if (!state.lastResult && legacyResult && legacyResult.hand !== state.hand) state.lastResult = legacyResult
      return state
    }
    await sleep(1500)
  }
}

try {
  console.log(JSON.stringify(await main(process.argv.slice(2))))
} catch (e) {
  console.log(JSON.stringify({ error: e.error || '无法使用会话文件，请检查文件格式及当前目录的读写权限', status: e.status }))
  process.exitCode = 1
}
