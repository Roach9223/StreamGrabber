'use strict';
// Unit checks for sports.js against pages saved on Nov 1, 2026.
//   node tools/test-sports.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { LEAGUES, windowed, parseUtcLabel, parseFromNow } = require('../sports');
const { rank } = require('../nflbite');

const fixture = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');
const NOW = new Date('2026-11-01T12:00:00Z');

// --- time labels
assert.equal(parseUtcLabel('01 Nov 09:25 PM', NOW), '2026-11-01T21:25:00.000Z');
assert.equal(parseUtcLabel('02 Nov 01:15 AM', NOW), '2026-11-02T01:15:00.000Z');
assert.equal(parseUtcLabel('03 Jan 01:15 AM', new Date('2026-12-30T12:00:00Z')), '2027-01-03T01:15:00.000Z', 'January label read in December');
assert.equal(parseUtcLabel('Tomorrow', NOW), null);
assert.equal(parseFromNow('18 hr 30 min from now', NOW), '2026-11-02T06:30:00.000Z');
assert.equal(parseFromNow('51 min from now', NOW), '2026-11-01T12:50:00.000Z', 'rounded to five minutes');
assert.equal(parseFromNow('Tomorrow', NOW), null);
assert.equal(parseFromNow('20 hours from now', NOW), '2026-11-02T08:00:00.000Z');
assert.equal(parseFromNow('2 days from now', NOW), '2026-11-03T12:00:00.000Z');
assert.equal(parseFromNow('18 hr 30 min from now', new Date('2026-11-01T12:00:40Z')), '2026-11-02T06:30:00.000Z', 'rounds to five minutes');
assert.equal(parseFromNow('3m from now', NOW), '2026-11-01T12:05:00.000Z', 'the short form on the game host');
assert.equal(parseFromNow('1h 20m from now', NOW), '2026-11-01T13:20:00.000Z');

// --- nfl: the nflbite parser plus kickoff times
{
  const b = LEAGUES.nfl.parseBoard(fixture('nflbite-home.html'), NOW);
  assert.equal(b.live.length, 3);
  assert.equal(b.channels.length, 2);
  const was = b.upcoming.find((g) => g.away === 'Washington Commanders');
  assert.equal(was.when, 'Tomorrow');
  assert.equal(was.kickoff, null, 'no time on a Tomorrow label');
}
// A label that only counts days places the game on a day and is marked approx.
{
  const b = LEAGUES.nfl.parseBoard(fixture('nflbite-home-nov5.html'), NOW);
  const ind = b.upcoming.find((g) => g.away === 'Indianapolis Colts');
  assert.equal(ind.when, '2 days from now');
  assert.equal(ind.kickoff, '2026-11-03T12:00:00.000Z');
  assert.equal(ind.approx, true, 'a days-from-now label is approximate');
}
// The game host's own board (saved Dec 7, 2026), read when the front page is down.
{
  const b = LEAGUES.nfl.parseBoard(fixture('nflbite-links-board.html'), NOW);
  const dal = b.upcoming.find((g) => g.away === 'Dallas Cowboys');
  assert.equal(dal.url, 'https://links.nflbite.run/Seattle-Seahawks-vs-Dallas-Cowboys/70119');
  assert.equal(dal.when, '3m from now');
  assert.equal(dal.kickoff, '2026-11-01T12:05:00.000Z');
  assert.equal(dal.approx, false, 'minutes are a real time');
  assert.match(LEAGUES.nfl.mirror, LEAGUES.nfl.gameHost);
}

