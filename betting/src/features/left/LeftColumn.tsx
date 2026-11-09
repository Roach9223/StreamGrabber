import type { BookKey, Game, LiveGame, LivePayload, RecordPayload } from '@/api/types'
import { kickWord, stateLine } from '@/components/Bug'
import { Roll } from '@/components/motion'
import { RecordStrip } from '@/components/RecordStrip'
import { copy } from '@/copy'
import { gameState, liveFor } from '@/lib/games'
import { teamCode, teamColor } from '@/lib/teams'
import { cn } from '@/lib/utils'
import { useStore } from '@/store'
import { DriveTouches } from './DriveTouches'
import { NextScore } from './NextScore'
import { PickLines } from './PickLines'
import { Situation } from './Situation'

// The game's scoreboard: both teams, the score once there is one, and where the game stands.
export function Scoreboard({ game, live, state }: { game: Game; live: LiveGame | undefined; state: 'pre' | 'live' | 'final' }) {
  const sc = state !== 'pre' && live?.live ? live.live : null
  const rows = [
    { name: game.away, score: sc?.away.score, lost: state === 'final' && sc ? sc.away.score < sc.home.score : false },
    { name: game.home, score: sc?.home.score, lost: state === 'final' && sc ? sc.home.score < sc.away.score : false },
  ]
  const b = game.brief
  return (
    <section aria-label={`${game.away} at ${game.home}`} className="m-6 mb-4 flex flex-col gap-2 rounded-md bg-panel px-4 py-3.5">
      {rows.map((r) => (
        <div key={r.name} className={cn('flex items-center gap-2.5', r.lost && 'text-muted')}>
          <span className="h-[18px] w-1.5 shrink-0 rounded-sm" style={{ background: teamColor(teamCode(r.name)).bg }} aria-hidden />
          <span className="truncate text-md font-semibold">{r.name}</span>
          {r.score != null && <span className="num ml-auto text-2xl font-semibold leading-none"><Roll value={r.score} /></span>}
        </div>
      ))}
      <div className="num flex items-baseline justify-between gap-3 border-t border-line pt-2 text-sm text-muted">
        <span className="flex items-center gap-1.5">
          {state === 'live' && <span className="live-dot" aria-hidden />}
          {state === 'pre' ? copy.kickoff(kickWord(game.kickoff)) : stateLine(game, live, state)}
        </span>
        {state === 'pre' && b && <span>{b.line} · {copy.total(b.total)}</span>}
        {state === 'live' && <span className="text-xs text-dim">{copy.behindStream}</span>}
      </div>
    </section>
  )
}

// With the week or the record on the right, the left column is the week: its record at this book
// and every game as a row that opens it.
export function WeekLeft({ games, live, book, week }: { games: Game[]; live: LivePayload | undefined; book: BookKey; week: number | undefined }) {
  const set = useStore((s) => s.set)
  const rows = games.map((g) => {
    const lv = liveFor(live, g.game_id)
    return { g, lv, state: gameState(g, lv), rec: lv?.books[book]?.record }
  })
  const done = rows.filter((r) => r.state === 'final')
  const won = done.reduce((n, r) => n + (r.rec?.won ?? 0), 0), lost = done.reduce((n, r) => n + (r.rec?.lost ?? 0), 0)
  return (
    <>
      <section aria-label={copy.weekBug} className="m-6 mb-4 flex flex-col gap-2 rounded-md bg-panel px-4 py-3.5">
        <div className="flex items-baseline">
          <span className="text-md font-semibold">{copy.weekOn(week ?? 0, copy.books[book])}</span>
          <span className="num ml-auto text-2xl font-semibold leading-none"><span className="text-green">{won}</span><span className="text-muted"> - </span><span className={lost ? 'text-red' : 'text-muted'}>{lost}</span></span>
        </div>
        <div className="num flex justify-between border-t border-line pt-2 text-sm text-muted">
          <span>{copy.gamesDone(done.length, rows.length)}</span>
          {won + lost > 0 && <span>{copy.ofPicksWon(`${Math.round((won / (won + lost)) * 100)}%`)}</span>}
        </div>
      </section>
      <section aria-label={copy.byGame} className="flex flex-col gap-1 px-3 pb-3">
        <h2 className="px-3 pt-1 text-xs font-medium uppercase tracking-wide text-muted">{copy.byGame}</h2>
        <ul aria-label={copy.byGame} className="flex flex-col divide-y divide-line">
          {rows.map(({ g, lv, state, rec }) => (
            <li key={g.game_id}>
              <button type="button" onClick={() => set({ view: 'game', gameId: g.game_id })} className="flex w-full items-baseline gap-2 rounded-sm px-3 py-2 text-left hover:bg-raised focus-visible:bg-raised">
                <span className="font-semibold">{teamCode(g.away)} at {teamCode(g.home)}</span>
                <span className={cn('num text-xs', state === 'live' ? 'text-amber' : 'text-muted')}>
                  {state !== 'pre' && lv?.live ? `${lv.live.away.score} - ${lv.live.home.score}` : stateLine(g, lv, state)}
                </span>
                {rec && state !== 'pre' && (
                  <span className="num ml-auto"><span className="text-green">{rec.won}</span> - <span className={rec.lost ? 'text-red' : 'text-muted'}>{rec.lost}</span></span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

interface Props {
  game: Game | undefined; live: LiveGame | undefined; book: BookKey; record: RecordPayload | undefined
  games: Game[]; allLive: LivePayload | undefined; week: number | undefined
}

// One job: the game you picked, its scoreboard and your picks, once. In play the picks carry their
// counts and the drive sits under them. The live data arrives already held 20 s by the shell.
export function LeftColumn({ game, live, book, record, games, allLive, week }: Props) {
  const view = useStore((s) => s.view)
  const state = game ? gameState(game, live) : 'pre'
  return (
    <div className="flex flex-col @min-[1100px]:h-full">
      <div className="@min-[1100px]:min-h-0 @min-[1100px]:flex-1 @min-[1100px]:overflow-y-auto">
        {view !== 'game' || !game ? (
          <WeekLeft games={games} live={allLive} book={book} week={week} />
        ) : (
          <>
            <Scoreboard game={game} live={live} state={state} />
            <PickLines game={live ?? game} book={book} state={state} />
            {state === 'live' && live && (
              <>
                <Situation live={live} />
                <DriveTouches live={live} book={book} />
                <NextScore live={live} book={book} />
              </>
            )}
          </>
        )}
      </div>
      <RecordStrip record={record} book={book} />
    </div>
  )
}
