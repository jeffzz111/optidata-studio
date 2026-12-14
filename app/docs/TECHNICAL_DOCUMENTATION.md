# OptiData Studio

## Technical Documentation

**Project:** Book-library B/S demo application
**Version:** 0.1.0
**Date:** December 2026
**Stack:** React 19 · TypeScript · Vite · Tailwind CSS · shadcn/ui · DuckDB-WASM · ECharts · CodeMirror

---

## 1. Executive summary

OptiData Studio is a browser-based (B/S architecture) demonstration application built around a book-library domain. It shows how a modern single-page application can perform real SQL analytics, data visualization, transactional circulation workflows and scheduling optimization **entirely on the client** - no application server is required.

The application runs a full analytical database engine (DuckDB compiled to WebAssembly) inside a browser Web Worker, seeds it with a realistic library dataset, and exposes four functional modules through a resizable sidebar:

- **SQL Studio** - a SQL workbench with an editor, schema browser, example queries and result grid.
- **VisualizationOfStatus** - an analytics dashboard with four chart types driven by live SQL aggregates.
- **Borrow-Return** - a circulation desk for renting and returning books, with borrower profiles, a queryable book tree, rental fees and fine payment status.
- **Digitization Planner** - a scheduling optimizer for book digitization with a Gantt chart and scanner utilization.

---

## 2. Product overview

| Module | Route | Purpose | Key interactions |
| --- | --- | --- | --- |
| SQL Studio | `/` | Ad-hoc SQL against the library database | Edit SQL, load examples, run, inspect result grid with timing |
| VisualizationOfStatus | `/visualization` | Analytics dashboard | Four live charts: category histogram, rental pie, weekly stock line, most-read bubbles |
| Borrow-Return | `/borrow-return` | Circulation transactions | Select borrower, filter book tree, select titles, set borrow length, collect payment, rent, return, mark fines paid |
| Digitization Planner | `/planner` | Scheduling optimization | Configure scanners and speed, manage the job queue, choose a scheduling rule, inspect the Gantt and utilization |

---

## 3. Architecture

### 3.1 Architectural style

The application follows the **B/S (Browser/Server)** pattern in its deployment form - users access it through a browser - while the "server" role is fulfilled by the browser runtime itself:

- The **presentation layer** is a React SPA.
- The **compute layer** is DuckDB-WASM running in a dedicated Web Worker, plus TypeScript logic for the optimizer and UI state.
- The **data layer** is an in-memory DuckDB database seeded on page load.

