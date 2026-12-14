export type SchedulingRule = 'priority' | 'longest' | 'shortest'
export type Priority = 1 | 2 | 3

export interface DigitizationJob {
  id: string
  title: string
  pages: number
  priority: Priority
}

export interface Scanner {
  id: string
  name: string
  pagesPerDay: number
}

export interface ScheduledTask {
  jobId: string
  title: string
  scannerId: string
  startDay: number
  endDay: number
  pages: number
  priority: Priority
}

export interface ScannerLoad {
  scannerId: string
  name: string
  busyDays: number
  utilization: number
}

export interface ScheduleResult {
  tasks: ScheduledTask[]
  makespan: number
  totalPages: number
  scannerLoads: ScannerLoad[]
  averageUtilization: number
}

export const PRIORITY_LABELS: Record<Priority, string> = {
  1: 'Low',
  2: 'Medium',
  3: 'High',
}

export const PRIORITY_COLORS: Record<Priority, string> = {
  1: '#3b82f6',
  2: '#f59e0b',
  3: '#ef4444',
}

export const DEFAULT_SCANNER_COUNT = 3
export const DEFAULT_PAGES_PER_DAY = 300

export const DEFAULT_JOBS: DigitizationJob[] = [
  { id: 'job-1', title: 'Meditations', pages: 254, priority: 2 },
  { id: 'job-2', title: 'The Art of War', pages: 112, priority: 3 },
  { id: 'job-3', title: 'Dune', pages: 620, priority: 2 },
  { id: 'job-4', title: 'War and Peace', pages: 1225, priority: 1 },
  { id: 'job-5', title: 'Clean Code', pages: 464, priority: 2 },
  { id: 'job-6', title: 'The Odyssey', pages: 560, priority: 1 },
  { id: 'job-7', title: 'Sapiens', pages: 498, priority: 2 },
  { id: 'job-8', title: 'Thinking, Fast and Slow', pages: 499, priority: 3 },
  { id: 'job-9', title: 'The Little Prince', pages: 96, priority: 1 },
  { id: 'job-10', title: 'Crime and Punishment', pages: 671, priority: 2 },
]

export function createScanners(count: number, pagesPerDay: number): Scanner[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `scanner-${index + 1}`,
    name: `Scanner ${String.fromCharCode(65 + index)}`,
    pagesPerDay,
  }))
}

/**
 * Greedy list scheduling: order the jobs by the chosen rule, then always put the
 * next job on the scanner that frees up first. Fast, deterministic and good
 * enough to demo a Gantt chart; swap in a real solver behind this signature later.
 */
export function scheduleJobs(
  jobs: DigitizationJob[],
  scanners: Scanner[],
  rule: SchedulingRule,
): ScheduleResult {
  const totalPages = jobs.reduce((sum, job) => sum + job.pages, 0)

  if (jobs.length === 0 || scanners.length === 0) {
    return {
      tasks: [],
      makespan: 0,
      totalPages,
      scannerLoads: scanners.map((scanner) => ({
        scannerId: scanner.id,
        name: scanner.name,
        busyDays: 0,
        utilization: 0,
      })),
      averageUtilization: 0,
    }
  }

  const ordered = [...jobs].sort((a, b) => compareJobs(a, b, rule))
  const availableAt = new Map(scanners.map((scanner) => [scanner.id, 0]))
  const tasks: ScheduledTask[] = []

  for (const job of ordered) {
    let chosen = scanners[0]
    for (const scanner of scanners) {
      if ((availableAt.get(scanner.id) ?? 0) < (availableAt.get(chosen.id) ?? 0)) {
        chosen = scanner
      }
    }

    const startDay = availableAt.get(chosen.id) ?? 0
    const duration = Math.max(1, Math.ceil(job.pages / chosen.pagesPerDay))
    const endDay = startDay + duration
    availableAt.set(chosen.id, endDay)

    tasks.push({
      jobId: job.id,
      title: job.title,
      scannerId: chosen.id,
      startDay,
      endDay,
      pages: job.pages,
      priority: job.priority,
    })
  }

  const makespan = Math.max(...tasks.map((task) => task.endDay))
  const scannerLoads = scanners.map((scanner) => {
    const busyDays = tasks
      .filter((task) => task.scannerId === scanner.id)
      .reduce((sum, task) => sum + (task.endDay - task.startDay), 0)
    return {
      scannerId: scanner.id,
      name: scanner.name,
      busyDays,
      utilization: makespan === 0 ? 0 : busyDays / makespan,
    }
  })
  const averageUtilization =
    scannerLoads.reduce((sum, load) => sum + load.utilization, 0) / scannerLoads.length

  return { tasks, makespan, totalPages, scannerLoads, averageUtilization }
}

function compareJobs(a: DigitizationJob, b: DigitizationJob, rule: SchedulingRule): number {
  if (rule === 'priority') {
    return b.priority - a.priority || b.pages - a.pages || a.title.localeCompare(b.title)
  }
  if (rule === 'longest') {
    return b.pages - a.pages || b.priority - a.priority
  }
  return a.pages - b.pages || b.priority - a.priority
}
