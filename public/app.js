// StreamGrabber console. One page, hash-routed views, a dock for playback and cast.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const urlIn = $('url'), m3u8In = $('m3u8'), refIn = $('referer');
  const convertBtn = $('convert'), streamBtn = $('stream'), checkBtn = $('check');
  const status = $('status'), log = $('log'), badge = $('badge'), resTitle = $('res-title'), cmdline = $('cmdline'), checkOut = $('check-out');
  let mpv = { found: false, path: '' };
  let currentTitle = '';
  let converting = false;

  const api = async (path, body) => {
    const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || r.statusText), j);
    return j;
  };
  let toastTimer;
  const toast = (msg) => { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1600); };
  const note = (el, msg, kind = '', busy = false) => {
    el.className = 'status' + (kind ? ' ' + kind : '');
    el.innerHTML = '';
    if (busy) { const s = document.createElement('span'); s.className = 'spin'; s.setAttribute('aria-hidden', 'true'); el.appendChild(s); }
    el.appendChild(document.createTextNode(msg));
  };
  const setStatus = (msg, kind, busy) => note(status, msg, kind, busy);
  const isUrl = (s) => /^https?:\/\//i.test(String(s || '').trim());
  const ago = (iso) => { const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

  // ---- routing
  const VIEWS = { home: 'Home', football: 'Football', baseball: 'Baseball', basketball: 'Basketball', hockey: 'Hockey', betting: 'Betting', history: 'History', settings: 'Settings' };
  const SECTION = { home: 'view-home', football: 'view-sport', baseball: 'view-sport', basketball: 'view-sport', hockey: 'view-sport', betting: 'view-betting', history: 'view-history', settings: 'view-settings' };
  let view = '';
  const go = (name) => { location.hash = '#/' + name; };
  const route = () => {
    const name = location.hash.replace(/^#\/?/, '') || (() => { try { return localStorage.getItem('view'); } catch { return ''; } })() || 'home';
    const v = VIEWS[name] && (name !== 'betting' || bets.up) ? name : 'home';
    if (v === view) return;
    view = v;
    try { localStorage.setItem('view', v); } catch {}
    $('view-title').textContent = VIEWS[v];
    document.querySelectorAll('.view').forEach((s) => { s.hidden = s.id !== SECTION[v]; });
    document.querySelectorAll('.nav a').forEach((a) => { if (a.dataset.view === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (LEAGUE[v]) showSport(LEAGUE[v]); else L = null;
    if (v === 'betting') renderBets();
    $('views').scrollTop = 0;
  };
  window.addEventListener('hashchange', route);
  $('top-date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

  // ---- now playing (dock)
  let nowSince = null;
  const setNow = ({ title, meta, since, playing, label }) => {
    $('now-lbl').textContent = label || (playing ? 'Now playing' : 'Last played');
    $('now-title').textContent = title || 'Nothing yet';
    $('now-title').title = title || '';
    nowSince = since || null;
    $('now-box').dataset.meta = meta || '';
    $('now-meter').style.width = playing ? '100%' : '0';
    tickNow();
  };
  const tickNow = () => { const meta = $('now-box').dataset.meta || ''; $('now-meta').textContent = nowSince ? `${meta}${meta ? ' · ' : ''}${ago(nowSince)}` : (meta || 'Convert a link or pick a game.'); $('now-meta').className = 'm' + (nowSince ? '' : ' quiet'); };
  setInterval(tickNow, 30000);

  // ---- the current stream (Home's result card)
  const renderCommand = () => {
    const psq = (s) => "'" + String(s).replace(/'/g, "''") + "'";
    cmdline.textContent = ['&', psq(mpv.path || 'mpv.exe'), '--no-ytdl', psq(location.origin + '/relay/<session>/index.m3u8')].join(' ');
    cmdline.classList.remove('ran');
    streamBtn.disabled = !isUrl(m3u8In.value);
    updateCastBtn();
  };
  const fillResult = (r, { fromHistory = false } = {}) => {
    m3u8In.value = r.m3u8 || '';
    refIn.value = r.referer || '';
    currentTitle = r.title || '';
    resTitle.textContent = currentTitle || 'Stream';
    if (fromHistory) badge.hidden = true;
    else {
      badge.hidden = false;
      badge.className = 'badge ' + (r.verified ? 'ok' : 'warn');
      const labels = { 'not-live': 'not live yet', 'wrong-referer': 'needs another referer', unverified: 'unverified' };
      badge.textContent = r.verified ? `verified · ${r.method}` : (labels[r.status] || 'unverified');
    }
    checkOut.textContent = ''; checkOut.className = 'status';
    renderCommand();
  };

  // ---- state from the server
  const renderMpv = () => {
    $('mpv-path').textContent = mpv.found ? mpv.path : 'Not found. Install it with winget install mpv, or set the path.';
    $('mpv-path').className = 'd' + (mpv.found ? '' : ' bad');
    $('mpv-change').textContent = mpv.found ? 'Change' : 'Set path';
    $('mpv-svc').classList.toggle('missing', !mpv.found);
    $('mpv-svc-text').textContent = mpv.found ? 'mpv ready' : 'mpv missing';
  };
  const renderRecent = (hist) => {
    const list = $('recent');
    list.innerHTML = '';
    $('recent-empty').hidden = hist.length > 0;
    for (const h of hist) {
      const item = el('div', 'hist-item');
      const meta = el('div', 'meta');
      meta.append(el('div', 't', h.title || h.m3u8), el('div', 'u', `${h.at ? ago(h.at) + '  ·  ' : ''}${h.m3u8}`));
      const load = el('button', 'btn small', 'Load'); load.type = 'button';
      load.addEventListener('click', () => { if (h.pageUrl) urlIn.value = h.pageUrl; fillResult(h, { fromHistory: true }); go('home'); streamBtn.focus(); });
      const play = el('button', 'btn small go', 'Watch'); play.type = 'button';
      play.addEventListener('click', () => { if (h.pageUrl) urlIn.value = h.pageUrl; fillResult(h, { fromHistory: true }); doStream(); });
      const x = el('button', 'btn small ghost icon', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Forget this stream');
      x.addEventListener('click', async () => { const s = await api('/api/forget', { m3u8: h.m3u8 }); renderRecent(s.history); });
      item.append(meta, load, play, x);
      list.appendChild(item);
    }
  };
  const loadState = async ({ fill = false } = {}) => {
    const s = await api('/api/state');
    $('ver').textContent = s.version ? 'v' + s.version : '';
    mpv = s.mpv; renderMpv(); renderRecent(s.history);
    $('config-path').textContent = s.configPath || '';
    if (!fill) return;
    if (s.last) {
      if (s.last.pageUrl) urlIn.value = s.last.pageUrl;
      fillResult(s.last, { fromHistory: true });
      setStatus('Last stream loaded. Convert again for a fresh link, or press Watch to reuse it.');
      setNow({ title: s.last.title || s.last.m3u8, meta: s.playing ? 'mpv on this PC' : 'mpv', since: s.last.at, playing: s.playing });
    } else renderCommand();
  };

  // ---- resolve a page to a stream. Resolves to { ok, r } or { ok: false, code, message }; never rejects.
  const resolvePage = (u, onLog) => new Promise((done) => {
    const es = new EventSource('/api/resolve?url=' + encodeURIComponent(u));
    es.addEventListener('log', (e) => { try { onLog(JSON.parse(e.data).message); } catch {} });
    es.addEventListener('done', (e) => { es.close(); done({ ok: true, r: JSON.parse(e.data) }); });
    es.addEventListener('error', (e) => {
      es.close();
      let message = 'Lost the connection to the local server.', code = 'CONN';
      try { if (e.data) { const d = JSON.parse(e.data); message = d.message || message; code = d.code || code; } } catch {}
      done({ ok: false, code, message });
    });
  });
  const short = (m) => (m.length > 90 ? m.slice(0, 88) + '…' : m);

  // ---- Home: convert
  const doConvert = () => new Promise((done) => {
    nowPlay = null; $('now-next').hidden = true;
    const u = urlIn.value.trim();
    if (!isUrl(u)) { urlIn.classList.add('bad'); go('home'); setStatus('Paste the full match page link, starting with http.', 'err'); urlIn.focus(); return done({ ok: false, code: 'BAD_URL' }); }
    if (converting) { toast('Already converting something. Give it a few seconds.'); return done({ ok: false, code: 'BUSY' }); }
    go('home');
    converting = true;
    urlIn.classList.remove('bad');
    convertBtn.disabled = true; convertBtn.textContent = 'Working';
    badge.hidden = true;
    log.hidden = false; log.textContent = '';
    setStatus('Loading the page in a headless browser', '', true);
    const t0 = performance.now();
    const finish = () => { converting = false; convertBtn.disabled = false; convertBtn.textContent = 'Convert'; };
    resolvePage(u, (message) => {
      log.textContent += (log.textContent ? '\n' : '') + message;
      log.scrollTop = log.scrollHeight;
      setStatus(short(message), '', true);
    }).then((res) => {
      finish();
      if (!res.ok) { setStatus(res.message, 'err'); offerWatch(res.code === 'EMBED_DOWN' || res.code === 'NO_MANIFEST'); return done(res); }
      const r = res.r;
      fillResult(r);
      const secs = ((performance.now() - t0) / 1000).toFixed(1);
      if (r.verified) setStatus(`Ready in ${secs}s. Manifest verified with referer ${r.referer || '(none)'}.`, 'ok');
      else if (r.status === 'not-live') setStatus(`Found the stream slot in ${secs}s, but the host has nothing there yet. The game is probably not live. Turn on Watch for kickoff and the app plays the moment it goes up.`, 'warn');
      else setStatus(`Found a stream URL in ${secs}s. ${r.reason || 'It did not verify with that referer; mpv may still play it. Press Test to see what the host says.'}`, 'warn');
      offerWatch(r.status === 'not-live');
      streamBtn.focus();
      loadState().catch(() => {});
      done(res);
    });
  });

  // ---- Home: watch for kickoff
  const WATCH_EVERY = 60;
  let watchTimer = null, watchLeft = 0;
  const watchRow = $('watch-row'), watchBtn = $('watch'), watchNote = $('watch-note');
  const offerWatch = (show) => { if (!watchTimer) { watchRow.hidden = !show; watchNote.textContent = ''; } };
  const stopWatch = () => { clearInterval(watchTimer); watchTimer = null; watchBtn.textContent = 'Watch for kickoff'; watchNote.textContent = ''; };
  const tickWatch = async () => {
    if (converting) return;
    watchLeft--;
    if (watchLeft > 0) { watchNote.textContent = `Trying again in ${watchLeft}s`; return; }
    watchNote.textContent = 'Checking now';
    const res = await doConvert();
    if (!watchTimer) return;
    if (res.ok && res.r.verified) { stopWatch(); watchRow.hidden = true; toast('Live. Starting mpv'); doStream(); return; }
    watchLeft = WATCH_EVERY;
    watchRow.hidden = false;
    watchNote.textContent = `Not up yet. Trying again in ${watchLeft}s`;
  };
  watchBtn.addEventListener('click', () => (watchTimer ? stopWatch() : (watchLeft = WATCH_EVERY, watchBtn.textContent = 'Stop watching', watchNote.textContent = `Trying again in ${watchLeft}s`, watchTimer = setInterval(tickWatch, 1000))));

  // ---- play the current stream in mpv
  const doStream = async () => {
    const m3u8 = m3u8In.value.trim(), referer = refIn.value.trim();
    if (!isUrl(m3u8)) { go('home'); setStatus('Convert a page first, or paste an m3u8 URL into the Stream field.', 'err'); m3u8In.focus(); return false; }
    streamBtn.disabled = true;
    try {
      const r = await api('/api/stream', { m3u8, referer, title: currentTitle });
      cmdline.textContent = r.command; cmdline.classList.add('ran');
      setStatus('mpv launched. If nothing plays, check the referer and press Test.', 'ok');
      setNow({ title: currentTitle || m3u8, meta: 'mpv on this PC', since: new Date().toISOString(), playing: true });
      toast('mpv launched');
      loadState().catch(() => {});
      return true;
    } catch (e) {
      setStatus(e.message, 'err'); toast(e.message);
      if (e.code === 'NO_MPV') { go('settings'); $('mpv-edit').hidden = false; $('mpv-input').focus(); }
      return false;
    } finally { streamBtn.disabled = false; }
  };

  // ---- Home: test the referer
  const doCheck = async () => {
    const m3u8 = m3u8In.value.trim(), referer = refIn.value.trim();
    if (!isUrl(m3u8)) { note(checkOut, 'Nothing to test yet.', 'err'); return; }
    checkBtn.disabled = true; note(checkOut, 'Fetching the manifest', '', true);
    try {
      const r = await api('/api/check', { m3u8, referer });
      note(checkOut, `${r.status || 'no reply'} · ${r.bytes} bytes · ${r.hint}`, r.ok ? 'ok' : 'warn');
    } catch (e) { note(checkOut, e.message, 'err'); }
    finally { checkBtn.disabled = false; }
  };

  // ---- cast (AirPlay). First Cast on a new TV puts a PIN on its screen; the server remembers the pairing.
  const castSel = $('cast-device'), castBtn = $('cast-go'), castStop = $('cast-stop'), castOut = $('cast-status'), pinRow = $('cast-pin-row'), pinIn = $('cast-pin');
  let devices = [];
  let castPoll = null;
  const castNote = (msg, kind, busy) => note(castOut, msg, kind, busy);
  const pickedDevice = () => devices.find((d) => d.id === castSel.value) || null;
  function updateCastBtn() { castBtn.disabled = !pickedDevice() || !isUrl(m3u8In.value); }
  const renderDevices = (last) => {
    castSel.innerHTML = '';
    if (!devices.length) { const o = el('option', '', 'No Apple TV found'); o.value = ''; castSel.appendChild(o); }
    for (const d of devices) { const o = el('option', '', d.paired ? d.name : `${d.name} (pairs on first cast)`); o.value = d.id; castSel.appendChild(o); }
    if (last && devices.some((d) => d.id === last)) castSel.value = last;
    updateCastBtn();
  };
  const scanDevices = async () => {
    $('cast-scan').disabled = true;
    castNote('Looking for TVs on this network', '', true);
    try {
      const r = await api('/api/cast/devices');
      devices = r.devices; renderDevices(r.last);
      castNote(devices.length ? '' : 'Nothing answered. Is the Apple TV awake and on the same network?', devices.length ? '' : 'warn');
    } catch (e) { castNote(e.message, 'err'); }
    finally { $('cast-scan').disabled = false; }
  };
  const showCasting = (on, text) => {
    castStop.hidden = !on; castBtn.hidden = on;
    if (text !== undefined) castNote(text, on ? 'ok' : '');
    clearInterval(castPoll); castPoll = null;
    if (!on) return;
    castPoll = setInterval(async () => {
      try {
        const s = await api('/api/cast/status');
        if (!s.casting) { showCasting(false, s.ended ? `Cast ended: ${s.ended}` : ''); setNow({ title: currentTitle || m3u8In.value, meta: 'cast ended', since: nowSince, playing: false }); return; }
        const st = s.status || {};
        castNote(`Casting to ${s.device}${st.playing ? ', playing' : st.ready === false ? ', buffering' : ''}`, 'ok');
        $('now-box').dataset.meta = `${s.device}${st.playing ? ' · playing' : ''}`; tickNow();
      } catch {}
    }, 3000);
  };
  const startPairing = async (device) => {
    castNote(`Asking ${device.name} for a PIN`, '', true);
    await api('/api/cast/pair', { device });
    pinRow.hidden = false; pinIn.value = ''; pinIn.focus();
    castNote(`${device.name} is showing a 4-digit PIN. Type it here.`, 'warn');
  };
  const doCast = async () => {
    const device = pickedDevice();
    const m3u8 = m3u8In.value.trim(), referer = refIn.value.trim();
    if (!device) { castNote('Pick a TV first. Press the scan button if the list is empty.', 'err'); return false; }
    if (!isUrl(m3u8)) { castNote('Convert a page first, or pick a game.', 'err'); return false; }
    castBtn.disabled = true;
    castNote(`Sending the stream to ${device.name}`, '', true);
    try {
      const r = await api('/api/cast', { m3u8, referer, title: currentTitle, device });
      showCasting(true, `Casting to ${r.device}. The TV takes a few seconds to start.`);
      setNow({ title: currentTitle || m3u8, meta: r.device, since: new Date().toISOString(), playing: true });
      loadState().catch(() => {});
      return true;
    } catch (e) {
      if (e.code === 'NEED_PAIR') { try { await startPairing(device); } catch (e2) { castNote(e2.message, 'err'); } }
      else castNote(e.message, 'err');
      return false;
    } finally { updateCastBtn(); }
  };
  const doPin = async () => {
    const pin = pinIn.value.replace(/\D/g, '');
    if (pin.length !== 4) { castNote('The PIN is the four digits on the TV screen.', 'err'); pinIn.focus(); return; }
    $('cast-pin-ok').disabled = true;
    castNote('Pairing', '', true);
    try {
      await api('/api/cast/pin', { pin });
      pinRow.hidden = true;
      toast('Paired');
      devices = devices.map((d) => (d.id === castSel.value ? { ...d, paired: true } : d));
      renderDevices(castSel.value);
      await doCast();
    } catch (e) { castNote(e.message, 'err'); pinIn.select(); }
    finally { $('cast-pin-ok').disabled = false; }
  };
  castBtn.addEventListener('click', doCast);
  castStop.addEventListener('click', async () => { castStop.disabled = true; try { await api('/api/cast/stop', {}); } catch {} castStop.disabled = false; showCasting(false, 'Stopped.'); setNow({ title: currentTitle || m3u8In.value, meta: 'cast stopped', since: nowSince, playing: false }); });
  $('cast-scan').addEventListener('click', scanDevices);
  $('cast-pin-ok').addEventListener('click', doPin);
  $('cast-pin-cancel').addEventListener('click', () => { pinRow.hidden = true; castNote(''); });
  pinIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doPin(); } });
  castSel.addEventListener('change', updateCastBtn);
  m3u8In.addEventListener('input', updateCastBtn);

  // ---- sport boards: Football, Basketball, Hockey and Baseball share one view
  const LEAGUE = { football: 'nfl', basketball: 'nba', hockey: 'nhl', baseball: 'mlb' };
  const SITE = { nfl: 'nflbite', nba: 'nbabite', nhl: 'nhlbite', mlb: 'mlbbite' };
  const states = {};
  const stateOf = (league) => states[league] || (states[league] = { league, board: null, boardAt: 0, loading: false, streams: new Map(), scores: [], groups: null, playingUrl: '' });
  let L = null; // the league on screen
  let mode = 'best';
  let nowPlay = null; // { S, g, how, index } for the Next stream button
  const boardEl = $('board');
  const rowOf = (g) => boardEl.querySelector(`.row[data-url="${CSS.escape(g.url)}"]`);
  const setMode = (m) => { mode = m; $('mode-best').setAttribute('aria-pressed', String(m === 'best')); $('mode-choose').setAttribute('aria-pressed', String(m === 'choose')); try { localStorage.setItem('mode', m); } catch {} };
  $('mode-best').addEventListener('click', () => setMode('best'));
  $('mode-choose').addEventListener('click', () => setMode('choose'));
  try { setMode(localStorage.getItem('mode') === 'choose' ? 'choose' : 'best'); } catch {}

  const sectionHead = (label, count, live) => {
    const h = el('div', 'sec-h');
    if (live) { const t = el('span', 'live-tag'); t.append(el('i'), document.createTextNode(label)); h.appendChild(t); }
    else h.appendChild(el('span', 'eyebrow', label));
    if (count !== undefined) h.appendChild(el('span', 'count', count));
    return h;
  };

  // ESPN knows the game by full team names; the sites print the same names, so
  // match on those first and fall back to nicknames ("Clippers").
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const nick = (name) => String(name || '').split(' ').pop();
  const scoreOf = (S, g) => {
    if (!g.home) return null;
    const a = norm(g.away), h = norm(g.home), an = norm(nick(g.away)), hn = norm(nick(g.home));
    const pair = (x, y, p, q) => (x === p && y === q) || (x === q && y === p);
    return S.scores.find((e) => pair(norm(e.away), norm(e.home), a, h))
      || S.scores.find((e) => pair(norm(e.awayNick), norm(e.homeNick), an, hn))
      || null;
  };
  const scoreLine = (e) => `${e.awayAbbr} ${e.awayScore} · ${e.homeAbbr} ${e.homeScore}`;
  const GAME_MS = 4 * 60 * 60 * 1000;
  // ESPN decides live, upcoming or final when it knows the game. Otherwise the
  // site's own badge, then a window of four hours after the start time.
  const statusOf = (S, g, badgeLive) => {
    const e = scoreOf(S, g);
    if (e) return e.state === 'in' ? 'live' : e.state === 'post' ? 'final' : 'upcoming';
    if (badgeLive) return 'live';
    const t = g.kickoff ? Date.parse(g.kickoff) : NaN;
    return t && t <= Date.now() && Date.now() - t < GAME_MS ? 'live' : 'upcoming';
  };
  const startOf = (S, g) => { const e = scoreOf(S, g); return Date.parse((e && e.date) || g.kickoff || '') || Infinity; };
  // Coming up is grouped by day: "Tonight · Thu, Nov 5", "Tomorrow · Fri, Nov 6", "Sunday, Nov 8".
  const dayKey = (t) => (t === Infinity ? '' : new Date(t).toDateString());
  const dayLabel = (t) => {
    if (t === Infinity) return 'Time not posted';
    const d = new Date(t), tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    const date = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    if (dayKey(t) === new Date().toDateString()) return `${d.getHours() >= 17 ? 'Tonight' : 'Today'} · ${date}`;
    if (dayKey(t) === tomorrow.toDateString()) return `Tomorrow · ${date}`;
    return d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  };
  // No clock time when all the site gave was "1 day from now" and ESPN does not have the game.
  const timeOf = (S, g) => { const t = startOf(S, g); return t === Infinity || (g.approx && !scoreOf(S, g)) ? '' : new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
  // "M&T Bank Stadium, Baltimore, MD · Prime Video" from ESPN. Without a match, whatever the site said about the day.
  const whereOf = (S, g) => {
    const e = scoreOf(S, g);
    if (e) return [[e.venue, e.city].filter(Boolean).join(', '), e.tv].filter(Boolean).join(' · ');
    return !g.kickoff && g.when && g.when !== 'Later' ? g.when : '';
  };
  // The sites do not agree on which team they print first; ESPN's order wins when it has the game.
  // ESPN also knows the nickname ("Red Wings", not "Wings"); without a match, the last word.
  const teamsOf = (S, g) => { const e = scoreOf(S, g); return e ? { away: e.away, home: e.home, awayNick: e.awayNick || nick(e.away), homeNick: e.homeNick || nick(e.home), sep: 'at' } : { away: g.away, home: g.home, awayNick: nick(g.away), homeNick: nick(g.home), sep: S.league === 'nba' || S.league === 'mlb' ? 'vs' : 'at' }; };
  const titleOf = (S, g) => { if (!g.home) return g.title; const t = teamsOf(S, g); return `${t.away} ${t.sep} ${t.home}`; };
  const teamsCell = (S, g, status) => {
    const t = el('div', 'teams');
    if (g.home) {
      const x = teamsOf(S, g);
      t.append(document.createTextNode(x.awayNick + ' '), el('small', '', x.sep), document.createTextNode(' ' + x.homeNick));
      const e = scoreOf(S, g);
      if (e && status !== 'upcoming') t.appendChild(el('span', 'sc', `${e.detail} · ${scoreLine(e)}`));
    } else t.textContent = g.title;
    t.title = titleOf(S, g);
    return t;
  };
  const gameRow = (S, g, i, status) => {
    const row = el('div', 'row'); row.dataset.url = g.url; row.style.setProperty('--i', i);
    if (status === 'live') { const l = el('div', 'live'); l.append(el('i'), document.createTextNode('LIVE')); row.appendChild(l); }
    else row.appendChild(el('div', 'when', status === 'final' ? 'FINAL' : timeOf(S, g)));
    const main = el('div', 'main'); const src = el('div', 'src'); const acts = el('div', 'acts');
    main.append(teamsCell(S, g, status), src);
    row.append(main, acts);
    if (g.url === S.playingUrl) row.classList.add('playing');
    if (status === 'final') { row.classList.add('done'); src.textContent = 'Game over'; src.classList.add('quiet'); return row; }
    // Every row gets the actions. Live rows show their best stream once the
    // list loads; the rest fetch it when a button is pressed.
    if (status === 'live') src.appendChild(el('span', 'skel'));
    else { src.textContent = src.title = whereOf(S, g); src.classList.add('quiet'); }
    const watch = el('button', 'btn small go', 'Watch'); watch.type = 'button'; watch.addEventListener('click', () => playGame(S, g, 'mpv'));
    const cast = el('button', 'btn small', 'Cast'); cast.type = 'button'; cast.addEventListener('click', () => playGame(S, g, 'cast'));
    const more = el('button', 'btn small ghost', 'More'); more.type = 'button'; more.setAttribute('aria-label', `More streams for ${titleOf(S, g)}`); more.addEventListener('click', () => showPick(S, g));
    acts.append(watch, cast);
    if (bets.up && S.league === 'nfl' && g.home) {
      const bet = el('button', 'btn small', 'Bet'); bet.type = 'button'; bet.setAttribute('aria-label', `Best bets for ${titleOf(S, g)}`);
      bet.addEventListener('click', () => openBet(() => betGame(S, g), titleOf(S, g)));
      acts.appendChild(bet);
    }
    acts.appendChild(more);
    return row;
  };
  const renderBoard = (S) => {
    if (S !== L) return;
    boardEl.innerHTML = '';
    const b = S.board; if (!b) return;
    const groups = { live: [], upcoming: [], final: [] };
    for (const g of b.live) groups[statusOf(S, g, true)].push(g);
    for (const g of b.upcoming) groups[statusOf(S, g, false)].push(g);
    groups.upcoming.sort((x, y) => startOf(S, x) - startOf(S, y));
    // Channels (RedZone, NFL Network) whenever any game is live; their own badge is no steadier than the games'.
    groups.channels = groups.live.length ? b.channels : [];
    S.groups = groups;
    let i = 0;
    if (groups.live.length) {
      boardEl.appendChild(sectionHead('Live', `${groups.live.length} game${groups.live.length === 1 ? '' : 's'}`, true));
      const rows = el('div', 'rows'); for (const g of groups.live) rows.appendChild(gameRow(S, g, i++, 'live')); boardEl.appendChild(rows);
    }
    if (groups.channels.length) {
      boardEl.appendChild(sectionHead('Channels', undefined, false));
      const rows = el('div', 'rows'); for (const c of groups.channels) rows.appendChild(gameRow(S, c, i++, 'live')); boardEl.appendChild(rows);
    }
    if (groups.upcoming.length) {
      boardEl.appendChild(sectionHead('Coming up', `${groups.upcoming.length}`, false));
      let day = null, rows;
      for (const g of groups.upcoming) {
        const t = startOf(S, g);
        if (dayKey(t) !== day) { day = dayKey(t); rows = el('div', 'rows'); boardEl.append(el('div', 'day-h', dayLabel(t)), rows); }
        rows.appendChild(gameRow(S, g, i++, 'upcoming'));
      }
    }
    if (groups.final.length) {
      boardEl.appendChild(sectionHead('Final', `${groups.final.length}`, false));
      const rows = el('div', 'rows'); for (const g of groups.final) rows.appendChild(gameRow(S, g, i++, 'final')); boardEl.appendChild(rows);
    }
    if (!groups.live.length && !groups.upcoming.length && !groups.final.length) {
      const e = el('div', 'empty');
      e.append(el('h2', '', 'Nothing on the board'), el('p', '', b.note || `${b.site} lists no games right now. Game pages usually open about an hour before the start.`));
      boardEl.appendChild(e);
    }
    for (const g of [...groups.live, ...groups.channels]) renderRowStreams(S, g);
  };
  const rowSrc = (g, text, kind = '', busy = false) => {
    const row = rowOf(g); if (!row) return;
    const src = row.querySelector('.src');
    src.className = 'src' + (kind ? ' ' + kind : '');
    src.innerHTML = '';
    if (busy) { const s = el('span', 'spin'); s.setAttribute('aria-hidden', 'true'); src.appendChild(s); }
    src.appendChild(document.createTextNode(text));
    src.title = text;
  };
  const renderRowStreams = (S, g) => {
    if (S !== L) return;
    const row = rowOf(g); if (!row) return;
    const info = S.streams.get(g.url);
    if (!info) { rowSrc(g, ''); row.querySelector('.src').appendChild(el('span', 'skel')); return; }
    if (info.error) { rowSrc(g, info.error, 'err'); return; }
    const best = info.streams[0];
    if (!best) { rowSrc(g, 'no streams listed yet, usually up about an hour before the start', 'quiet'); return; }
    const src = row.querySelector('.src'); src.className = 'src'; src.innerHTML = '';
    src.append(el('b', '', best.name));
    if (best.thanks) src.appendChild(document.createTextNode(` · ${best.thanks} thanks`));
    const q = [best.quality, best.reputation].filter(Boolean).join(' · ');
    if (q) { src.appendChild(document.createTextNode(' · ')); src.appendChild(el('span', 'q', q)); }
    if (info.streams.length > 1) src.appendChild(document.createTextNode(` · ${info.streams.length - 1} more`));
    src.title = `${best.name}, ${info.streams.length} streams listed`;
  };
  const loadStreams = async (S, g) => {
    try { S.streams.set(g.url, await api(`/api/sport/${S.league}/streams?url=` + encodeURIComponent(g.url))); }
    catch (e) { S.streams.set(g.url, { error: e.message }); }
    renderRowStreams(S, g);
  };
  const loadScores = async (S) => {
    try { S.scores = (await api(`/api/sport/${S.league}/scores`)).games || []; } catch {}
  };
  const showUpdated = (S) => { if (S === L) $('board-updated').textContent = S.boardAt ? `updated ${ago(new Date(S.boardAt).toISOString())}` : ''; };
  // quiet: an auto refresh, which keeps the stream lists and never shows an error.
  const loadBoard = async (S, fresh = false, quiet = false) => {
    if (S.loading) return;
    S.loading = true;
    const btn = $('board-refresh');
    if (S === L) { btn.disabled = true; $('board-updated').textContent = `reading ${SITE[S.league]}`; }
    if (!S.board && S === L) {
      boardEl.innerHTML = '';
      const rows = el('div', 'rows'); rows.style.marginTop = '22px';
      for (let i = 0; i < 3; i++) { const r = el('div', 'row'); r.style.setProperty('--i', i); const m = el('div', 'main'); m.append(el('div', 'teams').appendChild(el('span', 'skel')).parentNode, el('div', 'src').appendChild(el('span', 'skel')).parentNode); r.append(el('div', 'when', ''), m, el('div', 'acts')); rows.appendChild(r); }
      boardEl.appendChild(rows);
    }
    try {
      const [b] = await Promise.all([api(`/api/sport/${S.league}/board` + (fresh ? '?fresh=1' : '')), loadScores(S)]);
      S.board = b; S.boardAt = Date.now();
      if (!quiet) S.streams.clear();
      else { const keep = new Set([...b.live, ...b.channels, ...b.upcoming].map((g) => g.url)); for (const u of [...S.streams.keys()]) if (!keep.has(u)) S.streams.delete(u); }
      renderBoard(S);
      showUpdated(S);
      const want = [...S.groups.live, ...S.groups.channels].filter((g) => !S.streams.has(g.url));
      await Promise.all(want.map((g) => loadStreams(S, g)));
    } catch (e) {
      if (quiet) { showUpdated(S); return; }
      S.board = null;
      if (S !== L) return;
      boardEl.innerHTML = '';
      const em = el('div', 'empty');
      em.append(el('h2', '', `Could not reach ${SITE[S.league]}`), el('p', '', e.message));
      const retry = el('button', 'btn small', 'Retry'); retry.type = 'button'; retry.addEventListener('click', () => loadBoard(S, true));
      em.appendChild(retry); boardEl.appendChild(em);
      $('board-updated').textContent = '';
    } finally { S.loading = false; if (S === L) btn.disabled = false; }
  };
  setInterval(() => { if (L) showUpdated(L); }, 30000);
  $('board-refresh').addEventListener('click', () => { if (L) loadBoard(L, true); });
  // Auto refresh while a sport tab is on screen: scores every minute, the board
  // every third minute. Skipped while a stream is being resolved so the busy
  // row keeps its text.
  let ticks = 0;
  setInterval(async () => {
    if (!L || document.visibilityState !== 'visible' || converting) return;
    const S = L; ticks++;
    if (ticks % 3 === 0 || !S.board) { await loadBoard(S, true, true); return; }
    await loadScores(S);
    if (S === L && S.board) renderBoard(S);
  }, 60000);
  const showSport = (league) => {
    L = stateOf(league);
    renderBoard(L);
    showUpdated(L);
    if (!L.board) loadBoard(L);
  };

  // Rows the board did not call live have no list yet; fetch it the first time it is needed.
  const ensureStreams = async (S, g) => {
    if (S.streams.has(g.url)) return S.streams.get(g.url);
    rowSrc(g, 'Reading the stream list', '', true);
    await loadStreams(S, g);
    return S.streams.get(g.url);
  };

  // ---- the dock's stream list for one game
  let picked = null;
  const showPick = async (S, g) => {
    picked = g;
    $('pick-empty').hidden = true; $('pick-title').hidden = false; $('pick-title').textContent = titleOf(S, g);
    const list = $('pick'); list.innerHTML = '';
    if (!S.streams.has(g.url)) { $('pick-empty').hidden = false; $('pick-empty').textContent = 'Reading the stream list.'; await ensureStreams(S, g); if (picked !== g) return; $('pick-empty').hidden = true; }
    const info = S.streams.get(g.url);
    if (!info) { $('pick-empty').hidden = false; $('pick-empty').textContent = 'Still reading the stream list.'; return; }
    if (info.error) { $('pick-empty').hidden = false; $('pick-empty').textContent = info.error; return; }
    if (!info.streams.length) { $('pick-empty').hidden = false; $('pick-empty').textContent = 'No streams listed for this game yet.'; return; }
    info.streams.slice(0, 3).forEach((s, i) => {
      const item = el('div', 's'); item.dataset.url = s.url;
      const nm = el('div', 'nm'); nm.append(el('b', '', s.name), el('span', '', [s.quality, s.thanks ? `${s.thanks} thanks` : s.channel].filter(Boolean).join(' · ')));
      nm.title = `${s.name} · ${[s.quality, s.reputation, s.language, s.channel].filter(Boolean).join(' · ')}${s.thanks ? ` · ${s.thanks} thanks` : ''}`;
      const acts = el('div', 'acts');
      const w = el('button', 'btn go', 'Watch'); w.type = 'button'; w.addEventListener('click', () => playOne(S, g, s, 'mpv'));
      const c = el('button', 'btn', 'Cast'); c.type = 'button'; c.addEventListener('click', () => playOne(S, g, s, 'cast'));
      acts.append(w, c);
      item.append(el('span', 'n', String(i + 1)), nm, acts);
      list.appendChild(item);
    });
  };
  const markPick = (s, state, text) => {
    const item = $('pick').querySelector(`.s[data-url="${CSS.escape(s.url)}"]`); if (!item) return;
    item.classList.toggle('busy', state === 'busy');
    const span = item.querySelector('.nm span');
    if (text) span.textContent = text;
    span.style.color = state === 'failed' ? 'var(--live)' : state === 'ok' ? 'var(--go)' : '';
  };
  const setRowBusy = (g, busy) => { const row = rowOf(g); if (!row) return; row.classList.toggle('busy', busy); row.querySelectorAll('.acts .btn').forEach((b) => { b.disabled = busy; }); };
  // Next stream: the one after the stream now playing, resolved the same way.
  const renderNext = () => {
    const info = nowPlay && nowPlay.S.streams.get(nowPlay.g.url);
    const next = info && info.streams && info.streams[nowPlay.index + 1];
    $('now-next').hidden = !next;
    if (next) $('now-next').textContent = `Next stream: ${next.name}`;
  };
  $('now-next').addEventListener('click', () => {
    if (!nowPlay) return;
    const { S, g, how, index } = nowPlay;
    const info = S.streams.get(g.url);
    const s = info && info.streams[index + 1];
    if (!s) { renderNext(); return; }
    playOne(S, g, s, how);
  });
  const playResolved = async (S, g, s, r, how) => {
    fillResult({ ...r, title: titleOf(S, g) });
    const ok = how === 'cast' ? await doCast() : await doStream();
    if (ok) {
      S.playingUrl = g.url;
      boardEl.querySelectorAll('.row.playing').forEach((x) => x.classList.remove('playing'));
      const row = rowOf(g); if (row) row.classList.add('playing');
      const info = S.streams.get(g.url);
      nowPlay = { S, g, how, index: info && info.streams ? info.streams.indexOf(s) : -1 };
      renderNext();
    }
    return ok;
  };
  // Best stream: try the top three in order until one verifies.
  const playGame = async (S, g, how) => {
    if (converting) { toast('Already converting something. Give it a few seconds.'); return; }
    const info = await ensureStreams(S, g);
    if (!info || info.error || !info.streams.length) { showPick(S, g); toast(info && info.error ? info.error : 'No streams listed for this game yet'); return; }
    if (mode === 'choose') { showPick(S, g); return; }
    if (converting) { toast('Already converting something. Give it a few seconds.'); return; }
    if (how === 'cast' && !pickedDevice()) { castNote('Pick a TV first.', 'err'); return; }
    showPick(S, g);
    converting = true; setRowBusy(g, true);
    const tries = info.streams.slice(0, 3);
    let fallback = null;
    try {
      for (const s of tries) {
        rowSrc(g, `Trying ${s.name}`, '', true); markPick(s, 'busy', 'trying');
        const res = await resolvePage(s.url, (m) => rowSrc(g, `${s.name}: ${short(m)}`, '', true));
        if (res.ok && res.r.verified) {
          markPick(s, 'ok', 'verified');
          rowSrc(g, `${s.name} · ${how === 'cast' ? 'casting' : 'playing in mpv'}`, 'ok');
          converting = false;
          const ok = await playResolved(S, g, s, res.r, how);
          if (!ok) rowSrc(g, `${s.name} resolved, but playback did not start`, 'err');
          return;
        }
        if (res.ok && res.r.m3u8 && !fallback) fallback = { s, r: res.r };
        markPick(s, 'failed', res.ok ? (res.r.status === 'not-live' ? 'not live yet' : 'did not verify') : short(res.message));
      }
      converting = false;
      if (fallback) {
        rowSrc(g, `${fallback.s.name} did not verify, playing it anyway`, 'warn');
        toast('No stream verified; trying the best unverified one');
        await playResolved(S, g, fallback.s, fallback.r, how);
        return;
      }
      rowSrc(g, 'None of the top three streams worked. Press More to try another by hand.', 'err');
    } finally { converting = false; setRowBusy(g, false); }
  };
  // One chosen stream: resolve it and play whatever comes back.
  const playOne = async (S, g, s, how) => {
    if (converting) { toast('Already converting something. Give it a few seconds.'); return; }
    if (how === 'cast' && !pickedDevice()) { castNote('Pick a TV first.', 'err'); return; }
    converting = true; setRowBusy(g, true);
    markPick(s, 'busy', 'trying'); rowSrc(g, `Trying ${s.name}`, '', true);
    try {
      const res = await resolvePage(s.url, (m) => markPick(s, 'busy', short(m).slice(0, 48)));
      converting = false;
      if (!res.ok || !res.r.m3u8) { markPick(s, 'failed', res.ok ? 'no stream found' : short(res.message)); rowSrc(g, `${s.name}: ${res.ok ? 'no stream found' : res.message}`, 'err'); return; }
      markPick(s, 'ok', res.r.verified ? 'verified' : 'unverified, trying anyway');
      rowSrc(g, `${s.name} · ${how === 'cast' ? 'casting' : 'playing in mpv'}`, res.r.verified ? 'ok' : 'warn');
      await playResolved(S, g, s, res.r, how);
    } finally { converting = false; setRowBusy(g, false); }
  };

  // ---- betting. A local engine does the math; this only draws the board it
  // sends. The nav item and the Bet buttons stay hidden until it answers.
  const BOOKS = [['underdog', 'Underdog'], ['draftkings', 'DraftKings'], ['fanduel', 'FanDuel']];
  const TIERS = [['safe', 'Safe'], ['value', 'Best value'], ['aggressive', 'Aggressive']];
  const bets = { up: false, board: null, busy: false, note: '' };
  let book = 'underdog';
  try { const saved = localStorage.getItem('book'); if (BOOKS.some(([k]) => k === saved)) book = saved; } catch {}
  let betOpen = null; // { find, title } while the Bet window is open
  const pct = (v) => `${(v * 100).toFixed(1)}%`;
  const signed = (v, unit = '%') => `${v >= 0 ? '+' : '-'}${Math.abs(v * 100).toFixed(1)}${unit}`;
  const american = (p) => `${p > 0 ? '+' : ''}${p}`;
  const kickLabel = (iso) => new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const minsOld = (iso) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  const ageText = (m) => (m < 1 ? 'just pulled' : m < 60 ? `${m} min old` : m < 2880 ? `${Math.round(m / 60)} h old` : `${Math.round(m / 1440)} d old`);
  // A final call is lines half an hour old at most with kickoff inside the hour.
  // The engine's 2025 test only found an edge that late; anything earlier is a preview.
  const callOf = (pulled, kickoff) => {
    const toKick = Date.parse(kickoff) - Date.now();
    if (toKick <= 0) return { cls: 'badge off', text: 'Kicked off', tip: 'These were the last picks before kickoff.' };
    if (minsOld(pulled) <= 30 && toKick <= 3600000) return { cls: 'badge ok', text: 'Final call', tip: 'Fresh lines, close to kickoff. This is the window the 2025 test was run on.' };
    return { cls: 'badge warn', text: 'Early look', tip: 'Refresh inside the last hour before kickoff. Earlier than that, the 2025 test found no edge.' };
  };
  const stripInto = (box, pulled, kickoff, parts, hint = true) => {
    box.innerHTML = '';
    const c = callOf(pulled, kickoff);
    const tag = el('span', c.cls, c.text); tag.title = c.tip;
    box.appendChild(tag);
    for (const p of parts.filter(Boolean)) box.appendChild(el('span', '', p));
    if (hint && c.text === 'Early look') box.appendChild(el('span', 'hint', c.tip));
  };
  // The gauge runs from 40% to 70%, where every leg on the board sits. The tick is the leg's break-even.
  const gaugeAt = (p) => `${Math.max(0, Math.min(1, (p - 0.4) / 0.3)) * 100}%`;
  const evenOf = (g) => (g.price == null ? bets.board.underdog_floor : g.price > 0 ? 100 / (g.price + 100) : -g.price / (100 - g.price));
  const legRow = (g, full) => {
    const row = el('div', 'leg' + (g.ok && g.edge > 0 ? '' : ' off')); // green is for legs that clear their break-even
    const top = el('div', 'leg-top');
    const who = el('div', 'who', g.player); who.appendChild(el('small', '', [g.team, g.position].filter(Boolean).join(' ')));
    const win = el('div', 'win', pct(g.win)); win.appendChild(el('small', '', 'win')); win.title = 'Chance this leg wins';
    top.append(who, win, el('div', 'what', g.label + (g.price != null ? ` at ${american(g.price)}` : '')));
    const gauge = el('div', 'gauge'); gauge.setAttribute('aria-hidden', 'true');
    const fill = el('span', 'fill'), tick = el('span', 'tick'); tick.style.left = gaugeAt(evenOf(g));
    gauge.append(fill, tick);
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = gaugeAt(g.win); }));
    row.append(top, gauge);
    if (!full) return row;
    const nums = el('div', 'leg-nums');
    const num = (k, v) => { const s = el('span', '', k + ' '); s.appendChild(el('b', '', v)); nums.appendChild(s); };
    num('Market', pct(g.market));
    num('Our model', g.model == null ? 'none' : pct(g.model));
    num('Break-even', pct(evenOf(g)));
    if (g.price == null) num('Edge', signed(g.edge, ' pts')); else num('Expected', signed(g.edge));
    num('Sportsbooks', String(g.books));
    row.appendChild(nums);
    for (const f of g.flags || []) row.appendChild(el('div', 'flag', f));
    if (g.reasons && g.reasons.length) {
      const d = el('details'); d.appendChild(el('summary', '', 'Why the model says so'));
      const ul = el('ul'); for (const r of g.reasons) ul.appendChild(el('li', '', r));
      d.appendChild(ul); row.appendChild(d);
    }
    return row;
  };
  const tierCards = (tiers, proven) => {
    const wrap = el('div', 'tiers');
    if (!tiers || tiers.why) {
      const c = el('div', 'tier none');
      c.append(el('div', 'kind', 'No bet'), el('p', '', (tiers && tiers.why) || 'Nothing here has an edge.'));
      wrap.appendChild(c); return wrap;
    }
    TIERS.forEach(([key, title], i) => {
      const e = tiers[key];
      const c = el('article', `tier ${key}`); c.style.setProperty('--i', i);
      const side = el('div', 'tier-side');
      const name = el('div', 'tier-name'); name.append(el('i'), document.createTextNode(title));
      side.appendChild(name);
      if (!e) { c.classList.add('none'); side.append(el('div', 'kind', 'None'), el('p', '', 'Nothing qualifies for this slot.')); c.appendChild(side); wrap.appendChild(c); return; }
      side.appendChild(el('div', 'kind', e.kind));
      const pays = el('div', 'pays'); pays.append(el('small', '', 'Pays'), document.createTextNode(e.pays));
      const nums = el('div', 'nums');
      const num = (k, v, tip) => { const d = el('div'); d.append(el('small', '', k), el('b', '', v)); if (tip) d.title = tip; nums.appendChild(d); };
      num('All win', pct(e.chance), 'Chance every leg wins');
      num('Expected', signed(e.ev), 'Average return per dollar staked, if the win chances are right');
      if (e.cash > e.chance + 0.0005) num('Stake back or more', pct(e.cash), 'Chance the entry pays at least what it cost');
      side.append(pays, nums);
      if (!proven) { const b = el('span', 'badge warn', 'Not proven'); b.title = 'On 2025 closing prices this method did not show a profit at sportsbooks. Paper only.'; side.appendChild(b); }
      const legs = el('div', 'legs'); for (const g of e.legs) legs.appendChild(legRow(g, false));
      c.append(side, legs);
      const foot = [e.terms, e.need, e.apart != null ? `If these legs had nothing to do with each other they would all win ${pct(e.apart)}. Measured together: ${pct(e.chance)}.` : null].filter(Boolean);
      if (foot.length) { const f = el('div', 'tier-foot'); for (const line of foot) f.appendChild(el('div', '', line)); c.appendChild(f); }
      wrap.appendChild(c);
    });
    return wrap;
  };
  const betsStrip = () => {
    const b = bets.board;
    if (!b || !b.games || !b.games.length) { $('bets-strip').innerHTML = ''; return; }
    const hurt = Object.entries(b.injuries || {}).map(([k, n]) => `${n} ${k.toLowerCase()}`).join(', ');
    // The badge is about the next kickoff, so the age shown is that window's lines.
    const pulled = b.window.lines_pulled || b.lines_pulled;
    stripInto($('bets-strip'), pulled, b.window.kickoff, [`Week ${b.week}`, `Next kickoff ${kickLabel(b.window.kickoff)}`, `Its lines are ${ageText(minsOld(pulled))}`, hurt && `Injury report: ${hurt}`, b.credits_left != null && `${b.credits_left.toLocaleString()} credits left`], false); // the notes under it already say when to refresh
  };
  const renderBets = () => {
    document.querySelectorAll('.books .chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.book === book)));
    if (view !== 'betting') return;
    const root = $('bets'), strip = $('bets-strip'); root.innerHTML = ''; strip.innerHTML = '';
    const b = bets.board;
    if (!b || !b.games || !b.games.length) {
      const e = el('div', 'empty');
      e.append(el('h2', '', 'No lines yet'), el('p', '', (b && b.notes && b.notes[0]) || bets.note || 'Press Refresh lines to pull the next kickoff.'));
      root.appendChild(e); return;
    }
    const B = b.books[book], name = BOOKS.find(([k]) => k === book)[1];
    betsStrip();
    if (b.notes && b.notes.length) { const ul = el('ul', 'notes'); for (const n of b.notes) ul.appendChild(el('li', '', n)); root.appendChild(ul); }
    root.append(sectionHead('Next kickoff', `${b.window.games} game${b.window.games === 1 ? '' : 's'} · ${kickLabel(b.window.kickoff)}`, false), tierCards(B && B.window, B && B.proven));
    root.append(sectionHead('Whole week', `${b.games.length} games · ${B ? B.legs : 0} ${name} legs priced`, false), tierCards(B && B.week, B && B.proven));
    root.appendChild(sectionHead('By game', String(b.games.length), false));
    const rows = el('div', 'rows bets');
    b.games.forEach((g, i) => {
      const row = el('div', 'row'); row.style.setProperty('--i', i);
      const part = g.books[book] || { legs: [] };
      const good = part.legs.filter((x) => x.ok && x.edge > 0);
      const teams = el('div', 'teams'); teams.append(document.createTextNode(nick(g.away) + ' '), el('small', '', 'at'), document.createTextNode(' ' + nick(g.home))); teams.title = `${g.away} at ${g.home}`;
      const src = el('div', 'src' + (good.length ? '' : ' quiet'));
      if (good.length) {
        const more = good.length === part.legs.length && good.length >= 10 ? ' or more' : '';
        src.append(el('b', '', `${good.length}${more} leg${good.length === 1 ? '' : 's'} with an edge`), document.createTextNode(` · best: ${good[0].player}, ${good[0].label} `), el('span', 'q', pct(good[0].win)));
      } else src.textContent = 'No leg with an edge';
      const main = el('div', 'main'); main.append(teams, src);
      const acts = el('div', 'acts');
      const btn = el('button', 'btn small', 'Bet'); btn.type = 'button'; btn.setAttribute('aria-label', `Best bets for ${g.away} at ${g.home}`);
      btn.addEventListener('click', () => openBet(() => (bets.board ? bets.board.games.find((x) => x.game_id === g.game_id) : null) || null, `${g.away} at ${g.home}`));
      acts.appendChild(btn);
      row.append(el('div', 'when', kickLabel(g.kickoff)), main, acts);
      rows.appendChild(row);
    });
    root.appendChild(rows);
  };
  // The sport board knows a game by its two teams; so does the engine's board.
  const betGame = (S, g) => {
    if (!bets.board || !bets.board.games || !g.home) return null;
    const t = teamsOf(S, g);
    const key = (a, h) => [norm(a), norm(h)].sort().join('|');
    const full = key(t.away, t.home), short2 = key(t.awayNick, t.homeNick);
    return bets.board.games.find((x) => key(x.away, x.home) === full) || bets.board.games.find((x) => key(nick(x.away), nick(x.home)) === short2) || null;
  };
  const betDlg = $('bet');
  const renderBet = () => {
    if (!betOpen) return;
    const g = betOpen.find();
    const body = $('bet-body'), strip = $('bet-strip'); body.innerHTML = ''; strip.innerHTML = '';
    $('bet-title').textContent = g ? `${g.away} at ${g.home}` : betOpen.title;
    $('bet-when').textContent = g ? kickLabel(g.kickoff) : 'Betting';
    if (!g) {
      const e = el('div', 'empty');
      e.append(el('h2', '', 'No pre-game lines for this game'), el('p', '', 'Lines are pulled before kickoff, for the games in the next kickoff window. Open Betting and press Refresh lines once this game is next up.'));
      const open = el('button', 'btn small', 'Open Betting'); open.type = 'button'; open.addEventListener('click', () => { betDlg.close(); go('betting'); });
      e.appendChild(open); body.appendChild(e); return;
    }
    stripInto(strip, g.lines_pulled, g.kickoff, [`Lines ${ageText(minsOld(g.lines_pulled))}`]);
    const part = g.books[book], B = bets.board.books[book], name = BOOKS.find(([k]) => k === book)[1];
    if (!part || !part.legs.length) {
      const e = el('div', 'empty');
      e.append(el('h2', '', `Nothing from ${name}`), el('p', '', `${name} had no player lines up for this game at the last pull.`));
      body.appendChild(e); return;
    }
    body.append(sectionHead('Best stacks in this game', undefined, false), tierCards(part.tiers, B && B.proven));
    const good = part.legs.filter((x) => x.ok && x.edge > 0).length;
    body.appendChild(sectionHead('Best single legs', `${good} with an edge of ${part.legs.length} shown`, false));
    const card = el('div', 'card legs'); for (const x of part.legs) card.appendChild(legRow(x, true));
    body.appendChild(card);
  };
  const openBet = (find, title) => { betOpen = { find, title }; renderBet(); if (!betDlg.open) betDlg.showModal(); betDlg.scrollTop = 0; };
  betDlg.addEventListener('close', () => { betOpen = null; });
  $('bet-close').addEventListener('click', () => betDlg.close());
  // A click on the dimmed area around the window closes it. The target check keeps
  // keyboard presses on a button inside (which report 0,0) from counting as outside.
  betDlg.addEventListener('click', (e) => { if (e.target !== betDlg) return; const r = betDlg.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) betDlg.close(); });
  document.querySelectorAll('.books').forEach((box) => {
    for (const [key, name] of BOOKS) {
      const c = el('button', 'chip', name); c.type = 'button'; c.dataset.book = key; c.setAttribute('aria-pressed', String(key === book));
      c.addEventListener('click', () => { book = key; try { localStorage.setItem('book', key); } catch {} renderBets(); renderBet(); });
      box.appendChild(c);
    }
  });
  const loadBets = async () => {
    try { bets.board = await api('/api/bets/board'); bets.note = ''; } catch (e) { bets.board = null; bets.note = e.message; }
    renderBets(); renderBet();
  };
  const checkBets = async () => {
    let h = { up: false };
    try { h = await api('/api/bets/health'); } catch {}
    const was = bets.up;
    bets.up = !!h.up;
    $('nav-betting').hidden = !bets.up;
    if (bets.up && !bets.busy && (!bets.board || bets.board.made !== h.made)) await loadBets();
    if (bets.up === was) return;
    if (L && L.league === 'nfl' && !converting) renderBoard(L);
    if (!bets.up && view === 'betting') go('home');
    if (!bets.up && betDlg.open) betDlg.close();
  };
  setInterval(() => { if (document.visibilityState === 'visible') checkBets(); }, 20000);
  // Ages and the Final call badge move with the clock.
  setInterval(() => { if (view === 'betting') betsStrip(); }, 60000);
  const refreshBets = async (scope) => {
    if (bets.busy) return;
    bets.busy = true;
    const out = $('bets-status'), btns = [$('bets-refresh'), $('bets-refresh-all')];
    btns.forEach((b) => { b.disabled = true; });
    note(out, scope === 'all' ? 'Pulling lines for every game this week. This takes a minute.' : 'Pulling lines for the next kickoff.', '', true);
    try {
      const b = await api('/api/bets/refresh', { scope });
      bets.board = b; bets.note = '';
      renderBets(); renderBet();
      const p = b.pulled;
      note(out, p ? `Pulled ${p.games} game${p.games === 1 ? '' : 's'}${p.spent != null ? ` for ${p.spent} credits` : ''}.` : 'Board rebuilt.', 'ok');
    } catch (e) { note(out, e.message, 'err'); }
    finally { bets.busy = false; btns.forEach((b) => { b.disabled = false; }); }
  };
  $('bets-refresh').addEventListener('click', () => refreshBets('next'));
  $('bets-refresh-all').addEventListener('click', () => refreshBets('all'));

  // ---- wiring
  convertBtn.addEventListener('click', doConvert);
  streamBtn.addEventListener('click', doStream);
  checkBtn.addEventListener('click', doCheck);
  urlIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.ctrlKey) { e.preventDefault(); doConvert(); } });
  urlIn.addEventListener('input', () => urlIn.classList.remove('bad'));
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); doStream(); } });
  [m3u8In, refIn].forEach((x) => x.addEventListener('input', renderCommand));
  $('paste').addEventListener('click', async () => {
    try { const t = (await navigator.clipboard.readText()).trim(); if (t) { urlIn.value = t; urlIn.classList.remove('bad'); doConvert(); } else toast('Clipboard is empty'); }
    catch { urlIn.focus(); toast('Clipboard blocked. Use Ctrl+V'); }
  });
  document.querySelectorAll('.copy').forEach((b) => b.addEventListener('click', async () => {
    const x = $(b.dataset.for);
    const text = x.value !== undefined ? x.value : x.textContent;
    if (!text.trim()) return toast('Nothing to copy');
    try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Copy failed'); }
  }));
  $('mpv-change').addEventListener('click', () => { $('mpv-edit').hidden = false; $('mpv-input').value = mpv.path || ''; $('mpv-input').focus(); });
  $('mpv-cancel').addEventListener('click', () => { $('mpv-edit').hidden = true; });
  $('mpv-save').addEventListener('click', async () => {
    try { const r = await api('/api/mpv', { path: $('mpv-input').value }); mpv = r.mpv; renderMpv(); renderCommand(); $('mpv-edit').hidden = true; toast(mpv.found ? 'mpv path saved' : 'Cleared'); }
    catch (e) { toast(e.message); }
  });
  $('mpv-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('mpv-save').click(); });
  $('quit').addEventListener('click', async () => { try { await api('/api/quit', {}); } catch {} document.body.innerHTML = '<p style="padding:40px;font-family:var(--mono);color:var(--muted)">StreamGrabber closed. You can shut this window.</p>'; setTimeout(() => window.close(), 300); });

  // Tells the server this window is open; it quits a few seconds after the last window goes away.
  new EventSource('/api/alive');

  // The first route waits for the engine check, so a saved Betting view can come back.
  checkBets().finally(route);
  scanDevices();
  api('/api/cast/status').then((s) => { if (s.casting) showCasting(true, `Casting to ${s.device}`); }).catch(() => {});
  loadState({ fill: true }).catch((e) => setStatus('Could not reach the local server: ' + e.message, 'err'));
})();
