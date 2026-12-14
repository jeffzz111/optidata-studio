# OptiData Studio - Java Edition

## Technical Documentation

**Project:** Book-library B/S demo application (Java + Spring Boot stack)
**Version:** 0.1.0
**Date:** December 2026
**Stack:** Java 21 · Spring Boot 3 · Thymeleaf · DuckDB JDBC · ECharts · JFreeChart

---

## 1. Executive summary

This edition implements the OptiData Studio book-library demo on the most popular Java web stack: **Spring Boot** with server-side rendering through **Thymeleaf**. It follows the browser/server (B/S) model: the browser is a thin client, and the Java server owns the database, the analytics, the compute and the page rendering.

- **Spring Boot / Spring MVC** - web layer, routing and rendering.
- **DuckDB (JDBC)** - the columnar analytical database running in the server's background.
- **ECharts + JFreeChart** - the two visualization engines available side by side.
- **Java 21** - services for analytics, scheduling, risk scoring and machine learning.

---

## 2. Product overview

| Module | Route | Purpose |
| --- | --- | --- |
| SQL Studio | / | Ad-hoc SQL with examples, schema and result grid |
| VisualizationOfStatus | /visualization | Four dashboard charts, ECharts or JFreeChart |
| Circulation Analytics | /analytics | Six SQL analyses plus three ML insights |
| Borrow-Return | /borrow-return | Tree, fees, paid gating, returns, fines, reputation |
| Digitization Planner | /planner | Queue, settings, Gantt and utilization |

---

## 3. Architecture

```
┌──────────────────────────── Browser ────────────────────────────┐
│  HTML pages rendered by Thymeleaf, hydrated by small JS         │
│  ECharts charts / JFreeChart PNG images                          │
└──────────────────────────────┬──────────────────────────────────┘
                               │ HTTP
┌──────────────────────────────┴──────────────────────────────────┐
│  Spring Boot (embedded Tomcat, port 8082)                        │
│    ├── LibraryController   views + form actions                 │
│    ├── LibraryStore        → DuckDB JDBC ── data/library.duckdb │
│    ├── AnalyticsService    analytical SQL                        │
│    ├── ChartService        JFreeChart PNG rendering              │
│    ├── ComputeService      scheduler, risk, fees                 │
│    ├── MlService           k-means, regression, anomalies        │
│    └── PlannerService      shared planner state                  │
└──────────────────────────────────────────────────────────────────┘
```

The database lives in the background of the server process; the browser never accesses it directly. Every interaction is a normal HTTP request (form post or link), which keeps the model simple and stateless apart from the in-memory planner.

### Why this stack

- Spring Boot is the de-facto standard for Java web applications, with an embedded server and production defaults.
- Thymeleaf renders server-side HTML with direct access to Java model objects.
- DuckDB gives columnar, vectorised analytics without a separate database server, and its JDBC driver integrates into Spring's runtime.

---

## 4. Technology stack

| Area | Choice | Version |
| --- | --- | --- |
| Language | Java | 21 |
| Web | Spring Boot (starter-web, starter-thymeleaf) | 3.3.5 |
| Template engine | Thymeleaf | bundled |
| Database | duckdb_jdbc | 1.1.3 |
| Java charts | JFreeChart | 1.5.4 |
| JS charts | ECharts | bundled |

> Versions are pinned to known-good releases in `pom.xml`; Maven Central was unreachable from this machine during the build, so they were not bumped to the newest available at packaging time.

---

## 5. Data layer

### 5.1 Schema

```
books   book_id PK · title · author · genre · published · pages · copies_total · publisher · isbn
members member_id PK · name · email · joined DATE · status
loans   loan_id PK · book_id FK · member_id FK · loan_date · due_date · return_date NULL · fine_paid
```

Indexes: `loans(book_id)`, `loans(member_id)`, `loans(return_date)`.

### 5.2 Seeding

`LibraryStore` seeds on first start inside a JDBC transaction:

1. 30 books and 16 members from immutable Java seed records.
2. 150 historical loans generated with modular arithmetic relative to today, plus one active loan per book.
3. The demo borrower (member 1) is made chronically late.

The database file is `data/library.duckdb`; delete it to reset.

### 5.3 Query execution

- One `Connection` guarded by a lock (DuckDB is single-writer; JDBC connections are not thread-safe).
- All queries use `PreparedStatement` with bound parameters.
- Results stream through `ResultSet`; values are normalised (dates to ISO strings, decimals to doubles) before reaching templates.
- Mutations are single SQL statements; the seed is the only multi-statement transaction.

### 5.4 Large data sets

- DuckDB is columnar and vectorised; the same SQL scales to millions of rows.
- CSV/Parquet bulk loading is available through SQL (`read_csv`, `read_parquet`).
- Indexes cover the hot paths; tables can be paginated with LIMIT/OFFSET.
- The store is the seam for a PostgreSQL swap in multi-user deployments.

