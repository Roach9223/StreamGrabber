import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import { useBoard, useHealth, useLive, useRecord, useRefresh } from '@/api/queries'
import { BugRow } from '@/components/BugRow'
import { Empty } from '@/components/Empty'
import { Header } from '@/components/Header'
import { Pane } from '@/components/Pane'
import { Slide } from '@/components/motion'
import { copy } from '@/copy'
import { allGames, defaultGame, liveFor } from '@/lib/games'
import { listenShell } from '@/lib/shell'
import { GamePage } from '@/features/game/GamePage'
import { LeftColumn } from '@/features/left/LeftColumn'
import { RecordView } from '@/features/record/RecordView'
import { WeekView } from '@/features/week/WeekView'
import { useStore } from '@/store'

function Shell() {
  const health = useHealth()
  const up = !!health.data?.up && health.data.ok
  const board = useBoard(up)
  const live = useLive(up)
  const record = useRecord(up)
  const refresh = useRefresh()
  const { book, gameId, view, dir, set } = useStore()

  const games = useMemo(() => allGames(board.data, live.data), [board.data, live.data])
  const stale = (board.isError && !!board.data) || (live.isError && !!live.data)

  // A remembered game stands while it is on the board; otherwise the first in play, else the next kickoff.
  // The default waits for the board to answer: the live poll alone lists only games that have kicked off,
  // and falling back on it would lose a remembered game before kickoff.
  const settled = board.isSuccess || board.isError
  const selectedId = gameId && games.some((g) => g.game_id === gameId) ? gameId : settled ? defaultGame(games, live.data)?.game_id ?? null : null
  useEffect(() => {
    if (selectedId && selectedId !== gameId) set({ gameId: selectedId })
  }, [selectedId, gameId, set])
  // A Bet button on the shell's board names a game; show it whatever view was open.
  useEffect(() => listenShell((id) => set({ view: 'game', gameId: id })), [set])

  const onRefresh = () =>
    refresh.mutate('next', {
      onSuccess: () => toast.success(copy.refreshed),
      onError: (e) => toast.error(e.message),
    })

  const week = health.data?.up ? health.data.week : board.data?.week
  const selected = games.find((g) => g.game_id === selectedId)
  const lv = selected ? liveFor(live.data, selected.game_id) : undefined

  return (
    <div className="flex h-full flex-col">
      <Header
        week={week}
        linesPulled={board.data?.window?.lines_pulled}
        stale={stale}
        refreshing={refresh.isPending}
        onRefresh={onRefresh}
        canRefresh={up}
      />
      {health.isSuccess && !up ? (
        <Empty kind="engineDown" />
      ) : up && board.isSuccess && games.length === 0 ? (
        <Empty kind="noGames" />
      ) : (
        <>
          <BugRow games={games} live={live.data} book={book} selectedId={selectedId} />
          <main className="@container min-h-0 flex-1">
            <div className="grid h-full grid-cols-1 content-start overflow-y-auto @min-[1100px]:grid-cols-[520px_minmax(0,1fr)] @min-[1100px]:content-stretch @min-[1100px]:overflow-hidden">
              {/* Keyed by game so the 20 s hold starts fresh on a new game instead of carrying the old one over. */}
              <Pane label="Picks" className="border-b border-line @min-[1100px]:h-full @min-[1100px]:overflow-hidden @min-[1100px]:border-r @min-[1100px]:border-b-0">
                {selected && <LeftColumn key={selected.game_id} game={selected} live={lv} book={book} record={record.data} />}
              </Pane>
              <Pane label="Game" className="@min-[1100px]:h-full @min-[1100px]:overflow-y-auto">
                <Slide id={view === 'game' ? `game:${selectedId}` : view} dir={dir}>
                  {view === 'week' ? (
                    <WeekView board={board.data} live={live.data} book={book} />
                  ) : view === 'record' ? (
                    <RecordView record={record.data} book={book} />
                  ) : selected ? (
                    <GamePage game={selected} live={lv} book={book} board={board.data} />
                  ) : null}
                </Slide>
              </Pane>
            </div>
          </main>
        </>
      )}
      <Toaster position="bottom-right" />
    </div>
  )
}

export default function App({ client }: { client?: QueryClient }) {
  const qc = useMemo(() => client ?? new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } }), [client])
  return (
    <QueryClientProvider client={qc}>
      <Shell />
    </QueryClientProvider>
  )
}
