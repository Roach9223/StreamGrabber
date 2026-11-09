import { render, screen } from '@testing-library/react'
import type { Line } from '@/api/types'
import { BOARD } from '@/test/fixtures'
import { LineCell } from '@/features/game/LineCell'
import { Roll, Slide, useFlash } from './motion'

test('Roll remounts the number when it changes, so the roll plays again', () => {
  const { rerender } = render(<Roll value={12} />)
  const first = screen.getByText('12')
  expect(first).toHaveClass('roll-in')
  rerender(<Roll value={14} />)
  const second = screen.getByText('14')
  expect(second).not.toBe(first)
  expect(screen.queryByText('12')).toBeNull()
})

test('Slide carries the direction the selection moved in', () => {
  const { rerender } = render(<Slide id="a" dir="right"><p>one</p></Slide>)
  expect(screen.getByText('one').parentElement).toHaveAttribute('data-dir', 'right')
  rerender(<Slide id="b" dir="left"><p>two</p></Slide>)
  expect(screen.getByText('two').parentElement).toHaveAttribute('data-dir', 'left')
})

function Probe({ state }: { state: string }) {
  const flash = useFlash(state)
  return <div data-testid="probe" data-flash={flash ?? undefined} />
}

test('useFlash fires once when the state changes and not at mount', () => {
  const { rerender } = render(<Probe state="ahead" />)
  expect(screen.getByTestId('probe')).not.toHaveAttribute('data-flash')
  rerender(<Probe state="ahead" />)
  expect(screen.getByTestId('probe')).not.toHaveAttribute('data-flash')
  rerender(<Probe state="lost" />)
  expect(screen.getByTestId('probe')).toHaveAttribute('data-flash', 'lost')
})

test('a line cell flashes its border in the new state color when the count changes state', () => {
  const game = BOARD.games.find((g) => g.game_id === '2026_09_TB_CHI')!
  const line = game.books.draftkings.lines[0] as unknown as Line
  const ahead = { ...line, live: { have: 1, state: 'ahead' as const, pace: 2 } }
  const { rerender } = render(<LineCell line={ahead} book="draftkings" />)
  const cell = screen.getByRole('group')
  expect(cell).not.toHaveAttribute('data-flash')
  rerender(<LineCell line={{ ...ahead, live: { have: 3, state: 'lost', pace: null } }} book="draftkings" />)
  expect(cell).toHaveAttribute('data-flash', 'lost')
})
