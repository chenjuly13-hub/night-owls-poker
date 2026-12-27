import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// Keep every step synchronous while the write lock is held. Other requests
// must never run between a guarded ledger insert and its room revision update.
function transaction(db, work, immediate = true) {
  db.exec(immediate ? 'BEGIN IMMEDIATE' : 'BEGIN')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw error
  }
}

function migrate(db, directory) {
  const files = readdirSync(directory).filter(name => name.endsWith('.sql')).sort()
  if (!files.length) throw new Error(`No migrations in ${directory}`)
  transaction(db, () => {
    db.exec('CREATE TABLE IF NOT EXISTS _migrations (file TEXT PRIMARY KEY, digest TEXT NOT NULL)')
    const applied = db.prepare('SELECT file, digest FROM _migrations ORDER BY file').all()
    const record = db.prepare('INSERT INTO _migrations (file, digest) VALUES (?, ?)')
    if (applied.length > files.length) throw new Error('Database is newer than these migrations')
    files.forEach((name, index) => {
      const sql = readFileSync(join(directory, name), 'utf8').replace(/\r\n/g, '\n')
      const digest = createHash('sha256').update(sql).digest('hex')
      const previous = applied[index]
      if (previous) {
        if (previous.file !== name || previous.digest !== digest) {
          throw new Error(`Mismatched database migration: ${name}`)
        }
        return
      }
      db.exec(sql)
      record.run(name, digest)
    })
  })
}

export function openDB(filename, migrationsDir) {
  if (!isAbsolute(filename)) throw new Error('Expected an absolute SQLite path')
  mkdirSync(dirname(filename), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(filename)
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA temp_store=MEMORY; PRAGMA cache_size=-16000; PRAGMA foreign_keys=ON;')
    migrate(db, migrationsDir)
  } catch (error) {
    db.close()
    throw error
  }

  // Statements are private to this connection, including when used in batch().
  const statements = new WeakMap()
  const prepared = new Map()
  const compile = sql => {
    let query = prepared.get(sql)
    if (!query) {
      query = db.prepare(sql)
      prepared.set(sql, query)
    }
    return query
  }
  function execute(statement) {
    const entry = statements.get(statement)
    if (!entry) throw new TypeError('Statement does not belong to this database')
    const { query, args } = entry
    if (query.columns().length) {
      const results = query.all(...args).map(row => ({ ...row }))
      return { success: true, results, meta: { changes: 0 } }
    }
    const { changes, lastInsertRowid } = query.run(...args)
    return { success: true, results: [], meta: { changes, last_row_id: lastInsertRowid } }
  }

  function wrap(query, args = []) {
    const statement = {
      bind: (...values) => wrap(query, values),
      async first(column) {
        const row = query.get(...args)
        if (!row) return null
        if (column === undefined) return { ...row }
        if (!Object.hasOwn(row, column)) throw new Error(`Unknown column: ${column}`)
        return row[column]
      },
      async all() { return execute(statement) },
      async run() { return execute(statement) },
    }
    statements.set(statement, { query, args })
    return statement
  }

  return {
    prepare: sql => wrap(compile(sql)),
    async batch(batch) {
      if (!batch.length) return []
      const immediate = batch.some(statement => {
        const entry = statements.get(statement)
        if (!entry) throw new TypeError('Statement does not belong to this database')
        return !entry.query.columns().length
      })
      return transaction(db, () => batch.map(execute), immediate)
    },
    close() { prepared.clear(); if (db.isOpen) db.close() },
  }
}
