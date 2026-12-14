import { useEffect, useMemo, useState } from 'react'
import type { AsyncDuckDB } from '@duckdb/duckdb-wasm'
import {
  ArrowLeftRight,
  ChevronDown,
  Loader2,
  RotateCcw,
  Search,
  ShieldAlert,
  UserRound,
  Wallet,
  X,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  FINE_PER_DAY,
  getActiveLoans,
  getBooksAvailability,
  getMemberProfile,
  getRecentReturns,
  listMembers,
  markFinePaid,
  rentBooks,
  rentalFee,
  REPUTATION_BAND_COLORS,
  reputationRisk,
  returnLoan,
} from '@/lib/circulation'
import type {
  ActiveLoan,
  BookAvailability,
  MemberOption,
  MemberProfile,
  ReturnedLoan,
} from '@/lib/circulation'
import { getDatabase } from '@/lib/duckdb'
import { cn } from '@/lib/utils'

const YEAR_FILTERS: Record<string, (year: number) => boolean> = {
  all: () => true,
  '2020s': (year) => year >= 2020,
  '2000s': (year) => year >= 2000 && year < 2020,
  '1980s': (year) => year >= 1980 && year < 2000,
  classics: (year) => year < 1980,
}

interface Notice {
  kind: 'success' | 'error'
  text: string
}

