# OptiData Studio - Python + C++ Edition

## Technical Documentation

**Project:** Book-library B/S demo application (Python + C++ stack)
**Version:** 0.1.0
**Date:** December 2026
**Stack:** Python 3.12 · NiceGUI 4.2 · DuckDB 2.0 · C++17 (MSVC) · ECharts

---

## 1. Executive summary

This edition re-implements the OptiData Studio book-library demo on a **Python + C++** stack. It is a true browser/server (B/S) application: the browser is a thin client, a Python server renders the UI and owns the database, and a native C++ executable performs the compute-heavy work.

Three layers cooperate:

- **Python / NiceGUI** - the web application: layout, theme, views and event handling.
- **DuckDB** - the relational database that runs in the background of the server process, chosen for large-data analytics.
- **C++ core** - a compiled native binary invoked by the server for scheduling optimization and borrower risk scoring.

Every feature of the TypeScript edition is present, plus a dedicated analytical page that exercises SQL window functions and CTEs.

---

## 2. Product overview

| Module | Purpose | Key interactions |
| --- | --- | --- |
| SQL Studio | Ad-hoc SQL against the library database | Edit SQL, load examples, run, inspect results and timing |
| VisualizationOfStatus | Dashboard | Category histogram, rental pie, weekly stock line, most-read bubbles |
| Circulation Analytics | Analytical layer | Monthly circulation with moving average, genre performance, RFM segments, Pareto, overdue aging, inventory turnover |
| Borrow-Return | Circulation desk | Borrower profile, queryable book tree, out-of-stock marking, rental fees, paid gating, returns, fines, reputation meter |
| Digitization Planner | Scheduling | Queue management, scanner capacity, scheduling rule, Gantt chart, utilization |

---

## 3. Architecture

### 3.1 B/S deployment

```
┌──────────────────────────── Browser ────────────────────────────┐
│  Thin client: HTML/JS rendered by NiceGUI                        │
│  (Quasar components + ECharts, updated over WebSocket)           │
└──────────────────────────────┬──────────────────────────────────┘
                               │ HTTP + WebSocket
┌──────────────────────────────┴──────────────────────────────────┐
│  Python server process (NiceGUI -> FastAPI -> uvicorn)          │
│    ├── app.py            views, layout, theme                    │
│    ├── library_db.py     repository over DuckDB                  │
│    ├── analytics.py      analytical SQL                          │
│    └── core_bridge.py    subprocess bridge ──► cpp/core.exe      │
│                                                                  │
│  DuckDB engine (background) ── data/library.duckdb               │
└──────────────────────────────────────────────────────────────────┘
```

The browser never touches the database. The DuckDB file is owned by the server process, which is why the demo is a genuine B/S application rather than a static page.

### 3.2 Why these technologies

- **NiceGUI** keeps the whole UI in Python while serving a modern browser interface. Under the hood it is FastAPI + uvicorn, so the same process could expose a JSON API later.
- **DuckDB** is an analytical, columnar, vectorised engine. It handles joins, window functions and aggregates over large tables efficiently, reads/writes Parquet natively, and runs embedded - no database server to install.
- **C++** demonstrates the "computation on the user side" pattern from the original brief: the two compute-heavy routines live in native code, called through a clean process boundary.

### 3.3 Process boundary

The C++ core is a standalone executable. Python starts it with `subprocess.run`, sends a tab-separated request on stdin and parses tab-separated output from stdout. This keeps the compute isolated (crash- and language-safe) and mirrors how a real sidecar service would be integrated.

---

## 4. Technology stack

| Area | Choice | Version |
| --- | --- | --- |
| Language (server) | Python | 3.12 |
| Web UI framework | NiceGUI | 4.2.0 |
| ASGI stack (under NiceGUI) | FastAPI + uvicorn | bundled |
| Database | DuckDB (Python client) | 2.0.1 |
| Compute core | C++17, MSVC | Visual Studio 2026 |
| Charts | ECharts (via NiceGUI) | bundled |
| Data interchange | stdin/stdout tab protocol, CSV, Parquet-ready | - |

---

## 5. Repository layout

```
python-cpp/
  app.py               NiceGUI application: shell, theme, five views
  library_db.py        DuckDB repository: schema, seed, queries, transactions
  analytics.py         Analytical SQL layer (CTEs, window functions, RFM)
  core_bridge.py       Python <-> C++ protocol bridge
  export_csv.py        Exports the seeded tables to CSV
  requirements.txt     nicegui==4.2.0, duckdb==2.0.1
  run.ps1              Start script
  README.md            Quick start
  cpp/
    core.cpp           Native compute core
    build.ps1          MSVC build script
    core.exe           Compiled binary
  data/
    library.duckdb     Database (created and seeded on first run)
    books.csv          Exported data (30 rows)
    members.csv        Exported data (16 rows)
    loans.csv          Exported data (180 rows)
  docs/
    TECHNICAL_DOCUMENTATION.md
    TECHNICAL_DOCUMENTATION.html
```

