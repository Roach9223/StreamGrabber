import type { BookKey, Game, LiveGame, RecordPayload } from '@/api/types'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { copy } from '@/copy'
import { gameState } from '@/lib/games'
import { useStore, type Tab } from '@/store'
import { BooksResult } from './BooksResult'
import { GameTab } from './GameTab'
import { Matchup } from './Matchup'
import { slipCount } from '@/lib/parlay'
import { ParlaysTab } from './ParlaysTab'
import { PropsTab } from './PropsTab'

interface Props { game: Game; live: LiveGame | undefined; book: BookKey; record: RecordPayload | undefined }

const TABS: Tab[] = ['props', 'game', 'parlays']

// The depth behind the picks on the left. Before and during a game it opens on the matchup; after it,
// on how each book's picks finished. A tab with nothing in it is not drawn.
export function GamePage({ game, live, book, record }: Props) {
  const tab = useStore((s) => s.tab)
  const set = useStore((s) => s.set)
  const g = live ?? game
  const gb = g.books[book]
  const final = gameState(game, live) === 'final'
  const counts: Record<Tab, number> = {
    props: gb?.lines?.length ?? 0,
    game: g.lines?.markets?.length ?? 0,
    parlays: slipCount(gb?.tiers),
  }
  // A book with no parlay here still gets the tab: the reason there is none is information.
  const have = TABS.filter((t) => counts[t] > 0 || (t === 'parlays' && !!gb?.tiers?.why))
  const shown = have.includes(tab) ? tab : have[0]
  return (
    <div className="@container flex flex-col gap-4 p-6">
      <h2 className="text-lg font-semibold">{game.away} at {game.home}</h2>
      {final ? <BooksResult game={g} /> : <Matchup game={g} />}
      {have.length > 0 ? (
        <Tabs value={shown} onValueChange={(v) => set({ tab: v as Tab })}>
          <TabsList aria-label="Game page" className="h-9 bg-raised">
            {have.map((t) => {
              const label = t === 'props' && final ? copy.propsGraded : copy.tabs[t]
              return (
                <TabsTrigger key={t} value={t} aria-label={`${label} ${counts[t]}`} className="h-8 gap-1.5 px-3 text-sm data-[state=active]:bg-panel data-[state=active]:text-ink">
                  {label}
                  <span className="num text-xs text-muted">{counts[t]}</span>
                </TabsTrigger>
              )
            })}
          </TabsList>
          <TabsContent value="props" className="pt-4"><PropsTab game={g} book={book} final={final} /></TabsContent>
          <TabsContent value="game" className="pt-4"><GameTab game={g} book={book} /></TabsContent>
          <TabsContent value="parlays" className="pt-4"><ParlaysTab game={g} book={book} record={record} /></TabsContent>
        </Tabs>
      ) : final ? (
        <p className="text-sm text-muted">{copy.linesNotSaved}</p>
      ) : (
        <div>
          <p className="text-sm">{copy.noLinesYet}</p>
          <p className="text-xs text-muted">{copy.noLinesHint}</p>
        </div>
      )}
    </div>
  )
}
