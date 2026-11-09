import type { BookKey, LiveGame } from '@/api/types'
import { copy } from '@/copy'
import { fmtLine } from '@/lib/format'
import { picks } from '@/lib/games'
import { cn } from '@/lib/utils'
import { stateWord } from '@/lib/words'
import { stateTone } from './PickLines'

// The total and the spread turn on the next score, and so does any anytime touchdown leg.
export function NextScore({ live, book }: { live: LiveGame; book: BookKey }) {
  // A game frozen before the lines feature carries no lines at all.
  const markets = (live.lines?.markets ?? []).filter((m) => m.market === 'total' || m.market === 'spread')
  const tds = picks(live.books[book]?.legs ?? []).filter((l) => l.stat === 'anytime_td')
  if (markets.length === 0 && tds.length === 0) return null
  return (
    <section aria-label={copy.nextScore} className="flex flex-col gap-2 border-t border-line p-3">
      <h2 className="px-3 pt-1 text-xs font-medium uppercase tracking-wide text-muted">{copy.nextScore}</h2>
      <ul className="flex flex-col gap-1 px-3 text-sm">
        {markets.flatMap((m) => m.sides.map((s) => (
          <li key={`${m.market}-${s.side}`} className="flex items-baseline gap-2">
            <span className="num">{s.label}</span>
            {s.live && (
              <span className="num ml-auto flex items-baseline gap-2">
                {s.live.pace != null && <span className="text-muted">{copy.pace} {fmtLine(s.live.pace, 1)}</span>}
                <span className={cn('font-semibold', stateTone(s.live.state))}>{stateWord(s.live.state)}</span>
              </span>
            )}
          </li>
        )))}
        {tds.map((l) => (
          <li key={`${l.player_id}-td`} className="flex items-baseline gap-2">
            <span className="font-medium">{l.player}</span>
            <span className="num text-muted">{l.label}</span>
            {l.live && <span className={cn('num ml-auto font-semibold', stateTone(l.live.state))}>{stateWord(l.live.state)}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}
