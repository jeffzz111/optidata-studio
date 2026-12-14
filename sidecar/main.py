"""OptiData sidecar - local compute service demo.

A tiny FastAPI service that exposes optimization as job-based HTTP endpoints so a
browser app can run heavy computation (here: Google OR-Tools CP-SAT) on the user's
PC instead of in the page or on a remote server.

Endpoints:
    GET  /health        -> {"status": "ok", "engine": "ortools" | "fallback", ...}
    POST /jobs          -> {"jobId": "...", "status": "queued"}   (body: scheduling problem)
    GET  /jobs/{jobId}  -> {"status": "queued"|"running"|"done", "result": {...}?}

Run:
    uvicorn main:app --host 127.0.0.1 --port 8391

If OR-Tools is not installed the service still works: it falls back to a greedy
list-scheduling heuristic and reports engine="fallback", so the demo degrades
gracefully instead of failing.
"""

from __future__ import annotations

import time
import uuid
from typing import Any, Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

try:
    from ortools.sat.python import cp_model

    ENGINE = "ortools"
except ImportError:  # pragma: no cover - depends on local environment
    cp_model = None
    ENGINE = "fallback"

app = FastAPI(title="OptiData Sidecar", version="0.1.0")

# Demo service: open CORS so any local dev page (e.g. Vite on another port) can
# reach it. For a real deployment, restrict `allow_origins` to your app URL and
# add the one-time pairing flow described in the project README.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Problem / result models
# ---------------------------------------------------------------------------


class Job(BaseModel):
    id: str
    title: str = ""
    pages: int = Field(gt=0)
    priority: int = Field(default=2, ge=1, le=3)


class Scanner(BaseModel):
    id: str
    name: str = ""
    pagesPerDay: int = Field(default=300, gt=0)


class SchedulingProblem(BaseModel):
    jobs: list[Job]
    scanners: list[Scanner]


class ScheduledTask(BaseModel):
    jobId: str
    title: str
    scannerId: str
    startDay: int
    endDay: int
    pages: int
    priority: int


class ScheduleResult(BaseModel):
    tasks: list[ScheduledTask]
    makespan: int
    totalPages: int
    engine: str
    solveMs: float


class JobRecord(BaseModel):
    status: Literal["queued", "running", "done", "failed"]
    result: ScheduleResult | None = None
    error: str | None = None


JOBS: dict[str, JobRecord] = {}


# ---------------------------------------------------------------------------
# Solvers - both expose the same signature so the endpoint code is engine-agnostic
# ---------------------------------------------------------------------------


