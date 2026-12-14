import type { ReactNode } from 'react'
import { NavLink } from 'react-router'
import { ArrowLeftRight, CalendarRange, ChartColumn, ChevronDown, Database, FolderTree } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { LibraryLogo } from '@/components/LibraryLogo'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { useIsMobile } from '@/hooks/use-mobile'
import { cn } from '@/lib/utils'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

interface NavGroup {
  id: string
  label: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'data',
    label: 'Data',
    items: [
      { to: '/', label: 'SQL Studio', icon: Database, end: true },
      { to: '/visualization', label: 'VisualizationOfStatus', icon: ChartColumn },
    ],
  },
  {
    id: 'circulation',
    label: 'Circulation',
    items: [{ to: '/borrow-return', label: 'Borrow-Return', icon: ArrowLeftRight }],
  },
  {
    id: 'operations',
    label: 'Operations',
    items: [{ to: '/planner', label: 'Digitization Planner', icon: CalendarRange }],
  },
]

export function AppShell({ children }: { children: ReactNode }) {
  const isMobile = useIsMobile()

  if (isMobile) {
    return (
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <SidebarNav className="h-auto border-b" />
        <main className="min-w-0 flex-1 px-4 py-5">
          <div className="mx-auto w-full max-w-[1400px]">{children}</div>
        </main>
      </div>
    )
  }

  return (
    <div className="h-screen bg-background text-foreground">
      <ResizablePanelGroup orientation="horizontal" className="h-full">
        <ResizablePanel defaultSize="250px" minSize="180px" maxSize="380px">
          <SidebarNav />
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel className="min-w-0">
          <main className="h-full overflow-y-auto px-6 py-6">
            <div className="mx-auto w-full max-w-[1400px]">{children}</div>
          </main>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  )
}

function SidebarNav({ className }: { className?: string }) {
  return (
    <div className={cn('flex h-full flex-col bg-sidebar text-sidebar-foreground', className)}>
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-sidebar-border px-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <LibraryLogo className="h-5 w-5" />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-semibold tracking-tight">OptiData Studio</div>
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
            book-library demo
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4">
        <div className="flex items-center gap-1.5 px-2 text-[10px] font-medium uppercase tracking-widest text-muted-foreground">
          <FolderTree className="h-3 w-3" />
          Workspace
        </div>

        {NAV_GROUPS.map((group) => (
          <Collapsible key={group.id} defaultOpen className="space-y-1">
            <CollapsibleTrigger className="group flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">
              {group.label}
              <ChevronDown className="h-3.5 w-3.5 transition-transform group-data-[state=open]:rotate-180" />
            </CollapsibleTrigger>
            <CollapsibleContent className="ml-2 space-y-1 border-l border-sidebar-border pl-2">
              {group.items.map((item) => (
                <SidebarLink key={item.to} item={item} />
              ))}
            </CollapsibleContent>
          </Collapsible>
        ))}
      </nav>

      <div className="shrink-0 border-t border-sidebar-border px-4 py-3">
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            in-browser compute
          </span>
          <span className="font-mono">v0.1.0</span>
        </div>
      </div>
    </div>
  )
}

function SidebarLink({ item }: { item: NavItem }) {
  const Icon = item.icon
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors',
          isActive
            ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
            : 'text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
        )
      }
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{item.label}</span>
    </NavLink>
  )
}
