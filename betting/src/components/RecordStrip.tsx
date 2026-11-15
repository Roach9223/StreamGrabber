import type { BookKey, RecordPayload } from '@/api/types'
import { copy } from '@/copy'
import { cn } from '@/lib/utils'
import { useStore } from '@/store'

// The book's season in one line: won, lost, how often. Everything else is one click away in the record.
export function RecordStrip({ record, book }: { record: RecordPayload | undefined; book: BookKey }) {
  const set = useStore((s) => s.set)
  const on = useStore((s) => s.view === 'record')
  const s = record?.summary.find((x) => x.kind === 'prop' && x.by === 'book' && x.key === 'all' && x.book === book)
  return (
    <button
      type="button"
      aria-label={copy.record}
      aria-pressed={on}
      onClick={() => set({ view: 'record' })}
      className={cn('flex w-full flex-wrap items-baseline gap-x-3.5 gap-y-1 whitespace-nowrap border-t border-line px-6 py-3 text-left text-sm hover:bg-raised focus-visible:bg-raised', on && 'bg-raised ring-2 ring-inset ring-ink')}
    >
      {s ? (
        <>
          <span className="flex w-full items-baseline text-xs font-medium uppercase tracking-wide text-muted">{copy.thisSeason(copy.books[book])}<span className="ml-auto text-sm font-normal normal-case tracking-normal">{copy.fullRecord} ›</span></span>
          <span className="num"><span className="text-lg font-semibold text-green">{s.won}</span> {copy.won}</span>
          <span className="num"><span className="text-lg font-semibold text-red">{s.lost}</span> {copy.lost}</span>
          <span className="num"><span className="text-lg font-semibold">{Math.round(s.rate * 100)}%</span> {copy.hit}</span>
        </>
      ) : (
        <span className="text-muted">{copy.record}</span>
      )}
      {!s && <span className="ml-auto text-muted">{copy.fullRecord} ›</span>}
    </button>
  )
}
