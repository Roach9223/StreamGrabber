import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Board, LivePayload, RecordPayload } from '@/api/types'
import { copy } from '@/copy'
import { allGames } from '@/lib/games'
import { fmtChance, fmtEdge, fmtLine } from '@/lib/format'
import { useStore } from '@/store'
import { BOARD, LIVE, RECORD } from '@/test/fixtures'
import { LeftColumn } from './LeftColumn'

const board = BOARD as unknown as Board
const live = LIVE as unknown as LivePayload
const record = RECORD as unknown as RecordPayload
const tbChi = board.games.find((g) => g.game_id === '2026_09_TB_CHI')!
const ariSea = live.games.find((g) => g.game_id === '2026_09_ARI_SEA')!
const rest = { games: allGames(board, live), allLive: live, week: board.week }

beforeEach(() => { localStorage.clear(); useStore.setState({ view: 'game', book: 'draftkings' }) })

test('before kickoff the picks list the legs with an edge, best first, with our projection', () => {
  render(<LeftColumn game={tbChi} live={undefined} book="draftkings" record={record} {...rest} />)
  const list = screen.getByRole('list', { name: copy.yourPicks })
  const rows = within(list).getAllByRole('listitem')
  expect(rows).toHaveLength(7)
  const first = rows[0]
  expect(first).toHaveTextContent('Kenny Gainwell')
  expect(first).toHaveTextContent('RB2')
  expect(first).toHaveTextContent('Under 1.5 receptions')
  expect(first).toHaveTextContent('+143')
  expect(first).toHaveTextContent(`${copy.weProject} ${fmtLine(1.8517, 1)}`)
  expect(first).toHaveTextContent(fmtChance(0.4364))
  expect(first).toHaveTextContent(fmtEdge(0.0604))
})

test('a pick opens its brief: why, why not, the other side', async () => {
  const user = userEvent.setup()
  render(<LeftColumn game={tbChi} live={undefined} book="draftkings" record={record} {...rest} />)
  await user.click(screen.getByRole('button', { name: /Kenny Gainwell/ }))
  const dlg = await screen.findByRole('dialog')
  expect(dlg).toHaveTextContent('We project 1.9 against a line of 1.5')
  expect(dlg).toHaveTextContent(copy.otherSide)
  expect(dlg).toHaveTextContent('Over 1.5')
  expect(dlg).toHaveTextContent('-183')
})

test('in play the legs carry their count and state, held 20 s behind', () => {
  render(<LeftColumn game={ariSea} live={ariSea} book="draftkings" record={record} {...rest} />)
  const list = screen.getByRole('list', { name: copy.yourPicksLive })
  const rows = within(list).getAllByRole('listitem')
  expect(rows).toHaveLength(10)
  const charb = rows.find((r) => r.textContent?.includes('Under 10.5 carries'))!
  expect(charb).toHaveTextContent(`12 ${copy.now} · ${copy.lineAt(10.5)}`)
  expect(charb).toHaveTextContent('Lost')
  const allg = rows.find((r) => r.textContent?.includes('Under 15.5 carries'))!
  expect(allg).toHaveTextContent('Behind')
  expect(allg).toHaveTextContent(`${copy.pace} 18.3`)
})

test('the situation box reads the possession, the down, the last play and the hold note', () => {
  render(<LeftColumn game={ariSea} live={ariSea} book="draftkings" record={record} {...rest} />)
  const box = screen.getByRole('region', { name: copy.situation })
  expect(box).toHaveTextContent('Seahawks')
  expect(box).toHaveTextContent('1st & 10 at ARI 23')
  expect(box).toHaveTextContent('Official Timeout at 10:43.')
  expect(box).toHaveTextContent(copy.behindStream)
  expect(box).toHaveTextContent('Cardinals punt, 6 plays, 13 yards, 3:43')
  expect(box).toHaveTextContent('Seahawks field goal, 11 plays, 57 yards, 7:35')
})

test('this drive touches the legs on the offense with the ball', () => {
  render(<LeftColumn game={ariSea} live={ariSea} book="draftkings" record={record} {...rest} />)
  const box = screen.getByRole('region', { name: copy.driveTouches })
  expect(box).toHaveTextContent('Zach Charbonnet')
  expect(box).toHaveTextContent('Jaxon Smith-Njigba')
  expect(box).not.toHaveTextContent('Tyler Allgeier')
})