```
┌──────────────────────────── Browser ────────────────────────────┐
│                                                                  │
│  React SPA (main thread)                                        │
│    ├── Pages / components (shadcn/ui + Tailwind)                │
│    ├── ECharts visualizations                                   │
│    ├── CodeMirror SQL editor                                     │
│    └── Optimizer logic (TypeScript)                              │
│              │  postMessage / Arrow results                     │
│              ▼                                                  │
│  Web Worker: DuckDB-WASM engine                                 │
│    └── In-memory database (books, members, loans)                │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

### 3.2 Why this architecture

- **Zero infrastructure** - the demo runs from a static dev server or any static file host.
- **Real SQL** - DuckDB-WASM is the actual analytical engine, not a mock, so queries, joins, window functions and aggregates behave exactly as they would server-side.
- **UI isolation** - heavy wasm work runs in the worker; the interface stays responsive.
- **Portability** - all computation is local to the user's machine, which is the "user-side computation" pattern this demo explores.

### 3.3 Runtime layers

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Routing / shell | react-router 7 | Four routes inside a resizable sidebar layout |
| UI components | shadcn/ui (Radix primitives) + Tailwind CSS | Accessible components, dark theme |
| Charts | Apache ECharts 6 (tree-shaken core) | Histogram, pie, line, bubble plots |
| SQL editor | CodeMirror 6 via @uiw/react-codemirror + @codemirror/lang-sql | Editing with SQL syntax highlighting |
| Query engine | DuckDB-WASM 1.32.0 | SQL execution, aggregation, transactions |
| Data transfer | Apache Arrow | Worker-to-main-thread result tables |
| Layout | react-resizable-panels | Draggable sidebar width |
| Icons / fonts | lucide-react, @fontsource | Visual language (IBM Plex Sans, JetBrains Mono) |

---

## 4. Technology stack

| Area | Choice | Version |
| --- | --- | --- |
| Language | TypeScript | 5.9 |
| UI runtime | React / React DOM | 19.2 |
| Build tool | Vite | 7.x |
| Styling | Tailwind CSS + tailwindcss-animate | 3.4 |
| Component system | shadcn/ui (new-york) on Radix UI | - |
| Database | @duckdb/duckdb-wasm | 1.32.0 (pinned) |
| Charts | echarts | 6.1 |
| Editor | @uiw/react-codemirror + @codemirror/lang-sql | 4.25 / 6.10 |
| Routing | react-router | 7.6 |
| Panels | react-resizable-panels | 4.2 |
| Icons | lucide-react | 0.562 |
| Fonts | @fontsource/ibm-plex-sans, @fontsource/jetbrains-mono | 5.x |

**Runtime requirement:** Node.js 20.19+ (or 22.12+) for Vite 7 tooling.

---

## 5. Data layer

### 5.1 DuckDB boot sequence

`src/lib/duckdb.ts` implements a lazy singleton:

1. `selectBundle(BUNDLES)` picks the best wasm build for the browser (EH - exception handling - when supported, otherwise MVP).
2. The bundle's worker script is loaded through `new Worker(...)`; worker and wasm URLs are resolved against the page URL first so they also work with a relative `base`.
3. `AsyncDuckDB.instantiate(mainModule, pthreadWorker)` boots the engine.
4. A connection executes the seed script **statement by statement** (the seed is split on `;` - safe because no literal contains a semicolon).
5. The initialized `AsyncDuckDB` instance is cached in a module-level promise, so React StrictMode double-effects cannot boot the engine twice.

### 5.2 Schema

```
books
  book_id       INTEGER  PK
  title         VARCHAR
  author        VARCHAR
  genre         VARCHAR
  published     INTEGER
  pages         INTEGER
  copies_total  INTEGER
  publisher     VARCHAR
  isbn          VARCHAR

members
  member_id     INTEGER  PK
  name          VARCHAR
  email         VARCHAR
  joined        DATE
  status        VARCHAR

loans
  loan_id       INTEGER  PK
  book_id       INTEGER  -> books.book_id
  member_id     INTEGER  -> members.member_id
  loan_date     DATE
  due_date      DATE
  return_date   DATE     NULL = still on loan
  fine_paid     BOOLEAN
