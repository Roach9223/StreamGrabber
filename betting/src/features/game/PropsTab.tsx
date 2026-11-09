import type { BookKey, Game, Position } from '@/api/types'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { copy } from '@/copy'
import { teamCode } from '@/lib/teams'
import { cn } from '@/lib/utils'
import { useStore } from '@/store'
import { Offense } from './Offense'

const POS: ('all' | Position)[] = ['all', 'QB', 'RB', 'WR', 'TE']

export function PropsTab({ game, book, final }: { game: Game; book: BookKey; final?: boolean }) {
  const pos = useStore((s) => s.pos)
  const edgesOnly = useStore((s) => s.edgesOnly)
  const set = useStore((s) => s.set)
  const all = game.books[book]?.lines ?? []
  // Roles come from every priced line, so a man keeps his slot when the list is cut to edges.
  const lines = edgesOnly ? all.filter((l) => l.edge > 0 && l.ok !== false) : all
  const away = teamCode(game.away), home = teamCode(game.home)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={pos} onValueChange={(v) => set({ pos: v as 'all' | Position })}>
          <TabsList aria-label="Position" className="h-8 bg-raised">
            {POS.map((p) => (
              <TabsTrigger key={p} value={p} className="h-7 px-3 text-xs data-[state=active]:bg-panel data-[state=active]:text-ink">
                {copy.positions[p]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <button
          type="button"
          aria-pressed={edgesOnly}
          onClick={() => set({ edgesOnly: !edgesOnly })}
          className={cn('h-8 rounded-md border px-3 text-xs transition-colors duration-150', edgesOnly ? 'border-teal text-teal' : 'border-line-strong text-muted hover:text-ink')}
        >
          {copy.edgesOnly}
        </button>
      </div>
      {lines.length === 0 ? (
        <p className="text-sm text-muted">{copy.noEdges}</p>
      ) : (
        <div className="grid grid-cols-1 gap-6 @min-[700px]:grid-cols-2">
          <Offense game={game} team={away} lines={lines} all={all} book={book} pos={pos} final={final} />
          <Offense game={game} team={home} lines={lines} all={all} book={book} pos={pos} final={final} />
        </div>
      )}
    </div>
  )
}
