import type { BookKey, RecordPayload } from '@/api/types'
import { copy } from '@/copy'
import { fmtUnits } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useStore } from '@/store'

// Five numbers for the book: how many graded, won and lost, the win rate against what the board said,
// units, and how the picks did against the closing line. Click for the whole record.
export function RecordStrip({ record, book }: { record: RecordPayload | undefined; book: BookKey }) {
  const set = useStore((s) => s.set)
  const s = record?.summary.find((x) => x.kind === 'prop' && x.by === 'book' && x.key === 'all' && x.book === book)
  const pct = (v: number | null | undefined, d = 1) => (v == null ? '' : `${(v * 100).toFixed(d)}%`)
  const cells: { label: string; value: string; sub?: string; tone?: string }[] = s
    ? [
        { label: copy.graded, value: String(s.n) },
        { label: copy.wonLost, value: `${s.won}-${s.lost}` },
        { label: copy.winRate, value: pct(s.rate, 0), sub: copy.boardSaid(pct(s.said, 0)), tone: s.rate >= s.said ? 'text-green' : '' },
        // A pick-em book prices nothing, so it has no units to count.
        { label: copy.units, value: s.units == null ? copy.noPrices : fmtUnits(s.units), tone: s.units == null ? 'text-dim text-sm font-normal' : s.units >= 0 ? 'text-green' : 'text-red' },
        { label: copy.atClose, value: pct(s.clv), sub: s.beat == null ? undefined : copy.beatClose(pct(s.beat, 0)), tone: (s.clv ?? 0) > 0 ? 'text-green' : '' },
      ]
    : []
  return (
    <button
      type="button"
      aria-label={copy.record}
      onClick={() => set({ view: 'record' })}
      className="grid w-full grid-cols-5 gap-2 border-t border-line px-6 py-3 text-left hover:bg-raised focus-visible:bg-raised"
    >
      {cells.length === 0 ? (
        <span className="col-span-5 text-sm text-muted">{copy.record}</span>
      ) : (
        cells.map((c) => (
          <span key={c.label} className="flex min-w-0 flex-col">
            <span className={cn('num truncate text-lg font-semibold leading-tight', c.tone)}>{c.value}</span>
            <span className="truncate text-2xs uppercase tracking-wide text-muted">{c.label}</span>
            {c.sub && <span className="truncate text-2xs text-dim">{c.sub}</span>}
          </span>
        ))
      )}
    </button>
  )
}
