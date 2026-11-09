import type { Tier } from '@/api/types'
import { copy } from '@/copy'
import { fmtChance, fmtPrice } from '@/lib/format'

// A parlay the engine would take: its legs, the chance, what it pays and the price it needs.
export function Slip({ title, tier }: { title: string; tier: Tier }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3 rounded-md bg-panel p-4">
      <header className="flex items-baseline gap-2">
        <h3 className="font-semibold">{title}</h3>
        <span className="text-xs text-muted">{tier.kind}</span>
        <span className="num ml-auto text-lg font-semibold text-green">{tier.pays}</span>
      </header>
      <ul className="flex flex-col gap-1 text-sm">
        {tier.legs.map((l) => (
          <li key={`${l.game_id}-${l.player_id}-${l.stat}-${l.line}`} className="flex items-baseline gap-2">
            <span className="font-medium">{l.player}</span>
            <span className="num text-muted">{l.label}</span>
            <span className="num ml-auto text-muted">{fmtPrice(l.price)}</span>
          </li>
        ))}
      </ul>
      <dl className="num grid grid-cols-3 gap-2 text-sm">
        <div><dt className="text-2xs uppercase tracking-wide text-muted">{copy.tierChance}</dt><dd className="font-semibold">{fmtChance(tier.chance)}</dd></div>
        <div><dt className="text-2xs uppercase tracking-wide text-muted">{copy.tierPays}</dt><dd className="font-semibold">{tier.pays}</dd></div>
        <div><dt className="text-2xs uppercase tracking-wide text-muted">{copy.tierStake}</dt><dd className="font-semibold">{(tier.stake * 100).toFixed(1)}%</dd></div>
      </dl>
      <p className="text-sm">{tier.need}</p>
      {tier.because && <p className="text-xs text-muted"><span className="font-medium text-ink">{copy.because}. </span>{tier.because}</p>}
      {tier.against && <p className="text-xs text-muted"><span className="font-medium text-ink">{copy.against}. </span>{tier.against}</p>}
      {tier.terms && <p className="text-xs text-dim">{tier.terms}</p>}
    </section>
  )
}
