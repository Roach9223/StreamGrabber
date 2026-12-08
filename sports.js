'use strict';
// One adapter per league. Each reads its site's board of games and the stream
// list behind a game, in one shape, so the page shows four sports with the
// same rows. Live state and scores come from ESPN's public scoreboard, which
// is steadier than the sites' own badges (nflbite dropped its "Live Now"
// badge mid-game on Nov 1, 2026).
//
//   board(league)         { site, live, channels, upcoming, note?, at }
//   streams(league, url)  { title, streams: ranked rows }
//   scores(league)        { games: [{ away, home, state, detail, ... }], at }
//
// A game is { id, url, away, home, title, kickoff (ISO or null), approx?, when? }.
// Sites disagree on which team they print first, so away/home is the site's
// order; the page trusts ESPN's order when it has a match.

const nflbite = require('./nflbite');
const { get, strip, rank, parseStreams } = nflbite;
const { UA } = require('./resolver');

const BOARD_TTL = 60000;
const SCORE_TTL = 30000;
const HOUR = 3600000;
const PAST_WINDOW = 5 * HOUR;    // a game older than this has ended
const FUTURE_WINDOW = 36 * HOUR; // tonight and tomorrow, not the whole week

// nflbite stamps kickoffs as "01 Nov 09:25 PM" in UTC.
function parseUtcLabel(when, now = new Date()) {
  const m = /^(\d{1,2}) (\w{3}) (\d{1,2}):(\d{2}) (AM|PM)$/i.exec(String(when || '').trim());
  if (!m) return null;
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const mon = months.indexOf(m[2].toLowerCase());
  if (mon < 0) return null;
  let h = Number(m[3]) % 12;
  if (/pm/i.test(m[5])) h += 12;
  const d = new Date(Date.UTC(now.getUTCFullYear(), mon, Number(m[1]), h, Number(m[4])));
  // A December label read in January belongs to the year that just ended, and the reverse.
  if (d - now > 180 * 24 * HOUR) d.setUTCFullYear(d.getUTCFullYear() - 1);
  if (now - d > 180 * 24 * HOUR) d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString();
}

// nbabite and nflbite: "18 hr 30 min from now", "20 hours from now", "2 days from now",
// "51 min from now", "3m from now". Rounded to five minutes so a label read mid-minute still lands on the hour.
function parseFromNow(when, now = new Date()) {
  const m = /(?:(\d+)\s*days?)?\s*(?:(\d+)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m(?:in)?)?\s*from now/i.exec(String(when || ''));
  if (!m || (!m[1] && !m[2] && !m[3])) return null;
  const t = now.getTime() + (Number(m[1] || 0) * 1440 + Number(m[2] || 0) * 60 + Number(m[3] || 0)) * 60000;
  return new Date(Math.round(t / 300000) * 300000).toISOString();
}

// A site label as a kickoff. "2 days from now" and "4 hours from now" are rounded
// by the site, so they place a game on a day but are marked approx: the page
// shows no clock time for them unless ESPN has the game.
function fromLabel(when, now) {
  const exact = parseUtcLabel(when, now);
  const kickoff = exact || parseFromNow(when, now);
  return { kickoff, approx: !!kickoff && !exact && !/\d\s*m/i.test(when) };
}

const slugName =(s) => s.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

