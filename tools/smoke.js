'use strict';
// Starts a copy of the app and drives it the way the page does, against a
// match page served from this script. No outside network. It proves the
// build starts, finds a browser, runs code inside a page (the step pkg once
// broke), verifies a manifest and serves it through the relay.
//   node tools/smoke.js dist/StreamGrabber.exe
//   node tools/smoke.js dist/mac-arm64/StreamGrabber.app/Contents/MacOS/StreamGrabber
//   node tools/smoke.js node server.js

const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const [cmd, ...cmdArgs] = process.argv.slice(2);
if (!cmd) { console.error('usage: node tools/smoke.js <app binary> [args]'); process.exit(2); }

const PORT = 47899;
const APP = `http://127.0.0.1:${PORT}`;
const want = require('../package.json').version;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PLAYLIST = '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:2\n#EXT-X-MEDIA-SEQUENCE:1\n#EXTINF:2.0,\nseg1.ts\n#EXTINF:2.0,\nseg2.ts\n';

// The match page frames a player. The player hides its manifest link in an
// inline script and never requests it, so the app has to read the script out
// of the page and decode it.
function site() {
  return new Promise((ok) => {
    const srv = http.createServer((req, res) => {
      const base = `http://127.0.0.1:${srv.address().port}`;
      const p = new URL(req.url, base).pathname;
      const send = (type, body) => { res.writeHead(200, { 'Content-Type': type }); res.end(body); };
      if (p === '/match') return send('text/html', `<!doctype html><title>Smoke at Test</title><h1>Smoke at Test</h1><iframe src="${base}/embed" width="640" height="360" allowfullscreen></iframe>`);
      if (p === '/embed') return send('text/html', `<!doctype html><video id="v" controls></video><script>var src = atob('${Buffer.from(base + '/live/index.m3u8').toString('base64')}'); var player = new Hls(); player.loadSource(src); player.attachMedia(document.getElementById('v'));</script>`);
      if (p === '/live/index.m3u8') return send('application/vnd.apple.mpegurl', PLAYLIST);
      res.writeHead(404); res.end();
    });
    srv.listen(0, '127.0.0.1', () => ok(srv));
  });
}

// Reads the conversion's event stream to its last event.
async function convert(pageUrl) {
  const r = await fetch(`${APP}/api/resolve?url=${encodeURIComponent(pageUrl)}`);
  const text = await r.text();
  const events = text.split('\n\n').map((b) => ({ ev: (/^event: (.*)$/m.exec(b) || [])[1], data: (/^data: (.*)$/m.exec(b) || [])[1] })).filter((e) => e.ev);
  for (const e of events) if (e.ev === 'log') console.log('   ', JSON.parse(e.data).message);
  const last = events[events.length - 1] || {};
  return { ev: last.ev, data: last.data ? JSON.parse(last.data) : {} };
}

(async () => {
  const srv = await site();
  const base = `http://127.0.0.1:${srv.address().port}`;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-smoke-'));
  const out = [];
  const app = spawn(cmd, [...cmdArgs, '--no-open', '--console', '--port', String(PORT)], { env: { ...process.env, LOCALAPPDATA: home }, stdio: ['ignore', 'pipe', 'pipe'] });
  app.stdout.on('data', (d) => out.push(String(d)));
  app.stderr.on('data', (d) => out.push(String(d)));
  let exited = false;
  app.on('exit', () => { exited = true; });
  app.on('error', (e) => { out.push('spawn: ' + e.message); exited = true; });

  const steps = [];
  const step = (name, pass, detail = '') => { steps.push(pass); console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`); };
  try {
    let state = null;
    for (let i = 0; i < 60 && !state && !exited; i++) {
      await sleep(500);
      state = await fetch(`${APP}/api/state`).then((r) => r.json()).catch(() => null);
    }
    step('starts and answers', !!state, state ? `v${state.version}` : 'no answer in 30 s');
    if (!state) throw new Error('the app did not start');
    step('version matches package.json', state.version === want, `${state.version} vs ${want}`);

    const c = await convert(`${base}/match`);
    const m3u8 = `${base}/live/index.m3u8`;
    step('converts the match page', c.ev === 'done' && c.data.m3u8 === m3u8, c.ev === 'done' ? `${c.data.method}, ${c.data.elapsedMs} ms` : `${c.data.code || ''} ${c.data.message || 'no result'}`);
    step('manifest verified', !!c.data.verified, c.data.status || '');

    const relay = await fetch(`${APP}/api/relay`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ m3u8, referer: c.data.referer || '' }) }).then((r) => r.json());
    const played = relay.url ? await fetch(relay.url).then(async (r) => ({ status: r.status, text: await r.text() })) : { status: 0, text: '' };
    step('relay serves the playlist', played.status === 200 && played.text.startsWith('#EXTM3U') && played.text.includes('#EXTINF'), `HTTP ${played.status}`);

    await fetch(`${APP}/api/quit`, { method: 'POST' }).catch(() => {});
    for (let i = 0; i < 40 && !exited; i++) await sleep(250);
    step('quits when asked', exited);
  } catch (e) {
    step('run', false, e.message);
  } finally {
    if (!exited) app.kill();
    srv.close();
    const failed = steps.includes(false);
    if (failed) console.log('\n--- app output ---\n' + out.join(''));
    process.exit(failed ? 1 : 0);
  }
})();
