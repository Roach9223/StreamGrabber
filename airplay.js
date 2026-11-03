'use strict';
// AirPlay sender. Finds Apple TVs on the LAN, pairs with one (HomeKit-style
// pairing, PIN shown on the TV), and tells it to play a URL. Everything the
// TV fetches comes from the app's relay on the LAN address.
//
// The wire protocol follows pyatv (MIT): pair-setup is SRP-6a over the 3072-bit
// group with SHA-512, pair-verify is X25519 plus Ed25519, and from then on the
// control connection is ChaCha20-Poly1305 in 1024-byte frames. Playback uses
// the AirPlay 2 sequence: SETUP, an event channel, RECORD, POST /play, /rate.
// Node's own crypto covers all of it, so there are no dependencies.

const crypto = require('node:crypto');
const net = require('node:net');
const dgram = require('node:dgram');
const os = require('node:os');

// ---------------------------------------------------------------------------
// TLV8. Values longer than 255 bytes repeat the tag.

const T = { Method: 0x00, Identifier: 0x01, Salt: 0x02, PublicKey: 0x03, Proof: 0x04, EncryptedData: 0x05, SeqNo: 0x06, Error: 0x07, BackOff: 0x08, Signature: 0x0a };

function writeTlv(items) {
  const out = [];
  for (const [tag, value] of items) {
    const v = Buffer.isBuffer(value) ? value : Buffer.from(value);
    if (v.length === 0) out.push(Buffer.from([tag, 0]));
    for (let pos = 0; pos < v.length; pos += 255) {
      const chunk = v.subarray(pos, pos + 255);
      out.push(Buffer.from([tag, chunk.length]), chunk);
    }
  }
  return Buffer.concat(out);
}

function readTlv(buf) {
  const out = {};
  for (let pos = 0; pos + 2 <= buf.length;) {
    const tag = buf[pos], len = buf[pos + 1];
    const value = buf.subarray(pos + 2, pos + 2 + len);
    out[tag] = out[tag] ? Buffer.concat([out[tag], value]) : Buffer.from(value);
    pos += 2 + len;
  }
  return out;
}

const TLV_ERRORS = { 1: 'unknown', 2: 'authentication failed (wrong PIN?)', 3: 'back off', 4: 'too many pairings on the device', 5: 'too many tries', 6: 'unavailable', 7: 'busy' };
function tlvError(tlv, step) {
  if (!tlv[T.Error]) return null;
  const code = tlv[T.Error][0];
  return new Error(`${step}: ${TLV_ERRORS[code] || `error ${code}`}`);
}

// ---------------------------------------------------------------------------
// SRP-6a, RFC 5054 3072-bit group, SHA-512. Client side only.

const N = BigInt('0x' + (
  'FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DD' +
  'EF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED' +
  'EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F' +
  '83655D23DCA3AD961C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3B' +
  'E39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF6955817183995497CEA956AE515D2261898FA0510' +
  '15728E5A8AAAC42DAD33170D04507A33A85521ABDF1CBA64ECFB850458DBEF0A8AEA71575D060C7DB3970F85A6E1E4C7' +
  'ABF5AE8CDB0933D71E8C94E04A25619DCEE3D2261AD2EE6BF12FFA06D98A0864D87602733EC86A64521F2B18177B200C' +
  'BBE117577A615D6C770988C0BAD946E208E24FA074E5AB3143DB5BFCE0FD108E4B82D120A93AD2CAFFFFFFFFFFFFFFFF'));
const G = 5n;
const N_BYTES = 384;

function toBig(buf) { return buf.length ? BigInt('0x' + buf.toString('hex')) : 0n; }
function toBuf(n, len) {
  let h = n.toString(16);
  if (h.length % 2) h = '0' + h;
  const b = Buffer.from(h, 'hex');
  return len ? Buffer.concat([Buffer.alloc(len - b.length), b]) : b;
}
function modPow(base, exp, mod) {
  let r = 1n;
  base %= mod;
  while (exp > 0n) {
    if (exp & 1n) r = (r * base) % mod;
    exp >>= 1n;
    base = (base * base) % mod;
  }
  return r;
}
function sha512(...parts) {
  const h = crypto.createHash('sha512');
  for (const p of parts) h.update(p);
  return h.digest();
}

// Returns the client public key A, the proof M1, the session key K, and a
// check for the server's proof M2.
function srpClient(username, password, salt, serverPub) {
  const B = toBig(serverPub);
  if (B % N === 0n) throw new Error('pair-setup: bad server public key');
  let a, A;
  do { a = toBig(crypto.randomBytes(32)); A = modPow(G, a, N); } while (A === 0n);
  const k = toBig(sha512(toBuf(N), toBuf(G, N_BYTES)));
  const u = toBig(sha512(toBuf(A, N_BYTES), toBuf(B, N_BYTES)));
  if (u === 0n) throw new Error('pair-setup: bad SRP parameters');
  const x = toBig(sha512(salt, sha512(Buffer.from(`${username}:${password}`))));
  let base = (B - (k * modPow(G, x, N)) % N) % N;
  if (base < 0n) base += N;
  const S = modPow(base, a + u * x, N);
  const K = sha512(toBuf(S));
  const hN = sha512(toBuf(N)), hG = sha512(toBuf(G));
  const xor = Buffer.from(hN.map((b, i) => b ^ hG[i]));
  const M1 = sha512(xor, sha512(Buffer.from(username)), salt, toBuf(A), toBuf(B), K);
  const M2 = sha512(toBuf(A), M1, K);
  return { A: toBuf(A), M1, K, checkM2: (proof) => Buffer.isBuffer(proof) && proof.equals(M2) };
}

