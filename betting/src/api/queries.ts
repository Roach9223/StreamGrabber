import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type { Board, Health, LivePayload, RecordPayload } from './types'
import type { View } from '@/store'

export type RefreshScope = 'next' | 'all' | 'board'

// The app starts the engine as it launches, so the first checks miss it. Ask fast until it answers.
export const useHealth = () =>
  useQuery({
    queryKey: ['health'],
    queryFn: () => api<Health>('/api/bets/health'),
    refetchInterval: (q) => (q.state.data?.up && q.state.data.ok ? 30000 : 2000),
    retry: false,
  })

export const useBoard = (enabled: boolean) =>
  useQuery({
    queryKey: ['board'],
    queryFn: () => api<Board>('/api/bets/board'),
    refetchInterval: 60000,
    enabled,
  })

// The iframe stays mounted while the shell shows another view, so "on screen" means the window is
// visible and no ancestor of the frame is hidden.
export const onScreen = () => {
  const f = window.frameElement
  return document.visibilityState === 'visible' && !(f && f.closest('[hidden]'))
}

// Scores and counts every 2 s while a game is in play and the page is on screen; once a minute otherwise,
// enough to notice a kickoff. A live call can take the engine a while, so idle polling stays rare.
export const liveInterval = (data: LivePayload | undefined, visible: boolean) =>
  visible && data?.games.some((g) => g.live?.state === 'in') ? 2000 : 60000

export const useLive = (enabled: boolean) =>
  useQuery({
    queryKey: ['live'],
    queryFn: () => api<LivePayload>('/api/bets/live'),
    refetchInterval: (q) => liveInterval(q.state.data, onScreen()),
    enabled,
  })

// The record changes when a game goes final. It feeds the strip everywhere, so it is asked for every
// five minutes, every minute while the Record view is open, and again after a refresh.
export const recordInterval = (view: View) => (view === 'record' ? 60000 : 300000)

export const useRecord = (enabled: boolean, view: View) =>
  useQuery({
    queryKey: ['record'],
    queryFn: () => api<RecordPayload>('/api/bets/record'),
    refetchInterval: recordInterval(view),
    enabled,
  })

export const useRefresh = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (scope: RefreshScope) => api<Board>('/api/bets/refresh', { scope }),
    onSuccess: (board) => {
      qc.setQueryData(['board'], board)
      qc.invalidateQueries({ queryKey: ['record'] })
    },
  })
}
