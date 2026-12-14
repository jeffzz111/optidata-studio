# OptiData Studio - Python + C++ edition

The same book-library demo as the TypeScript app, re-implemented as a true
browser/server application with a **Python** web layer, a **C++** compute core
and a **DuckDB** database running in the background of the server.

| Layer | Technology |
| --- | --- |
| Browser UI | NiceGUI (Python) - served over HTTP |
| Application server | Python 3.12 |
| Database (background) | DuckDB (file-based, columnar) |
| Compute core | C++17 compiled with MSVC |
| Charts | ECharts through NiceGUI |

## Features

- **SQL Studio** - ad-hoc SQL against DuckDB with example queries and a schema browser.
- **VisualizationOfStatus** - the same four dashboard charts (category histogram, rental pie, weekly stock line, most-read bubbles).
- **Circulation Analytics** - SQL analytics: monthly circulation with a moving average, genre performance, RFM member segmentation, demand Pareto, overdue aging and inventory turnover.
- **Borrow-Return** - borrower profiles, the reputation meter (computed in C++), a queryable book tree with red/greyed out-of-stock rows, rental fees with paid gating, returns and fine status.
- **Digitization Planner** - the same greedy list scheduler, now executed by the C++ core, with a Gantt chart and scanner utilization.

## Layout

```
python-cpp/
  app.py             NiceGUI application (views, layout, theme)
  library_db.py      DuckDB repository: schema, seed, queries, transactions
  analytics.py       Analytical SQL layer (CTEs, window functions, RFM)
  core_bridge.py     Python <-> C++ protocol bridge
  run.ps1            Start script
  cpp/
    core.cpp         Native compute core (scheduler + reputation score)
    build.ps1        Builds core.exe with the Visual Studio toolchain
    core.exe         Compiled binary
  data/
    library.duckdb   Database file (created and seeded on first run)
```

## Prerequisites

- Python 3.12 (the demo uses the workspace virtual environment)
- Visual Studio with the C++ workload (only needed to rebuild `core.exe`)
- Python packages: `nicegui`, `duckdb`

```powershell
pip install nicegui duckdb
```

## Build and run

```powershell
# 1. Build the native core (once)
powershell -ExecutionPolicy Bypass -File cpp\build.ps1

# 2. Start the app
.\run.ps1
```

Open http://localhost:8080

## Architecture

```
Browser (NiceGUI UI over HTTP)
        |
Python server (NiceGUI / FastAPI underneath)
   |              |
   v              v
DuckDB file    C++ core (core.exe)
(data/)        scheduling + risk scoring
```

- The database lives in the background of the server process - the browser never sees it directly.
- The C++ core is invoked by the Python server through a tab-separated stdin/stdout protocol (`core_bridge.py`).
- DuckDB is columnar and vectorised: the same queries scale to large data sets, and Parquet import/export is available for bulk data.

## Scaling notes

- Add pagination to table queries as data grows.
- Move heavy analytics to a read-only DuckDB replica or Parquet files.
- For multi-user transactional workloads, swap `LibraryStore` for a PostgreSQL-backed implementation - the UI only depends on the repository interface.
