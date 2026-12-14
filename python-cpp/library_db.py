"""Server-side data layer for the OptiData Studio Python/C++ demo.

The database runs in the background of the B/S app: a DuckDB file owned by the
Python server process. DuckDB is columnar and vectorised, so the same schema and
queries keep working when the library grows to millions of loans or when
analytics move to Parquet exports.

All database access goes through :class:`LibraryStore`, which is the seam where
a different engine (e.g. PostgreSQL for multi-user transactional workloads) can
be swapped in later without touching the UI layer.

Scaling notes:
- loans are indexed by book, member and open status;
- queries are parameterised and can be paginated;
- DuckDB reads/writes Parquet natively for bulk imports and exports.
"""

from __future__ import annotations

import json
from datetime import date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any

import duckdb

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "data" / "library.duckdb"

FINE_PER_DAY = 0.25

SCHEMA = """
CREATE TABLE IF NOT EXISTS books (
    book_id      INTEGER PRIMARY KEY,
    title        VARCHAR NOT NULL,
    author       VARCHAR NOT NULL,
    genre        VARCHAR NOT NULL,
    published    INTEGER,
    pages        INTEGER NOT NULL,
    copies_total INTEGER NOT NULL,
    publisher    VARCHAR NOT NULL,
    isbn         VARCHAR NOT NULL
);
CREATE TABLE IF NOT EXISTS members (
    member_id INTEGER PRIMARY KEY,
    name      VARCHAR NOT NULL,
    email     VARCHAR NOT NULL,
    joined    DATE NOT NULL,
    status    VARCHAR NOT NULL
);
CREATE TABLE IF NOT EXISTS loans (
    loan_id     INTEGER PRIMARY KEY,
    book_id     INTEGER NOT NULL,
    member_id   INTEGER NOT NULL,
    loan_date   DATE NOT NULL,
    due_date    DATE NOT NULL,
    return_date DATE,
    fine_paid   BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_loans_book ON loans(book_id);
CREATE INDEX IF NOT EXISTS idx_loans_member ON loans(member_id);
CREATE INDEX IF NOT EXISTS idx_loans_open ON loans(return_date);
"""

BOOKS = [
    (1, "The Pragmatic Programmer", "Andrew Hunt & David Thomas", "Technology", 1999, 352, 3, "Addison-Wesley", "978-1-01000-001-3"),
    (2, "Clean Code", "Robert C. Martin", "Technology", 2008, 464, 2, "Prentice Hall", "978-1-02001-002-6"),
    (3, "Designing Data-Intensive Applications", "Martin Kleppmann", "Technology", 2017, 616, 2, "O'Reilly Media", "978-1-03002-003-9"),
    (4, "The Art of War", "Sun Tzu", "Strategy", 1910, 112, 5, "Dover Publications", "978-1-04003-004-2"),
    (5, "Meditations", "Marcus Aurelius", "Philosophy", 180, 254, 3, "Penguin Classics", "978-1-05004-005-5"),
    (6, "The Little Prince", "Antoine de Saint-Exupery", "Fiction", 1943, 96, 4, "Harcourt", "978-1-06005-006-8"),
    (7, "Dune", "Frank Herbert", "Science Fiction", 1965, 620, 3, "Ace Books", "978-1-07006-007-1"),
    (8, "War and Peace", "Leo Tolstoy", "Fiction", 1869, 1225, 1, "Vintage", "978-1-08007-008-4"),
    (9, "Crime and Punishment", "Fyodor Dostoevsky", "Fiction", 1866, 671, 2, "Penguin Classics", "978-1-09004-009-1"),
    (10, "The Odyssey", "Homer", "Classics", 1996, 560, 3, "Oxford University Press", "978-1-10008-010-9"),
    (11, "Sapiens", "Yuval Noah Harari", "History", 2011, 498, 3, "Harper", "978-1-11009-011-2"),
    (12, "Thinking, Fast and Slow", "Daniel Kahneman", "Psychology", 2011, 499, 2, "Farrar, Straus and Giroux", "978-1-12010-012-2"),
    (13, "The Lean Startup", "Eric Ries", "Business", 2011, 336, 3, "Crown Business", "978-1-13011-013-5"),
    (14, "Zero to One", "Peter Thiel", "Business", 2014, 224, 2, "Crown Business", "978-1-14011-014-9"),
    (15, "Foundation", "Isaac Asimov", "Science Fiction", 1951, 255, 4, "Bantam Books", "978-1-15012-015-2"),
    (16, "Neuromancer", "William Gibson", "Science Fiction", 1984, 271, 2, "Ace Books", "978-1-16006-016-5"),
    (17, "The Hobbit", "J.R.R. Tolkien", "Fantasy", 1937, 310, 3, "Houghton Mifflin", "978-1-17013-017-9"),
    (18, "Pride and Prejudice", "Jane Austen", "Classics", 1813, 432, 3, "Penguin Classics", "978-1-18004-018-5"),
    (19, "1984", "George Orwell", "Fiction", 1949, 328, 4, "Signet Classics", "978-1-19014-019-6"),
    (20, "Brave New World", "Aldous Huxley", "Science Fiction", 1932, 311, 2, "Harper Perennial", "978-1-20015-020-7"),
    (21, "The Name of the Wind", "Patrick Rothfuss", "Fantasy", 2007, 662, 1, "DAW Books", "978-1-21016-021-0"),
    (22, "A Brief History of Time", "Stephen Hawking", "Science", 1988, 212, 3, "Bantam Books", "978-1-22012-022-8"),
    (23, "Guns, Germs, and Steel", "Jared Diamond", "History", 1997, 480, 2, "W. W. Norton", "978-1-23017-023-7"),
    (24, "The Mythical Man-Month", "Frederick P. Brooks Jr.", "Technology", 1975, 322, 1, "Addison-Wesley", "978-1-24000-024-1"),
    (25, "Refactoring", "Martin Fowler", "Technology", 2018, 448, 2, "Addison-Wesley", "978-1-25000-025-5"),
    (26, "Python Data Science Handbook", "Jake VanderPlas", "Data Science", 2016, 541, 3, "O'Reilly Media", "978-1-26002-026-7"),
    (27, "Storytelling with Data", "Cole Nussbaumer Knaflic", "Data Science", 2015, 288, 2, "Wiley", "978-1-27018-027-2"),
    (28, "The Great Gatsby", "F. Scott Fitzgerald", "Classics", 1925, 180, 4, "Scribner", "978-1-28019-028-5"),
    (29, "Moby-Dick", "Herman Melville", "Classics", 1851, 720, 2, "Penguin Classics", "978-1-29004-029-7"),
    (30, "The Silent Patient", "Alex Michaelides", "Thriller", 2019, 336, 3, "Celadon Books", "978-1-30020-030-7"),
]

