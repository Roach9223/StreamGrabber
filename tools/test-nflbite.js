'use strict';
// Unit checks for nflbite.js against pages saved on Nov 1, 2026.
//   node tools/test-nflbite.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseBoard, parseStreams, rank } = require('../nflbite');

const fixture = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');

// --- the home page: 7 cards, 3 live games, 2 live channels, 2 tomorrow
{
  const b = parseBoard(fixture('nflbite-home.html'));
  assert.equal(b.live.length, 3, 'three live games');
  assert.equal(b.channels.length, 2, 'two channels');
  assert.equal(b.upcoming.length, 2, 'two upcoming games');

  const den = b.live.find((g) => g.away === 'Denver Broncos');
  assert.ok(den, 'Broncos game found');
  assert.equal(den.home, 'Kansas City Chiefs');
  assert.equal(den.url, 'https://links.nflbite.run/Denver-Broncos-vs-Kansas-City-Chiefs/69603');
  assert.equal(den.title, 'Denver Broncos at Kansas City Chiefs');

  const rz = b.channels.find((c) => /redzone/i.test(c.title));
  assert.ok(rz, 'RedZone found');
  assert.equal(rz.url, 'https://links.nflbite.run/NFL-Redzone-vs-Live/80079');

  const was = b.upcoming.find((g) => g.away === 'Washington Commanders');
  assert.ok(was, 'Commanders game found');
  assert.equal(was.when, 'Tomorrow');

  // Each card once, even though the page links it twice.
  const urls = [...b.live, ...b.channels, ...b.upcoming].map((g) => g.url);
  assert.equal(new Set(urls).size, urls.length, 'no duplicate cards');
}

// --- the home page on Nov 5, 2026: the time badge became a <p>, which the
// parser used to read as the first team ("Tomorrow at Baltimore Ravens")
{
  const b = parseBoard(fixture('nflbite-home-nov5.html'));
  assert.equal(b.live.length, 0, 'nothing live on a Thursday afternoon');
  assert.equal(b.upcoming.length, 13, 'thirteen games');
  const bal = b.upcoming.find((g) => /Ravens/.test(g.title));
  assert.deepEqual([bal.away, bal.home, bal.when], ['Baltimore Ravens', 'Jacksonville Jaguars', 'Tomorrow']);
  const ind = b.upcoming.find((g) => /Colts/.test(g.title));
  assert.deepEqual([ind.away, ind.home, ind.when], ['Indianapolis Colts', 'Dallas Cowboys', '2 days from now']);
  assert.deepEqual(b.channels.map((c) => c.title), ['NFL Redzone', 'NFL NETWORK']);
  for (const g of b.upcoming) assert.doesNotMatch(g.title, /now|tomorrow/i, `a time label in "${g.title}"`);
}

// --- a game page: six stream rows after the header
{
  const rows = parseStreams(fixture('nflbite-game.html'));
  assert.equal(rows.length, 6, 'six stream rows');
  const first = rows.find((r) => r.name === 'Streameast');
  assert.ok(first, 'Streameast row found');
  assert.equal(first.url, 'https://live.totalsportek.today/Denver-Broncos-vs-Kansas-City-Chiefs/69603');
  assert.equal(first.reputation, 'Platinum');
  assert.equal(first.quality, 'HD');
  assert.equal(first.language, 'english');
  assert.equal(first.ads, 1);
  assert.equal(first.channel, 'English & HD');
  assert.equal(first.thanks, 5);

  const tsk = rows.find((r) => r.name === 'Totalsportek Streams');
  assert.equal(tsk.thanks, 6);
  assert.equal(tsk.url, 'https://live2.totalsportek.today/Denver-Broncos-vs-Kansas-City-Chiefs/69603');

  // Ranked: most thanked first, then by reputation, quality, fewer ads.
  const ranked = rank(rows);
  assert.equal(ranked[0].name, 'Totalsportek Streams');
  assert.equal(ranked[1].name, 'Streameast');
  assert.equal(ranked[ranked.length - 1].name, 'weakstreams', 'zero thanks sinks');
}
{
  const ranked = rank([
    { name: 'a', thanks: 2, reputation: 'Gold', quality: 'SD', ads: 3 },
    { name: 'b', thanks: 2, reputation: 'Platinum', quality: 'HD', ads: 1 },
    { name: 'c', thanks: 2, reputation: 'Platinum', quality: 'HD', ads: 0 },
  ]);
  assert.deepEqual(ranked.map((r) => r.name), ['c', 'b', 'a']);
}

// --- a page with no rows (slot not open yet) parses to an empty list
assert.deepEqual(parseStreams('<html><body><p>Links will appear 30 min before the game</p></body></html>'), []);
assert.deepEqual(parseBoard('<html></html>'), { live: [], channels: [], upcoming: [] });

console.log('nflbite: all checks passed');