```

### 5.3 Seed data

The seed script (`src/lib/seed.ts`) is deterministic and anchored to `current_date`, so the demo always looks current:

- **30 books** across 11 genres with publisher, publication year and valid ISBN-13 check digits. Three titles (`War and Peace`, `The Name of the Wind`, `The Mythical Man-Month`) have a single copy, which is permanently on loan - they demonstrate the "out of stock" state.
- **16 members** with join dates and statuses.
- **150 historical loans** generated with modular arithmetic over `range(1, 151)`, all returned.
- **30 active loans** - one per book - with `return_date IS NULL`.
- **Demo borrower profile:** member 1 (Ada Lovelace) is deliberately made chronically late (all returns late by 5-16 days, active loan overdue) to demonstrate the reputation meter.

All generated values derive from row numbers, so every page load produces identical data (relative to today's date).

### 5.4 Query pipeline

Every query goes through `runQuery(database, sql)`:

1. Open a connection (`database.connect()`).
2. Execute and measure elapsed time with `performance.now()`.
3. Read the Arrow result table: column names from `table.schema.fields`.
4. Convert each row to a plain array of values through `normalizeValue`:
   - `BIGINT` becomes a JS number when safe, otherwise a string.
   - Arrow DATE values arrive as **epoch milliseconds** and are formatted as `YYYY-MM-DD`.
   - TIMESTAMP bigints (microseconds) are formatted as `YYYY-MM-DD HH:mm:ss`.
5. Close the connection in `finally`.

`rowsAsObjects` maps column names to object keys for typed query results.

> **Implementation note:** Arrow is already returning DATE columns as milliseconds; a conversion that treats the value as days produces an Invalid Date. Similarly DuckDB returns `DECIMAL` for money arithmetic, so fine expressions are cast to `DOUBLE` in SQL before reaching the UI.

### 5.5 Data dictionary (exported CSVs)

The `data/` folder contains exports of the seeded database: `books.csv` (30 rows), `members.csv` (16 rows), `loans.csv` (180 rows). They can be re-imported with `INSERT INTO table SELECT * FROM read_csv('...')`.

---

## 6. Application modules

### 6.1 SQL Studio (`src/pages/SqlStudio.tsx`)

**Process**

1. On mount the page requests the database singleton; status shows *Starting / ready / failed*.
2. The editor preloads the first example query.
3. The user edits SQL, picks an example from the right-hand list, or reads the schema browser.
4. **Run query** executes the statement and renders either the result grid (columns, rows, row count, elapsed ms) or the error message.

**Technical**

- CodeMirror with the SQL language extension, dark theme.
- Full Arrow result set is kept in React state; the grid is scrollable with sticky headers.
- DDL/DML statements are allowed - the workbench is a real SQL console.

### 6.2 VisualizationOfStatus (`src/pages/StatusVisualization.tsx`)

**Process**

1. On mount the page boots DuckDB and runs five aggregate queries.
2. Each result becomes an ECharts option object (memoized).
3. Charts render inside cards with KPI tiles above.

**Queries**

| Chart | Aggregate |
| --- | --- |
| Books by category (histogram) | `count(*)` grouped by `genre` |
| Rental frequency (pie) | loans joined to books, grouped by `genre` |
| Stock level by week (line) | 27-week series; per week, on-loan = loans overlapping the week; available = total copies - on-loan (clamped at 0) |
| Most read books (bubble) | loans grouped by title; x = pages, y = loans, bubble size = loans |

**Technical notes**

- ECharts is imported module-by-module (`echarts/core` + only the four chart types and needed components) to limit bundle size.
- `EChart` (`src/components/EChart.tsx`) wraps `echarts.init`, applies options with `setOption(option, true)`, and resizes with a `ResizeObserver`.

### 6.3 Borrow-Return (`src/pages/BorrowReturn.tsx`, `src/lib/circulation.ts`)

This is the transactional module.

**Process - borrowing**

1. The librarian selects a borrower in the header; the profile card shows identity, membership status and live statistics (active loans, overdue, total loans, fines due).
2. The **Requested books** tree lists the catalogue grouped by category. It can be queried by **book name/author, category, publisher, publication year range or ISBN**.
3. Each row shows author, publisher, year, ISBN, availability and rental fee. Titles that are fully rented are **greyed out, labelled red "Out of stock"** and cannot be selected.
4. Selecting titles builds the **final selection** in the checkout card. Each entry can be removed.
5. The librarian sets the **borrow length** (1-90 days, due date previewed), the **payment method**, and confirms the **rental fee is paid** with the Paid switch.
6. **Rent** stays disabled until at least one book is selected and payment is confirmed. On success the loans are inserted, the confirmation message appears, and the tree/loans/fees refresh.

**Process - returning**

1. **Active loans** lists every open loan with due date, on-time/overdue badge, days borrowed, current fine and paid status.
2. **Return** opens a dialog with loan dates, days borrowed/overdue, the outstanding fine ($0.25 per day) and a fine-paid switch.
3. Confirmation sets `return_date = current_date` and stores the payment status.
4. **Recent returns** shows the last six returned loans with paid/unpaid badges; unpaid fines can be marked paid.

**Reputation meter**

A vertical green-yellow-orange-red bar on the right scores each borrower's risk (0-100, higher is worse):

```
risk = min(100,
     min(overdueLoans × 22, 40)
   + lateReturnRatio × 45
   + min(avgDaysLate × 1.5, 15)
   + (unpaidFines > 0 ? 10 : 0))
