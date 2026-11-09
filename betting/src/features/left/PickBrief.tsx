import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { BookKey, Leg } from '@/api/types'
import { copy } from '@/copy'
import { fmtChance, fmtEdge, fmtPrice } from '@/lib/format'
import { sideWord } from '@/lib/words'

interface Props { leg: Leg | null; book: BookKey; onClose: () => void }

// Why the engine likes a pick, what it is wary of, and what the other side would pay.
export function PickBrief({ leg, book, onClose }: Props) {
  return (
    <Dialog open={!!leg} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md border-line-strong bg-panel text-ink">
        {leg && (
          <>
            <DialogHeader>
              <DialogTitle className="text-lg">{leg.player}</DialogTitle>
              <DialogDescription className="num text-muted">
                {leg.label} {fmtPrice(leg.price)} · {fmtChance(leg.win)} · {fmtEdge(leg.edge)}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4 text-sm">
              <Block title={copy.why}>
                <ul className="flex flex-col gap-1">{leg.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              </Block>
              {(leg.flags.length > 0 || copy.trust[leg.trust]) && (
                <Block title={copy.whyNot}>
                  <ul className="flex flex-col gap-1">
                    {leg.flags.map((f) => <li key={f}>{f}</li>)}
                    {copy.trust[leg.trust] && <li className="text-muted">{copy.trust[leg.trust]}</li>}
                  </ul>
                </Block>
              )}
              <Block title={copy.marketVsModel}>
                <p>
                  {copy.marketSays(fmtChance(leg.market))}, {copy.modelSays(fmtChance(leg.model ?? leg.win))}. {copy.booksPricing(leg.books)}.
                </p>
              </Block>
              {leg.other && <Block title={copy.otherSide}>
                <p className="num">
                  {sideWord(leg.other.side, book)} {leg.line} {fmtPrice(leg.other.price)} · {fmtChance(leg.other.win)} · {fmtEdge(leg.other.edge)}
                </p>
              </Block>}
              {leg.stake != null && <p className="text-xs text-muted">{copy.stake(leg.stake)}</p>}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </div>
  )
}
