import { create } from 'zustand'
import type { BookKey, Position } from '@/api/types'
import type { Dir } from '@/components/motion'

export type View = 'game' | 'week' | 'record'
export type Tab = 'props' | 'game' | 'parlays'

export interface State {
  book: BookKey
  gameId: string | null
  view: View
  tab: Tab
  pos: 'all' | Position
  market: 'all' | string
  edgesOnly: boolean
  dir: Dir
  set: (partial: Partial<Omit<State, 'set'>>) => void
}

const BOOKS: BookKey[] = ['underdog', 'draftkings', 'fanduel']
const TABS: Tab[] = ['props', 'game', 'parlays']

const read = (key: string) => {
  try { return localStorage.getItem(key) } catch { return null }
}
const write = (key: string, v: string | null) => {
  try { v == null ? localStorage.removeItem(key) : localStorage.setItem(key, v) } catch { /* private window */ }
}

const shellBook = read('book')
const savedTab = read('betting.tab')

export const useStore = create<State>((set) => ({
  book: BOOKS.includes(shellBook as BookKey) ? (shellBook as BookKey) : 'underdog',
  gameId: read('betting.gameId'),
  view: 'game',
  tab: TABS.includes(savedTab as Tab) ? (savedTab as Tab) : 'props',
  pos: 'all',
  market: 'all',
  edgesOnly: false,
  dir: 'right',
  set: (partial) => {
    if (partial.book !== undefined) write('book', partial.book)
    if (partial.gameId !== undefined) write('betting.gameId', partial.gameId)
    if (partial.tab !== undefined) write('betting.tab', partial.tab)
    set(partial)
  },
}))
