import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

// The fixtures were saved during week 9. The clock sits in that afternoon so a game still to come
// reads as still to come whenever the suite runs.
beforeEach(() => { vi.setSystemTime(new Date('2026-11-08T23:00:00Z')) })
afterEach(() => cleanup())

// jsdom has no ResizeObserver; Radix ScrollArea asks for one when a child is clicked.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
}
