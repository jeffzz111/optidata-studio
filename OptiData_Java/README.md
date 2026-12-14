# OptiData Studio - Java edition

The same book-library demo, re-implemented on the most popular Java web stack:
**Spring Boot + Thymeleaf**, with a server-side **DuckDB** database and
**ECharts + JFreeChart** visualizations.

| Layer | Technology |
| --- | --- |
| Web framework | Spring Boot 3 (Spring MVC, embedded Tomcat) |
| View layer | Thymeleaf templates |
| Database (background) | DuckDB via the official JDBC driver |
| Charts | ECharts (JS) and JFreeChart (pure Java PNG) |
| Compute / ML | Java 21 (records, streams) |

## Features

- **SQL Studio** - ad-hoc SQL against DuckDB, example queries, schema browser, timing.
- **VisualizationOfStatus** - the four dashboard charts, switchable between ECharts and JFreeChart.
- **Circulation Analytics** - six SQL analyses (moving average, genre performance, RFM, Pareto, overdue aging, turnover) plus Java ML: k-means borrower clusters, least-squares loan forecast with R², z-score anomalies.
- **Borrow-Return** - borrower profile, reputation meter, queryable book tree (title, category, publisher, year, ISBN) with red/greyed out-of-stock rows, rental fees with paid gating, returns, fines and paid status.
- **Digitization Planner** - greedy scheduling over a book queue with an ECharts Gantt and a JFreeChart PNG export, scanner utilization.

## Layout

```
OptiData_Java/
  pom.xml
  src/main/java/com/optidata/
    OptiDataApplication.java
    db/LibraryStore.java          DuckDB JDBC repository, schema and seed
    service/AnalyticsService.java
    service/ChartService.java     JFreeChart renderers
    service/ComputeService.java   Scheduler, risk, fees
    service/MlService.java        k-means, regression, anomalies
    service/PlannerService.java
    web/LibraryController.java
  src/main/resources/
    application.properties
    templates/                    fragments + 5 pages
    static/css/app.css
    static/js/charts.js
    static/lib/echarts.min.js
  data/library.duckdb             created and seeded on first run
```

## Prerequisites

- JDK 21+
- Maven 3.9+

## Run

```powershell
mvn spring-boot:run
```

Open http://localhost:8082

## Performance notes

- DuckDB is columnar and vectorised; SQL stays fast as tables grow.
- Prepared statements, indexes on the hot access paths, single-connection serialization.
- Bulk data can be loaded with `read_csv` / `read_parquet` directly in SQL.
- Result sets stream through JDBC and tables can be paginated.
