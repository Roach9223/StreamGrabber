# Console redesign (direction B) and the Football tab

Josh picked B on Nov 1, 2026: left rail for the sports, dense rows in the middle, a dock on the
right for Now playing, Cast and the other streams for the selected game. The current page becomes
Home. Football is the first live tab; Baseball, Basketball and Hockey are in the nav with an empty
state until a source is wired. The app stays an exe that runs the local server and opens an Edge
app window; only the page it serves changes.

## Scope

- Window grows from 780x920 to 1180x820.
- `public/index.html` splits into `index.html` (shell markup), `styles.css`, `app.js`.
- New `nflbite.js` (Node built-ins only) scans nflbite.is and ranks the streams of a game.
- Two new routes: `GET /api/nfl/board`, `GET /api/nfl/streams?url=`.
- Everything else on the server stays as it is.

## Shell

- Rail (190 px): brand, Home; Sports: Football, Baseball, Basketball, Hockey; App: History, Settings.
  Hash routes (`#/home`, `#/football`, ...). Active item filled with text at 8%.
- Top bar: view title, date in mono, paste field on the right ("Paste any stream or page link").
  Pasting a link anywhere switches to Home and converts it.
- Dock (280 px): Now playing (last thing sent to mpv or the TV, with elapsed time), Cast (TV select,
  Cast or Stop, PIN row when pairing), Streams for this game (top 3 of the selected game, each with
  Watch and Cast).
- Toasts for outcomes, inline status lines for progress. Reduced motion zeroes `--dur`.

## Views

- Home: the current paste, Convert, m3u8, Referer, Test, Stream flow and the Watch for kickoff
  loop, restyled onto the rows and cards of B. The cast card moves into the dock.
- Football: sections Live (rows: LIVE dot, teams, best source and thanks, quality, Watch / Cast / More),
  Channels (RedZone, NFL Network), Tomorrow (rows with no actions; the board has no kickoff time).
  Refresh button and "updated 2 min ago". Empty state when nflbite is unreachable, with Retry.
  Mode chips at the top: Best stream (default) or Let me choose. Best stream: Watch resolves the
  top-ranked link; if the resolve fails or does not verify, the next one, up to three. Let me choose:
  Watch opens the dock's stream list for that game.
- Baseball, Basketball, Hockey: empty state "No source wired yet".
- History: the Recent list (Load, Stream, forget).
- Settings: mpv path row, config file path, Quit.

## nflbite.js

- `board()`: fetch `https://www.nflbite.is/` with the resolver's UA. Cards are
  `<a href="https://links.nflbite.run/<A>-vs-<B>/<id>">`; "Live Now" in the card means live, else
  upcoming with the card's label (Tomorrow, a date). Two team names from the two `<p>`s. A card whose
  second team is "Live" is a channel (RedZone, NFL Network). Cached 60 s.
- `streams(url)`: fetch the game page. Rows are `<tr id="tr-round">`, each with a hidden input
  (stream URL), name, reputation, quality, language, ads, channel, thank-you count. Rank: thanks
  desc, then Platinum, then HD, then fewer ads. Returns all rows ranked; the UI shows three.
- Errors surface as `{ error }` with a plain sentence.
- Test: `tools/test-nflbite.js` parses `tools/fixtures/nflbite-home.html` and `nflbite-game.html`
  (saved Nov 1, 2026) and checks counts, names, live flags and the ranking.

## Tokens

Existing palette stays (`--bg`, `--surface`, `--line`, `--text`, `--muted`, `--faint`, `--go`,
`--live`, `--warn`). Added: `--rail #0a0c0f`. Type scale, named: eyebrow 11 mono caps, caption 12,
small 13, body 14, lead 15, h2 18, h1 22. Radius: badge 6, control 8, card 12. Spacing 4 8 12 16 24 32.
Contrast checked by script: `--faint` on `--bg` must clear 4.5:1 for 12 px text or it moves up.

## Fit check (app-baseline)

| Item | Mark | Note |
|---|---|---|
| Stack (React, Vite, Electron) | skip | Existing single-file app on Node + Edge app window; stays |
| App shell that never unmounts | adapt | Rail + workspace + dock in one page, views toggled |
| Collapsible sidebar | skip | Seven entries fit at 1180 wide |
| Command palette, cheatsheet | skip | Two shortcuts, shown in the footer |
| Settings shell with search | adapt | One Settings view, three rows |
| First run | adapt | Home shows mpv status and the paste hint; no gate needed for a one-field tool |
| Progress on every async action | include | Spinner + log on Convert, busy text on Cast, Refresh state on Football |
| Skeletons / empty states | include | Football rows skeleton while loading, empty state when down |
| Toasts | include | Existing toast |
| Errors explain and offer Retry | include | Football Retry, cast errors inline, resolve errors inline |
| Privacy | include | Already no telemetry; nflbite fetched only on the Football tab |
| aria-labels, focus rings, reduced motion | include | Existing floor kept |
| Dark and light themes | skip | Dark only; Josh watches at night, said keep dark |
| Drag and drop | skip | Nothing takes files |
| Type scale, one shape per role, surface ladder | include | Tokens section above |

## Steps

1. `nflbite.js` + test (TDD), routes, window size. Commit.
2. Shell, Home, dock. Screenshot at 1180x820 against the running server. Commit.
3. Football view with Best stream flow. Live test on today's board. Commit.
4. History, Settings, empty tabs. Design audit at 1180 (and 390 so the page does not break if
   opened in a phone browser). Fix flags or name them. Commit.
5. Handoff note. Exe rebuild and version bump are Josh's call.
