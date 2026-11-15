import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { BookKey } from '@/api/types'
import { copy } from '@/copy'
import { kickWord } from '@/components/Bug'
import { fmtAge } from '@/lib/format'
import { useStore } from '@/store'

const BOOKS: BookKey[] = ['underdog', 'draftkings', 'fanduel']

interface Props {
  week?: number
  linesPulled?: string | null
  nextPull?: string | null
  credits?: number
  stale?: boolean
  refreshing: boolean
  onRefresh: () => void
  canRefresh: boolean
}

export function Header({ week, linesPulled, nextPull, credits, stale, refreshing, onRefresh, canRefresh }: Props) {
  const book = useStore((s) => s.book)
  const set = useStore((s) => s.set)
  const age = linesPulled ? fmtAge((Date.now() - new Date(linesPulled).getTime()) / 60000) : null
  return (
    <header className="flex min-h-[60px] shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b border-line px-6 py-2">
      {/* The shell above the frame already shows "Betting"; this heads the document without doubling it. */}
      <h1 className="sr-only">{copy.title}</h1>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
        {week != null && <span>{copy.week(week)}</span>}
        {age && <span>{copy.linesAge(age)}</span>}
        {nextPull && <span>{copy.nextPull(kickWord(nextPull))}</span>}
        {credits != null && <span>{copy.credits(credits)}</span>}
        {stale && (
          <span className="rounded-sm border border-amber/60 px-1.5 py-px text-2xs font-medium uppercase tracking-wide text-amber">
            {copy.stale}
          </span>
        )}
      </p>
      <div className="ml-auto flex items-center gap-3">
        <ToggleGroup
          type="single"
          value={book}
          onValueChange={(v) => v && set({ book: v as BookKey })}
          aria-label="Sportsbook"
          className="rounded-sm border border-line-strong p-0.5"
        >
          {BOOKS.map((b) => (
            <ToggleGroupItem
              key={b}
              value={b}
              className="h-7 rounded-[3px] px-3 text-sm text-muted data-[state=on]:bg-raised data-[state=on]:text-ink"
            >
              {copy.books[b]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button variant="outline" size="sm" onClick={onRefresh} disabled={refreshing || !canRefresh} className="min-w-32">
          {refreshing && <Loader2 className="animate-spin" aria-hidden />}
          {refreshing ? copy.refreshing : copy.refresh}
        </Button>
      </div>
    </header>
  )
}
