# OptiData Studio

A browser-based B/S demo built around a **book-library** dataset. Everything runs client-side:
SQL executes in the browser with **DuckDB-WASM**, and the scheduling optimizer is plain TypeScript.

## What's inside

- **SQL Studio** (`/`) — an in-browser SQL workbench over a seeded DuckDB database:
  - `books` (30 titles), `members` (16 people), `loans` (180 loans, some still active)
  - CodeMirror SQL editor, example queries, schema browser, result table with timing
- **Digitization Planner** (`/planner`) — schedule a queue of books across scanner machines:
  - Greedy list scheduling (priority / longest-first / shortest-first rules)
  - Gantt chart, scanner utilization, editable queue and scanner capacity

## Stack

React 19 · TypeScript · Vite · Tailwind CSS · shadcn/ui · DuckDB-WASM · CodeMirror · lucide-react

## Getting started

```bash
npm install
npm run dev
```

The dev server runs at http://localhost:3000.

```bash
npm run build   # type-check + production build
npm run lint    # eslint
```

## Project structure

```
src/
  components/AppShell.tsx        Resizable sidebar tree + layout
  components/GanttChart.tsx      Schedule timeline
  components/ui/                shadcn/ui components
  lib/duckdb.ts                 DuckDB-WASM boot, seeding and query helpers
  lib/seed.ts                   Schema, seed SQL, example queries
  lib/optimizer.ts              Digitization scheduling model
  pages/SqlStudio.tsx           SQL editor + results
  pages/DigitizationPlanner.tsx Optimizer + Gantt
```

## Notes

- No backend is required for the demo: DuckDB-WASM runs in a web worker and the data is seeded
  into memory on load.
- The planner is a heuristic demo, not a real solver. Swap `scheduleJobs` in
  `src/lib/optimizer.ts` for OR-Tools / Gurobi / Hexaly behind the same signature if you wire up
  the Python sidecar later.
- `kimi-plugin-inspect-react` in `vite.config.ts` is the scaffold's dev-inspection plugin; remove
  it if you move the project elsewhere.
