import type { AsyncDuckDB } from '@duckdb/duckdb-wasm'

import { rowsAsObjects, runQuery } from './duckdb'

export const FINE_PER_DAY = 0.25

export interface MemberOption {
  memberId: number
  name: string
  email: string
  status: string
}

export interface MemberProfile {
  memberId: number
  name: string
  email: string
  joined: string
  status: string
  totalLoans: number
  activeLoans: number
  overdueLoans: number
  fineDue: number
  returnedLoans: number
  lateReturns: number
  avgDaysLate: number
}

export type ReputationBand = 'excellent' | 'good' | 'watch' | 'high'

export interface Reputation {
  risk: number
  band: ReputationBand
  label: string
}

export const REPUTATION_BAND_COLORS: Record<ReputationBand, string> = {
  excellent: '#22c55e',
  good: '#eab308',
  watch: '#f97316',
  high: '#ef4444',
}

/** 0–100 risk score (higher = worse) from overdue loans, late returns and fines. */
export function reputationRisk(profile: MemberProfile): Reputation {
  const lateRatio = profile.returnedLoans > 0 ? profile.lateReturns / profile.returnedLoans : 0
  const risk = Math.min(
    100,
    Math.round(
      Math.min(profile.overdueLoans * 22, 40) +
        lateRatio * 45 +
        Math.min(profile.avgDaysLate * 1.5, 15) +
        (profile.fineDue > 0 ? 10 : 0),
    ),
  )

  if (risk < 25) return { risk, band: 'excellent', label: 'Excellent standing' }
  if (risk < 50) return { risk, band: 'good', label: 'Good standing' }
  if (risk <= 70) return { risk, band: 'watch', label: 'Watch list' }
  return { risk, band: 'high', label: 'High risk' }
}

export interface ActiveLoan {
  loanId: number
  title: string
  genre: string
  loanDate: string
  dueDate: string
  daysBorrowed: number
  daysOverdue: number
  fine: number
  finePaid: boolean
}

export interface BookAvailability {
  bookId: number
  title: string
  author: string
  genre: string
  published: number
  pages: number
  copiesTotal: number
  publisher: string
  isbn: string
  available: number
}

export interface ReturnedLoan {
  loanId: number
  title: string
  returnDate: string
  dueDate: string
  daysLate: number
  fine: number
  finePaid: boolean
}

export async function listMembers(database: AsyncDuckDB): Promise<MemberOption[]> {
  return rowsAsObjects<MemberOption>(
    await runQuery(
      database,
      `SELECT member_id AS "memberId", name, email, status FROM members ORDER BY name;`,
    ),
  )
}

export async function getMemberProfile(
  database: AsyncDuckDB,
  memberId: number,
): Promise<MemberProfile | null> {
  const rows = rowsAsObjects<MemberProfile>(
    await runQuery(
      database,
      `SELECT
        m.member_id AS "memberId",
        m.name,
        m.email,
        m.joined,
        m.status,
        (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id) AS "totalLoans",
        (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NULL) AS "activeLoans",
        (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NULL AND l.due_date < current_date) AS "overdueLoans",
        (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NOT NULL) AS "returnedLoans",
        (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date > l.due_date) AS "lateReturns",
        (SELECT CAST(COALESCE(avg(GREATEST(0, l.return_date - l.due_date)), 0) AS DOUBLE)
           FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NOT NULL) AS "avgDaysLate",
        (SELECT CAST(COALESCE(sum(GREATEST(0, COALESCE(l.return_date, current_date) - l.due_date) * ${FINE_PER_DAY}), 0) AS DOUBLE)
           FROM loans l WHERE l.member_id = m.member_id AND NOT l.fine_paid) AS "fineDue"
      FROM members m
      WHERE m.member_id = ${Math.round(memberId)};`,
    ),
  )
  return rows[0] ?? null
}