```

| Score | Band | Color |
| --- | --- | --- |
| < 25 | Excellent standing | Green |
| < 50 | Good standing | Yellow |
| <= 70 | Watch list | Orange |
| > 70 | High risk | Red |

The demo borrower scores 91/100 (High risk, red) because every returned loan was late, one loan is overdue and fines are unpaid.

**Write operations**

```sql
INSERT INTO loans (loan_id, book_id, member_id, loan_date, due_date, return_date, fine_paid)
SELECT (SELECT COALESCE(max(loan_id), 0) FROM loans) + row_number() OVER (ORDER BY b.book_id),
       b.book_id, :member, current_date, current_date + :days, NULL, FALSE
FROM books b WHERE b.book_id IN (:ids);

UPDATE loans SET return_date = current_date, fine_paid = :paid WHERE loan_id = :loan;

UPDATE loans SET fine_paid = TRUE WHERE loan_id = :loan;
```

All interpolated values are numeric IDs validated in TypeScript.

**Rental fee policy:** `max(1, ceil(pages / 100)) × $0.50` per book (e.g., 352 pages = $2.00).

### 6.4 Digitization Planner (`src/pages/DigitizationPlanner.tsx`, `src/lib/optimizer.ts`)

**Process**

1. The queue starts with ten books (title, pages, priority). Titles can be added or removed.
2. Scanner capacity is configured by scanner count (1-5) and pages per scanner per day.
3. A scheduling rule is selected: priority first, longest jobs first, or shortest jobs first.
4. The schedule recomputes instantly: KPI tiles (titles, total pages, makespan, average utilization), Gantt chart per scanner, and utilization bars.

**Algorithm - greedy list scheduling**

```
order jobs by rule
availability[scanner] = 0 for all scanners
for each job in order:
    scanner = argmin(availability)
    start   = availability[scanner]
    duration = max(1, ceil(job.pages / scanner.pagesPerDay))
    end     = start + duration
    schedule task; availability[scanner] = end
makespan = max(end)
utilization[scanner] = busyDays / makespan
```

The Gantt bars are colored by priority (low blue, medium amber, high red), scaled to the makespan, with a day axis and legend.

---

## 7. UI system

- **Theme:** forced dark "OpenCode black" - near-black background (`#0a0a0a`), neutral gray borders, off-white accents, defined as HSL custom properties in `src/index.css` and consumed by the Tailwind theme.
- **Layout:** `AppShell` renders a resizable left sidebar (react-resizable-panels, 250px default, 180-380px range) with a collapsible navigation tree:
  - Data: SQL Studio, VisualizationOfStatus
  - Circulation: Borrow-Return
  - Operations: Digitization Planner
- Below 768px the layout stacks vertically.
- **Branding:** a hand-drawn SVG library facade (`src/components/LibraryLogo.tsx`) in the sidebar header.
- **Typography:** IBM Plex Sans (UI) and JetBrains Mono (code/numbers), loaded Latin-only from @fontsource.

---

## 8. Project structure

```
app/
  index.html                  SPA entry point (dark theme root)
  package.json                Scripts and dependencies
  vite.config.ts              Vite config: @ alias, dev port 3000, DuckDB excluded from dep pre-bundling
  tailwind.config.js          Theme tokens, fonts, animations
  tsconfig*.json              Strict TypeScript project references
  components.json             shadcn/ui configuration
  eslint.config.js            ESLint flat config
  README.md                   Project quick start
  RUN_DEMO.md                 Step-by-step run instructions
  docs/
    TECHNICAL_DOCUMENTATION.md    This document
    TECHNICAL_DOCUMENTATION.html  Styled, printable version
  data/
    books.csv, members.csv, loans.csv   Exported demo dataset
  src/
    main.tsx                  Entry point: fonts, router, root render
    App.tsx                   Route table
    index.css                 Tailwind + theme variables
    components/
      AppShell.tsx            Resizable sidebar tree layout
      LibraryLogo.tsx         SVG library logo
      EChart.tsx              ECharts wrapper
      GanttChart.tsx          Schedule timeline
      ui/                     shadcn/ui component library (53 components)
    hooks/use-mobile.ts       Responsive breakpoint hook
    lib/
      duckdb.ts               Engine boot, seeding, query + normalization helpers
      seed.ts                 Schema, seed SQL, example queries
      analytics.ts            Dashboard aggregate queries
      circulation.ts          Borrow/return queries, mutations, reputation scoring
      optimizer.ts            Digitization scheduling model
      utils.ts                cn() class helper
    pages/
      SqlStudio.tsx
      StatusVisualization.tsx
      BorrowReturn.tsx
      DigitizationPlanner.tsx
```

