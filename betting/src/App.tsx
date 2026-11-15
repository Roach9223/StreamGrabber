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
import { useHeld } from '@/hooks/useHeld'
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
  const { book, gameId, view, dir, set } = useStore()
  const record = useRecord(up, view)
  const refresh = useRefresh()

  // Everything live on the page runs about 20 s behind, in step with the stream the relay plays,
  // so no score, count or state tells the ending first. One hold for the whole payload keeps the
  // bugs, the left column and the game page on the same moment and gives a newly chosen game history.
  const shown = useHeld(live.data)
  const games = useMemo(() => allGames(board.data, shown), [board.data, shown])
  const stale = (board.isError && !!board.data) || (live.isError && !!live.data)

  // A remembered game stands while it is on the board; otherwise the first in play, else the next kickoff.
  // The default waits for the board to answer: the live poll alone lists only games that have kicked off,
  // and falling back on it would lose a remembered game before kickoff.
  const settled = board.isSuccess || board.isError
  const selectedId = gameId && games.some((g) => g.game_id === gameId) ? gameId : settled ? defaultGame(games, shown)?.game_id ?? null : null
  useEffect(() => {
    if (selectedId && selectedId !== gameId) set({ gameId: selectedId })
  }, [selectedId, gameId, set])
  // A Bet button on the shell's board names a game; show it whatever view was open.
  useEffect(() => listenShell((id) => set({ view: 'game', gameId: id })), [set])

  // A new game or view starts at its top, not where the last one was scrolled to.
  const showing = view === 'game' ? `game:${selectedId}` : view
  useEffect(() => {
    for (const el of document.querySelectorAll('main, main section[aria-label="Game"]')) el.scrollTo?.({ top: 0 })
  }, [showing])

  const onRefresh = () =>
    refresh.mutate('next', {
      onSuccess: () => toast.success(copy.refreshed),
      onError: (e) => toast.error(e.message),
    })

  const week = health.data?.up ? health.data.week : board.data?.week
  const selected = games.find((g) => g.game_id === selectedId)
  // The engine pulls lines again at each game's final call; the next one still to come.
  const nextPull = games.map((g) => g.final_call_at).filter((t): t is string => !!t && new Date(t).getTime() > Date.now()).sort()[0]
  const lv = selected ? liveFor(shown, selected.game_id) : undefined

  return (
    <div className="flex h-full flex-col">
      <Header
        week={week}
        linesPulled={board.data?.window?.lines_pulled}
        nextPull={nextPull}
        credits={health.data?.up ? health.data.credits_left : undefined}
        stale={stale}
        refreshing={refresh.isPending}
        onRefresh={onRefresh}
        canRefresh={up}
      />
      {health.isSuccess && !up ? (
        <Empty kind="engineDown" />
      ) : up && board.isError && !board.data ? (
        <Empty kind="boardFailed" hint={board.error.message} onRetry={() => board.refetch()} />
      ) : up && board.isPending ? (
        <Empty kind="loading" />
      ) : up && board.isSuccess && games.length === 0 ? (
        <Empty kind="noGames" />
      ) : (
        <>
          <BugRow games={games} live={shown} book={book} selectedId={selectedId} />
          <main className="@container min-h-0 flex-1">
            <div className="grid h-full grid-cols-1 content-start overflow-y-auto @min-[1100px]:grid-cols-[440px_minmax(0,1fr)] @min-[1100px]:content-stretch @min-[1100px]:overflow-hidden">
              <Pane label="Picks" className="border-b border-line @min-[1100px]:h-full @min-[1100px]:overflow-hidden @min-[1100px]:border-r @min-[1100px]:border-b-0">
                <LeftColumn game={selected} live={lv} book={book} record={record.data} games={games} allLive={shown} week={week} />
              </Pane>
              <Pane label="Game" className="@min-[1100px]:h-full @min-[1100px]:overflow-y-auto">
                <Slide id={showing} dir={dir}>
                  {view === 'week' ? (
                    <WeekView board={board.data} live={shown} book={book} record={record.data} />
                  ) : view === 'record' ? (
                    <RecordView record={record.data} book={book} />
                  ) : selected ? (
                    <GamePage game={selected} live={lv} book={book} record={record.data} />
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
