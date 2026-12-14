"""Analytical layer for the OptiData Studio Python demo.

Every analysis is expressed as SQL and executed by the server-side DuckDB
engine, so the same code keeps working when the library grows: DuckDB uses
vectorised execution, CTEs and window functions without loading rows into
Python.

Functions return plain lists of dicts, ready to be rendered by NiceGUI or
served from a JSON API.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable

from library_db import LibraryStore

Rows = list[dict[str, Any]]


def summary_kpis(store: LibraryStore) -> dict[str, Any]:
    """Head-line circulation metrics for the whole library."""
    rows = store.query(
        """
        SELECT
          (SELECT count(*) FROM loans) AS total_loans,
          (SELECT count(*) FROM loans WHERE return_date IS NULL) AS open_loans,
          (SELECT count(*) FROM loans WHERE return_date > due_date) AS late_returns,
          (SELECT count(*) FROM loans WHERE return_date IS NULL AND due_date < current_date) AS overdue_now,
          (SELECT round(avg(GREATEST(0, return_date - due_date)), 1)
             FROM loans WHERE return_date IS NOT NULL) AS avg_days_late,
          (SELECT round(avg(return_date - loan_date), 1)
             FROM loans WHERE return_date IS NOT NULL) AS avg_loan_days,
          (SELECT round(CAST(sum(GREATEST(0, COALESCE(return_date, current_date) - due_date) * 0.25) AS DOUBLE), 2)
             FROM loans WHERE NOT fine_paid) AS outstanding_fines;
        """
    )
    return rows[0] if rows else {}


def monthly_circulation(store: LibraryStore) -> Rows:
    """Monthly loan volume with a 3-month moving average."""
    return store.query(
        """
        WITH monthly AS (
          SELECT date_trunc('month', loan_date) AS month,
                 count(*) AS loans,
                 count(*) FILTER (WHERE return_date IS NOT NULL) AS returned,
                 avg(GREATEST(0, return_date - due_date)) AS avg_days_late
          FROM loans
          GROUP BY 1
        )
        SELECT strftime(month, '%Y-%m') AS month,
               loans,
               returned,
               round(coalesce(avg_days_late, 0), 1) AS avg_days_late,
               round(avg(loans) OVER (ORDER BY month ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 1)
                 AS moving_avg_3m
        FROM monthly
        ORDER BY month;
        """
    )


def genre_performance(store: LibraryStore) -> Rows:
    """Loans, lateness and turnover per genre."""
    return store.query(
        """
        WITH loan_stats AS (
          SELECT b.genre,
                 count(*) AS loans,
                 count(*) FILTER (WHERE l.return_date > l.due_date) AS late_returns,
                 count(*) FILTER (WHERE l.return_date IS NULL) AS active,
                 avg(GREATEST(0, l.return_date - l.due_date)) AS avg_days_late
          FROM loans l JOIN books b USING (book_id)
          GROUP BY b.genre
        ),
        stock AS (
          SELECT genre, sum(copies_total) AS copies FROM books GROUP BY genre
        )
        SELECT s.genre,
               l.loans,
               s.copies,
               round(l.loans * 1.0 / s.copies, 2) AS turnover,
               round(l.late_returns * 100.0 / l.loans, 1) AS late_pct,
               round(coalesce(l.avg_days_late, 0), 1) AS avg_days_late,
               l.active
        FROM loan_stats l JOIN stock s USING (genre)
        ORDER BY l.loans DESC, s.genre;
        """
    )


def member_segmentation(store: LibraryStore) -> Rows:
    """RFM-style borrower segmentation (recency + frequency)."""
    return store.query(
        """
        WITH activity AS (
          SELECT member_id,
                 max(loan_date) AS last_loan,
                 count(*) AS frequency,
                 count(*) FILTER (WHERE return_date IS NULL) AS open_loans
          FROM loans
          GROUP BY member_id
        ),
        scored AS (
          SELECT m.member_id,
                 m.name,
                 current_date - a.last_loan AS recency_days,
                 a.frequency,
                 a.open_loans,
                 4 - ntile(3) OVER (ORDER BY a.last_loan DESC) AS r_score,
                 4 - ntile(3) OVER (ORDER BY a.frequency) AS f_score
          FROM members m JOIN activity a USING (member_id)
        )
        SELECT member_id, name, recency_days, frequency, open_loans,
               r_score, f_score, r_score + f_score AS rfm_score,
               CASE
                 WHEN r_score + f_score >= 5 THEN 'Champion'
                 WHEN r_score + f_score >= 3 THEN 'Regular'
                 ELSE 'At risk'
               END AS segment
        FROM scored
        ORDER BY rfm_score DESC, frequency DESC;
        """
    )


def demand_pareto(store: LibraryStore) -> Rows:
    """Per-title demand with cumulative share (Pareto analysis)."""
    return store.query(
        """
        WITH per_book AS (
          SELECT b.title, count(*) AS loans
          FROM loans l JOIN books b USING (book_id)
          GROUP BY b.book_id, b.title
        ),
        ranked AS (
          SELECT title,
                 loans,
                 row_number() OVER (ORDER BY loans DESC) AS rank,
                 sum(loans) OVER (ORDER BY loans DESC ROWS UNBOUNDED PRECEDING) AS cumulative,
                 sum(loans) OVER () AS total
          FROM per_book
        )
        SELECT title, loans, rank, round(cumulative * 100.0 / total, 1) AS cumulative_pct
        FROM ranked
        ORDER BY rank;
        """
    )


def overdue_aging(store: LibraryStore) -> Rows:
    """Open overdue loans bucketed by age."""
    return store.query(
        """
        WITH open_loans AS (
          SELECT current_date - due_date AS days_overdue
          FROM loans
          WHERE return_date IS NULL AND due_date < current_date
        )
        SELECT
          CASE
            WHEN days_overdue <= 7 THEN '1-7 days'
            WHEN days_overdue <= 30 THEN '8-30 days'
            WHEN days_overdue <= 90 THEN '31-90 days'
            ELSE '90+ days'
          END AS bucket,
          count(*) AS loans,
          max(days_overdue) AS worst_days,
          min(days_overdue) AS min_days
        FROM open_loans
        GROUP BY bucket
        ORDER BY min_days;
        """
    )


def inventory_turnover(store: LibraryStore) -> Rows:
    """Copy utilisation per title (open loans / total copies)."""
    return store.query(
        """
        SELECT b.title,
               b.genre,
               b.copies_total,
               count(l.loan_id) AS active,
               round(count(l.loan_id) * 1.0 / b.copies_total, 2) AS utilisation
        FROM books b
        LEFT JOIN loans l ON l.book_id = b.book_id AND l.return_date IS NULL
        GROUP BY b.book_id, b.title, b.genre, b.copies_total
        ORDER BY utilisation DESC, b.title
        LIMIT 15;
        """
    )


@dataclass(frozen=True)
class Analysis:
    key: str
    title: str
    description: str
    run: Callable[[LibraryStore], Any]


ANALYSES: list[Analysis] = [
    Analysis('monthly', 'Monthly circulation', 'Loan volume with a 3-month moving average', monthly_circulation),
    Analysis('genre', 'Genre performance', 'Loans, lateness and turnover per genre', genre_performance),
    Analysis('rfm', 'Member segmentation', 'RFM-style borrower segments', member_segmentation),
    Analysis('pareto', 'Demand Pareto', 'Cumulative share of demand per title', demand_pareto),
    Analysis('aging', 'Overdue aging', 'Open overdue loans by age bucket', overdue_aging),
    Analysis('turnover', 'Inventory turnover', 'Copy utilisation per title', inventory_turnover),
]


def run_analysis(store: LibraryStore, key: str) -> Any:
    for analysis in ANALYSES:
        if analysis.key == key:
            return analysis.run(store)
    raise KeyError(f'Unknown analysis: {key}')
