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
    if (v === 'betting') { renderBets(); loadLive(); loadRecord(); }
    $('views').scrollTop = 0;
  };
  window.addEventListener('hashchange', route);
  // The Betting iframe asks for a view by hash: {type:'open', hash:'#/football'}.
  window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.type === 'open' && /^#\/[a-z]+$/.test(String(e.data.hash))) location.hash = e.data.hash; });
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
    if (status === 'final') {
      row.classList.add('done'); src.textContent = 'Game over'; src.classList.add('quiet');
      if (bets.up && S.league === 'nfl' && g.home && liveGame(S, g)) {
        const track = el('button', 'btn small', 'Bet'); track.type = 'button'; track.setAttribute('aria-label', `How the picks did for ${titleOf(S, g)}`);
        track.addEventListener('click', () => openBet(() => null, () => liveGame(S, g), titleOf(S, g)));
        acts.appendChild(track);
      }
      return row;
    }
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
      bet.addEventListener('click', () => openBet(() => betGame(S, g), () => liveGame(S, g), titleOf(S, g)));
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
  // The keys are the engine's. The first is the entry most likely to hit, the second the best expected return, the third the biggest payout.
  const TIERS = [['safe', 'Most likely'], ['value', 'Risky'], ['aggressive', 'Aggressive']];
  const bets = { up: false, board: null, busy: false, note: '', live: null, record: null };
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
    return { cls: 'badge warn', text: 'Early look', tip: 'Not a bet yet. Refresh inside the last hour before kickoff. Earlier than that, the 2025 test found no edge.' };
  };
  // The engine buys fresh lines half an hour before each kickoff and locks the picks. This is where that stands for one game.
  const span = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); if (s < 120) return `${s} s`; const m = Math.round(s / 60); return m < 120 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
  const DUE_FOR = 6 * 60000; // the pull and the rebuild take a minute or two; after this it did not happen
  const finalClock = (g) => {
    const c = callOf(g.lines_pulled, g.kickoff);
    if (c.text === 'Final call') return { ...c, tip: `Lines pulled at ${new Date(g.lines_pulled).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}. Fresh until kickoff. This is the window the 2025 test was run on.` };
    if (c.text !== 'Early look' || !g.final_call_at) return c;
    if (!bets.board || bets.board.final_auto === false) return { ...c, tip: 'Automatic final call is off. Refresh inside the last hour before kickoff.' };
    const left = Date.parse(g.final_call_at) - Date.now();
    if (g.final_call_error) return { cls: 'badge bad', text: 'Final call missed', tip: `${g.final_call_error}. Press Refresh lines.` };
    if (left > 0) return { cls: 'badge warn', text: `Final call in ${span(left)}`, tip: 'Not a bet yet. Fresh lines are bought 30 minutes before kickoff and the picks are locked then. Earlier than that, the 2025 test found no edge.', due: left < 60000, far: left > 3600000 };
    if (left > -DUE_FOR) return { cls: 'badge warn', text: 'Final call due', tip: 'Buying fresh lines now.', due: true };
    return { cls: 'badge bad', text: 'Final call missed', tip: 'The app was not open in time. Press Refresh lines.' };
  };
  // A clock is any node with data-fc: a tag, and a sentence where there is room for one.
  const landed = new Map(); // game to the last tag shown, so the change to Final call can be seen
  const setClock = (node, g) => {
    const c = finalClock(g), tag = node.querySelector('.fc-tag'), say = node.querySelector('.fc-say');
    const cls = `fc-tag ${node.dataset.fc === 'row' ? (c.far ? 'tone off' : c.cls.replace('badge', 'tone')) : c.cls}`; // a row stays quiet until the last hour
    if (tag.textContent !== c.text) tag.textContent = c.text;
    if (tag.className !== cls) tag.className = cls;
    if (say && say.textContent !== c.tip) say.textContent = c.tip;
    const was = landed.get(g.game_id);
    if (c.text === 'Final call' && was && was !== 'Final call') { node.classList.remove('landed'); void node.offsetWidth; node.classList.add('landed'); }
    return c;
  };
  const clockNode = (g, kind) => {
    const d = el(kind === 'row' ? 'small' : 'div', kind === 'row' ? 'fc' : 'call-line');
    d.dataset.fc = kind; d.dataset.game = g.game_id;
    d.appendChild(el('span', 'fc-tag'));
    if (kind !== 'row') d.appendChild(el('span', 'fc-say'));
    setClock(d, g);
    return d;
  };
  // Right now, in a sentence: is there anything to bet, and when the next final call is.
  const setVerdict = (box, g) => {
    const c = finalClock(g), waiting = c.text.startsWith('Final call in');
    const say = c.text === 'Final call' ? ['The final call is in.', `${c.tip} The picks for ${nick(g.away)} at ${nick(g.home)} are locked.`]
      : waiting ? [`Nothing to bet for ${span(Date.parse(g.final_call_at) - Date.now())}.`, 'Fresh lines are bought 30 minutes before each kickoff and the picks lock then. What is below is the card as it stands today. It will change.']
        : c.text === 'Final call due' ? ['Buying fresh lines now.', 'The picks lock in a minute or two.']
          : c.text === 'Final call missed' ? ['The final call was missed.', c.tip]
            : c.text === 'Kicked off' ? ['The next game has kicked off.', c.tip] : ['Not a bet yet.', c.tip];
    const tag = waiting ? `Next final call ${kickLabel(g.final_call_at)}` : c.text;
    const h = box.querySelector('h2'), p = box.querySelector('p'), b = box.querySelector('.badge');
    if (h.textContent !== say[0]) h.textContent = say[0];
    if (p.textContent !== say[1]) p.textContent = say[1];
    if (b.textContent !== tag) b.textContent = tag;
    if (b.className !== c.cls) b.className = c.cls;
  };
  const verdictNode = (g) => {
    const box = el('div', 'verdict'); box.dataset.verdict = g.game_id;
    const left = el('div'); left.append(el('span', 'eyebrow', 'Right now'), el('h2'), el('p'));
    box.append(left, el('span', 'badge')); setVerdict(box, g);
    return box;
  };
  let clockAsk = 0;
  const paintClocks = () => {
    const games = (bets.board && bets.board.games) || [];
    for (const n of document.querySelectorAll('[data-verdict]')) { const g = games.find((x) => x.game_id === n.dataset.verdict); if (g) setVerdict(n, g); }
    let due = false;
    const now = new Map();
    for (const n of document.querySelectorAll('[data-fc]')) {
      const g = games.find((x) => x.game_id === n.dataset.game);
      if (!g) continue;
      const c = setClock(n, g);
      now.set(g.game_id, c.text); due = due || !!c.due;
    }
    for (const [id, text] of now) landed.set(id, text);
    // While a final call is being made, ask for the new board more often than every 20 seconds.
    if (due && Date.now() - clockAsk > 5000) { clockAsk = Date.now(); checkBets(); }
  };
  // The call first, in a sentence, then the facts it rests on.
  const callLine = (cls, tag, say) => { const d = el('div', 'call-line'); d.append(el('span', cls, tag), el('span', '', say)); return d; };
  const stripInto = (box, game, parts, name, proven) => {
    box.innerHTML = '';
    box.appendChild(clockNode(game, 'line'));
    if (!proven) box.appendChild(callLine('badge warn', 'Not proven', `${name} picks are for paper only. On 2025 closing prices this method showed no profit there.`));
    const meta = el('div', 'meta');
    for (const p of parts.filter(Boolean)) meta.appendChild(el('span', '', p));
    box.appendChild(meta);
  };
  // The gauge runs from 40% to 70%, where every leg on the board sits. The tick is the leg's break-even.
  const gaugeAt = (p) => `${Math.max(0, Math.min(1, (p - 0.4) / 0.3)) * 100}%`;
  const floorOf = () => (bets.board && bets.board.underdog_floor) || (bets.live && bets.live.games[0] && bets.live.games[0].underdog_floor) || 0.54;
  const evenOf = (g) => (g.price == null ? floorOf() : g.price > 0 ? 100 / (g.price + 100) : -g.price / (100 - g.price));
  const good = (g) => g.ok && g.edge > 0; // green is for picks that clear their break-even
  const kickOf = (g) => { const x = [...((bets.board && bets.board.games) || []), ...((bets.live && bets.live.games) || [])].find((y) => y.game_id === g.game_id); return x ? kickLabel(x.kickoff) : ''; };
  const legWhere = (g) => [[g.team, g.position].filter(Boolean).join(' '), g.opponent && `vs ${g.opponent}`, kickOf(g)].filter(Boolean).join(' · ');
  const arrow = (g) => el('i', `arw ${g.side === 'under' ? 'down' : 'up'}`);
  // "Lower 16.5 carries" as the parts a pick card shows: the number, the stat, and the two sides.
  const sidesOf = (g) => {
    if (g.stat === 'anytime_td') return { num: 'TD', stat: 'Anytime touchdown', sides: [['Scores', true]] };
    const stat = g.label.replace(/^\S+\s+\S+\s+/, '');
    const words = g.price == null ? ['Higher', 'Lower'] : ['Over', 'Under'];
    return { num: String(g.line), stat: stat.charAt(0).toUpperCase() + stat.slice(1), sides: [[words[0], g.side === 'over'], [words[1], g.side === 'under']] };
  };
  const gaugeOf = (g) => {
    const gauge = el('div', 'gauge'); gauge.setAttribute('aria-hidden', 'true');
    const fill = el('span', 'fill'), tick = el('span', 'tick'); tick.style.left = gaugeAt(evenOf(g));
    gauge.append(fill, tick);
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = gaugeAt(g.win); }));
    return gauge;
  };

  // Once the game is on, a pick carries what the player has so far. Won and lost
  // are only said when they cannot change; until then it is ahead or behind on pace.
  const STATES = {
    won: ['Won', 'badge ok', 'Settled. This cannot change.'], lost: ['Lost', 'badge bad', 'Settled. This cannot change.'],
    push: ['Push', 'badge off', 'Landed on the number. Stake back.'], ahead: ['Ahead', 'badge ok', 'On pace to win. Not settled until the game ends.'],
    behind: ['Behind', 'badge warn', 'On pace to lose. Not settled until the game ends.'], open: ['Open', 'badge off', 'Too early to say.'],
    none: ['Did not play', 'badge off', 'No snaps in this game. Books void a pick on a player who did not play.'],
    wait: ['Waiting on snaps', 'badge off', 'No line in the box score. He counts as 0 if he played and the pick is void if he did not. The snap counts settle it, usually by Tuesday.'],
  };
  const stateBadge = (lv) => { const [text, cls, tip] = STATES[lv.state] || STATES.open; const b = el('span', cls, text); b.title = tip; return b; };
  const fmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  const done = (lv) => ['won', 'lost', 'push', 'none'].includes(lv.state);
  const haveText = (g) => {
    const lv = g.live;
    if (g.kind === 'game') { // a moneyline, spread or total: the score, not a player's stat
      if (lv.have == null) return '';
      if (g.stat === 'total') return `${lv.have} points ${done(lv) ? 'at the end' : 'so far'}`;
      const by = Math.abs(lv.have), team = nick(g.label.replace(/ to win$| [+-][\d.]+$/, ''));
      if (!by) return done(lv) ? `${team} tied` : 'Tied';
      return done(lv) ? `${team} ${lv.have > 0 ? 'won' : 'lost'} by ${by}` : `${team} ${lv.have > 0 ? 'up' : 'down'} ${by}`;
    }
    if (lv.have == null) return 'Nothing in the box score';
    if (g.stat === 'anytime_td') return lv.have >= 1 ? 'Scored' : done(lv) ? 'No touchdown' : 'No touchdown yet';
    return `${fmt(lv.have)} ${lv.pace == null && done(lv) ? 'at the end' : 'so far'}`;
  };
  const paceText = (g) => (g.live.pace != null && g.stat !== 'anytime_td' && !done(g.live) ? `On pace for ${fmt(g.live.pace)}` : '');
  const nowBlock = (g, still) => {
    const lv = g.live, box = el('div', `now ${lv.state}`);
    const top = el('div', 'now-top'); const left = el('span');
    if (lv.have != null && g.stat !== 'anytime_td') { left.append(el('b', '', fmt(lv.have)), document.createTextNode(lv.pace == null && done(lv) ? 'at the end' : 'so far')); } else left.textContent = haveText(g);
    top.append(left); box.appendChild(top);
    if (lv.have != null && g.stat !== 'anytime_td') {
      const max = Math.max(g.line * 1.5, lv.have * 1.1, 1), at = `${Math.max(0, Math.min(1, lv.have / max)) * 100}%`;
      const meter = el('div', 'meter'); meter.setAttribute('role', 'img'); meter.setAttribute('aria-label', `${fmt(lv.have)} against a line of ${g.line}`);
      const fill = el('span', 'fill'), tick = el('span', 'tick'); tick.style.left = `${(g.line / max) * 100}%`;
      meter.append(fill, tick); box.appendChild(meter);
      if (still) fill.style.width = at; else requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = at; }));
      const pace = paceText(g); if (pace) box.appendChild(el('div', 'meta', `${pace} against a line of ${g.line}`));
    }
    return box;
  };
  const tallyText = (r) => [['won', 'won'], ['lost', 'lost'], ['push', 'push'], ['none', 'did not play'], ['open', 'open']].filter(([k]) => r[k]).map(([k, w]) => `${r[k]} ${w}`).join(' · ');
  // The live block for any pick, from the live payload by game, book, player, stat and line. The engine grades
  // the side it took; when this pick is the other side the state flips. Null before kickoff.
  const FLIP = { won: 'lost', lost: 'won', ahead: 'behind', behind: 'ahead' };
  const liveOf = (g) => {
    if (g.live) return g.live;
    const lg = bets.live && bets.live.games ? bets.live.games.find((x) => x.game_id === g.game_id) : null;
    if (!lg || phaseOf(lg) === 'wait') return null;
    const part = lg.books && lg.books[g.book || book]; if (!part) return null;
    const same = (x) => x.player_id === g.player_id && x.stat === g.stat && x.line === g.line && (x.kind || 'prop') === (g.kind || 'prop');
    const hit = (part.legs || []).find(same) || (part.lines || []).find(same);
    if (!hit || !hit.live) return null;
    if (hit.side === g.side) return hit.live;
    if (g.kind === 'game') return null; // a spread's lead is the other team's deficit; not worth flipping
    return { ...hit.live, state: FLIP[hit.live.state] || hit.live.state };
  };
  const nowLine = (g, lv) => { const n = el('div', 'now-line'), x = { ...g, live: lv }; n.append(stateBadge(lv), document.createTextNode([haveText(x), paceText(x)].filter(Boolean).join(' · '))); return n; };

  // A game that has kicked off: 'in', 'post', or 'wait' while there is no score to grade against.
  const phaseOf = (g) => (g.live && g.live.state !== 'pre' ? g.live.state : 'wait');
  const STAND = [['won', 'won'], ['ahead', 'ahead'], ['open', 'open'], ['wait', 'waiting on snaps'], ['behind', 'behind'], ['lost', 'lost'], ['push', 'push'], ['none', 'did not play']];
  let moved = new Set(); // scores that changed on the last check, so the number can land
  // The scoreboard: the state of the game, then each team with its score. The team behind is dimmed.
  const scoreBox = (g) => {
    const lv = g.live, ph = phaseOf(g), box = el('div', `score ${ph}`), st = el('div', 'score-state');
    if (ph === 'in') { const l = el('span', 'live-tag'); l.append(el('i'), document.createTextNode('Live')); st.append(l, el('span', 'clock', lv.detail.replace(' - ', ' · '))); }
    else if (ph === 'post') st.appendChild(el('span', 'final-tag', 'Final'));
    else st.append(el('span', 'wait-tag', 'No score yet'), el('span', 'clock', `Kickoff ${kickLabel(g.kickoff)}`));
    box.appendChild(st);
    const lead = ph === 'wait' ? 0 : Math.sign(lv.home.score - lv.away.score);
    for (const [side, sign] of [['away', -1], ['home', 1]]) {
      const r = el('div', 'score-row' + (lead === sign ? ' lead' : lead ? ' trail' : ''));
      const tm = el('span', 'tm', nick(g[side])); if (lv && lv[side]) tm.appendChild(el('small', '', lv[side].abbr));
      const pts = el('b', moved.has(g.game_id + side) ? 'pop' : '', ph === 'wait' ? '' : String(lv[side].score));
      r.append(tm, pts); box.appendChild(r);
    }
    return box;
  };
  // How the picks with an edge stand: one line to read, a bar split by state, and the counts.
  const standBox = (legs, ph, still) => {
    const box = el('div', 'stand'), n = legs.length, say = el('div', 'say');
    box.append(el('span', 'eyebrow', 'Picks with an edge'), say);
    if (!n) { say.textContent = 'None before kickoff'; return box; }
    if (ph === 'wait') { say.append(el('b', '', String(n)), document.createTextNode('waiting on the score')); return box; }
    const t = {}; for (const g of legs) { const s = STATES[g.live.state] ? g.live.state : 'open'; t[s] = (t[s] || 0) + 1; }
    say.append(el('b', '', String((t.won || 0) + (ph === 'post' ? 0 : t.ahead || 0))), document.createTextNode(`of ${n} ${ph === 'post' ? 'won' : 'on pace'}`));
    const shown = STAND.filter(([k]) => t[k]);
    const bar = el('div', 'bar' + (still ? ' still' : '')); bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', shown.map(([k, w]) => `${t[k]} ${w}`).join(', '));
    const keys = el('div', 'keys');
    for (const [k, w] of shown) { const s = el('span', k); s.style.flexGrow = String(t[k]); bar.appendChild(s); keys.appendChild(el('span', k, `${t[k]} ${w}`)); }
    box.append(bar, keys);
    return box;
  };
  // One pick on a game card: who and what, what he has, and where it stands.
  const pickLine = (g, ph) => {
    const lv = ph === 'wait' ? null : g.live, r = el('div', 'pl');
    const t = el('span', 't'); t.append(el('b', '', g.kind === 'game' ? g.player : lastName(g.player)), document.createTextNode(' '), el('span', '', g.label + (g.price != null ? ` ${american(g.price)}` : '')));
    r.appendChild(t);
    if (lv) {
      const v = el('span', 'v', haveText(g)); v.title = paceText(g);
      r.append(v, stateBadge(lv));
    }
    return r;
  };
  // A stack is lost once one pick loses, and won only when none is left open.
  const stackState = (r) => (r.lost ? ['Lost', 'badge bad'] : r.open ? ['Alive', 'badge off'] : r.won ? ['Won', 'badge ok'] : ['Void', 'badge off']);
  const stackLine = (tiers) => {
    if (!tiers || tiers.why) return null;
    const line = el('div', 'stk'), seen = new Set(); line.appendChild(el('span', 'eyebrow', 'Stacks'));
    for (const [key, title] of TIERS) {
      const e = tiers[key], k = legKey(e); if (!e || !e.live || seen.has(k)) continue; seen.add(k);
      const [word, cls] = stackState(e.live), s = el('span', 'stk-i');
      s.append(document.createTextNode(title + ' '), el('span', cls, word === 'Alive' && e.live.won ? `Alive · ${e.live.won} of ${e.legs.length} in` : word)); line.appendChild(s);
    }
    return line.children.length > 1 ? line : null;
  };
  const CARD_PICKS = 5; // picks listed on a game card; the rest are in its window
  const gameCard = (g, i, still) => {
    const part = g.books[book] || { legs: [] }, ph = phaseOf(g), picks = part.legs.filter(good);
    const c = el('article', `gm ${ph}`); c.style.setProperty('--i', Math.min(i, 10));
    c.appendChild(scoreBox(g));
    if (g.error) c.appendChild(el('p', 'gm-note warn', 'ESPN did not answer for this game. The picks are shown as they were made.'));
    c.appendChild(standBox(picks, ph, still));
    if (picks.length) {
      const list = el('div', 'pls'); picks.slice(0, CARD_PICKS).forEach((x) => list.appendChild(pickLine(x, ph))); c.appendChild(list);
      if (picks.length > CARD_PICKS) c.appendChild(el('p', 'gm-note', `And ${picks.length - CARD_PICKS} more in the full view.`));
    }
    const stacks = ph === 'wait' ? null : stackLine(part.tiers); if (stacks) c.appendChild(stacks);
    const btn = el('button', 'btn small', ph === 'in' ? 'Track live' : ph === 'post' ? 'Full result' : 'See the picks'); btn.type = 'button';
    btn.setAttribute('aria-label', `${btn.textContent}: ${g.away} at ${g.home}`);
    btn.addEventListener('click', () => openBet(() => null, () => ((bets.live && bets.live.games) || []).find((x) => x.game_id === g.game_id) || null, `${g.away} at ${g.home}`));
    const foot = el('div', 'gm-foot'); foot.appendChild(btn); c.appendChild(foot);
    return c;
  };
  // The games that have kicked off, as cards: live ones first, then those with no score yet, then the finished.
  let onSeen = '';
  const paintInPlay = (top) => {
    const rank = { in: 0, wait: 1, post: 2 }, ht = bets.live.halftime;
    const on = bets.live.games.map((g, i) => [g, i]).sort((a, b) => rank[phaseOf(a[0])] - rank[phaseOf(b[0])] || a[1] - b[1]).map(([g]) => g);
    const seen = on.map((g) => g.game_id).join() + book, still = seen === onSeen; onSeen = seen;
    top.innerHTML = ''; top.classList.toggle('still', still);
    const count = [['in', 'live'], ['wait', 'no score yet'], ['post', 'final']].map(([k, w]) => [on.filter((g) => phaseOf(g) === k).length, w]).filter(([n]) => n);
    top.appendChild(sectionHead('In play and finished', count.map(([n, w]) => `${n} ${w}`).join(' · '), on.some((g) => phaseOf(g) === 'in')));
    const grid = el('div', 'games'); on.forEach((g, i) => grid.appendChild(gameCard(g, i, still))); top.appendChild(grid);
    if (ht) top.appendChild(el('p', 'gm-note', `Halftime test ${ht.on ? 'on' : 'off'} · ${ht.games} game${ht.games === 1 ? '' : 's'} recorded`));
  };
  // A pick in a game's window once the game is on: where it stands first, the reasoning behind a click.
  const resOpen = new Set();
  const resRow = (g, i, still, ph) => {
    const ok = good(g), lv = ph === 'wait' ? null : g.live, key = pickKey(g);
    const d = el('details', `res ${lv ? lv.state : 'wait'}` + (ok ? '' : ' off')); d.style.setProperty('--i', Math.min(i, 10)); d.open = resOpen.has(key);
    d.addEventListener('toggle', () => { if (d.open) resOpen.add(key); else resOpen.delete(key); });
    const sum = el('summary');
    const who = el('div', 'res-who'); who.append(el('b', '', g.player), el('small', '', [[g.team, g.position].filter(Boolean).join(' '), g.status].filter(Boolean).join(' · ')));
    const pick = el('div', 'res-pick'); if (!(g.kind === 'game' && g.stat !== 'total')) pick.appendChild(arrow(g));
    pick.appendChild(el('span', '', g.label + (g.price != null ? ` ${american(g.price)}` : '')));
    const pre = el('div', 'res-pre'); pre.append(el('b', '', pct(g.win)), el('small', '', 'pre-game chance')); pre.title = 'The chance this pick wins, as it stood before kickoff';
    const chev = el('i', 'chev'); chev.setAttribute('aria-hidden', 'true');
    sum.append(lv ? stateBadge(lv) : el('span', 'badge off', 'Waiting'), who, pick, lv ? nowBlock(g, still) : el('div', 'now'), pre, chev);
    const more = el('div', 'res-more');
    const edge = ok ? (g.price == null ? `${signed(g.edge, ' pts')} over break-even` : `${signed(g.edge)} expected`) : g.ok ? 'Below break-even' : 'Left out';
    more.appendChild(el('div', '', [`Market ${pct(g.market)}`, `Model ${g.model == null ? 'none' : pct(g.model)}`, `Needs ${pct(evenOf(g))}`, `${g.books} sportsbook${g.books === 1 ? '' : 's'}`, edge].join(' · ')));
    for (const f of g.flags || []) more.appendChild(el('div', 'flag', f));
    if (g.reasons && g.reasons.length) { const ul = el('ul'); for (const r of g.reasons) ul.appendChild(el('li', '', r)); more.appendChild(ul); }
    d.append(sum, more);
    return d;
  };

  // One stake for every slip, so "pays" is in dollars.
  let stake = 10;
  try { const s = Number(localStorage.getItem('stake')); if (s >= 1) stake = s; } catch {}
  const money = (v) => `$${v.toLocaleString(undefined, { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`;
  const paintStake = () => {
    document.querySelectorAll('[data-top]').forEach((n) => { n.textContent = money(stake * Number(n.dataset.top)); });
    document.querySelectorAll('[data-ev]').forEach((n) => { const ev = Number(n.dataset.ev); n.textContent = `${ev >= 0 ? '+' : '-'}${money(Math.abs(ev) * stake)} per entry`; });
    document.querySelectorAll('[data-stake]').forEach((n) => { n.textContent = money(stake); });
    document.querySelectorAll('.stake:not(.bankroll) input').forEach((i) => { if (i !== document.activeElement) i.value = String(stake); });
    document.querySelectorAll('.bankroll input').forEach((i) => { if (i !== document.activeElement) i.value = bankroll ? String(bankroll) : ''; });
    document.querySelectorAll('[data-share]').forEach((n) => {
      const s = Number(n.dataset.share), share = `${(s * 100).toFixed(1)}%`;
      n.textContent = !(s > 0) ? 'None' : !bankroll ? share : bankroll * s < 1 ? '<$1' : money(Math.round(bankroll * s));
      const sub = n.nextElementSibling; if (sub && sub.tagName === 'I') sub.textContent = !(s > 0) ? 'no edge' : bankroll ? `${share} of bankroll` : 'of bankroll';
    });
  };
  // The engine suggests a share of the bankroll for each bet. With a bankroll typed in, that share shows in dollars.
  let bankroll = 0;
  try { const b = Number(localStorage.getItem('bankroll')); if (b >= 1) bankroll = b; } catch {}
  const SHARE_TIP = 'Suggested stake: a quarter of the Kelly stake, never more than 2% of the bankroll. It is only as good as the win chances.';
  const bankrollBox = () => {
    const l = el('label', 'stake bankroll', 'Bankroll $'); l.title = 'What you have set aside to bet with. It stays on this PC.';
    const i = el('input'); i.type = 'number'; i.min = '0'; i.step = '10'; i.inputMode = 'decimal'; i.placeholder = 'none'; i.value = bankroll ? String(bankroll) : '';
    i.addEventListener('input', () => { const v = Number(i.value); bankroll = v >= 1 ? v : 0; try { localStorage.setItem('bankroll', String(bankroll)); } catch {} paintStake(); });
    l.appendChild(i);
    return l;
  };
  const stakeBox = () => {
    const l = el('label', 'stake', 'Stake $');
    const i = el('input'); i.type = 'number'; i.min = '1'; i.step = '1'; i.inputMode = 'decimal'; i.value = String(stake);
    i.addEventListener('input', () => { const v = Number(i.value); if (!(v >= 1)) return; stake = v; try { localStorage.setItem('stake', String(v)); } catch {} paintStake(); });
    l.appendChild(i);
    return l;
  };

  // The game page's board: every line the book priced, one slot per player, the two offenses side by side.
  const STAT_WORD = { pass_yds: 'Passing yards', pass_tds: 'Passing TDs', rush_yds: 'Rushing yards', rush_attempts: 'Carries', receptions: 'Receptions', rec_yds: 'Receiving yards', anytime_td: 'Anytime TD' };
  const STAT_SHORT = { pass_yds: 'pass yds', pass_tds: 'pass TD', rush_yds: 'rush yds', rush_attempts: 'carries', receptions: 'rec', rec_yds: 'rec yds', anytime_td: 'anytime TD' };
  const STAT_ORDER = Object.keys(STAT_WORD);
  const BIG_LINE = { QB: 'pass_yds', RB: 'rush_yds', WR: 'rec_yds', TE: 'rec_yds' }; // ranks a position until the snap share is known
  const STARTERS = { QB: 1, RB: 2, WR: 3, TE: 1 };
  const POSITIONS = ['QB', 'RB', 'WR', 'TE'];
  const POSITION_WORDS = { QB: 'quarterback', RB: 'running back', WR: 'receiver', TE: 'tight end' };
  // Each team's accent, brightened for the dark theme and kept apart from the teams it meets most. ESPN's codes are aliased.
  const TEAM_COLOR = { ARI: '#e0405f', ATL: '#ff6b6b', BAL: '#b39ddb', BUF: '#4f8dff', CAR: '#2fb7ee', CHI: '#f0862f', CIN: '#ff6a1f', CLE: '#d49b6a', DAL: '#7aa7ff', DEN: '#ffa040', DET: '#3fa9f5', GB: '#f5c400', HOU: '#e8485e', IND: '#5577ff', JAX: '#1f9e8f', KC: '#f03a3a', LV: '#b8bfc9', LAC: '#36b2ff', LA: '#ffcf57', MIA: '#2bd8c6', MIN: '#8a5cf5', NE: '#e8505b', NO: '#e6c98a', NYG: '#3b6cff', NYJ: '#4caf50', PHI: '#1ea489', PIT: '#f7c948', SF: '#d4af5a', SEA: '#7fd54a', TB: '#e03a30', TEN: '#6fcbff', WAS: '#f2b134' };
  const TEAM_ALIAS = { LAR: 'LA', WSH: 'WAS', JAC: 'JAX' };
  const teamCode = (c) => TEAM_ALIAS[c] || c;
  const tinted = (node, code) => {
    const c = TEAM_COLOR[teamCode(code)]; if (!c) return node;
    node.style.setProperty('--tc', c); node.style.setProperty('--tc-soft', `rgba(${parseInt(c.slice(1, 3), 16)}, ${parseInt(c.slice(3, 5), 16)}, ${parseInt(c.slice(5, 7), 16)}, .16)`);
    return node;
  };
  const pct0 = (v) => `${Math.round(v * 100)}%`;
  // One line in a slot: the stat and our number, the line, both sides with the engine's side lit (green on an edge), and the count once the game is on.
  const lineCell = (g) => {
    const c = el('div', 'cell' + (good(g) ? ' edge' : g.ok ? '' : ' off'));
    const st = el('div', 'st'); st.appendChild(el('span', '', STAT_WORD[g.stat] || g.stat));
    const side = (mark, word, s, on) => { const x = el('div', 'cside' + (on ? ' on' : '')); x.append(el('span', 'ar', mark), el('span', '', word), el('span', 'pc', s ? pct0(s.win) : ''), el('span', 'pr', s && s.price != null ? american(s.price) : '')); return x; };
    const sides = el('div', 'csides');
    if (g.stat === 'anytime_td') sides.appendChild(side('●', 'Scores', g, true));
    else { const words = g.price == null ? ['Higher', 'Lower'] : ['Over', 'Under'], o = g.other; sides.append(side('▲', words[0], g.side === 'over' ? g : o, g.side === 'over'), side('▼', words[1], g.side === 'under' ? g : o, g.side === 'under')); }
    c.append(st, el('div', 'cl', g.stat === 'anytime_td' ? 'TD' : String(g.line)));
    if (g.pred != null && g.stat !== 'anytime_td') c.appendChild(el('div', 'proj', `We say ${fmt(g.pred)}`));
    c.appendChild(sides);
    c.title = [`Market ${pct(g.market)}`, `Model ${g.model == null ? 'none' : pct(g.model)}`, `${g.books} sportsbook${g.books === 1 ? '' : 's'}`,
      good(g) ? `${g.price == null ? signed(g.edge, ' pts') : signed(g.edge)} over break-even` : g.ok ? 'Below break-even' : 'Left out', ...(g.flags || [])].filter(Boolean).join(' · ');
    const lv = liveOf(g); if (lv) { const now = nowBlock({ ...g, live: lv }, true); now.firstChild.appendChild(stateBadge(lv)); c.appendChild(now); }
    return c;
  };
  // The players a book priced, each with his lines in stat order and a role: QB1, RB2, WR3 by snap share, or by his biggest line until the share is known.
  const playersOf = (lines) => {
    const by = new Map();
    for (const g of lines) { if (!by.has(g.player_id)) by.set(g.player_id, { id: g.player_id, name: g.player, pos: g.position, team: g.team, status: g.status, share: g.share, lines: [] }); by.get(g.player_id).lines.push(g); }
    const men = [...by.values()];
    const bigLine = (p) => { const x = p.lines.find((l) => l.stat === BIG_LINE[p.pos]) || p.lines.find((l) => l.stat !== 'anytime_td'); return x ? x.line : p.lines[0].win; };
    const share = (p) => (p.share == null ? -1 : p.share);
    for (const p of men) p.lines.sort((a, b) => STAT_ORDER.indexOf(a.stat) - STAT_ORDER.indexOf(b.stat));
    for (const team of new Set(men.map((p) => p.team))) for (const pos of POSITIONS) {
      men.filter((p) => p.team === team && p.pos === pos).sort((a, b) => share(b) - share(a) || bigLine(b) - bigLine(a)).forEach((p, i) => { p.role = `${pos}${i + 1}`; p.rank = i; p.starter = i < STARTERS[pos]; });
    }
    for (const p of men) if (!p.role) { p.role = p.pos || 'Other'; p.rank = 99; p.starter = false; }
    return men;
  };
  const roleOf = (men, g) => { const p = men.find((x) => x.id === g.player_id); return p ? p.role : g.kind === 'game' ? 'Game' : g.position || ''; };
  const slotNode = (p, G, i, pickOf) => {
    const s = tinted(el('article', 'slot' + (p.lines.some(pickOf) ? ' pick' : '') + (p.status === 'Out' ? ' off' : '')), p.team); s.style.setProperty('--i', Math.min(i, 10));
    const h = el('div', 'slot-h'); h.append(el('span', 'role', p.role), el('b', '', p.name));
    if (p.status) h.appendChild(el('span', 'badge warn', p.status));
    const q = p.pos === 'QB' && G.brief ? (G.brief.quarterbacks || []).find((x) => x.team === p.team) : null;
    if (q && q.name === p.name) h.appendChild(el('span', 'badge ok', q.new ? 'New starter' : 'Starts'));
    if (p.share != null) h.appendChild(el('small', '', `${Math.round(p.share * 100)}% of snaps`));
    const cells = el('div', 'cells'); for (const l of p.lines) cells.appendChild(lineCell(l));
    s.append(h, cells);
    return s;
  };
  const alsoNode = (men) => {
    const a = el('div', 'also'); a.appendChild(el('span', 'eyebrow', 'Also priced'));
    for (const p of men) { const x = el('span', 'also-p'); x.append(el('b', '', p.name), el('span', '', `${p.role} · ${p.lines.filter((l) => l.stat !== 'anytime_td').map((l) => `${l.line} ${STAT_SHORT[l.stat] || l.stat}`).join(', ') || 'TD only'}`)); a.appendChild(x); }
    return a;
  };
  const nth = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const readNode = (code, r) => {
    const n = tinted(el('div', 'read'), code), [head, ...rest] = r.text.replace(/\(rank (\d+)\)/g, (m, d) => `(${nth(+d)})`).split('. ');
    n.append(el('span', 'rtag', r.slot), el('b', '', head.replace(/\.$/, '')), el('span', 'rnums', rest.join('. ')));
    return n;
  };
  // What a side of the ball is missing, from the out block: the regulars by name, or the load with no regular behind it.
  const OFF_GROUPS = ['QB', 'RB', 'WR', 'TE', 'OL'], DEF_GROUPS = ['DL', 'LB', 'CB', 'S', 'DB'];
  const loadWords = (t, side) => {
    if (!t) return { text: `No snap counts for the ${side} yet`, ok: false };
    const v = side === 'offense' ? t.load_off : t.load_def, men = t.regulars.filter((m) => (side === 'offense' ? OFF_GROUPS : DEF_GROUPS).includes(m.group || m.position));
    if (men.length) return { text: `Out on ${side}: ${men.slice(0, 3).map((m) => `${m.name} (${m.group || m.position})`).join(', ')}${men.length > 3 ? ` and ${men.length - 3} more` : ''}`, ok: false };
    if (v >= 0.1) return { text: `${v.toFixed(1)} starters' worth of snaps missing on ${side}, no regular out`, ok: false };
    return { text: `No regular missing on ${side}`, ok: true };
  };
  const columnNode = (G, code, opp, isAway, men, poses, showAlso, pickOf) => {
    const col = el('div', 'tcol'), team = isAway ? G.away : G.home, other = isAway ? G.home : G.away;
    const h = tinted(el('div', 'team-h'), code), q = G.brief ? (G.brief.quarterbacks || []).find((x) => x.team === code) : null, load = loadWords(G.out && G.out[code], 'offense');
    h.append(el('b', '', `${nick(team)} offense`), el('span', '', [q && q.name && `${q.name} at quarterback`, isAway ? 'Away' : 'Home'].filter(Boolean).join(' · ')), el('span', '', load.text));
    col.appendChild(h);
    for (const r of ((G.brief && G.brief.reads) || []).filter((x) => x && typeof x === 'object' && x.team === code && (poses.includes(x.slot) || x.slot === 'Team'))) col.appendChild(readNode(code, r));
    const mine = poses.flatMap((pos) => men.filter((p) => p.team === code && p.pos === pos).sort((a, b) => a.rank - b.rank)), shown = showAlso ? mine.filter((p) => p.starter) : mine;
    shown.forEach((p, i) => col.appendChild(slotNode(p, G, i, pickOf)));
    if (!shown.length) col.appendChild(el('p', 'quiet-line', `No ${poses.map((p) => POSITION_WORDS[p]).join(', ')} lines for the ${nick(team)} at ${bookOf().name}.`));
    if (showAlso) { const rest = men.filter((p) => p.team === code && !p.starter); if (rest.length) col.appendChild(alsoNode(rest)); }
    const d = el('div', 'defbox'); d.append(el('b', '', `They face the ${nick(other)} defense. `), document.createTextNode(`${loadWords(G.out && G.out[opp], 'defense').text}.`));
    col.appendChild(d);
    return col;
  };
  const boardNode = (G, men, poses, showAlso, pickOf, away, home) => {
    const w = el('div', 'tcols'); w.append(columnNode(G, away, home, true, men, poses, showAlso, pickOf), columnNode(G, home, away, false, men, poses, showAlso, pickOf));
    return w;
  };
  // A game market the engine marked as a pick at this book, as a leg the pick list can show.
  const marketLeg = (m, G, away, home) => {
    const s = m.sides.find((x) => x.offers.some((o) => o.pick && o.book === book)), o = s.offers.find((x) => x.pick && x.book === book);
    const own = m.market === 'spread' && s.side === 'away' && m.line != null ? -m.line : m.line, other = o.line != null && o.line !== own;
    return { kind: 'game', stat: m.market, player: m.name, label: s.label + (other ? ` (${m.market === 'spread' && o.line > 0 ? '+' : ''}${o.line} here)` : ''), line: other ? o.line : own, price: o.price, win: s.fair_p, market: s.fair_p, edge: o.edge, ok: true, books: m.books, team: s.side === 'home' ? home : away, side: s.side, live: o.live || null, game_id: G.game_id };
  };
  // A pick on the game page: who, the side, the chance and the edge, then where it stands once the game is on.
  const pickRow = (g, i, role) => {
    const r = tinted(el('div', 'pkr' + (good(g) ? '' : ' off')), g.team); r.style.setProperty('--i', Math.min(i, 10));
    r.append(el('span', 'role', role), el('div', 'who', g.kind === 'game' ? g.player : `${g.player} · ${g.team}`), el('div', 'win' + (good(g) ? ' go' : ''), pct(g.win)), el('div', 'edge', good(g) ? (g.price == null ? signed(g.edge, ' pts') : signed(g.edge)) : ''));
    r.lastChild.title = 'What a bet here returns on average, measured against the chance it wins';
    const what = el('div', 'what'); if (!(g.kind === 'game' && g.stat !== 'total')) what.appendChild(arrow(g));
    what.appendChild(document.createTextNode(`${g.label}${g.price != null ? ` ${american(g.price)}` : ''}${g.pred != null && g.stat !== 'anytime_td' ? ` · we say ${fmt(g.pred)}` : ''}`));
    r.appendChild(what);
    if (g.reasons && g.reasons[0] && !/^We project/.test(g.reasons[0])) r.appendChild(el('p', 'pwhy', stop(g.reasons[0]))); // a projection already shows as "we say"
    const lv = liveOf(g);
    if (lv) { const c = el('div', 'cnt'); if (g.kind === 'game' && g.stat !== 'total') c.appendChild(nowLine(g, lv)); else { const now = nowBlock({ ...g, live: lv }, true); now.firstChild.appendChild(stateBadge(lv)); c.appendChild(now); } r.appendChild(c); }
    return r;
  };
  // Our simulation of the game: the score, the win share, the five most likely finals.
  const simNode = (G) => {
    const s = G.lines.sim, br = G.brief, b = el('div', 'simbox');
    b.appendChild(el('h4', '', `Our simulation: ${nick(G.home)} ${Math.round(s.home_points)}, ${nick(G.away)} ${Math.round(s.away_points)}`));
    b.appendChild(el('p', '', `${nick(G.home)} win ${pct0(s.home_win)} of ${s.games.toLocaleString()} simulated games.${br && br.line && br.total != null ? ` The market has ${br.line} and a total of ${br.total}.` : ''} Most likely finals, home score first:`));
    const f = el('div', 'finals'), top = s.scores[0] ? s.scores[0][2] : 1;
    for (const [h, a, p] of s.scores.slice(0, 5)) { const r = el('div', 'fin'), bar = el('div', 'bar'), fill = el('i'); fill.style.width = `${(p / top) * 100}%`; bar.appendChild(fill); r.append(el('span', '', `${h}-${a}`), bar, el('span', '', `${(p * 100).toFixed(1)}%`)); f.appendChild(r); }
    b.appendChild(f);
    return b;
  };
  // The companion in play. The plays are held 20 s before they show, the time the relay runs behind live, so the
  // page does not tell the ending before the stream does. The counts on the lines are not held.
  const COMPANION_DELAY = 20000;
  let comp = { gid: '', snaps: [] };
  const WORDS = { won: 'Won', lost: 'Lost', push: 'Push', ahead: 'Ahead', behind: 'Behind', open: 'Open' };
  const DRIVE_WORDS = { Downs: 'turnover on downs', 'Missed FG': 'missed field goal', 'End of Half': 'end of half', 'End of Game': 'end of game', TD: 'touchdown', FG: 'field goal', INT: 'interception', 'Blocked FG': 'blocked field goal', 'Blocked Punt': 'blocked punt' };
  const companionNode = (lv, men, pickOf, markets, part) => {
    const key = JSON.stringify([lv.situation, lv.drives, lv.live.home && lv.live.home.score, lv.live.away && lv.live.away.score]);
    if (comp.gid !== lv.game_id) comp = { gid: lv.game_id, snaps: [] };
    const last = comp.snaps[comp.snaps.length - 1];
    if (!last || last.key !== key) { comp.snaps.push({ key, at: Date.now(), sit: lv.situation, drives: lv.drives || [] }); setTimeout(() => { if (betDlg.open) renderBet(); }, COMPANION_DELAY + 200); }
    const cut = Date.now() - COMPANION_DELAY;
    let s = comp.snaps[0]; for (const x of comp.snaps) if (x.at <= cut) s = x;
    comp.snaps = comp.snaps.filter((x) => x === s || x.at > cut);
    if (!s.sit) return null;
    const [, , away, home] = String(lv.game_id).split('_'), same = (a, b) => teamCode(a) === teamCode(b), nickOf = (c) => nick(same(c, away) ? lv.away : same(c, home) ? lv.home : c);
    const w = el('div', 'comp'), tch = (box, a, b, st, c) => { const r = el('div', 'tch'); r.append(el('b', '', a), el('span', 'w', b)); const x = el('span', `c ${st}`, c); x.appendChild(el('small', '', WORDS[st] || st)); r.appendChild(x); box.appendChild(r); };
    const ball = tinted(el('div', 'cbox ball'), s.sit.team);
    ball.append(el('h4', '', s.sit.result ? `${nickOf(s.sit.team)} drive over: ${s.sit.result.toLowerCase()}` : `${nickOf(s.sit.team)} ball`), el('div', 'down', s.sit.down || s.sit.drive || ''), el('div', 'last', (s.sit.last || '').replace(/^\([^)]*\)\s*/, '')));
    for (const d of s.drives.slice(0, 3)) { const x = el('div', 'drv'); x.append(el('b', '', nickOf(d.team)), document.createTextNode(' ' + [d.result && (DRIVE_WORDS[d.result] || d.result.toLowerCase()), d.description].filter(Boolean).join(', '))); ball.appendChild(x); }
    ball.appendChild(el('div', 'lag', s.at <= cut ? 'Plays held 20 s to match the stream. Counts are not held.' : 'First look is live; from here plays are held 20 s to match the stream.'));
    w.appendChild(ball);
    const touch = el('div', 'cbox'); touch.appendChild(el('h4', '', 'This drive touches'));
    const rows = men.filter((p) => same(p.team, s.sit.team) && p.starter).flatMap((p) => p.lines.filter((l) => pickOf(l) || l.stat === 'anytime_td').slice(0, 1)).slice(0, 6);
    for (const l of rows) { const x = liveOf(l) || { state: 'open' }; tch(touch, l.player, l.label.replace(/^\S+\s+\S+\s+/, ''), x.state, x.have == null ? '' : l.stat === 'anytime_td' ? (x.have >= 1 ? 'Scored' : 'No TD') : fmt(x.have)); }
    if (!rows.length) touch.appendChild(el('p', 'quiet-line', 'No line of ours on this offense.'));
    w.appendChild(touch);
    const dec = el('div', 'cbox'); dec.appendChild(el('h4', '', 'The next score decides'));
    const tot = markets.find((m) => m.market === 'total'), sp = markets.find((m) => m.market === 'spread');
    const sideOf = (m, want) => m.sides.find((x) => x.offers.some((o) => o.pick && o.book === book)) || m.sides.find((x) => x.side === want) || m.sides[0];
    if (tot) { const x = sideOf(tot, 'over'), pts = x.live && x.live.have != null ? x.live.have : lv.live.home.score + lv.live.away.score; tch(dec, x.label, `${pts} points · a touchdown makes ${pts + 7}, a field goal ${pts + 3}`, x.live ? x.live.state : 'open', String(pts)); }
    if (sp && sp.line != null) { const x = sideOf(sp, 'home'), own = x.side === 'home' ? sp.line : -sp.line, lead = x.live && x.live.have != null ? x.live.have : 0, after = lead + own; tch(dec, x.label, `${lead > 0 ? `up ${lead}` : lead < 0 ? `down ${-lead}` : 'tied'} · ${after > 0 ? 'covering' : after < 0 ? 'not covering' : 'on the number'}${after ? ` by ${Math.abs(after)}` : ''}`, x.live ? x.live.state : 'open', lead > 0 ? `+${lead}` : String(lead)); }
    for (const l of (part ? part.legs : []).filter((l) => good(l) && l.stat === 'anytime_td').slice(0, 3)) { const x = liveOf(l) || { state: 'open' }; tch(dec, l.player, 'Anytime touchdown', x.state, x.have == null ? '' : x.have >= 1 ? 'Scored' : 'No TD'); }
    if (dec.childElementCount === 1) dec.appendChild(el('p', 'quiet-line', 'No game line or touchdown pick at this book.'));
    w.appendChild(dec);
    return w;
  };
  // The page remembers which tab, position and market were open, across games and across the 20 s rebuilds.
  let betTab = 'props', betPos = 'all', betMkt = 'all';
  try { betTab = localStorage.getItem('bet.tab') || betTab; betPos = localStorage.getItem('bet.pos') || betPos; betMkt = localStorage.getItem('bet.mkt') || betMkt; } catch {}
  const remember = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const tabRow = (cls, label, items, current, pick) => {
    const row = el('div', cls); row.setAttribute('role', 'group'); row.setAttribute('aria-label', label);
    if (cls === 'sub') row.appendChild(el('span', 'eyebrow', 'Show'));
    for (const [key, word, n] of items) {
      const b = el('button', cls === 'sub' ? 'chip small' : 'chip', word); b.type = 'button'; b.setAttribute('aria-pressed', String(key === current));
      if (n != null) b.appendChild(el('span', 'n', String(n)));
      b.addEventListener('click', () => { pick(key); renderBet(true); });
      row.appendChild(b);
    }
    return row;
  };
  const MARKET_WORDS = { spread: 'Spread', moneyline: 'Moneyline', total: 'Total' };
  // A pick inside a slip: who, where, the pick, the chance.
  const selRow = (g) => {
    const row = el('div', 'sel' + (good(g) ? '' : ' off'));
    const win = el('div', 'win', pct(g.win)); win.title = 'Chance this pick wins';
    const what = el('div', 'what'); what.appendChild(document.createTextNode(g.label + (g.price != null ? ` ${american(g.price)}` : '')));
    if (!(g.kind === 'game' && g.stat !== 'total')) what.prepend(arrow(g)); // a team to cover or win has no up or down
    row.append(el('div', 'who', g.player), win, el('div', 'meta', legWhere(g)), what);
    const lv = liveOf(g); if (lv) row.appendChild(nowLine(g, lv));
    return row;
  };
  // A pick on its own: the line big, the side to take lit, then why.
  const propCard = (g, i) => {
    const s = sidesOf(g), ok = good(g);
    const c = el('article', 'prop' + (ok ? '' : ' off')); c.style.setProperty('--i', Math.min(i, 10));
    const head = el('div', 'prop-head'); head.appendChild(el('div', 'who', g.player));
    if (g.status) head.appendChild(el('span', 'badge warn', g.status));
    head.appendChild(el('div', 'meta', legWhere(g)));
    const line = el('div', 'prop-line'); line.append(el('b', '', s.num), el('span', '', s.stat));
    const sides = el('div', 'sides');
    for (const [word, on] of s.sides) {
      const b = el('span', 'side' + (on ? ' on' : ''));
      if (on && s.sides.length > 1) b.appendChild(arrow(g));
      b.appendChild(document.createTextNode(word + (on && g.price != null ? ` ${american(g.price)}` : '')));
      sides.appendChild(b);
    }
    const call = el('div', 'call'); const w = el('span'); w.append(el('b', '', pct(g.win)), document.createTextNode('to win')); w.title = 'Chance this pick wins';
    const edge = ok ? (g.price == null ? `${signed(g.edge, ' pts')} over break-even` : `${signed(g.edge)} expected`) : g.ok ? 'Below break-even' : 'Left out';
    call.append(w, el('span', 'edge', edge));
    const facts = el('div', 'facts');
    const fact = (k, v, tip) => { const d = el('div'); d.append(el('small', '', k), el('b', '', v)); d.title = tip; facts.appendChild(d); };
    fact('Market', pct(g.market), 'What the sportsbooks say, with their cut taken out');
    fact('Model', g.model == null ? 'none' : pct(g.model), 'What our own projection says');
    fact('Needs', pct(evenOf(g)), 'Win chance where this pick breaks even');
    fact('Books', String(g.books), 'Sportsbooks with a line on this');
    if (ok && g.stake != null) { fact('Stake', '', SHARE_TIP); facts.lastChild.lastChild.dataset.share = String(g.stake); }
    c.append(head, line, sides, call, gaugeOf(g), facts);
    const lv = liveOf(g); if (lv) { const now = nowBlock({ ...g, live: lv }, true); now.firstChild.appendChild(stateBadge(lv)); c.appendChild(now); }
    for (const f of g.flags || []) c.appendChild(el('div', 'flag', f));
    if (g.reasons && g.reasons.length) {
      const d = el('details'); d.appendChild(el('summary', '', 'Why the model says so'));
      const ul = el('ul'); for (const r of g.reasons) ul.appendChild(el('li', '', r));
      d.appendChild(ul); c.appendChild(d);
    }
    return c;
  };
  // A game market is a pick once the engine marks an offer at the chosen book as one.
  const isPick = (m) => m.sides.some((s) => s.offers.some((o) => o.pick && o.book === book));
  // A game market (moneyline, spread or total): each side's fair price, then what the two sportsbooks charge for it.
  // Given the game, the card says which one it is.
  const lineCard = (m, i, g) => {
    const on = isPick(m);
    const c = el('article', 'prop' + (on ? '' : ' off')); c.style.setProperty('--i', Math.min(i, 10));
    const head = el('div', 'prop-head'); head.append(el('div', 'who', m.name), el('span', on ? 'badge ok' : 'badge off', on ? 'Pick' : 'Fair price'));
    head.appendChild(el('div', 'meta', [g && `${nick(g.away)} at ${nick(g.home)}`, g && kickLabel(g.kickoff), `${m.books} sportsbook${m.books === 1 ? '' : 's'} on this line`].filter(Boolean).join(' · ')));
    c.appendChild(head);
    const priced = (p) => (Math.abs(p) === 100 ? 'Even' : american(p));
    for (const s of m.sides) {
      const box = el('div', 'lside');
      const top = el('div', 'lside-top'); top.append(el('b', '', s.label), el('span', '', `${pct(s.fair_p)} · fair ${priced(s.fair)}`));
      top.lastChild.title = 'The chance and price with the books’ cut taken out';
      box.appendChild(top);
      if (s.live && s.live.have != null) box.appendChild(nowLine({ kind: 'game', stat: m.market, label: s.label, line: m.line }, s.live));
      const most = Math.max(...s.offers.filter((o) => o.edge != null).map((o) => o.edge));
      for (const o of s.offers) {
        const same = o.edge != null;
        // A book on its own number shows that number. It has a return once the engine has simulated the game.
        const other = o.line != null && o.line !== (m.market === 'spread' && s.side === 'away' ? -m.line : m.line);
        const row = el('div', 'offer' + (same && o.edge === most ? ' best' : '') + (o.pick && o.book === book ? ' pick' : ''));
        const line = other ? `${m.market === 'spread' && o.line > 0 ? '+' : ''}${o.line} ` : '';
        row.append(el('span', '', o.name), el('b', '', line + priced(o.price)), el('small', '', same ? signed(o.edge) : 'off line'));
        row.title = !same ? `${o.name} has a different line, so its price is not compared.`
          : other ? `${o.name} has a different line. From past games with lines like these, a bet here returns ${signed(o.edge)} on average.`
            : `A bet here returns ${signed(o.edge)} on average, measured against the fair chance.`;
        box.appendChild(row);
      }
      c.appendChild(box);
    }
    return c;
  };
  const legKey = (e) => e && e.kind + '|' + e.legs.map((g) => `${g.player_id} ${g.stat} ${g.side} ${g.line}`).sort().join('|');
  // An entry the way a bet slip shows it: the chance it hits, what it pays on the stake, then the picks.
  const slipCard = (key, title, e, i, sameAs) => {
    const c = el('article', `slip ${key}`); c.style.setProperty('--i', i);
    const name = el('div', 'tier-name'); name.append(el('i'), document.createTextNode(title));
    if (!e || sameAs) { c.classList.add('none'); c.append(name, el('p', '', sameAs ? `Same entry as ${sameAs}.` : 'Nothing qualifies for this slot.')); return c; }
    const head = el('div', 'slip-head'); head.append(name, el('span', 'kind', e.kind));
    const pay = el('div', 'slip-pay');
    const cash = el('div', 'cash'); const st = el('span'); st.dataset.stake = '1'; const out = el('b'); out.dataset.top = String(e.top);
    cash.append(document.createTextNode(`${e.pays} · `), st, document.createTextNode(' pays'), out);
    const hit = el('div', 'hit'); hit.append(el('b', 'pays', pct(e.chance)), el('small', '', 'chance every pick wins'));
    hit.title = 'Built from each pick\'s win chance. Picks from one game are measured together.';
    pay.append(hit, cash);
    const nums = el('div', 'nums');
    const num = (k, v, tip, sub) => { const d = el('div'); d.append(el('small', '', k), el('b', '', v)); if (sub) d.appendChild(sub); d.title = tip; nums.appendChild(d); return d; };
    if (e.cash > e.chance + 0.0005) num('Money back', pct(e.cash), 'Chance the entry pays back the stake or more');
    const per = el('i'); per.dataset.ev = String(e.ev);
    num('Expected', signed(e.ev), 'Average return on the stake, if the win chances are right', per).className = e.ev > 0 ? 'pos' : '';
    if (e.stake != null) num('Suggested', '', SHARE_TIP, el('i')).children[1].dataset.share = String(e.stake);
    const sels = el('div', 'sels'); for (const g of e.legs) sels.appendChild(selRow(g));
    c.append(head, pay, nums);
    if (e.live) { const [word, cls] = stackState(e.live), t = el('div', 'tally'); t.append(el('span', cls, word), document.createTextNode(tallyText(e.live))); c.appendChild(t); }
    c.appendChild(sels);
    const foot = [e.terms, e.need, e.apart != null ? `If these picks had nothing to do with each other they would all hit ${pct(e.apart)}. Measured together: ${pct(e.chance)}.` : null].filter(Boolean);
    if (foot.length) { const f = el('div', 'slip-foot'); for (const line of foot) f.appendChild(el('div', '', line)); c.appendChild(f); }
    return c;
  };
  const slips = (tiers) => {
    const wrap = el('div', 'slips');
    if (!tiers || tiers.why) {
      const c = el('div', 'slip none');
      c.append(el('div', 'kind', 'No bet'), el('p', '', (tiers && tiers.why) || 'Nothing here has an edge.'));
      wrap.appendChild(c); return wrap;
    }
    const seen = {};
    TIERS.forEach(([key, title], i) => {
      const e = tiers[key], k = legKey(e);
      wrap.appendChild(slipCard(key, title, e, i, k && seen[k]));
      if (k && !seen[k]) seen[k] = title;
    });
    return wrap;
  };
  const headWith = (label, count, ...right) => { const h = sectionHead(label, count, false); h.classList.add('ctl'); const r = el('div', 'right'); r.append(...right); h.appendChild(r); return h; };
  const bookOf = () => ({ B: bets.board && bets.board.books ? bets.board.books[book] : undefined, name: BOOKS.find(([k]) => k === book)[1] });
  const betsStrip = () => {
    const b = bets.board;
    if (!b || !b.games || !b.games.length) { $('bets-strip').innerHTML = ''; return; }
    const hurt = Object.entries(b.injuries || {}).map(([k, n]) => `${n} ${k.toLowerCase()}`).join(', ');
    // The badge is about the next kickoff, so the age shown is that window's lines.
    const pulled = b.window.lines_pulled || b.lines_pulled;
    const box = $('bets-strip'), meta = el('div', 'meta');
    box.innerHTML = '';
    for (const p of [`Week ${b.week}`, `Next kickoff ${kickLabel(b.window.kickoff)}`, `Its lines are ${ageText(minsOld(pulled))}`, hurt && `Injury report: ${hurt}`, b.credits_left != null && `${b.credits_left.toLocaleString()} credits left${b.credits_week ? `, about ${b.credits_week} used in a full week` : ''}`].filter(Boolean)) meta.appendChild(el('span', '', p));
    box.append(verdictNode(b.games[0]), meta);
  };
  let scope = null; // 'window' or 'week'; until picked, whichever has an entry
  const TOP = 12;
  // Which single bets a list shows. A game line joins "All" once the engine marks it as a pick.
  const KINDS = [['all', 'All'], ['prop', 'Props'], ['moneyline', 'Moneyline'], ['spread', 'Spread'], ['total', 'Total']];
  let kind = 'all';
  const kindSeg = () => {
    const seg = el('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Bet type');
    for (const [key, label] of KINDS) {
      const c = el('button', 'chip small', label); c.type = 'button'; c.setAttribute('aria-pressed', String(key === kind));
      c.addEventListener('click', () => { kind = key; renderBets(); renderBet(); });
      seg.appendChild(c);
    }
    return seg;
  };
  // The single bets for these games at the chosen book, best first: a heading with the type chips, then the cards.
  const bestBets = (label, games, top) => {
    const { name } = bookOf(), isLine = kind !== 'all' && kind !== 'prop';
    const legs = games.flatMap((g) => (g.books[book] ? g.books[book].legs : []));
    const props = legs.filter(good).map((x) => ({ edge: x.edge, card: (i) => propCard(x, i) }));
    const lines = book === 'underdog' ? [] : games.flatMap((g) => (g.lines ? g.lines.markets : []).filter((m) => (isLine ? m.market === kind : isPick(m))).map((m) => {
      const mine = m.sides.flatMap((s) => s.offers.filter((o) => o.book === book && o.edge != null).map((o) => o.edge));
      return { edge: mine.length ? Math.max(...mine) : -9, card: (i) => lineCard(m, i, g) }; // -9: no price here to compare, so it sorts last
    }));
    const list = (isLine ? lines : kind === 'prop' ? props : [...props, ...lines]).sort((a, b) => b.edge - a.edge);
    const shown = list.slice(0, isLine ? list.length : top);
    const count = !list.length ? undefined : isLine ? `${list.length} game${list.length === 1 ? '' : 's'}` : shown.length < list.length ? `${shown.length} of ${list.length} with an edge` : `${list.length} with an edge`;
    const out = [headWith(label, count, kindSeg())];
    if (shown.length) {
      const grid = el('div', 'props'); shown.forEach((x, i) => grid.appendChild(x.card(i)));
      out.push(grid);
      if (isLine) out.push(el('p', 'quiet-line', FAIR_NOTE));
    } else {
      out.push(el('p', 'quiet-line', isLine
        ? (book === 'underdog' ? NO_UNDERDOG_LINES : 'No game lines have been pulled for these games yet.')
        : `No ${name} bet clears its break-even right now.`));
    }
    return out;
  };
  const FAIR_NOTE = 'Fair price is the middle of the sportsbooks with their cut taken out. The percent beside a book is what a bet there returns on average. A line is a pick when that is 2% or more.';
  const NO_UNDERDOG_LINES = 'Underdog is a pick’em site with no game lines. Choose DraftKings or FanDuel.';
  // The record: every pick from a finished game that showed an edge at kickoff, for the chosen book.
  const STAT_NAMES = { pass_yds: 'Passing yards', pass_tds: 'Passing touchdowns', rush_yds: 'Rushing yards', rush_attempts: 'Carries', rec_yds: 'Receiving yards', receptions: 'Receptions', anytime_td: 'Anytime touchdown', moneyline: 'Moneyline', spread: 'Spread', total: 'Total' };
  const ENOUGH = 200; // picks before a win rate says much
  const recordNodes = () => {
    const r = bets.record;
    if (!r || !r.summary) return [];
    const name = BOOKS.find(([k]) => k === book)[1];
    const mine = r.summary.filter((g) => g.book === book);
    const head = sectionHead('Record', `${r.games} game${r.games === 1 ? '' : 's'} graded`, false);
    const note = (text) => el('p', 'rec-note', text);
    if (!mine.length) return [head, note(r.games ? `No ${name} pick had an edge in the games graded so far.` : 'No game has finished yet. Each pick is graded after its final.')];
    const words = book === 'underdog' ? { over: 'Higher', under: 'Lower' } : { over: 'Over', under: 'Under' };
    const groups = [['prop', 'book', () => 'All props'], ['prop', 'stat', (k) => STAT_NAMES[k] || k], ['prop', 'side', (k) => words[k] || k],
      ['game', 'stat', (k) => STAT_NAMES[k] || k], ['stack', 'tier', (k) => `${k.charAt(0).toUpperCase()}${k.slice(1)} stack`]];
    const table = el('table', 'rec'), top = el('tr'), body = el('tbody');
    // A phone shows the short heading; the full one stays in the cell for a screen reader.
    for (const [text, short] of [['', ''], ['Picks', null], ['Won-lost', 'W-L'], ['Win rate', 'Win'], ['Board said', null], ['Units', null], ['At the close', 'Close'], ['Beat the close', 'Beat']]) {
      const th = el('th', short === null ? 'wide' : '', text); th.scope = 'col'; if (short) th.dataset.short = short; top.appendChild(th);
    }
    const thead = el('thead'); thead.appendChild(top); table.appendChild(thead);
    for (const [kind, by, label] of groups) {
      mine.filter((g) => g.kind === kind && g.by === by).forEach((g, i) => {
        const tr = el('tr', i === 0 ? 'grp' : '');
        const th = el('th', '', label(g.key)); th.scope = 'row';
        const wl = el('td', '', `${g.won}-${g.lost}`); if (g.push) wl.title = `${g.push} pushed or voided`;
        const close = el('td', g.close_edge == null ? '' : g.close_edge > 0 ? 'up' : 'dn', g.close_edge == null ? '' : signed(g.close_edge));
        close.title = `${g.closed} of ${g.n} had a closing price`;
        tr.append(th, el('td', 'wide', String(g.n)), wl, el('td', '', g.rate == null ? '' : pct(g.rate)), el('td', 'wide', g.said == null ? '' : pct(g.said)),
          el('td', 'wide' + (g.units == null ? '' : g.units > 0 ? ' up' : g.units < 0 ? ' dn' : ''), g.units == null ? '' : `${g.units >= 0 ? '+' : ''}${g.units.toFixed(2)}`),
          close, el('td', '', g.beat == null ? '' : `${Math.round(g.beat * 100)}%`));
        body.appendChild(tr);
      });
    }
    table.appendChild(body);
    const wrap = el('div', 'rec-wrap'); wrap.appendChild(table);
    const all = mine.find((g) => g.kind === 'prop' && g.by === 'book');
    const out = [head, note('Picks that showed an edge when their game kicked off. Win rate sits next to the chance the board gave. At the close is what a pick was worth at the sportsbooks\u2019 last price before kickoff, and above zero means it was a good price.')];
    if (all && all.n < ENOUGH) out.push(note(`${all.n} prop pick${all.n === 1 ? '' : 's'} so far. A win rate needs a few hundred before it says anything.`));
    if (!mine.some((g) => g.closed)) out.push(note('No closing price has been caught for these games. They start with the next kickoff this app is open for.'));
    out.push(wrap);
    return out;
  };
  // What the method has done against real lines: the tests the board carries, then this season's graded picks.
  const trackNodes = () => {
    const mine = book === 'underdog' ? 'underdog' : 'sportsbook';
    const cells = ((bets.board && bets.board.track) || []).filter((c) => !c.book || c.book === mine).map((c) => [c.value, c.label, c.note, c.tone]);
    const r = bets.record, all = r && r.summary && r.summary.find((g) => g.book === book && g.kind === 'prop' && g.by === 'book');
    if (r && r.summary) cells.push([String(all ? all.n : 0), `${bookOf().name} picks graded this season`, `${r.games} game${r.games === 1 ? '' : 's'}. ${!all || all.n < ENOUGH ? 'Too few to read.' : `Won ${pct(all.rate)}.`}`, '']);
    if (!cells.length) return [];
    const box = el('div', 'track');
    cells.forEach(([value, label, note, tone], i) => { const d = el('div'); d.style.setProperty('--i', i); d.append(el('b', tone ? `tone ${tone}` : '', value), el('span', '', label), el('small', '', note)); box.appendChild(d); });
    return [sectionHead('Track record', 'against real lines', false), box];
  };
  // What stands behind a pick, in a word. The words and the tests under them come with the board.
  const TRUST_ORDER = ['unproven', 'market', 'thin', 'paper', 'held'];
  const trustTag = (key, n) => {
    const w = bets.board && bets.board.trust && bets.board.trust[key];
    if (!w) return null;
    const t = el('span', `tag ${key}`, n ? `${n} ${w[0].charAt(0).toLowerCase()}${w[0].slice(1)}` : w[0]); t.title = w[1];
    return t;
  };
  // One tag when every pick rests on the same thing, a count of each when they differ.
  const trustTags = (legs) => {
    const box = el('div', 'tags');
    for (const key of TRUST_ORDER) {
      const n = legs.filter((g) => g.trust === key).length, t = n ? trustTag(key, n === legs.length ? 0 : n) : null;
      if (t) box.appendChild(t);
    }
    return box;
  };
  const lastName = (name) => name.split(' ').filter((w) => !/^(Jr\.?|Sr\.?|II|III|IV|V)$/.test(w)).pop();
  const pickChip = (g, short) => {
    const c = el('span', 'pk' + (good(g) ? '' : ' off'));
    // The name and the pick share one block of text, so a tight chip wraps it and the chance stays on the right.
    const t = el('span', 't'); t.append(el('b', '', short && g.kind !== 'game' ? lastName(g.player) : g.player), document.createTextNode(' '), el('span', '', g.label + (g.price != null ? ` ${american(g.price)}` : '')));
    c.append(t, el('em', '', pct(g.win)));
    c.title = [g.player, legWhere(g)].filter(Boolean).join(' · ');
    const lv = liveOf(g); if (lv) c.appendChild(nowLine(g, lv));
    return c;
  };
  const whyLine = (word, text, not) => { const p = el('p', 'why' + (not ? ' not' : '')); p.append(el('b', '', word), document.createTextNode(text)); return p; };
  // One parlay as a decision: the chance it hits, the picks, why and why not, then the price.
  const decisionRow = (key, title, e, i, sameAs) => {
    const d = el('div', `dec ${key}`); d.style.setProperty('--i', i);
    const name = el('div', 'tier-name'); name.append(el('i'), document.createTextNode(title));
    const lead = el('div', 'lead'); lead.appendChild(name);
    if (!e || sameAs) { d.classList.add('none'); d.append(lead, el('p', 'quiet-line', sameAs ? `Same entry as ${sameAs}.` : 'Nothing qualifies for this slot.')); return d; }
    const big = el('b', 'big', pct(e.chance)); big.title = 'Built from each pick\'s win chance. Picks from one game are measured together.';
    lead.append(big, el('small', '', 'chance every pick wins'));
    const mid = el('div', 'mid'); mid.appendChild(el('div', 'kind', e.kind));
    const picks = el('div', 'pks'); for (const g of e.legs) picks.appendChild(pickChip(g, e.legs.length > 2));
    mid.appendChild(picks);
    if (e.because) mid.appendChild(whyLine('Why', e.because));
    if (e.against) mid.appendChild(whyLine('Why not', e.against, true));
    if (e.need) mid.appendChild(el('p', 'need', e.need));
    const pay = el('div', 'pay'); pay.appendChild(el('b', 'x', e.pays));
    const cash = el('div', 'cash'), st = el('span'), out = el('b'); st.dataset.stake = '1'; out.dataset.top = String(e.top);
    cash.append(st, document.createTextNode(' pays '), out);
    const exp = el('div', 'cash'), per = el('span'); per.dataset.ev = String(e.ev); exp.title = 'Average return on the stake, if the win chances are right';
    exp.append(document.createTextNode(`expected ${signed(e.ev)} · `), per);
    pay.append(cash, exp);
    if (e.stake != null) { const sg = el('div', 'cash'), v = el('b'); v.dataset.share = String(e.stake); sg.title = SHARE_TIP; sg.append(document.createTextNode('suggested '), v, document.createTextNode(' '), el('i')); pay.appendChild(sg); }
    pay.appendChild(trustTags(e.legs));
    d.append(lead, mid, pay);
    return d;
  };
  const weekCard = (tiers) => {
    const card = el('div', 'wk');
    if (!tiers || tiers.why) { const d = el('div', 'dec none'), lead = el('div', 'lead'); lead.appendChild(el('div', 'tier-name', 'No bet')); d.append(lead, el('p', 'quiet-line', (tiers && tiers.why) || 'Nothing here has an edge.')); card.appendChild(d); return card; }
    const seen = {};
    TIERS.forEach(([key, title], i) => {
      const e = tiers[key], k = legKey(e);
      card.appendChild(decisionRow(key, title, e, i, k && seen[k]));
      if (k && !seen[k]) seen[k] = title;
    });
    return card;
  };
  // The pregame brief: the line, the quarterbacks, who is out, and where the two teams sit furthest from normal.
  // It is there for reading a game. No pick is moved by it.
  const briefNode = (g) => {
    const br = g.brief, box = el('div', 'brief');
    const top = el('div', 'brief-top'); top.append(el('span', 'eyebrow', `Pregame brief · ${br.away} at ${br.home}`), el('span', 'badge off', 'Context, not a pick'));
    const dl = el('dl');
    const row = (k, lines) => {
      if (!lines.length) return;
      const dd = el('dd');
      for (const x of lines) { const s = el('span'); if (Array.isArray(x)) s.append(el('b', '', x[0]), document.createTextNode(` ${x[1]}`)); else s.textContent = x; dd.appendChild(s); }
      dl.append(el('dt', '', k), dd);
    };
    if (br.line && br.total != null) {
      const dog = br.favorite === br.home ? br.away : br.home;
      row('The line', [`${br.line}, total ${br.total}.${br.by ? ` The books see about ${br.favorite} ${((br.total + br.by) / 2).toFixed(1)}, ${dog} ${((br.total - br.by) / 2).toFixed(1)}.` : ''}`]);
    }
    row('Quarterbacks', (br.quarterbacks || []).map((q) => [q.team, `${q.name || 'not priced yet'}${q.new ? ' (new starter)' : ''}`]));
    if (g.out) {
      row('Who is out', [br.away, br.home].filter((c) => g.out[c]).map((c) => {
        const t = g.out[c], men = t.regulars.slice(0, 3).map((m) => `${m.name} (${m.group || m.position})`), more = t.regulars.length - men.length;
        return [c, `${t.load_off.toFixed(1)} starters' worth out on offense, ${t.load_def.toFixed(1)} on defense${men.length ? `: ${men.join(', ')}${more > 0 ? ` and ${more} more` : ''}` : ''}.`];
      }));
    }
    row('Furthest from normal', (br.reads || []).map((r) => (typeof r === 'string' ? r : r.text)));
    const ours = ((g.books[book] || {}).legs || []).filter((x) => x.model != null && x.reasons && x.reasons[0]).slice(0, 3);
    row('Our numbers', ours.length ? ours.map((x) => [x.player, `${x.reasons[0].replace(/^We project/, 'we project')}. ${x.label}: ${pct(x.win)}.`]) : ['No number of ours on this game.']);
    row('What would change it', ['A quarterback other than the one the books price.', ours[0] && `${ours[0].player}'s line moving past our number.`, g.final_call_at && `A regular ruled out at the final call (${kickLabel(g.final_call_at)}).`].filter(Boolean));
    box.append(top, dl, el('p', 'note', 'Built from this season\'s play by play and the lines. No read here has beaten a line in our tests, and the narrow ones rest on few plays. The picks come from the model and the market.'));
    return box;
  };
  // Why a pick is on the list, and the first thing against it.
  const stop = (t) => (/[.!?]$/.test(t) ? t : `${t}.`);
  const whyOf = (g) => (g.model != null && g.reasons && g.reasons[0] ? stop(g.reasons[0]) : `${g.books} sportsbook${g.books === 1 ? '' : 's'} price this side at ${pct(g.market)} with their cut taken out. It needs ${pct(evenOf(g))}.`);
  const notOf = (g, game) => {
    if (g.model == null) return 'No projection of ours to check the books against.';
    const flag = (g.flags || []).find((f) => !f.startsWith('No projection'));
    if (flag) return stop(flag);
    if (game && finalClock(game).text !== 'Final call') return `Lines are ${ageText(minsOld(game.lines_pulled))}. Not a bet until the final call.`;
    return `Nothing flagged. It still loses about ${Math.round((1 - g.win) * 10)} times in 10.`;
  };
  let briefOpen = null; // the picks whose brief is open; until one is opened or shut, the first on the list
  const pickKey = (g) => `${g.game_id} ${g.player_id} ${g.stat} ${g.side} ${g.line}`;
  // A pick in the ranked list. Its button opens the model's reasons and the brief for its game under it.
  const rankRow = (g, i, game, openSet) => {
    const wrap = el('div', 'rk-wrap'), r = el('div', 'rk'), key = pickKey(g); r.style.setProperty('--i', Math.min(i, 10));
    const who = el('div', 'rk-who'); who.append(el('b', '', g.player), el('small', '', legWhere(g)));
    if (g.status) who.appendChild(el('span', 'badge warn', g.status));
    const pick = el('span', 'pk'); if (g.stat !== 'anytime_td') pick.appendChild(arrow(g));
    pick.appendChild(el('b', '', g.label + (g.price != null ? ` ${american(g.price)}` : ''))); who.appendChild(pick);
    const whys = el('div', 'whys'); whys.append(whyLine('Why', whyOf(g)), whyLine('Why not', notOf(g, game), true));
    const facts = el('p', 'facts-line', `Market ${pct(g.market)} · Model ${g.model == null ? 'none' : pct(g.model)} · Needs ${pct(evenOf(g))} · ${g.books} book${g.books === 1 ? '' : 's'}`);
    facts.title = 'What the sportsbooks say with their cut taken out, what our projection says, and the win chance where this pick breaks even';
    if (g.stake != null) { const v = el('span'); v.dataset.share = String(g.stake); v.title = SHARE_TIP; facts.append(document.createTextNode(' · Stake '), v); }
    const foot = el('div', 'rk-foot'), tag = trustTag(g.trust); if (tag) foot.appendChild(tag);
    const more = (g.reasons && g.reasons.length > 1) || (game && game.brief);
    let panel = null;
    const btn = el('button', 'more', 'Brief'); btn.type = 'button';
    const set = (open) => {
      btn.setAttribute('aria-expanded', String(open)); btn.textContent = open ? 'Hide brief' : 'Brief';
      if (open && !panel) {
        panel = el('div', 'rk-open');
        if (g.reasons && g.reasons.length > 1) { const ul = el('ul'); for (const x of g.reasons) ul.appendChild(el('li', '', x)); panel.append(el('span', 'eyebrow', 'Why the model says so'), ul); }
        if (game && game.brief) panel.appendChild(briefNode(game));
        wrap.appendChild(panel);
      } else if (!open && panel) { panel.remove(); panel = null; }
    };
    btn.addEventListener('click', () => { const s = briefOpen || new Set(openSet), open = !s.has(key); if (open) s.add(key); else s.delete(key); briefOpen = s; set(open); });
    if (more) foot.appendChild(btn);
    const lv = liveOf(g); if (lv) whys.appendChild(nowLine(g, lv));
    whys.append(facts, foot);
    const num = el('div', 'pct'); num.append(el('b', '', pct(g.win)), el('small', '', g.price == null ? `${signed(g.edge, ' pts')} over break-even` : `${signed(g.edge)} expected`)); num.title = 'Chance this pick wins';
    r.append(el('div', 'n', String(i + 1)), who, whys, num);
    wrap.appendChild(r);
    if (more) set(openSet.has(key));
    return wrap;
  };
  // The single picks for these games at the chosen book, best first, as rows. A game line keeps its own card.
  const rankedPicks = (label, games) => {
    if (kind !== 'all' && kind !== 'prop') return bestBets(label, games, TOP);
    const { name } = bookOf();
    const legs = games.flatMap((g) => (g.books[book] ? g.books[book].legs : [])).filter(good).sort((a, b) => b.edge - a.edge);
    const shown = legs.slice(0, TOP);
    const lines = kind === 'all' && book !== 'underdog' ? games.flatMap((g) => (g.lines ? g.lines.markets : []).filter(isPick).map((m) => [m, g])) : [];
    const out = [headWith(label, legs.length ? `${shown.length < legs.length ? `${shown.length} of ${legs.length}` : legs.length} with an edge · best first` : undefined, kindSeg())];
    if (!shown.length && !lines.length) { out.push(el('p', 'quiet-line', `No ${name} bet clears its break-even right now.`)); return out; }
    if (shown.length) {
      const list = el('div', 'wk'), openSet = briefOpen || new Set([pickKey(shown[0])]);
      shown.forEach((g, i) => list.appendChild(rankRow(g, i, games.find((x) => x.game_id === g.game_id), openSet)));
      out.push(list);
    }
    if (lines.length) { const grid = el('div', 'props'); lines.forEach(([m, g], i) => grid.appendChild(lineCard(m, i, g))); out.push(grid); }
    return out;
  };
  const renderBets = () => {
    document.querySelectorAll('.books .chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.book === book)));
    if (view !== 'betting') return;
    const root = $('bets'), strip = $('bets-strip'); root.innerHTML = ''; strip.innerHTML = '';
    const b = bets.board;
    const on = (bets.live && bets.live.games) || [];
    // The page is columns: one on a narrow window, side by side on a wide one. Each measures its own width.
    const col = (name) => { const c = el('div', `bcol ${name}`); root.appendChild(c); return c; };
    if (on.length) paintInPlay(col('inplay'));
    if (!b || !b.games || !b.games.length) {
      const e = el('div', 'empty'), end = col('end');
      e.append(el('h2', '', 'No lines yet'), el('p', '', (b && b.notes && b.notes[0]) || bets.note || 'Press Refresh lines to pull the next kickoff.'));
      end.appendChild(e); end.append(...recordNodes()); return;
    }
    const { B, name } = bookOf();
    betsStrip();

    const sc = scope || (B && B.window && !B.window.why ? 'window' : 'week');
    const seg = el('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Which games');
    for (const [key, label] of [['window', 'Next kickoff'], ['week', 'Whole week']]) {
      const c = el('button', 'chip small', label); c.type = 'button'; c.setAttribute('aria-pressed', String(key === sc));
      c.addEventListener('click', () => { scope = key; renderBets(); });
      seg.appendChild(c);
    }
    const about = sc === 'window' ? `${b.window.games} game${b.window.games === 1 ? '' : 's'} · ${kickLabel(b.window.kickoff)}` : `${b.games.length} games · ${B ? B.legs : 0} ${name} lines priced`;
    const colA = col('a'), colB = col('b'), colC = col('c'), colEnd = col('end');
    colA.append(...trackNodes());
    colA.append(headWith(sc === 'window' ? 'Next kickoff\'s card' : 'This week\'s card', about, seg, stakeBox(), bankrollBox()), weekCard(B && B[sc]));
    colB.append(...rankedPicks(sc === 'window' ? 'Best picks this week' : 'The picks behind it', b.games));

    colC.appendChild(sectionHead('By game', String(b.games.length), false));
    const rows = el('div', 'rows bets');
    b.games.forEach((g, i) => {
      const row = el('div', 'row'); row.style.setProperty('--i', i);
      const part = g.books[book] || { legs: [] };
      const ok = part.legs.filter(good);
      const teams = el('div', 'teams'); teams.append(document.createTextNode(nick(g.away) + ' '), el('small', '', 'at'), document.createTextNode(' ' + nick(g.home))); teams.title = `${g.away} at ${g.home}`;
      const src = el('div', 'src' + (ok.length ? '' : ' quiet'));
      if (ok.length) {
        const more = ok.length === part.legs.length && ok.length >= 10 ? ' or more' : '';
        src.append(el('b', '', `${ok.length}${more} pick${ok.length === 1 ? '' : 's'} with an edge`), document.createTextNode(` · best: ${ok[0].player}, ${ok[0].label} `), el('span', 'q', pct(ok[0].win)));
      } else src.textContent = 'No pick with an edge';
      const main = el('div', 'main'); main.append(teams, src);
      const acts = el('div', 'acts');
      const btn = el('button', 'btn small', 'Bet'); btn.type = 'button'; btn.setAttribute('aria-label', `Best bets for ${g.away} at ${g.home}`);
      btn.addEventListener('click', () => openBet(() => (bets.board ? bets.board.games.find((x) => x.game_id === g.game_id) : null) || null, () => null, `${g.away} at ${g.home}`));
      acts.appendChild(btn);
      const when = el('div', 'when', kickLabel(g.kickoff)); when.appendChild(clockNode(g, 'row'));
      row.append(when, main, acts);
      rows.appendChild(row);
    });
    colC.appendChild(rows);
    colEnd.append(...recordNodes());

    if (b.notes && b.notes.length) {
      const d = el('details', 'about'); d.appendChild(el('summary', '', 'About these numbers'));
      const ul = el('ul', 'notes'); for (const n of b.notes) ul.appendChild(el('li', '', n));
      d.appendChild(ul); colEnd.appendChild(d);
    }
    paintStake();
  };
  // The sport board knows a game by its two teams; so does the engine's board.
  const matchGame = (list, S, g) => {
    if (!list || !g.home) return null;
    const t = teamsOf(S, g);
    const key = (a, h) => [norm(a), norm(h)].sort().join('|');
    const full = key(t.away, t.home), short2 = key(t.awayNick, t.homeNick);
    return list.find((x) => key(x.away, x.home) === full) || list.find((x) => key(nick(x.away), nick(x.home)) === short2) || null;
  };
  const betGame = (S, g) => matchGame(bets.board && bets.board.games, S, g);
  const liveGame = (S, g) => matchGame(bets.live && bets.live.games, S, g);
  // Who is out for a game: each team's load in starters' worth of snaps, then the regulars missing.
  // It is there for reading the game. No pick is moved by these numbers.
  const OUT_GROUPS = { RB: 'Running back', WR: 'Receiver', TE: 'Tight end', OL: 'Offensive line', DL: 'Defensive line', LB: 'Linebacker', CB: 'Corner', S: 'Safety' };
  const HEAVY = 1.5, FULL = 3, OUT_SHOWN = 6; // where a unit reads short-handed, where its bar is full, and the names listed a team
  const outNodes = (g) => {
    if (!g.out) return [];
    const [, , awayCode, homeCode] = String(g.game_id).split('_');
    const grid = el('div', 'outs');
    [[g.away, awayCode], [g.home, homeCode]].forEach(([team, code], i) => {
      const t = g.out[code], card = el('div', 'out'); card.style.setProperty('--i', i);
      card.appendChild(el('div', 'tier-name', nick(team)));
      grid.appendChild(card);
      if (!t) { card.appendChild(el('p', 'quiet-line', 'No snap counts for this team yet.')); return; }
      const loads = el('div', 'loads');
      for (const [label, v] of [['Offense', t.load_off], ['Defense', t.load_def]]) {
        const d = el('div', 'load' + (v >= HEAVY ? ' heavy' : ''));
        const top = el('div', 'load-top'); top.append(el('small', '', label), el('b', '', v.toFixed(1)));
        const bar = el('div', 'meter'), fill = el('span', 'fill'); bar.appendChild(fill);
        bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `${v.toFixed(1)} starters' worth of the ${label.toLowerCase()} is out`);
        requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${Math.min(1, v / FULL) * 100}%`; }));
        d.append(top, bar); loads.appendChild(d);
      }
      card.appendChild(loads);
      // A load with no name under it is part-time players: say so, or the two numbers and the list seem to disagree.
      const rest = t.load_off + t.load_def - t.regulars.reduce((s, m) => s + m.share, 0) >= 0.3;
      if (!t.regulars.length) { card.appendChild(el('p', 'quiet-line', rest ? 'No regular starter is out. The load is part-time players.' : 'No regular starter is out.')); return; }
      const men = el('div', 'sels');
      for (const m of t.regulars.slice(0, OUT_SHOWN)) {
        const r = el('div', 'sel');
        r.append(el('span', 'who', m.name), el('span', 'share', `${Math.round(m.share * 100)}% of snaps`),
          el('span', 'meta', `${OUT_GROUPS[m.group] || m.position} · ${m.why === 'report' ? 'ruled out' : 'did not play last game'}`));
        men.appendChild(r);
      }
      card.appendChild(men);
      const more = t.regulars.length - OUT_SHOWN;
      if (more > 0) card.appendChild(el('p', 'quiet-line', `And ${more} more.`));
      else if (rest) card.appendChild(el('p', 'quiet-line', 'The rest of the load is part-time players.'));
    });
    const note = el('p', 'rec-note', 'The numbers are starters\' worth of snaps out: 1.0 is one full-time starter. A regular played half or more of his unit\'s snaps over the team\'s last four games. A man who missed the last game and is not on the injury report is counted as out, a call that was right 84% of the time on past seasons. Quarterbacks are not counted. These loads did not make the projections better when tested, so no pick is moved by them.');
    return [sectionHead('Who is out', 'regulars by snap share', false), grid, note];
  };
  const betDlg = $('bet');
  // The game page. One game, the chosen book: the strip (or the score and the companion in play), then the tabs.
  const renderBet = (tabbed) => {
    if (!betOpen) return;
    const g = betOpen.find(), lv = g ? null : betOpen.live(), G = g || lv;
    const body = $('bet-body'), strip = $('bet-strip');
    const key = G ? G.game_id + book : '';
    const still = !!key && body.dataset.game === key; // the same game again: update in place, no entrance
    const top = still ? betDlg.scrollTop : 0;
    body.innerHTML = ''; strip.innerHTML = ''; body.dataset.game = key;
    body.classList.toggle('still', still);
    $('bet-title').textContent = G ? `${G.away} at ${G.home}` : betOpen.title;
    $('bet-when').textContent = g ? kickLabel(g.kickoff) : lv ? `Kicked off ${kickLabel(lv.kickoff)}` : 'Betting';
    if (!G) {
      const e = el('div', 'empty');
      e.append(el('h2', '', 'No pre-game lines for this game'), el('p', '', 'Lines are pulled before kickoff, for the games in the next kickoff window. Open Betting and press Refresh lines once this game is next up.'));
      const open = el('button', 'btn small', 'Open Betting'); open.type = 'button'; open.addEventListener('click', () => { betDlg.close(); go('betting'); });
      e.appendChild(open); body.appendChild(e); return;
    }
    const part = G.books[book], { B, name } = bookOf(), ph = lv ? phaseOf(lv) : 'pre';
    const legs = part ? part.legs : [], lines = part ? part.lines || [] : [], men = playersOf(lines);
    const picks = legs.filter(good), pickKeys = new Set(picks.map(pickKey)), pickOf = (x) => pickKeys.has(pickKey(x));
    const [, , awayCode, homeCode] = String(G.game_id).split('_');
    const markets = book !== 'underdog' && G.lines ? G.lines.markets : [], marketPicks = markets.filter(isPick).map((m) => marketLeg(m, G, awayCode, homeCode));
    if (lv) {
      const madeAt = new Date(lv.made).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
      const age = Math.max(0, Math.round((Date.parse(lv.made) - Date.parse(lv.lines_pulled)) / 60000));
      const bar = el('div', 'gamebar'); bar.append(scoreBox(lv), standBox(picks, ph, still)); strip.appendChild(bar);
      if (ph !== 'wait') { const c = companionNode(lv, men, pickOf, markets, part); if (c) strip.appendChild(c); }
      if (lv.error) strip.appendChild(callLine('badge warn', 'No box score', 'ESPN did not answer for this game. The picks are shown as they were made.'));
      strip.appendChild(callLine(lv.final_call ? 'badge ok' : 'badge warn', lv.final_call ? 'Final call' : 'Early look',
        lv.final_call ? `These picks were made at ${madeAt} on lines ${age} min old, inside the last hour before kickoff.`
          : `These picks were made at ${madeAt} on lines ${age} min old. That is earlier or staler than the window the 2025 test was run on, so read them as an early look.`));
      if (book !== 'underdog') strip.appendChild(callLine('badge warn', 'Not proven', `${name} picks are for paper only. On 2025 closing prices this method showed no profit there.`));
      const meta = el('div', 'meta'); meta.append(el('span', '', 'Box score from ESPN'), el('span', '', 'Checked every 20 seconds while this is open')); strip.appendChild(meta);
    } else {
      const sc = g.scratches, outs = sc && sc.out ? sc.out.length : 0, sim = g.lines && g.lines.sim;
      stripInto(strip, g, [`Lines ${ageText(minsOld(g.lines_pulled))}`, sc && (sc.error ? 'Scratches not checked' : outs ? `${outs} ruled out today: ${sc.out.join(', ')}` : 'No one ruled out today'),
        sim && `We simulate ${nick(g.away)} ${Math.round(sim.away_points)}, ${nick(g.home)} ${Math.round(sim.home_points)}`], name, !B || B.proven);
    }
    const tiers = part && part.tiers, nTiers = tiers && !tiers.why ? TIERS.filter(([k]) => tiers[k]).length : 0;
    const tabs = tabRow('tabs', 'Part of the game page', [['picks', 'Picks', picks.length + marketPicks.length], ['props', 'Props', lines.length], ['game', 'Game', markets.length], ['parlays', 'Parlays', nTiers]], betTab, (k) => { betTab = k; remember('bet.tab', k); });
    body.appendChild(tabs);
    const noLines = `${name} had no player lines up for this game at the last pull${lv ? ' before kickoff' : ''}.`;
    if (betTab === 'props') {
      body.appendChild(tabRow('sub', 'Position', [['all', 'All'], ...POSITIONS.map((p) => [p, p, men.filter((x) => x.pos === p).length])], betPos, (k) => { betPos = k; remember('bet.pos', k); }));
      if (!lines.length) body.appendChild(el('p', 'quiet-line', noLines));
      else body.appendChild(boardNode(G, men, betPos === 'all' ? POSITIONS : [betPos], betPos === 'all', pickOf, awayCode, homeCode));
    } else if (betTab === 'game') {
      body.appendChild(tabRow('sub', 'Market', [['all', 'All'], ...markets.map((m) => [m.market, MARKET_WORDS[m.market] || m.name])], betMkt, (k) => { betMkt = k; remember('bet.mkt', k); }));
      const shown = markets.filter((m) => betMkt === 'all' || m.market === betMkt);
      if (book === 'underdog') body.appendChild(el('p', 'quiet-line', NO_UNDERDOG_LINES));
      else if (!markets.length) body.appendChild(el('p', 'quiet-line', 'No game lines have been pulled for this game yet.'));
      else if (!shown.length) body.appendChild(el('p', 'quiet-line', `No ${MARKET_WORDS[betMkt] || betMkt} line on this game.`));
      else { const grid = el('div', 'props'); shown.forEach((m, i) => grid.appendChild(lineCard(m, i, null))); body.append(grid, el('p', 'quiet-line', FAIR_NOTE)); }
      if (G.lines && G.lines.sim) body.appendChild(simNode(G));
      if (betMkt === 'all') { if (G.brief) body.appendChild(briefNode(G)); body.append(...outNodes(G)); }
    } else if (betTab === 'parlays') {
      if (!legs.length) body.appendChild(el('p', 'quiet-line', noLines));
      else {
        // With no score there is nothing to hold a stack's picks against, so they are shown as they were made.
        const asMade = (t) => { if (!t || t.why) return t; const o = { ...t }; for (const [k] of TIERS) if (o[k]) o[k] = { ...o[k], live: null, legs: o[k].legs.map((x) => ({ ...x, live: null })) }; return o; };
        body.append(headWith(lv ? 'Parlays made before kickoff' : 'Parlays in this game', undefined, stakeBox(), bankrollBox()), slips(ph === 'wait' ? asMade(tiers) : tiers));
        paintStake();
      }
    } else {
      const all = [...picks, ...marketPicks].sort((a, b) => b.edge - a.edge);
      if (!all.length) body.appendChild(el('p', 'quiet-line', !lines.length ? noLines : lv ? `No ${name} pick cleared its break-even before kickoff. Every priced line is under Props.` : `No ${name} bet in this game clears its break-even right now. Every priced line is under Props; the spread, moneyline and total are under Game.`));
      else { const list = el('div', 'plist'); all.forEach((x, i) => list.appendChild(pickRow(x, i, roleOf(men, x)))); body.appendChild(list); }
    }
    // A tab click keeps the scroll unless the tabs have gone off the top, then it comes back to them.
    betDlg.scrollTop = tabbed ? Math.min(top, Math.max(0, tabs.offsetTop - 90)) : top;
  };
  const openBet = (find, live, title) => { betOpen = { find, live, title }; $('bet-body').dataset.game = ''; renderBet(); if (!betDlg.open) betDlg.showModal(); betDlg.scrollTop = 0; loadLive(); };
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
    renderBets(); renderBet(); paintClocks();
  };
  // The record changes when a game goes final, so it is asked for every five minutes at most.
  let recordAt = 0;
  const loadRecord = async () => {
    if (!bets.up || Date.now() - recordAt < 300000) return;
    recordAt = Date.now();
    try { bets.record = await api('/api/bets/record'); } catch { return; }
    renderBets();
  };
  // Games that have kicked off. Asked for only while someone is looking, and painted only when something moved.
  let liveSeen = '', liveIds = '';
  const loadLive = async () => {
    if (!bets.up) return;
    let data = null;
    try { data = await api('/api/bets/live'); } catch {}
    const key = data ? JSON.stringify({ ...data, at: 0 }) : '';
    if (key === liveSeen) return;
    const was = {}; for (const g of (bets.live && bets.live.games) || []) if (g.live && g.live.home) was[g.game_id] = g.live;
    moved = new Set();
    for (const g of data ? data.games : []) for (const side of ['away', 'home']) if (was[g.game_id] && g.live && g.live[side] && g.live[side].score !== was[g.game_id][side].score) moved.add(g.game_id + side);
    liveSeen = key; bets.live = data;
    // A new score or clock repaints the games that are on, not the whole page.
    const top = view === 'betting' && $('bets').querySelector('.bcol.inplay'), any = !!(data && data.games.length);
    if (top && any) paintInPlay(top); else if (top || any) renderBets();
    renderBet();
    moved = new Set();
    const ids = data ? data.games.map((g) => g.game_id).join() : '';
    if (ids !== liveIds) { liveIds = ids; if (L && L.league === 'nfl' && !converting) renderBoard(L); }
  };
  const checkBets = async () => {
    let h = { up: false };
    try { h = await api('/api/bets/health'); } catch {}
    const was = bets.up;
    bets.up = !!h.up;
    $('nav-betting').hidden = !bets.up;
    if (bets.up && !bets.busy && (!bets.board || bets.board.made !== h.made)) await loadBets();
    if (bets.up && (bets.live === null || view === 'betting' || betDlg.open)) await loadLive();
    if (view === 'betting') loadRecord();
    if (bets.up === was) return;
    if (L && L.league === 'nfl' && !converting) renderBoard(L);
    if (!bets.up && view === 'betting') go('home');
    if (!bets.up && betDlg.open) betDlg.close();
  };
  // Every 20 seconds once the engine answers. Until it does, every 2 seconds for the first
  // three minutes: at launch the app starts the engine as this page loads, so the first
  // check misses it, and waiting a full 20 seconds for the next one held the Betting tab back.
  const pollBets = () => setTimeout(async () => {
    if (document.visibilityState === 'visible') await checkBets();
    pollBets();
  }, bets.up || performance.now() > 180000 ? 20000 : 2000);
  pollBets();
  // Nothing is asked for while the window is covered, so catch up the moment it is seen again.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkBets(); });
  // Ages move with the clock, and the final call counts down.
  setInterval(() => { if (view === 'betting') betsStrip(); }, 60000);
  setInterval(() => { if (document.visibilityState === 'visible' && (view === 'betting' || betDlg.open)) paintClocks(); }, 1000);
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