def solve_with_ortools(problem: SchedulingProblem) -> tuple[list[ScheduledTask], int]:
    """Assign every book-scan job to a scanner and sequence each scanner's queue.

    Modeled with optional interval variables + NoOverlap per scanner, makespan
    minimized. Exact approach for this size; swap in your real model here.
    """
    model = cp_model.CpModel()
    horizon = sum(job.pages for job in problem.jobs) // min(
        s.pagesPerDay for s in problem.scanners
    ) + max(job.pages for job in problem.jobs)

    job_intervals: dict[tuple[str, str], Any] = {}
    presences: dict[tuple[str, str], Any] = {}
    ends: list[Any] = []

    for job in problem.jobs:
        duration = max(1, -(-job.pages // problem.scanners[0].pagesPerDay))
        # duration differs per scanner only if pagesPerDay differs; compute per scanner
        job_ends = []
        for scanner in problem.scanners:
            dur = max(1, -(-job.pages // scanner.pagesPerDay))
            start = model.NewIntVar(0, horizon, f"start_{job.id}_{scanner.id}")
            end = model.NewIntVar(0, horizon, f"end_{job.id}_{scanner.id}")
            interval = model.NewOptionalIntervalVar(
                start, dur, end, f"presence_{job.id}_{scanner.id}", f"interval_{job.id}_{scanner.id}"
            )
            job_intervals[(job.id, scanner.id)] = (start, end, interval, dur)
            presences[(job.id, scanner.id)] = interval
            job_ends.append(end)
        # Each job runs on exactly one scanner.
        model.AddExactlyOne(
            presences[(job.id, scanner.id)] for scanner in problem.scanners
        )
        # Priority = weight: higher-priority jobs should finish earlier when ties exist.
        ends.append(model.NewIntVar(0, horizon, f"jobend_{job.id}"))
        model.AddMaxEquality(ends[-1], job_ends)

    for scanner in problem.scanners:
        model.AddNoOverlap(
            job_intervals[(job.id, scanner.id)][2] for job in problem.jobs
        )

    makespan = model.NewIntVar(0, horizon, "makespan")
    model.AddMaxEquality(makespan, ends)
    model.Minimize(makespan)

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 10
    status = solver.Solve(model)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        raise RuntimeError("CP-SAT found no feasible schedule")

    tasks: list[ScheduledTask] = []
    for job in problem.jobs:
        for scanner in problem.scanners:
            key = (job.id, scanner.id)
            if solver.BooleanValue(presences[key]):
                start, end, _, _ = job_intervals[key]
                tasks.append(
                    ScheduledTask(
                        jobId=job.id,
                        title=job.title or job.id,
                        scannerId=scanner.id,
                        startDay=solver.Value(start),
                        endDay=solver.Value(end),
                        pages=job.pages,
                        priority=job.priority,
                    )
                )
    return tasks, solver.Value(makespan)


def solve_greedy(problem: SchedulingProblem) -> tuple[list[ScheduledTask], int]:
    """Fallback: priority list scheduling onto the scanner that frees up first."""
    ordered = sorted(problem.jobs, key=lambda j: (-j.priority, -j.pages))
    available_at = {s.id: 0 for s in problem.scanners}
    tasks: list[ScheduledTask] = []

    for job in ordered:
        scanner = min(problem.scanners, key=lambda s: available_at[s.id])
        start = available_at[scanner.id]
        end = start + max(1, -(-job.pages // scanner.pagesPerDay))
        available_at[scanner.id] = end
        tasks.append(
            ScheduledTask(
                jobId=job.id,
                title=job.title or job.id,
                scannerId=scanner.id,
                startDay=start,
                endDay=end,
                pages=job.pages,
                priority=job.priority,
            )
        )

    makespan = max((task.endDay for task in tasks), default=0)
    return tasks, makespan


def solve(problem: SchedulingProblem) -> ScheduleResult:
    started = time.perf_counter()
    if ENGINE == "ortools":
        tasks, makespan = solve_with_ortools(problem)
    else:
        tasks, makespan = solve_greedy(problem)
    return ScheduleResult(
        tasks=tasks,
        makespan=makespan,
        totalPages=sum(job.pages for job in problem.jobs),
        engine=ENGINE,
        solveMs=round((time.perf_counter() - started) * 1000, 2),
    )


# ---------------------------------------------------------------------------
# HTTP surface
# ---------------------------------------------------------------------------


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "engine": ENGINE,
        "ortools": ENGINE == "ortools",
        "time": time.time(),
    }


@app.post("/jobs")
def submit_job(problem: SchedulingProblem) -> dict[str, str]:
    job_id = uuid.uuid4().hex[:12]
    JOBS[job_id] = JobRecord(status="queued")
    # A real deployment would hand this to a worker queue (Celery/ARQ). For the
    # demo the "queue" is this loop: mark running, solve, mark done.
    record = JOBS[job_id]
    record.status = "running"
    try:
        record.result = solve(problem)
        record.status = "done"
    except Exception as exc:  # surface solver errors instead of hanging the job
        record.status = "failed"
        record.error = str(exc)
    return {"jobId": job_id, "status": JOBS[job_id].status}


@app.get("/jobs/{job_id}")
def get_job(job_id: str) -> JobRecord:
    record = JOBS.get(job_id)
    if record is None:
        raise HTTPException(status_code=404, detail="job not found")
    return record
