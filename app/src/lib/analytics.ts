import type { AsyncDuckDB } from '@duckdb/duckdb-wasm'

import { runQuery } from './duckdb'
import type { QueryResult } from './duckdb'

export interface GenreCount {
  genre: string
  books: number
}

export interface GenreLoans {
  genre: string
  loans: number
}

export interface WeeklyStock {
  week: string
  available: number
  onLoan: number
}

export interface ReadBook {
  title: string
  genre: string
  pages: number
  timesBorrowed: number
}

export interface LibraryTotals {
  books: number
  members: number
  loans: number
  activeLoans: number
}

export interface StatusData {
  genreBooks: GenreCount[]
  genreLoans: GenreLoans[]
  weeklyStock: WeeklyStock[]
  mostRead: ReadBook[]
  totals: LibraryTotals
}

const GENRE_BOOKS_SQL = `
SELECT genre, count(*) AS books
FROM books
GROUP BY genre
ORDER BY books DESC, genre;`

const GENRE_LOANS_SQL = `
SELECT b.genre AS genre, count(*) AS loans
FROM loans l
JOIN books b USING (book_id)
GROUP BY b.genre
ORDER BY loans DESC, b.genre;`

// Available copies per week: total copies minus everything on loan that week.
const WEEKLY_STOCK_SQL = `
WITH weeks AS (
  SELECT CAST(date_trunc('week', current_date) AS DATE) - CAST(7 * i AS INTEGER) AS week_start
  FROM range(0, 27) t(i)
)
SELECT
  strftime(week_start, '%b %d') AS week,
  (SELECT sum(copies_total) FROM books) AS total_copies,
  (SELECT count(*) FROM loans l
   WHERE l.loan_date < week_start + 7
     AND (l.return_date IS NULL OR l.return_date >= week_start + 7)) AS on_loan
FROM weeks
ORDER BY week_start;`

const MOST_READ_SQL = `
SELECT b.title, b.genre, b.pages, count(*) AS times_borrowed
FROM loans l
JOIN books b USING (book_id)
GROUP BY b.book_id, b.title, b.genre, b.pages
ORDER BY times_borrowed DESC, b.title
LIMIT 15;`

const TOTALS_SQL = `
SELECT
  (SELECT count(*) FROM books) AS books,
  (SELECT count(*) FROM members) AS members,
  (SELECT count(*) FROM loans) AS loans,
  (SELECT count(*) FROM loans WHERE return_date IS NULL) AS active_loans;`

export async function loadStatusData(database: AsyncDuckDB): Promise<StatusData> {
  const genreBooks = asObjects<GenreCount>(await runQuery(database, GENRE_BOOKS_SQL))
  const genreLoans = asObjects<GenreLoans>(await runQuery(database, GENRE_LOANS_SQL))

  const weeklyRows = asObjects<{ week: string; total_copies: number; on_loan: number }>(
    await runQuery(database, WEEKLY_STOCK_SQL),
  )
  const mostReadRows = asObjects<{
    title: string
    genre: string
    pages: number
    times_borrowed: number
  }>(await runQuery(database, MOST_READ_SQL))
  const totalsRows = asObjects<{
    books: number
    members: number
    loans: number
    active_loans: number
  }>(await runQuery(database, TOTALS_SQL))

  const totalsRow = totalsRows[0]

  return {
    genreBooks,
    genreLoans,
    weeklyStock: weeklyRows.map((row) => ({
      week: row.week,
      available: Math.max(row.total_copies - row.on_loan, 0),
      onLoan: row.on_loan,
    })),
    mostRead: mostReadRows.map((row) => ({
      title: row.title,
      genre: row.genre,
      pages: row.pages,
      timesBorrowed: row.times_borrowed,
    })),
    totals: totalsRow
      ? {
          books: totalsRow.books,
          members: totalsRow.members,
          loans: totalsRow.loans,
          activeLoans: totalsRow.active_loans,
        }
      : { books: 0, members: 0, loans: 0, activeLoans: 0 },
  }
}

function asObjects<T>(result: QueryResult): T[] {
  return result.rows.map((row) => {
    const record: Record<string, unknown> = {}
    result.columns.forEach((column, index) => {
      record[column] = row[index]
    })
    return record as T
  })
}
