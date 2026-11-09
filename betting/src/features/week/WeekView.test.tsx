import { render, screen, within } from '@testing-library/react'
import type { Board, BookKey, LivePayload, RecordPayload } from '@/api/types'
import { copy } from '@/copy'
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

test('the week parlays show for a book that has them, with the note that they are not graded', () => {
  setup()
  const card = screen.getByRole('region', { name: copy.weekCard })
  expect(card).toHaveTextContent('2-leg parlay')
  expect(card).toHaveTextContent(copy.pays('+237'))
  expect(card).toHaveTextContent(copy.weekNotGraded)
})

test('a book with no week parlay says so and says why', () => {
  setup('underdog')
  const card = screen.getByRole('region', { name: copy.weekCard })
  expect(card).toHaveTextContent(copy.noParlay(copy.books.underdog))
  expect(card).toHaveTextContent(board.books.underdog.week.why!)
  expect(card).not.toHaveTextContent(copy.weekNotGraded)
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
