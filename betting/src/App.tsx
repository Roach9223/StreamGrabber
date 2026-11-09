import { copy } from './copy'

export default function App() {
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-[60px] items-center gap-4 border-b border-line px-6">
        <h1 className="text-xl font-semibold">{copy.title}</h1>
      </header>
    </div>
  )
}
