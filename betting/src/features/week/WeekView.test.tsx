import { render, screen, within } from '@testing-library/react'
import type { Board, BookKey, LivePayload, RecordPayload, WeekParlay } from '@/api/types'
import { copy } from '@/copy'
import { tierList } from '@/lib/parlay'
import { useStore } from '@/store'
import { BOARD, LIVE, RECORD } from '@/test/fixtures'
import { WeekView } from './WeekView'

const board = BOARD as unknown as Board
const live = LIVE as unknown as LivePayload
const record = RECORD as unknown as RecordPayload

const setup = (book: BookKey = 'draftkings', lv?: LivePayload) => {
  useStore.setState({ book, view: 'week', gameId: null })
  render(<WeekView board={board} live={lv} book={book} record={record} />)
}

beforeEach(() => localStorage.clear())

test('the best picks still to play are ranked by edge across games', () => {
  setup()
  const list = screen.getByRole('list', { name: copy.bestPicks })
  const items = within(list).getAllByRole('listitem')
  expect(items.length).toBeLessThanOrEqual(12)
  expect(items[0]).toHaveTextContent('Justin Jefferson')
  expect(items[0]).toHaveTextContent('+9.0')
  expect(items[0]).toHaveTextContent('BUF at MIN')
  expect(items[1]).toHaveTextContent('T.J. Hockenson')
})

test('settled games stay out of the best picks; games in play stay in', () => {
  setup('draftkings', live)
  const list = screen.getByRole('list', { name: copy.bestPicks })
  expect(list).not.toHaveTextContent('Devin Singletary') // Giants at Eagles, final
  expect(list).toHaveTextContent('Ladd McConkey') // Texans at Chargers, in play
})

test('the week parlays come first, by category, each tagged with its game or games', () => {
  setup()
  const card = screen.getByRole('region', { name: copy.weekCard })
  expect(card).toHaveTextContent('2-leg parlay')
  expect(card).toHaveTextContent(copy.pays('+237'))
  const one = tierList(board.books.draftkings.week, 'safe')[0]
  const safe = within(card).getByRole('region', { name: copy.tiers.safe })
  for (const id of new Set(one.legs.map((l) => l.game_id))) expect(safe).toHaveTextContent(id.split('_').slice(2).join(' at '))
  const picks = screen.getByRole('region', { name: copy.bestPicks })
  expect(card.compareDocumentPosition(picks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

test('a week parlay that has started is listed with how it stands, and opens to its legs', () => {
  const one = tierList(board.books.draftkings.week, 'safe')[0]
  const marked = { ...one, legs: one.legs.map((l, i) => ({ ...l, live: { have: i ? 2 : 9, state: i ? 'ahead' : 'won', pace: null } })) }
  const kickoffs = Object.fromEntries(one.legs.map((l) => [l.game_id, '2026-11-08T18:00:00+00:00']))
  const kept = { week: '2026_09', book: 'draftkings', key: 'safe', first: '2026-11-08T18:00:00+00:00', kickoffs, entry: marked } as unknown as WeekParlay
  setup('draftkings', { ...live, week: [kept, { ...kept, book: 'fanduel' }, { ...kept, week: '2026_08' }] })
  const list = screen.getByRole('region', { name: copy.weekStarted })
  expect(within(list).getAllByRole('group')).toHaveLength(1) // this book, this week
  expect(list).toHaveTextContent(copy.alive)
  expect(list).toHaveTextContent(copy.stillNeeded(1, one.legs.length))
})

test('a book with no week parlay says so and says why', () => {
  setup('underdog')
  const card = screen.getByRole('region', { name: copy.weekCard })
  expect(card).toHaveTextContent(copy.noParlay(copy.books.underdog))
  expect(card).toHaveTextContent(board.books.underdog.week.why!)
  expect(screen.queryByRole('region', { name: copy.weekStarted })).toBeNull()
})

test('the games are listed once, on the left, not again here', () => {
  setup()
  expect(screen.queryByRole('list', { name: copy.byGame })).toBeNull()
})

test('the test results shown are the ones for this kind of book', () => {
  setup()
  const cells = within(screen.getByRole('region', { name: copy.trackRecord })).getAllByRole('listitem')
  const want = board.track.filter((t) => t.book !== 'underdog')
  expect(cells).toHaveLength(want.length)
  expect(cells[0]).toHaveTextContent(want[0].value)
  expect(cells[0]).toHaveAttribute('data-tone', want[0].tone)
})
