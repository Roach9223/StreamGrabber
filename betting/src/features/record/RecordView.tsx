import { useMemo, useState } from 'react'
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp } from 'lucide-react'
import type { BookKey, RecordPayload, Side, Stat, Summary } from '@/api/types'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { copy } from '@/copy'
import { fmtUnits } from '@/lib/format'
import { cn } from '@/lib/utils'
import { sideWord, statWord } from '@/lib/words'

interface Props { record: RecordPayload | undefined; book: BookKey }

const KINDS = ['prop', 'stack', 'week'] as const
const GROUPS = ['book', 'stat', 'side', 'by', 'tier'] as const

const pct = (v: number | null | undefined, d = 1) => (v == null ? '' : `${(v * 100).toFixed(d)}%`)

// What a summary row's key means in words, by the thing it groups on.
function keyWord(s: Summary, book: BookKey) {
  switch (s.by) {
    case 'book': return copy.allPicks
    case 'stat': return statWord(s.key as Stat)
    case 'side': return sideWord(s.key as Side, book)
    case 'by': return copy.pricedBy[s.key] ?? s.key
    case 'tier': return copy.tiers[s.key as keyof typeof copy.tiers] ?? s.key
  }
}

const col = createColumnHelper<Summary & { group: string; what: string }>()

// The ledger for one kind of bet: the whole book first, then by stat, side, pricing and tier.
function Ledger({ rows, book }: { rows: Summary[]; book: BookKey }) {
  const [sorting, setSorting] = useState<SortingState>([])
  const data = useMemo(
    () =>
      [...rows]
        .sort((a, b) => GROUPS.indexOf(a.by) - GROUPS.indexOf(b.by) || b.n - a.n)
        .map((s) => ({ ...s, group: copy.groups[s.by], what: keyWord(s, book) })),
    [rows, book],
  )
  const columns = useMemo(
    () => [
      col.accessor('group', { header: copy.group, enableSorting: false, cell: (c) => <span className="text-muted">{c.getValue()}</span> }),
      col.accessor('what', { header: copy.what, enableSorting: false, cell: (c) => <span className="font-semibold">{c.getValue()}</span> }),
      col.accessor('n', { header: copy.graded, cell: (c) => <span className="num">{c.getValue()}</span> }),
      col.accessor((s) => s.won - s.lost, {
        id: 'wonLost',
        header: copy.wonLost,
        cell: (c) => <span className="num">{c.row.original.won}-{c.row.original.lost}</span>,
      }),
      col.accessor('rate', {
        header: copy.winRate,
        cell: (c) => (
          <span className="flex flex-col">
            <span className={cn('num', c.getValue() >= c.row.original.said ? 'text-green' : '')}>{pct(c.getValue(), 0)}</span>
            <span className="text-2xs text-dim">{copy.boardSaid(pct(c.row.original.said, 0))}</span>
          </span>
        ),
      }),
      col.accessor('units', {
        header: copy.units,
        sortUndefined: 'last',
        cell: (c) => {
          const u = c.getValue()
          return <span className={cn('num', u == null ? '' : u >= 0 ? 'text-green' : 'text-red')}>{fmtUnits(u)}</span>
        },
      }),
      col.accessor('clv', {
        header: copy.atClose,
        sortUndefined: 'last',
        cell: (c) => <span className={cn('num', (c.getValue() ?? 0) > 0 ? 'text-green' : '')}>{pct(c.getValue())}</span>,
      }),
      col.accessor('beat', { header: copy.beatCloseHead, sortUndefined: 'last', cell: (c) => <span className="num">{pct(c.getValue(), 0)}</span> }),
    ],
    [],
  )
  // A book that takes entries has no price on a single pick, so no units: say it once, not in a blank column.
  const hasUnits = data.some((s) => s.units != null)
  const table = useReactTable({
    data,
    columns,
    state: { sorting, columnVisibility: { units: hasUnits } },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    sortDescFirst: true,
  })
  return (
    <>
    {!hasUnits && <p className="text-sm text-muted">{copy.noUnits}</p>}
    <div className="overflow-x-auto rounded-md border border-line">
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id} className="border-line hover:bg-transparent">
              {hg.headers.map((h) => {
                const sorted = h.column.getIsSorted()
                const label = flexRender(h.column.columnDef.header, h.getContext())
                return (
                  <TableHead key={h.id} className={cn('h-9 text-xs text-muted', h.column.id !== 'group' && h.column.id !== 'what' && 'text-right')}>
                    {h.column.getCanSort() ? (
                      <button
                        type="button"
                        onClick={h.column.getToggleSortingHandler()}
                        aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
                        className="inline-flex items-center gap-1 hover:text-ink focus-visible:text-ink"
                      >
                        {label}
                        {sorted === 'desc' ? <ArrowDown className="size-3" aria-hidden /> : sorted === 'asc' ? <ArrowUp className="size-3" aria-hidden /> : null}
                      </button>
                    ) : (
                      label
                    )}
                  </TableHead>
                )
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((r, i, rows) => {
            // The group label shows once, on the first row of each group.
            const first = i === 0 || rows[i - 1].original.group !== r.original.group
            return (
              <TableRow key={r.id} className={cn('border-line hover:bg-raised', first && i > 0 && 'border-t-line-strong')}>
                {r.getVisibleCells().map((c) => (
                  <TableCell key={c.id} className={cn('py-2 text-sm', c.column.id !== 'group' && c.column.id !== 'what' && 'text-right')}>
                    {c.column.id === 'group' && !first ? null : flexRender(c.column.columnDef.cell, c.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
    </>
  )
}

// The record: how the picks have graded, the Dec 1 stop check in words, and a ledger per kind of bet.
export function RecordView({ record, book }: Props) {
  const summary = record?.summary ?? []
  const ud = summary.find((s) => s.kind === 'prop' && s.by === 'book' && s.key === 'all' && s.book === 'underdog')
  return (
    <div className="@container flex flex-col gap-6 p-6">
      <h2 className="text-lg font-semibold">{copy.record}</h2>
      <p role="status" className="max-w-prose text-sm text-muted">
        {copy.stopCheck(ud?.closed ?? 0, ud?.clv == null ? '·' : pct(ud.clv))}
      </p>
      {KINDS.map((kind) => {
        const rows = summary.filter((s) => s.kind === kind && s.book === book)
        return (
          <section key={kind} aria-label={copy.kinds[kind]} className="flex flex-col gap-2">
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{copy.kinds[kind]}</h3>
            {rows.length === 0 ? <p className="text-sm text-muted">{copy.noneGraded}</p> : <Ledger rows={rows} book={book} />}
          </section>
        )
      })}
    </div>
  )
}