MEMBERS = [
    (1, "Ada Lovelace", "ada@example.org", date(2023, 3, 14), "active"),
    (2, "Alan Turing", "alan@example.org", date(2023, 5, 2), "active"),
    (3, "Grace Hopper", "grace@example.org", date(2022, 11, 20), "active"),
    (4, "Linus Torvalds", "linus@example.org", date(2024, 1, 8), "active"),
    (5, "Margaret Hamilton", "margaret@example.org", date(2023, 8, 30), "active"),
    (6, "Donald Knuth", "donald@example.org", date(2022, 2, 11), "active"),
    (7, "Barbara Liskov", "barbara@example.org", date(2024, 3, 19), "active"),
    (8, "Guido van Rossum", "guido@example.org", date(2023, 12, 5), "suspended"),
    (9, "Katherine Johnson", "katherine@example.org", date(2021, 9, 27), "active"),
    (10, "Tim Berners-Lee", "tim@example.org", date(2024, 6, 14), "active"),
    (11, "Radia Perlman", "radia@example.org", date(2023, 1, 23), "active"),
    (12, "Dennis Ritchie", "dennis@example.org", date(2022, 7, 4), "inactive"),
    (13, "Karen Sparck Jones", "karen@example.org", date(2024, 2, 29), "active"),
    (14, "Ken Thompson", "ken@example.org", date(2023, 10, 17), "active"),
    (15, "Shafi Goldwasser", "shafi@example.org", date(2024, 4, 1), "active"),
    (16, "Edsger Dijkstra", "edsger@example.org", date(2022, 12, 12), "active"),
]


def jsonable(value: Any) -> Any:
    """Converts DuckDB values into JSON-friendly Python values."""
    if isinstance(value, (date, datetime)):
        return value.isoformat()[:10]
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, timedelta):
        return value.days
    return value


