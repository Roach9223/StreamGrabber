# Betting redo implementation plan

> Execute task by task, tests first, a local commit per task. Steps are checkboxes.

**Goal:** replace the Betting page and the Bet window with the Broadcast Scorebug React app inside the current window.
**Architecture:** a Vite React app in `betting/` built to `public/betting/`, mounted as an iframe in `#view-betting`, TanStack Query over the four `/api/bets/*` endpoints, a zustand store for selection, the 20 s hold in a hook. Old betting code deleted at the end.
**Stack:** React 19, TypeScript, Vite 6, Tailwind v4, shadcn/ui, TanStack Query 5, zustand, sonner, lucide-react, @fontsource/archivo and archivo-narrow, Vitest + Testing Library + jsdom, bun.
**Spec:** `docs/plans/2026-11-08-betting-redo.md`. Direction contract: `.impeccable/surfaces/betting.md`. Read `reference/craft-floor.md` before Task 4.

## Global constraints
- Public repo: no engine project name, no data vendor names, anywhere in `betting/`, fixtures included (grep before each commit).
- No remote fonts, no telemetry, no new network. Fetches go to the same origin only.
- Copy in `betting/src/copy.ts` only; Josh's voice, no em dashes, no hype words.
- Tokens from the contract: ground #141618, panel #1b1f23, line #24282c, text #fff, muted #9aa3ad, amber #f5b400, green #3ddc84, loss red #e5484d; radius 4 and 6; Archivo for text, Archivo Narrow tabular for numbers.
- Every pair of text and ground meets AA. Every animation has a `motion-reduce` fallback.
- Desktop only: page widths 900 to 3240. Nothing pushed.

## Review focus (tests pinned to the owning task)
1. A game whose book has no lines yet (BUF at MIN) must render a bug and an empty Props tab, not crash (Task 6).
2. Live poll fails after data was shown: old data stays with a stale badge, no blank pane (Task 4).
3. A leg with `price: null` (Underdog) shows no price and no "null" (Task 2).
4. Snap share unknown for every player: slots fall back to the biggest line and still label QB1 to TE1 (Task 2).
5. Hold ring at kickoff: fewer than 20 s of snapshots shows the oldest one, never nothing (Task 3).

## File structure
```
betting/                      vite.config.ts (base /betting/, outDir ../public/betting, proxy /api -> 47811), vitest.config.ts
betting/src/main.tsx          QueryClientProvider, Toaster, App
betting/src/App.tsx           header + bug row + work area; routes by store.view: game | week | record
betting/src/copy.ts           every string
betting/src/api/{types,client,queries}.ts
betting/src/lib/{words,teams,games,slots,format}.ts   pure helpers, all unit-tested
betting/src/store.ts          zustand: book, gameId, view, tab, pos, market (gameId, tab persisted)
betting/src/hooks/useHeld.ts  20 s hold
betting/src/components/{Header,BugRow,Bug,Pane,Empty,RecordStrip}.tsx
betting/src/features/left/{PickLines,PickBrief,LiveLegs,Situation,DriveTouches,NextScore}.tsx
betting/src/features/game/{GamePage,PicksTab,PropsTab,Offense,Slot,LineCell,GameTab,MarketCard,SimBox,OutBlock,ParlaysTab,Slip}.tsx
betting/src/features/{week/WeekView,record/RecordView}.tsx
betting/src/test/{setup.ts,fixtures.ts}   loads tools/fixtures/bets/*.json
tools/fixtures/bets/{board,live,record}.json
```

### Task 1: scaffold and mount
Files: create `betting/` (bun create vite, react-ts), `tools/fixtures/bets/*.json` (copy board4, live1, ledger from the session scratchpad), modify `tools/build.js` (run `bun run build` in `betting/` before pkg), `public/index.html:111` (iframe `src="/betting/index.html"` filling the section), `public/styles.css` (`#view-betting iframe{width:100%;height:100%;border:0}`), `package.json` test script adds `cd betting && bun run test`.
- [ ] Scaffold, add Tailwind v4 (`@tailwindcss/vite`), shadcn init (New York, neutral, CSS variables), fontsource Archivo + Archivo Narrow, zustand, @tanstack/react-query, sonner, lucide-react, vitest, @testing-library/react, jsdom.
- [ ] `vite.config.ts` as in the file structure; `bun run build` writes `public/betting/index.html` and assets under `public/betting/assets/`.
- [ ] Smoke test `App.test.tsx`: renders the title from copy. Run, fail, write `App.tsx` with the header only, pass.
- [ ] `node server.js`, open `/betting/index.html`, the title shows; the shell's Betting view shows the iframe.
- [ ] Commit "Betting: React app scaffold mounted in the Betting view".

