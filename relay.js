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
const zlib = require('node:zlib');
const resolver = require('./resolver');
const { UA, toHls } = resolver;

const FETCH_TIMEOUT = 15000;
const MAX_ALLOWED = 4000;     // URLs remembered per session; live playlists keep adding segments
const IDLE_MS = 30000;        // a session counts as playing for this long after its last fetch
const RETRY_MS = 1000;        // wait between tries when a segment is not on the CDN yet
const RENEW_MS = 180000;      // a signed manifest link is renewed this long before it expires
const RENEW_RETRY_MS = 30000; // a failed renewal waits this long before the next try
const NET_TRIES = 3;          // a fetch the host drops (ECONNRESET) is tried this many times
const NET_RETRY_MS = 300;     // wait between those tries
const STALE_MS = 60000;       // an unreachable host's playlist is answered from the last good copy this long
const WINDOW = 12;            // segments served per live playlist; hosts often list only four

const sessions = new Map();   // id -> { m3u8, referer, allowed: Set<string>, lastHit }

// renew, when given, resolves to a fresh { m3u8, referer } for the same stream.
function create(m3u8, referer, renew) {
  const id = crypto.randomBytes(6).toString('base64url');
  const s = { m3u8, referer: referer || '', allowed: new Set([m3u8]), lastHit: 0, renew: renew || null };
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

// Some hosts sign the manifest link with an expiry (e=<unix seconds>, half an
// hour on one) and answer 403 once it passes. The session then asks for a
// fresh link and carries on under the same id, so the player never knows.
function expiresAt(u) {
  try {
    for (const [k, v] of new URL(u).searchParams) if (/^(e|exp|expires)$/i.test(k) && /^\d{10}$/.test(v)) return Number(v) * 1000;
  } catch { /* not a URL */ }
  return 0;
}

// One renewal at a time per session. Resolves true when the link changed.
function renewLink(s) {
  if (!s.renew) return null;
  if (s.renewing) return s.renewing;
  if (Date.now() - (s.renewTried || 0) < RENEW_RETRY_MS) return null;
  s.renewTried = Date.now();
  s.renewing = Promise.resolve().then(() => s.renew()).then((r) => {
    if (!r || !r.m3u8) return false;
    s.m3u8 = r.m3u8;
    s.referer = r.referer || s.referer;
    allow(s, r.m3u8);
    console.log('[relay] manifest link renewed');
    return true;
  }).catch((e) => { console.error('[relay] could not renew the manifest link:', e.message); return false; })
    .finally(() => { s.renewing = null; });
  return s.renewing;
}

// The same request made by the browser (resolver.browserFetch), shaped like a
// fetch Response. A browser that cannot be reached counts as a dropped fetch.
async function fetchViaBrowser(url, s) {
  const r = await resolver.browserFetch(url, s.referer, { timeout: FETCH_TIMEOUT });
  if (!r.status) throw new Error(r.error || 'the browser did not answer');
  const data = r.data || Buffer.alloc(0);
  return {
    status: r.status, ok: r.status >= 200 && r.status < 300, url: r.url || url,
    headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? r.type || null : null) },
    text: async () => data.toString('utf8'), arrayBuffer: async () => data,
  };
}

// A host under load drops one connection and answers the next, so a dropped
// fetch is tried again. Our own timeout is not.
// Some hosts refuse anything that does not connect the way a browser does
// (403 to Node, 200 to Edge on the same link). The first refusal is asked
// again through the browser; when that works the host is remembered and
// everything for it goes that way.
async function fetchUp(url, s, signal) {
  let host = '';
  try { host = new URL(url).hostname; } catch { /* not a URL */ }
  if (resolver.browserHosts.has(host)) return fetchViaBrowser(url, s);
  for (let i = 1; ; i++) {
    try {
      const up = await fetch(url, { headers: headersFor(s), signal, redirect: 'follow' });
      if (up.status !== 403 && up.status !== 401) return up;
      const again = await fetchViaBrowser(url, s).catch(() => null);
      if (!again || !again.ok) return up;
      resolver.browserHosts.add(host);
      console.log('[relay]', host, 'refuses the app and answers the browser; fetching it through the browser');
      return again;
    } catch (e) {
      if (signal.aborted || i >= NET_TRIES) throw e;
      await new Promise((r) => setTimeout(r, NET_RETRY_MS));
    }
  }
}