---

## 6. Data layer

### 6.1 Schema

```
books
  book_id      INTEGER PK     title        VARCHAR
  author       VARCHAR        genre        VARCHAR
  published    INTEGER        pages        INTEGER
  copies_total INTEGER        publisher    VARCHAR
  isbn         VARCHAR

members
  member_id    INTEGER PK     name         VARCHAR
  email        VARCHAR        joined       DATE
  status       VARCHAR

loans
  loan_id      INTEGER PK     book_id      INTEGER -> books
  member_id    INTEGER -> members
  loan_date    DATE           due_date     DATE
  return_date  DATE (NULL = on loan)
  fine_paid    BOOLEAN
```

Indexes: `loans(book_id)`, `loans(member_id)`, `loans(return_date)` - the access paths used by availability, borrower history and overdue queries.

### 6.2 Seeding process

`LibraryStore.seed()` runs on first startup and is deterministic relative to `current_date`:

1. Clear the three tables inside a transaction.
2. Insert 30 books (with publisher and ISBN-13) and 16 members.
3. Generate 150 historical loans with modular arithmetic, plus 30 active loans (one per book).
4. Adjust the demo borrower (member 1, Ada Lovelace): every returned loan becomes late by 5-16 days and her open loan becomes overdue.

Because three titles have a single copy which is on loan, the Borrow-Return tree always demonstrates the out-of-stock state.

### 6.3 Transactions

Rentals and returns are single statements executed on the shared connection; the seed itself is wrapped in `BEGIN TRANSACTION` / `COMMIT` with rollback on failure.

### 6.4 Scaling to large data sets

- DuckDB is columnar and vectorised; queries stay fast as tables grow into millions of rows.
- Indexes cover the hot access paths; further indexes can be added per workload.
- Bulk data can be imported from Parquet/CSV with `read_parquet` / `read_csv` without loading rows into Python.
- Result tables should be paginated once row counts grow; the repository methods are the single place to add `LIMIT/OFFSET`.
- For multi-user transactional traffic, `LibraryStore` is the seam to swap in PostgreSQL; analytical reads could stay on a DuckDB/Parquet replica.

---

## 7. C++ compute core

### 7.1 Build

`cpp/build.ps1` locates the Visual Studio installation, imports `vcvars64.bat` and compiles:

```
cl /nologo /EHsc /O2 /std:c++17 core.cpp /Fe:core.exe
```

### 7.2 Protocol

```
core schedule <scanners> <pagesPerDay> <rule> <jobCount>
  stdin : jobCount lines of  id<TAB>title<TAB>pages<TAB>priority
  stdout: TASK<TAB>jobId<TAB>title<TAB>scanner<TAB>start<TAB>end<TAB>pages<TAB>priority
          MAKESPAN<TAB>days

core risk <overdueLoans> <lateReturns> <returnedLoans> <avgDaysLate> <fineDue>
  stdout: RISK<TAB>score<TAB>band
```

### 7.3 Scheduling algorithm

Greedy list scheduling:

1. Sort jobs by the selected rule (priority descending, longest pages first, or shortest pages first).
2. For each job, pick the scanner that becomes free earliest.
3. Duration = `max(1, ceil(pages / pagesPerDay))`; the job starts when that scanner is free.
4. Update scanner availability; the makespan is the last end time.

It is O(n log n + n·m) and produces a deterministic, good-quality schedule - a heuristic, not an optimal solver. The interface is deliberately narrow so OR-Tools, Gurobi or Hexaly could replace it later.

### 7.4 Risk scoring

```
risk = min(100,
     min(overdueLoans × 22, 40)
   + lateReturnRatio × 45
   + min(avgDaysLate × 1.5, 15)
   + (unpaidFines > 0 ? 10 : 0))
```

Bands: below 25 excellent (green), below 50 good (yellow), 70 or below watch (orange), above 70 high risk (red).

---

## 8. Application modules and processes

### 8.1 SQL Studio

**Process:** the user edits SQL, optionally loads an example, presses **Run query**; the server executes it on DuckDB and pushes the result table back over the WebSocket.

**Technical:** the server-side `LibraryStore.run_sql` executes any statement, returns column names and rows, and the UI renders them as an HTML table. DDL and DML are allowed - it is a real SQL console.

### 8.2 VisualizationOfStatus

**Process:** opening the page runs five aggregate queries and renders KPI tiles plus four ECharts.

| Chart | Aggregate |
| --- | --- |
| Books by category | `count(*)` per genre |
| Rental frequency | loans joined to books, grouped by genre |
| Stock level by week | 27-week series: books on loan per week; available = copies - on loan |
| Most read books | loans per title; x = pages, y = loans, bubble size = loans |

### 8.3 Circulation Analytics

A dedicated analytical layer (`analytics.py`). Available analyses:

