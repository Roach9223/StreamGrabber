'use strict';
// StreamGrabber: local server + UI window.
//   node server.js            starts on 127.0.0.1 and opens the UI window
//   node server.js --no-open  starts without opening anything
//   node server.js --port N   use a fixed port (default 47811)

// pkg's Node build has no inspector module, and playwright-core requires
// it at load time. Hand it a stub so the exe can start. Real Node keeps
// the real module.
if (process.pkg) {
  const Module = require('node:module');
  const origLoad = Module._load;
  const stub = { url: () => undefined, open() {}, close() {}, waitForDebugger() {}, console: globalThis.console, Session: class { connect() {} connectToMainThread() {} disconnect() {} post(_m, _p, cb) { if (typeof _p === 'function') _p(null, {}); else if (cb) cb(null, {}); } on() {} once() {} off() {} } };
  Module._load = function (request, ...rest) {
    if (request === 'inspector' || request === 'node:inspector' || request === 'inspector/promises' || request === 'node:inspector/promises') return stub;
    return origLoad.call(this, request, ...rest);
  };
}

// A stray async error anywhere (a page script misbehaving inside the
// resolver's sandbox, say) must not take the whole app down.
process.on('unhandledRejection', (e) => { console.error('ignored async error:', (e && e.message) || e); });

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn, execFileSync } = require('node:child_process');
const { resolve, closeBrowser, fetchManifest, warm } = require('./resolver');
const { findBrowser } = require('./browsers');
const relay = require('./relay');
const airplay = require('./airplay');
const sports = require('./sports');
const bets = require('./bets');

const args = process.argv.slice(2);
const NO_OPEN = args.includes('--no-open');
const PORT = Number(args[args.indexOf('--port') + 1]) || 47811;
const PUBLIC = path.join(__dirname, 'public');
const IS_EXE = !!process.pkg;
const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';

// Packaged exe: the node binary is a console app, so the first process
// relaunches itself with the console hidden and exits. --console keeps it.
// A Mac app bundle has no console to hide, so it runs in place.
if (IS_EXE && IS_WIN && !args.includes('--console') && !args.includes('--hidden')) {
  // pkg treats a spawn of its own exe as "run a script with embedded Node"
  // unless PKG_EXECPATH is already set, so set it to keep app mode.
  const child = spawn(process.execPath, [...args, '--hidden'], {
    detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, PKG_EXECPATH: 'StreamGrabber' },
  });
  child.on('spawn', () => { child.unref(); process.exit(0); });
  child.on('error', (e) => { console.error('could not relaunch hidden:', e.message); process.exit(1); });
  // Keep this process alive until one of those fires.
  setInterval(() => {}, 1000);
  return;
}

// ---------------------------------------------------------------------------
// Config: %LOCALAPPDATA%\StreamGrabber\config.json on Windows,
// ~/Library/Application Support/StreamGrabber/config.json on a Mac.
// LOCALAPPDATA wins when it is set, so a test copy can keep its own folder.

const CONFIG_DIR = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'StreamGrabber')
  : IS_MAC ? path.join(os.homedir(), 'Library', 'Application Support', 'StreamGrabber')
  : path.join(os.homedir(), 'StreamGrabber');
const CONFIG_PATH = path.join(CONFIG_DIR, 'config.json');

// Hidden runs have no console, so console output also goes to a log file.
// The Mac app is started by Finder and has none either.
if (args.includes('--hidden') || (IS_EXE && IS_MAC && !args.includes('--console'))) {
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    const logStream = fs.createWriteStream(path.join(CONFIG_DIR, 'streamgrabber.log'), { flags: 'a' });
    const write = (level) => (...a) => { try { logStream.write(`${new Date().toISOString()} ${level} ${a.map((x) => (x instanceof Error ? x.stack : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}
`); } catch {} };
    console.log = write('info'); console.error = write('error'); console.warn = write('warn');
    process.on('uncaughtException', (e) => { console.error(e); });
  } catch {}
}

function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); } catch { return {}; }
}
function saveConfig(cfg) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
}

// ---------------------------------------------------------------------------
// mpv

