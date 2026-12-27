import {standings} from './standings.mjs'
// Hand numbers are unique within one match and seat. Keep the timestamp of
// each contributing snapshot: a newer snapshot may be missing earlier hands.
const prefix = 'night-owls:matches:v1:'
const newest = (a, b) => b.updatedAt - a.updatedAt

function merge(prior, incoming) {
  const byHand = new Map()
  for (const entry of [...(prior?.entries || []), ...incoming.entries]) {
    const { value, stamp } = entry
    const old = byHand.get(value.hand)
    if (!old || stamp > old.stamp || (stamp === old.stamp && value.at > old.value.at)) {
      byHand.set(value.hand, entry)
    }
  }
  const meta = prior && prior.meta.updatedAt > incoming.meta.updatedAt ? prior.meta : incoming.meta
  return {meta, entries:[...byHand.values()].sort((a,b) => a.value.hand - b.value.hand)}
}

function summary({meta, entries}) {
  const net = entries.reduce((sum, {value}) => {
    const player = value.players?.find(p => p.id === meta.me)
    return sum + (player?.net ?? 0)
  }, 0)
  return {...meta, count:entries.length, net, standings:standings(entries.map(e=>e.value)),
    played:entries.filter(({value})=>value.players?.some(p=>p.id===meta.me)).length}
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (globalThis.location?.protocol === 'file:') return reject(Error('离线版使用本机存储'))
    const req = globalThis.indexedDB.open('night-owls-history', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('matches')
      req.result.createObjectStore('summaries')
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  })
}

async function database(id, incoming) {
  const db = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const list = id === undefined
      const stores = incoming ? ['matches','summaries'] : [list ? 'summaries' : 'matches']
      const tx = db.transaction(stores, incoming ? 'readwrite' : 'readonly')
      const store = tx.objectStore(stores[0])
      const req = list ? store.getAll() : store.get(id)
      // Reading and writing inside one transaction serializes concurrent tabs.
      if (incoming) req.onsuccess = () => {
        try {
          const row = merge(req.result, incoming)
          store.put(row, id)
          tx.objectStore('summaries').put(summary(row), id)
        } catch (err) {
          tx.abort()
          reject(err)
        }
      }
      tx.onabort = () => reject(tx.error || Error('历史记录事务中止'))
      tx.oncomplete = () => resolve(incoming ? undefined : req.result)
    })
  } finally {
    db.close()
  }
}

// localStorage has no read/write transactions. Immutable deltas use distinct
// keys so two tabs saving at once can never overwrite each other's new hands.
function localRows(id) {
  const storage = globalThis.localStorage
  const start = id === undefined ? prefix : prefix + encodeURIComponent(id) + ':'
  const rows = new Map()
  for (let i=0; i<storage.length; i++) {
    const key = storage.key(i)
    if (!key?.startsWith(start)) continue
    const part = JSON.parse(storage.getItem(key))
    if (!part) continue
    const current = rows.get(part.meta.id)
    if (!current) rows.set(part.meta.id, part)
    else {
      if (current.meta.updatedAt < part.meta.updatedAt) current.meta = part.meta
      current.entries.push(...part.entries)
    }
  }
  for (const [key, row] of rows) rows.set(key, merge(null,row))
  return rows
}

function saveLocal(row) {
  const id = row.meta.id
  const old = localRows(id).get(id)
  const known = new Map(old?.entries.map(e => [e.value.hand, e]))
  // Old snapshots may backfill gaps, but shouldn't replace a hand already
  // covered by a newer snapshot that didn't need to store its body again.
  if (old && old.meta.updatedAt > row.meta.updatedAt)
    row.entries = row.entries.filter(e => !known.has(e.value.hand))
  const merged = merge(old, row)
  const entries = merged.entries.filter(e => {
    const prev = known.get(e.value.hand)
    return prev !== e && (!prev || JSON.stringify(prev.value) !== JSON.stringify(e.value))
  })
  if (!entries.length && JSON.stringify(merged.meta) === JSON.stringify(old?.meta)) return
  const uid = crypto.getRandomValues(new Uint32Array(4)).join('-')
  const key = prefix + encodeURIComponent(id) + ':' + uid
  globalThis.localStorage.setItem(key, JSON.stringify({meta:merged.meta, entries}))
}

export async function saveMatch(match) {
  const {hands, ...meta} = typeof structuredClone === 'function'
    ? structuredClone(match) : JSON.parse(JSON.stringify(match))
  const row = {meta, entries:hands.map(value => ({value, stamp:meta.updatedAt}))}
  try { await database(meta.id, row) }
  catch { saveLocal(row) }
}

// Read both sources so local fallback writes stay visible after IDB recovers.
async function sources(id) {
  let primary, fallback, available = false
  try { primary = await database(id); available = true } catch {}
  try { fallback = localRows(id) }
  catch (error) { if (!available) throw error }
  return [primary, fallback || new Map()]
}

export async function readMatch(id) {
  const [primary, fallback] = await sources(id)
  const local = fallback.get(id)
  const row = local ? merge(primary, local) : primary
  return row ? {...row.meta, hands:row.entries.map(e => e.value)} : null
}

export async function listMatches() {
  const [primary, fallback] = await sources()
  const result = new Map(primary?.map(m => [m.id, m]))
  // Older IndexedDB summaries predate seat names and participation counts.
  for (const [key, m] of result) if (!m.standings) {
    const row=await database(key)
    if (row) result.set(key,summary(row))
  }
  for (const [id, local] of fallback) {
    const row = result.has(id) ? merge(await database(id), local) : local
    result.set(id, summary(row))
  }
  return [...result.values()].sort(newest)
}
