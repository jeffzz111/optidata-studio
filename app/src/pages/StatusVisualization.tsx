import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Activity, BookOpen, ChartColumn, ChartLine, ChartPie, Loader2, Repeat, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { EChartsCoreOption } from 'echarts/core'

import { EChart } from '@/components/EChart'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { loadStatusData } from '@/lib/analytics'
import type { StatusData } from '@/lib/analytics'
import { getDatabase } from '@/lib/duckdb'

const PALETTE = [
  '#fafafa',
  '#f59e0b',
  '#a3a3a3',
  '#737373',
  '#d4d4d4',
  '#525252',
  '#e5e5e5',
  '#8a8a8a',
  '#666666',
  '#bdbdbd',
  '#404040',
]

const AXIS_LABEL = { color: '#a3a3a3', fontSize: 11 }
const AXIS_LINE = { lineStyle: { color: '#2a2a2a' } }
const SPLIT_LINE = { lineStyle: { color: '#1c1c1c' } }
const TOOLTIP = {
  backgroundColor: '#111111',
  borderColor: '#333333',
  textStyle: { color: '#e5e5e5', fontSize: 12 },
}

interface ChartOptions {
  genreBooks: EChartsCoreOption
  genreLoans: EChartsCoreOption
  weeklyStock: EChartsCoreOption
  mostRead: EChartsCoreOption
}