// Finder starts the Mac app without the shell's PATH, so Homebrew's folders are listed here.
const MPV_CANDIDATES = IS_MAC ? [
  '/opt/homebrew/bin/mpv',
  '/usr/local/bin/mpv',
  '/opt/local/bin/mpv',
  '/Applications/mpv.app/Contents/MacOS/mpv',
  path.join(os.homedir(), 'Applications', 'mpv.app', 'Contents', 'MacOS', 'mpv'),
] : [
  'C:\\Program Files\\MPV Player\\mpv.exe',
  'C:\\Program Files\\mpv\\mpv.exe',
  'C:\\Program Files (x86)\\mpv\\mpv.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Programs', 'mpv', 'mpv.exe'),
  path.join(os.homedir(), 'scoop', 'apps', 'mpv', 'current', 'mpv.exe'),
  'C:\\ProgramData\\chocolatey\\bin\\mpv.exe',
];

function findMpv(cfg) {
  if (cfg.mpvPath && fs.existsSync(cfg.mpvPath)) return { path: cfg.mpvPath, found: true, source: 'config' };
  for (const p of MPV_CANDIDATES) if (p && fs.existsSync(p)) return { path: p, found: true, source: 'auto' };
  try {
    const out = execFileSync(IS_WIN ? 'where.exe' : 'which', [IS_WIN ? 'mpv.exe' : 'mpv'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/).find(Boolean);
    if (out && fs.existsSync(out)) return { path: out, found: true, source: 'path' };
  } catch {}
  return { path: cfg.mpvPath || '', found: false, source: 'none' };
}

function psQuote(s) { return `'${String(s).replace(/'/g, "''")}'`; }
function shQuote(s) { return `'${String(s).replace(/'/g, "'\\''")}'`; }
const MPV_NAME = IS_WIN ? 'mpv.exe' : 'mpv';
const MPV_INSTALL = IS_WIN ? 'winget install mpv' : IS_MAC ? 'brew install mpv' : 'your package manager';

// mpv plays through the local relay (relay.js), which adds the headers the
// stream host checks and strips the disguise off the segments. Handing mpv
// the raw URL with a Referer stopped working once hosts started checking
// the User-Agent and wrapping segments in PNGs.
// Live hosts cut segments as short as 2 s and mpv starts three from the edge,
// so it carries about 6 s and any slow segment pauses the picture. Starting
// ten back uses the window the relay serves: about 20 s of buffer on 2 s
// segments, measured Nov 8, 2026, for about 14 s more delay behind live.
function buildMpvArgs(playUrl) {
  return ['--no-ytdl', '--demuxer-lavf-o=live_start_index=-10', playUrl];
}
// The line shown under the button: PowerShell on Windows, a shell line everywhere else.
function buildCommandLine(mpvPath, playUrl) {
  const q = IS_WIN ? psQuote : shQuote;
  return [...(IS_WIN ? ['&'] : []), q(mpvPath), ...buildMpvArgs(playUrl).map((x) => (x.startsWith('--') && !x.includes(' ') ? x : q(x)))].join(' ');
}
// A stream converted from a match page can get a fresh manifest link from that
// page. The relay asks for one when a signed link nears its expiry.
function renewFrom(m3u8) {
  const hit = known(loadConfig(), m3u8);
  if (!hit.pageUrl) return null;
  // Not counted against the board's three: the stream on screen keeps its link whatever else is converting.
  return async () => {
    const r = await resolve(hit.pageUrl, () => {});
    return { m3u8: r.m3u8, referer: r.referer };
  };
}
function relayUrl(id) {
  return `http://127.0.0.1:${server.address().port}${relay.pathFor(id)}`;
}

// A TV fetches the stream from this machine, so a second listener on the LAN
// serves the relay and nothing else. It starts on the first cast, on a port
// of its own, and uses the local address closest to the TV's.
let lanServer = null;
function lanRelayUrl(id, tvHost) {
  const common = (a, b) => { const x = a.split('.'), y = String(b).split('.'); let n = 0; while (n < 4 && x[n] === y[n]) n++; return n; };
  const ip = airplay.lanAddresses().sort((a, b) => common(b, tvHost) - common(a, tvHost))[0];
  if (!ip) return Promise.reject(new Error('This computer has no LAN address the TV could reach.'));
  return new Promise((ok, fail) => {
    const done = () => ok(`http://${ip}:${lanServer.address().port}${relay.pathFor(id)}`);
    if (lanServer && lanServer.listening) return done();
    lanServer = http.createServer((req, res) => {
      const p = new URL(req.url, 'http://lan').pathname;
      // Playlist fetches and errors only; a segment every few seconds would drown the log.
      res.on('finish', () => { if (!p.includes('/s/') || res.statusCode >= 400) console.log('[lan]', req.socket.remoteAddress, req.method, p.length > 60 ? p.slice(0, 60) + '...' : p, '->', res.statusCode); });
      if (!p.startsWith('/relay/')) { res.writeHead(404); return res.end(); }
      relay.handle(req, res, p).then((handled) => { if (!handled) { res.writeHead(404); res.end(); } }).catch((e) => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); });
    });
    lanServer.keepAliveTimeout = 65000;
    lanServer.headersTimeout = 70000;
    lanServer.once('error', fail);
    lanServer.listen(0, '0.0.0.0', done);
  });
}

