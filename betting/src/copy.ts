// Every word the Betting page shows. One place, Josh's voice.
export const copy = {
  title: 'Betting',
  apiFailed: (status: number) => `The app did not answer (${status}).`,

  week: (n: number) => `Week ${n}`,
  linesAge: (age: string) => `Lines ${age}`,
  books: { underdog: 'Underdog', draftkings: 'DraftKings', fanduel: 'FanDuel' } as const,
  refresh: 'Refresh lines',
  refreshing: 'Pulling lines',
  refreshed: 'Lines pulled',

  games: 'Games',
  weekBug: 'Week',
  weekLine: 'All games',
  final: 'Final',
  halftime: 'Half',
  stale: 'Not updating',

  engineDown: 'The engine is not answering.',
  engineHint: 'The app starts it at launch and asks again every two seconds. If this stays, check the start command in config.json.',
  noGames: 'No games on the board yet.',
  noGamesHint: 'The board fills once the week’s lines are pulled.',
  noLinesYet: 'No lines yet for this game.',
  noLinesHint: 'Lines are pulled about half an hour before kickoff.',

  paneFailed: 'This part did not draw.',
  retry: 'Try again',
}
