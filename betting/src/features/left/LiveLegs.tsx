import type { BookKey, Leg, LegState, LiveGame } from '@/api/types'
import { copy } from '@/copy'
import { fmtLine } from '@/lib/format'
import { picks } from '@/lib/games'
import { roleFor } from '@/lib/slots'
import { cn } from '@/lib/utils'
import { stateWord } from '@/lib/words'
import { PickLine } from './PickLines'

interface Props { live: LiveGame; book: BookKey }

export const stateTone = (s: LegState | undefined) =>
  s === 'won' || s === 'ahead' ? 'text-green' : s === 'lost' ? 'text-red' : s === 'behind' ? 'text-ink' : 'text-muted'

// The count and where it stands, in the words the engine grades with.
export function LegNow({ leg }: { leg: Leg }) {
  const lv = leg.live
  if (!lv) return null
  return (
    <span className="num mt-1 flex items-baseline gap-2 text-sm">
      <span className="text-base font-semibold">{lv.have ?? 0}</span>
      <span className="text-muted">{copy.soFar}</span>
      <span className={cn('font-semibold', stateTone(lv.state))}>{stateWord(lv.state)}</span>
      {lv.pace != null && lv.state !== 'won' && lv.state !== 'lost' && (
        <span className="ml-auto text-muted">{copy.pace} {fmtLine(lv.pace, 1)}</span>
      )}
    </span>
  )
}

export function LiveLegs({ live, book }: Props) {
  const gb = live.books[book]
  const legs = picks(gb?.legs ?? [])
  const lines = gb?.lines ?? []
  return (
    <section aria-label={copy.liveLegs} className="flex flex-col gap-2 p-3">
      <h2 className="px-3 pt-1 text-xs font-medium uppercase tracking-wide text-muted">{copy.liveLegs}</h2>
      {legs.length === 0 ? (
        <p className="px-3 py-2 text-sm">{copy.noPicks}</p>
      ) : (
        <ul aria-label={copy.liveLegs} className="flex flex-col">
          {legs.map((l) => (
            <li key={`${l.player_id}-${l.stat}-${l.line}`}>
              <PickLine leg={l} role={roleFor(lines, l)}>
                <LegNow leg={l} />
              </PickLine>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