// ---------------------------------------------------------------------------
// HTTP helpers

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain' };

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
function readBody(req) {
  return new Promise((ok, fail) => {
    let s = '';
    req.on('data', (c) => { s += c; if (s.length > 1e6) req.destroy(); });
    req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch (e) { fail(e); } });
    req.on('error', fail);
  });
}
function serveStatic(req, res, urlPath) {
  const rel = urlPath === '/' ? '/index.html' : urlPath;
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}

function state() {
  const cfg = loadConfig();
  return { version: require('./package.json').version, mpv: findMpv(cfg), last: cfg.last || null, history: cfg.history || [], configPath: CONFIG_PATH, playing: relay.active() };
}

// What the conversion of this stream recorded: its match page, embed and title.
function known(cfg, m3u8) {
  return [cfg.last, ...(cfg.history || [])].find((h) => h && h.m3u8 === m3u8 && h.pageUrl) || {};
}

function remember(cfg, entry) {
  cfg.last = entry;
  const hist = (cfg.history || []).filter((h) => h.m3u8 !== entry.m3u8);
  hist.unshift(entry);
  cfg.history = hist.slice(0, 8);
}

// ---------------------------------------------------------------------------
// Routes

// The board races a game's top three streams, so three pages convert at once.
let resolving = 0;
const MAX_RESOLVING = 3;

// One cast at a time. Pairing happens once per TV; the credentials live in
// config.json under airplay.<deviceid>.
let scanning = null;   // in-flight discover(); two scans at once on Windows split the replies between them
let lastSeen = [];     // the last non-empty scan, in case the TV skips a repeat query
function scanDevices() {
  if (!scanning) {
    scanning = airplay.discover(2500).then((found) => {
      if (found.length) lastSeen = found;
      return found.length ? found : lastSeen;
    }).finally(() => { scanning = null; });
  }
  return scanning;
}
let cast = null;       // { device, handle, url, since }
let pairing = null;    // { device, session } between /api/cast/pair and /api/cast/pin
let lastCastEnd = '';
function castStatus() {
  if (!cast) return { casting: false, ended: lastCastEnd };
  return { casting: true, device: cast.device.name, since: cast.since, status: cast.handle.status };
}

