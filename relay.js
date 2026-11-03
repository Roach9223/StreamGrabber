'use strict';
// Local HLS relay. mpv (and later a TV) plays http://127.0.0.1:PORT/relay/<id>/index.m3u8
// and this module does the parts a plain player cannot:
//   - sends the Referer, Origin and browser User-Agent the stream host checks,
//   - rewrites every URL in the playlist to come back through the relay,
//   - strips the disguise off segments. Some hosts wrap each MPEG-TS segment
//     in a PNG (real signature and IHDR, the TS inside the IDAT chunk) so a
//     CDN meant for images will store it. hls.js in a browser skips to the
//     first sync byte; ffmpeg believes the PNG header. The relay cuts the
//     wrapper off before mpv sees it.
// A relay only fetches URLs it has itself seen in that session's playlists,
// so it is not an open proxy.

const crypto = require('node:crypto');
const { UA } = require('./resolver');

const FETCH_TIMEOUT = 15000;
const MAX_ALLOWED = 4000;     // URLs remembered per session; live playlists keep adding segments
const IDLE_MS = 30000;        // a session counts as playing for this long after its last fetch

const sessions = new Map();   // id -> { m3u8, referer, allowed: Set<string>, lastHit }

function create(m3u8, referer) {
  const id = crypto.randomBytes(6).toString('base64url');
  const s = { m3u8, referer: referer || '', allowed: new Set([m3u8]), lastHit: 0 };
  sessions.set(id, s);
  return id;
}

function pathFor(id) { return `/relay/${id}/index.m3u8`; }

// True while any session has been fetched from recently: a player is on it.
function active() {
  const now = Date.now();
  for (const s of sessions.values()) if (now - s.lastHit < IDLE_MS) return true;
  return false;
}

function headersFor(s) {
  const h = { 'User-Agent': UA, Accept: '*/*' };
  if (s.referer) { h.Referer = s.referer; h.Origin = s.referer.replace(/\/$/, ''); }
  return h;
}

const enc = (u) => Buffer.from(u).toString('base64url');
const dec = (b) => Buffer.from(b, 'base64url').toString();

function allow(s, url) {
  if (s.allowed.has(url)) return;
  if (s.allowed.size >= MAX_ALLOWED) s.allowed.delete(s.allowed.values().next().value);
  s.allowed.add(url);
}

// Rewrite a playlist so every URI points back at /relay/<id>/m/<url> (another
// playlist) or /relay/<id>/s/<url> (a segment, key or init section).
// EXT-X-INDEPENDENT-SEGMENTS is dropped: some hosts set it on segments whose
// keyframe sits a second in, and an Apple TV that trusts it starts the video
// decoder on frames with no reference, so the picture freezes while the audio
// plays on. Without the tag the player looks for the keyframe itself.
function rewritePlaylist(text, baseUrl, id, s) {
  const prefix = `/relay/${id}/`;
  const abs = (u) => { try { return new URL(u, baseUrl).href; } catch { return null; } };
  const route = (u, kind) => { const a = abs(u); if (!a) return u; allow(s, a); return `${prefix}${kind}/${enc(a)}`; };
  let variantNext = false;
  return text.split(/\r?\n/).map((line) => {
    const t = line.trim();
    if (!t) return line;
    if (t.startsWith('#')) {
      if (/^#EXT-X-INDEPENDENT-SEGMENTS/i.test(t)) return null;
      if (/^#EXT-X-STREAM-INF/i.test(t)) variantNext = true;
      const kind = /^#EXT-X-(MEDIA|I-FRAME-STREAM-INF)/i.test(t) ? 'm' : 's';
      return t.replace(/URI="([^"]+)"/gi, (_, u) => `URI="${route(u, kind)}"`);
    }
    const kind = variantNext || /\.m3u8(\?|$)/i.test(t) ? 'm' : 's';
    variantNext = false;
    return route(t, kind);
  }).filter((line) => line !== null).join('\n');
}

// Cut anything before the first MPEG-TS sync pattern (0x47 every 188 bytes)
// and anything after the last whole packet. Non-TS data (fMP4, raw AAC)
// comes back untouched.
function unwrapSegment(buf) {
  const limit = Math.min(buf.length - 188 * 4, 4096);
  for (let i = 0; i < limit; i++) {
    if (buf[i] !== 0x47 || buf[i + 188] !== 0x47 || buf[i + 376] !== 0x47 || buf[i + 564] !== 0x47) continue;
    const len = Math.floor((buf.length - i) / 188) * 188;
    return { data: buf.subarray(i, i + len), ts: true, stripped: i + (buf.length - i - len) };
  }
  return { data: buf, ts: false, stripped: 0 };
}

const ROUTE_RE = /^\/relay\/([A-Za-z0-9_-]+)\/(?:(index\.m3u8)|(m|s)\/([A-Za-z0-9_-]+))$/;

function send(res, status, headers, body) {
  res.writeHead(status, { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', ...headers });
  res.end(body);
}

// Returns true when the request was a relay request (handled, or answered with an error).
async function handle(req, res, pathname) {
  const m = ROUTE_RE.exec(pathname);
  if (!m) return false;
  if (req.method === 'OPTIONS') { send(res, 204, {}, ''); return true; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { send(res, 405, {}, ''); return true; }
  const s = sessions.get(m[1]);
  if (!s) { send(res, 404, { 'Content-Type': 'text/plain' }, 'This relay session is gone. Press Stream again.'); return true; }
  s.lastHit = Date.now();
  const isPlaylist = !!m[2] || m[3] === 'm';
  const url = m[2] ? s.m3u8 : dec(m[4]);
  if (!s.allowed.has(url)) { send(res, 403, { 'Content-Type': 'text/plain' }, 'Not a URL from this stream.'); return true; }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT);
  let up;
  try {
    up = await fetch(url, { headers: headersFor(s), signal: ctrl.signal, redirect: 'follow' });
  } catch (e) {
    clearTimeout(timer);
    send(res, 502, { 'Content-Type': 'text/plain' }, `Could not reach the stream host: ${e.message}`);
    return true;
  }
  try {
    if (!up.ok) { send(res, up.status === 404 ? 404 : 502, { 'Content-Type': 'text/plain' }, `The stream host answered ${up.status}.`); return true; }
    if (isPlaylist) {
      const text = await up.text();
      if (!text.trim().startsWith('#EXTM3U')) { send(res, 502, { 'Content-Type': 'text/plain' }, 'The stream host did not return a playlist.'); return true; }
      s.lastHit = Date.now();
      const body = rewritePlaylist(text, up.url, m[1], s);
      send(res, 200, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Content-Length': Buffer.byteLength(body) }, req.method === 'HEAD' ? '' : body);
      return true;
    }
    const buf = Buffer.from(await up.arrayBuffer());
    s.lastHit = Date.now();
    const { data, ts } = unwrapSegment(buf);
    const type = ts ? 'video/mp2t' : (up.headers.get('content-type') || 'application/octet-stream');
    send(res, 200, { 'Content-Type': type, 'Content-Length': data.length }, req.method === 'HEAD' ? '' : data);
    return true;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { create, pathFor, active, handle, rewritePlaylist, unwrapSegment };
