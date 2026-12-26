'use strict';
// Optional companion: a betting engine running on this PC. StreamGrabber does
// no betting math itself. If nothing answers on the engine's port, the Betting
// section and the Bet buttons never show.
//
// config.json:  "bets": { "url": "http://127.0.0.1:47823", "start": "C:\\path\\to\\engine.cmd" }
// Both keys are optional. "start" is a command StreamGrabber runs when it
// opens and the engine is not answering; it is stopped again on quit.

const { spawn, execFileSync } = require('node:child_process');

const DEFAULT_URL = 'http://127.0.0.1:47823';
const LOCAL = new Set(['127.0.0.1', 'localhost', '[::1]']);
const HEADER = { 'X-StreamGrabber': '1' };

// The engine is only ever reached on this machine, whatever the config says.
function base(cfg) {
  try {
    const u = new URL((cfg && cfg.bets && cfg.bets.url) || DEFAULT_URL);
    return u.protocol === 'http:' && LOCAL.has(u.hostname) ? u.origin : null;
  } catch { return null; }
}

// Resolves to { status, body } and never rejects. status 0 means nothing answered.
async function call(cfg, path, { method = 'GET', body, timeout = 10000 } = {}) {
  const root = base(cfg);
  if (!root) return { status: 0, body: { error: 'The betting engine address in config.json must be on this PC.' } };
  try {
    const r = await fetch(root + path, {
      method, signal: AbortSignal.timeout(timeout),
      headers: body ? { 'Content-Type': 'application/json', ...HEADER } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json().catch(() => ({ error: 'The betting engine sent something that is not JSON.' }));
    return { status: r.status, body: data };
  } catch (e) {
    const slow = e && e.name === 'TimeoutError';
    return { status: 0, body: { error: slow ? 'The betting engine took too long to answer.' : 'The betting engine is not running.' } };
  }
}

async function health(cfg) {
  const r = await call(cfg, '/api/health', { timeout: 1500 });
  return r.status === 200 && r.body && r.body.ok ? { up: true, ...r.body } : { up: false };
}
const board = (cfg) => call(cfg, '/api/board');
// Games that have kicked off, each pre-game pick against the box score. The engine may ask a scoreboard first.
const live = (cfg) => call(cfg, '/api/live', { timeout: 20000 });
// Every pick from a finished game, graded. The first read after a final grades it, which can take a while.
const record = (cfg) => call(cfg, '/api/ledger', { timeout: 30000 });
const SCOPES = new Set(['next', 'all', 'board']);
// A pull for every game plus a rebuild can take a couple of minutes.
const refresh = (cfg, scope) => (SCOPES.has(scope)
  ? call(cfg, '/api/refresh', { method: 'POST', body: { scope }, timeout: 300000 })
  : Promise.resolve({ status: 400, body: { error: 'Unknown refresh scope.' } }));

let child = null;
async function start(cfg) {
  const cmd = cfg && cfg.bets && cfg.bets.start;
  if (!cmd || child || (await health(cfg)).up) return;
  // Off Windows the command gets a process group of its own, so stop() can take the whole tree.
  child = process.platform === 'win32'
    ? spawn('cmd.exe', ['/d', '/s', '/c', `"${cmd}"`], { stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true })
    : spawn('/bin/sh', ['-c', cmd], { stdio: 'ignore', detached: true });
  child.on('error', (e) => { console.error('[bets] could not start the engine:', e.message); child = null; });
  child.on('exit', () => { child = null; });
  console.log('[bets] started the engine');
}
function stop() {
  if (!child) return;
  // The command is a script that starts other processes; take the whole tree.
  // Waits for taskkill: the app exits right after this, and a kill still in
  // flight then leaves the engine running.
  try {
    if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 5000 });
    else process.kill(-child.pid, 'SIGTERM');
  } catch {}
  child = null;
}

module.exports = { base, health, board, live, record, refresh, start, stop };
