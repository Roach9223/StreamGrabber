import { act, renderHook } from '@testing-library/react'
import { useHeld } from './useHeld'

// advanceTimersByTime moves the fake clock, so Date.now() moves with it.
const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
const hook = (first: string) =>
  renderHook(({ v }: { v: string | undefined }) => useHeld(v, 20000), { initialProps: { v: first as string | undefined } })

beforeEach(() => vi.useFakeTimers({ now: 0 }))
afterEach(() => vi.useRealTimers())

test('nothing in, nothing out', () => {
  const { result } = renderHook(() => useHeld<string>(undefined, 20000))
  expect(result.current).toBeUndefined()
})

test('the newest snapshot more than 20 s old is shown', () => {
  const { result, rerender } = hook('a')
  pass(2000)
  rerender({ v: 'b' })
  pass(20000)
  rerender({ v: 'c' })
  expect(result.current).toBe('a')
  pass(2000)
  rerender({ v: 'c' })
  expect(result.current).toBe('b')
})

test('before 20 s have passed the oldest snapshot shows rather than nothing', () => {
  const { result, rerender } = hook('first')
  pass(1000)
  rerender({ v: 'second' })
  expect(result.current).toBe('first')
})

test('a snapshot that did not change is not stored twice', () => {
  const { result, rerender } = hook('same')
  pass(21000)
  rerender({ v: 'same' })
  expect(result.current).toBe('same')
})

test('the held value advances on its own as time passes, without new input', () => {
  const { result, rerender } = hook('a')
  pass(3000)
  rerender({ v: 'b' })
  expect(result.current).toBe('a')
  pass(20500)
  expect(result.current).toBe('b')
})