// ---------------------------------------------------------------------------
// HKDF, ChaCha20-Poly1305, Ed25519, X25519

function hkdf(salt, info, ikm) {
  return Buffer.from(crypto.hkdfSync('sha512', ikm, Buffer.from(salt), Buffer.from(info), 32));
}
function nonceFor(label) { return Buffer.concat([Buffer.alloc(12 - label.length), Buffer.from(label)]); }
function counterNonce(count) { const n = Buffer.alloc(12); n.writeBigUInt64LE(BigInt(count), 4); return n; }

function seal(key, nonce, data, aad) {
  const c = crypto.createCipheriv('chacha20-poly1305', key, nonce, { authTagLength: 16 });
  if (aad) c.setAAD(aad, { plaintextLength: data.length });
  return Buffer.concat([c.update(data), c.final(), c.getAuthTag()]);
}
function open(key, nonce, data, aad) {
  const d = crypto.createDecipheriv('chacha20-poly1305', key, nonce, { authTagLength: 16 });
  const body = data.subarray(0, data.length - 16);
  if (aad) d.setAAD(aad, { plaintextLength: body.length });
  d.setAuthTag(data.subarray(data.length - 16));
  return Buffer.concat([d.update(body), d.final()]);
}

const ED_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
function edPrivate(seed) { return crypto.createPrivateKey({ key: Buffer.concat([ED_PKCS8_PREFIX, seed]), format: 'der', type: 'pkcs8' }); }
function edPublicRaw(priv) { return Buffer.from(priv.export({ format: 'jwk' }).x, 'base64url'); }
function edPublic(raw) { return crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') }, format: 'jwk' }); }
function edSign(seed, data) { return crypto.sign(null, data, edPrivate(seed)); }
function edVerify(pubRaw, data, sig) { try { return crypto.verify(null, data, edPublic(pubRaw), sig); } catch { return false; } }

function x25519Pair() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('x25519');
  return { privateKey, publicRaw: Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url') };
}
function x25519Shared(privateKey, peerRaw) {
  const publicKey = crypto.createPublicKey({ key: { kty: 'OKP', crv: 'X25519', x: peerRaw.toString('base64url') }, format: 'jwk' });
  return crypto.diffieHellman({ privateKey, publicKey });
}

// ---------------------------------------------------------------------------
// Binary plist, just the types the AirPlay messages use.

class Real { constructor(v) { this.v = v; } }

function bplistEncode(root) {
  const table = [];
  function intBytes(n) {
    if (n < 0) { const b = Buffer.alloc(9); b[0] = 0x13; b.writeBigInt64BE(BigInt(n), 1); return b; }
    if (n < 0x100) return Buffer.from([0x10, n]);
    if (n < 0x10000) { const b = Buffer.alloc(3); b[0] = 0x11; b.writeUInt16BE(n, 1); return b; }
    if (n < 0x100000000) { const b = Buffer.alloc(5); b[0] = 0x12; b.writeUInt32BE(n, 1); return b; }
    const b = Buffer.alloc(9); b[0] = 0x13; b.writeBigUInt64BE(BigInt(n), 1); return b;
  }
  function head(marker, len) { return len < 15 ? Buffer.from([marker | len]) : Buffer.concat([Buffer.from([marker | 0xf]), intBytes(len)]); }
  function add(o) {
    const idx = table.length;
    const entry = { head: null, refs: [] };
    table.push(entry);
    if (o === true || o === false) entry.head = Buffer.from([o ? 0x09 : 0x08]);
    else if (o instanceof Real) { entry.head = Buffer.alloc(9); entry.head[0] = 0x23; entry.head.writeDoubleBE(o.v, 1); }
    else if (typeof o === 'number') entry.head = intBytes(o);
    else if (typeof o === 'string') {
      if (/^[\x00-\x7f]*$/.test(o)) entry.head = Buffer.concat([head(0x50, o.length), Buffer.from(o, 'latin1')]);
      else { const u = Buffer.from(o, 'utf16le').swap16(); entry.head = Buffer.concat([head(0x60, u.length / 2), u]); }
    } else if (Buffer.isBuffer(o)) entry.head = Buffer.concat([head(0x40, o.length), o]);
    else if (Array.isArray(o)) { entry.refs = o.map(add); entry.head = head(0xa0, o.length); }
    else if (o && typeof o === 'object') {
      const keys = Object.keys(o);
      const keyRefs = keys.map(add);
      const valRefs = keys.map((k) => add(o[k]));
      entry.refs = [...keyRefs, ...valRefs];
      entry.head = head(0xd0, keys.length);
    } else throw new Error(`bplist: cannot encode ${typeof o}`);
    return idx;
  }
  add(root);
  const refSize = table.length < 0x100 ? 1 : 2;
  const parts = [Buffer.from('bplist00')];
  const offsets = [];
  let pos = 8;
  for (const e of table) {
    offsets.push(pos);
    const refs = Buffer.alloc(e.refs.length * refSize);
    e.refs.forEach((r, i) => (refSize === 1 ? refs.writeUInt8(r, i) : refs.writeUInt16BE(r, i * 2)));
    parts.push(e.head, refs);
    pos += e.head.length + refs.length;
  }
  const offSize = pos < 0x100 ? 1 : pos < 0x10000 ? 2 : 4;
  const offTable = Buffer.alloc(offsets.length * offSize);
  offsets.forEach((o, i) => (offSize === 1 ? offTable.writeUInt8(o, i) : offSize === 2 ? offTable.writeUInt16BE(o, i * 2) : offTable.writeUInt32BE(o, i * 4)));
  const trailer = Buffer.alloc(32);
  trailer[6] = offSize; trailer[7] = refSize;
  trailer.writeBigUInt64BE(BigInt(table.length), 8);
  trailer.writeBigUInt64BE(0n, 16);
  trailer.writeBigUInt64BE(BigInt(pos), 24);
  return Buffer.concat([...parts, offTable, trailer]);
}

function bplistDecode(buf) {
  if (buf.length < 40 || buf.subarray(0, 6).toString('latin1') !== 'bplist') return null;
  const trailer = buf.subarray(buf.length - 32);
  const offSize = trailer[6], refSize = trailer[7];
  const count = Number(trailer.readBigUInt64BE(8));
  const top = Number(trailer.readBigUInt64BE(16));
  const tableOff = Number(trailer.readBigUInt64BE(24));
  const offsets = [];
  for (let i = 0; i < count; i++) offsets.push(buf.readUIntBE(tableOff + i * offSize, offSize));
  function readInt(pos) {
    const size = 1 << (buf[pos] & 0xf);
    let v = size <= 6 ? buf.readUIntBE(pos + 1, size) : Number(buf.readBigInt64BE(pos + 1 + size - 8));
    return { v, end: pos + 1 + size };
  }
  function readLen(pos, info) {
    if (info !== 0xf) return { len: info, end: pos + 1 };
    const { v, end } = readInt(pos + 1);
    return { len: v, end };
  }
  function obj(idx, depth = 0) {
    if (depth > 32 || idx >= offsets.length) return null;
    const pos = offsets[idx];
    const marker = buf[pos], type = marker >> 4, info = marker & 0xf;
    switch (type) {
      case 0x0: return info === 0x8 ? false : info === 0x9 ? true : null;
      case 0x1: return readInt(pos).v;
      case 0x2: return info === 2 ? buf.readFloatBE(pos + 1) : buf.readDoubleBE(pos + 1);
      case 0x3: return new Date((buf.readDoubleBE(pos + 1) + 978307200) * 1000);
      case 0x4: { const { len, end } = readLen(pos, info); return Buffer.from(buf.subarray(end, end + len)); }
      case 0x5: { const { len, end } = readLen(pos, info); return buf.subarray(end, end + len).toString('latin1'); }
      case 0x6: { const { len, end } = readLen(pos, info); return Buffer.from(buf.subarray(end, end + len * 2)).swap16().toString('utf16le'); }
      case 0x8: return buf.readUIntBE(pos + 1, info + 1);
      case 0xa: case 0xc: {
        const { len, end } = readLen(pos, info);
        const out = [];
        for (let i = 0; i < len; i++) out.push(obj(buf.readUIntBE(end + i * refSize, refSize), depth + 1));
        return out;
      }
      case 0xd: {
        const { len, end } = readLen(pos, info);
        const out = {};
        for (let i = 0; i < len; i++) {
          const k = obj(buf.readUIntBE(end + i * refSize, refSize), depth + 1);
          out[String(k)] = obj(buf.readUIntBE(end + (len + i) * refSize, refSize), depth + 1);
        }
        return out;
      }
      default: return null;
    }
  }
  return obj(top);
}

// ---------------------------------------------------------------------------
// HAP framing: once a session is verified, every byte on the socket is
// ChaCha20-Poly1305 in frames of up to 1024 bytes, 2-byte little-endian length
// in front (also the AAD), 16-byte tag behind, nonce = 8-byte LE counter.

class Framing {
  constructor(outKey, inKey) { this.outKey = outKey; this.inKey = inKey; this.outCount = 0; this.inCount = 0; this.pending = Buffer.alloc(0); }
  encrypt(data) {
    const out = [];
    for (let pos = 0; pos < data.length; pos += 1024) {
      const frame = data.subarray(pos, pos + 1024);
      const len = Buffer.alloc(2); len.writeUInt16LE(frame.length);
      out.push(len, seal(this.outKey, counterNonce(this.outCount++), frame, len));
    }
    return Buffer.concat(out);
  }
  decrypt(data) {
    this.pending = Buffer.concat([this.pending, data]);
    const out = [];
    while (this.pending.length >= 2) {
      const len = this.pending.readUInt16LE(0);
      if (this.pending.length < 2 + len + 16) break;
      out.push(open(this.inKey, counterNonce(this.inCount++), this.pending.subarray(2, 2 + len + 16), this.pending.subarray(0, 2)));
      this.pending = this.pending.subarray(2 + len + 16);
    }
    return Buffer.concat(out);
  }
}

// Splits one HTTP or RTSP message off the front of a buffer.
function parseMessage(buf) {
  const sep = buf.indexOf('\r\n\r\n');
  if (sep < 0) return null;
  const lines = buf.subarray(0, sep).toString('latin1').split('\r\n');
  const headers = {};
  for (const line of lines.slice(1)) {
    const i = line.indexOf(':');
    if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  const length = parseInt(headers['content-length'] || '0', 10) || 0;
  if (buf.length < sep + 4 + length) return null;
  return { first: lines[0], headers, body: Buffer.from(buf.subarray(sep + 4, sep + 4 + length)), rest: buf.subarray(sep + 4 + length) };
}

function formatMessage(first, headers, body) {
  let msg = first;
  for (const [k, v] of Object.entries(headers)) if (v !== undefined && v !== null) msg += `\r\n${k}: ${v}`;
  if (body && body.length) msg += `\r\nContent-Length: ${body.length}`;
  msg += '\r\n\r\n';
  return body && body.length ? Buffer.concat([Buffer.from(msg, 'latin1'), body]) : Buffer.from(msg, 'latin1');
}

// One TCP connection to the receiver. Requests go out one at a time and
// responses come back in order, HTTP/1.1 and RTSP/1.0 on the same socket.
class Connection {
  constructor(host, port) { this.host = host; this.port = port; this.socket = null; this.framing = null; this.buffer = Buffer.alloc(0); this.queue = []; this.closed = false; this.onClose = null; }
  connect() {
    return new Promise((ok, fail) => {
      const s = net.connect({ host: this.host, port: this.port });
      s.setNoDelay(true);
      s.once('connect', () => { this.socket = s; ok(); });
      s.once('error', (e) => { if (!this.socket) fail(e); else this.close(e); });
      s.on('data', (d) => this.onData(d));
      s.once('close', () => this.close(new Error('the TV closed the connection')));
    });
  }
  get localAddress() { return this.socket.localAddress; }
  encrypt(outKey, inKey) { this.framing = new Framing(outKey, inKey); }
  onData(data) {
    if (this.framing) {
      try { data = this.framing.decrypt(data); } catch (e) { return this.close(new Error(`decrypt failed: ${e.message}`)); }
    }
    this.buffer = Buffer.concat([this.buffer, data]);
    for (;;) {
      const m = parseMessage(this.buffer);
      if (!m) return;
      this.buffer = m.rest;
      if (this.onMessage) this.onMessage(m);
      const req = this.queue.shift();
      if (!req) continue;
      clearTimeout(req.timer);
      const match = /^\S+\s+(\d{3})\s*(.*)$/.exec(m.first);
      req.ok({ code: match ? parseInt(match[1], 10) : 0, reason: match ? match[2] : m.first, headers: m.headers, body: m.body });
    }
  }
  request(method, uri, { protocol = 'HTTP/1.1', headers = {}, body = null, timeout = 10000 } = {}) {
    if (this.closed) return Promise.reject(this.closed);
    return new Promise((ok, fail) => {
      const timer = setTimeout(() => { const i = this.queue.findIndex((q) => q.ok === ok); if (i >= 0) this.queue.splice(i, 1); fail(new Error(`no answer to ${method} ${uri} in ${timeout / 1000}s`)); }, timeout);
      this.queue.push({ ok, fail, timer });
      let out = formatMessage(`${method} ${uri} ${protocol}`, headers, body);
      if (this.framing) out = this.framing.encrypt(out);
      this.socket.write(out);
    });
  }
  close(err) {
    if (this.closed) return;
    this.closed = err || new Error('connection closed');
    for (const q of this.queue.splice(0)) { clearTimeout(q.timer); q.fail(this.closed); }
    try { this.socket && this.socket.destroy(); } catch {}
    if (this.onClose) this.onClose(err);
  }
}

// ---------------------------------------------------------------------------
// Pairing

const PAIR_HEADERS = { 'User-Agent': 'AirPlay/320.20', Connection: 'keep-alive', 'X-Apple-HKP': 3, 'Content-Type': 'application/octet-stream' };

async function pairPost(conn, path, tlv, step) {
  const r = await conn.request('POST', path, { headers: PAIR_HEADERS, body: tlv ? writeTlv(tlv) : null, timeout: 20000 });
  if (r.code !== 200) throw new Error(`${step}: the TV answered ${r.code} ${r.reason}`.trim());
  const data = readTlv(r.body);
  const err = tlvError(data, step);
  if (err) throw err;
  return data;
}

// Puts the PIN on the TV screen. Keep the returned session and finish it
// with the PIN within a minute or two; the TV times it out.
async function pairStart(host, port) {
  const conn = new Connection(host, port);
  await conn.connect();
  await conn.request('POST', '/pair-pin-start', { headers: PAIR_HEADERS });
  const m2 = await pairPost(conn, '/pair-setup', [[T.Method, Buffer.from([0])], [T.SeqNo, Buffer.from([1])]], 'pair-setup');
  if (!m2[T.Salt] || !m2[T.PublicKey]) throw new Error('pair-setup: the TV did not send SRP parameters');
  return { conn, salt: m2[T.Salt], serverPub: m2[T.PublicKey], host, port };
}

async function pairFinish(session, pin) {
  const { conn, salt, serverPub } = session;
  try {
    const srp = srpClient('Pair-Setup', String(pin).padStart(4, '0'), salt, serverPub);
    const m4 = await pairPost(conn, '/pair-setup', [[T.SeqNo, Buffer.from([3])], [T.PublicKey, srp.A], [T.Proof, srp.M1]], 'pair-setup');
    if (!srp.checkM2(m4[T.Proof])) throw new Error('pair-setup: the TV proof did not match');

    const signKey = hkdf('Pair-Setup-Controller-Sign-Salt', 'Pair-Setup-Controller-Sign-Info', srp.K);
    const sessionKey = hkdf('Pair-Setup-Encrypt-Salt', 'Pair-Setup-Encrypt-Info', srp.K);
    const clientId = Buffer.from(crypto.randomUUID());
    const ltsk = crypto.randomBytes(32);
    const ourLtpk = edPublicRaw(edPrivate(ltsk));
    const sig = edSign(ltsk, Buffer.concat([signKey, clientId, ourLtpk]));
    const inner = writeTlv([[T.Identifier, clientId], [T.PublicKey, ourLtpk], [T.Signature, sig]]);
    const m6 = await pairPost(conn, '/pair-setup', [[T.SeqNo, Buffer.from([5])], [T.EncryptedData, seal(sessionKey, nonceFor('PS-Msg05'), inner)]], 'pair-setup');

    let plain;
    try { plain = open(sessionKey, nonceFor('PS-Msg06'), m6[T.EncryptedData]); } catch { throw new Error('pair-setup: could not decrypt the TV reply'); }
    const dev = readTlv(plain);
    if (!dev[T.Identifier] || !dev[T.PublicKey]) throw new Error('pair-setup: the TV reply was incomplete');
    return { ltpk: dev[T.PublicKey].toString('hex'), ltsk: ltsk.toString('hex'), atvId: dev[T.Identifier].toString('hex'), clientId: clientId.toString('hex') };
  } finally {
    conn.close();
  }
}

// Proves we hold the pairing and switches the connection to encrypted frames.
// Returns the shared secret the channel keys derive from.
async function verify(conn, creds) {
  const ltpk = Buffer.from(creds.ltpk, 'hex'), ltsk = Buffer.from(creds.ltsk, 'hex');
  const atvId = Buffer.from(creds.atvId, 'hex'), clientId = Buffer.from(creds.clientId, 'hex');
  const ours = x25519Pair();
  const m2 = await pairPost(conn, '/pair-verify', [[T.SeqNo, Buffer.from([1])], [T.PublicKey, ours.publicRaw]], 'pair-verify');
  const theirPub = m2[T.PublicKey];
  if (!theirPub || !m2[T.EncryptedData]) throw new Error('pair-verify: the TV reply was incomplete');
  const shared = x25519Shared(ours.privateKey, theirPub);
  const key = hkdf('Pair-Verify-Encrypt-Salt', 'Pair-Verify-Encrypt-Info', shared);
  let inner;
  try { inner = readTlv(open(key, nonceFor('PV-Msg02'), m2[T.EncryptedData])); } catch { throw new Error('pair-verify: could not decrypt the TV reply'); }
  if (!inner[T.Identifier] || !inner[T.Identifier].equals(atvId)) throw new Error('pair-verify: this is not the TV that was paired');
  if (!edVerify(ltpk, Buffer.concat([theirPub, inner[T.Identifier], ours.publicRaw]), inner[T.Signature] || Buffer.alloc(0))) throw new Error('pair-verify: the TV signature is wrong');
  const sig = edSign(ltsk, Buffer.concat([ours.publicRaw, clientId, theirPub]));
  const reply = writeTlv([[T.Identifier, clientId], [T.Signature, sig]]);
  await pairPost(conn, '/pair-verify', [[T.SeqNo, Buffer.from([3])], [T.EncryptedData, seal(key, nonceFor('PV-Msg03'), reply)]], 'pair-verify');
  conn.encrypt(hkdf('Control-Salt', 'Control-Write-Encryption-Key', shared), hkdf('Control-Salt', 'Control-Read-Encryption-Key', shared));
  return shared;
}

// ---------------------------------------------------------------------------
// Playback

// Answers the receiver's NTP-style timing requests. It never needs to be
// accurate for URL playback, it only has to answer.
function timingServer(localAddress, log) {
  return new Promise((ok, fail) => {
    const sock = dgram.createSocket('udp4');
    sock.on('error', fail);
    sock.on('message', (msg, rinfo) => {
      if (!sock.seen) { sock.seen = true; if (log) log(`timing request from ${rinfo.address}:${rinfo.port}, ${msg.length} bytes`); }
      if (msg.length < 32) return;
      const now = Date.now();
      const sec = Math.floor(now / 1000) + 0x83aa7e80;
      const frac = Math.floor(((now % 1000) / 1000) * 0x100000000);
      const out = Buffer.alloc(32);
      out[0] = msg[0]; out[1] = 0xd3;
      out.writeUInt16BE(7, 2);
      msg.copy(out, 8, 24, 32);
      out.writeUInt32BE(sec >>> 0, 16); out.writeUInt32BE(frac >>> 0, 20);
      out.writeUInt32BE(sec >>> 0, 24); out.writeUInt32BE(frac >>> 0, 28);
      sock.send(out, rinfo.port, rinfo.address);
    });
    sock.bind(0, localAddress, () => ok({ port: sock.address().port, close: () => { try { sock.close(); } catch {} } }));
  });
}

// The receiver opens a second, encrypted channel for events and expects a
// 200 to everything it sends there.
function eventChannel(host, port, shared, log, onEvent) {
  return new Promise((ok, fail) => {
    // Named from the TV's side: it writes with the Write key, so we read with it.
    const framing = new Framing(hkdf('Events-Salt', 'Events-Read-Encryption-Key', shared), hkdf('Events-Salt', 'Events-Write-Encryption-Key', shared));
    let buffer = Buffer.alloc(0);
    const s = net.connect({ host, port });
    s.once('connect', () => ok({ close: () => { try { s.destroy(); } catch {} } }));
    s.once('error', (e) => fail(e));
    s.on('data', (d) => {
      try { buffer = Buffer.concat([buffer, framing.decrypt(d)]); } catch (e) { if (log) log(`event channel: could not decrypt ${d.length} bytes (${e.message})`); return; }
      for (;;) {
        const m = parseMessage(buffer);
        if (!m) return;
        buffer = m.rest;
        if (onEvent) { try { onEvent(m.body); } catch (e) { if (log) log(`event channel: bad message (${e.message})`); } }
        const proto = (m.first.split(' ')[2] || 'HTTP/1.1');
        const headers = { 'Content-Length': 0, 'Audio-Latency': 0 };
        if (m.headers.server) headers.Server = m.headers.server;
        if (m.headers.cseq) headers.CSeq = m.headers.cseq;
        let msg = `${proto} 200 OK`;
        for (const [k, v] of Object.entries(headers)) msg += `\r\n${k}: ${v}`;
        try { s.write(framing.encrypt(Buffer.from(msg + '\r\n\r\n', 'latin1'))); } catch {}
      }
    });
  });
}

const SENDER = { name: 'StreamGrabber', model: 'iPhone14,3', mac: 'AA:BB:CC:DD:EE:FF', osBuildVersion: '20G1116', osVersion: '16.5', sourceVersion: '690.7.1' };

// Plays `url` on the receiver. Resolves to a handle once the TV has taken the
// request; `handle.done` settles when playback ends or the connection drops.
async function play({ host, port, creds, url, log = () => {} }) {
  const conn = new Connection(host, port);
  await conn.connect();
  const shared = await verify(conn, creds);
  log('paired and verified');
  conn.onMessage = (m) => { if (!/ 200 /.test(m.first)) log(`control <- ${m.first} (${m.body.length} bytes)`); };

  const cleanup = [];
  const stopAll = () => { for (const f of cleanup.splice(0)) { try { f(); } catch {} } conn.close(); };
  // What the TV pushes on the event channel: playback state by name, errors,
  // and answers to our playbackInfo requests keyed by messageID.
  const events = { name: '', error: '', waiting: new Map() };
  const describe = (err) => `the TV reported error ${(err || {}).code || ''} ${(err || {}).domain || ''}`.replace(/\s+/g, ' ').trim();
  const onEvent = (body) => {
    if (!body.length) return;
    const outer = bplistDecode(body) || {};
    const data = outer.params && outer.params.data;
    if (!Buffer.isBuffer(data)) return; // updateInfo and the like carry nothing nested
    const ev = bplistDecode(data) || {};
    if (ev.kind === 'response' && typeof ev.messageID === 'number') { const w = events.waiting.get(ev.messageID); if (w) w(ev.info || {}); }
    else if (ev.type === 'error') events.error = describe(ev.error);
    else if (ev.type === 'playbackState' && typeof ev.name === 'string') { events.name = ev.name; log(`playback ${ev.name}`); }
  };
  let command = null;
  try {
    const timing = await timingServer(conn.localAddress, log);
    cleanup.push(timing.close);

    const sessionId = crypto.randomInt(0, 2 ** 31);
    const dacpId = crypto.randomBytes(8).toString('hex').toUpperCase();
    const activeRemote = crypto.randomInt(0, 2 ** 31);
    let cseq = 0;
    const rtsp = (method, uri, body) => conn.request(method, uri || `rtsp://${conn.localAddress}/${sessionId}`, {
      protocol: 'RTSP/1.0',
      headers: { CSeq: cseq++, 'DACP-ID': dacpId, 'Active-Remote': activeRemote, 'Client-Instance': dacpId, 'User-Agent': 'AirPlay/550.10', ...(body ? { 'Content-Type': 'application/x-apple-binary-plist' } : {}) },
      body: body ? bplistEncode(body) : null,
    });
    const expect = (r, step) => { if (r.code !== 200) throw new Error(`${step}: the TV answered ${r.code} ${r.reason}`.trim()); return r; };

    const setup = expect(await rtsp('SETUP', null, {
      deviceID: SENDER.mac, sessionUUID: crypto.randomUUID().toUpperCase(), timingPort: timing.port, timingProtocol: 'NTP',
      isMultiSelectAirPlay: true, groupContainsGroupLeader: false, macAddress: SENDER.mac, model: SENDER.model, name: SENDER.name,
      osBuildVersion: '20F66', osName: 'iPhone OS', osVersion: SENDER.osVersion, senderSupportsRelay: false, sourceVersion: SENDER.sourceVersion, statsCollectionEnabled: false,
    }), 'SETUP');
    const info = bplistDecode(setup.body) || {};
    log(`setup ok, event port ${info.eventPort}`);

    if (info.eventPort) {
      let channel = null;
      for (let i = 0; i < 5 && !channel; i++) {
        try { channel = await eventChannel(host, info.eventPort, shared, log, onEvent); } catch (e) { if (i === 4) throw e; await new Promise((r) => setTimeout(r, 1000)); }
      }
      cleanup.push(channel.close);
    }

    const feedback = setInterval(() => { rtsp('POST', '/feedback').catch(() => {}); }, 2000);
    cleanup.push(() => clearInterval(feedback));
    expect(await rtsp('RECORD'), 'RECORD');

    // tvOS 18 and later take the old POST /play with a 200 and never load
    // anything. Playback now goes through a remote-control stream: queue the
    // URL as an item, then set the rate. The TV pushes state on the event channel.
    const stream = bplistDecode(expect(await rtsp('SETUP', null, {
      streams: [{ type: 130, controlType: 1, channelID: crypto.randomUUID().toUpperCase(), clientUUID: crypto.randomUUID().toUpperCase(), clientTypeUUID: 'A6B27562-B43A-4F2D-B75F-82391E250194' }],
    }), 'SETUP stream').body) || {};
    const streamId = stream.streams && stream.streams[0] && stream.streams[0].streamID;
    if (streamId === undefined) throw new Error('the TV gave no remote-control stream id');
    const sessionUuid = crypto.randomUUID().toUpperCase();
    command = (data, step) => conn.request('POST', '/command', {
      headers: { CSeq: cseq++, 'DACP-ID': dacpId, 'Active-Remote': activeRemote, 'Client-Instance': dacpId, 'User-Agent': 'AirPlay/550.10', 'Content-Type': 'application/x-apple-binary-plist', 'X-Apple-ProtocolVersion': '1', 'X-Apple-Session-ID': sessionUuid, 'X-Apple-StreamID': String(streamId) },
      body: bplistEncode({ params: { data: bplistEncode(data) } }),
    }).then((r) => expect(r, step || data.type));
    await command({ type: 'insertPlayQueueItem', item: { uuid: crypto.randomUUID().toUpperCase(), mediaType: 'file', 'Content-Location': url } }, 'queue the stream');
    await command({ type: 'setProperty', property: 'actionAtItemEnd', value: 1 });
    await command({ type: 'setRate', rate: new Real(1) });
    log('stream queued');
  } catch (e) {
    stopAll();
    throw e;
  }

  // Watch playback until it ends: state pushes from the TV, plus a
  // playbackInfo request every 2 s for rate and position. A TV that has
  // sat idle for a while sometimes loads the stream and then holds it at
  // rate 0, spinner on screen, until it is told to play again; so until
  // the first frame plays, ready-but-paused gets another play command.
  const handle = { status: {}, stop: null, done: null };
  handle.done = new Promise((resolve) => {
    let started = false;
    let quiet = 0;
    let nudges = 0;
    let msgId = 0;
    let busy = false;
    const finish = (why) => { clearInterval(poll); conn.onClose = null; stopAll(); resolve(why); };
    conn.onClose = () => finish('the TV closed the connection');
    const poll = setInterval(async () => {
      if (events.error) return finish(events.error);
      if (events.name === 'playing') started = true;
      if (events.name === 'stopped') return finish(started ? 'playback ended' : 'the TV stopped before playing');
      if (!started && ++quiet > 30) return finish('the TV never started playing');
      if (busy) return;
      busy = true;
      const id = ++msgId;
      const info = await new Promise((ok) => {
        events.waiting.set(id, ok);
        setTimeout(() => ok(null), 4000);
        command({ type: 'playbackInfo', kind: 'request', messageID: id }).catch(() => ok(null));
      });
      events.waiting.delete(id);
      busy = false;
      if (!info) return;
      if (info.error) return finish(describe(info.error));
      if (info.rate > 0 || info.playbackState === 'playing') started = true;
      else if (!started && info.readyToPlay) {
        if (++nudges > 5) return finish('the TV loaded the stream but would not play it');
        log('the TV loaded the stream but sits paused, sending play again');
        command({ type: 'setRate', rate: new Real(1) }, 'play again').catch(() => {});
      }
      const secs = (t) => (t && t.timescale > 0 && (t.flags & 1) ? t.value / t.timescale : undefined);
      handle.status = { rate: info.rate, position: secs(info.position), duration: secs(info.duration), ready: info.readyToPlay, playing: info.playbackState === 'playing' };
      const brief = JSON.stringify(handle.status);
      if (brief !== handle.lastBrief) { handle.lastBrief = brief; log(`playback-info ${brief}`); }
    }, 2000);
    // Closing the session is what stops playback on the TV.
    handle.stop = () => finish('stopped');
  });
  return handle;
}

// ---------------------------------------------------------------------------
// Discovery: one mDNS query for _airplay._tcp on every IPv4 interface.

function encodeName(name) { return Buffer.concat([...name.split('.').filter(Boolean).map((p) => Buffer.concat([Buffer.from([p.length]), Buffer.from(p)])), Buffer.from([0])]); }
function readName(buf, off) {
  const labels = [];
  let end = -1;
  for (let guard = 0; guard < 64 && off < buf.length; guard++) {
    const len = buf[off];
    if (len === 0) { off++; break; }
    if ((len & 0xc0) === 0xc0) { if (end < 0) end = off + 2; off = ((len & 0x3f) << 8) | buf[off + 1]; continue; }
    labels.push(buf.subarray(off + 1, off + 1 + len).toString('utf8'));
    off += 1 + len;
  }
  return { name: labels.join('.'), end: end < 0 ? off : end };
}
function parseRecords(buf) {
  const out = [];
  try {
    const counts = [4, 6, 8, 10].map((o) => buf.readUInt16BE(o));
    let off = 12;
    for (let i = 0; i < counts[0]; i++) off = readName(buf, off).end + 4;
    for (let i = 0; i < counts[1] + counts[2] + counts[3]; i++) {
      const { name, end } = readName(buf, off); off = end;
      const type = buf.readUInt16BE(off), len = buf.readUInt16BE(off + 8); off += 10;
      const data = buf.subarray(off, off + len);
      if (type === 12) out.push({ type: 'PTR', name, value: readName(buf, off).name });
      else if (type === 1) out.push({ type: 'A', name, value: Array.from(data).join('.') });
      else if (type === 33) out.push({ type: 'SRV', name, port: data.readUInt16BE(4), target: readName(buf, off + 6).name });
      else if (type === 16) { const txt = {}; for (let p = 0; p < data.length;) { const l = data[p]; const kv = data.subarray(p + 1, p + 1 + l).toString(); const eq = kv.indexOf('='); if (eq > 0) txt[kv.slice(0, eq).toLowerCase()] = kv.slice(eq + 1); p += 1 + l; } out.push({ type: 'TXT', name, txt }); }
      off += len;
    }
  } catch {}
  return out;
}

function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')).map((i) => i.address);
}

// One socket per LAN address, each bound to its own IP. A single wildcard
// socket that joins the group on every adapter (VirtualBox, WSL, the real NIC)
// gets no answers at all on Windows; bound per address it answers every time.
function discover(timeoutMs = 2500) {
  return new Promise((resolve) => {
    const records = [];
    const socks = [];
    const q = Buffer.concat([Buffer.from([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]), encodeName('_airplay._tcp.local'), Buffer.from([0, 12, 0, 1])]);
    const finish = () => {
      for (const s of socks.splice(0)) { try { s.close(); } catch {} }
      const byName = new Map();
      for (const r of records) {
        if (!/\._airplay\._tcp\.local$/i.test(r.name)) continue;
        const d = byName.get(r.name) || { name: r.name.replace(/\._airplay\._tcp\.local$/i, '').replace(/\\(\d{3})/g, (_, c) => String.fromCharCode(parseInt(c, 10))), txt: {}, from: r.from };
        if (r.type === 'SRV') { d.port = r.port; d.target = r.target; }
        if (r.type === 'TXT') Object.assign(d.txt, r.txt);
        byName.set(r.name, d);
      }
      const addrs = new Map(records.filter((r) => r.type === 'A').map((r) => [r.name.toLowerCase(), r.value]));
      const devices = [];
      for (const d of byName.values()) {
        if (!d.port) continue;
        const host = (d.target && addrs.get(d.target.toLowerCase())) || d.from;
        devices.push({ id: d.txt.deviceid || d.txt.pi || d.name, name: d.name, host, port: d.port, model: d.txt.model || '', features: d.txt.features || '', flags: d.txt.flags || '', acl: d.txt.acl === '1' });
      }
      devices.sort((a, b) => a.name.localeCompare(b.name));
      resolve(devices);
    };
    for (const addr of lanAddresses()) {
      try {
        const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
        socks.push(sock);
        sock.on('error', () => {});
        sock.on('message', (msg, rinfo) => { for (const r of parseRecords(msg)) records.push({ ...r, from: rinfo.address }); });
        sock.bind({ port: 5353, address: addr }, () => {
          try { sock.addMembership('224.0.0.251', addr); sock.setMulticastInterface(addr); } catch { return; }
          const send = () => { try { sock.send(q, 5353, '224.0.0.251'); } catch {} };
          send();
          setTimeout(send, 800);
        });
      } catch {}
    }
    setTimeout(finish, timeoutMs);
  });
}

module.exports = { discover, pairStart, pairFinish, play, lanAddresses, parseRecords, writeTlv, readTlv, srpClient, bplistEncode, bplistDecode, Real, Framing, parseMessage, modPow, N, G, sha512, toBig, toBuf };
