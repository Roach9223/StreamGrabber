import type { BookKey, Line, Side } from '@/api/types'
import { Roll, useFlash } from '@/components/motion'
import { copy } from '@/copy'
import { fmtChance, fmtLine, fmtPrice } from '@/lib/format'
import { cn } from '@/lib/utils'
import { sideWord, statShort, statWord } from '@/lib/words'

// One priced line: the stat and our number, the line, both sides with the engine's side lit,
// green when it carries an edge, and the count against the line once the game is on.
export function LineCell({ line, book }: { line: Line; book: BookKey }) {
  const sides: { side: Side; win: number; price: number | null; edge: number }[] = [
    { ...(line.side === 'over' ? line : line.other), side: 'over' as Side },
    { ...(line.side === 'under' ? line : line.other), side: 'under' as Side },
  ].filter((s) => s.price != null || s.win > 0) // an anytime TD has one side priced
  const lv = line.live
  const flash = useFlash(lv?.state)
  const pct = lv && lv.have != null ? Math.min(1, lv.have / Math.max(line.line, 0.5)) : null
  return (
    <div role="group" data-flash={flash ?? undefined} aria-label={`${line.player} ${statWord(line.stat).toLowerCase()} ${line.line}`} className="flex min-w-[148px] flex-col gap-1 rounded-sm bg-raised px-2.5 py-2">
      <div className="flex items-baseline justify-between gap-2 text-xs text-muted">
        <span>{statShort(line.stat)}</span>
        {line.pred != null && <span className="num">{copy.weSay} {fmtLine(line.pred, 1)}</span>}
      </div>
      <div className="num text-lg font-semibold leading-none">{line.line}</div>
      <div className="flex flex-col gap-0.5 text-xs">
        {sides.map((s) => {
          const lit = s.side === line.side
          return (
            <div
              key={s.side}
              data-testid={lit ? 'lit' : undefined}
              className={cn('num flex items-baseline justify-between gap-2', lit ? (s.edge > 0 ? 'text-green font-semibold' : 'text-ink font-semibold') : 'text-dim')}
            >
              <span>{sideWord(s.side, book)}</span>
              <span>{fmtChance(s.win)}</span>
              <span className="w-9 text-right">{fmtPrice(s.price)}</span>
            </div>
          )
        })}
      </div>
      {lv && lv.have != null && (
        <div className="mt-1 flex flex-col gap-1">
          <div className="num flex items-baseline justify-between text-xs">
            <span><Roll value={lv.have} className="text-sm font-semibold text-ink" /> <span className="text-muted">{copy.soFar}</span></span>
            {lv.pace != null && <span className="text-muted">{copy.pace} {fmtLine(lv.pace, 1)}</span>}
          </div>
          <div role="meter" aria-valuemin={0} aria-valuemax={line.line} aria-valuenow={lv.have} aria-label={`${lv.have} of ${line.line}`} className="h-1 w-full overflow-hidden rounded-sm bg-line-strong">
            <div className={cn('h-full', lv.state === 'won' || lv.state === 'ahead' ? 'bg-green' : lv.state === 'lost' ? 'bg-red' : 'bg-ink')} style={{ width: `${(pct ?? 0) * 100}%` }} />
          </div>
        </div>
      )}
    </div>
  )
}