class LibraryStore:
    """Repository over the library DuckDB database."""

    def __init__(self, db_path: Path = DB_PATH) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.connection = duckdb.connect(str(self.db_path))
        self.connection.execute(SCHEMA)

    # ------------------------------------------------------------------ seed
    def seed(self, force: bool = False) -> bool:
        existing = self.connection.execute("SELECT count(*) FROM books").fetchone()[0]
        if existing and not force:
            return False

        today = date.today()
        loan_rows: list[tuple[Any, ...]] = []
        for i in range(1, 151):
            loan_date = today - timedelta(days=30 + (i * 3) % 390)
            due_date = loan_date + timedelta(days=14)
            return_date = min(today, loan_date + timedelta(days=3 + i % 20))
            loan_rows.append((i, (i * 7) % 30 + 1, (i * 11) % 16 + 1,
                              loan_date, due_date, return_date, i % 5 == 0))
        for book_id, *_ in BOOKS:
            loan_date = today - timedelta(days=(book_id * 3) % 60)
            loan_rows.append((1000 + book_id, book_id, (book_id * 5) % 16 + 1,
                              loan_date, loan_date + timedelta(days=14), None, False))

        con = self.connection
        con.execute("BEGIN TRANSACTION")
        try:
            for table in ("loans", "members", "books"):
                con.execute(f"DELETE FROM {table}")
            con.executemany(
                "INSERT INTO books (book_id, title, author, genre, published, pages, copies_total, publisher, isbn) "
                "VALUES (?,?,?,?,?,?,?,?,?)",
                BOOKS,
            )
            con.executemany(
                "INSERT INTO members (member_id, name, email, joined, status) VALUES (?,?,?,?,?)",
                MEMBERS,
            )
            con.executemany(
                "INSERT INTO loans (loan_id, book_id, member_id, loan_date, due_date, return_date, fine_paid) "
                "VALUES (?,?,?,?,?,?,?)",
                loan_rows,
            )
            # Demo borrower: member 1 is chronically late.
            con.execute(
                "UPDATE loans SET return_date = due_date + (5 + loan_id % 12) "
                "WHERE member_id = 1 AND return_date IS NOT NULL"
            )
            con.execute(
                "UPDATE loans SET due_date = current_date - (3 + loan_id % 12) "
                "WHERE member_id = 1 AND return_date IS NULL"
            )
            con.execute("COMMIT")
        except Exception:
            con.execute("ROLLBACK")
            raise
        return True

    # --------------------------------------------------------------- helpers
    def query(self, sql: str, params: tuple[Any, ...] = ()) -> list[dict[str, Any]]:
        """Public helper for read-only analytical SQL."""
        return self._rows(sql, params)

    def _rows(self, sql: str, params: tuple[Any, ...] = ()) -> list[dict[str, Any]]:
        cursor = self.connection.execute(sql, params)
        columns = [item[0] for item in cursor.description]
        return [dict(zip(columns, (jsonable(value) for value in row))) for row in cursor.fetchall()]

    # ---------------------------------------------------------------- queries
    def members(self) -> list[dict[str, Any]]:
        return self._rows("SELECT member_id, name, email, status FROM members ORDER BY name")

    def member_profile(self, member_id: int) -> dict[str, Any] | None:
        rows = self._rows(
            """
            SELECT m.member_id, m.name, m.email, m.joined, m.status,
              (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id) AS total_loans,
              (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NULL) AS active_loans,
              (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NULL
                 AND l.due_date < current_date) AS overdue_loans,
              (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NOT NULL) AS returned_loans,
              (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date > l.due_date) AS late_returns,
              (SELECT COALESCE(avg(GREATEST(0, l.return_date - l.due_date)), 0)
                 FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NOT NULL) AS avg_days_late,
              (SELECT CAST(COALESCE(sum(GREATEST(0, COALESCE(l.return_date, current_date) - l.due_date) * ?), 0) AS DOUBLE)
                 FROM loans l WHERE l.member_id = m.member_id AND NOT l.fine_paid) AS fine_due
            FROM members m WHERE m.member_id = ?;
            """,
            (FINE_PER_DAY, member_id),
        )
        return rows[0] if rows else None

    def active_loans(self, member_id: int) -> list[dict[str, Any]]:
        return self._rows(
            """
            SELECT l.loan_id, b.title, b.genre, l.loan_date, l.due_date, l.fine_paid,
              current_date - l.loan_date AS days_borrowed,
              current_date - l.due_date AS days_overdue,
              CAST(GREATEST(0, current_date - l.due_date) * ? AS DOUBLE) AS fine
            FROM loans l JOIN books b USING (book_id)
            WHERE l.member_id = ? AND l.return_date IS NULL
            ORDER BY l.due_date;
            """,
            (FINE_PER_DAY, member_id),
        )

    def recent_returns(self, member_id: int, limit: int = 6) -> list[dict[str, Any]]:
        return self._rows(
            """
            SELECT l.loan_id, b.title, l.return_date, l.due_date, l.fine_paid,
              GREATEST(0, l.return_date - l.due_date) AS days_late,
              CAST(GREATEST(0, l.return_date - l.due_date) * ? AS DOUBLE) AS fine
            FROM loans l JOIN books b USING (book_id)
            WHERE l.member_id = ? AND l.return_date IS NOT NULL
            ORDER BY l.return_date DESC, l.loan_id DESC
            LIMIT ?;
            """,
            (FINE_PER_DAY, member_id, limit),
        )

    def books(self) -> list[dict[str, Any]]:
        return self._rows(
            """
            SELECT b.book_id, b.title, b.author, b.genre, b.published, b.pages,
                   b.copies_total, b.publisher, b.isbn,
                   b.copies_total - count(l.loan_id) AS available
            FROM books b
            LEFT JOIN loans l ON l.book_id = b.book_id AND l.return_date IS NULL
            GROUP BY b.book_id, b.title, b.author, b.genre, b.published, b.pages,
                     b.copies_total, b.publisher, b.isbn
            ORDER BY b.genre, b.title;
            """
        )

    # -------------------------------------------------------------- mutations
    def rent(self, member_id: int, book_ids: list[int], days: int) -> int:
        if not book_ids:
            return 0
        days = max(1, min(90, int(days)))
        ids = sorted({int(book_id) for book_id in book_ids})
        next_id = self.connection.execute("SELECT COALESCE(max(loan_id), 0) FROM loans").fetchone()[0]
        rows = [
            (next_id + offset, book_id, member_id, date.today(),
             date.today() + timedelta(days=days), None, False)
            for offset, book_id in enumerate(ids, start=1)
        ]
        self.connection.executemany(
            "INSERT INTO loans (loan_id, book_id, member_id, loan_date, due_date, return_date, fine_paid) "
            "VALUES (?,?,?,?,?,?,?)",
            rows,
        )
        return len(rows)

    def return_loan(self, loan_id: int, fine_paid: bool) -> None:
        self.connection.execute(
            "UPDATE loans SET return_date = current_date, fine_paid = ? WHERE loan_id = ?",
            (bool(fine_paid), loan_id),
        )

    def mark_fine_paid(self, loan_id: int) -> None:
        self.connection.execute("UPDATE loans SET fine_paid = TRUE WHERE loan_id = ?", (loan_id,))

    # -------------------------------------------------------------- analytics
    def dashboard(self) -> dict[str, Any]:
        totals = self._rows(
            """
            SELECT (SELECT count(*) FROM books) AS books,
                   (SELECT count(*) FROM members) AS members,
                   (SELECT count(*) FROM loans) AS loans,
                   (SELECT count(*) FROM loans WHERE return_date IS NULL) AS active_loans;
            """
        )[0]
        genre_books = self._rows(
            "SELECT genre, count(*) AS books FROM books GROUP BY genre ORDER BY books DESC, genre"
        )
        genre_loans = self._rows(
            """
            SELECT b.genre, count(*) AS loans
            FROM loans l JOIN books b USING (book_id)
            GROUP BY b.genre ORDER BY loans DESC, b.genre;
            """
        )
        most_read = self._rows(
            """
            SELECT b.title, b.genre, b.pages, count(*) AS times_borrowed
            FROM loans l JOIN books b USING (book_id)
            GROUP BY b.book_id, b.title, b.genre, b.pages
            ORDER BY times_borrowed DESC, b.title LIMIT 15;
            """
        )
        weekly_stock = self._rows(
            """
            WITH weeks AS (
              SELECT CAST(date_trunc('week', current_date) AS DATE) - CAST(7 * i AS INTEGER) AS week_start
              FROM range(0, 27) t(i)
            )
            SELECT
              strftime(week_start, '%b %d') AS week,
              GREATEST((SELECT sum(copies_total) FROM books) - (
                SELECT count(*) FROM loans l
                WHERE l.loan_date < week_start + 7
                  AND (l.return_date IS NULL OR l.return_date >= week_start + 7)
              ), 0) AS available,
              (SELECT count(*) FROM loans l
                WHERE l.loan_date < week_start + 7
                  AND (l.return_date IS NULL OR l.return_date >= week_start + 7)) AS on_loan
            FROM weeks ORDER BY week_start;
            """
        )
        return {
            "totals": totals,
            "genre_books": genre_books,
            "genre_loans": genre_loans,
            "most_read": most_read,
            "weekly_stock": weekly_stock,
        }

    # ------------------------------------------------------------ ad-hoc SQL
    def run_sql(self, sql: str) -> dict[str, Any]:
        cursor = self.connection.execute(sql)
        if cursor.description is not None:
            columns = [item[0] for item in cursor.description]
            rows = [[jsonable(value) for value in row] for row in cursor.fetchall()]
            return {"columns": columns, "rows": rows, "rowcount": len(rows)}
        return {"columns": [], "rows": [], "rowcount": cursor.rowcount}

    def close(self) -> None:
        self.connection.close()


if __name__ == "__main__":
    store = LibraryStore()
    seeded = store.seed(force="--reset" in __import__("sys").argv)
    print(json.dumps({"seeded": seeded, "path": str(store.db_path)}))
    store.close()
