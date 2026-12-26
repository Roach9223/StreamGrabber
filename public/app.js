// StreamGrabber console. One page, hash-routed views, a dock for playback and cast.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const urlIn = $('url'), m3u8In = $('m3u8'), refIn = $('referer');
  const convertBtn = $('convert'), streamBtn = $('stream'), checkBtn = $('check');
  const status = $('status'), log = $('log'), badge = $('badge'), resTitle = $('res-title'), cmdline = $('cmdline'), checkOut = $('check-out');
  let mpv = { found: false, path: '' };
  // The page only ever runs on the machine the app runs on, so the browser can say which system that is.
  const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
  const HERE = IS_MAC ? 'mpv on this Mac' : 'mpv on this PC';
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
    // PowerShell on Windows, a shell line on a Mac.
    const psq = (s) => "'" + String(s).replace(/'/g, IS_MAC ? "'\\''" : "''") + "'";
    cmdline.textContent = [...(IS_MAC ? [] : ['&']), psq(mpv.path || (IS_MAC ? 'mpv' : 'mpv.exe')), '--no-ytdl', psq(location.origin + '/relay/<session>/index.m3u8')].join(' ');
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
    $('mpv-path').textContent = mpv.found ? mpv.path : `Not found. Install it with ${IS_MAC ? 'brew install mpv' : 'winget install mpv'}, or set the path.`;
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
      setNow({ title: s.last.title || s.last.m3u8, meta: s.playing ? HERE : 'mpv', since: s.last.at, playing: s.playing });
    } else renderCommand();
  };

  // ---- resolve a page to a stream. Resolves to { ok, r } or { ok: false, code, message }; never rejects.
  // cancel() drops the connection, which stops the work on the server, and settles the promise as CANCELLED.
  const resolvePage = (u, onLog) => {
    const es = new EventSource('/api/resolve?url=' + encodeURIComponent(u));
    let stop = () => {};
    const p = new Promise((done) => {
      stop = (message = 'Cancelled.') => { es.close(); done({ ok: false, code: 'CANCELLED', message }); };
      es.addEventListener('log', (e) => { try { onLog(JSON.parse(e.data).message); } catch {} });
      es.addEventListener('done', (e) => { es.close(); done({ ok: true, r: JSON.parse(e.data) }); });
      es.addEventListener('error', (e) => {
        es.close();
        let message = 'Lost the connection to the local server.', code = 'CONN';
        try { if (e.data) { const d = JSON.parse(e.data); message = d.message || message; code = d.code || code; } } catch {}
        done({ ok: false, code, message });
      });
    });
    p.cancel = (message) => stop(message);
    return p;
  };
  // Stops the conversion on screen, whichever button started it. Null when nothing is running.
  let cancelNow = null;
  const short = (m) => (m.length > 90 ? m.slice(0, 88) + '…' : m);

  // ---- Home: convert. While it works the Convert button is the Cancel button.
  let homeJob = null;
  const doConvert = () => new Promise((done) => {
    nowPlay = null; $('now-next').hidden = true;
    const u = urlIn.value.trim();
    if (!isUrl(u)) { urlIn.classList.add('bad'); go('home'); setStatus('Paste the full match page link, starting with http.', 'err'); urlIn.focus(); return done({ ok: false, code: 'BAD_URL' }); }
    if (converting) { toast('Already converting something. Give it a few seconds.'); return done({ ok: false, code: 'BUSY' }); }
    go('home');
    converting = true;
    urlIn.classList.remove('bad');
    convertBtn.textContent = 'Cancel'; convertBtn.classList.remove('go');
    badge.hidden = true;
    log.hidden = false; log.textContent = '';
    setStatus('Loading the page in a headless browser', '', true);
    const t0 = performance.now();
    const finish = () => { converting = false; homeJob = null; convertBtn.textContent = 'Convert'; convertBtn.classList.add('go'); };
    homeJob = resolvePage(u, (message) => {
      log.textContent += (log.textContent ? '\n' : '') + message;
      log.scrollTop = log.scrollHeight;
      setStatus(short(message), '', true);
    });
    homeJob.then((res) => {
      finish();
      if (res.code === 'CANCELLED') { setStatus('Cancelled. Nothing was changed.'); return done(res); }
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
      setNow({ title: currentTitle || m3u8, meta: HERE, since: new Date().toISOString(), playing: true });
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
        track.addEventListener('click', () => openBet(liveGame(S, g)));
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
      bet.addEventListener('click', () => openBet(betGame(S, g) || liveGame(S, g)));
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
  const TRY_AT_ONCE = 3, TRY_MAX = 9, SLOW_MS = 20000;   // see firstVerified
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
    // The top three, and any further down that a search for a working stream has reached.
    info.streams.slice(0, Math.max(TRY_AT_ONCE, info.shown || 0)).forEach((s, i) => addPick(S, g, s, i));
  };
  const addPick = (S, g, s, i) => {
    const item = el('div', 's'); item.dataset.url = s.url;
    const nm = el('div', 'nm'); nm.append(el('b', '', s.name), el('span', '', [s.quality, s.thanks ? `${s.thanks} thanks` : s.channel].filter(Boolean).join(' · ')));
    nm.title = `${s.name} · ${[s.quality, s.reputation, s.language, s.channel].filter(Boolean).join(' · ')}${s.thanks ? ` · ${s.thanks} thanks` : ''}`;
    const acts = el('div', 'acts');
    const w = el('button', 'btn go', 'Watch'); w.type = 'button'; w.addEventListener('click', () => playOne(S, g, s, 'mpv'));
    const c = el('button', 'btn', 'Cast'); c.type = 'button'; c.addEventListener('click', () => playOne(S, g, s, 'cast'));
    acts.append(w, c);
    item.append(el('span', 'n', String(i + 1)), nm, acts);
    $('pick').appendChild(item);
  };
  const markPick = (s, state, text) => {
    const item = $('pick').querySelector(`.s[data-url="${CSS.escape(s.url)}"]`); if (!item) return;
    item.classList.toggle('busy', state === 'busy');
    const span = item.querySelector('.nm span');
    if (text) span.textContent = text;
    span.style.color = state === 'failed' ? 'var(--live)' : state === 'ok' ? 'var(--go)' : '';
  };
  // A busy row swaps its buttons for one Cancel button.
  const setRowBusy = (g, busy) => {
    const row = rowOf(g); if (!row) return;
    const old = row.querySelector('.acts .cancel'); if (old) old.remove();
    row.classList.toggle('busy', busy);
    row.querySelectorAll('.acts .btn').forEach((b) => { b.disabled = busy; });
    if (!busy) return;
    const c = el('button', 'btn small cancel', 'Cancel'); c.type = 'button';
    c.addEventListener('click', () => { if (cancelNow) cancelNow(); });
    row.querySelector('.acts').appendChild(c);
  };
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
  // The search for a working stream: three convert at a time and the first to verify wins. One that
  // fails, or is still going after SLOW_MS (a good one takes 3 to 5 s), hands its place to the next
  // on the list, down to TRY_MAX. Settles with { s, r } for the winner, or { s: null } with every
  // answer when none verified or Cancel was pressed.
  const firstVerified = (streams, onTry) => new Promise((done) => {
    const queue = streams.slice(0, TRY_MAX).map((s) => ({ s, busy: 0 }));
    const live = new Map();   // stream -> its conversion
    const answers = [];
    let over = false;
    const end = (v) => {
      if (over) return;
      over = true; cancelNow = null;
      live.forEach((job, s) => { job.cancel(); markPick(s, '', 'not needed'); });
      done({ answers, ...v });
    };
    const launch = (item) => {
      const { s } = item;
      const job = resolvePage(s.url, (m) => { if (!over) markPick(s, 'busy', short(m).slice(0, 48)); });
      const slow = setTimeout(() => job.cancel('took too long'), SLOW_MS);
      live.set(s, job);
      job.then((res) => {
        clearTimeout(slow);
        if (over) return;
        if (res.ok && res.r.verified) { live.delete(s); markPick(s, 'ok', 'verified'); end({ s, r: res.r }); return; }
        // The server converts three at a time. Told to wait, the stream keeps its place and asks again.
        if (res.code === 'BUSY' && item.busy++ < 5) { setTimeout(() => { if (!over) launch(item); }, 700); return; }
        live.delete(s);
        answers.push(res);
        markPick(s, 'failed', res.ok ? (res.r.status === 'not-live' ? 'not live yet' : 'did not verify') : short(res.message));
        pump();
      });
    };
    const pump = () => {
      while (!over && live.size < TRY_AT_ONCE && queue.length) {
        const item = queue.shift();
        onTry(item.s);
        markPick(item.s, 'busy', 'trying');
        launch(item);
      }
      if (!live.size && !queue.length) end({ s: null });
    };
    cancelNow = () => end({ s: null, cancelled: true });
    pump();
  });
  // Best stream for a game. A link that did not verify is never played from here: the relay reads
  // it the same way the check did, so it would open mpv onto nothing.
  const playGame = async (S, g, how) => {
    if (converting) { toast('Already converting something. Give it a few seconds.'); return; }
    const info = await ensureStreams(S, g);
    if (!info || info.error || !info.streams.length) { showPick(S, g); toast(info && info.error ? info.error : 'No streams listed for this game yet'); return; }
    if (mode === 'choose') { showPick(S, g); return; }
    if (converting) { toast('Already converting something. Give it a few seconds.'); return; }
    if (how === 'cast' && !pickedDevice()) { castNote('Pick a TV first.', 'err'); return; }
    showPick(S, g);
    converting = true; setRowBusy(g, true);
    const all = info.streams;
    rowSrc(g, all.length > 1 ? `Trying the top ${Math.min(TRY_AT_ONCE, all.length)} streams` : `Trying ${all[0].name}`, '', true);
    try {
      const res = await firstVerified(all, (s) => {
        const i = all.indexOf(s);
        if (i < TRY_AT_ONCE) return;
        info.shown = Math.max(info.shown || 0, i + 1);
        if (picked === g && !$('pick').querySelector(`.s[data-url="${CSS.escape(s.url)}"]`)) addPick(S, g, s, i);
        rowSrc(g, `Stream ${i + 1} of ${all.length}: trying ${s.name}`, '', true);
      });
      converting = false;
      if (res.s) {
        rowSrc(g, `${res.s.name} · ${how === 'cast' ? 'casting' : 'playing in mpv'}`, 'ok');
        const ok = await playResolved(S, g, res.s, res.r, how);
        if (!ok) rowSrc(g, `${res.s.name} resolved, but playback did not start`, 'err');
        return;
      }
      const notUp = (x) => (x.ok ? x.r.status === 'not-live' : x.code === 'EMBED_DOWN');
      if (res.cancelled) rowSrc(g, 'Cancelled', 'quiet');
      else if (res.answers.length && res.answers.every(notUp)) rowSrc(g, 'The streams are not up yet. They go up a few minutes before kickoff.', 'warn');
      else rowSrc(g, `None of the first ${res.answers.length} streams verified. Press More to try one by hand.`, 'err');
    } finally { converting = false; setRowBusy(g, false); }
  };
  // One chosen stream: resolve it and play whatever comes back.
  const playOne = async (S, g, s, how) => {
    if (converting) { toast('Already converting something. Give it a few seconds.'); return; }
    if (how === 'cast' && !pickedDevice()) { castNote('Pick a TV first.', 'err'); return; }
    converting = true; setRowBusy(g, true);
    markPick(s, 'busy', 'trying'); rowSrc(g, `Trying ${s.name}`, '', true);
    try {
      const job = resolvePage(s.url, (m) => markPick(s, 'busy', short(m).slice(0, 48)));
      cancelNow = () => job.cancel();
      const res = await job;
      converting = false; cancelNow = null;
      if (res.code === 'CANCELLED') { markPick(s, '', 'cancelled'); rowSrc(g, 'Cancelled', 'quiet'); return; }
      if (!res.ok || !res.r.m3u8) { markPick(s, 'failed', res.ok ? 'no stream found' : short(res.message)); rowSrc(g, `${s.name}: ${res.ok ? 'no stream found' : res.message}`, 'err'); return; }
      markPick(s, 'ok', res.r.verified ? 'verified' : 'unverified, trying anyway');
      rowSrc(g, `${s.name} · ${how === 'cast' ? 'casting' : 'playing in mpv'}`, res.r.verified ? 'ok' : 'warn');
      await playResolved(S, g, s, res.r, how);
    } finally { converting = false; setRowBusy(g, false); }
  };

  // ---- betting. A local engine does the math and the Betting view is its own app (public/betting) in an
  // iframe. This keeps the nav item in step with the engine and gives the board's Bet buttons a game to open.
  const bets = { up: false, board: null, live: null };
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
  // A Bet button names its game to the Betting app, then opens the view.
  const openBet = (G) => {
    const f = $('betting-frame');
    if (G && f.contentWindow) f.contentWindow.postMessage({ type: 'select', gameId: G.game_id }, location.origin);
    go('betting');
  };
  const loadBets = async () => { try { bets.board = await api('/api/bets/board'); } catch { bets.board = null; } };
  // Games that have kicked off, so a finished game's row can still find its game. Asked for while the football
  // board is showing; a new set of games redraws the board so its Bet buttons appear.
  let liveIds = '';
  const loadLive = async () => {
    if (!bets.up) return;
    try { bets.live = await api('/api/bets/live'); } catch { return; }
    const ids = bets.live ? bets.live.games.map((g) => g.game_id).join() : '';
    if (ids !== liveIds) { liveIds = ids; if (L && L.league === 'nfl' && !converting) renderBoard(L); }
  };
  const checkBets = async () => {
    let h = { up: false };
    try { h = await api('/api/bets/health'); } catch {}
    const was = bets.up;
    bets.up = !!h.up;
    $('nav-betting').hidden = !bets.up;
    if (bets.up && (!bets.board || bets.board.made !== h.made)) await loadBets();
    if (bets.up && (bets.live === null || (L && L.league === 'nfl'))) await loadLive();
    if (bets.up === was) return;
    if (L && L.league === 'nfl' && !converting) renderBoard(L);
    if (!bets.up && view === 'betting') go('home');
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

  // ---- wiring
  convertBtn.addEventListener('click', () => (homeJob ? homeJob.cancel() : doConvert()));
  streamBtn.addEventListener('click', doStream);
  checkBtn.addEventListener('click', doCheck);
  urlIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); doConvert(); } });
  urlIn.addEventListener('input', () => urlIn.classList.remove('bad'));
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doStream(); } });
  if (IS_MAC) { $('mod-key').textContent = 'Cmd'; $('mpv-input').placeholder = '/opt/homebrew/bin/mpv'; }
  [m3u8In, refIn].forEach((x) => x.addEventListener('input', renderCommand));
  $('paste').addEventListener('click', async () => {
    try { const t = (await navigator.clipboard.readText()).trim(); if (t) { urlIn.value = t; urlIn.classList.remove('bad'); doConvert(); } else toast('Clipboard is empty'); }
    catch { urlIn.focus(); toast(`Clipboard blocked. Use ${IS_MAC ? 'Cmd' : 'Ctrl'}+V`); }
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
