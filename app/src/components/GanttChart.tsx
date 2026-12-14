import { Fragment } from 'react'

import { PRIORITY_COLORS, PRIORITY_LABELS } from '@/lib/optimizer'
import type { Scanner, ScheduledTask } from '@/lib/optimizer'

interface GanttChartProps {
  tasks: ScheduledTask[]
  scanners: Scanner[]
  makespan: number
}

export function GanttChart({ tasks, scanners, makespan }: GanttChartProps) {
  if (tasks.length === 0 || makespan === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">Add a job to see the schedule.</p>
  }

  const ticks = buildTicks(makespan)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
        <div />
        <div className="relative h-5 border-b text-[10px] text-muted-foreground">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute -translate-x-1/2 tabular-nums"
              style={{ left: `${(tick / makespan) * 100}%` }}
            >
              {tick}
            </span>
          ))}
        </div>

        {scanners.map((scanner) => (
          <Fragment key={scanner.id}>
            <div className="flex items-center text-sm font-medium">{scanner.name}</div>
            <div className="relative h-9 overflow-hidden rounded-md bg-muted/60">
              {tasks
                .filter((task) => task.scannerId === scanner.id)
                .map((task) => (
                  <div
                    key={task.jobId}
                    className="absolute top-1 flex h-7 items-center overflow-hidden rounded-sm px-1.5 text-[11px] font-medium text-white shadow-sm"
                    style={{
                      left: `${(task.startDay / makespan) * 100}%`,
                      width: `${Math.max(((task.endDay - task.startDay) / makespan) * 100, 0.6)}%`,
                      backgroundColor: PRIORITY_COLORS[task.priority],
                    }}
                    title={`${task.title} · ${task.pages} pages · day ${task.startDay}–${task.endDay}`}
                  >
                    <span className="truncate">{task.title}</span>
                  </div>
                ))}
            </div>
          </Fragment>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        {([3, 2, 1] as const).map((priority) => (
          <span key={priority} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: PRIORITY_COLORS[priority] }} />
            {PRIORITY_LABELS[priority]} priority
          </span>
        ))}
        <span className="ml-auto tabular-nums">makespan: {makespan} days</span>
      </div>
    </div>
  )
}

function buildTicks(makespan: number): number[] {
  const step = Math.max(1, Math.ceil(makespan / 8))
  const ticks: number[] = []
  for (let day = 0; day <= makespan; day += step) ticks.push(day)
  if (ticks[ticks.length - 1] !== makespan) ticks.push(makespan)
  return ticks
}
