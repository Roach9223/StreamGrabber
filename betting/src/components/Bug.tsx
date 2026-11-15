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

// The two blocks fill the bug's left edge, the spine of a broadcast bug, with the score beside each.
function TeamBlock({ code, score, edge }: { code: string; score?: number; edge: 'top' | 'bottom' }) {
  const c = teamColor(code)
  return (
    <span className="flex h-1/2 items-center gap-2">
      <span
        className={cn('num inline-flex h-full w-11 items-center justify-center text-xs font-bold', edge === 'top' ? 'rounded-tl-md' : 'rounded-bl-md')}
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
        'grid h-[72px] w-[196px] shrink-0 grid-cols-[auto_1fr] items-center gap-x-3 rounded-md bg-panel pr-3 text-left outline-none ring-ink transition-[box-shadow] duration-150',
        selected ? 'ring-2' : 'hover:bg-raised focus-visible:ring-2',
      )}
    >
      <span className="flex h-full flex-col">
        <TeamBlock code={away} score={scores ? live.live.away.score : undefined} edge="top" />
        <TeamBlock code={home} score={scores ? live.live.home.score : undefined} edge="bottom" />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="num flex items-center gap-1.5 truncate text-sm font-semibold">
          {state === 'live' && <span className="live-dot" aria-hidden />}
          {stateLine(game, live, state, now)}
        </span>
        {/* "2 picks, final call 12:35 PM" is wider than the bug, so each part takes its own line. */}
        {count.split(', ').map((part) => <span key={part} className="truncate text-xs leading-tight text-muted">{part}</span>)}
      </span>
    </button>
  )
}

// A finished game takes a chip, not a bug: the score with the winner in white and the book's picks won-lost.
export function FinalChip({ game, live, record, selected, tabIndex, onSelect }: {
  game: Game; live?: LiveGame; record?: { won: number; lost: number }; selected: boolean; tabIndex: number; onSelect: () => void
}) {
  const away = teamCode(game.away), home = teamCode(game.home)
  const a = live?.live?.away.score, h = live?.live?.home.score
  const awayWon = a != null && h != null && a > h, homeWon = a != null && h != null && h > a
  const tally = record ? `${record.won}-${record.lost}` : ''
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      aria-label={`${nick(away)} at ${nick(home)}, ${copy.final}${a != null ? `, ${a} to ${h}` : ''}${tally ? `, ${tally}` : ''}`}
      tabIndex={tabIndex}
      data-game={game.game_id}
      onClick={onSelect}
      className={cn(
        'num flex h-[33px] w-[146px] shrink-0 items-center gap-1.5 overflow-hidden rounded-sm bg-panel pr-2 text-left text-xs outline-none ring-ink transition-[box-shadow] duration-150',
        selected ? 'ring-2' : 'hover:bg-raised focus-visible:ring-2',
      )}
    >
      <span className="h-full w-1 shrink-0" style={{ background: `linear-gradient(${teamColor(away).bg} 50%, ${teamColor(home).bg} 50%)` }} aria-hidden />
      <span className={cn(awayWon ? 'font-bold' : 'text-muted')}>{away} {a ?? ''}</span>
      <span className={cn(homeWon ? 'font-bold' : 'text-muted')}>{home} {h ?? ''}</span>
      {record && (
        <span className="ml-auto shrink-0">
          <span className="text-green">{record.won}</span><span className="text-muted">-</span><span className={record.lost ? 'text-red' : 'text-muted'}>{record.lost}</span>
        </span>
      )}
    </button>
  )
}
