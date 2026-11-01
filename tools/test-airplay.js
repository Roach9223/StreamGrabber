'use strict';
// node tools/test-airplay.js
// Checks the AirPlay building blocks against each other: TLV8, binary plist,
// SRP (a tiny server side computes the same key), HAP framing, HTTP parsing.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const ap = require('../airplay');

// TLV8, including a value that has to be split at 255 bytes
const big = crypto.randomBytes(600);
const tlv = ap.writeTlv([[6, Buffer.from([1])], [3, big], [1, Buffer.from('abc')]]);
const back = ap.readTlv(tlv);
assert.deepEqual(back[6], Buffer.from([1]));
assert.ok(back[3].equals(big), 'long TLV value survives the split');
assert.equal(back[1].toString(), 'abc');

// Binary plist round trip
const doc = { 'Content-Location': 'http://192.168.50.58:47811/relay/abc/index.m3u8', rate: new ap.Real(1), count: 300, big: 70000, neg: -5, yes: true, no: false, list: [1, 'two', { three: 3 }], data: Buffer.from([1, 2, 3]), uni: 'café ☃' };
const decoded = ap.bplistDecode(ap.bplistEncode(doc));
assert.equal(decoded['Content-Location'], doc['Content-Location']);
assert.equal(decoded.rate, 1);
assert.equal(decoded.count, 300);
assert.equal(decoded.big, 70000);
assert.equal(decoded.neg, -5);
assert.equal(decoded.yes, true);
assert.equal(decoded.no, false);
assert.deepEqual(decoded.list, [1, 'two', { three: 3 }]);
assert.ok(decoded.data.equals(Buffer.from([1, 2, 3])));
assert.equal(decoded.uni, doc.uni);
// A plist with more than 255 objects needs 2-byte references
const many = { items: Array.from({ length: 300 }, (_, i) => `item ${i}`) };
assert.equal(ap.bplistDecode(ap.bplistEncode(many)).items[299], 'item 299');

// SRP: a minimal server side with the same formulas. If the client proof M1
// matches the server's, the hashing and padding agree with each other.
{
  const { N, G, sha512, toBig, toBuf, modPow } = ap;
  const user = 'Pair-Setup', pin = '3141';
  const salt = crypto.randomBytes(16);
  const x = toBig(sha512(salt, sha512(Buffer.from(`${user}:${pin}`))));
  const v = modPow(G, x, N);
  const k = toBig(sha512(toBuf(N), toBuf(G, 384)));
  const b = toBig(crypto.randomBytes(32));
  const B = (k * v + modPow(G, b, N)) % N;
  const client = ap.srpClient(user, pin, salt, toBuf(B));
  const A = toBig(client.A);
  const u = toBig(sha512(toBuf(A, 384), toBuf(B, 384)));
  const S = modPow((A * modPow(v, u, N)) % N, b, N);
  const K = sha512(toBuf(S));
  assert.ok(K.equals(client.K), 'client and server derive the same session key');
  const hN = sha512(toBuf(N)), hG = sha512(toBuf(G));
  const M1 = sha512(Buffer.from(hN.map((c, i) => c ^ hG[i])), sha512(Buffer.from(user)), salt, toBuf(A), toBuf(B), K);
  assert.ok(M1.equals(client.M1), 'client proof matches');
  assert.ok(client.checkM2(sha512(toBuf(A), M1, K)), 'server proof accepted');
  assert.ok(!client.checkM2(Buffer.alloc(64)), 'wrong server proof rejected');
  const wrong = ap.srpClient(user, '0000', salt, toBuf(B));
  assert.ok(!wrong.M1.equals(M1), 'a wrong PIN gives a different proof');
}

// HAP framing: encrypt on one side, decrypt on the other, across frame edges
{
  const k1 = crypto.randomBytes(32), k2 = crypto.randomBytes(32);
  const a = new ap.Framing(k1, k2), b = new ap.Framing(k2, k1);
  const msg = crypto.randomBytes(3000);
  const wire = a.encrypt(msg);
  assert.equal(wire.length, 3000 + 3 * 18, 'three frames, 2-byte length and 16-byte tag each');
  const got = Buffer.concat([b.decrypt(wire.subarray(0, 700)), b.decrypt(wire.subarray(700, 2000)), b.decrypt(wire.subarray(2000))]);
  assert.ok(got.equals(msg), 'frames reassemble across split reads');
  assert.throws(() => new ap.Framing(k2, k1).decrypt(Buffer.concat([wire.subarray(0, 10), Buffer.from([0xff]), wire.subarray(11)])), 'tampering is caught');
}

// HTTP and RTSP message parsing
{
  const raw = Buffer.concat([Buffer.from('RTSP/1.0 200 OK\r\nCSeq: 3\r\nContent-Length: 5\r\nContent-Type: text/plain\r\n\r\nhelloHTTP/1.1 403 Forbidden\r\n\r\n')]);
  const m1 = ap.parseMessage(raw);
  assert.equal(m1.first, 'RTSP/1.0 200 OK');
  assert.equal(m1.headers.cseq, '3');
  assert.equal(m1.body.toString(), 'hello');
  const m2 = ap.parseMessage(m1.rest);
  assert.equal(m2.first, 'HTTP/1.1 403 Forbidden');
  assert.equal(m2.rest.length, 0);
  assert.equal(ap.parseMessage(Buffer.from('HTTP/1.1 200 OK\r\nContent-Length: 10\r\n\r\nshort')), null, 'waits for the whole body');
}

console.log('airplay tests passed');