---

## 6. Services

### 6.1 ComputeService

- **Greedy list scheduling:** order jobs by the rule (priority / longest / shortest), assign each job to the scanner that frees first, makespan and utilization derived from the tasks.
- **Risk scoring:** `min(100, min(overdue × 22, 40) + lateRatio × 45 + min(avgDaysLate × 1.5, 15) + (fines > 0 ? 10 : 0))`, with bands; red above 70.
- **Rental fee:** `max(1, ceil(pages / 100)) × $0.50`.

### 6.2 AnalyticsService

All analyses are SQL over DuckDB: summary KPIs, monthly circulation with a 3-month moving average window, genre performance with `FILTER` aggregates, RFM segmentation with `ntile`, demand Pareto with cumulative window sums, overdue aging buckets and inventory turnover.

### 6.3 MlService

Pure Java machine learning:

- **k-means** over normalised borrower features with deterministic farthest-first seeding; clusters labelled Champions / Regulars / At risk.
- **Ordinary least squares** regression for the loan forecast (slope, intercept, R², three-month forecast).
- **z-score anomaly detection** on monthly loan volume.

### 6.4 ChartService

JFreeChart renderers to PNG for the dashboard charts (bar, pie, line, bubble via `XYBubbleRenderer`) and the Gantt (`TaskSeriesCollection` + `GanttRenderer`), styled for the dark theme. Served from `/charts/{name}.png`.

---

## 7. Modules and processes

### 7.1 SQL Studio
The textarea posts SQL to `/sql`; the server executes it on DuckDB and renders the result table or the error inline. Example queries fill the editor via a small inline script.

### 7.2 VisualizationOfStatus
`/visualization?engine=echarts|jfree` renders the same four charts:
- **ECharts** - JSON options initialised by `static/js/charts.js`.
- **JFreeChart** - server-rendered PNGs from `ChartService`.

### 7.3 Circulation Analytics
The page loads all analyses plus the ML results and renders KPI tiles, analytical tables, the cluster table, the regression summary and anomalies.

### 7.4 Borrow-Return
1. The borrower is chosen from the header (GET parameter).
2. The tree is filtered by title/author, category, publisher, publication year and ISBN.
3. Out-of-stock titles are greyed out, labelled red and disabled.
4. Tick titles, choose the borrow length, payment method and mark the fee paid.
5. The rent form inserts the loans and redirects back with a notice.
6. Active loans can be returned inline with an optional fine-paid checkbox; recent returns can be marked paid.

The reputation meter is fed by `ComputeService.scoreRisk` from the borrower's overdue loans, late-return ratio, average lateness and unpaid fines.

### 7.5 Digitization Planner
Settings, the job queue and the schedule share `PlannerService`. Each change recomputes the C#-equivalent Java scheduler; the Gantt renders with ECharts and can be exported as a JFreeChart PNG.

---

## 8. UI and theme

- OpenCode-black dark theme: `#0a0a0a` background, `#0f0f0f` panels, `#262626` borders, off-white text.
- Sidebar navigation with a colorful library logo for this edition.
- Responsive grids; the design system is shared with the other editions.

---

## 9. Build and run

**Prerequisites:** JDK 21+, Maven 3.9+.

```powershell
mvn spring-boot:run
```

Open http://localhost:8082

```powershell
mvn package     # builds target/optidata-java-0.1.0.jar
```

---

## 10. Verification status

Verified on the packaging machine with JDK 21 (Temurin 21.0.13.1) and Maven 3.9.9:

- `mvn package` - builds `target/optidata-java-0.1.0.jar` with zero compile errors.
- The app starts on port 8082 (Spring Boot 3.3.5, Tomcat 10.1).
- SQL Studio executed a query and returned 30 rows with formatted dates.
- VisualizationOfStatus rendered 4 ECharts canvases (13 genres, 27 weekly points) and the JFreeChart engine served 4 PNG images (640x280).
- Analytics, Borrow-Return (reputation 91/100 "High risk", red out-of-stock rows) and the Digitization Planner pages all returned HTTP 200 with their expected content.

---

## 11. Limitations

- Planner state is shared in memory (single-user demo).
- DuckDB allows one writer; only one server process may open the database.
- The scheduler is a heuristic, not an exact solver.
- ECharts tooltips are limited to static options (no JS function formatters from the server side).

---

## 12. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `mvn` not found | Maven missing | Install Maven or use an IDE-managed build |
| Unsupported class file version | Old JDK | Use JDK 21+ |
| Database locked | Another server instance | Stop it first |
| Port 8082 in use | Another app | Change `server.port` |
| Thymeleaf template error | SpEL on records | Templates call record accessors (`x.field()`) |
