import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Board, Game, Line } from '@/api/types'
import { copy } from '@/copy'
import { useStore } from '@/store'
import { BOARD } from '@/test/fixtures'
import { GamePage } from './GamePage'

const board = BOARD as unknown as Board
const tbChi = board.games.find((g) => g.game_id === '2026_09_TB_CHI')!

const setup = (game: Game = tbChi, tab: 'picks' | 'props' | 'game' | 'parlays' = 'picks') => {
  useStore.setState({ tab, pos: 'all', market: 'all', book: 'draftkings' })
  render(<GamePage game={game} live={undefined} book="draftkings" board={board} />)
}

beforeEach(() => localStorage.clear())

test('the tabs carry their counts', () => {
  setup()
  expect(screen.getByRole('tab', { name: `${copy.tabs.picks} 7` })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: `${copy.tabs.props} 51` })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: `${copy.tabs.game} 3` })).toBeInTheDocument()
  const game = Object.values(tbChi.books.draftkings.tiers).filter((t) => t && typeof t === 'object').length
  const week = Object.values(board.books.draftkings.week).filter((t) => t && typeof t === 'object').length
  expect(screen.getByRole('tab', { name: `${copy.tabs.parlays} ${game + week}` })).toBeInTheDocument()
})

test('Picks: the tiers with chance, pays, need and stake, and the brief', () => {
  setup()
  const safe = screen.getByRole('region', { name: copy.tiers.safe })
  expect(safe).toHaveTextContent('2-leg stack')
  expect(safe).toHaveTextContent('32.6%')
  expect(safe).toHaveTextContent('+219')
  expect(safe).toHaveTextContent('better than +207')
  expect(safe).toHaveTextContent('Colston Loveland')
  const brief = screen.getByRole('region', { name: copy.brief })
  expect(brief).toHaveTextContent('CHI -6')
  expect(brief).toHaveTextContent('47.5')
  expect(brief).toHaveTextContent('Baker Mayfield')
  expect(brief).toHaveTextContent('Caleb Williams')
  expect(brief).toHaveTextContent('dropbacks blitzed')
  // The left column already lists the picks, so the tab leads with what is only here: the slips and the brief.
  const list = screen.getByRole('list', { name: copy.picks })
  expect(safe.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(brief.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

test('Props: two offenses, away left, with the quarterback, the out load and the slots', () => {
  setup(tbChi, 'props')
  const cols = screen.getAllByRole('region', { name: /offense$/ })
  expect(cols).toHaveLength(2)
  expect(cols[0]).toHaveAccessibleName('Buccaneers offense')
  expect(cols[1]).toHaveAccessibleName('Bears offense')
  expect(cols[0]).toHaveTextContent('Baker Mayfield')
  expect(cols[1]).toHaveTextContent(copy.outLoad('43%'))
  const slots = within(cols[0]).getAllByRole('listitem').map((li) => li.textContent)
  expect(slots.some((s) => s?.startsWith('QB1'))).toBe(true)
  expect(slots.some((s) => s?.includes('RB2') && s.includes('Kenny Gainwell'))).toBe(true)
  expect(within(cols[0]).getByText(copy.alsoPriced)).toBeInTheDocument()
})

test('Props: a line cell lights the engine side and goes green on an edge', () => {
  setup(tbChi, 'props')
  const cell = screen.getByRole('group', { name: 'Kenny Gainwell receptions 1.5' })
  expect(cell).toHaveTextContent('Over')
  expect(cell).toHaveTextContent('Under')
  expect(cell).toHaveTextContent('+143')
  expect(cell).toHaveTextContent('-183')
  const lit = within(cell).getByTestId('lit')
  expect(lit).toHaveTextContent('Under')
  expect(lit.className).toMatch(/text-green/)
})

test('Props: the position tabs filter the slots', async () => {
  const user = userEvent.setup()
  setup(tbChi, 'props')
  await user.click(screen.getByRole('tab', { name: 'WR' }))
  const cols = screen.getAllByRole('region', { name: /offense$/ })
  const slots = within(cols[1]).getAllByRole('listitem').map((li) => li.textContent ?? '')
  expect(slots).toHaveLength(5)
  expect(slots.every((s) => /^WR\d/.test(s))).toBe(true)
})

test('Props: in play a cell shows the count against the line', () => {
  const lines = tbChi.books.draftkings.lines.map((l): Line =>
    l.player === 'Kenny Gainwell' && l.stat === 'receptions' ? { ...l, live: { have: 1, state: 'ahead', pace: 1.2 } } : l,
  )
  const game: Game = { ...tbChi, books: { ...tbChi.books, draftkings: { ...tbChi.books.draftkings, lines } } }
  setup(game, 'props')
  const cell = screen.getByRole('group', { name: 'Kenny Gainwell receptions 1.5' })
  expect(cell).toHaveTextContent(`1 ${copy.soFar}`)
  expect(within(cell).getByRole('meter')).toHaveAttribute('aria-valuenow', '1')
})

test('Props: a book with no lines says so and does not crash', () => {
  const game: Game = { ...tbChi, books: { ...tbChi.books, draftkings: { ...tbChi.books.draftkings, lines: [] } } }
  setup(game, 'props')
  expect(screen.getByText(copy.noLinesYet)).toBeInTheDocument()
})

test('Game: a card per market with fair and book prices, the simulation and who is out', () => {
  setup(tbChi, 'game')
  const ml = screen.getByRole('region', { name: 'Moneyline' })
  expect(ml).toHaveTextContent('Buccaneers')
  expect(ml).toHaveTextContent('+236')
  expect(ml).toHaveTextContent('+220')
  expect(screen.getByRole('region', { name: 'Spread' })).toHaveTextContent('Bears -6')
  const sim = screen.getByRole('region', { name: copy.sim })
  expect(sim).toHaveTextContent('70.2%')
  expect(sim).toHaveTextContent('27.4')
  expect(sim).toHaveTextContent('21.0')
  expect(within(sim).getAllByRole('listitem')).toHaveLength(5)
  const out = screen.getByRole('region', { name: copy.whoIsOut })
  expect(out).toHaveTextContent('Bears')
  expect(out).toHaveTextContent('TE')
})

test('Parlays: the game tiers and the week tiers', () => {
  setup(tbChi, 'parlays')
  expect(screen.getByRole('region', { name: copy.gameParlays })).toHaveTextContent('2-leg stack')
  const week = screen.getByRole('region', { name: copy.weekParlays })
  expect(week).toHaveTextContent('2-leg parlay')
  expect(week).toHaveTextContent('+237')
  expect(week).toHaveTextContent('The 2 surest picks on the board')
})
