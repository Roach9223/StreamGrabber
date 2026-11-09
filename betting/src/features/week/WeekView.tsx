import { useState } from 'react'
import type { Board, BookKey, Game, Leg, LivePayload, RecordPayload } from '@/api/types'
import { copy } from '@/copy'
import { allGames, gameState, liveFor, picks } from '@/lib/games'
import { teamCode } from '@/lib/teams'
import { cn } from '@/lib/utils'
import { PickBrief } from '@/features/left/PickBrief'
import { PickLine } from '@/features/left/PickLines'
import { NoParlay, slipCount, TierCards } from '@/features/game/ParlaysTab'

interface Props { board: Board | undefined; live: LivePayload | undefined; book: BookKey; record: RecordPayload | undefined }

const TOP = 12
const TONE: Record<string, string> = { ok: 'text-green', warn: 'text-amber', bad: 'text-red' }

const short = (g: Game) => `${teamCode(g.away)} at ${teamCode(g.home)}`

// The week on the right: the strongest picks still to play, the week's parlays when there are any,
// and what the method has done in testing. The games themselves are listed on the left.
export function WeekView({ board, live, book, record }: Props) {
  const [open, setOpen] = useState<Leg | null>(null)
  const games = allGames(board, live)
  // A settled game's picks are record, not picks to make, so finals stay out of the ranking.
  const best = games
    .filter((g) => gameState(g, liveFor(live, g.game_id)) !== 'final')
    .flatMap((g) => picks((liveFor(live, g.game_id) ?? g).books[book]?.legs ?? []).map((leg) => ({ leg, game: g })))
    .sort((a, b) => b.leg.edge - a.leg.edge)
    .slice(0, TOP)
  const week = board?.books[book]?.week
  // A test of the pick'em book says nothing about the sportsbooks, and the other way round.
  const track = (board?.track ?? []).filter((t) => (book === 'underdog') === (t.book === 'underdog'))

  return (
    <div className="@container flex flex-col gap-6 p-6">
      <h2 className="text-lg font-semibold">{board ? copy.week(board.week) : copy.weekBug}</h2>

      <section aria-label={copy.bestPicks} className="flex flex-col gap-2">
        <h3 className="flex items-baseline text-xs font-medium uppercase tracking-wide text-muted">
          {copy.bestPicks}<span className="num ml-auto">{best.length || null}</span>
        </h3>
        {best.length === 0 ? (
          <p className="text-sm text-muted">{copy.noBestPicks}</p>
        ) : (
          <ul aria-label={copy.bestPicks} className="grid grid-cols-1 gap-x-6 @min-[900px]:grid-cols-2">
            {best.map(({ leg, game }) => (
              <li key={`${game.game_id}-${leg.player_id}-${leg.stat}`} className="border-t border-line">
                <PickLine leg={leg} tag={short(game)} onOpen={() => setOpen(leg)} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {(slipCount(week) > 0 || week?.why) && (
        <section aria-label={copy.weekCard} className="flex flex-col gap-2">
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{copy.weekCard}</h3>
          <NoParlay tiers={week} book={book} />
          <TierCards tiers={week} book={book} record={record} />
          {slipCount(week) > 0 && <p className="text-xs text-dim">{copy.weekNotGraded}</p>}
        </section>
      )}

      {track.length > 0 && (
        <section aria-label={copy.trackRecord} className="flex flex-col gap-2">
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{copy.trackRecord}</h3>
          <ul className="grid grid-cols-1 gap-3 @min-[900px]:grid-cols-3">
            {track.map((t) => (
              <li key={t.label} data-tone={t.tone} className="flex flex-col gap-1 rounded-md bg-panel p-4">
                <span className={cn('num text-2xl font-semibold leading-none', TONE[t.tone])}>{t.value}</span>
                <span className="text-sm font-semibold">{t.label}</span>
                <span className="text-xs text-muted">{t.note}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <PickBrief leg={open} book={book} onClose={() => setOpen(null)} />
    </div>
  )
}