// mpv ends the stream on a single playlist error. While the host cannot be
// reached the player gets the last good playlist again: it finds nothing new,
// plays on from its buffer and asks once more.
function sendLast(req, res, s, key) {
  const last = s.last && s.last.get(key);
  if (!last || Date.now() - last.at > STALE_MS) return false;
  send(res, 200, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Content-Length': Buffer.byteLength(last.body) }, req.method === 'HEAD' ? '' : last.body);
  return true;
}

// Tags that describe the whole playlist; everything else before a URI belongs
// to that segment.
const HEADER_RE = /^#(EXTM3U|EXT-X-(VERSION|TARGETDURATION|MEDIA-SEQUENCE|DISCONTINUITY-SEQUENCE|PLAYLIST-TYPE|INDEPENDENT-SEGMENTS|START|ALLOW-CACHE|SERVER-CONTROL|PART-INF|ENDLIST))/i;
const STICKY_RE = /^#EXT-X-(KEY|MAP)/i;
const DISC_RE = /^#EXT-X-DISCONTINUITY$/i;

// A live host often lists only its last few segments (four, 15 s, on some).
// The relay has seen the earlier ones, so it serves up to WINDOW of them:
// the player buffers more, rides through a slow fetch, and a skipped segment
// costs less. The media sequence number moves back to match, and the
// discontinuity sequence counts only what lies before the served window.
// A gap or a reset in the host's numbering starts the window over.
function extendWindow(text, url, s) {
  if (/#EXT-X-ENDLIST/i.test(text) || !/#EXTINF/i.test(text)) return text;
  const header = [], blocks = [];
  let tags = [];
  for (const raw of text.split(/\r?\n/)) {
    const t = raw.trim();
    if (!t) continue;
    if (t.startsWith('#')) { (HEADER_RE.test(t) ? header : tags).push(t); continue; }
    blocks.push({ tags, uri: t });
    tags = [];
  }
  if (!blocks.length) return text;
  const num = (name) => Number(((header.find((h) => h.toUpperCase().startsWith(`#EXT-X-${name}:`)) || '').split(':')[1]) || 0);
  const seq = num('MEDIA-SEQUENCE'), dseq = num('DISCONTINUITY-SEQUENCE');
  blocks.forEach((b, i) => { b.seq = seq + i; });

  s.windows = s.windows || new Map();
  let w = s.windows.get(url);
  // A host that lists more than WINDOW starts before our first block on every
  // fetch; that is overlap, not a reset. The blocks we hold keep the URL they
  // were first seen with: some hosts sign each URL fresh per fetch, and an
  // Apple TV ends playback (-12312) when a sequence number changes its URL.
  const last = w && w.blocks[w.blocks.length - 1].seq;
  if (!w || seq > last + 1 || blocks[blocks.length - 1].seq < w.blocks[0].seq) w = { blocks: [] };
  for (const b of blocks) if (!w.blocks.length || b.seq > w.blocks[w.blocks.length - 1].seq) w.blocks.push(b);
  while (w.blocks.length > WINDOW) {
    const gone = w.blocks.shift();
    const next = w.blocks[0];
    for (const t of gone.tags) if (STICKY_RE.test(t) && !next.tags.some((n) => n.split(':')[0].toUpperCase() === t.split(':')[0].toUpperCase())) next.tags.unshift(t);
  }
  s.windows.set(url, w);

  // Discontinuities the host already counted that we still show, less the
  // ones on segments the host still lists and we have dropped.
  let before = 0;
  for (const b of w.blocks) {
    if (b.seq < seq) before += b.tags.filter((t) => DISC_RE.test(t)).length;
    else if (b.seq === seq && b.tags.some((t) => DISC_RE.test(t)) && !blocks[0].tags.some((t) => DISC_RE.test(t))) before++;
  }
  for (const b of blocks) if (b.seq < w.blocks[0].seq) before -= b.tags.filter((t) => DISC_RE.test(t)).length;
  const out = header.map((h) => {
    if (/^#EXT-X-MEDIA-SEQUENCE:/i.test(h)) return `#EXT-X-MEDIA-SEQUENCE:${w.blocks[0].seq}`;
    if (/^#EXT-X-DISCONTINUITY-SEQUENCE:/i.test(h)) return `#EXT-X-DISCONTINUITY-SEQUENCE:${dseq - before}`;
    return h;
  });
  for (const b of w.blocks) out.push(...b.tags, b.uri);
  return out.join('\n') + '\n';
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

// Some hosts go further than a PNG header: the file is a real picture, and its
// pixel bytes are a short tag, a length and a gzip of the segment. Returns what
// the pixels carry, or null for anything else.
const PNG_SIG = Buffer.from('89504e470d0a1a0a', 'hex');
const GZIP_SIG = Buffer.from('1f8b08', 'hex');
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

// Undo PNG's row filters (none, left, up, average, Paeth): `row` bytes a row
// after its filter byte, `bpp` bytes a pixel.
function unfilter(raw, row, bpp) {
  const out = Buffer.alloc(Math.floor(raw.length / (row + 1)) * row);
  for (let y = 0, o = 0; o + row < raw.length; y++, o += row + 1) {
    const f = raw[o], at = y * row, up = at - row;
    if (f > 4) return null;
    for (let x = 0; x < row; x++) {
      const a = x >= bpp ? out[at + x - bpp] : 0;
      const b = y ? out[up + x] : 0;
      let v = raw[o + 1 + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const c = y && x >= bpp ? out[up + x - bpp] : 0;
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[at + x] = v;
    }
  }
  return out;
}

function fromPicture(buf) {
  if (buf.length < 64 || buf.compare(PNG_SIG, 0, 8, 0, 8) !== 0) return null;
  let row = 0, bpp = 0;
  const idat = [];
  for (let p = 8; p + 12 <= buf.length;) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8);
    if (type === 'IHDR') {
      const bits = (CHANNELS[buf[p + 17]] || 0) * buf[p + 16];
      if (buf[p + 20]) return null;   // interlaced
      row = Math.ceil(buf.readUInt32BE(p + 8) * bits / 8);
      bpp = Math.max(1, bits >> 3);
    } else if (type === 'IDAT') idat.push(buf.subarray(p + 8, p + 8 + len));
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (!row || !idat.length) return null;
  try {
    const px = unfilter(zlib.inflateSync(Buffer.concat(idat)), row, bpp);
    if (!px) return null;
    const gz = px.subarray(0, 64).indexOf(GZIP_SIG);
    if (gz < 0) return px;
    const len = gz >= 4 ? px.readUInt32BE(gz - 4) : 0;
    return zlib.gunzipSync(px.subarray(gz, len && gz + len <= px.length ? gz + len : px.length));
  } catch { return null; }
}

// Cut anything before the first MPEG-TS sync pattern (0x47 every 188 bytes)
// and anything after the last whole packet. Non-TS data (fMP4, raw AAC)
// comes back untouched.
function unwrapSegment(buf) {
  const src = fromPicture(buf) || buf;
  const limit = Math.min(src.length - 188 * 4, 4096);
  for (let i = 0; i < limit; i++) {
    if (src[i] !== 0x47 || src[i + 188] !== 0x47 || src[i + 376] !== 0x47 || src[i + 564] !== 0x47) continue;
    const len = Math.floor((src.length - i) / 188) * 188;
    return { data: src.subarray(i, i + len), ts: true, stripped: buf.length - len };
  }
  return { data: buf, ts: false, stripped: 0 };
}

// Drops the video packets before the first keyframe of an H.264 transport
// stream, so a player joining mid-stream starts on a frame it can decode.
// PAT, PMT and audio stay. Anything else comes back untouched.
function trimToKeyframe(buf) {
  if (buf.length < 188 * 3 || buf[0] !== 0x47 || buf[188] !== 0x47) return buf;
  const n = Math.floor(buf.length / 188);
  const pid = (o) => ((buf[o + 1] & 0x1f) << 8) | buf[o + 2];
  const pusi = (o) => !!(buf[o + 1] & 0x40);
  const body = (o) => (buf[o + 3] & 0x20 ? o + 5 + buf[o + 4] : o + 4);
  const section = (o) => body(o) + 1 + buf[body(o)];   // past the pointer field
  let pmtPid = -1, videoPid = -1;
  for (let i = 0; i < n && pmtPid < 0; i++) {
    const o = i * 188;
    if (pid(o) !== 0 || !pusi(o)) continue;
    const sec = section(o);
    const len = ((buf[sec + 1] & 0x0f) << 8) | buf[sec + 2];
    for (let p = sec + 8; p + 4 <= sec + 3 + len - 4; p += 4) {
      if (buf.readUInt16BE(p) !== 0) { pmtPid = buf.readUInt16BE(p + 2) & 0x1fff; break; }
    }
  }
  for (let i = 0; i < n && pmtPid >= 0 && videoPid < 0; i++) {
    const o = i * 188;
    if (pid(o) !== pmtPid || !pusi(o)) continue;
    const sec = section(o);
    const len = ((buf[sec + 1] & 0x0f) << 8) | buf[sec + 2];
    const end = sec + 3 + len - 4;
    let p = sec + 12 + (((buf[sec + 10] & 0x0f) << 8) | buf[sec + 11]);
    while (p + 5 <= end) {
      if (buf[p] === 0x1b) { videoPid = buf.readUInt16BE(p + 1) & 0x1fff; break; }
      p += 5 + (((buf[p + 3] & 0x0f) << 8) | buf[p + 4]);
    }
  }
  if (videoPid < 0) return buf;
  const keyframeIn = (o) => {
    for (let p = body(o); p + 3 < o + 188; p++) {
      if (buf[p] === 0 && buf[p + 1] === 0 && buf[p + 2] === 1) { const t = buf[p + 3] & 0x1f; if (t === 5 || t === 7) return true; }
    }
    return false;
  };
  const keep = [];
  let found = false, dropped = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 188;
    if (pid(o) === videoPid && !found) {
      if (pusi(o) && keyframeIn(o)) found = true;
      else { dropped++; continue; }
    }
    keep.push(buf.subarray(o, o + 188));
  }
  if (!found || !dropped) return buf;
  return Buffer.concat(keep);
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
  let url = m[2] ? s.m3u8 : dec(m[4]);
  if (!s.allowed.has(url)) { send(res, 403, { 'Content-Type': 'text/plain' }, 'Not a URL from this stream.'); return true; }
  // Close to its expiry the link is renewed in the background; the old one serves until then.
  if (m[2]) { const exp = expiresAt(url); if (exp && exp - Date.now() < RENEW_MS) renewLink(s); }

  let ctrl = new AbortController();
  let timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT);
  let up;
  try {
    // A segment the playlist already lists can take a moment to land on the
    // CDN, so a 404 there gets two more tries before the player hears of it.
    for (let attempt = 1; ; attempt++) {
      up = await fetchUp(url, s, ctrl.signal);
      if (up.status !== 404 || isPlaylist || attempt >= 3) break;
      await new Promise((r) => setTimeout(r, RETRY_MS));
    }
    // The host refused the manifest link: renew it and ask once more.
    if (m[2] && (up.status === 403 || up.status === 401 || up.status === 410)) {
      clearTimeout(timer);
      const renewing = renewLink(s);
      if (renewing && await renewing) {
        url = s.m3u8;
        ctrl = new AbortController();
        timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT);
        up = await fetchUp(url, s, ctrl.signal);
      }
    }
  } catch (e) {
    clearTimeout(timer);
    if (isPlaylist && sendLast(req, res, s, pathname)) return true;
    send(res, 502, { 'Content-Type': 'text/plain' }, `Could not reach the stream host: ${e.message}`);
    return true;
  }
  try {
    if (isPlaylist && up.status >= 500 && sendLast(req, res, s, pathname)) return true;
    if (!up.ok) { send(res, up.status === 404 ? 404 : 502, { 'Content-Type': 'text/plain' }, `The stream host answered ${up.status}.`); return true; }
    if (isPlaylist) {
      const text = toHls(await up.text());   // a playlist published as JSON is read as the HLS it describes
      if (!text.trim().startsWith('#EXTM3U')) { send(res, 502, { 'Content-Type': 'text/plain' }, 'The stream host did not return a playlist.'); return true; }
      s.lastHit = Date.now();
      const body = rewritePlaylist(extendWindow(text, url, s), up.url || url, m[1], s);
      (s.last = s.last || new Map()).set(pathname, { body, at: Date.now() });
      send(res, 200, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Content-Length': Buffer.byteLength(body) }, req.method === 'HEAD' ? '' : body);
      return true;
    }
    const buf = Buffer.from(await up.arrayBuffer());
    s.lastHit = Date.now();
    let { data, ts } = unwrapSegment(buf);
    if (ts && !s.joined) { s.joined = true; data = trimToKeyframe(data); }
    const type = ts ? 'video/mp2t' : (up.headers.get('content-type') || 'application/octet-stream');
    send(res, 200, { 'Content-Type': type, 'Content-Length': data.length }, req.method === 'HEAD' ? '' : data);
    return true;
  } catch (e) {
    // The connection dropped while the body was coming in.
    if (isPlaylist && sendLast(req, res, s, pathname)) return true;
    send(res, 502, { 'Content-Type': 'text/plain' }, `Could not reach the stream host: ${e.message}`);
    return true;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { create, pathFor, active, handle, rewritePlaylist, extendWindow, unwrapSegment, trimToKeyframe };
