import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Board, Game, Line, LiveGame, LivePayload, RecordPayload, Tiers } from '@/api/types'
import { copy } from '@/copy'
import { tierList } from '@/lib/parlay'
import { useStore, type Tab } from '@/store'
import { BOARD, LIVE, RECORD } from '@/test/fixtures'
import { GamePage } from './GamePage'

const board = BOARD as unknown as Board
const live = LIVE as unknown as LivePayload
const record = RECORD as unknown as RecordPayload
const tbChi = board.games.find((g) => g.game_id === '2026_09_TB_CHI')!
const liveGame = (id: string) => live.games.find((g) => g.game_id === id)!

const setup = (game: Game = tbChi, tab: Tab = 'props', lv?: LiveGame) => {
  useStore.setState({ tab, pos: 'all', market: 'all', book: 'draftkings', edgesOnly: false })
  render(<GamePage game={game} live={lv} book="draftkings" record={record} />)
}

beforeEach(() => localStorage.clear())

test('the tabs carry their counts and there is no tab that repeats the picks', () => {
  setup()
  const tabs = within(screen.getByRole('tablist', { name: 'Game page' })).getAllByRole('tab')
  expect(tabs).toHaveLength(3)
  expect(screen.getByRole('tab', { name: `${copy.tabs.props} 51` })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: `${copy.tabs.game} 3` })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: `${copy.tabs.parlays} 3` })).toBeInTheDocument()
})

test('Matchup: quarterbacks, the line, who is missing in starters and the mismatches by rank', () => {
  setup()
  const box = screen.getByRole('region', { name: copy.matchup })
  expect(box).toHaveTextContent('Baker Mayfield')
  expect(box).toHaveTextContent('Caleb Williams')
  expect(box).toHaveTextContent(`CHI -6 · ${copy.total(47.5)}`)
  // 0.427 is starters' worth of snaps, not a share of the offense.
  expect(box).toHaveTextContent(copy.startersOut('0.4', '0.6'))
  expect(box).not.toHaveTextContent('43%')
  const row = within(box).getByRole('row', { name: /dropbacks blitzed/i })
  expect(row).toHaveTextContent('CHI 39% #2')
  expect(row).toHaveTextContent('TB 40% #3')
})

test('Props: two offenses, away left, with the out load in starters and the slots', () => {
  setup()
  const cols = screen.getAllByRole('region', { name: /offense$/ })
  expect(cols).toHaveLength(2)
  expect(cols[0]).toHaveAccessibleName('Buccaneers offense')
  expect(cols[1]).toHaveAccessibleName('Bears offense')
  expect(cols[1]).toHaveTextContent(copy.outLoad('0.4'))
  const slots = within(cols[0]).getAllByRole('listitem').map((li) => li.textContent)
  expect(slots.some((s) => s?.startsWith('QB1'))).toBe(true)
  expect(slots.some((s) => s?.includes('RB2') && s.includes('Kenny Gainwell'))).toBe(true)
  expect(within(cols[0]).getByText(copy.alsoPriced)).toBeInTheDocument()
})

test('Props: a line cell lights the engine side, teal on an edge, and shows our projection', () => {
  setup()
  const cell = screen.getByRole('group', { name: 'Kenny Gainwell receptions 1.5' })
  expect(cell).toHaveTextContent('+143')
  expect(cell).toHaveTextContent('-183')
  expect(cell).toHaveTextContent(`${copy.proj} 1.9`)
  const lit = within(cell).getByTestId('lit')
  expect(lit).toHaveTextContent('Under')
  expect(lit.className).toMatch(/text-teal/)
  expect(lit.className).not.toMatch(/text-green/)
})

test('Props: Edges only keeps the lines with an edge and a man keeps his role', async () => {
  setup()
  const all = screen.getAllByRole('group').length
  const sw = screen.getByRole('button', { name: copy.edgesOnly })
  expect(sw).toHaveAttribute('aria-pressed', 'false')
  await userEvent.click(sw)
  expect(sw).toHaveAttribute('aria-pressed', 'true')
  const cells = screen.getAllByRole('group')
  expect(cells.length).toBeLessThan(all)
  expect(cells.length).toBe(tbChi.books.draftkings.lines.filter((l) => l.edge > 0 && l.ok).length)
  for (const c of cells) expect(within(c).getByTestId('lit').className).toMatch(/text-teal/)
  const gain = screen.getByRole('group', { name: 'Kenny Gainwell receptions 1.5' }).closest('li')!
  expect(gain).toHaveTextContent('RB2')
})

test('Props: a line the engine will not bet is tagged, not lit and never teal', () => {
  const lines = tbChi.books.draftkings.lines.map((l): Line =>
    l.player === 'Kenny Gainwell' && l.stat === 'receptions' ? { ...l, ok: false, flags: ['Long shot.'] } : l,
  )
  const game: Game = { ...tbChi, books: { ...tbChi.books, draftkings: { ...tbChi.books.draftkings, lines } } }
  setup(game)
  const cell = screen.getByRole('group', { name: 'Kenny Gainwell receptions 1.5' })
  expect(cell).toHaveTextContent(copy.notAPick)
  expect(within(cell).queryByTestId('lit')).toBeNull()
  expect(cell.innerHTML).not.toMatch(/text-teal/)
})

