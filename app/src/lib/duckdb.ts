import * as duckdb from '@duckdb/duckdb-wasm'
import type { AsyncDuckDB } from '@duckdb/duckdb-wasm'

import duckdbEhWasm from '@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url'
import duckdbMvpWasm from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url'
import ehWorkerUrl from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url'
import mvpWorkerUrl from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url'

import { SEED_SQL } from './seed'

const BUNDLES: duckdb.DuckDBBundles = {
  mvp: { mainModule: duckdbMvpWasm, mainWorker: mvpWorkerUrl },
  eh: { mainModule: duckdbEhWasm, mainWorker: ehWorkerUrl },
}

let databasePromise: Promise<AsyncDuckDB> | null = null

/** Lazily boots DuckDB-WASM and seeds the book-library dataset exactly once. */
export function getDatabase(): Promise<AsyncDuckDB> {
  if (!databasePromise) {
    databasePromise = initializeDatabase().catch((error: unknown) => {
      databasePromise = null
      throw error
    })
  }
  return databasePromise
}

async function initializeDatabase(): Promise<AsyncDuckDB> {
  const bundle = await duckdb.selectBundle(BUNDLES)
  if (!bundle.mainWorker || !bundle.mainModule) {
    throw new Error('DuckDB-WASM bundle is missing its worker or main module.')
  }

  // Resolve against the page URL first: with base './' the bundle paths are
  // relative and would not resolve correctly from inside a worker.
  const mainWorkerUrl = new URL(bundle.mainWorker, window.location.href).href
  const mainModuleUrl = new URL(bundle.mainModule, window.location.href).href
  const pthreadWorkerUrl = bundle.pthreadWorker
    ? new URL(bundle.pthreadWorker, window.location.href).href
    : null

  const worker = new Worker(mainWorkerUrl)
  const logger = new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING)
  const database = new duckdb.AsyncDuckDB(logger, worker)

  await database.instantiate(mainModuleUrl, pthreadWorkerUrl)

  const connection = await database.connect()
  try {
    // The seed script contains no semicolons inside string literals, so a plain
    // split is safe and avoids depending on multi-statement query support.
    const statements = SEED_SQL.split(';')
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0)
    for (const statement of statements) {
      await connection.query(statement)
    }
  } finally {
    await connection.close()
  }

  return database
}

export interface QueryResult {
  columns: string[]
  rows: unknown[][]
  elapsedMs: number
}

export async function runQuery(database: AsyncDuckDB, sql: string): Promise<QueryResult> {
  const connection = await database.connect()
  try {
    const startedAt = performance.now()
    const table = await connection.query(sql)
    const elapsedMs = performance.now() - startedAt

    const fields = table.schema.fields
    const columns = fields.map((field) => field.name)
    const rows = table.toArray().map((row) => {
      const record = row as unknown as Record<string, unknown>
      return fields.map((field) => normalizeValue(record[field.name], field.type.toString()))
    })

    return { columns, rows, elapsedMs }
  } finally {
    await connection.close()
  }
}

function normalizeValue(value: unknown, fieldType: string): unknown {
  if (value === null || value === undefined) return null

  if (typeof value === 'bigint') {
    if (fieldType.startsWith('Timestamp')) {
      // DuckDB timestamps are microseconds since the epoch.
      const date = new Date(Number(value) / 1000)
      if (!Number.isNaN(date.getTime())) return date.toISOString().slice(0, 19).replace('T', ' ')
    }
    const asNumber = Number(value)
    return Number.isSafeInteger(asNumber) ? asNumber : value.toString()
  }

  if (typeof value === 'number' && (fieldType.startsWith('Date32') || fieldType.startsWith('Date64'))) {
    // Arrow already converts DATE values to epoch milliseconds.
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 10)
  }

  return value
}

export function formatCell(value: unknown): string {
  if (value === null || value === undefined) return 'NULL'
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value)
  }
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

/** Maps a query result to objects keyed by column name. */
export function rowsAsObjects<T>(result: QueryResult): T[] {
  return result.rows.map((row) => {
    const record: Record<string, unknown> = {}
    result.columns.forEach((column, index) => {
      record[column] = row[index]
    })
    return record as T
  })
}
