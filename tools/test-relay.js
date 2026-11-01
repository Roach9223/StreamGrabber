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
console.log('relay tests passed');