test('Props: a one-way line shows the side that is priced and invents no other', () => {
  const lines = tbChi.books.draftkings.lines.map((l): Line =>
    l.player === 'Kenny Gainwell' && l.stat === 'receptions' ? { ...l, side: 'over', other: null } : l,
  )
  const game: Game = { ...tbChi, books: { ...tbChi.books, draftkings: { ...tbChi.books.draftkings, lines } } }
  setup(game)
  const cell = screen.getByRole('group', { name: 'Kenny Gainwell receptions 1.5' })
  expect(cell).toHaveTextContent('Over')
  expect(cell).not.toHaveTextContent('Under')
})

test('Props: the position tabs filter the slots', async () => {
  setup()
  await userEvent.click(screen.getByRole('tab', { name: 'WR' }))
  const cols = screen.getAllByRole('region', { name: /offense$/ })
  const slots = within(cols[1]).getAllByRole('listitem').map((li) => li.textContent ?? '')
  expect(slots).toHaveLength(5)
  expect(slots.every((s) => /^WR\d/.test(s))).toBe(true)
})

test('Props: in play a cell shows the count now against the line, never "final"', () => {
  const lines = tbChi.books.draftkings.lines.map((l): Line =>
    l.player === 'Kenny Gainwell' && l.stat === 'receptions' ? { ...l, live: { have: 1, state: 'ahead', pace: 1.2 } } : l,
  )
  const game: Game = { ...tbChi, books: { ...tbChi.books, draftkings: { ...tbChi.books.draftkings, lines } } }
  setup(game)
  const cell = screen.getByRole('group', { name: 'Kenny Gainwell receptions 1.5' })
  expect(cell).toHaveTextContent(`1 ${copy.now}`)
  expect(cell).not.toHaveTextContent(copy.finalStat)
  expect(within(cell).getByRole('meter')).toHaveAttribute('aria-valuenow', '1')
})

test('a book with no parlay in the game keeps the Parlays tab and says why', () => {
  const game: Game = { ...tbChi, books: { ...tbChi.books, draftkings: { ...tbChi.books.draftkings, tiers: { why: 'No stack in this game has a positive expected return.' } as Game['books']['draftkings']['tiers'] } } }
  setup(game, 'parlays')
  expect(screen.getByRole('tab', { name: `${copy.tabs.parlays} 0` })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByText(copy.noParlay(copy.books.draftkings))).toBeInTheDocument()
  expect(screen.getByText('No stack in this game has a positive expected return.')).toBeInTheDocument()
})

test('a tab with nothing in it is not drawn', () => {
  const game: Game = { ...tbChi, books: { ...tbChi.books, draftkings: { ...tbChi.books.draftkings, lines: [] } } }
  setup(game)
  expect(screen.queryByRole('tab', { name: new RegExp(copy.tabs.props) })).toBeNull()
  expect(screen.getByRole('tab', { name: `${copy.tabs.game} 3` })).toHaveAttribute('aria-selected', 'true')
})

test('Game: one table of markets with fair and book prices, and the simulation as a score', () => {
  setup(tbChi, 'game')
  const table = screen.getByRole('table', { name: copy.markets })
  const tb = within(table).getAllByRole('row', { name: /Buccaneers/ })[0]
  expect(tb).toHaveTextContent('+236')
  expect(tb).toHaveTextContent('+220')
  expect(table).toHaveTextContent('Bears -6')
  expect(within(table).queryByRole('columnheader', { name: copy.result })).toBeNull()
  const sim = screen.getByRole('region', { name: copy.simTitle })
  expect(sim).toHaveTextContent('27.4')
  expect(sim).toHaveTextContent('21.0')
  expect(sim).toHaveTextContent(copy.winWord('CHI', '70.2%'))
})

test('Parlays before kickoff: each category with its definition, its legs and price, and the season tiles on top', () => {
  setup(tbChi, 'parlays')
  const safe = screen.getByRole('region', { name: copy.tiers.safe })
  expect(safe).toHaveTextContent('2-leg stack')
  expect(safe).toHaveTextContent(copy.pays('+219'))
  expect(safe).toHaveTextContent(copy.toHit('32.6%'))
  expect(safe).toHaveTextContent('Colston Loveland')
  expect(safe).not.toHaveTextContent(copy.tierDef.safe) // saved under the earlier rules, so today's definition is left off
  expect(screen.getByText(copy.oldRules)).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: copy.tiers.payout })).toBeNull()
  const season = screen.getByRole('region', { name: copy.parlaySeason(copy.books.draftkings) })
  expect(within(season).getAllByRole('listitem')).toHaveLength(4)
  expect(within(season).getByText(copy.tiers.payout).closest('li')).toHaveTextContent('0 - 0') // nothing graded yet
  expect(screen.getByText(copy.parlayRule)).toBeInTheDocument()
})

