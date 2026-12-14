# OptiData Studio - C# / Blazor edition

The same book-library demo, re-implemented as a **Blazor Server** application on
**.NET 10**, with a server-side **DuckDB** database and a C# compute layer.

| Layer | Technology |
| --- | --- |
| Browser UI | Blazor Server (Razor components over SignalR) |
| Application server | ASP.NET Core on .NET 10 |
| Database (background) | DuckDB via DuckDB.NET |
| Compute / ML | C# (scheduling, risk scoring, k-means, regression, anomalies) |
| Charts | ECharts through JS interop, or ScottPlot (pure C# SVG) — switchable |

## Features

- **SQL Studio** - ad-hoc SQL against DuckDB with example queries, schema browser and timing.
- **VisualizationOfStatus** - four dashboard charts (histogram, pie, weekly stock line, most-read bubbles).
- **Circulation Analytics** - monthly circulation with a moving average, genre performance, RFM segmentation, demand Pareto, overdue aging, inventory turnover, plus ML insights: k-means borrower clusters, a regression loan forecast with R², and z-score anomalies.
- **Borrow-Return** - borrower profile, reputation meter, queryable book tree with red/greyed out-of-stock rows, rental fees with paid gating, returns, fines and paid status.
- **Digitization Planner** - greedy scheduling over a book queue with an ECharts custom-series Gantt chart and scanner utilization.

## Layout

```
csharp-blazor/
  Program.cs                     Host, DI registration
  Components/
    App.razor                    HTML shell, interactive render mode
    Layout/MainLayout.razor      Sidebar tree + content
    ChartCard.razor              Chart panel wrapper
    DataTable.razor              Generic result table
    Pages/
      SqlStudio.razor            "/"
      Visualization.razor        "/visualization"
      CirculationAnalytics.razor "/analytics"
      BorrowReturn.razor         "/borrow-return"
      DigitizationPlanner.razor  "/planner"
  Services/
    LibraryStore.cs              DuckDB repository, schema and seed
    AnalyticsService.cs          Analytical SQL layer
    ComputeService.cs            Scheduler + risk scoring + fees
    MlService.cs                 k-means, regression, anomaly detection
  wwwroot/
    app.css                      OpenCode-black theme
    js/charts.js                 ECharts interop (incl. Gantt renderer)
    lib/echarts.min.js
  data/library.duckdb            Database (created and seeded on first run)
```

## Prerequisites

- .NET 10 SDK
- NuGet package `DuckDB.NET.Data.Full` (restored automatically)

## Run

```powershell
dotnet restore
dotnet run
```

Open http://localhost:8081

The database is created and seeded on first start; delete `data/library.duckdb`
to reset it.

## Notes

- Interactivity is Blazor Server: the browser holds a SignalR circuit and the
  queries, compute and database all run in the ASP.NET Core process.
- DuckDB is columnar and vectorised, so the schema and SQL scale to large data
  sets; Parquet import/export is supported for bulk data.
- The scheduler is a heuristic, not an exact optimizer.