### Task 2: types, client, words and ordering
Files: `api/types.ts` (Board, Game, Book, Leg, Line, Tiers, Tier, Market, Side, Offer, Sim, Out, Brief, Read, LivePayload, LiveGame, LiveState, Situation, Drive, Record, Summary, Row; field names exactly as the fixtures), `api/client.ts`, `lib/*.ts`, tests beside each.
Produces: `api<T>(path, body?)` throws `Error(copy.apiFailed(status))`; `statWord(stat)`, `statShort(stat)`, `stateWord(state)`, `driveWord(result)`, `marketWord(m)`; `fmtPrice(p: number|null)` ('' for null, '+143', '-108'), `fmtChance(0.436)` '43.6%', `fmtEdge(0.06)` '+6.0', `fmtLine(1.5)`; `teamCode(fullName)`, `TEAM_COLORS[code]` (32 entries, primary and a second), `nick(code)`; `gameState(g, live?)` 'pre'|'live'|'final'; `bugCount(g, book, live?)` the three count sentences; `defaultGame(games, live)` first live else next kickoff; `orderSlots(lines: Line[], position?: Pos)` returns `{slot: 'QB1'|'RB1'|..., player, team, position, share, lines: Line[]}[]` ordered by share then biggest line, then `alsoPriced`.
- [ ] Tests: `format.test.ts` (null price, +143, chance, edge), `games.test.ts` (state for the three fixture games, bugCount words, defaultGame picks ARI at SEA from the live fixture), `slots.test.ts` (TB at CHI: QB1 Mayfield, RB1 Irving, RB2 Gainwell by share; all shares null falls back to biggest line and still labels), `teams.test.ts` (32 codes, every color pair over 3:1 on white text or black text chosen).
- [ ] Run, fail, implement, pass. Commit "Betting: types, client and the words".

### Task 3: store and the hold
Files: `store.ts`, `hooks/useHeld.ts`, tests.
Produces: `useStore()` with `{book, gameId, view: 'game'|'week'|'record', tab: 'picks'|'props'|'game'|'parlays', pos: 'all'|'QB'|'RB'|'WR'|'TE', market: 'all'|string, set(partial)}`, `book` read from and written to `localStorage.book` (the shell's key), `gameId` and `tab` persisted under `betting.*`; `useHeld<T>(value: T|undefined, ms = 20000): T|undefined` keeps a ring of `{at, value}` and returns the newest entry at least `ms` old, else the oldest.
- [ ] Tests with `vi.useFakeTimers`: three snapshots at 0, 2, 22 s return the 0 s one at 22 s and the 2 s one at 24 s; a single snapshot at 1 s returns it; store persists gameId and reads the shell's book.
- [ ] Implement, pass. Commit "Betting: selection store and the 20 s hold".

### Task 4: queries, shell, bug row, empty states
Files: `api/queries.ts` (`useHealth` 2 s until ok then 30 s, `useBoard` 60 s, `useLive(enabled)` 2 s while the document is visible, `useRecord`, `useRefresh` mutation invalidating board and record, `scope` body), `App.tsx`, `components/*`.
- [ ] Tests (`msw` or a mocked `api`): bug row renders one bug per fixture game in kickoff order plus the Week bug; ArrowRight moves selection and scrolls it into view; engine down (health not ok) shows `copy.engineDown` with the start hint; a failed live refetch after data keeps the data and shows `copy.stale`; Refresh button shows progress while pending and toasts `copy.refreshed` or the error.
- [ ] Implement: Header (title, week, lines age from `window.lines_pulled`, book ToggleGroup, Refresh), BugRow (ScrollArea, roving tabindex, `aria-selected`), Bug (team blocks in TEAM_COLORS, scores or kickoff in Archivo Narrow, state line, count, live dot), Pane (error boundary with Retry), Empty (three states). Work area: 520 px left column + right pane, stacks under 1100 px via container query.
- [ ] Width check at 900, 1240, 1720, 3240 in the dev server. Commit "Betting: header, bug row, shell states".

### Task 5: left column
Files: `features/left/*`, `components/RecordStrip.tsx`, tests.
- [ ] Tests: pre-game TB at CHI lists DraftKings legs sorted by edge desc with name, role (from orderSlots), label, price, "we say" pred, chance and edge; clicking a line opens PickBrief (Dialog) with reasons, flags as trust words, `other` side; in-play ARI at SEA shows each leg's `live.have`, `stateWord`, pace, the Situation (team, down, last, "shown 20 s behind the stream"), three drives in words, DriveTouches (legs on `situation.team`'s offense), NextScore (total and spread sides plus anytime TD legs); RecordStrip shows the five numbers from `record.summary` where `by === 'book' && key === 'all'` for the current book and opens the record view.
- [ ] Implement with `useHeld` feeding Situation and LiveLegs. Commit "Betting: picks, live legs, situation, record strip".