export async function getActiveLoans(
  database: AsyncDuckDB,
  memberId: number,
): Promise<ActiveLoan[]> {
  return rowsAsObjects<ActiveLoan>(
    await runQuery(
      database,
      `SELECT
        l.loan_id AS "loanId",
        b.title,
        b.genre,
        l.loan_date AS "loanDate",
        l.due_date AS "dueDate",
        current_date - l.loan_date AS "daysBorrowed",
        current_date - l.due_date AS "daysOverdue",
        CAST(GREATEST(0, current_date - l.due_date) * ${FINE_PER_DAY} AS DOUBLE) AS fine,
        l.fine_paid AS "finePaid"
      FROM loans l
      JOIN books b USING (book_id)
      WHERE l.member_id = ${Math.round(memberId)} AND l.return_date IS NULL
      ORDER BY l.due_date;`,
    ),
  )
}

export async function getRecentReturns(
  database: AsyncDuckDB,
  memberId: number,
): Promise<ReturnedLoan[]> {
  return rowsAsObjects<ReturnedLoan>(
    await runQuery(
      database,
      `SELECT
        l.loan_id AS "loanId",
        b.title,
        l.return_date AS "returnDate",
        l.due_date AS "dueDate",
        GREATEST(0, l.return_date - l.due_date) AS "daysLate",
        CAST(GREATEST(0, l.return_date - l.due_date) * ${FINE_PER_DAY} AS DOUBLE) AS fine,
        l.fine_paid AS "finePaid"
      FROM loans l
      JOIN books b USING (book_id)
      WHERE l.member_id = ${Math.round(memberId)} AND l.return_date IS NOT NULL
      ORDER BY l.return_date DESC, l.loan_id DESC
      LIMIT 6;`,
    ),
  )
}

export async function getBooksAvailability(database: AsyncDuckDB): Promise<BookAvailability[]> {
  return rowsAsObjects<BookAvailability>(
    await runQuery(
      database,
      `SELECT
        b.book_id AS "bookId",
        b.title,
        b.author,
        b.genre,
        b.published,
        b.pages,
        b.copies_total AS "copiesTotal",
        b.publisher,
        b.isbn,
        b.copies_total - count(l.loan_id) AS available
      FROM books b
      LEFT JOIN loans l ON l.book_id = b.book_id AND l.return_date IS NULL
      GROUP BY b.book_id, b.title, b.author, b.genre, b.published, b.pages, b.copies_total, b.publisher, b.isbn
      ORDER BY b.genre, b.title;`,
    ),
  )
}

/** Rental fee: $0.50 per started 100 pages, minimum $1.00. */
export function rentalFee(book: BookAvailability): number {
  return Math.max(1, Math.ceil(book.pages / 100)) * 0.5
}

export async function rentBooks(
  database: AsyncDuckDB,
  memberId: number,
  bookIds: number[],
  borrowDays: number,
): Promise<void> {
  const ids = bookIds.filter((id) => Number.isInteger(id))
  if (ids.length === 0) return

  const days = Math.max(1, Math.round(borrowDays))
  await runQuery(
    database,
    `INSERT INTO loans (loan_id, book_id, member_id, loan_date, due_date, return_date, fine_paid)
     SELECT
       (SELECT COALESCE(max(loan_id), 0) FROM loans) + row_number() OVER (ORDER BY b.book_id),
       b.book_id,
       ${Math.round(memberId)},
       current_date,
       current_date + ${days},
       NULL,
       FALSE
     FROM books b
     WHERE b.book_id IN (${ids.join(', ')});`,
  )
}

export async function returnLoan(
  database: AsyncDuckDB,
  loanId: number,
  finePaid: boolean,
): Promise<void> {
  await runQuery(
    database,
    `UPDATE loans
     SET return_date = current_date, fine_paid = ${finePaid ? 'TRUE' : 'FALSE'}
     WHERE loan_id = ${Math.round(loanId)};`,
  )
}

export async function markFinePaid(database: AsyncDuckDB, loanId: number): Promise<void> {
  await runQuery(
    database,
    `UPDATE loans SET fine_paid = TRUE WHERE loan_id = ${Math.round(loanId)};`,
  )
}
