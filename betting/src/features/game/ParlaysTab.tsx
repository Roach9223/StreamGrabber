import type { Board, BookKey, Game, Tiers } from '@/api/types'
import { copy } from '@/copy'
import { TierCards } from './PicksTab'

export const slipCount = (t: Tiers | undefined) => (t ? ['safe', 'value', 'aggressive'].filter((k) => t[k as keyof Tiers]).length : 0)

export function ParlaysTab({ game, book, board }: { game: Game; book: BookKey; board: Board | undefined }) {
  const gameTiers = game.books[book]?.tiers
  const weekTiers = board?.books[book]?.week
  return (
    <div className="flex flex-col gap-6">
      <section aria-label={copy.gameParlays} className="flex flex-col gap-3">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{copy.gameParlays}</h3>
        {slipCount(gameTiers) > 0 || gameTiers?.why ? <TierCards tiers={gameTiers} /> : <p className="text-sm text-muted">{copy.noParlays}</p>}
      </section>
      <section aria-label={copy.weekParlays} className="flex flex-col gap-3">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{copy.weekParlays}</h3>
        {slipCount(weekTiers) > 0 || weekTiers?.why ? <TierCards tiers={weekTiers} /> : <p className="text-sm text-muted">{copy.noParlays}</p>}
      </section>
    </div>
  )
}
