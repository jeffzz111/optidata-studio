# OptiData Studio - C# / Blazor Edition

## Technical Documentation

**Project:** Book-library B/S demo application (C# + Blazor stack)
**Version:** 0.1.0
**Date:** December 2026
**Stack:** .NET 10 · Blazor Server · DuckDB.NET · ECharts · C#

---

## 1. Executive summary

This edition implements the OptiData Studio book-library demo as a **Blazor Server** web application on **.NET 10**. It is a true browser/server (B/S) app: the browser renders the UI over a SignalR circuit, the ASP.NET Core process owns the database and executes all queries and computation, and a DuckDB database file runs in the background of the server.

Layers:

- **Blazor Server** - Razor components rendered on the server, interactivity over a persistent SignalR connection.
- **DuckDB** - the relational engine behind the server, chosen for analytical workloads and large data sets.
- **C# services** - data access, analytics, machine learning, scheduling and scoring.
- **ECharts** - browser charting through JavaScript interop.

---

## 2. Product overview

| Module | Route | Purpose |
| --- | --- | --- |
| SQL Studio | / | Ad-hoc SQL with example queries, schema browser, timing |
| VisualizationOfStatus | /visualization | Four dashboard charts |
| Circulation Analytics | /analytics | Six SQL analyses plus three ML insights |
| Borrow-Return | /borrow-return | Borrower profile, book tree, checkout, returns, fines, reputation |
| Digitization Planner | /planner | Queue + scanner capacity, Gantt chart, utilization |

---

## 3. Architecture

### 3.1 B/S pattern with server-side compute

```
┌──────────────────────────── Browser ────────────────────────────┐
│  Blazor client (Razor components over a SignalR circuit)        │
│  ECharts charts via JS interop                                   │
└──────────────────────────────┬──────────────────────────────────┘
                               │ WebSocket / HTTP
┌──────────────────────────────┴──────────────────────────────────┐
│  ASP.NET Core process (.NET 10)                                  │
│    ├── Razor component tree / circuit state                      │
│    ├── LibraryStore      →  DuckDB engine ── data/library.duckdb │
│    ├── AnalyticsService  →  SQL analytics                        │
│    ├── ComputeService    →  scheduler, risk, fees                │
│    └── MlService         →  k-means, regression, anomalies       │
└──────────────────────────────────────────────────────────────────┘
```

The browser never talks to the database directly. Blazor keeps per-user component state on the server, and event handlers (button clicks, bindings) round-trip over the circuit.

### 3.2 Why Blazor Server

- The database and compute stay on the server, matching the B/S requirement.
- One language (C#) across UI, services and data access.
- No separate API layer is required for the demo; the circuit is the transport.
- The same services could later be exposed as a minimal API for other clients.

### 3.3 Why DuckDB

- Embedded, zero-administration, analytical and vectorised.
- Columnar storage suits reporting queries over large tables.
- Reads and writes Parquet for bulk data exchange.
- Single-writer design is acceptable for a demo server; PostgreSQL is the swap-in for multi-writer workloads.

---

## 4. Technology stack

| Area | Choice | Version |
| --- | --- | --- |
| Runtime | .NET | 10.0 |
| Web framework | ASP.NET Core Blazor Server | 10.0 |
| Database client | DuckDB.NET.Data.Full | 2.0.1 |
| Charts | ECharts (JS interop) + ScottPlot (C#, MIT) | bundled / 5.x |
| UI theme | Custom CSS (OpenCode black) | - |
| Fonts | IBM Plex Sans, JetBrains Mono | bundled |

---

## 5. Data layer

### 5.1 Schema

```
books   book_id PK · title · author · genre · published · pages · copies_total · publisher · isbn
members member_id PK · name · email · joined DATE · status
loans   loan_id PK · book_id FK · member_id FK · loan_date DATE · due_date DATE
        return_date DATE (NULL = on loan) · fine_paid BOOLEAN
```

Indexes cover `loans(book_id)`, `loans(member_id)` and `loans(return_date)` - the access paths of availability, borrower history and overdue queries.

### 5.2 Seeding

`LibraryStore` seeds the database on first start (inside the C# process, no external data files):

1. 30 books and 16 members from strongly typed seed tuples.
2. 150 historical loans generated with modular arithmetic relative to `current_date`, plus one active loan per book.
3. The demo borrower (member 1) is made chronically late.

The database file lives at `data/library.duckdb` and persists between runs; delete it to reset.

### 5.3 Access and concurrency

- Registered as a singleton; a private lock serialises access because a DuckDB connection is not thread-safe and Blazor circuits are concurrent.
- Results stream through `DbDataReader`; rows are materialised into dictionaries for the components.
- Mutations (`Rent`, `ReturnLoan`, `MarkFinePaid`) run as single SQL statements.

### 5.4 Large data set capabilities

- DuckDB executes vectorised, columnar plans - the same SQL scales to millions of rows.
- `read_csv_auto` / `read_parquet` can bulk-load large files without loading them into .NET memory.
- `COPY ... TO ... (FORMAT parquet)` exports results for downstream tools (verified: 1M rows exported and read back).
- Streaming readers keep memory bounded; result tables can be paginated with `LIMIT/OFFSET`.
- For heavier concurrency, the `LibraryStore` class is the seam to a PostgreSQL implementation, and analytics can move to a read-only DuckDB replica or Parquet files.

---

## 6. Services

### 6.1 ComputeService (scheduling, risk, fees)

Greedy list scheduling:

1. Order jobs by the selected rule (priority, longest or shortest first).
2. Assign each job to the scanner that frees up first.
3. Duration = `ceil(pages / pagesPerDay)` days; update availability.
4. Makespan = last end day; utilization = busy days / makespan.

Risk score (0-100, higher = worse):

```
min(100, min(overdue × 22, 40) + lateRatio × 45 + min(avgDaysLate × 1.5, 15) + (fines > 0 ? 10 : 0))
```

Bands: below 25 excellent (green), below 50 good (yellow), up to 70 watch (orange), above 70 high risk (red).

Rental fee: `max(1, ceil(pages / 100)) × $0.50`.

### 6.2 AnalyticsService (SQL analytics)

Runs over DuckDB with CTEs, window functions and conditional aggregates:

| Analysis | Technique |
| --- | --- |
| Summary KPIs | Scalar subqueries and aggregates |
| Monthly circulation | `date_trunc` plus a 3-row moving `avg` window |
| Genre performance | `FILTER` aggregates, turnover and late ratio |
| Member segmentation | RFM with `ntile(3)` window functions |
| Demand Pareto | `row_number` plus cumulative `sum` window |
| Overdue aging | `CASE` bucketing over `current_date - due_date` |
| Inventory turnover | `LEFT JOIN` copy utilisation |

### 6.3 ChartService (ScottPlot rendering)

Server-side SVG chart rendering with ScottPlot (MIT): genre histogram, rental pie, weekly stock lines, most-read bubble scatter and the Gantt. Each method returns an SVG string made responsive by injecting a `viewBox` and replacing the fixed width/height with `width:100%;height:auto`. No JavaScript interop is involved.

### 6.4 MlService (machine learning)

All implemented in C# without external ML dependencies:

- **k-means clustering** of borrowers over frequency, recency, late ratio and fines. Features are min-max normalised; centroids are seeded deterministically (each next centroid is the farthest point from the previous ones), then Lloyd iterations run until assignments stabilise. Clusters are labelled by centroid activity (Champions / Regulars / At risk).
- **Ordinary least squares regression** on monthly loan volume: slope, intercept, R² and a three-month forecast.
- **z-score anomaly detection**: months more than 1.5 standard deviations from the mean loan volume.

The records (`KMeansResult`, `RegressionResult`, `AnomalyPoint`) are the interface: ML.NET or a Python model service could replace the implementation behind them.

---

## 7. Application modules and processes

### 7.1 SQL Studio (`SqlStudio.razor`)

**Process:** edit SQL → Run → server executes on DuckDB → result table and timing render.
**Technical:** `RunSql` returns positional columns and rows, preserving duplicate column names; errors render in place.

### 7.2 VisualizationOfStatus (`Visualization.razor`)

**Process:** page load → aggregate queries → chart options built in C# → rendered after the first render.
**Technical:** a chart-engine selector switches between:
- **ECharts** (default): `charts.render(id, option)` initialises or reuses an ECharts instance and applies the option with `setOption(option, true)`.
- **ScottPlot** (pure C#): `ChartService` renders the same data to SVG on the server; the component embeds it with `MarkupString`. The SVG keeps its `viewBox`, so it scales responsively without JS.

Both engines are kept side by side for review.

### 7.3 Circulation Analytics (`CirculationAnalytics.razor`)

**Process:** load all analyses and ML results → KPI tiles, three analytical charts, three SQL tables and the ML section (cluster table, forecast chart with R², anomaly table).
**Technical:** forecasts extend the month labels by three future months computed with `DateTime.AddMonths`; the trend series is the regression line evaluated over the extended range.

### 7.4 Borrow-Return (`BorrowReturn.razor`)

**Borrowing process**

1. Pick the borrower → profile and statistics load.
2. Query the tree by title, category, publisher, year or ISBN.
3. Out-of-stock titles are greyed out, labelled red and cannot be selected.
4. Tick titles → checkout list with per-book fees.
5. Set borrow length (due date preview), payment method and mark the fee paid.
6. Rent → INSERT of loans → all panels reload.

**Returning process**

1. Active loans show due date, overdue days, borrowed days, fine and paid state.
2. Return opens a dialog with the fine and a paid switch.
3. Confirm → `return_date = current_date`, paid flag stored.
4. Recent returns can be marked paid afterwards.

**Reputation meter:** vertical green-yellow-orange-red gauge with a marker at the C#-computed risk score.

### 7.5 Digitization Planner (`DigitizationPlanner.razor`)

**Process:** three-column layout - settings and add-book on the left, the Gantt in the middle, the queue on the right. Every change recomputes the schedule and re-renders the chart.

**Technical:** the Gantt can render with either engine (selector in the panel header). The ECharts version is a `custom` series - its renderer function must be JavaScript, so it lives in `wwwroot/js/charts.js` (`charts.renderGantt`) while the data comes from C#. The ScottPlot version (`ChartService.GanttSvg`) draws one thick line per task over lane backgrounds and returns a responsive SVG - no JavaScript at all.

---

## 8. UI and theme

- OpenCode-black palette: `#0a0a0a` background, `#0f0f0f` panels, `#262626` borders, off-white text.
- Single-page shell with a left navigation tree (Data, Analytics, Circulation, Operations) and routed content.
- Responsive: below 760 px the sidebar becomes a top bar; the planner grid stacks below 1280 px.
- IBM Plex Sans for text, JetBrains Mono for code and numbers.

---

## 9. Build and run

```powershell
cd csharp-blazor
dotnet restore
dotnet run
```

Open http://localhost:8081

```powershell
dotnet build     # compile
dotnet publish   # production output
```

---

## 10. Verification

- `dotnet build` - succeeded with 0 errors.
- Browser smoke tests against the running app:
  - SQL Studio returned 30 rows with correctly formatted dates.
  - Visualization rendered 4 chart canvases.
  - Analytics rendered 4 chart canvases, 5 tables, k-means segments, R² = 0.393 and a +0.8 loans/month slope.
  - Borrow-Return showed 30 tree rows, 3 red/greyed out-of-stock titles and a 91/100 high-risk reputation.
  - Planner rendered the ECharts Gantt canvas, a 9-day makespan with 3 scanners and the three-column layout.
  - The ScottPlot option was verified on the same pages: 4 responsive SVGs on the dashboard and the Gantt SVG on the planner, switchable back to ECharts without losing either view.

---

## 11. Limitations

- Blazor Server requires a persistent connection; the demo is intended for local use.
- DuckDB is single-writer: only one process can open the database file read-write.
- The scheduler is a heuristic, not an optimal solver.
- The ECharts tooltip/Gantt renderers live in JavaScript because ECharts options may contain functions.

---

## 12. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Unable to cast Int128 to IConvertible` | DuckDB HUGEINT counts | Handled by `Fmt.Int`/`Fmt.Double` |
| `Cannot open file library.duckdb` | Another process holds the DB | Stop the other process |
| Port 8081 in use | Another app | Change the URL in Properties/launchSettings.json |
| Charts blank | Circuit not connected yet | Wait for the WebSocket connection |
| App won't build | Running app locks the exe | Stop the app before `dotnet build` |

---

## 13. Glossary

- **B/S architecture** - browser/server application model.
- **Blazor Server** - Razor components executed on the server, UI updated over SignalR.
- **Circuit** - the per-user server-side session in Blazor Server.
- **DuckDB** - embedded columnar analytical database.
- **RFM** - Recency, Frequency, Monetary segmentation.
- **k-means** - centroid-based clustering algorithm.
- **R²** - coefficient of determination for a regression fit.
- **Makespan** - total duration of a schedule from start to last completion.
