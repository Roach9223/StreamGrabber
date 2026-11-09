import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type { Board, Health, LivePayload, RecordPayload } from './types'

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

// Scores and counts, every 2 s while the window is on screen. Nothing is asked for while it is covered.
export const useLive = (enabled: boolean) =>
  useQuery({
    queryKey: ['live'],
    queryFn: () => api<LivePayload>('/api/bets/live'),
    refetchInterval: 2000,
    enabled,
  })

export const useRecord = (enabled: boolean) =>
  useQuery({
    queryKey: ['record'],
    queryFn: () => api<RecordPayload>('/api/bets/record'),
    refetchInterval: 60000,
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
