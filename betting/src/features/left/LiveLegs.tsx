import type { BookKey, Leg, LegState, LiveGame } from '@/api/types'
import { Roll, useFlash } from '@/components/motion'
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
  const flash = useFlash(lv?.state)
  if (!lv) return null
  return (
    <span data-flash={flash ?? undefined} className="num mt-1 flex items-baseline gap-2 rounded-sm text-sm">
      <Roll value={lv.have ?? 0} className="text-base font-semibold" />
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
  // Once the game is over the legs are graded: the heading says Final and carries the count.
  const over = live.live?.state === 'post'
  const title = over ? copy.final : copy.liveLegs
  const tally = over && gb?.record ? `${gb.record.won}-${gb.record.lost}` : null
  return (
    <section aria-label={title} className="flex flex-col gap-2 p-3">
      <h2 className="px-3 pt-1 text-xs font-medium uppercase tracking-wide text-muted">
        {title}{tally && <> <span className="num ml-1 normal-case tracking-normal text-ink">{tally}</span></>}
      </h2>
      {legs.length === 0 ? (
        <p className="px-3 py-2 text-sm">{copy.noPicks}</p>
      ) : (
        <ul aria-label={title} className="flex flex-col">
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