---

## 9. Build and run

**Prerequisites:** Node.js 20.19+ / 22.12+ with npm.

```bash
npm install        # once (node_modules already exists in the delivered folder)
npm run dev        # Vite dev server on http://localhost:3000
npm run build      # tsc -b type check + production bundle into dist/
npm run lint       # ESLint
npm run preview    # serve the production build
```

On Windows, if PowerShell blocks `npm.ps1`, call `npm.cmd` directly.

---

## 10. Verification and quality gates

The delivered build was verified as follows:

- `tsc -b` - zero type errors (strict mode, `noUnusedLocals`, `verbatimModuleSyntax`, `erasableSyntaxOnly`).
- `vite build` - production bundle builds successfully.
- ESLint on application code - clean. (The generated shadcn/ui files carry upstream lint warnings.)
- Browser smoke tests - every page rendered, SQL executed (30 rows in ~33 ms), all four charts drew canvases, borrow raised active loans and return resolved an overdue loan with its fine, the reputation meter showed 91/100 red for the demo borrower, and out-of-stock tree rows were greyed out with red labels.

---

## 11. Extension points

- **Persistent storage:** DuckDB can persist to OPFS (`duckdb-opfs`), which would keep library transactions between reloads.
- **Real optimizer:** replace `scheduleJobs` with an OR-Tools / Gurobi / Hexaly backend behind the same interface. The original architecture brief describes a local Python sidecar for licensed solvers.
- **Large datasets:** register Parquet/CSV files into DuckDB and query them directly.
- **Additional members/books:** extend the seed SQL; every module reads the same tables.
- **Auth / multi-user:** add a thin API + PostgreSQL, keeping heavy analytics in the browser.

---

## 12. Limitations and known issues

- The database is **in-memory**: transactions reset on page reload (seed data is regenerated).
- The dataset is synthetic and small by design.
- The planner is a heuristic, not an optimal solver.
- DuckDB-WASM is a large engine (~34 MB wasm); the first load of a page takes a few seconds while it boots.
- No backend or authentication exists - this is a demonstration.

---

## 13. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `npm` not recognized | Node.js missing or not on PATH | Install Node.js LTS, reopen the terminal |
| `npm.ps1 cannot be loaded` | PowerShell execution policy | Use `npm.cmd` instead of `npm` |
| Page stuck on "Loading..." | DuckDB engine still downloading/booting | Wait for the wasm to load once; check the console |
| `RuntimeError: null function` | Incompatible DuckDB-WASM build | Ensure @duckdb/duckdb-wasm is 1.32.0 |
| `Invalid time value` in results | DATE normalization wrong | Arrow DATE values are epoch milliseconds |
| Charts empty | Aggregates returned no rows | Verify the database seeded (SQL Studio: `SELECT count(*) FROM books`) |

---

## 14. Glossary

- **B/S architecture** - browser/server application model.
- **DuckDB-WASM** - the DuckDB analytical database compiled to WebAssembly and run in the browser.
- **Arrow** - columnar in-memory data format used to transfer query results from the worker.
- **SSVCRM** - not used in this demo (a term from the separate Simio supply-chain work).
- **Makespan** - total elapsed days from schedule start to the last job's completion.
- **OTIF** - On Time In Full; a supply-chain delivery metric.
