import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { BookKey, RecordPayload } from '@/api/types'
import { copy } from '@/copy'
import { RECORD } from '@/test/fixtures'
import { RecordView } from './RecordView'

const record = RECORD as unknown as RecordPayload

const setup = (book: BookKey = 'draftkings') => render(<RecordView record={record} book={book} />)

const rowNamed = (table: HTMLElement, name: string) =>
  within(table).getAllByRole('row').find((r) => within(r).queryByText(name) != null)!

test('props are grouped: the whole book first, then by stat, side, pricing and tier', () => {
  setup()
  const table = within(screen.getByRole('region', { name: copy.kinds.prop })).getByRole('table')
  const all = rowNamed(table, copy.allPicks)
  expect(all).toHaveTextContent('43')
  expect(all).toHaveTextContent('23-20')
  expect(all).toHaveTextContent('53%')
  expect(all).toHaveTextContent(copy.boardSaid('55%'))
  expect(all).toHaveTextContent('-0.08')
  expect(all).toHaveTextContent('-0.2%')
  expect(all).toHaveTextContent('9%')
  const receptions = rowNamed(table, 'Receptions')
  expect(receptions).toHaveTextContent('18')
  expect(receptions).toHaveTextContent('9-9')
  expect(within(table).getByText(copy.groups.stat)).toBeInTheDocument()
  expect(within(table).getByText(copy.groups.side)).toBeInTheDocument()
})

test('stacks get their own table', () => {
  setup()
  const table = within(screen.getByRole('region', { name: copy.kinds.stack })).getByRole('table')
  expect(rowNamed(table, copy.allPicks)).toHaveTextContent('12')
  expect(rowNamed(table, copy.tiers.safe)).toHaveTextContent('4')
})

test('a book with no stacks shows the words instead of an empty table', () => {
  setup('underdog')
  const region = screen.getByRole('region', { name: copy.kinds.stack })
  expect(within(region).queryByRole('table')).toBeNull()
  expect(region).toHaveTextContent(copy.noneGraded)
})

test('the Dec 1 check is in words from the Underdog close-window picks', () => {
  setup()
  const check = screen.getByRole('status')
  expect(check).toHaveTextContent(copy.stopCheck(11, '-0.2%'))
})

test('clicking a column header sorts the table by it', async () => {
  setup()
  const table = within(screen.getByRole('region', { name: copy.kinds.prop })).getByRole('table')
  await userEvent.click(within(table).getByRole('button', { name: copy.units }))
  const rows = within(table).getAllByRole('row').slice(1)
  const units = rows.map((r) => within(r).getAllByRole('cell')[5].textContent)
  const nums = units.filter((u) => u !== '').map(Number)
  expect(nums).toEqual([...nums].sort((a, b) => b - a))
})