| Analysis | Technique |
| --- | --- |
| Summary KPIs | Scalar subqueries, conditional aggregates |
| Monthly circulation | `date_trunc`, window `avg ... ROWS BETWEEN 2 PRECEDING AND CURRENT ROW` (3-month moving average) |
| Genre performance | Aggregation with `FILTER (WHERE ...)`, join to stock, turnover and late ratio |
| Member segmentation | RFM-style scoring with `ntile(3)` window functions over recency and frequency |
| Demand Pareto | `row_number` plus cumulative `sum(...) OVER (ORDER BY loans DESC ROWS UNBOUNDED PRECEDING)` |
| Overdue aging | `CASE` bucketing over `current_date - due_date` |
| Inventory turnover | Per-title copy utilisation with `LEFT JOIN` |

**Process:** each analysis is a plain function returning rows; the page renders charts and tables from them. New analyses are registered in the `ANALYSES` list.

### 8.4 Borrow-Return

**Borrowing process**

1. Select the borrower; the profile card loads identity and statistics.
2. Query the tree by title/author, category, publisher, publication year or ISBN.
3. Titles are grouped by genre in collapsible sections; **out-of-stock titles are greyed out, labelled red and cannot be selected**.
4. Tick the titles for the final selection; the checkout panel lists them with per-book fees.
5. Choose the borrow length (due date preview), the payment method and mark the fee **paid**; only then can the books be rented.
6. The server inserts the loans; the tree, loans and totals refresh.

**Returning process**

1. Active loans show due date, overdue status, days borrowed, fine and paid state.
2. The Return dialog shows the loan summary, the computed fine ($0.25 per day) and a fine-paid switch.
3. Confirming sets `return_date` and the paid status.
4. Recent returns can be marked paid later.

**Reputation meter:** a vertical green-yellow-orange-red gauge per borrower, computed by the C++ core (see 7.4).

### 8.5 Digitization Planner

**Process**

1. Configure scanner count, pages per scanner per day and the scheduling rule.
2. Add or remove titles in the queue.
3. The C++ scheduler is invoked on every change; the UI renders KPIs, a Gantt chart per scanner and utilization bars.

---

## 9. UI and theme

- OpenCode-black dark theme: `#0a0a0a` background, `#0f0f0f` panels, `#262626` borders, off-white text, mono accents.
- Layout: top brand bar, collapsible left navigation grouped as Data, Analytics, Circulation and Operations, and a content area rebuilt per view.
- Custom CSS (in `app.py`) styles panels, tables, the tree, badges, the reputation gauge and the Gantt.

---

## 10. Build and run

**Prerequisites:** Python 3.12 with a virtual environment, Node is not needed.

```powershell
# 1. Python dependencies
pip install -r requirements.txt

# 2. Build the C++ core (once)
powershell -ExecutionPolicy Bypass -File cpp\build.ps1

# 3. Start the app
.\run.ps1
```

Open http://localhost:8080

The database is created and seeded on first run. Delete `data/library.duckdb` to reset it.

---

## 11. Verification

The delivered build was verified against the running application:

- C++ core compiled with MSVC and was tested standalone (schedule + risk).
- DuckDB repository: 30 books, 16 members, 180 loans; borrower profile matches expectations (9/9 late returns, 9.0 average days late, $19.75 fines).
- All six analyses returned rows over CTEs and window functions.
- Browser smoke tests: SQL query returned 30 rows; the dashboard drew 4 chart canvases; analytics rendered 3 charts and 3 tables; the Borrow-Return tree showed 30 titles with 3 greyed/red out-of-stock rows and the reputation meter at 91/100 "High risk" (red); the planner rendered 10 Gantt bars across 3 scanner lanes with a 9-day makespan computed in C++.

---

## 12. Limitations

- DuckDB allows one read-write process; tools cannot open the database file while the server runs (use the app's SQL Studio or stop the server first).
- The database is a local file - no authentication or multi-user access control.
- The scheduler is a heuristic, not an exact optimizer.
- ECharts tooltip functions are limited in the Python port (per-point sizes are pre-computed instead).

---

## 13. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `ModuleNotFoundError: nicegui` | Dependencies missing | `pip install -r requirements.txt` |
| `C++ core not built` | `core.exe` missing | `powershell -ExecutionPolicy Bypass -File cpp\build.ps1` |
| `Cannot open file ... library.duckdb` | Another process holds the DB | Stop the running server first |
| Port 8080 in use | Another app | Change the port in `ui.run(port=...)` |
| Page renders without data | Seed failed | Delete `data/library.duckdb` and restart |

---

## 14. Glossary

- **B/S architecture** - browser/server application model.
- **NiceGUI** - Python framework that renders browser UIs over FastAPI/WebSocket.
- **DuckDB** - embedded columnar analytical database.
- **RFM** - Recency, Frequency, Monetary segmentation technique.
- **Pareto analysis** - identifying the few items responsible for most of an effect.
- **Makespan** - total duration of a schedule from start to the last completion.
- **Sidecar** - a local companion process (here, the C++ core) invoked by the server.
