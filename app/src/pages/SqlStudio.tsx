import { useCallback, useEffect, useState } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { sql as sqlLanguage } from '@codemirror/lang-sql'
import type { AsyncDuckDB } from '@duckdb/duckdb-wasm'
import { Database, Loader2, Play, Table2 } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatCell, getDatabase, runQuery } from '@/lib/duckdb'
import type { QueryResult } from '@/lib/duckdb'
import { EXAMPLE_QUERIES, SCHEMA_OVERVIEW } from '@/lib/seed'
import { cn } from '@/lib/utils'

type DatabaseStatus = 'initializing' | 'ready' | 'error'

export default function SqlStudio() {
  const [database, setDatabase] = useState<AsyncDuckDB | null>(null)
  const [databaseStatus, setDatabaseStatus] = useState<DatabaseStatus>('initializing')
  const [databaseError, setDatabaseError] = useState<string | null>(null)
  const [sqlText, setSqlText] = useState(EXAMPLE_QUERIES[0].sql)
  const [result, setResult] = useState<QueryResult | null>(null)
  const [queryError, setQueryError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)

  useEffect(() => {
    let cancelled = false
    getDatabase()
      .then((db) => {
        if (cancelled) return
        setDatabase(db)
        setDatabaseStatus('ready')
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setDatabaseStatus('error')
        setDatabaseError(error instanceof Error ? error.message : String(error))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const execute = useCallback(async () => {
    if (!database || !sqlText.trim()) return
    setRunning(true)
    setQueryError(null)
    try {
      setResult(await runQuery(database, sqlText))
    } catch (error) {
      setQueryError(error instanceof Error ? error.message : String(error))
    } finally {
      setRunning(false)
    }
  }, [database, sqlText])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">SQL Studio</h1>
        <p className="text-sm text-muted-foreground">
          A book-library dataset (books, members, loans) queried with DuckDB-WASM entirely in the
          browser.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card className="overflow-hidden">
            <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
              <div className="space-y-1">
                <CardTitle className="text-base">Query editor</CardTitle>
                <CardDescription>Write SQL and run it against the seeded database.</CardDescription>
              </div>
              <Button
                onClick={execute}
                disabled={!database || running || !sqlText.trim()}
                size="sm"
                className="gap-2"
              >
                {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                Run query
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <div className="border-y">
                <CodeMirror
                  value={sqlText}
                  height="220px"
                  extensions={[sqlLanguage()]}
                  onChange={(value) => setSqlText(value)}
                  theme="dark"
                  basicSetup={{ lineNumbers: true, foldGutter: false }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Database className="h-3.5 w-3.5" />
                  {databaseStatus === 'ready' && 'DuckDB ready · books, members, loans seeded'}
                  {databaseStatus === 'initializing' && 'Starting DuckDB-WASM…'}
                  {databaseStatus === 'error' && 'DuckDB failed to start'}
                </span>
                <Badge variant="secondary">in-browser compute</Badge>
              </div>
              {databaseStatus === 'error' && databaseError && (
                <div className="mx-6 mb-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  {databaseError}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div className="space-y-1">
                <CardTitle className="text-base">Result</CardTitle>
                <CardDescription>
                  {result
                    ? `${result.rows.length} rows · ${result.elapsedMs.toFixed(1)} ms`
                    : 'Run a query to see results.'}
                </CardDescription>
              </div>
              <Table2 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {queryError ? (
                <div className="whitespace-pre-wrap rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  {queryError}
                </div>
              ) : result ? (
                result.columns.length > 0 ? (
                  <div className="max-h-[460px] overflow-auto rounded-md border">
                    <Table>
                      <TableHeader className="sticky top-0 bg-card">
                        <TableRow>
                          {result.columns.map((column) => (
                            <TableHead key={column} className="whitespace-nowrap font-mono text-xs">
                              {column}
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {result.rows.map((row, rowIndex) => (
                          <TableRow key={rowIndex}>
                            {row.map((cell, cellIndex) => (
                              <TableCell key={cellIndex} className="whitespace-nowrap font-mono text-xs">
                                {formatCell(cell)}
                              </TableCell>
                            ))}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Statement executed. No result set.</p>
                )
              ) : (
                <p className="text-sm text-muted-foreground">
                  Results appear here after you run a query.
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Example queries</CardTitle>
              <CardDescription>Click one to load it into the editor.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1">
              {EXAMPLE_QUERIES.map((query) => (
                <button
                  key={query.label}
                  type="button"
                  onClick={() => setSqlText(query.sql)}
                  className={cn(
                    'w-full rounded-md px-3 py-2 text-left transition-colors hover:bg-accent',
                    sqlText === query.sql && 'bg-accent',
                  )}
                >
                  <span className="block text-sm font-medium">{query.label}</span>
                  <span className="block text-xs text-muted-foreground">{query.description}</span>
                </button>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Schema</CardTitle>
              <CardDescription>Tables seeded into DuckDB on load.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {SCHEMA_OVERVIEW.map((table) => (
                <div key={table.table} className="space-y-1">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-sm font-semibold">{table.table}</span>
                    <span className="text-xs text-muted-foreground">{table.description}</span>
                  </div>
                  <ul className="space-y-0.5 border-l pl-3">
                    {table.columns.map((column) => (
                      <li key={column.name} className="flex justify-between gap-2 font-mono text-[11px]">
                        <span>{column.name}</span>
                        <span className="text-muted-foreground">{column.type}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