// The page keeps an SSE connection open. When the last one drops and
// nothing reconnects within a few seconds, the window was closed and the
// app quits. Watching the browser process is not enough: Edge's first
// process hands off to a second one and exits straight away.
// While mpv is still pulling from the relay the server stays up, so
// closing the window does not kill the game; it quits once playback stops.
let uiConnections = 0;
let uiCloseTimer = null;
function quitWhenIdle() {
  if (uiConnections > 0) return;
  if (relay.active() || cast || pairing) { uiCloseTimer = setTimeout(quitWhenIdle, 10000); return; }
  console.log('UI window closed');
  shutdown();
}
function uiAttached(req, res) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'Connection': 'keep-alive' });
  res.write('event: hi\ndata: {}\n\n');
  uiConnections++;
  clearTimeout(uiCloseTimer);
  const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 15000);
  req.on('close', () => {
    clearInterval(ping);
    uiConnections = Math.max(0, uiConnections - 1);
    if (uiConnections === 0 && !NO_OPEN) {
      clearTimeout(uiCloseTimer);
      uiCloseTimer = setTimeout(quitWhenIdle, 4000);
    }
  });
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://127.0.0.1');
  const p = url.pathname;

  if (p.startsWith('/relay/')) { if (await relay.handle(req, res, p)) return; }

  // Only the UI page may talk to the API. Blocks random websites from
  // poking a localhost server through the browser.
  if (p.startsWith('/api/')) {
    const origin = req.headers.origin || '';
    const host = req.headers.host || '';
    if (origin && !origin.endsWith(host)) return json(res, 403, { error: 'forbidden' });
  }

  if (req.method === 'GET' && p === '/api/state') return json(res, 200, state());
  if (req.method === 'GET' && p === '/api/alive') return uiAttached(req, res);

  if (req.method === 'GET' && p === '/api/resolve') {
    const target = url.searchParams.get('url') || '';
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'Connection': 'keep-alive' });
    const send = (ev, data) => res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);
    if (resolving >= MAX_RESOLVING) { send('error', { code: 'BUSY', message: 'A conversion is already running. Give it a few seconds.' }); return res.end(); }
    resolving++;
    let held = true;
    const free = () => { if (held) { held = false; resolving--; } };
    const lines = [];
    const t0 = Date.now();
    // The page stops listening when another stream won the race or Cancel was pressed: stop the
    // work and give the place back now, since the browser can take seconds to let go. The log
    // keeps how far it got, so a stream that was dropped for being slow can be read back.
    const stop = new AbortController();
    res.on('close', () => {
      if (res.writableEnded) return;
      stop.abort(); free();
      console.log('[resolve]', target, '-> stopped', `${Date.now() - t0} ms`, '| ' + lines.join(' | '));
    });
    try {
      const r = await resolve(target, (m) => { lines.push(m); if (!stop.signal.aborted) send('log', { message: m }); }, { signal: stop.signal });
      if (stop.signal.aborted) return;
      const cfg = loadConfig();
      remember(cfg, { pageUrl: r.pageUrl, embedUrl: r.embedUrl, m3u8: r.m3u8, referer: r.referer, title: r.title, at: new Date().toISOString() });
      saveConfig(cfg);
      // One line per conversion, and the resolver's own steps when it did not verify, so a bad night can be read back from the log.
      console.log('[resolve]', target, '->', r.verified ? 'verified' : r.status, r.method, new URL(r.m3u8).host, `${r.elapsedMs} ms`, r.verified ? '' : '| ' + lines.join(' | '));
      send('done', r);
    } catch (e) {
      if (stop.signal.aborted) return;
      console.log('[resolve]', target, '-> failed', e.code || 'ERR', e.message, '| ' + lines.join(' | '));
      send('error', { code: e.code || 'ERR', message: e.message });
    } finally {
      free();
      res.end();
    }
    return;
  }

  if (req.method === 'POST' && p === '/api/check') {
    const { m3u8, referer } = await readBody(req);
    if (!m3u8) return json(res, 400, { error: 'm3u8 required' });
    const withRef = await fetchManifest(m3u8, referer || '');
    let hint = '';
    if (withRef.complete) hint = 'Manifest is complete with this referer.';
    else if (withRef.status === 0) hint = `Could not reach the stream host: ${withRef.error || 'network error'}.`;
    else if (withRef.text.trim().startsWith('#EXTM3U')) hint = 'Got a truncated manifest. This host wants a different Referer, usually the embed site the player came from.';
    else if (withRef.status === 403) hint = 'The host refused the request (403). Wrong Referer, or the stream has moved.';
    else if (withRef.status === 404) hint = 'The stream host has nothing at this slot right now (404). Usually the game is not live yet; it tends to appear a few minutes before kickoff. If the game is on, Convert the match page again for a fresh slot.';
    else hint = `Unexpected reply (${withRef.status}). The body did not look like an HLS manifest.`;
    return json(res, 200, { ok: withRef.complete, status: withRef.status, bytes: withRef.text.length, hint, head: withRef.text.slice(0, 600) });
  }

  if (req.method === 'POST' && p === '/api/stream') {
    const { m3u8, referer, title } = await readBody(req);
    if (!m3u8 || !/^https?:\/\//i.test(m3u8)) return json(res, 400, { error: 'Paste or convert a stream URL first.' });
    const cfg = loadConfig();
    const mpv = findMpv(cfg);
    if (!mpv.found) return json(res, 400, { error: `mpv was not found. Install it (${MPV_INSTALL}) or set the path to ${MPV_NAME} below.`, code: 'NO_MPV' });
    const playUrl = relayUrl(relay.create(m3u8, referer || '', renewFrom(m3u8)));
    const mpvArgs = buildMpvArgs(playUrl);
    const command = buildCommandLine(mpv.path, playUrl);
    try {
      const child = spawn(mpv.path, mpvArgs, { detached: true, stdio: 'ignore', windowsHide: false });
      child.on('error', () => {});
      child.unref();
    } catch (e) {
      return json(res, 500, { error: `mpv failed to start: ${e.message}`, command });
    }
    const k = known(cfg, m3u8);
    remember(cfg, { pageUrl: k.pageUrl || '', embedUrl: k.embedUrl || '', m3u8, referer: referer || '', title: title || k.title || '', at: new Date().toISOString() });
    saveConfig(cfg);
    console.log('[stream]', command);
    return json(res, 200, { ok: true, command });
  }

  // A relay URL for a stream, for players other than mpv.
  if (req.method === 'POST' && p === '/api/relay') {
    const { m3u8, referer } = await readBody(req);
    if (!m3u8 || !/^https?:\/\//i.test(m3u8)) return json(res, 400, { error: 'Paste or convert a stream URL first.' });
    return json(res, 200, { url: relayUrl(relay.create(m3u8, referer || '', renewFrom(m3u8))) });
  }

  if (req.method === 'POST' && p === '/api/command') {
    const mpv = findMpv(loadConfig());
    return json(res, 200, { command: buildCommandLine(mpv.path || MPV_NAME, relayUrl('<session>')) });
  }

  // ---- sport boards (nflbite, nbabite, nhlbite, mlbbite) and ESPN scores
  const sport = /^\/api\/sport\/(nfl|nba|nhl|mlb)\/(board|streams|scores)$/.exec(p);
  if (req.method === 'GET' && sport) {
    const [, league, what] = sport;
    try {
      if (what === 'board') return json(res, 200, await sports.board(league, { fresh: url.searchParams.has('fresh') }));
      if (what === 'streams') return json(res, 200, await sports.streams(league, url.searchParams.get('url') || ''));
      return json(res, 200, await sports.scores(league));
    } catch (e) {
      const what2 = what === 'board' ? `Could not read the ${sports.LEAGUES[league].site} board` : what === 'streams' ? 'Could not read the game page' : 'Could not read ESPN scores';
      return json(res, 502, { error: `${what2}: ${e.message}` });
    }
  }

  // ---- cast (AirPlay)
  if (req.method === 'GET' && p === '/api/cast/devices') {
    const cfg = loadConfig();
    const devices = await scanDevices();
    return json(res, 200, { devices: devices.map((d) => ({ ...d, paired: !!(cfg.airplay || {})[d.id] })), last: cfg.lastCast || null });
  }

  if (req.method === 'GET' && p === '/api/cast/status') return json(res, 200, castStatus());

  // Puts the PIN on the TV. The pairing finishes with /api/cast/pin.
  if (req.method === 'POST' && p === '/api/cast/pair') {
    const { device } = await readBody(req);
    if (!device || !device.host) return json(res, 400, { error: 'Pick a TV first.' });
    if (pairing) { try { pairing.session.conn.close(); } catch {} pairing = null; }
    try {
      pairing = { device, session: await airplay.pairStart(device.host, device.port || 7000) };
      console.log('[cast] pairing started with', device.name);
      return json(res, 200, { ok: true });
    } catch (e) {
      console.error('[cast]', e);
      return json(res, 502, { error: `Could not start pairing: ${e.message}` });
    }
  }

  if (req.method === 'POST' && p === '/api/cast/pin') {
    const { pin } = await readBody(req);
    if (!pairing) return json(res, 400, { error: 'Press Cast first so the TV shows a PIN.' });
    if (!/^\d{4}$/.test(String(pin || '').trim())) return json(res, 400, { error: 'The PIN is the four digits on the TV screen.' });
    const { device, session } = pairing;
    pairing = null;
    try {
      const creds = await airplay.pairFinish(session, String(pin).trim());
      const cfg = loadConfig();
      cfg.airplay = cfg.airplay || {};
      cfg.airplay[device.id] = { name: device.name, ...creds };
      saveConfig(cfg);
      console.log('[cast] paired with', device.name);
      return json(res, 200, { ok: true });
    } catch (e) {
      console.error('[cast]', e);
      return json(res, 502, { error: e.message });
    }
  }

  if (req.method === 'POST' && p === '/api/cast') {
    const { m3u8, referer, title, device } = await readBody(req);
    if (!m3u8 || !/^https?:\/\//i.test(m3u8)) return json(res, 400, { error: 'Paste or convert a stream URL first.' });
    if (!device || !device.host) return json(res, 400, { error: 'Pick a TV first.' });
    const cfg = loadConfig();
    const creds = (cfg.airplay || {})[device.id];
    if (!creds) return json(res, 409, { error: 'This TV is not paired yet.', code: 'NEED_PAIR' });
    if (cast) { cast.handle.stop(); await cast.handle.done.catch(() => {}); }
    try {
      const url = await lanRelayUrl(relay.create(m3u8, referer || '', renewFrom(m3u8)), device.host);
      const handle = await airplay.play({ host: device.host, port: device.port || 7000, creds, url, log: (m) => console.log('[cast]', m) });
      cast = { device, handle, url, since: new Date().toISOString() };
      handle.done.then((why) => { console.log('[cast] ended:', why); lastCastEnd = why; if (cast && cast.handle === handle) cast = null; });
      cfg.lastCast = device.id;
      const k = known(cfg, m3u8);
      remember(cfg, { pageUrl: k.pageUrl || '', embedUrl: k.embedUrl || '', m3u8, referer: referer || '', title: title || k.title || '', at: new Date().toISOString() });
      saveConfig(cfg);
      console.log('[cast]', device.name, 'plays', url);
      return json(res, 200, { ok: true, url, device: device.name });
    } catch (e) {
      console.error('[cast]', e);
      // The TV no longer knows this pairing (removed on the TV, or reset).
      // Drop ours so the next Cast pairs again.
      if (/pair-verify/i.test(e.message)) { delete cfg.airplay[device.id]; saveConfig(cfg); return json(res, 409, { error: `${e.message}. Pairing again.`, code: 'NEED_PAIR' }); }
      return json(res, 502, { error: e.message });
    }
  }

  if (req.method === 'POST' && p === '/api/cast/stop') {
    if (cast) cast.handle.stop();
    return json(res, 200, { ok: true });
  }

  if (req.method === 'POST' && p === '/api/mpv') {
    const { path: mpvPath } = await readBody(req);
    const cfg = loadConfig();
    const clean = String(mpvPath || '').trim().replace(/^"|"$/g, '');
    if (!clean) { delete cfg.mpvPath; saveConfig(cfg); return json(res, 200, { mpv: findMpv(cfg) }); }
    if (!fs.existsSync(clean)) return json(res, 400, { error: `Nothing at ${clean}. Point it at ${MPV_NAME}.` });
    cfg.mpvPath = clean; saveConfig(cfg);
    return json(res, 200, { mpv: findMpv(cfg) });
  }

  if (req.method === 'POST' && p === '/api/forget') {
    const { m3u8 } = await readBody(req);
    const cfg = loadConfig();
    cfg.history = (cfg.history || []).filter((h) => h.m3u8 !== m3u8);
    if (cfg.last && cfg.last.m3u8 === m3u8) cfg.last = cfg.history[0] || null;
    saveConfig(cfg);
    return json(res, 200, state());
  }

  // Betting: passed through to a local engine when one is running (bets.js).
  if (req.method === 'GET' && p === '/api/bets/health') return json(res, 200, await bets.health(loadConfig()));
  if (req.method === 'GET' && p === '/api/bets/board') {
    const r = await bets.board(loadConfig());
    return json(res, r.status || 503, r.body);
  }
  if (req.method === 'GET' && p === '/api/bets/live') {
    const r = await bets.live(loadConfig());
    return json(res, r.status || 503, r.body);
  }
  if (req.method === 'GET' && p === '/api/bets/record') {
    const r = await bets.record(loadConfig());
    return json(res, r.status || 503, r.body);
  }
  if (req.method === 'POST' && p === '/api/bets/refresh') {
    const { scope } = await readBody(req);
    const r = await bets.refresh(loadConfig(), scope);
    return json(res, r.status || 503, r.body);
  }

  if (req.method === 'POST' && p === '/api/quit') {
    json(res, 200, { ok: true });
    setTimeout(shutdown, 150);
    return;
  }

  if (req.method === 'GET') return serveStatic(req, res, p);
  res.writeHead(405); res.end();
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => { console.error(e); if (!res.headersSent) json(res, 500, { error: e.message }); else res.end(); });
});
// mpv keeps one connection open to the relay and asks for the next segment
// on it every few seconds. Node's default 5s idle timeout cuts that
// connection between segments and ffmpeg has to reconnect each time.
server.keepAliveTimeout = 65000;
server.headersTimeout = 70000;

