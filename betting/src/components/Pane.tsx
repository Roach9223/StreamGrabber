import { Component, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { copy } from '@/copy'
import { cn } from '@/lib/utils'

interface Props { children: ReactNode; className?: string; label: string }
interface State { error: Error | null }

// One part of the page failing to draw must not take the rest with it.
export class Pane extends Component<Props, State> {
  state: State = { error: null }
  static getDerivedStateFromError(error: Error) { return { error } }
  render() {
    const { children, className, label } = this.props
    return (
      <section aria-label={label} className={cn('@min-[1100px]:min-h-0 min-w-0', className)}>
        {this.state.error ? (
          <div className="flex flex-col items-start gap-3 p-6">
            <p className="text-sm">{copy.paneFailed}</p>
            <p className="max-w-prose text-xs text-muted">{this.state.error.message}</p>
            <Button variant="outline" size="sm" onClick={() => this.setState({ error: null })}>{copy.retry}</Button>
          </div>
        ) : children}
      </section>
    )
  }
}
