import { useMemo, useState } from 'react'
import { BookOpen, CalendarRange, Clock, Layers, Plus, Trash2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { GanttChart } from '@/components/GanttChart'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  createScanners,
  DEFAULT_JOBS,
  DEFAULT_PAGES_PER_DAY,
  DEFAULT_SCANNER_COUNT,
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  scheduleJobs,
} from '@/lib/optimizer'
import type { DigitizationJob, Priority, SchedulingRule } from '@/lib/optimizer'

type PriorityValue = '1' | '2' | '3'

export default function DigitizationPlanner() {
  const [jobs, setJobs] = useState<DigitizationJob[]>(DEFAULT_JOBS)
  const [scannerCount, setScannerCount] = useState(DEFAULT_SCANNER_COUNT)
  const [pagesPerDay, setPagesPerDay] = useState(DEFAULT_PAGES_PER_DAY)
  const [rule, setRule] = useState<SchedulingRule>('priority')

  const [title, setTitle] = useState('')
  const [pages, setPages] = useState('')
  const [priority, setPriority] = useState<PriorityValue>('2')

  const scanners = useMemo(() => createScanners(scannerCount, pagesPerDay), [scannerCount, pagesPerDay])
  const schedule = useMemo(() => scheduleJobs(jobs, scanners, rule), [jobs, scanners, rule])

  const pageCount = Number(pages)
  const canAdd = title.trim().length > 0 && Number.isFinite(pageCount) && pageCount > 0

  function addJob() {
    if (!canAdd) return
    setJobs((previous) => [
      ...previous,
      {
        id: crypto.randomUUID(),
        title: title.trim(),
        pages: Math.round(pageCount),
        priority: Number(priority) as Priority,
      },
    ])
    setTitle('')
    setPages('')
    setPriority('2')
  }

  function removeJob(id: string) {
    setJobs((previous) => previous.filter((job) => job.id !== id))
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Digitization Planner</h1>
        <p className="text-sm text-muted-foreground">
          Schedule a queue of books across scanners and inspect the resulting Gantt chart.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Titles queued" value={String(jobs.length)} hint="books waiting to be digitized" icon={Layers} />
        <KpiCard label="Total pages" value={schedule.totalPages.toLocaleString()} hint="across the whole queue" icon={BookOpen} />
        <KpiCard
          label="Makespan"
          value={`${schedule.makespan} d`}
          hint={`${scanners.length} scanners · ${pagesPerDay} pages/day`}
          icon={CalendarRange}
        />
        <KpiCard
          label="Avg. utilization"
          value={`${Math.round(schedule.averageUtilization * 100)}%`}
          hint="scanner busy time / makespan"
          icon={Clock}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Planner settings</CardTitle>
              <CardDescription>Capacity and scheduling rule for the digitization lab.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="scanner-count">Scanners</Label>
                <Select value={String(scannerCount)} onValueChange={(value) => setScannerCount(Number(value))}>
                  <SelectTrigger id="scanner-count">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4, 5].map((count) => (
                      <SelectItem key={count} value={String(count)}>
                        {count} scanner{count > 1 ? 's' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pages-per-day">Pages per scanner per day</Label>
                <Input
                  id="pages-per-day"
                  type="number"
                  min={50}
                  max={2000}
                  step={50}
                  value={pagesPerDay}
                  onChange={(event) => {
                    const next = Number(event.target.value)
                    if (Number.isFinite(next) && next > 0) setPagesPerDay(next)
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="scheduling-rule">Scheduling rule</Label>
                <Select value={rule} onValueChange={(value) => setRule(value as SchedulingRule)}>
                  <SelectTrigger id="scheduling-rule">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="priority">Priority first</SelectItem>
                    <SelectItem value="longest">Longest jobs first</SelectItem>
                    <SelectItem value="shortest">Shortest jobs first</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add a book</CardTitle>
              <CardDescription>Queue another title for digitization.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <Input
                placeholder="Book title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') addJob()
                }}
              />
              <Input
                type="number"
                min={1}
                placeholder="Pages"
                value={pages}
                onChange={(event) => setPages(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') addJob()
                }}
              />
              <Select value={priority} onValueChange={(value) => setPriority(value as PriorityValue)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="3">High priority</SelectItem>
                  <SelectItem value="2">Medium priority</SelectItem>
                  <SelectItem value="1">Low priority</SelectItem>
                </SelectContent>
              </Select>
              <Button onClick={addJob} disabled={!canAdd} className="gap-2">
                <Plus className="h-4 w-4" />
                Add to queue
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div className="space-y-1">
                <CardTitle className="text-base">Queue</CardTitle>
                <CardDescription>
                  {jobs.length} titles · {schedule.totalPages.toLocaleString()} pages
                </CardDescription>
              </div>
              <Layers className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {jobs.length === 0 ? (
                <p className="text-sm text-muted-foreground">Queue is empty.</p>
              ) : (
                <div className="max-h-[320px] overflow-auto rounded-md border">
                  <Table>
                    <TableHeader className="sticky top-0 bg-card">
                      <TableRow>
                        <TableHead>Title</TableHead>
                        <TableHead className="text-right">Pages</TableHead>
                        <TableHead>Priority</TableHead>
                        <TableHead />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {jobs.map((job) => (
                        <TableRow key={job.id}>
                          <TableCell className="max-w-[180px] truncate text-sm">{job.title}</TableCell>
                          <TableCell className="text-right font-mono text-xs">{job.pages}</TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              style={{
                                borderColor: PRIORITY_COLORS[job.priority],
                                color: PRIORITY_COLORS[job.priority],
                              }}
                            >
                              {PRIORITY_LABELS[job.priority]}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove ${job.title}`}
                              onClick={() => removeJob(job.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Digitization schedule</CardTitle>
            <CardDescription>
              Greedy list scheduling across scanners · {schedule.makespan} day makespan
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <GanttChart tasks={schedule.tasks} scanners={scanners} makespan={schedule.makespan} />

            <div className="space-y-3">
              <h2 className="text-sm font-medium">Scanner utilization</h2>
              {schedule.scannerLoads.map((load) => (
                <div key={load.scannerId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">{load.name}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {Math.round(load.utilization * 100)}% · {load.busyDays} busy days
                    </span>
                  </div>
                  <Progress value={load.utilization * 100} />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

interface KpiCardProps {
  label: string
  value: string
  hint: string
  icon: LucideIcon
}

function KpiCard({ label, value, hint, icon: Icon }: KpiCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold tracking-tight tabular-nums">{value}</div>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  )
}
