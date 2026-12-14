"""Bridge from Python to the native C++ compute core (cpp/core.exe).

The C++ side owns the two compute-heavy routines of the demo:
- list scheduling for the digitization planner;
- the borrower reputation/risk score.

The binary speaks a tab-separated protocol over stdin/stdout; this module is
the only place that knows about that protocol.
"""

from __future__ import annotations

import subprocess
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

CORE_EXE = Path(__file__).resolve().parent / "cpp" / "core.exe"


@dataclass
class ScheduledTask:
    job_id: str
    title: str
    scanner: int
    start: int
    end: int
    pages: int
    priority: int


@dataclass
class Schedule:
    tasks: list[ScheduledTask] = field(default_factory=list)
    makespan: int = 0


@dataclass
class Reputation:
    risk: int
    band: str


def _run_core(args: list[str], stdin_text: str = "") -> str:
    if not CORE_EXE.exists():
        raise RuntimeError(
            f"C++ core not built: {CORE_EXE} is missing. Run cpp\\build.ps1 first."
        )
    completed = subprocess.run(
        [str(CORE_EXE), *args],
        input=stdin_text,
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    if completed.returncode != 0:
        raise RuntimeError(completed.stderr.strip() or f"C++ core exited with {completed.returncode}")
    return completed.stdout


def schedule(jobs: list[dict[str, Any]], scanner_count: int, pages_per_day: int, rule: str) -> Schedule:
    """Runs the C++ greedy list scheduler. rule: priority | longest | shortest."""
    if not jobs:
        return Schedule()
    stdin_lines = [
        f"{job['id']}\t{job['title']}\t{int(job['pages'])}\t{int(job['priority'])}" for job in jobs
    ]
    output = _run_core(
        ["schedule", str(scanner_count), str(max(1, pages_per_day)), rule, str(len(jobs))],
        "\n".join(stdin_lines) + "\n",
    )
    result = Schedule()
    for line in output.splitlines():
        parts = line.split("\t")
        if parts[0] == "TASK" and len(parts) >= 8:
            result.tasks.append(
                ScheduledTask(
                    job_id=parts[1],
                    title=parts[2],
                    scanner=int(parts[3]),
                    start=int(parts[4]),
                    end=int(parts[5]),
                    pages=int(parts[6]),
                    priority=int(parts[7]),
                )
            )
        elif parts[0] == "MAKESPAN" and len(parts) >= 2:
            result.makespan = int(parts[1])
    return result


def reputation(overdue_loans: int, late_returns: int, returned_loans: int,
               avg_days_late: float, fine_due: float) -> Reputation:
    """Runs the C++ risk scoring routine for one borrower."""
    output = _run_core(
        [
            "risk",
            str(int(overdue_loans)),
            str(int(late_returns)),
            str(int(returned_loans)),
            f"{float(avg_days_late):.4f}",
            f"{float(fine_due):.4f}",
        ]
    )
    parts = output.strip().split("\t")
    if len(parts) < 3 or parts[0] != "RISK":
        raise RuntimeError(f"Unexpected C++ core output: {output!r}")
    return Reputation(risk=int(parts[1]), band=parts[2])


def core_info() -> dict[str, Any]:
    return {"path": str(CORE_EXE), "exists": CORE_EXE.exists()}