test('a category holds up to three parlays, best first, and an empty one says why', () => {
  const one = tierList(tbChi.books.draftkings.tiers, 'safe')[0]
  const tiers: Tiers = {
    safe: [one, { ...one, pays: '+205' }, { ...one, pays: '+190' }], value: [], aggressive: [], payout: [{ ...one, kind: '4-leg stack' }], why: null,
    empty: { value: 'No 2 to 3 leg parlay here hits between 1 in 6 and 1 in 3.' },
  }
  setup({ ...tbChi, books: { ...tbChi.books, draftkings: { ...tbChi.books.draftkings, tiers } } }, 'parlays')
  expect(screen.getByRole('tab', { name: `${copy.tabs.parlays} 4` })).toBeInTheDocument()
  const safe = screen.getByRole('region', { name: copy.tiers.safe })
  expect(safe).toHaveTextContent(copy.tierDef.safe)
  expect(screen.queryByText(copy.oldRules)).toBeNull()
  const cards = within(safe).getAllByRole('region')
  expect(cards.map((c) => c.getAttribute('aria-label'))).toEqual([1, 2, 3].map((n) => copy.tierN(copy.tiers.safe, n)))
  expect(cards[1]).toHaveTextContent(copy.pays('+205'))
  expect(screen.getByRole('region', { name: copy.tiers.value })).toHaveTextContent(tiers.empty!.value!)
  expect(screen.getByRole('region', { name: copy.tiers.aggressive })).toHaveTextContent(copy.noneInTier)
  expect(screen.getByRole('region', { name: copy.tiers.payout })).toHaveTextContent('4-leg stack')
})

test('a finished game opens on how every book finished, and its parlays say won or lost and by how much', () => {
  const g = liveGame('2026_09_DAL_IND')
  setup(g, 'parlays', g)
  expect(screen.queryByRole('region', { name: copy.matchup })).toBeNull()
  const done = screen.getByRole('region', { name: copy.booksFinished })
  expect(within(done).getAllByRole('group')).toHaveLength(3)
  expect(within(done).getByRole('group', { name: copy.books.draftkings })).toHaveTextContent(/Won|Lost/)
  const safe = screen.getByRole('region', { name: copy.tiers.safe })
  expect(safe).toHaveTextContent('Lost')
  expect(safe).toHaveTextContent(`${copy.legsHit(1, 2)} · ${copy.oneAway}`)
  expect(safe).toHaveTextContent(/Missed, (over|short) by [\d.]+/)
  expect(safe).toHaveTextContent(copy.unitsWord('-1.00'))
  expect(safe).not.toHaveTextContent('this tier this season')
  const agg = screen.getByRole('region', { name: copy.tiers.aggressive })
  expect(agg).toHaveTextContent(`${copy.legsHit(2, 4)} · ${copy.legsMissed(2)}`)
})

test('a parlay that came in reads Won with its units', () => {
  const g = liveGame('2026_09_CLE_NO')
  setup(g, 'parlays', g)
  const safe = screen.getByRole('region', { name: copy.tiers.safe })
  expect(safe).toHaveTextContent('Won')
  expect(safe).toHaveTextContent(copy.legsHit(2, 2))
  expect(safe).toHaveTextContent(/\+\d+\.\d+ units/)
})

test('in play a parlay is alive with the legs it still needs, or dead with the leg that killed it', () => {
  const hou = liveGame('2026_09_HOU_LAC')
  setup(hou, 'parlays', hou)
  const safe = screen.getByRole('region', { name: copy.tiers.safe })
  expect(safe).toHaveTextContent(copy.alive)
  expect(safe).toHaveTextContent(copy.stillNeeded(2, 2))
})

test('a dead parlay names the leg that missed', () => {
  const ari = liveGame('2026_09_ARI_SEA')
  setup(ari, 'parlays', ari)
  const value = screen.getByRole('region', { name: copy.tiers.value })
  expect(value).toHaveTextContent(copy.dead)
  const killer = tierList(ari.books.draftkings.tiers, 'value')[0].legs.find((l) => l.live?.state === 'lost')!
  expect(value).toHaveTextContent(new RegExp(`${killer.player} (went over|fell short)`))
})

test('a finished game with no lines saved still grades its picks and says why there is no board', () => {
  const g = JSON.parse(JSON.stringify(liveGame('2026_09_NYG_PHI'))) as LiveGame
  for (const b of Object.values(g.books)) { b.lines = []; (b as { tiers?: unknown }).tiers = undefined }
  ;(g as unknown as { lines: null }).lines = null
  setup(g, 'props', g)
  expect(screen.getByRole('region', { name: copy.booksFinished })).toBeInTheDocument()
  expect(screen.getByText(copy.linesNotSaved)).toBeInTheDocument()
})
