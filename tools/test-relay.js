'use strict';
// Unit checks for relay.js: playlist rewriting and segment unwrapping.
//   node tools/test-relay.js
const assert = require('node:assert/strict');
const { rewritePlaylist, unwrapSegment } = require('../relay');

// --- rewritePlaylist: master playlist, relative + absolute URIs, attributes
{
  const s = { allowed: new Set() };
  const master = ['#EXTM3U', '#EXT-X-STREAM-INF:BANDWIDTH=1000000', 'low/index.m3u8', '#EXT-X-STREAM-INF:BANDWIDTH=3000000', 'https://cdn.example/hi/index.m3u8?x=1', ''].join('\n');
  const out = rewritePlaylist(master, 'https://host.example/live/master.m3u8', 'abc', s);
  const lines = out.split('\n');
  assert.equal(lines[2], '/relay/abc/m/' + Buffer.from('https://host.example/live/low/index.m3u8').toString('base64url'));
  assert.equal(lines[4], '/relay/abc/m/' + Buffer.from('https://cdn.example/hi/index.m3u8?x=1').toString('base64url'));
  assert.ok(s.allowed.has('https://host.example/live/low/index.m3u8'));
  assert.ok(s.allowed.has('https://cdn.example/hi/index.m3u8?x=1'));
}
{
  const s = { allowed: new Set() };
  const media = ['#EXTM3U', '#EXT-X-TARGETDURATION:4', '#EXT-X-KEY:METHOD=AES-128,URI="key.bin",IV=0x1', '#EXT-X-MAP:URI="init.mp4"', '#EXTINF:4.0,', 'https://img.example/a/seg1.png', '#EXTINF:4.0,', 'seg2.ts'].join('\n');
  const out = rewritePlaylist(media, 'https://host.example/live/p.m3u8', 'abc', s);
  const seg = (u) => '/relay/abc/s/' + Buffer.from(u).toString('base64url');
  assert.ok(out.includes(`URI="${seg('https://host.example/live/key.bin')}"`), 'key URI rewritten');
  assert.ok(out.includes(`URI="${seg('https://host.example/live/init.mp4')}"`), 'map URI rewritten');
  assert.ok(out.includes(seg('https://img.example/a/seg1.png')), 'absolute segment rewritten');
  assert.ok(out.includes(seg('https://host.example/live/seg2.ts')), 'relative segment rewritten');
  assert.ok(out.includes('#EXTINF:4.0,'), 'tags kept');
}

// --- unwrapSegment: PNG header + TS inside IDAT + PNG trailer
{
  const ts = Buffer.alloc(188 * 10);
  for (let i = 0; i < 10; i++) { ts[i * 188] = 0x47; ts[i * 188 + 1] = i; }
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452003a0fc00000000108020000006aec1ce2003a0fc049444154', 'hex'); // 41 bytes
  const trailer = Buffer.alloc(16, 0xaa);
  const r = unwrapSegment(Buffer.concat([png, ts, trailer]));
  assert.equal(r.ts, true);
  assert.equal(r.data.length, ts.length);
  assert.equal(Buffer.compare(r.data, ts), 0, 'exactly the TS payload');
  assert.equal(r.stripped, 41 + 16);
}
{
  const ts = Buffer.alloc(188 * 6, 0);
  for (let i = 0; i < 6; i++) ts[i * 188] = 0x47;
  const r = unwrapSegment(ts);
  assert.equal(r.ts, true); assert.equal(r.data.length, ts.length); assert.equal(r.stripped, 0);
}
{
  const mp4 = Buffer.concat([Buffer.from('00000018667479706d703432', 'hex'), Buffer.alloc(2000, 7)]);
  const r = unwrapSegment(mp4);
  assert.equal(r.ts, false); assert.equal(r.data.length, mp4.length);
}

