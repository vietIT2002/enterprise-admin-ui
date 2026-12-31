# React and shadcn/ui: lists

Lists and tables with TanStack Table v8, TanStack Query v5 and nuqs. The setup, the app shell and the checklist are in `react-shadcn.md`: read both.

## Contents

- [DataTable with TanStack Table](#datatable-with-tanstack-table)
- [Table state in the URL](#table-state-in-the-url)
- [Loading, empty and error with TanStack Query](#loading-empty-and-error-with-tanstack-query)

## DataTable with TanStack Table

- **Columns.** Column ids are the API's sort keys (`sort=-created_at`), so accessor keys follow the API fields. Number columns set `meta: { align: 'right' }`, read by header and cell; declare `ColumnMeta<TData extends RowData, TValue>` with exactly the library's type parameters, or TypeScript rejects the merge. Single-currency amounts use `formatAmount`, dates a `<time>` in `tabular-nums`, statuses `StatusBadge` with a per-entity tone map (`permissions-audit.md`), missing values `EmptyValue` (`data-formatting.md`). Checkboxes get a 24×24px hit area from an `after:` inset [WCAG 2.5.8].
- **Server work.** `manualSorting`, `manualPagination` and `manualFiltering` leave the work to the server; `rowCount` passes the total. `sortDescFirst: false` makes the first click ascending and `enableSortingRemoval` (default) returns the third to the default sort [Primer]; `created_at` sets `sortDescFirst: true` so its cycle starts newest first.
- **Selection and bulk bar** (`tables.md`, `bulk-import-export.md`). `getRowId` keys `RowSelectionState` by record ID. Any page, size, sort, filter or search change clears the selection; unticking a row ends "all matching" and keeps the rest; with `allMatching` the request sends the filter, not IDs. The bar replaces the toolbar with the parts of `BulkBar` in `accessibility.md`: the count in `tabular-nums`, "Select all N matching" (then "Clear selection"), the `actions` slot, and Cancel, which clears the selection and focuses the header checkbox through a ref; a `role="status"` outside the bar announces the count. Here `actions` is a function: after a bulk run it calls `selectIds(failedIds)`, keeping the failed rows of this page selected, and starting a background job calls `clear()`.
- **Menus.** The Columns menu has a `DropdownMenuCheckboxItem` per hideable column (`onSelect` prevented so it stays open) and reads "Columns (1 hidden)"; reordering needs `columnOrder` state and Move up / Move down items (`tables.md`). Each row has one ⋯ menu named "Actions for order DH-1043", disabled while rows are selected, destructive item last. Links are the router's `Link` (through `asChild` in shadcn parts), so the leave guard sees them.

```tsx
import type { Ref } from 'react'
import { Link } from 'react-router'
import type { ColumnDef, RowData } from '@tanstack/react-table'
import { Ban, Ellipsis, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { EmptyValue } from '@/components/empty-value'
import { StatusBadge, type StatusTone } from '@/components/status-badge'
import { formatAmount, formatDate, formatDateTime } from '@/lib/format'
declare module '@tanstack/react-table' { interface ColumnMeta<TData extends RowData, TValue> { align?: 'left' | 'right' } }
export type Order = { id: string; number: string; customer: string; status: string; created_at: string; total: number; updated_at: string | null }
const orderStatus: Record<string, StatusTone> = { Pending: 'info', Shipping: 'info', Delivered: 'success', Late: 'danger', Cancelled: 'danger' } // DESIGN.md
const hit = 'relative after:absolute after:-inset-1', when = (iso: string, text: string) => <time dateTime={iso} className="tabular-nums">{text}</time>
export const orderColumns = (locale: string, timeZone: string, headerCheckbox: Ref<HTMLButtonElement>): ColumnDef<Order>[] => [
  { id: 'select', enableSorting: false, enableHiding: false,
    header: ({ table }) => <Checkbox ref={headerCheckbox} className={hit} aria-label="Select all rows on this page" onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)}
      checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && 'indeterminate')} />,
    cell: ({ row }) => <Checkbox className={hit} aria-label={`Select order ${row.original.number}`} checked={row.getIsSelected()} onCheckedChange={(v) => row.toggleSelected(!!v)} /> },
  { accessorKey: 'number', header: 'Order no.', enableHiding: false, cell: ({ row }) => <Link to={`/orders/${row.original.id}`} className="text-primary hover:underline">{row.original.number}</Link> },
  { accessorKey: 'customer', header: 'Customer' },
  { accessorKey: 'status', header: 'Status', enableSorting: false, cell: ({ getValue }) => { const s = getValue<string>(); return <StatusBadge tone={orderStatus[s]}>{s}</StatusBadge> } },
  { accessorKey: 'created_at', header: 'Created', sortDescFirst: true, cell: ({ getValue }) => when(getValue<string>(), formatDate(getValue<string>(), locale, timeZone)) },
  { accessorKey: 'total', header: 'Total (VND)', meta: { align: 'right' }, cell: ({ getValue }) => formatAmount(getValue<number>(), 'VND', locale) },
  { accessorKey: 'updated_at', header: 'Last changed', cell: ({ getValue }) => { const v = getValue<string | null>(); return v ? when(v, formatDateTime(v, locale, timeZone)) : <EmptyValue /> } },
  { id: 'actions', enableSorting: false, enableHiding: false, meta: { align: 'right' }, header: () => <span className="sr-only">Actions</span>,
    cell: ({ row, table }) => <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={`Actions for order ${row.original.number}`}
      disabled={table.getSelectedRowModel().rows.length > 0}><Ellipsis /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end"><DropdownMenuItem asChild><Link to={`/orders/${row.original.id}/edit`}><Pencil aria-hidden="true" />Edit</Link></DropdownMenuItem>
        <DropdownMenuSeparator /><DropdownMenuItem variant="destructive"><Ban aria-hidden="true" />Cancel order</DropdownMenuItem></DropdownMenuContent></DropdownMenu> },
]
```

```tsx
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { flexRender, functionalUpdate, getCoreRowModel, useReactTable, type RowSelectionState, type VisibilityState } from '@tanstack/react-table'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { formatNumber } from '@/lib/format'
import { orderColumns, type Order } from './columns'
import { fromSorting, pageSizes, toSorting, useOrderFilters, useOrderParams } from './order-params'
const align = (a?: string) => (a === 'right' ? 'text-right tabular-nums' : 'text-left'), ariaSort = { asc: 'ascending', desc: 'descending' } as const
export type BulkSelection = { ids: string[]; allMatching: boolean; selectIds: (ids: string[]) => void; clear: () => void }
type Props = { data: Order[]; rowCount: number; locale: string; timeZone: string; busy: boolean; stateBody?: (cols: number) => ReactNode
  actions?: (s: BulkSelection) => ReactNode; children?: ReactNode }
export function OrdersTable({ data, rowCount, locale, timeZone, busy, stateBody, actions, children }: Props) {
  const [params, setParams] = useOrderParams(), headerCheckbox = useRef<HTMLButtonElement>(null)
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({}), [allMatching, setAllMatching] = useState(false)
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({ updated_at: false })
  useEffect(() => { setRowSelection({}); setAllMatching(false) }, [JSON.stringify(params)]) // page, size, sort, filter or search changed
  const columns = useMemo(() => orderColumns(locale, timeZone, headerCheckbox), [locale, timeZone]), sorting = toSorting(params.sort)
  const table = useReactTable({ data, columns, rowCount, getRowId: (r) => r.id, getCoreRowModel: getCoreRowModel(),
    manualSorting: true, manualPagination: true, manualFiltering: true, sortDescFirst: false, enableMultiSort: false,
    state: { sorting, rowSelection, columnVisibility }, onColumnVisibilityChange: setColumnVisibility,
    onSortingChange: (u) => setParams({ sort: fromSorting(functionalUpdate(u, sorting)), page: null }),
    onRowSelectionChange: (u) => { setAllMatching(false); setRowSelection(u) } }) // unticking a row ends "all matching"
  const ids = table.getSelectedRowModel().rows.map((r) => r.id), n = allMatching ? rowCount : ids.length, fmt = (v: number) => formatNumber(v, locale)
  const text = n === 0 ? '' : allMatching ? `All ${fmt(n)} matching selected` : `${fmt(n)} selected`
  const clear = () => { table.resetRowSelection(); headerCheckbox.current?.focus() } // the bar unmounts
  const selectIds = (failed: string[]) => { setAllMatching(false); setRowSelection(Object.fromEntries(failed.filter((id) => data.some((r) => r.id === id)).map((id) => [id, true]))) }
  const hideable = table.getAllLeafColumns().filter((c) => c.getCanHide()), hidden = hideable.filter((c) => !c.getIsVisible()).length
  return (
    <div className="rounded-md border border-border bg-card"><p role="status" className="sr-only">{text}</p>
      {n > 0 ? <div className="flex h-10 items-center gap-3 border-b border-border bg-accent px-3 text-sm text-accent-foreground">
        <span className="tabular-nums">{text}</span>
        {(allMatching || (table.getIsAllPageRowsSelected() && rowCount > data.length)) && <Button variant="link" size="sm" // one element, so focus stays
          onClick={allMatching ? clear : () => setAllMatching(true)}>{allMatching ? 'Clear selection' : `Select all ${fmt(rowCount)} matching`}</Button>}
        {actions?.({ ids, allMatching, selectIds, clear })}<Button variant="ghost" size="sm" className="ml-auto" onClick={clear}>Cancel</Button></div>
      : <div className="flex h-10 items-center justify-end border-b border-border px-3"><DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="outline" size="sm">Columns{hidden > 0 && ` (${hidden} hidden)`}</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">{hideable.map((c) => <DropdownMenuCheckboxItem key={c.id} checked={c.getIsVisible()}
            onCheckedChange={(v) => c.toggleVisibility(!!v)} onSelect={(e) => e.preventDefault()}>{String(c.columnDef.header)}</DropdownMenuCheckboxItem>)}</DropdownMenuContent>
        </DropdownMenu></div>}
      <Table aria-label="Orders" aria-busy={busy} className={cn(busy && 'opacity-60')}>
        <TableHeader>{table.getHeaderGroups().map((hg) => <TableRow key={hg.id}>{hg.headers.map((h) => {
          const a = h.column.columnDef.meta?.align, s = h.column.getIsSorted(), label = flexRender(h.column.columnDef.header, h.getContext())
          const Icon = s === 'asc' ? ArrowUp : ArrowDown; return <TableHead key={h.id} aria-sort={s ? ariaSort[s] : undefined} className={cn('h-10 px-3', align(a))}>{h.column.getCanSort()
            ? <button type="button" onClick={h.column.getToggleSortingHandler()} className={cn('inline-flex min-h-6 items-center gap-1', a === 'right' && 'flex-row-reverse text-right')}>
                {label}{s && <Icon className="size-4" aria-hidden="true" />}</button> : label}</TableHead> })}</TableRow>)}</TableHeader>
        {stateBody ? stateBody(table.getVisibleLeafColumns().length) : <TableBody>{table.getRowModel().rows.map((row) => (
          <TableRow key={row.id} data-state={row.getIsSelected() && 'selected'} className="h-10">{row.getVisibleCells().map((c) => (
            <TableCell key={c.id} className={cn('px-3 py-1', align(c.column.columnDef.meta?.align))}>{flexRender(c.column.columnDef.cell, c.getContext())}</TableCell>))}</TableRow>))}</TableBody>}
      </Table>{children}
    </div>)
}
export function OrdersPagination({ rowCount, locale }: { rowCount: number; locale: string }) {
  const { params: { page, size }, setPage, setSize } = useOrderFilters(), fmt = (v: number) => formatNumber(v, locale)
  return (<div className="flex h-10 items-center gap-2 border-t border-border px-3 text-sm">
    <span className="mr-auto tabular-nums">{fmt((page - 1) * size + 1)}–{fmt(Math.min(page * size, rowCount))} of {fmt(rowCount)}</span>
    <Select value={String(size)} onValueChange={(v) => setSize(Number(v))}><SelectTrigger size="sm" aria-label="Rows per page"><SelectValue /></SelectTrigger>
      <SelectContent>{pageSizes.map((s) => <SelectItem key={s} value={String(s)}>{fmt(s)} per page</SelectItem>)}</SelectContent></Select>
    <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
    <Button variant="outline" size="sm" disabled={page * size >= rowCount} onClick={() => setPage(page + 1)}>Next</Button></div>)
}
```

## Table state in the URL

- Page, size, sort, filters and search live in the URL (`filters-search.md`) through nuqs `useQueryStates`; Next `useSearchParams` with `router.replace` works too (`useListParams` in `filters-search.md`). nuqs v2 drops values equal to their default, and `null` removes a key. A page or size that cannot exist falls back to the default, and `usePageInRange` replaces a page past the end with the last one. Repeated keys (`?status=late&status=shipping`) need `parseAsNativeArrayOf` (nuqs 2.7+); `parseAsArrayOf` writes one comma-separated value.
- A filter, search or size change also sets `page: null`, which is page 1. Typing and filters replace the history entry; page changes push one so Back works. `OrdersPagination` above calls `setPage` and `setSize`.

```tsx
import { useEffect } from 'react'
import { createParser, parseAsNativeArrayOf, parseAsNumberLiteral, parseAsString, useQueryStates } from 'nuqs'
import type { SortingState } from '@tanstack/react-table'
export const pageSizes = [25, 50, 100]
const parseAsPage = createParser({ parse: (v) => (/^[1-9]\d*$/.test(v) ? Number(v) : null), serialize: String }) // 0, -3, 2.5 and abc are page 1
export const orderParams = { page: parseAsPage.withDefault(1), size: parseAsNumberLiteral(pageSizes).withDefault(50), sort: parseAsString.withDefault('-created_at'),
  q: parseAsString.withDefault(''), status: parseAsNativeArrayOf(parseAsString) } // status defaults to []
export const useOrderParams = () => useQueryStates(orderParams, { history: 'replace' })
export const toSorting = (sort: string): SortingState => [{ id: sort.replace(/^-/, ''), desc: sort.startsWith('-') }]
export const fromSorting = (s: SortingState) => (s[0] ? `${s[0].desc ? '-' : ''}${s[0].id}` : null) // null: default sort
export function useOrderFilters() {
  const [params, setParams] = useOrderParams()
  return { params, filtered: params.q !== '' || params.status.length > 0,
    setSearch: (q: string) => setParams({ q: q || null, page: null }), // call 300ms after typing stops
    setStatus: (status: string[]) => setParams({ status, page: null }), setSize: (size: number) => setParams({ size, page: null }),
    setPage: (page: number) => setParams({ page }, { history: 'push' }),
    clearAll: () => setParams({ q: null, status: null, page: null }) } // keeps sort and size
}
// An old link, or the last row of the last page was deleted: go to the last page. Pass the total once it is known.
export function usePageInRange(total?: number) {
  const [{ page, size }, setParams] = useOrderParams(), last = total === undefined ? page : Math.max(1, Math.ceil(total / size))
  useEffect(() => { if (page > last) setParams({ page: last }) }, [page, last])
}
```

## Loading, empty and error with TanStack Query

- `isPending` renders skeleton rows; `isError` without data renders what failed and Retry (`refetch`); a total of 0 is first use without filters and no results with them (`filters-search.md`). The header stays and the message spans the body (`tables.md`); `EmptyState` and `TableSkeleton` are the `feedback-states.md` components.
- In Query v5, `placeholderData: keepPreviousData` shows the previous rows only while the new page, sort or filter is pending, dimmed through `isPlaceholderData`; if that fetch fails, `data` is gone and the full error state shows. A failed background refetch keeps `data`: the rows stay dimmed under an error line with Retry. The summary line is the always-rendered `role="status"` in `tabular-nums`, so counts and errors are announced. Its plural follows the language of the copy, not the number locale: `Intl.PluralRules('vi-VN')` always answers `other`.

```tsx
import type { ReactNode } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { CircleAlert, SearchX, ShoppingCart } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TableBody, TableCell, TableRow } from '@/components/ui/table'
import { EmptyState, TableSkeleton } from '@/components/data-states'
import { formatMoney, formatNumber } from '@/lib/format'
import { OrdersPagination, OrdersTable } from './orders-table'
import { useOrderFilters, usePageInRange } from './order-params'
import { fetchOrders } from './api' // resolves { rows, total, sum, currency }
const copyPlural = new Intl.PluralRules('en') // the copy is English; with i18n, use its plural messages instead
const Message = ({ cols, children }: { cols: number; children: ReactNode }) => <TableBody><TableRow className="hover:bg-transparent"><TableCell colSpan={cols}>{children}</TableCell></TableRow></TableBody>
export function OrdersList({ locale, timeZone, onCreate }: { locale: string; timeZone: string; onCreate: () => void }) {
  const { params, filtered, clearAll } = useOrderFilters()
  const { data, isPending, isError, isPlaceholderData, refetch } = useQuery({ queryKey: ['orders', params], queryFn: () => fetchOrders(params), placeholderData: keepPreviousData })
  usePageInRange(isPlaceholderData ? undefined : data?.total)
  const retry = <Button variant="outline" size="sm" onClick={() => refetch()}>Retry</Button>
  const stateBody = isPending || (data?.total && !data.rows.length) ? (cols: number) => <TableSkeleton columns={Array.from({ length: cols }, () => null)} />
    : isError && !data ? (cols: number) => <Message cols={cols}><div className="my-4 flex items-center gap-3 rounded-md bg-danger-subtle px-4 py-3 text-sm text-danger-subtle-foreground"><CircleAlert className="size-4 shrink-0" aria-hidden="true" />Couldn't load orders. Check your connection and try again.{retry}</div></Message>
    : data?.total === 0 ? (cols: number) => <Message cols={cols}>{filtered ? <EmptyState variant="no-results" icon={SearchX} entity="orders" onClear={clearAll} />
        : <EmptyState variant="first-use" icon={ShoppingCart} entity="orders" description="Orders from every channel appear here." actionLabel="Create order" onAction={onCreate} />}</Message>
    : undefined
  const count = (n: number) => `${formatNumber(n, locale)} ${copyPlural.select(n) === 'one' ? 'order' : 'orders'}`
  const summary = isError ? (data ? "Couldn't refresh orders. The rows below may be out of date." : "Couldn't load orders.")
    : !data || (data.total === 0 && !filtered) ? '' : data.total === 0 ? 'No orders match' : `${count(data.total)} · ${formatMoney(data.sum, data.currency, locale)}`
  return (<section className="space-y-2">
    <div className="flex min-h-8 items-center gap-3"><p role="status" className="text-sm tabular-nums text-muted-foreground">{summary}</p>{isError && data && retry}</div>
    <OrdersTable data={data?.rows ?? []} rowCount={data?.total ?? 0} locale={locale} timeZone={timeZone} busy={isPlaceholderData || (isError && !!data)} stateBody={stateBody}>
      {!!data?.rows.length && <OrdersPagination rowCount={data.total} locale={locale} />}</OrdersTable>
  </section>)
}
```
