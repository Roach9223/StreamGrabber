import type { BookKey, LiveGame } from '@/api/types'
import { copy } from '@/copy'
import { picks } from '@/lib/games'
import { statShort, stateWord } from '@/lib/words'
import { cn } from '@/lib/utils'
import { stateTone } from './PickLines'

// Which of your legs the offense with the ball can move right now.
export function DriveTouches({ live, book }: { live: LiveGame; book: BookKey }) {
  const team = live.situation?.team
  if (!team) return null
  const legs = picks(live.books[book]?.legs ?? []).filter((l) => l.team === team).slice(0, 6)
  return (
    <section aria-label={copy.driveTouches} className="flex flex-col gap-2 border-t border-line p-3">
      <h2 className="px-3 pt-1 text-xs font-medium uppercase tracking-wide text-muted">{copy.driveTouches}</h2>
      {legs.length === 0 ? (
        <p className="px-3 text-sm text-muted">{copy.nothingThisDrive}</p>
      ) : (
        <ul className="flex flex-col gap-1 px-3 text-sm">
          {legs.map((l) => (
            <li key={`${l.player_id}-${l.stat}-${l.line}`} className="flex items-baseline gap-2">
              <span className="truncate font-medium">{l.player}</span>
              <span className="num truncate text-muted">{l.label}</span>
              {l.live && (
                <span className="num ml-auto shrink-0">
                  {l.live.have ?? 0} {statShort(l.stat)}{' '}
                  <span className={cn('font-semibold', stateTone(l.live.state))}>{stateWord(l.live.state)}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
