import type { BookKey, Line, Side } from '@/api/types'
import { Roll, useFlash } from '@/components/motion'
import { copy } from '@/copy'
import { Meter, stateTone } from '@/features/left/PickLines'
import { fmtChance, fmtLine, fmtPrice } from '@/lib/format'
import { cn } from '@/lib/utils'
import { sideWord, statShort, statWord, stateWord } from '@/lib/words'

// One priced line: the stat and our number, the line, both sides with the engine's side lit,
// teal when it carries an edge, and the count against the line once the game is on or over.
export function LineCell({ line, book, final }: { line: Line; book: BookKey; final?: boolean }) {
  const other = line.other ?? { win: 1 - line.win, price: null, edge: 0 }
  const sides: { side: Side; win: number; price: number | null; edge: number }[] = [
    { ...(line.side === 'over' ? line : other), side: 'over' as Side },
    { ...(line.side === 'under' ? line : other), side: 'under' as Side },
  ].filter((s) => line.other != null || s.side === line.side) // an anytime TD has one side; the other is not made up
  const lv = line.live
  const flash = useFlash(lv?.state)
  const settled = lv && (lv.state === 'won' || lv.state === 'lost' || lv.state === 'push')
  const done = final || settled
  // The engine prices this line but will not bet it: one-way price, long shot, too few books, a line
  // most books do not hang. It is shown for the price, so nothing is lit and nothing is teal.
  const skip = line.ok === false
  return (
    <div role="group" data-flash={flash ?? undefined} aria-label={`${line.player} ${statWord(line.stat).toLowerCase()} ${line.line}`} className="flex min-w-[148px] flex-col gap-1 rounded-sm bg-raised px-2.5 py-2">
      <div className="flex items-baseline justify-between gap-2 text-xs text-muted">
        <span>{statShort(line.stat)}</span>
        {line.pred != null && <span className="num">{copy.proj} {fmtLine(line.pred, 1)}</span>}
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="num text-lg font-semibold leading-none">{line.line}</span>
        {skip && <span title={line.flags?.join(' ')} className="text-2xs uppercase tracking-wide text-dim">{copy.notAPick}</span>}
      </div>
      <div className="flex flex-col gap-0.5 text-xs">
        {sides.map((s) => {
          const lit = s.side === line.side
          return (
            <div
              key={s.side}
              data-testid={lit && !skip ? 'lit' : undefined}
              className={cn('num flex items-baseline justify-between gap-2', skip ? 'text-muted' : lit ? (s.edge > 0 ? 'text-teal font-semibold' : 'text-ink font-semibold') : 'text-dim')}
            >
              <span>{sideWord(s.side, book)}</span>
              <span>{fmtChance(s.win)}</span>
              <span className="w-9 text-right">{fmtPrice(s.price)}</span>
            </div>
          )
        })}
      </div>
      {lv && lv.have != null && (
        <div className="mt-1 flex flex-col border-t border-line-strong pt-1">
          <div className="num flex items-baseline justify-between text-xs">
            <span><Roll value={lv.have} className="text-sm font-semibold text-ink" /> <span className="text-muted">{final ? copy.finalStat : copy.now}</span></span>
            {done
              ? <span className={stateTone(lv.state)}>{stateWord(lv.state)}</span>
              : lv.pace != null && <span className="text-muted">{copy.pace} {fmtLine(lv.pace, 1)}</span>}
          </div>
          <Meter have={lv.have} line={line.line} state={lv.state} />
        </div>
      )}
    </div>
  )
}
