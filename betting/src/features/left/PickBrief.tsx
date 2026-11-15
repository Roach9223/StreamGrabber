import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { BookKey, Leg } from '@/api/types'
import { copy } from '@/copy'
import { fmtChance, fmtEdge, fmtLine, fmtPrice } from '@/lib/format'
import { sideWord } from '@/lib/words'

interface Props { leg: Leg | null; book: BookKey; onClose: () => void }

// The projection is an average, and yardage runs long on one side: a pick can sit under a line
// its average is above. Say which it is, the shape of the stat or the market's price.
function avgNote(leg: Leg, book: BookKey) {
  if (leg.pred == null || leg.stat === 'anytime_td') return null
  const against = leg.side === 'under' ? leg.pred > leg.line : leg.pred < leg.line
  if (!against) return null
  const avg = fmtLine(leg.pred, 1)
  return leg.side === 'under' && leg.model != null && leg.model > 0.5
    ? copy.avgSkew(avg, leg.line, sideWord(leg.side, book), fmtChance(leg.model))
    : copy.avgMarket(avg, leg.line)
}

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
                <ul className="flex flex-col gap-1">
                  {leg.reasons.map((r) => <li key={r}>{r}</li>)}
                  {avgNote(leg, book) && <li className="text-muted">{avgNote(leg, book)}</li>}
                </ul>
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
