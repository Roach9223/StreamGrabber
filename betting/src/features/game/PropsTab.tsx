import type { BookKey, Game, Position } from '@/api/types'
import { Empty } from '@/components/Empty'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { copy } from '@/copy'
import { teamCode } from '@/lib/teams'
import { useStore } from '@/store'
import { Offense } from './Offense'

const POS: ('all' | Position)[] = ['all', 'QB', 'RB', 'WR', 'TE']

export function PropsTab({ game, book }: { game: Game; book: BookKey }) {
  const pos = useStore((s) => s.pos)
  const set = useStore((s) => s.set)
  const lines = game.books[book]?.lines ?? []
  if (lines.length === 0) return <Empty kind="noLines" />
  const away = teamCode(game.away), home = teamCode(game.home)
  return (
    <div className="flex flex-col gap-4">
      <Tabs value={pos} onValueChange={(v) => set({ pos: v as 'all' | Position })}>
        <TabsList aria-label="Position" className="h-8 bg-raised">
          {POS.map((p) => (
            <TabsTrigger key={p} value={p} className="h-7 px-3 text-xs data-[state=active]:bg-panel data-[state=active]:text-ink">
              {copy.positions[p]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div className="grid grid-cols-1 gap-6 @min-[700px]:grid-cols-2">
        <Offense game={game} team={away} lines={lines} book={book} pos={pos} home={false} />
        <Offense game={game} team={home} lines={lines} book={book} pos={pos} home />
      </div>
    </div>
  )
}