### Task 6: the game page
Files: `features/game/*`, tests.
- [ ] Tests: tabs show counts (picks n, lines n, markets n, slips n); PicksTab renders the three tiers with chance, pays, need, stake and the brief (line, total, quarterbacks, reads); PropsTab renders two Offense columns (away left) with the quarterback and `out[code].load_off`, slots from orderSlots, each LineCell showing stat, line, Over and Under with chance and price, the engine's side lit (`line.side`), green when `edge > 0`, count and meter from `live.have` in play; `pos` sub-tabs filter; a book with zero lines shows `copy.noLinesYet` and no crash; GameTab renders a MarketCard per market with fair and the book's offer, the pick lit, live words in play, SimBox with home win, points and five score bars, OutBlock per team; ParlaysTab renders the game tiers and the week tiers from `board.books[book].week`.
- [ ] Implement. Commit "Betting: game page with Picks, Props, Game and Parlays".

### Task 7: week and record views
Files: `features/week/WeekView.tsx`, `features/record/RecordView.tsx` (TanStack Table), tests.
- [ ] Tests: WeekView lists the best picks of the week ranked by edge across games, the week card for the book (safe, value, aggressive or the `why` sentence), a by-game list that selects a bug, the three `track` cells with tone; RecordView groups `summary` by kind then by (book, stat, side, by, tier) with n, won-lost, rate against said, units, clv, beat, and the Dec 1 words from copy (150 close-window picks, average closing line value above zero).
- [ ] Implement. Commit "Betting: week and record views".

### Task 8: motion and craft
- [ ] Bug select slides the right pane in from the bug's side (120 ms ease-out) and the team blocks scale-fade into the Offense bars; counts roll 200 ms; state change flashes the cell border once; live dot pulses; `motion-reduce:` cross-fade and static dot. Contrast check on every token pair. `impeccable detect --json betting/src`. Fix what it finds.
- [ ] Commit "Betting: motion grammar and craft pass".

### Task 9: exe and the checks Josh will see
- [ ] `bun run build`, commit `public/betting/`. Bridge: the iframe posts `{type:'open', hash}`; `public/app.js` listens and sets `location.hash`. `node tools/build.js --out build/` (the running exe locks dist; ask before closing it if a game is on). Launch, Betting nav, check a pre-game game, an in-play game and a final (inject live fixture via the dev proxy if none is live), every tab, the hold, a refresh, engine down; widths 3240, 1720, 1240, 900; Playwright screenshots downscaled for Josh.
- [ ] Commit "Betting: exe build and bridge".

### Task 10: remove the old UI, finish
- [ ] Delete `renderBets`, `renderBet`, the bet dialog, pollers and helpers in `public/app.js` (keep the health poll and nav toggle), their CSS in `public/styles.css`, and the dialog markup in `index.html`. `npm test` green. Rebuild the exe.
- [ ] Finish reviewer against the contract, fix its material list, documenter writes DESIGN.md. Update the handoff memory and the daily log. Commit "Betting: old page removed, DESIGN.md".