// ---------------------------------------------------------------------------
// UI window: Playwright's Chromium in --app mode looks like a native window.
// Falls back to the default browser if that binary is missing.

let uiProc = null;

function openDefault(urlStr) {
  const [cmd, cmdArgs] = IS_WIN ? ['cmd', ['/c', 'start', '', urlStr]] : [IS_MAC ? 'open' : 'xdg-open', [urlStr]];
  spawn(cmd, cmdArgs, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

function openUi(urlStr) {
  const found = findBrowser();
  if (found) {
    const profile = path.join(CONFIG_DIR, 'ui-profile');
    uiProc = spawn(found.exe, [
      `--app=${urlStr}`, `--user-data-dir=${profile}`, '--window-size=1180,820', '--no-first-run', '--no-default-browser-check', '--disable-features=Translate,MediaRouter', '--disable-extensions',
      // Without this a Mac can ask for the login keychain the first time the window's own profile opens.
      ...(IS_MAC ? ['--use-mock-keychain'] : []),
    ], { stdio: 'ignore', detached: false });
    const started = Date.now();
    uiProc.on('exit', () => {
      uiProc = null;
      // If the window went away straight after launch, Chromium handed off to
      // an existing profile instance; keep the server up in that case.
      if (Date.now() - started > 2500) shutdown();
    });
    uiProc.on('error', () => { uiProc = null; openDefault(urlStr); });
    return;
  }
  openDefault(urlStr);
}

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('shutting down');
  if (cast) { try { cast.handle.stop(); } catch {} }
  if (lanServer) { try { lanServer.close(); } catch {} }
  bets.stop();
  if (uiProc) { try { uiProc.kill(); } catch {} }
  await closeBrowser();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

function listen(port, attempt = 0) {
  server.once('error', (e) => {
    if (e.code === 'EADDRINUSE' && attempt < 5) return listen(port + 1 + attempt, attempt + 1);
    console.error('could not bind a port:', e.message);
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => {
    const urlStr = `http://127.0.0.1:${port}/`;
    console.log(`StreamGrabber on ${urlStr}`);
    console.log(`config: ${CONFIG_PATH}`);
    const mpv = findMpv(loadConfig());
    console.log(mpv.found ? `mpv: ${mpv.path}` : 'mpv: not found (set it in the UI)');
    const b = findBrowser();
    console.log(b ? `browser: ${b.name} (${b.exe})` : 'browser: none found, Convert will fail until Edge or Chrome is installed');
    // Warm the headless browser so the first Convert is quick.
    warm();
    bets.start(loadConfig()).catch((e) => console.error('[bets]', e.message));
    if (!NO_OPEN) openUi(urlStr);
  });
}
listen(PORT);
