'use strict';
// bets.js against a stand-in engine on a spare local port.
//   node tools/test-bets.js
const assert = require('node:assert/strict');
const http = require('node:http');
const bets = require('../bets');

const seen = [];
const engine = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    seen.push({ method: req.method, url: req.url, header: req.headers['x-streamgrabber'], body });
    const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(typeof data === 'string' ? data : JSON.stringify(data)); };
    if (req.url === '/api/health') return send(200, { ok: true, week: 9, made: 'now', credits_left: 1200 });
    if (req.url === '/api/board') return send(404, { error: 'No board yet. Press Refresh lines.' });
    if (req.url === '/api/live') return send(200, { at: 'now', games: [{ game_id: 'g1' }], halftime: { on: true, games: 1, legs: 40 } });
    if (req.url === '/api/ledger') return send(200, { at: 'now', games: 1, rows: [], summary: [{ kind: 'prop', by: 'book', book: 'underdog', key: 'all', n: 4 }] });
    if (req.url === '/api/refresh') {
      if (req.headers['x-streamgrabber'] !== '1') return send(403, { error: 'no header' });
      const { scope } = JSON.parse(body);
      if (scope === 'all') return send(402, { error: 'Not enough Odds API credits for that pull.' });
      return send(200, { week: 9, games: [], pulled: { games: 1, spent: 6, left: 1194 } });
    }
    send(200, 'not json at all');
  });
});

(async () => {
  await new Promise((ok) => engine.listen(0, '127.0.0.1', ok));
  const cfg = { bets: { url: `http://127.0.0.1:${engine.address().port}` } };

  // --- the address: this PC only, whatever the config says
  assert.equal(bets.base({}), 'http://127.0.0.1:47823', 'default address');
  assert.equal(bets.base({ bets: { url: 'http://localhost:5000/x' } }), 'http://localhost:5000');
  assert.equal(bets.base({ bets: { url: 'http://192.168.1.20:47823' } }), null, 'a LAN address is refused');
  assert.equal(bets.base({ bets: { url: 'https://example.com' } }), null, 'an outside address is refused');
  assert.equal(bets.base({ bets: { url: 'not a url' } }), null);

  // --- health
  const up = await bets.health(cfg);
  assert.equal(up.up, true);
  assert.equal(up.week, 9);
  assert.equal(up.credits_left, 1200);

  // --- the board keeps the engine's status and message
  const board = await bets.board(cfg);
  assert.equal(board.status, 404);
  assert.equal(board.body.error, 'No board yet. Press Refresh lines.');

  // --- games in play come through as the engine sent them, with no header (a read spends nothing)
  const live = await bets.live(cfg);
  assert.equal(live.status, 200);
  assert.equal(live.body.games[0].game_id, 'g1');
  assert.equal(seen[seen.length - 1].header, undefined);

  // --- the record comes through as the engine sent it
  const record = await bets.record(cfg);
  assert.equal(record.status, 200);
  assert.equal(record.body.summary[0].n, 4);
  assert.equal(seen[seen.length - 1].url, '/api/ledger');

  // --- refresh carries the header and the scope; an unknown scope never leaves
  const before = seen.length;
  const pulled = await bets.refresh(cfg, 'next');
  assert.equal(pulled.status, 200);
  assert.deepEqual(pulled.body.pulled, { games: 1, spent: 6, left: 1194 });
  const sent = seen[seen.length - 1];
  assert.equal(sent.method, 'POST');
  assert.equal(sent.header, '1');
  assert.deepEqual(JSON.parse(sent.body), { scope: 'next' });
  const broke = await bets.refresh(cfg, 'all');
  assert.equal(broke.status, 402, 'out of credits comes through as the engine said it');
  const sentAll = seen.length;
  const bad = await bets.refresh(cfg, 'model; rm -rf');
  assert.equal(bad.status, 400);
  assert.equal(seen.length, sentAll, 'nothing was sent for an unknown scope');
  assert.equal(seen.length, before + 2);

  // --- nothing listening: down, with a plain message, and no throw
  await new Promise((ok) => engine.close(ok));
  assert.deepEqual(await bets.health(cfg), { up: false });
  const gone = await bets.board(cfg);
  assert.equal(gone.status, 0);
  assert.equal(gone.body.error, 'The betting engine is not running.');
  const outside = await bets.board({ bets: { url: 'http://10.0.0.5:47823' } });
  assert.equal(outside.status, 0);
  assert.match(outside.body.error, /must be on this PC/);

  // --- no start command configured means nothing is started
  await bets.start({});
  bets.stop();

  console.log('bets: ok');
})().catch((e) => { console.error(e); process.exit(1); });