export default function BorrowReturn() {
  const [database, setDatabase] = useState<AsyncDuckDB | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [members, setMembers] = useState<MemberOption[]>([])
  const [memberId, setMemberId] = useState<number | null>(null)
  const [profile, setProfile] = useState<MemberProfile | null>(null)
  const [activeLoans, setActiveLoans] = useState<ActiveLoan[]>([])
  const [recentReturns, setRecentReturns] = useState<ReturnedLoan[]>([])
  const [books, setBooks] = useState<BookAvailability[]>([])
  const [refreshToken, setRefreshToken] = useState(0)

  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [borrowDays, setBorrowDays] = useState('14')
  const [paymentMethod, setPaymentMethod] = useState('card')
  const [paid, setPaid] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [returnTarget, setReturnTarget] = useState<ActiveLoan | null>(null)
  const [returnFinePaid, setReturnFinePaid] = useState(false)

  const [search, setSearch] = useState('')
  const [genreFilter, setGenreFilter] = useState('all')
  const [publisherFilter, setPublisherFilter] = useState('all')
  const [yearFilter, setYearFilter] = useState('all')

  useEffect(() => {
    let cancelled = false
    getDatabase()
      .then(async (db) => {
        const memberList = await listMembers(db)
        if (cancelled) return
        setDatabase(db)
        setMembers(memberList)
        setMemberId((previous) => previous ?? memberList[0]?.memberId ?? null)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoadError(cause instanceof Error ? cause.message : String(cause))
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!database || memberId === null) return
    let cancelled = false
    const load = async () => {
      try {
        const nextProfile = await getMemberProfile(database, memberId)
        const nextLoans = await getActiveLoans(database, memberId)
        const nextReturns = await getRecentReturns(database, memberId)
        const nextBooks = await getBooksAvailability(database)
        if (cancelled) return
        setProfile(nextProfile)
        setActiveLoans(nextLoans)
        setRecentReturns(nextReturns)
        setBooks(nextBooks)
      } catch (cause) {
        if (!cancelled) setLoadError(cause instanceof Error ? cause.message : String(cause))
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [database, memberId, refreshToken])

  useEffect(() => {
    setSelected(new Set())
    setPaid(false)
    setNotice(null)
  }, [memberId])

  const genres = useMemo(() => [...new Set(books.map((book) => book.genre))].sort(), [books])
  const publishers = useMemo(
    () => [...new Set(books.map((book) => book.publisher))].sort(),
    [books],
  )

  const filteredBooks = useMemo(() => {
    const needle = search.trim().toLowerCase()
    const yearMatcher = YEAR_FILTERS[yearFilter] ?? YEAR_FILTERS.all
    return books.filter((book) => {
      if (genreFilter !== 'all' && book.genre !== genreFilter) return false
      if (publisherFilter !== 'all' && book.publisher !== publisherFilter) return false
      if (!yearMatcher(book.published)) return false
      if (!needle) return true
      const haystack =
        `${book.title} ${book.author} ${book.genre} ${book.publisher} ${book.isbn} ${book.published}`.toLowerCase()
      return haystack.includes(needle)
    })
  }, [books, search, genreFilter, publisherFilter, yearFilter])

  const groupedBooks = useMemo(() => {
    const groups = new Map<string, BookAvailability[]>()
    for (const book of filteredBooks) {
      const list = groups.get(book.genre) ?? []
      list.push(book)
      groups.set(book.genre, list)
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [filteredBooks])

  const booksById = useMemo(() => new Map(books.map((book) => [book.bookId, book])), [books])
  const selectedBooks = useMemo(
    () =>
      [...selected]
        .map((id) => booksById.get(id))
        .filter((book): book is BookAvailability => Boolean(book)),
    [selected, booksById],
  )
  const totalFee = selectedBooks.reduce((sum, book) => sum + rentalFee(book), 0)

  const days = Math.max(1, Math.min(90, Math.round(Number(borrowDays) || 14)))
  const dueDate = useMemo(() => {
    const date = new Date()
    date.setDate(date.getDate() + days)
    return date.toISOString().slice(0, 10)
  }, [days])

  const hasFilters = search !== '' || genreFilter !== 'all' || publisherFilter !== 'all' || yearFilter !== 'all'

  function resetFilters() {
    setSearch('')
    setGenreFilter('all')
    setPublisherFilter('all')
    setYearFilter('all')
  }

  function toggleBook(bookId: number, checked: boolean) {
    setSelected((previous) => {
      const next = new Set(previous)
      if (checked) next.add(bookId)
      else next.delete(bookId)
      return next
    })
  }

  function toggleGenre(items: BookAvailability[], checked: boolean) {
    setSelected((previous) => {
      const next = new Set(previous)
      for (const item of items) {
        if (item.available <= 0) continue
        if (checked) next.add(item.bookId)
        else next.delete(item.bookId)
      }
      return next
    })
  }

  async function handleRent() {
    if (!database || memberId === null || selectedBooks.length === 0 || !paid) return
    setBusy(true)
    setNotice(null)
    try {
      await rentBooks(database, memberId, selectedBooks.map((book) => book.bookId), days)
      setNotice({
        kind: 'success',
        text: `Rented ${selectedBooks.length} book(s) to ${profile?.name ?? 'member'} · $${totalFee.toFixed(2)} paid by ${paymentMethod}.`,
      })
      setSelected(new Set())
      setPaid(false)
      setRefreshToken((token) => token + 1)
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      setBusy(false)
    }
  }

  function openReturn(loan: ActiveLoan) {
    setReturnTarget(loan)
    setReturnFinePaid(loan.fine <= 0)
  }

  async function handleReturn() {
    const target = returnTarget
    if (!database || !target) return
    setBusy(true)
    try {
      await returnLoan(database, target.loanId, returnFinePaid || target.fine <= 0)
      setReturnTarget(null)
      setNotice({ kind: 'success', text: `Returned "${target.title}".` })
      setRefreshToken((token) => token + 1)
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      setBusy(false)
    }
  }

  async function handleMarkPaid(loanId: number) {
    if (!database) return
    try {
      await markFinePaid(database, loanId)
      setRefreshToken((token) => token + 1)
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : String(cause) })
    }
  }

  if (loadError) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-destructive">{loadError}</CardContent>
      </Card>
    )
  }

  if (!database || !profile) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading the circulation desk…
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Borrow &amp; Return</h1>
          <p className="text-sm text-muted-foreground">
            Check out requested titles, collect rental fees and process returns.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <UserRound className="h-4 w-4 text-muted-foreground" />
          <Select
            value={memberId !== null ? String(memberId) : undefined}
            onValueChange={(value) => setMemberId(Number(value))}
          >
            <SelectTrigger className="w-[230px]" aria-label="Borrower">
              <SelectValue placeholder="Select borrower" />
            </SelectTrigger>
            <SelectContent>
              {members.map((member) => (
                <SelectItem key={member.memberId} value={String(member.memberId)}>
                  {member.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <div className="flex min-w-[240px] items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-base font-semibold">
              {initials(profile.name)}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate font-semibold">{profile.name}</p>
                <Badge variant="outline">{profile.status}</Badge>
              </div>
              <p className="truncate text-xs text-muted-foreground">{profile.email}</p>
              <p className="text-xs text-muted-foreground">Member since {profile.joined}</p>
            </div>
          </div>
          <Separator orientation="vertical" className="hidden h-12 md:block" />
          <div className="flex flex-wrap gap-3">
            <Stat label="Active loans" value={String(profile.activeLoans)} />
            <Stat label="Overdue" value={String(profile.overdueLoans)} tone={profile.overdueLoans > 0 ? 'danger' : undefined} />
            <Stat label="Total loans" value={String(profile.totalLoans)} />
            <Stat label="Fines due" value={`$${profile.fineDue.toFixed(2)}`} tone={profile.fineDue > 0 ? 'danger' : undefined} />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Requested books</CardTitle>
              <CardDescription>
                Ask for titles, categories, publishers, publication years or ISBNs.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-3">
                <div className="relative sm:col-span-3">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search by book name, author, category, publisher, year or ISBN…"
                    className="pl-8"
                  />
                </div>
                <Select value={genreFilter} onValueChange={setGenreFilter}>
                  <SelectTrigger aria-label="Category filter">
                    <SelectValue placeholder="All categories" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All categories</SelectItem>
                    {genres.map((genre) => (
                      <SelectItem key={genre} value={genre}>
                        {genre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={publisherFilter} onValueChange={setPublisherFilter}>
                  <SelectTrigger aria-label="Publisher filter">
                    <SelectValue placeholder="All publishers" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All publishers</SelectItem>
                    {publishers.map((publisher) => (
                      <SelectItem key={publisher} value={publisher}>
                        {publisher}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={yearFilter} onValueChange={setYearFilter}>
                  <SelectTrigger aria-label="Publication year filter">
                    <SelectValue placeholder="All years" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All years</SelectItem>
                    <SelectItem value="2020s">2020 and later</SelectItem>
                    <SelectItem value="2000s">2000 – 2019</SelectItem>
                    <SelectItem value="1980s">1980 – 1999</SelectItem>
                    <SelectItem value="classics">Before 1980</SelectItem>
                  </SelectContent>
                </Select>
                <div className="flex items-center justify-between text-xs text-muted-foreground sm:col-span-3">
                  <span>{filteredBooks.length} title(s) match the request</span>
                  {hasFilters && (
                    <Button variant="ghost" size="sm" onClick={resetFilters}>
                      Reset filters
                    </Button>
                  )}
                </div>
              </div>

              <div className="max-h-[430px] overflow-y-auto rounded-md border">
                {groupedBooks.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    No books match this request.
                  </p>
                ) : (
                  groupedBooks.map(([genre, items]) => (
                    <GenreTree
                      key={genre}
                      genre={genre}
                      items={items}
                      selected={selected}
                      onToggleBook={toggleBook}
                      onToggleGenre={toggleGenre}
                    />
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-start justify-between space-y-0">
              <div className="space-y-1">
                <CardTitle className="text-base">Checkout</CardTitle>
                <CardDescription>Rental fees are collected before the books leave the desk.</CardDescription>
              </div>
              <Wallet className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent className="space-y-4">
              {selectedBooks.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Select available titles in the tree to build the final selection.
                </p>
              ) : (
                <ul className="divide-y rounded-md border">
                  {selectedBooks.map((book) => (
                    <li key={book.bookId} className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="min-w-0 truncate text-sm">{book.title}</span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">
                          ${rentalFee(book).toFixed(2)}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove ${book.title}`}
                          onClick={() => toggleBook(book.bookId, false)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="borrow-days" className="text-xs">
                    Borrow length (days)
                  </Label>
                  <Input
                    id="borrow-days"
                    type="number"
                    min={1}
                    max={90}
                    value={borrowDays}
                    onChange={(event) => setBorrowDays(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Due date</Label>
                  <div className="flex h-9 items-center rounded-md border px-3 text-sm text-muted-foreground">
                    {dueDate}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Payment method</Label>
                  <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="card">Card</SelectItem>
                      <SelectItem value="cash">Cash</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2.5">
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    Total rental fee
                  </div>
                  <div className="text-lg font-semibold tabular-nums">${totalFee.toFixed(2)}</div>
                </div>
                <div className="flex items-center gap-2">
                  <Label htmlFor="paid-switch" className="text-sm">
                    Paid
                  </Label>
                  <Switch
                    id="paid-switch"
                    checked={paid}
                    onCheckedChange={setPaid}
                    disabled={selectedBooks.length === 0}
                  />
                </div>
              </div>

              <Button
                className="w-full gap-2"
                onClick={handleRent}
                disabled={selectedBooks.length === 0 || !paid || busy}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowLeftRight className="h-4 w-4" />}
                Rent {selectedBooks.length > 0 ? `${selectedBooks.length} book(s)` : 'books'}
              </Button>

              {!paid && selectedBooks.length > 0 && (
                <p className="text-center text-xs text-muted-foreground">
                  Collect the rental fee and mark it paid to complete the checkout.
                </p>
              )}

              {notice && (
                <div
                  className={cn(
                    'rounded-md border px-3 py-2 text-xs',
                    notice.kind === 'success'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                      : 'border-destructive/40 bg-destructive/10 text-destructive',
                  )}
                >
                  {notice.text}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <ReputationCard profile={profile} />

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div className="space-y-1">
                <CardTitle className="text-base">Active loans &amp; returns</CardTitle>
                <CardDescription>
                  {activeLoans.length} book(s) currently out with {profile.name}.
                </CardDescription>
              </div>
              <RotateCcw className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {activeLoans.length === 0 ? (
                <p className="text-sm text-muted-foreground">No active loans for this member.</p>
              ) : (
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader className="bg-card">
                      <TableRow>
                        <TableHead>Book</TableHead>
                        <TableHead>Due</TableHead>
                        <TableHead className="text-right">Borrowed</TableHead>
                        <TableHead>Fine</TableHead>
                        <TableHead />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {activeLoans.map((loan) => (
                        <TableRow key={loan.loanId}>
                          <TableCell>
                            <div className="max-w-[160px] truncate text-sm font-medium">{loan.title}</div>
                            <div className="text-xs text-muted-foreground">{loan.genre}</div>
                          </TableCell>
                          <TableCell>
                            <div className="text-xs tabular-nums">{loan.dueDate}</div>
                            {loan.daysOverdue > 0 ? (
                              <Badge variant="destructive" className="mt-0.5">
                                {loan.daysOverdue}d overdue
                              </Badge>
                            ) : (
                              <Badge variant="secondary" className="mt-0.5">
                                on time
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">{loan.daysBorrowed} d</TableCell>
                          <TableCell>
                            {loan.fine > 0 ? (
                              <div className="flex flex-col items-start gap-0.5">
                                <span className="text-xs tabular-nums">${loan.fine.toFixed(2)}</span>
                                <Badge
                                  variant="outline"
                                  className={loan.finePaid ? 'text-emerald-500' : 'text-red-500'}
                                >
                                  {loan.finePaid ? 'paid' : 'unpaid'}
                                </Badge>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">–</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button size="sm" variant="outline" onClick={() => openReturn(loan)}>
                              Return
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

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent returns</CardTitle>
              <CardDescription>Returned loans and their fine status.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {recentReturns.length === 0 ? (
                <p className="text-sm text-muted-foreground">No returns yet for this member.</p>
              ) : (
                recentReturns.map((loan) => (
                  <div
                    key={loan.loanId}
                    className="flex items-center justify-between gap-3 rounded-md border px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm">{loan.title}</div>
                      <div className="text-xs text-muted-foreground">
                        returned {loan.returnDate} · {loan.daysLate > 0 ? `${loan.daysLate}d late` : 'on time'}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {loan.fine > 0 ? (
                        loan.finePaid ? (
                          <Badge variant="outline" className="text-emerald-500">
                            paid
                          </Badge>
                        ) : (
                          <>
                            <Badge variant="outline" className="text-red-500">
                              unpaid ${loan.fine.toFixed(2)}
                            </Badge>
                            <Button size="sm" variant="ghost" onClick={() => handleMarkPaid(loan.loanId)}>
                              Mark paid
                            </Button>
                          </>
                        )
                      ) : (
                        <Badge variant="secondary">no fine</Badge>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog
        open={returnTarget !== null}
        onOpenChange={(open) => {
          if (!open) setReturnTarget(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Return book</DialogTitle>
            <DialogDescription>{returnTarget?.title}</DialogDescription>
          </DialogHeader>
          {returnTarget && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Info label="Loan date" value={returnTarget.loanDate} />
                <Info label="Due date" value={returnTarget.dueDate} />
                <Info label="Days borrowed" value={`${returnTarget.daysBorrowed} days`} />
                <Info
                  label="Days overdue"
                  value={returnTarget.daysOverdue > 0 ? `${returnTarget.daysOverdue} days` : 'none'}
                />
              </div>
              <div className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Fine payment</p>
                  <p className="text-xs text-muted-foreground">
                    {returnTarget.fine > 0
                      ? `$${returnTarget.fine.toFixed(2)} outstanding ($${FINE_PER_DAY.toFixed(2)}/day)`
                      : 'No fine for this return'}
                  </p>
                </div>
                <Switch
                  checked={returnFinePaid}
                  onCheckedChange={setReturnFinePaid}
                  disabled={returnTarget.fine <= 0}
                  aria-label="Fine paid"
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReturnTarget(null)}>
              Cancel
            </Button>
            <Button onClick={handleReturn} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm return
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

interface GenreTreeProps {
  genre: string
  items: BookAvailability[]
  selected: Set<number>
  onToggleBook: (bookId: number, checked: boolean) => void
  onToggleGenre: (items: BookAvailability[], checked: boolean) => void
}

function GenreTree({ genre, items, selected, onToggleBook, onToggleGenre }: GenreTreeProps) {
  const selectable = items.filter((item) => item.available > 0)
  const selectedCount = selectable.filter((item) => selected.has(item.bookId)).length
  const allChecked = selectable.length > 0 && selectedCount === selectable.length
  const someChecked = selectedCount > 0 && !allChecked

  return (
    <Collapsible defaultOpen className="border-b last:border-b-0">
      <div className="flex items-center gap-2 px-3 py-2 hover:bg-muted/40">
        <Checkbox
          checked={allChecked ? true : someChecked ? 'indeterminate' : false}
          onCheckedChange={(value) => onToggleGenre(items, value === true)}
          disabled={selectable.length === 0}
          aria-label={`Select all ${genre}`}
        />
        <CollapsibleTrigger className="group flex flex-1 items-center justify-between text-left">
          <span className="flex items-center gap-2 text-sm font-medium">
            <span className="h-2 w-2 rounded-full bg-muted-foreground/50" />
            {genre}
            <span className="text-xs font-normal text-muted-foreground">
              {selectedCount}/{items.length}
            </span>
          </span>
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent>
        <ul className="space-y-0.5 border-t bg-muted/10 py-1">
          {items.map((book) => {
            const outOfStock = book.available <= 0
            const checked = selected.has(book.bookId)
            return (
              <li
                key={book.bookId}
                className={cn(
                  'flex items-start gap-2.5 px-5 py-1.5',
                  outOfStock
                    ? 'cursor-not-allowed bg-muted/20 opacity-60'
                    : 'cursor-pointer hover:bg-muted/40',
                )}
                onClick={() => {
                  if (!outOfStock) onToggleBook(book.bookId, !checked)
                }}
              >
                <Checkbox
                  className="mt-0.5"
                  checked={checked}
                  disabled={outOfStock}
                  onCheckedChange={(value) => onToggleBook(book.bookId, value === true)}
                  onClick={(event) => event.stopPropagation()}
                  aria-label={book.title}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className={cn('text-sm font-medium', outOfStock && 'text-red-500')}>
                      {book.title}
                    </span>
                    {outOfStock ? (
                      <span className="rounded-full bg-red-500/15 px-1.5 py-0.5 text-[10px] font-medium text-red-500">
                        Out of stock
                      </span>
                    ) : (
                      <span className="text-[10px] text-muted-foreground">
                        {book.available} of {book.copiesTotal} available
                      </span>
                    )}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {book.author} · {book.publisher} · {book.published} · ISBN {book.isbn}
                  </span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  ${rentalFee(book).toFixed(2)}
                </span>
              </li>
            )
          })}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

function ReputationCard({ profile }: { profile: MemberProfile }) {
  const reputation = reputationRisk(profile)
  const color = REPUTATION_BAND_COLORS[reputation.band]

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <div className="space-y-1">
          <CardTitle className="text-base">Borrower reputation</CardTitle>
          <CardDescription>Risk from overdue loans, late returns and unpaid fines.</CardDescription>
        </div>
        <ShieldAlert className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="flex gap-5">
          <div className="flex flex-col items-center gap-1.5">
            <span className="text-[10px] text-muted-foreground">High</span>
            <div
              className="relative w-3 rounded-full"
              style={{
                height: 170,
                background: 'linear-gradient(to top, #22c55e, #eab308, #f97316, #ef4444)',
              }}
            >
              <div
                className="absolute -left-1.5 h-0.5 w-6 rounded-full bg-foreground shadow"
                style={{ bottom: `${reputation.risk}%`, transform: 'translateY(50%)' }}
              />
            </div>
            <span className="text-[10px] text-muted-foreground">Low</span>
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
                <span className="text-sm font-semibold" style={{ color }}>
                  {reputation.label}
                </span>
              </div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="text-3xl font-semibold tabular-nums" style={{ color }}>
                  {reputation.risk}
                </span>
                <span className="text-xs text-muted-foreground">/ 100 risk</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Credit standing: {100 - reputation.risk} / 100
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Fact label="Late returns" value={`${profile.lateReturns} of ${profile.returnedLoans}`} />
              <Fact label="Avg. days late" value={profile.avgDaysLate.toFixed(1)} />
              <Fact label="Overdue now" value={String(profile.overdueLoans)} />
              <Fact label="Unpaid fines" value={`$${profile.fineDue.toFixed(2)}`} />
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border bg-muted/30 px-2.5 py-1.5">
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="text-sm font-medium tabular-nums">{value}</div>
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'danger' }) {
  return (
    <div className="rounded-md border bg-muted/30 px-3 py-2">
      <div className={cn('text-lg font-semibold tabular-nums', tone === 'danger' && 'text-red-500')}>
        {value}
      </div>
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
    </div>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border px-2.5 py-1.5">
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="text-sm font-medium tabular-nums">{value}</div>
    </div>
  )
}

function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}
