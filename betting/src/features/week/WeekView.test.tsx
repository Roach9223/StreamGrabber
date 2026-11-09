import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Board, BookKey, LivePayload } from '@/api/types'
import { copy } from '@/copy'
import { useStore } from '@/store'
import { BOARD, LIVE } from '@/test/fixtures'
import { WeekView } from './WeekView'

const board = BOARD as unknown as Board
const live = LIVE as unknown as LivePayload

const setup = (book: BookKey = 'draftkings', lv?: LivePayload) => {
  useStore.setState({ book, view: 'week', gameId: null })
  render(<WeekView board={board} live={lv} book={book} />)
}

beforeEach(() => localStorage.clear())

test('the best picks of the week are ranked by edge across games', () => {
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

test('the week card shows the slip for the book, or why there is none', () => {
  setup()
  const card = screen.getByRole('region', { name: copy.weekCard })
  expect(card).toHaveTextContent('2-leg parlay')
  expect(card).toHaveTextContent('+237')
})

test('the week card for a book with no slip says why', () => {
  setup('underdog')
  const card = screen.getByRole('region', { name: copy.weekCard })
  expect(card).toHaveTextContent(board.books.underdog.week.why!)
})

test('the by-game list selects a game', async () => {
  setup()
  const list = screen.getByRole('list', { name: copy.byGame })
  const items = within(list).getAllByRole('listitem')
  expect(items).toHaveLength(2)
  expect(items[0]).toHaveTextContent('Buccaneers at Bears')
  await userEvent.click(within(items[1]).getByRole('button'))
  expect(useStore.getState().gameId).toBe('2026_09_BUF_MIN')
  expect(useStore.getState().view).toBe('game')
})

test('the track record block shows the three cells with their tone', () => {
  setup()
  const block = screen.getByRole('region', { name: copy.trackRecord })
  const cells = within(block).getAllByRole('listitem')
  expect(cells).toHaveLength(3)
  expect(cells[0]).toHaveTextContent('57.1%')
  expect(cells[0]).toHaveTextContent('Lower picks won at the close')
  expect(cells[0]).toHaveAttribute('data-tone', 'ok')
  expect(cells[1]).toHaveAttribute('data-tone', 'warn')
  expect(cells[2]).toHaveTextContent('No profit')
})

test('the record button opens the record view', async () => {
  setup()
  await userEvent.click(screen.getByRole('button', { name: copy.seeRecord }))
  expect(useStore.getState().view).toBe('record')
})