// --- nba: six cards, two live, kickoffs from "N hr M min from now"
{
  const b = LEAGUES.nba.parseBoard(fixture('nbabite-board.html'), NOW);
  assert.equal(b.live.length, 2, 'two live cards');
  assert.equal(b.upcoming.length, 4, 'four upcoming cards');
  assert.equal(b.live[0].url, 'https://nbabitez.com/Golden-State-Warriors-vs-LA-Clippers/75151');
  assert.equal(b.live[0].id, '75151');
  assert.equal(b.live[0].away, 'Golden State Warriors');
  assert.equal(b.live[0].home, 'LA Clippers');
  const cle = b.upcoming.find((g) => g.away === 'Cleveland Cavaliers');
  assert.equal(cle.when, '18 hr 30 min from now');
  assert.equal(cle.kickoff, '2026-11-02T06:30:00.000Z');
  assert.equal(cle.approx, false, 'a label with minutes is a real time');
  const rows = LEAGUES.nba.parseStreams(fixture('nbabite-game.html'));
  assert.equal(rows.length, 6, 'six stream rows');
  assert.equal(rows[0].name, 'Streameast');
  assert.equal(rows[0].url, 'https://live.totalsportek.today/Golden-State-Warriors-vs-LA-Clippers/75151');
  assert.equal(rows[0].quality, 'HD');
}

// --- nhl: cards carry a unix kickoff; feeds are a list, not a table
{
  const b = LEAGUES.nhl.parseBoard(fixture('nhlbite-board.html'), NOW);
  assert.equal(b.upcoming.length, 5, 'five cards');
  assert.equal(b.live.length, 0);
  const g = b.upcoming[0];
  assert.equal(g.url, 'https://nhlbite.org/winnipeg-jets-vs-tampa-bay-lightning/');
  assert.equal(g.id, 'winnipeg-jets-vs-tampa-bay-lightning');
  assert.equal(g.away, 'Winnipeg Jets');
  assert.equal(g.home, 'Tampa Bay Lightning');
  assert.equal(g.kickoff, '2026-10-29T23:00:00.000Z');
  const rows = LEAGUES.nhl.parseStreams(fixture('nhlbite-game.html'));
  assert.equal(rows.length, 4, 'four feeds');
  assert.deepEqual(rows.map((r) => r.name), ['Server 1', 'Server 2', 'Home Feed', 'Away Feed']);
  assert.equal(rows[0].url, 'https://foxiy.st/event/m-winnipeg-jets-vs-carolina-hurricanes');
  assert.equal(rows[0].quality, '1080p 60FPS');
  assert.equal(rows[2].url, 'https://foxiy.st/event/m-winnipeg-jets-vs-carolina-hurricanes?source=3');
  assert.equal(rows[2].channel, 'Home Regional Sports Network');
  assert.deepEqual(rank(rows).map((r) => r.name), ['Server 1', 'Home Feed', 'Server 2', 'Away Feed'], '1080p feeds first, then 720p, then plain HD');
}

// --- mlb: nothing on the board in the offseason, with a note
{
  const b = LEAGUES.mlb.parseBoard('<html><body><div id="matches"></div></body></html>', NOW);
  assert.deepEqual([b.live.length, b.upcoming.length], [0, 0]);
  assert.match(b.note, /offseason/);
  const guess = LEAGUES.mlb.parseBoard('<a href="/new-york-yankees-vs-boston-red-sox/123">LIVE</a>', NOW);
  assert.equal(guess.live.length, 1);
  assert.equal(guess.live[0].away, 'New York Yankees');
  assert.equal(guess.live[0].home, 'Boston Red Sox');
}

// --- the window keeps tonight and tomorrow, and anything undated
{
  const parsed = { live: [], channels: [], upcoming: [
    { title: 'old', kickoff: '2026-11-01T06:00:00Z' },
    { title: 'tonight', kickoff: '2026-11-02T01:00:00Z' },
    { title: 'tomorrow', kickoff: '2026-11-02T23:00:00Z' },
    { title: 'next week', kickoff: '2026-11-05T23:00:00Z' },
    { title: 'undated', kickoff: null },
  ] };
  assert.deepEqual(windowed(parsed, NOW).upcoming.map((g) => g.title), ['tonight', 'tomorrow', 'undated']);
  // The NFL plays Thursday, Sunday and Monday, so its board keeps the week.
  assert.deepEqual(windowed(parsed, NOW, LEAGUES.nfl.futureWindow).upcoming.map((g) => g.title), ['tonight', 'tomorrow', 'next week', 'undated']);
}

console.log('sports: all checks passed');