// --- unwrapSegment: a real PNG whose pixels carry a gzip of the TS
// Seen Nov 26, 2026 on an image CDN: 801 px wide RGB, rows in all five PNG
// filters, the pixel bytes are "TIKTIKPX", the gzip length, the gzip, then
// zero padding.
{
  const zlib = require('node:zlib');
  const chunk = (type, data) => { const h = Buffer.alloc(8); h.writeUInt32BE(data.length, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, data, Buffer.alloc(4)]); };
  const picture = (pixels, width = 100) => {
    const row = width * 3, rows = Math.ceil(pixels.length / row);
    const px = Buffer.alloc(rows * row); pixels.copy(px);
    const raw = Buffer.alloc(rows * (row + 1));
    for (let y = 0; y < rows; y++) {
      const f = y % 5;   // none, left, up, average, Paeth
      raw[y * (row + 1)] = f;
      for (let x = 0; x < row; x++) {
        const a = x >= 3 ? px[y * row + x - 3] : 0, b = y ? px[(y - 1) * row + x] : 0, c = y && x >= 3 ? px[(y - 1) * row + x - 3] : 0;
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
        raw[y * (row + 1) + 1 + x] = px[y * row + x] - pred;
      }
    }
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(rows, 4); ihdr[8] = 8; ihdr[9] = 2;
    const z = zlib.deflateSync(raw);
    return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', z.subarray(0, 50)), chunk('IDAT', z.subarray(50)), chunk('IEND', Buffer.alloc(0))]);
  };
  const ts = Buffer.alloc(188 * 400);
  for (let i = 0; i < 400; i++) { ts[i * 188] = 0x47; ts.writeUInt32BE(i * 2654435761 >>> 0, i * 188 + 4); }
  const gz = zlib.gzipSync(ts, { level: 0 });
  const len = Buffer.alloc(4); len.writeUInt32BE(gz.length);
  const r = unwrapSegment(picture(Buffer.concat([Buffer.from('TIKTIKPX'), len, gz])));
  assert.equal(r.ts, true, 'the TS inside the picture is found');
  assert.equal(Buffer.compare(r.data, ts), 0, 'exactly the TS payload');

  // An ordinary picture is left alone.
  const plain = picture(Buffer.alloc(3000, 0x80));
  const p = unwrapSegment(plain);
  assert.equal(p.ts, false); assert.equal(Buffer.compare(p.data, plain), 0);
}

