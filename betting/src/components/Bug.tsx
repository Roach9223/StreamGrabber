import type { Game, LiveGame } from '@/api/types'
import { Roll } from '@/components/motion'
import { copy } from '@/copy'
import { cn } from '@/lib/utils'
import { fmtClock, fmtDay } from '@/lib/format'
import { type GameState } from '@/lib/games'
import { nick, teamCode, teamColor } from '@/lib/teams'

interface Props {
  game: Game
  live?: LiveGame
  state: GameState
  count: string
  selected: boolean
  tabIndex: number
  onSelect: () => void
  now?: number
}

// Kickoff reads as a clock today and gets its day when it is not.
export function kickWord(iso: string, now = Date.now()) {
  const k = new Date(iso), n = new Date(now)
  const sameDay = k.toDateString() === n.toDateString()
  return sameDay ? fmtClock(iso) : `${fmtDay(iso)} ${fmtClock(iso)}`
}

export function stateLine(game: Game, live: LiveGame | undefined, state: GameState, now = Date.now()) {
  if (state === 'pre') return kickWord(game.kickoff, now)
  if (!live?.live) return state === 'final' ? copy.final : ''
  if (state === 'final') return live.live.detail || copy.final
  if (live.live.halftime) return copy.halftime
  return live.live.detail || `${live.live.period} ${live.live.clock}`
}

function TeamBlock({ code, score }: { code: string; score?: number }) {
  const c = teamColor(code)
  return (
    <span className="flex items-center gap-2">
      <span
        className="num inline-flex h-5 w-10 items-center justify-center rounded-sm text-xs font-bold"
        style={{ background: c.bg, color: c.fg }}
      >
        {code}
      </span>
      <span className="num w-6 text-right text-base font-semibold leading-none">{score == null ? '' : <Roll value={score} />}</span>
    </span>
  )
}

export function Bug({ game, live, state, count, selected, tabIndex, onSelect, now }: Props) {
  const away = teamCode(game.away), home = teamCode(game.home)
  const scores = state !== 'pre' && live?.live
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      aria-label={`${nick(away)} at ${nick(home)}, ${stateLine(game, live, state, now)}, ${count}`}
      tabIndex={tabIndex}
      data-game={game.game_id}
      onClick={onSelect}
      className={cn(
        'grid h-[72px] w-[196px] shrink-0 grid-cols-[auto_1fr] items-center gap-x-3 rounded-md bg-panel px-3 text-left outline-none ring-ink transition-[box-shadow] duration-150',
        selected ? 'ring-2' : 'hover:bg-raised focus-visible:ring-2',
      )}
    >
      <span className="flex flex-col gap-1.5">
        <TeamBlock code={away} score={scores ? live.live.away.score : undefined} />
        <TeamBlock code={home} score={scores ? live.live.home.score : undefined} />
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <span className="num flex items-center gap-1.5 truncate text-sm font-semibold">
          {state === 'live' && <span className="live-dot" aria-hidden />}
          {stateLine(game, live, state, now)}
        </span>
        <span className="truncate text-xs text-muted">{count}</span>
      </span>
    </button>
  )
}