test('the next score decides the total and the spread', () => {
  render(<LeftColumn game={ariSea} live={ariSea} book="draftkings" record={record} {...rest} />)
  const box = screen.getByRole('region', { name: copy.nextScore })
  expect(box).toHaveTextContent('Over 39.5')
  expect(box).toHaveTextContent('Under 39.5')
  expect(box).toHaveTextContent('Cardinals +8.5')
  expect(box).toHaveTextContent('Seahawks -8.5')
})

test('the record strip reads won, lost and hit rate for the book and opens the record view', async () => {
  const user = userEvent.setup()
  render(<LeftColumn game={tbChi} live={undefined} book="draftkings" record={record} {...rest} />)
  const strip = screen.getByRole('button', { name: copy.record })
  expect(strip).toHaveTextContent(copy.thisSeason(copy.books.draftkings))
  expect(strip).toHaveTextContent(`23 ${copy.won}`)
  expect(strip).toHaveTextContent(`20 ${copy.lost}`)
  expect(strip).toHaveTextContent(`53% ${copy.hit}`)
  await user.click(strip)
  expect(useStore.getState().view).toBe('record')
})

test('the week view lists every game on the left and a game opens from there', async () => {
  useStore.setState({ view: 'week' })
  render(<LeftColumn game={undefined} live={undefined} book="draftkings" record={record} {...rest} />)
  expect(screen.getByRole('region', { name: copy.weekBug })).toHaveTextContent(copy.weekOn(board.week, copy.books.draftkings))
  const items = within(screen.getByRole('list', { name: copy.byGame })).getAllByRole('listitem')
  expect(items.length).toBe(13 + 2)
  await userEvent.click(within(items[0]).getByRole('button'))
  expect(useStore.getState().view).toBe('game')
  expect(useStore.getState().gameId).not.toBeNull()
})

test('the situation block links out to the Football board through the shell', async () => {
  const post = vi.fn()
  vi.spyOn(window, 'parent', 'get').mockReturnValue({ postMessage: post } as unknown as Window)
  render(<LeftColumn game={ariSea} live={ariSea} book="draftkings" record={record} {...rest} />)
  await userEvent.click(screen.getByRole('button', { name: copy.footballBoard }))
  expect(post).toHaveBeenCalledWith({ type: 'open', hash: '#/football' }, location.origin)
})

test('a finished game heads its picks final with the won and lost count and what we projected', () => {
  const nygPhi = live.games.find((g) => g.game_id === '2026_09_NYG_PHI')!
  // Games saved before the lines feature carry no projection on a pick; give the first one its number.
  const g = JSON.parse(JSON.stringify(nygPhi)) as typeof nygPhi
  g.books.draftkings.legs[0].pred = 41.2
  render(<LeftColumn game={g} live={g} book="draftkings" record={record} {...rest} />)
  expect(screen.queryByRole('heading', { name: copy.yourPicksLive })).toBeNull()
  const head = screen.getByRole('heading', { name: new RegExp(`^${copy.yourPicksFinal}`) })
  expect(head).toHaveTextContent(copy.wonN(7))
  expect(head).toHaveTextContent(copy.lostN(3))
  const list = screen.getByRole('list', { name: copy.yourPicksFinal })
  expect(list).toHaveTextContent(`${copy.weProjected} 41.2`)
  expect(list).toHaveTextContent(copy.finalStat)
  expect(list).not.toHaveTextContent(copy.pace)
})

test('a game in play with no lines frozen draws its legs and skips the next-score box instead of crashing', () => {
  // Games frozen before the lines feature carry lines: null; the Jaguars at Ravens final is one.
  const bare = JSON.parse(JSON.stringify(ariSea)) as typeof ariSea
  ;(bare as unknown as { lines: null }).lines = null
  render(<LeftColumn game={bare} live={bare} book="draftkings" record={record} {...rest} />)
  expect(screen.getByRole('list', { name: copy.yourPicksLive })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: copy.nextScore })).toBeNull()
})
