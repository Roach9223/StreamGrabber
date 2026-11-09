import { Toaster as Sonner, type ToasterProps } from "sonner"

// Dark only; the shell has no light theme.
const Toaster = ({ ...props }: ToasterProps) => (
  <Sonner
    theme="dark"
    className="toaster group"
    style={{
      "--normal-bg": "var(--color-panel)",
      "--normal-text": "var(--color-ink)",
      "--normal-border": "var(--color-line-strong)",
      "--border-radius": "var(--radius-md)",
    } as React.CSSProperties}
    {...props}
  />
)

export { Toaster }