// --- extendWindow: the relay serves the segments it has seen, not just the host's last four
const { extendWindow, trimToKeyframe, handle, create } = require('../relay');
const mediaList = (seq, names, extra = []) => ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:4', `#EXT-X-MEDIA-SEQUENCE:${seq}`, ...extra, ...names.flatMap((n) => ['#EXTINF:4.0,', `${n}.ts`])].join('\n') + '\n';
const uris = (text) => text.split('\n').filter((l) => l && !l.startsWith('#'));
const seqOf = (text) => Number(/#EXT-X-MEDIA-SEQUENCE:(\d+)/.exec(text)[1]);
{
  const s = { allowed: new Set() };
  const url = 'https://host.example/live/p.m3u8';
  const first = extendWindow(mediaList(100, ['a', 'b', 'c', 'd']), url, s);
  assert.deepEqual(uris(first), ['a.ts', 'b.ts', 'c.ts', 'd.ts']);
  assert.equal(seqOf(first), 100);
  const second = extendWindow(mediaList(102, ['c', 'd', 'e', 'f']), url, s);
  assert.deepEqual(uris(second), ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts', 'f.ts'], 'older segments kept in front');
  assert.equal(seqOf(second), 100, 'sequence number points at the oldest served segment');
  assert.ok(second.includes('#EXT-X-TARGETDURATION:4'), 'header kept');
  const gap = extendWindow(mediaList(110, ['x', 'y', 'z', 'w']), url, s);
  assert.deepEqual(uris(gap), ['x.ts', 'y.ts', 'z.ts', 'w.ts'], 'a numbering gap starts the window over');
  assert.equal(seqOf(gap), 110);
}
{
  const s = { allowed: new Set() };
  const url = 'https://host.example/live/p.m3u8';
  let out = '';
  for (let i = 0; i < 20; i++) out = extendWindow(mediaList(100 + i, [`s${i}`, `s${i + 1}`, `s${i + 2}`, `s${i + 3}`]), url, s);
  assert.equal(uris(out).length, 12, 'window capped at 12 segments');
  assert.equal(uris(out)[11], 's22.ts', 'newest segment last');
  assert.equal(seqOf(out), 100 + 22 - 11);
}
{
  const s = { allowed: new Set() };
  const url = 'https://host.example/live/p.m3u8';
  extendWindow(mediaList(5, ['a', 'b', 'c', 'd'], ['#EXT-X-KEY:METHOD=AES-128,URI="k.bin"']), url, s);
  let out = '';
  for (let i = 1; i <= 14; i++) out = extendWindow(mediaList(5 + i, [`s${i}`, `s${i + 1}`, `s${i + 2}`, `s${i + 3}`]), url, s);
  const lines = out.split('\n');
  const keyAt = lines.findIndex((l) => l.startsWith('#EXT-X-KEY'));
  const firstUri = lines.findIndex((l) => l && !l.startsWith('#'));
  assert.ok(keyAt >= 0 && keyAt < firstUri, 'a key tag survives eviction of the segment it was first seen with');
}
{
  const s = { allowed: new Set() };
  const url = 'https://host.example/live/p.m3u8';
  const a = extendWindow(mediaList(1, ['a', 'b'], ['#EXT-X-DISCONTINUITY-SEQUENCE:3']), url, s);
  assert.ok(a.includes('#EXT-X-DISCONTINUITY-SEQUENCE:3'));
  // host drops segment a, whose block carried a discontinuity, and bumps its counter
  extendWindow(['#EXTM3U', '#EXT-X-TARGETDURATION:4', '#EXT-X-MEDIA-SEQUENCE:2', '#EXT-X-DISCONTINUITY-SEQUENCE:3', '#EXTINF:4.0,', 'b.ts', '#EXT-X-DISCONTINUITY', '#EXTINF:4.0,', 'c.ts', ''].join('\n'), url, s);
  const b = extendWindow(['#EXTM3U', '#EXT-X-TARGETDURATION:4', '#EXT-X-MEDIA-SEQUENCE:3', '#EXT-X-DISCONTINUITY-SEQUENCE:4', '#EXTINF:4.0,', 'c.ts', '#EXTINF:4.0,', 'd.ts', ''].join('\n'), url, s);
  assert.ok(b.includes('#EXT-X-DISCONTINUITY-SEQUENCE:3'), 'served discontinuity sequence counts only discontinuities before the served window');
  assert.deepEqual(uris(b), ['a.ts', 'b.ts', 'c.ts', 'd.ts']);
}
{
  // A host that lists more than the window and signs every URL fresh on each
  // fetch. An Apple TV ends the cast (-12312) when a sequence number changes URL.
  const s = { allowed: new Set() };
  const url = 'https://host.example/live/p.m3u8';
  const signed = (seq, fetchNo) => mediaList(seq, Array.from({ length: 16 }, (_, i) => `${seq + i}.ts?st=${fetchNo}&f=`));
  const bySeq = (text) => new Map(uris(text).map((u, i) => [seqOf(text) + i, u]));
  const one = bySeq(extendWindow(signed(100, 1), url, s));
  const two = bySeq(extendWindow(signed(102, 2), url, s));
  assert.equal(two.size, 12, 'still capped at 12');
  assert.equal(Math.max(...two.keys()), 117, 'newest segment served');
  for (const [seq, u] of two) if (one.has(seq)) assert.equal(u, one.get(seq), `segment ${seq} keeps its first URL`);
  assert.ok([...two.keys()].some((k) => one.has(k)), 'the two playlists overlap');
}
{
  // Segments the host still lists but the window has dropped take their
  // discontinuities with them into the counter.
  const s = { allowed: new Set() };
  const url = 'https://host.example/live/p.m3u8';
  const names = Array.from({ length: 16 }, (_, i) => `n${i}`);
  const text = mediaList(0, names, ['#EXT-X-DISCONTINUITY-SEQUENCE:7']).replace('#EXTINF:4.0,\nn2.ts', '#EXT-X-DISCONTINUITY\n#EXTINF:4.0,\nn2.ts');
  const out = extendWindow(text, url, s);
  assert.equal(seqOf(out), 4);
  assert.ok(out.includes('#EXT-X-DISCONTINUITY-SEQUENCE:8'), 'a discontinuity cut off the front is counted');
}
{
  const s = { allowed: new Set() };
  const vod = mediaList(0, ['a', 'b']) + '#EXT-X-ENDLIST\n';
  assert.equal(extendWindow(vod, 'https://host.example/v.m3u8', s), vod, 'VOD playlists untouched');
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nlow.m3u8\n';
  assert.equal(extendWindow(master, 'https://host.example/m.m3u8', s), master, 'master playlists untouched');
}

// --- trimToKeyframe: drop video packets before the first SPS/IDR, keep PAT, PMT and audio
const tsPacket = (pid, payload, pusi) => {
  const p = Buffer.alloc(188, 0xff);
  p[0] = 0x47; p[1] = (pusi ? 0x40 : 0) | (pid >> 8); p[2] = pid & 0xff; p[3] = 0x10;
  payload.copy(p, 4);
  return p;
};
const section = (tableId, body) => Buffer.concat([Buffer.from([0, tableId, 0xb0, body.length + 9, 0, 1, 0xc1, 0, 0]), body, Buffer.alloc(4, 0)]); // pointer, header, body, crc
const pat = tsPacket(0, section(0, Buffer.from([0, 1, 0xf0, 0x00])), true); // program 1 -> PMT PID 0x1000
const pmt = tsPacket(0x1000, section(2, Buffer.from([0xe1, 0x00, 0xf0, 0x00, 0x1b, 0xe1, 0x00, 0xf0, 0x00, 0x0f, 0xe1, 0x01, 0xf0, 0x00])), true); // H.264 on 0x100, AAC on 0x101
const pes = (nals) => Buffer.concat([Buffer.from([0, 0, 1, 0xe0, 0, 0, 0x80, 0x80, 5, 0x21, 0, 1, 0, 1]), ...nals.map((t) => Buffer.from([0, 0, 0, 1, 0x60 | t, 0x11, 0x22]))]);
const vid = (nals, pusi = true) => tsPacket(0x100, pusi ? pes(nals) : Buffer.alloc(100, 0x33), pusi);
const aud = tsPacket(0x101, pes([]), true);
{
  const before = [vid([1]), vid([], false), aud, vid([1])];
  const key = vid([7, 8, 5]);
  const after = [vid([], false), aud, vid([1])];
  const out = trimToKeyframe(Buffer.concat([pat, pmt, ...before, key, ...after]));
  assert.equal(Buffer.compare(out, Buffer.concat([pat, pmt, aud, key, ...after])), 0, 'leading video dropped, audio and tables kept');
}
{
  const whole = Buffer.concat([pat, pmt, vid([7, 8, 5]), aud, vid([1])]);
  assert.equal(Buffer.compare(trimToKeyframe(whole), whole), 0, 'a segment that starts on a keyframe is untouched');
  const noKey = Buffer.concat([pat, pmt, vid([1]), aud, vid([1])]);
  assert.equal(Buffer.compare(trimToKeyframe(noKey), noKey), 0, 'no keyframe at all: untouched');
  const notTs = Buffer.alloc(1000, 7);
  assert.equal(Buffer.compare(trimToKeyframe(notTs), notTs), 0, 'non-TS data untouched');
}

// --- handle: a segment 404 is retried before the player hears about it
(async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  const body = Buffer.concat([pat, pmt, vid([7, 8, 5])]);
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (calls.length < 3) return new Response('nope', { status: 404 });
    return new Response(body, { status: 200, headers: { 'content-type': 'video/mp2t' } });
  };
  const fakeRes = () => { const r = { status: 0, body: null, headersSent: false, writeHead(st) { r.status = st; r.headersSent = true; }, end(b) { r.body = b; } }; return r; };
  try {
    const id = create('https://host.example/live/p.m3u8', 'https://ref.example/');
    globalThis.fetch = async (url) => { calls.push(url); return new Response(mediaList(1, ['https://cdn.example/seg1']), { status: 200 }); };
    const r0 = fakeRes();
    await handle({ method: 'GET', headers: {} }, r0, `/relay/${id}/index.m3u8`);
    assert.equal(r0.status, 200);
    calls.length = 0;
    globalThis.fetch = async (url) => {
      calls.push(url);
      if (calls.length < 3) return new Response('nope', { status: 404 });
      return new Response(body, { status: 200, headers: { 'content-type': 'video/mp2t' } });
    };
    const r1 = fakeRes();
    await handle({ method: 'GET', headers: {} }, r1, `/relay/${id}/s/${Buffer.from('https://cdn.example/seg1.ts').toString('base64url')}`);
    assert.equal(calls.length, 3, 'two retries after a 404');
    assert.equal(r1.status, 200, 'the third try is served');
    calls.length = 0;
    globalThis.fetch = async (url) => { calls.push(url); return new Response('nope', { status: 404 }); };
    const r2 = fakeRes();
    await handle({ method: 'GET', headers: {} }, r2, `/relay/${id}/s/${Buffer.from('https://cdn.example/seg1.ts').toString('base64url')}`);
    assert.equal(calls.length, 3, 'gives up after three tries');
    assert.equal(r2.status, 404);
    const r3 = fakeRes();
    calls.length = 0;
    await handle({ method: 'GET', headers: {} }, r3, `/relay/${id}/index.m3u8`);
    assert.equal(calls.length, 1, 'a playlist 404 is not retried');

    // --- handle: a signed manifest link is renewed from its page
    // Some hosts sign the link with an expiry and answer 403 after it. The
    // session asks for a fresh link, keeps its id, and the player hears nothing.
    {
      const soon = Math.floor(Date.now() / 1000) + 60, later = soon + 1800;
      const oldUrl = `https://host.example/live.php?e=${soon}&sig=old`, newUrl = `https://host.example/live.php?e=${later}&sig=new`;
      let renewed = 0;
      const sid = create(oldUrl, 'https://ref.example/', async () => { renewed++; return { m3u8: newUrl, referer: 'https://ref2.example/' }; });
      calls.length = 0;
      globalThis.fetch = async (url, opt) => {
        calls.push(url + ' ' + opt.headers.Referer);
        if (url === oldUrl) return new Response('expired', { status: 403 });
        return new Response(mediaList(5, ['https://cdn.example/seg5']), { status: 200 });
      };
      const a = fakeRes();
      await handle({ method: 'GET', headers: {} }, a, `/relay/${sid}/index.m3u8`);
      assert.equal(a.status, 200, 'the player gets a playlist, not the 403');
      assert.equal(renewed, 1);
      assert.deepEqual(calls, [oldUrl + ' https://ref.example/', newUrl + ' https://ref2.example/'], 'refetched on the fresh link with its referer');
      const b = fakeRes();
      await handle({ method: 'GET', headers: {} }, b, `/relay/${sid}/index.m3u8`);
      assert.equal(calls.length, 3, 'later fetches go straight to the fresh link');
      assert.equal(renewed, 1, 'a link with half an hour left is not renewed again');

      // Close to its expiry the link is renewed in the background, before the host refuses it.
      const near = `https://host.example/live.php?e=${soon}&sig=near`;
      let asked = 0;
      const sid2 = create(near, '', async () => { asked++; return { m3u8: newUrl, referer: '' }; });
      globalThis.fetch = async (url) => { calls.push(url); return new Response(mediaList(5, ['https://cdn.example/seg5']), { status: 200 }); };
      calls.length = 0;
      await handle({ method: 'GET', headers: {} }, fakeRes(), `/relay/${sid2}/index.m3u8`);
      await new Promise((r) => setTimeout(r, 10));
      await handle({ method: 'GET', headers: {} }, fakeRes(), `/relay/${sid2}/index.m3u8`);
      assert.equal(asked, 1, 'renewed once, ahead of the expiry');
      assert.deepEqual(calls, [near, newUrl], 'the old link serves until the fresh one is in');

      // No page to renew from: the 403 is passed on as before.
      const sid3 = create(oldUrl, '');
      globalThis.fetch = async () => new Response('expired', { status: 403 });
      const c = fakeRes();
      await handle({ method: 'GET', headers: {} }, c, `/relay/${sid3}/index.m3u8`);
      assert.equal(c.status, 502);
    }

    // --- handle: a host that drops connections does not end the stream
    // One playlist error is enough for mpv to stop. A dropped connection is
    // tried again, and while the host stays down the last good playlist answers.
    {
      const drop = () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }); };
      const sid = create('https://flaky.example/live.m3u8', '');
      const path = `/relay/${sid}/index.m3u8`;
      const none = fakeRes();
      calls.length = 0;
      globalThis.fetch = async (url) => { calls.push(url); drop(); };
      await handle({ method: 'GET', headers: {} }, none, path);
      assert.equal(calls.length, 3, 'a dropped connection is tried three times');
      assert.equal(none.status, 502, 'nothing to fall back on yet');

      calls.length = 0;
      globalThis.fetch = async (url) => { calls.push(url); if (calls.length < 3) drop(); return new Response(mediaList(7, ['https://cdn.example/seg7']), { status: 200 }); };
      const good = fakeRes();
      await handle({ method: 'GET', headers: {} }, good, path);
      assert.equal(good.status, 200, 'the third try is served');

      globalThis.fetch = async () => drop();
      const down = fakeRes();
      await handle({ method: 'GET', headers: {} }, down, path);
      assert.equal(down.status, 200, 'the host is down: the last good playlist answers');
      assert.equal(down.body, good.body);

      globalThis.fetch = async () => new Response('busy', { status: 503 });
      const busy = fakeRes();
      await handle({ method: 'GET', headers: {} }, busy, path);
      assert.equal(busy.status, 200, 'a 5xx from the host is covered the same way');

      globalThis.fetch = async () => new Response('gone', { status: 404 });
      const gone = fakeRes();
      await handle({ method: 'GET', headers: {} }, gone, path);
      assert.equal(gone.status, 404, 'a 404 still reaches the player');
    }
  } finally {
    globalThis.fetch = realFetch;
  }
  console.log('relay tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
