import type { Board, BookKey, Game, LiveGame } from '@/api/types'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { copy } from '@/copy'
import { picks } from '@/lib/games'
import { useStore, type Tab } from '@/store'
import { GameTab } from './GameTab'
import { ParlaysTab, slipCount } from './ParlaysTab'
import { PicksTab } from './PicksTab'
import { PropsTab } from './PropsTab'

interface Props { game: Game; live: LiveGame | undefined; book: BookKey; board: Board | undefined }

const TABS: Tab[] = ['picks', 'props', 'game', 'parlays']

// The game page: everything the engine knows about one game, in four tabs with counts.
export function GamePage({ game, live, book, board }: Props) {
  const tab = useStore((s) => s.tab)
  const set = useStore((s) => s.set)
  const g = live ?? game
  const gb = g.books[book]
  const counts: Record<Tab, number> = {
    picks: picks(gb?.legs ?? []).length,
    props: gb?.lines?.length ?? 0,
    game: g.lines?.markets?.length ?? 0,
    parlays: slipCount(gb?.tiers) + slipCount(board?.books[book]?.week),
  }
  return (
    <div className="@container flex flex-col gap-4 p-6">
      <h2 className="text-lg font-semibold">{game.away} at {game.home}</h2>
      <Tabs value={tab} onValueChange={(v) => set({ tab: v as Tab })}>
        <TabsList aria-label="Game page" className="h-9 bg-raised">
          {TABS.map((t) => (
            <TabsTrigger key={t} value={t} aria-label={`${copy.tabs[t]} ${counts[t]}`} className="h-8 gap-1.5 px-3 text-sm data-[state=active]:bg-panel data-[state=active]:text-ink">
              {copy.tabs[t]}
              <span className="num text-xs text-muted">{counts[t]}</span>
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="picks" className="pt-4"><PicksTab game={g} book={book} /></TabsContent>
        <TabsContent value="props" className="pt-4"><PropsTab game={g} book={book} /></TabsContent>
        <TabsContent value="game" className="pt-4"><GameTab game={g} book={book} /></TabsContent>
        <TabsContent value="parlays" className="pt-4"><ParlaysTab game={g} book={book} board={board} /></TabsContent>
      </Tabs>
    </div>
  )
}
