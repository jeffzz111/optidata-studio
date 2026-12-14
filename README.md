# OptiData Studio

The same **book-library B/S demo application** implemented four times with different
technology stacks - one project for each major platform: TypeScript, Python + C++, C# and Java.

Every edition has the same five pages and the same dataset (30 books, 16 members, 180 loans),
so the four implementations can be compared directly: framework choice, database access,
visualization library and language ergonomics.

## The four editions

| Edition | Folder | Stack | Port | Run |
| --- | --- | --- | --- | --- |
| TypeScript / React | `app/` | Vite, React 19, TypeScript, Tailwind CSS, shadcn/ui, DuckDB-WASM, ECharts, CodeMirror | 3000 | `npm install && npm run dev` |
| Python + C++ | `python-cpp/` | NiceGUI (FastAPI/uvicorn), DuckDB 2.0 (Python), C++17 compute core (MSVC), ECharts | 8080 | `pip install -r requirements.txt` then `python app.py` |
| C# / Blazor | `csharp-blazor/` | .NET 10, Blazor Server, DuckDB.NET, ECharts + ScottPlot (C#), JFreeChart-free | 8081 | `dotnet run` |
| Java / Spring Boot | `OptiData_Java/` | Java 21, Spring Boot 3, Thymeleaf, DuckDB JDBC, ECharts + JFreeChart | 8082 | `mvn spring-boot:run` |

## Common features (all editions)

- **SQL Studio** - ad-hoc SQL against DuckDB with example queries, a schema browser and timed results.
- **VisualizationOfStatus** - four dashboard charts: category histogram, rental pie, weekly stock line and most-read bubbles.
- **Circulation Analytics** - SQL analytics (moving average, genre performance, RFM segmentation, demand Pareto, overdue aging, inventory turnover) plus machine-learning insights (k-means borrower clusters, least-squares loan forecast with R², z-score anomalies).
- **Borrow-Return** - borrower profile with a reputation meter, a book tree queryable by title / category / publisher / publication year / ISBN, red-greyed out-of-stock rows, rental fees with paid gating, returns with fines and paid status.
- **Digitization Planner** - greedy list scheduling across scanners with a Gantt chart and scanner utilization.

## Demo data

Seeded deterministically inside each edition:

- **30 books** across 11 genres, with publishers and ISBN-13s.
- **16 members**.
- **180 loans** (150 historical + one active loan per book).
- The demo borrower (member 1, Ada Lovelace) is deliberately chronically late, so the
  reputation gauge shows a high-risk score.

## Documentation

Each edition ships a technical document (`docs/TECHNICAL_DOCUMENTATION.md` plus a styled
HTML version) covering architecture, processes, data model and how to run it.
`OPTIDATA_SESSION_HANDOFF.md` in the parent folder summarises the whole project for future sessions.

## Database notes

All editions use **DuckDB** as the analytical database. The TypeScript edition runs it in the
browser via WebAssembly; the Python, C# and Java editions run it in the server process. DuckDB is
columnar and vectorised, which keeps the same SQL fast as the data grows.

## License

MIT - free to use, modify and share. See [LICENSE](LICENSE).
