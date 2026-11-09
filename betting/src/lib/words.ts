import type { BookKey, LegState, Side, Stat } from '@/api/types'

const STAT_WORD: Record<Stat, string> = {
  pass_yds: 'Passing yards', pass_tds: 'Passing TDs', rush_yds: 'Rushing yards', rush_attempts: 'Carries',
  receptions: 'Receptions', rec_yds: 'Receiving yards', anytime_td: 'Anytime TD',
}
const STAT_SHORT: Record<Stat, string> = {
  pass_yds: 'pass yds', pass_tds: 'pass TD', rush_yds: 'rush yds', rush_attempts: 'carries',
  receptions: 'rec', rec_yds: 'rec yds', anytime_td: 'anytime TD',
}
const STATE_WORD: Record<LegState, string> = {
  ahead: 'Ahead', behind: 'Behind', won: 'Won', lost: 'Lost', push: 'Push', wait: 'Waiting', open: 'Open',
}
const DRIVE_WORD: Record<string, string> = {
  Downs: 'turnover on downs', 'Missed FG': 'missed field goal', 'End of Half': 'end of half', 'End of Game': 'end of game',
  TD: 'touchdown', FG: 'field goal', INT: 'interception', 'Blocked FG': 'blocked field goal', 'Blocked Punt': 'blocked punt',
  Fumble: 'fumble', Safety: 'safety', Punt: 'punt',
}
const MARKET_WORD: Record<string, string> = { spread: 'Spread', moneyline: 'Moneyline', total: 'Total' }

export const statWord = (s: Stat) => STAT_WORD[s] ?? s
export const statShort = (s: Stat) => STAT_SHORT[s] ?? s
export const stateWord = (s: LegState) => STATE_WORD[s] ?? s
export const driveWord = (r: string) => DRIVE_WORD[r] ?? r.toLowerCase()
export const marketWord = (m: string) => MARKET_WORD[m] ?? m
// Underdog calls its sides Higher and Lower; the sportsbooks Over and Under.
export const sideWord = (side: Side, book: BookKey) =>
  book === 'underdog' ? (side === 'over' ? 'Higher' : 'Lower') : side === 'over' ? 'Over' : 'Under'
