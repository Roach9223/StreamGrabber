# All sports, live state from ESPN, next stream, auto refresh

Date: Nov 1, 2026. Josh: "Let's add all of those!" with the three sites:
Hockey https://nhlbite.org/, NBA https://nbabitez.com/, MLB https://mlbbite.plus/.

## What the probe found (Nov 1, 8:40 PM PT)

| League | Board | Stream list | Plays through the resolver? |
|---|---|---|---|
| NFL | nflbite cards, badge unreliable | table rows to totalsportek | yes (verified earlier today) |
| NBA | nbabitez.com/date/today: `a.match-card` with "LIVE NOW" or "18 hr 30 min from now", two `.team-name` | same table as nflbite (31 rows parsed with the nflbite parser as is) | yes: Lakers at Raptors resolved and verified tonight |
| NHL | nhlbite.org: `a.gc` cards with `data-ts` (unix kickoff), two `.gc-name`, 144 cards covering about a week | `.mbf-r` rows: Server 1 (1080p), Server 2, Home Feed, Away Feed, links to foxiy.st, which redirects to crackstreams.gdn | unknown: no NHL game was live to test. The resolver is generic, so it gets its first real test on Monday night |
| MLB | mlbbite.plus: offseason, "no important live games", empty `#matches` | not visible until the season | cannot be wired until games exist |
| ESPN | `site.api.espn.com/apis/site/v2/sports/<football/nfl, basketball/nba, hockey/nhl, baseball/mlb>/scoreboard` returns every game with `status.type.state` (pre, in, post), `shortDetail` ("Q3 7:42", "Final/OT", "11/2 - 8:15 PM EST"), `displayClock`, `period`, competitors with `displayName`, `abbreviation`, `score`, and a UTC `date` | | public, no key |

## Design

### Server: `sports.js` (new), `nflbite.js` keeps its parsers

One adapter per league, same output shape:

```
LEAGUES = { nfl, nba, nhl, mlb } each { site, home, espn, parseBoard, parseStreams, gamePage? }
board(league, {fresh})   -> { site, live:[game], channels:[game], upcoming:[game] }   cached 60 s
streams(league, gameUrl) -> { title, streams: [row] }                                  no cache
scores(league)           -> { games: [{ away, home, awayAbbr, homeAbbr, awayScore, homeScore, state, detail, date }] }  cached 30 s
```

A game is `{ id, url, away, home, title, kickoff }` where `kickoff` is an ISO string or null.
The nflbite UTC label parse moves here from app.js. NBA "N hr M min from now" becomes
now plus the offset; "LIVE NOW" lands in `live`. NHL uses `data-ts`. Cards older than 5 hours
or more than 36 hours out are dropped so the hockey board is tonight and tomorrow, not the week.

A stream row is `{ url, name, quality, reputation, language, ads, channel, thanks }`. NHL rows
fill name, quality and channel (the description) and leave the rest empty; `rank()` is a
stable sort so they keep the site's order.

MLB: the adapter reads the page, finds no cards, and returns an empty board with
`note: "mlbbite lists no games in the offseason"`. The parser gets written when the
season starts and the markup can be seen.

Routes replace the two nfl ones (only app.js calls them):
`GET /api/sport/:league/board[?fresh]`, `GET /api/sport/:league/streams?url=`, `GET /api/sport/:league/scores`.
`:league` outside the four returns 404.

Tests: `tools/test-sports.js` runs the four parsers over trimmed fixtures saved tonight
(nba board and game page, nhl board and game page, the existing nflbite pair) and the
kickoff parsing. `npm test` runs it.

### Client: one sport view for four tabs

- `#view-football` becomes `#view-sport` (same chips, Refresh, board). Baseball, Basketball
  and Hockey point at it. `LEAGUE = { football: nfl, basketball: nba, hockey: nhl, baseball: mlb }`.
- Per-league state object `{ key, board, boardAt, streams: Map, scores }`. Async loaders hold
  the object they started with and only render if it is still the active one.
- Status of a row comes from ESPN first, matched by full team name, then by nickname:
  `in` -> Live, meta "Q3 7:42 · LAC 9 LAR 24"; `pre` -> Coming up, meta from ESPN's date in
  local time; `post` -> Final, meta "Final · LAC 9 LAR 24", no buttons. Games ESPN does not
  know fall back to the kickoff window (live for 4 hours after kickoff).
- Sections in order: Live, Channels (NFL only, shown whenever any NFL game is live), Coming up, Final.
- Auto refresh: a 60 s tick while a sport tab is open and the window is visible. Every tick
  refreshes scores and re-renders rows in place; every third tick reloads the board without
  clearing the stream lists. Ticks are skipped while a stream is being resolved so the busy
  row's text is not lost. Refresh stays as the manual override.
- Next stream: playback started from a board game remembers `{ state, game, index, how }`.
  The Now playing box gets a "Next stream" button that resolves the next ranked link for the
  same game the same way (mpv or cast). Hidden when nothing from a board is playing or the
  list is exhausted.
- Copy: "reading nflbite" becomes "reading <site>"; the MLB empty state shows the adapter's
  note and the next ESPN game date when there is one.

## Steps

1. `sports.js` + fixtures + `tools/test-sports.js`, routes in server.js, `npm test` green.
2. app.js and index.html: sport view for four leagues, ESPN status, sections, Final rows.
3. Auto refresh, channels, Next stream.
4. Restart the dev server, screenshots at 1164 and 390 of Football (live tonight), Basketball,
   Hockey (coming up), Baseball (offseason). Watch once from Basketball.
5. Commit, build, release notes, handoff.

## Not in scope

Replays, scores on Home, favourites, MLB parser (waits for the season), README rewrite (Josh's item).