export default function StatusVisualization() {
  const [data, setData] = useState<StatusData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getDatabase()
      .then((database) => loadStatusData(database))
      .then((status) => {
        if (!cancelled) setData(status)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const options = useMemo<ChartOptions | null>(() => {
    if (!data) return null

    return {
      genreBooks: {
        backgroundColor: 'transparent',
        grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, ...TOOLTIP },
        xAxis: {
          type: 'category',
          data: data.genreBooks.map((row) => row.genre),
          axisLabel: { ...AXIS_LABEL, rotate: 30, interval: 0 },
          axisLine: AXIS_LINE,
          axisTick: { show: false },
        },
        yAxis: { type: 'value', axisLabel: AXIS_LABEL, splitLine: SPLIT_LINE },
        series: [
          {
            name: 'Books',
            type: 'bar',
            barMaxWidth: 28,
            itemStyle: { color: '#e5e5e5', borderRadius: [3, 3, 0, 0] },
            data: data.genreBooks.map((row) => row.books),
          },
        ],
      },

      genreLoans: {
        backgroundColor: 'transparent',
        color: PALETTE,
        tooltip: { trigger: 'item', formatter: '{b}: {c} loans ({d}%)', ...TOOLTIP },
        legend: {
          type: 'scroll',
          bottom: 0,
          icon: 'circle',
          itemWidth: 8,
          itemHeight: 8,
          textStyle: { color: '#a3a3a3', fontSize: 11 },
        },
        series: [
          {
            name: 'Loans',
            type: 'pie',
            radius: ['42%', '66%'],
            center: ['50%', '45%'],
            itemStyle: { borderColor: '#0a0a0a', borderWidth: 2 },
            label: { show: false },
            emphasis: { label: { show: false } },
            data: data.genreLoans.map((row) => ({ name: row.genre, value: row.loans })),
          },
        ],
      },

      weeklyStock: {
        backgroundColor: 'transparent',
        grid: { left: 8, right: 12, top: 34, bottom: 8, containLabel: true },
        tooltip: { trigger: 'axis', ...TOOLTIP },
        legend: {
          top: 0,
          right: 0,
          icon: 'roundRect',
          itemWidth: 10,
          itemHeight: 4,
          textStyle: { color: '#a3a3a3', fontSize: 11 },
        },
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: data.weeklyStock.map((row) => row.week),
          axisLabel: AXIS_LABEL,
          axisLine: AXIS_LINE,
          axisTick: { show: false },
        },
        yAxis: { type: 'value', axisLabel: AXIS_LABEL, splitLine: SPLIT_LINE },
        series: [
          {
            name: 'Available',
            type: 'line',
            smooth: true,
            symbol: 'none',
            data: data.weeklyStock.map((row) => row.available),
            lineStyle: { color: '#fafafa', width: 2 },
            areaStyle: { color: 'rgba(250, 250, 250, 0.08)' },
          },
          {
            name: 'On loan',
            type: 'line',
            smooth: true,
            symbol: 'none',
            data: data.weeklyStock.map((row) => row.onLoan),
            lineStyle: { color: '#f59e0b', width: 2 },
          },
        ],
      },

      mostRead: {
        backgroundColor: 'transparent',
        grid: { left: 8, right: 16, top: 24, bottom: 8, containLabel: true },
        tooltip: {
          ...TOOLTIP,
          formatter: (params: { data: { name: string; genre: string; value: number[] } }) =>
            `<strong>${params.data.name}</strong><br/>${params.data.genre} · ${params.data.value[0]} pages<br/>${params.data.value[1]} loans`,
        },
        xAxis: {
          type: 'value',
          name: 'pages',
          nameTextStyle: AXIS_LABEL,
          axisLabel: AXIS_LABEL,
          axisLine: AXIS_LINE,
          splitLine: SPLIT_LINE,
        },
        yAxis: {
          type: 'value',
          name: 'loans',
          nameTextStyle: AXIS_LABEL,
          axisLabel: AXIS_LABEL,
          splitLine: SPLIT_LINE,
        },
        series: [
          {
            type: 'scatter',
            data: data.mostRead.map((book, index) => ({
              name: book.title,
              genre: book.genre,
              value: [book.pages, book.timesBorrowed],
              itemStyle: {
                color: index === 0 ? '#f59e0b' : '#d4d4d4',
                opacity: 0.85,
              },
            })),
            symbolSize: (value: number[]) => Math.max(12, Math.sqrt(value[1]) * 9),
            emphasis: { itemStyle: { color: '#fafafa', opacity: 1 } },
          },
        ],
      },
    }
  }, [data])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Visualization of Status</h1>
        <p className="text-sm text-muted-foreground">
          Live charts computed from the book-library database with DuckDB-WASM.
        </p>
      </div>

      {error ? (
        <Card>
          <CardContent className="py-8 text-sm text-destructive">{error}</CardContent>
        </Card>
      ) : !data || !options ? (
        <Card>
          <CardContent className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading analytics from DuckDB…
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Titles" value={String(data.totals.books)} icon={BookOpen} />
            <Kpi label="Members" value={String(data.totals.members)} icon={Users} />
            <Kpi label="Loans" value={String(data.totals.loans)} icon={Repeat} />
            <Kpi label="Active loans" value={String(data.totals.activeLoans)} icon={Activity} />
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <ChartCard
              title="Books by category"
              description="Histogram of titles per genre"
              icon={ChartColumn}
            >
              <EChart option={options.genreBooks} height={300} />
            </ChartCard>

            <ChartCard
              title="Rental frequency"
              description="Share of loans per genre"
              icon={ChartPie}
            >
              <EChart option={options.genreLoans} height={300} />
            </ChartCard>

            <ChartCard
              title="Stock level by week"
              description="Available copies vs. copies on loan · last 27 weeks"
              icon={ChartLine}
            >
              <EChart option={options.weeklyStock} height={300} />
            </ChartCard>

            <ChartCard
              title="Most read books"
              description="Pages vs. loans · bubble size = number of loans"
              icon={Activity}
            >
              <EChart option={options.mostRead} height={300} />
            </ChartCard>
          </div>
        </>
      )}
    </div>
  )
}

interface KpiProps {
  label: string
  value: string
  icon: LucideIcon
}

function Kpi({ label, value, icon: Icon }: KpiProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold tracking-tight tabular-nums">{value}</div>
      </CardContent>
    </Card>
  )
}

interface ChartCardProps {
  title: string
  description: string
  icon: LucideIcon
  children: ReactNode
}

function ChartCard({ title, description, icon: Icon, children }: ChartCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between space-y-0">
        <div className="space-y-1">
          <CardTitle className="text-base">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}
