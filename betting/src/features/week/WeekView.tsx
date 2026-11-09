import { useState } from 'react'
import type { Board, BookKey, Game, Leg, LivePayload } from '@/api/types'
import { stateLine } from '@/components/Bug'
import { Button } from '@/components/ui/button'
import { copy } from '@/copy'
import { allGames, bugCount, gameState, liveFor, picks } from '@/lib/games'
import { nick, teamCode } from '@/lib/teams'
import { cn } from '@/lib/utils'
import { PickBrief } from '@/features/left/PickBrief'
import { PickLine } from '@/features/left/PickLines'
import { TierCards } from '@/features/game/PicksTab'
import { useStore } from '@/store'

interface Props { board: Board | undefined; live: LivePayload | undefined; book: BookKey }

const TOP = 12
const TONE: Record<string, string> = { ok: 'text-green', warn: 'text-amber', bad: 'text-red' }

const short = (g: Game) => `${teamCode(g.away)} at ${teamCode(g.home)}`

// The week at a glance: the strongest picks across every game, the week's slip, each game as a row,
// and what the method has done before, so the numbers above read with the right amount of trust.
export function WeekView({ board, live, book }: Props) {
  const set = useStore((s) => s.set)
  const [open, setOpen] = useState<Leg | null>(null)
  const games = allGames(board, live)
  // A settled game's picks are record, not picks to make, so finals stay out of the ranking.
  const best = games
    .filter((g) => gameState(g, liveFor(live, g.game_id)) !== 'final')
    .flatMap((g) => picks((liveFor(live, g.game_id) ?? g).books[book]?.legs ?? []).map((leg) => ({ leg, game: g })))
    .sort((a, b) => b.leg.edge - a.leg.edge)
    .slice(0, TOP)
  const week = board?.books[book]?.week
  const track = board?.track ?? []

  return (
    <div className="@container flex flex-col gap-6 p-6">
      <h2 className="text-lg font-semibold">{board ? copy.week(board.week) : copy.weekBug}</h2>

      <section aria-label={copy.bestPicks} className="flex flex-col gap-2">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{copy.bestPicks}</h3>
        {best.length === 0 ? (
          <p className="text-sm text-muted">{copy.noBestPicks}</p>
        ) : (
          <ul aria-label={copy.bestPicks} className="grid grid-cols-1 gap-1 @min-[900px]:grid-cols-2">
            {best.map(({ leg, game }) => (
              <li key={`${game.game_id}-${leg.player_id}-${leg.stat}`}>
                <PickLine leg={leg} role={short(game)} onOpen={() => setOpen(leg)} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label={copy.weekCard} className="flex flex-col gap-2">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{copy.weekCard}</h3>
        {week && (Object.values(week).some((t) => t && typeof t === 'object') || week.why) ? (
          <TierCards tiers={week} />
        ) : (
          <p className="text-sm text-muted">{copy.noParlays}</p>
        )}
      </section>

      <section aria-label={copy.byGame} className="flex flex-col gap-2">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{copy.byGame}</h3>
        <ul aria-label={copy.byGame} className="grid grid-cols-1 gap-1 @min-[900px]:grid-cols-2">
          {games.map((g) => {
            const lv = liveFor(live, g.game_id)
            const state = gameState(g, lv)
            return (
              <li key={g.game_id}>
                <button
                  type="button"
                  onClick={() => set({ view: 'game', gameId: g.game_id })}
                  className="flex w-full items-baseline gap-3 rounded-sm px-3 py-2 text-left hover:bg-raised focus-visible:bg-raised"
                >
                  <span className="truncate font-semibold">{nick(teamCode(g.away))} at {nick(teamCode(g.home))}</span>
                  <span className={cn('num shrink-0 text-sm', state === 'live' ? 'text-amber' : 'text-muted')}>{stateLine(g, lv, state)}</span>
                  <span className="num ml-auto shrink-0 text-sm text-muted">{bugCount(g, book, lv)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <section aria-label={copy.trackRecord} className="flex flex-col gap-2">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{copy.trackRecord}</h3>
        <ul className="grid grid-cols-1 gap-3 @min-[900px]:grid-cols-3">
          {track.map((t) => (
            <li key={t.label} data-tone={t.tone} className="flex flex-col gap-1 rounded-md bg-panel p-4">
              <span className={cn('num text-2xl font-semibold leading-none', TONE[t.tone])}>{t.value}</span>
              <span className="text-sm">{t.label}</span>
              <span className="text-xs text-muted">{t.note}</span>
            </li>
          ))}
        </ul>
        <div>
          <Button variant="outline" size="sm" onClick={() => set({ view: 'record' })}>{copy.seeRecord}</Button>
        </div>
      </section>

      <PickBrief leg={open} book={book} onClose={() => setOpen(null)} />
    </div>
  )
}