const LEAGUES = {
  nfl: {
    site: 'nflbite', home: 'https://www.nflbite.is/', espn: 'football/nfl',
    // The game host prints the week's cards too, in the same markup but without the
    // channels. Read when the front page is down (Dec 7, 2026: Cloudflare 1027, a 429 for everyone).
    mirror: 'https://links.nflbite.run/',
    gameHost: /^https:\/\/links\.nflbite\.run\//i,
    futureWindow: 7 * 24 * HOUR, // Thursday, Sunday and Monday games are one slate
    parseBoard(html, now) {
      const b = nflbite.parseBoard(html);
      return {
        live: b.live.map((g) => ({ ...g, kickoff: null })),
        channels: b.channels,
        upcoming: b.upcoming.map((g) => ({ ...g, ...fromLabel(g.when, now) })),
      };
    },
    parseStreams,
  },
  nba: {
    site: 'nbabite', home: 'https://nbabitez.com/date/today', espn: 'basketball/nba',
    gameHost: /^https:\/\/nbabitez\.com\//i,
    // Cards: <a href="/A-vs-B/75151" class="match-card"> with a status badge
    // ("LIVE NOW" or "18 hr 30 min from now") and two .team-name spans.
    parseBoard(html, now) {
      const out = { live: [], channels: [], upcoming: [] };
      const seen = new Set();
      for (const m of html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*class="match-card"[^>]*>([\s\S]*?)<\/a>/gi)) {
        const url = new URL(m[1], 'https://nbabitez.com/').href;
        if (seen.has(url)) continue;
        seen.add(url);
        const names = [...m[2].matchAll(/class="team-name">([\s\S]*?)<\/span>/gi)].map((x) => strip(x[1])).filter(Boolean);
        if (names.length < 2) continue;
        const badge = strip((m[2].match(/class="match-status-badge">([\s\S]*?)<\/div>/i) || [])[1] || '');
        const g = { id: url.split('/').filter(Boolean).pop(), url, away: names[0], home: names[1], title: `${names[0]} vs ${names[1]}` };
        if (/live now/i.test(badge)) out.live.push({ ...g, kickoff: null });
        else out.upcoming.push({ ...g, when: badge || 'Later', ...fromLabel(badge, now) });
      }
      return out;
    },
    parseStreams,
  },
  nhl: {
    site: 'nhlbite', home: 'https://nhlbite.org/', espn: 'hockey/nhl',
    gameHost: /^https:\/\/nhlbite\.org\//i,
    // Cards: <a class="gc" href=".../a-vs-b/" data-ts="<unix kickoff>"> with two
    // .gc-name spans tagged Away then Home. The page lists about a week of games.
    parseBoard(html) {
      const out = { live: [], channels: [], upcoming: [] };
      const seen = new Set();
      for (const m of html.matchAll(/<a class="gc" href="([^"]+)"[^>]*data-ts="(\d+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
        const url = m[1];
        if (seen.has(url)) continue;
        seen.add(url);
        const names = [...m[3].matchAll(/class="gc-name">([\s\S]*?)<\/span>/gi)].map((x) => strip(x[1])).filter(Boolean);
        if (names.length < 2) continue;
        const kickoff = new Date(Number(m[2]) * 1000).toISOString();
        out.upcoming.push({ id: url.replace(/\/$/, '').split('/').pop(), url, away: names[0], home: names[1], title: `${names[0]} at ${names[1]}`, when: '', kickoff });
      }
      return out;
    },
    // Feeds: <div class="mbf-r"> rows with a name, a quality tag, a description
    // and a Stream Now link. No votes, so they keep the site's order.
    parseStreams(html) {
      const rows = [];
      for (const m of html.matchAll(/<div class="mbf-r[^"]*">([\s\S]*?)<a class="mbf-watch" href="([^"]+)"/gi)) {
        const cell = (c) => strip((m[1].match(new RegExp(`class="${c}[^"]*">([\\s\\S]*?)<\\/span>`, 'i')) || [])[1] || '');
        rows.push({ url: m[2], name: cell('mbf-n'), quality: cell('mbf-q'), reputation: '', language: '', ads: 0, channel: cell('mbf-d'), thanks: 0 });
      }
      return rows;
    },
  },
  mlb: {
    site: 'mlbbite', home: 'https://mlbbite.plus/', espn: 'baseball/mlb',
    gameHost: /^https:\/\/mlbbite\.plus\//i,
    // Seen only in the offseason (Nov 1, 2026): the board was empty. Until a game
    // card can be read, any link with "-vs-" in it is taken as a game, named from
    // its slug, and the stream page is assumed to use the nflbite table.
    parseBoard(html) {
      const out = { live: [], channels: [], upcoming: [] };
      const seen = new Set();
      for (const m of html.matchAll(/<a\b[^>]*href="([^"]*-vs-[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)) {
        const url = new URL(m[1], 'https://mlbbite.plus/').href;
        if (seen.has(url)) continue;
        seen.add(url);
        const slug = (url.split('/').filter(Boolean).find((x) => /-vs-/i.test(x)) || '').replace(/\.html?$/i, '');
        const [a, b] = slug.split(/-vs-/i);
        if (!a || !b) continue;
        const away = slugName(a), home = slugName(b);
        const g = { id: url.split('/').filter(Boolean).pop(), url, away, home, title: `${away} vs ${home}`, kickoff: null };
        if (/live/i.test(strip(m[2]))) out.live.push(g); else out.upcoming.push({ ...g, when: 'Later' });
      }
      if (!out.live.length && !out.upcoming.length) out.note = 'mlbbite lists no games right now. The offseason runs to late March.';
      return out;
    },
    parseStreams,
  },
};

