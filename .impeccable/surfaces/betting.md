---
version: 1
slug: "betting"
primary_target: "betting"
related_targets: ["public/betting"]
---

# Betting surface

Scope: the Betting page inside StreamGrabber, a React app bundled under public/betting and opened from the Betting nav item. Mode: Operate. Desktop only; the page column is the window less the 200 px rail, from about 900 px to 3240 px wide.

Audience and job: Josh alone, in three moments. Before kickoff he decides what to bet (picks ranked by edge, the parlay card, every priced line by offense and position, the game markets and the simulation, who is out). During the game he watches his legs beside the stream (count, state, the situation and drives, held 20 s to the relay). After, he reads how the week and the season went (the record by book and kind, closing line value, the Dec 1 stop check).

Proof and content: everything from the engine's board, live and record payloads; nothing invented, nothing from the engine's project name or data sources in any visible or shipped text.

Constraints: no telemetry, no remote fonts at runtime, keyboard reachable, WCAG AA contrast, reduced-motion fallback, no colored accent stripes on boxes (Josh: an AI tell), one text face plus one condensed numeral face.

## Direction contract

THESIS: a broadcast scorebug for your own bets. The whole week sits in one row of score bugs up top; everything under it is the game you clicked. It refuses the sportsbook arrangement of odds pills, a bet slip rail and a tab per market.

OWN-WORLD: charcoal ground (#141618, panels #1b1f23, lines #24282c), white type, muted #9aa3ad, amber #f5b400 for live state, green #3ddc84 for an edge or a win, red only for a loss. Team color appears only as the bug's team block and a 6 px name bar. Archivo for text, Archivo Narrow for every number, tabular. Radius 4 and 6. Pick lines read like lower thirds: a name line, a line-and-price line, the number right-aligned.

STORY: Josh sees at a glance which games are live, done or coming, picks a game, sees the edge ranked and the full board by offense, trusts it because the record and the stop rule are always one glance away, and places or passes.

FIRST VIEWPORT: 60 px header (title, week and lines age, book segment, Refresh). 92 px bug row, one bug per game, horizontally scrolling, the selected bug outlined, live bugs with a pulsing dot and the on-pace count. Below, two columns: left 520 px, the selected game's picks with an edge as lower-third lines, then its in-play legs, then a five-cell record strip; right, the game page with tabs Picks, Props, Game, Parlays and the Props board as two offenses side by side, QB1 to TE1 by snap share, each slot a row of line cells with the engine's side lit. The primary action is choosing a bug.

Signature interaction: selecting a bug slides the right pane's content in from the bug's direction (120 ms, ease-out) and the bug's team blocks stretch into the game page's team bars. Motion grammar: live counts tick with a 200 ms number roll; state changes (Ahead to Behind, Won) flash the cell's border once in the state color; nothing loops except the live dot. Reduced motion: cross-fade only, dot static.

FORM: Broadcast Scorebug, position 1 on my ordered grounded list (the dealt structure was 7, Stadium Board; Josh picked this one on the decision page). seed:468635962de9a7af

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
