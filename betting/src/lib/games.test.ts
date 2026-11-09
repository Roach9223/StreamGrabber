import { BOARD, LIVE } from '@/test/fixtures'
import type { Board, LivePayload } from '@/api/types'
import { gameState, bugCount, defaultGame, liveFor, allGames, picks } from './games'

const board = BOARD as unknown as Board
const live = LIVE as unknown as LivePayload
const tbchi = board.games.find((g) => g.game_id.endsWith('TB_CHI'))!
const arisea = live.games.find((g) => g.game_id.endsWith('ARI_SEA'))!
const cleno = live.games.find((g) => g.game_id.endsWith('CLE_NO'))!

test('a game with no live entry before kickoff is pre', () => {
  expect(gameState(tbchi, undefined)).toBe('pre')
})

test('a live entry in play is live, post is final', () => {
  expect(gameState(arisea, arisea)).toBe('live')
  expect(gameState(cleno, cleno)).toBe('final')
})

test('bug count before kickoff counts the legs with an edge and names the final call', () => {
  expect(bugCount(tbchi, 'draftkings', undefined)).toMatch(/^7 picks, final call \d{1,2}:\d{2}/)
})

test('bug count in play counts legs ahead or won against the total', () => {
  const legs = arisea.books.draftkings.legs
  const good = legs.filter((l) => l.live && (l.live.state === 'ahead' || l.live.state === 'won')).length
  expect(bugCount(arisea, 'draftkings', arisea)).toBe(`${good} of ${legs.length} on pace`)
})

test('bug count after the game reads won of graded', () => {
  expect(bugCount(cleno, 'draftkings', cleno)).toBe('5 of 5 won')
})

test('liveFor finds the live entry by game id', () => {
  expect(liveFor(live, arisea.game_id)?.live.state).toBe('in')
  expect(liveFor(live, tbchi.game_id)).toBeUndefined()
})

test('allGames merges board and live games in kickoff order without doubles', () => {
  const all = allGames(board, live)
  const ids = all.map((g) => g.game_id)
  expect(new Set(ids).size).toBe(ids.length)
  expect(ids.length).toBe(15)
  const kicks = all.map((g) => g.kickoff)
  expect(kicks).toEqual([...kicks].sort())
  expect(ids[ids.length - 1]).toMatch(/BUF_MIN$/)
})

test('the default game is the earliest kickoff in play, else the next kickoff', () => {
  expect(defaultGame(allGames(board, live), live)?.game_id).toMatch(/HOU_LAC$/)
  expect(defaultGame(board.games, undefined)?.game_id).toMatch(/TB_CHI$/)
})

test('picks are the legs with a positive edge, in edge order', () => {
  const p = picks(tbchi.books.draftkings.legs)
  expect(p.length).toBe(7)
  expect(p[0].player).toBe('Kenny Gainwell')
  expect(p.every((l, i) => i === 0 || p[i - 1].edge >= l.edge)).toBe(true)
})
