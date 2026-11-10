import { useState } from 'react'
import type { Board, BookKey, Game, Leg, LivePayload, RecordPayload, WeekParlay } from '@/api/types'
import { copy } from '@/copy'
import { allGames, gameState, liveFor, picks } from '@/lib/games'
import { teamCode } from '@/lib/teams'
import { cn } from '@/lib/utils'
import { PickBrief } from '@/features/left/PickBrief'
import { PickLine } from '@/features/left/PickLines'
import { LegDots, NoParlay, ParlayCard, ParlayRecord, ParlayState, TierSections } from '@/features/game/ParlaysTab'
import { TIER_KEYS, gameTag, parlayNow, parlayUnits, slipCount } from '@/lib/parlay'

interface Props { board: Board | undefined; live: LivePayload | undefined; book: BookKey; record: RecordPayload | undefined }

const TOP = 12
const TONE: Record<string, string> = { ok: 'text-green', warn: 'text-amber', bad: 'text-red' }

const short = (g: Game) => `${teamCode(g.away)} at ${teamCode(g.home)}`

// A week parlay whose first leg has kicked off, as one line that opens to the full card.
function Started({ w, book, record }: { w: WeekParlay; book: BookKey; record: RecordPayload | undefined }) {
  const now = parlayNow(w.entry)
  return (
    <details className="group rounded-md bg-panel">
      <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-2.5 gap-y-1 px-4 py-2.5 text-sm hover:bg-raised">
        <span className="font-semibold">{copy.tiers[w.key]}</span>
        <span className="text-muted">{w.entry.kind}</span>
        {Object.keys(w.kickoffs).map((g) => <span key={g} className="num rounded-sm bg-raised px-1.5 text-2xs font-medium text-muted group-hover:bg-panel">{gameTag(g)}</span>)}
        <span className="num text-muted">{copy.pays(w.entry.pays)}</span>
        <LegDots tier={w.entry} />
        <ParlayState tier={w.entry} now={now} u={parlayUnits(w.entry, now, record, 'week', undefined, book, w.key)} />
      </summary>
      <ParlayCard tier={w.entry} tierKey={w.key} rank={1} kind="week" book={book} record={record} bare />
    </details>
  )
}

// The week on the right: the best parlays of the week by category, the ones already started, the
// strongest picks still to play, and what the method has done in testing. The games are listed on the left.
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
  // Kept by the engine as each stood before its first leg kicked off. Newest first, then by category.
  const started = (live?.week ?? [])
    .filter((w) => w.book === book && (!board || Number(w.week.split('_')[1]) === board.week))
    .sort((a, b) => b.first.localeCompare(a.first) || TIER_KEYS.indexOf(a.key) - TIER_KEYS.indexOf(b.key))
  // A test of the pick'em book says nothing about the sportsbooks, and the other way round.
  const track = (board?.track ?? []).filter((t) => (book === 'underdog') === (t.book === 'underdog'))

  return (
    <div className="@container flex flex-col gap-6 p-6">
      <h2 className="text-lg font-semibold">{board ? copy.week(board.week) : copy.weekBug}</h2>

      <section aria-label={copy.weekCard} className="flex flex-col gap-4">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{copy.weekCard}</h3>
        <ParlayRecord record={record} book={book} kind="week" />
        {slipCount(week) > 0 && <p className="text-sm text-muted">{copy.parlayRule}</p>}
        <NoParlay tiers={week} book={book} />
        <TierSections tiers={week} kind="week" book={book} record={record} tagged />
      </section>

      {started.length > 0 && (
        <section aria-label={copy.weekStarted} className="flex flex-col gap-2">
          <h3 className="flex items-baseline gap-3 text-xs font-medium uppercase tracking-wide text-muted">
            {copy.weekStarted}<span className="normal-case tracking-normal text-dim">{copy.weekStartedNote}</span><span className="num ml-auto">{started.length}</span>
          </h3>
          {started.map((w, i) => <Started key={`${w.key}-${w.first}-${i}`} w={w} book={book} record={record} />)}
        </section>
      )}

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