// Keep tonight and tomorrow (the week for the NFL). Games without a time stay, since nothing says they are old.
function windowed(parsed, now = new Date(), future = FUTURE_WINDOW) {
  const keep = (g) => { if (!g.kickoff) return true; const t = Date.parse(g.kickoff); return now - t < PAST_WINDOW && t - now < future; };
  return { ...parsed, upcoming: parsed.upcoming.filter(keep) };
}

const boardCache = new Map(); // league -> { at, board }
async function board(league, { fresh = false } = {}) {
  const L = LEAGUES[league];
  if (!L) throw new Error(`Unknown league ${league}`);
  const hit = boardCache.get(league);
  if (!fresh && hit && Date.now() - hit.at < BOARD_TTL) return hit.board;
  const now = new Date();
  let html;
  try { html = await get(L.home); } catch (e) {
    if (!L.mirror) throw e;
    try { html = await get(L.mirror); } catch (e2) { throw e; }
  }
  const b = { site: L.site, home: L.home, ...windowed(L.parseBoard(html, now), now, L.futureWindow), at: now.toISOString() };
  boardCache.set(league, { at: Date.now(), board: b });
  return b;
}

async function streams(league, gameUrl) {
  const L = LEAGUES[league];
  if (!L) throw new Error(`Unknown league ${league}`);
  if (!L.gameHost.test(gameUrl)) throw new Error(`Not a ${L.site} game link.`);
  const html = await get(gameUrl);
  const title = strip((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '').replace(/\s*live Streams?.*$/i, '').replace(/\s*[|–-]\s*\w+bite.*$/i, '');
  return { title, streams: rank(L.parseStreams(html)) };
}

// ESPN's scoreboard: every game today (this week for the NFL) with state
// pre/in/post, a short status line ("Q3 7:42", "Final/OT", "11/2 - 8:15 PM EST"),
// scores, a UTC date, the venue and the network.
const scoreCache = new Map();
async function scores(league) {
  const L = LEAGUES[league];
  if (!L) throw new Error(`Unknown league ${league}`);
  const hit = scoreCache.get(league);
  if (hit && Date.now() - hit.at < SCORE_TTL) return hit.data;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 10000);
  let j;
  try {
    const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${L.espn}/scoreboard`, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: ctl.signal });
    if (!r.ok) throw new Error(`ESPN answered ${r.status}`);
    j = await r.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('ESPN took too long to answer');
    throw e;
  } finally { clearTimeout(t); }
  const games = (j.events || []).map((e) => {
    const c = (e.competitions || [])[0] || {};
    const side = (ha) => (c.competitors || []).find((x) => x.homeAway === ha) || { team: {} };
    const away = side('away'), home = side('home');
    const st = (e.status && e.status.type) || {};
    const addr = (c.venue && c.venue.address) || {};
    return {
      id: e.id, date: e.date, state: st.state || 'pre', detail: st.shortDetail || '',
      // Where it is played and the national network, when ESPN lists one.
      venue: (c.venue && c.venue.fullName) || '', city: [addr.city, addr.state || addr.country].filter(Boolean).join(', '), tv: c.broadcast || '',
      away: away.team.displayName || '', home: home.team.displayName || '',
      awayNick: away.team.name || '', homeNick: home.team.name || '',
      awayAbbr: away.team.abbreviation || '', homeAbbr: home.team.abbreviation || '',
      awayScore: away.score, homeScore: home.score,
    };
  });
  const data = { games, at: new Date().toISOString() };
  scoreCache.set(league, { at: Date.now(), data });
  return data;
}

module.exports = { LEAGUES, board, streams, scores, windowed, parseUtcLabel, parseFromNow };
