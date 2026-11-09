import type { Board, BookKey, Game, Leg, LiveGame, LivePayload } from '@/api/types'
import { fmtClock } from './format'

export type GameState = 'pre' | 'live' | 'final'

// The engine lists every leg it looked at; a pick is one with an edge left at the price.
export const picks = (legs: Leg[]) => legs.filter((l) => l.edge > 0).sort((a, b) => b.edge - a.edge)

const FOUR_HOURS = 4 * 60 * 60 * 1000

export const liveFor = (live: LivePayload | undefined, gameId: string): LiveGame | undefined =>
  live?.games.find((g) => g.game_id === gameId)

export function gameState(g: Game, lv: LiveGame | undefined, now = Date.now()): GameState {
  if (lv?.live) {
    if (lv.live.state === 'in') return 'live'
    if (lv.live.state === 'post') return 'final'
  }
  const kick = new Date(g.kickoff).getTime()
  if (now > kick + FOUR_HOURS) return 'final'
  return 'pre'
}

// Board games are the ones still to come; live games carry today's. One list, kickoff order.
export function allGames(board: Board | undefined, live: LivePayload | undefined): Game[] {
  const seen = new Map<string, Game>()
  for (const g of live?.games ?? []) seen.set(g.game_id, g)
  for (const g of board?.games ?? []) if (!seen.has(g.game_id)) seen.set(g.game_id, g)
  return [...seen.values()].sort((a, b) => a.kickoff.localeCompare(b.kickoff))
}

export function defaultGame(games: Game[], live: LivePayload | undefined, now = Date.now()): Game | undefined {
  const inPlay = games.find((g) => gameState(g, liveFor(live, g.game_id), now) === 'live')
  if (inPlay) return inPlay
  const next = games.find((g) => gameState(g, liveFor(live, g.game_id), now) === 'pre')
  return next ?? games[games.length - 1]
}

export function bugCount(g: Game, book: BookKey, lv: LiveGame | undefined, now = Date.now()): string {
  const state = gameState(g, lv, now)
  const legs = picks((lv ?? g).books[book]?.legs ?? [])
  if (state === 'pre') {
    if (!legs.length) return 'No lines yet'
    const call = g.final_call_at ? `, final call ${fmtClock(g.final_call_at)}` : ''
    return `${legs.length} ${legs.length === 1 ? 'pick' : 'picks'}${call}`
  }
  if (state === 'live') {
    if (!legs.length) return 'No picks'
    const good = legs.filter((l) => l.live && (l.live.state === 'ahead' || l.live.state === 'won')).length
    return `${good} of ${legs.length} on pace`
  }
  const rec = lv?.books[book]?.record
  if (rec) {
    const graded = rec.won + rec.lost
    return graded ? `${rec.won} of ${graded} won` : 'Nothing graded'
  }
  return legs.length ? `${legs.length} picks` : 'No picks'
}
