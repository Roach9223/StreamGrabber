'use strict';
// nflbite.is: the board of games and the stream list behind each one.
//
// The home page is a grid of cards, each a link to a game page on
// links.nflbite.run. A card says "Live Now" or when the game is (Tomorrow,
// a date). Two team names per card; channels (RedZone, NFL Network) are
// cards whose second "team" is "Live". A game page lists streams as table
// rows: a hidden input with the page URL, then the source name, reputation,
// quality, language, ad count, channel, and a thank-you count.
//
// Node built-ins only. Parsing is regex over the saved markup; the test in
// tools/test-nflbite.js runs it over pages saved on Nov 1, 2026.

const { UA } = require('./resolver');

const HOME = 'https://www.nflbite.is/';
const BOARD_TTL = 60000;

const strip = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

function parseBoard(html) {
  const out = { live: [], channels: [], upcoming: [] };
  const seen = new Set();
  for (const m of html.matchAll(/<a\b[^>]*href="(https:\/\/links\.nflbite\.run\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = m[1];
    if (seen.has(url)) continue;
    seen.add(url);
    const card = m[2];
    const names = [...card.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((p) => strip(p[1])).filter(Boolean);
    if (names.length < 2) continue;
    const [first, second] = names;
    const live = /Live Now/i.test(card);
    const id = url.split('/').pop();
    if (/^live$/i.test(second) || /^live$/i.test(first)) {
      const title = /^live$/i.test(second) ? first : second;
      out.channels.push({ id, url, title, live });
      continue;
    }
    const game = { id, url, away: first, home: second, title: `${first} at ${second}` };
    if (live) out.live.push(game);
    else {
      const label = strip((card.match(/<span class="text-muted[^"]*">([\s\S]*?)<\/span>/i) || [])[1] || '');
      out.upcoming.push({ ...game, when: label || 'Later' });
    }
  }
  return out;
}

function parseStreams(html) {
  const rows = [];
  for (const m of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const tr = m[1];
    const url = (tr.match(/<input[^>]*type="hidden"[^>]*value="([^"]+)"/i) || [])[1];
    if (!url) continue;
    const cells = [...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => strip(c[1]));
    // cells: [letter, name, reputation, quality, language, ads, channel, '', 'THANK YOU - n', '']
    const thanks = Number((tr.match(/id="updatethank\d+">\s*(\d+)/) || [])[1] || 0);
    rows.push({
      url,
      name: cells[1] || '',
      reputation: cells[2] || '',
      quality: cells[3] || '',
      language: cells[4] || '',
      ads: Number(cells[5]) || 0,
      channel: cells[6] || '',
      thanks,
    });
  }
  return rows;
}

const REP = { platinum: 3, gold: 2, silver: 1 };
const QUAL = { fhd: 3, hd: 2, sd: 1 };
function rank(rows) {
  const score = (r) => [r.thanks || 0, REP[String(r.reputation).toLowerCase()] || 0, QUAL[String(r.quality).toLowerCase()] || 0, -(r.ads || 0)];
  return [...rows].sort((a, b) => {
    const x = score(a), y = score(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i];
    return 0;
  });
}

async function get(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: ctl.signal });
    if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
    return await r.text();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`${new URL(url).host} took too long to answer`);
    throw e;
  } finally { clearTimeout(t); }
}

let boardCache = null; // { at, board }
async function board({ fresh = false } = {}) {
  if (!fresh && boardCache && Date.now() - boardCache.at < BOARD_TTL) return boardCache.board;
  const html = await get(HOME);
  const parsed = parseBoard(html);
  const b = { ...parsed, at: new Date().toISOString() };
  boardCache = { at: Date.now(), board: b };
  return b;
}

async function streams(gameUrl) {
  if (!/^https:\/\/links\.nflbite\.run\//i.test(gameUrl)) throw new Error('Not an nflbite game link.');
  const html = await get(gameUrl);
  const title = strip((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '').replace(/\s*live Streams.*$/i, '');
  return { title, streams: rank(parseStreams(html)) };
}

module.exports = { parseBoard, parseStreams, rank, board, streams, HOME };
