// Room music uses YouTube's official embedded player on each device. Only the
// queue and playback commands travel over PeerJS; audio is never relayed by us.
(() => {
  'use strict';
  const MAX_QUEUE = 200;
  const MAX_IMPORT = 200;
  const MAX_DURATION = 7 * 24 * 60 * 60;
  const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
  const LIST_ID = /^[A-Za-z0-9_-]{10,80}$/;
  const $ = id => document.getElementById(id);
  const panel = $('musicPanel');
  const toggle = $('musicToggle');
  const status = $('musicStatus');
  const queueEl = $('musicQueue');
  let state;
  let serial = 0;
  // The host owns the shuffle bag and history, so each song is visited once
  // per cycle and every listener follows the same order.
  let shuffleBag = [];
  let shuffleHistory = [];
  let player = null;
  let playerPromise = null;
  let apiPromise = null;
  let listening = false;
  let loadedKey = null;
  let importing = null;
  let lastDurationReport = 0;
  let currentTitle = '';
  let queueSignature = '';

  function freshState() {
    return {queue: [], current: null, playing: false, position: 0, updatedAt: Date.now(), duration: 0, shuffle: false, repeat: 'off', revision: 0};
  }
  state = freshState();
  const inRoom = () => !!localPlayer;
  const text = value => { status.textContent = value; };
  const updateAudioSession = () => { if (typeof updateRoomAudioSession === 'function') updateRoomAudioSession(); };
  function positionNow() {
    const elapsed = state.playing ? Math.max(0, (Date.now() - state.updatedAt) / 1000) : 0;
    return Math.min(state.duration || MAX_DURATION, Math.max(0, state.position + elapsed));
  }
  function snapshot() {
    return { queue: state.queue.map(({key, id}) => ({key, id})), current: state.current,
      playing: state.playing, position: positionNow(), duration: state.duration,
      shuffle: state.shuffle, repeat: state.repeat, revision: state.revision };
  }
  function track() { return state.queue.find(item => item.key === state.current) || null; }
  function asTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '–:––';
    const n = Math.floor(seconds), hours = Math.floor(n / 3600), minutes = Math.floor(n / 60) % 60, secs = n % 60;
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}` : `${minutes}:${String(secs).padStart(2, '0')}`;
  }
  function parseLink(input) {
    if (typeof input !== 'string' || input.length > 2048) return null;
    let url;
    try { url = new URL(input.trim()); } catch (_) { return null; }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtu.be', 'youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(host)) return null;
    const list = url.searchParams.get('list');
    if (list) return LIST_ID.test(list) ? {type: 'playlist', id: list} : null;
    let id = host.endsWith('youtu.be') ? url.pathname.split('/')[1] : url.searchParams.get('v');
    if (!id && /^(\/embed\/|\/shorts\/|\/live\/)/.test(url.pathname)) id = url.pathname.split('/')[2];
    return VIDEO_ID.test(id || '') ? {type: 'video', id} : null;
  }
  function freezePosition() { state.position = positionNow(); state.updatedAt = Date.now(); }
  function setCurrent(key) { state.current = key; state.position = 0; state.duration = 0; state.updatedAt = Date.now(); }
  function shuffleKeys(keys) {
    for (let i = keys.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [keys[i], keys[j]] = [keys[j], keys[i]];
    }
    return keys;
  }
  function resetShuffle() {
    shuffleBag = shuffleKeys(state.queue.filter(item => item.key !== state.current).map(item => item.key));
    shuffleHistory = [];
  }
  function advance(direction, ended = false) {
    if (!state.queue.length) { state.current = null; state.position = 0; state.duration = 0; state.playing = false; return; }
    if (ended && state.repeat === 'one') { setCurrent(state.current); return; }
    const index = state.queue.findIndex(item => item.key === state.current);
    if (state.shuffle) {
      if (direction < 0) {
        if (shuffleHistory.length) {
          const previous = shuffleHistory.pop();
          shuffleBag.unshift(state.current);
          setCurrent(previous);
        } else setCurrent(state.current);
        return;
      }
      if (!shuffleBag.length && state.repeat === 'all') {
        shuffleBag = shuffleKeys(state.queue.filter(item => item.key !== state.current).map(item => item.key));
        if (!shuffleBag.length) { setCurrent(state.current); return; }
      }
      if (shuffleBag.length) {
        shuffleHistory.push(state.current);
        setCurrent(shuffleBag.shift());
        return;
      }
      state.position = state.duration || positionNow(); state.updatedAt = Date.now(); state.playing = false;
      return;
    }
    let target = index + direction;
    if (target >= state.queue.length || target < 0) {
      if (state.repeat === 'all') target = (target + state.queue.length) % state.queue.length;
      else if (target < 0) target = 0;
      else { state.position = state.duration || positionNow(); state.updatedAt = Date.now(); state.playing = false; return; }
    }
    setCurrent(state.queue[Math.max(0, target)].key);
  }

  function changed(forceSeek = false) {
    state.revision++;
    render();
    syncPlayer(forceSeek);
    broadcastToGuests({type: 'music_state', music: snapshot()});
  }
  function handleRequest(action) {
    if (!isHost || !inRoom() || !action || typeof action !== 'object') return false;
    const current = track();
    switch (action.kind) {
      case 'add': {
        if (!Array.isArray(action.ids) || !action.ids.length || action.ids.length > MAX_IMPORT || !action.ids.every(id => typeof id === 'string' && VIDEO_ID.test(id)) || state.queue.length + action.ids.length > MAX_QUEUE) return false;
        const added = action.ids.map(id => ({key: `track-${++serial}`, id}));
        state.queue.push(...added);
        if (!state.current) { setCurrent(state.queue[0].key); if (state.shuffle) resetShuffle(); }
        else if (state.shuffle) shuffleBag = shuffleKeys([...shuffleBag, ...added.map(item => item.key)]);
        break;
      }
      case 'play':
        if (!current) return false;
        if (!state.playing) { if (state.duration && positionNow() >= state.duration) state.position = 0; state.updatedAt = Date.now(); state.playing = true; }
        break;
      case 'pause':
        if (!current) return false;
        freezePosition(); state.playing = false; break;
      case 'seek':
        if (!current || !Number.isFinite(action.position) || action.position < 0 || action.position > MAX_DURATION) return false;
        state.position = Math.min(action.position, state.duration || MAX_DURATION); state.updatedAt = Date.now(); break;
      case 'next': if (!current) return false; advance(1); break;
      case 'previous': if (!current) return false; advance(-1); break;
      case 'select':
        if (typeof action.key !== 'string' || !state.queue.some(item => item.key === action.key)) return false;
        setCurrent(action.key); if (state.shuffle) resetShuffle(); break;
      case 'remove': {
        const i = state.queue.findIndex(item => item.key === action.key);
        if (i < 0) return false;
        const wasCurrent = state.current === action.key;
        state.queue.splice(i, 1);
        shuffleBag = shuffleBag.filter(key => key !== action.key);
        shuffleHistory = shuffleHistory.filter(key => key !== action.key);
        if (wasCurrent && state.queue.length) {
          setCurrent(state.queue[Math.min(i, state.queue.length - 1)].key);
          shuffleBag = shuffleBag.filter(key => key !== state.current);
        }
        else if (wasCurrent) { state.current = null; state.position = 0; state.duration = 0; state.playing = false; }
        break;
      }
      case 'clear': state.queue = []; state.current = null; state.position = 0; state.duration = 0; state.playing = false; shuffleBag = []; shuffleHistory = []; break;
      case 'shuffle': if (typeof action.value !== 'boolean') return false; state.shuffle = action.value; if (state.shuffle) resetShuffle(); else { shuffleBag = []; shuffleHistory = []; } break;
      case 'repeat': if (!['off', 'all', 'one'].includes(action.value)) return false; state.repeat = action.value; break;
      case 'duration':
        if (!current || action.key !== state.current || !Number.isFinite(action.duration) || action.duration <= 0 || action.duration > MAX_DURATION) return false;
        if (Math.abs(state.duration - action.duration) < 1) return false;
        freezePosition(); state.duration = action.duration; break;
      case 'ended':
        if (!current || action.key !== state.current || !state.playing) return false;
        // Ignore stale or premature end events from a buffered/desynced player.
        if (state.duration && positionNow() < state.duration - 3) return false;
        advance(1, true); break;
      default: return false;
    }
    changed(['seek', 'next', 'previous', 'select', 'remove', 'ended'].includes(action.kind));
    return true;
  }
  function request(action) {
    if (!inRoom()) { text('Join a room first.'); return false; }
    if (isHost) return handleRequest(action);
    if (!guestConn || !guestConn.open) { text('Room connection is unavailable.'); return false; }
    guestConn.send({type: 'music_action', action});
    return true;
  }
  function receive(data) {
    if (!data || !Array.isArray(data.queue) || data.queue.length > MAX_QUEUE || !Number.isSafeInteger(data.revision) || data.revision < state.revision || !Number.isFinite(data.position) || data.position < 0 || data.position > MAX_DURATION || !Number.isFinite(data.duration) || data.duration < 0 || data.duration > MAX_DURATION || typeof data.playing !== 'boolean' || typeof data.shuffle !== 'boolean' || !['off', 'all', 'one'].includes(data.repeat)) return false;
    const keys = new Set();
    for (const item of data.queue) {
      if (!item || typeof item.key !== 'string' || !/^track-\d{1,12}$/.test(item.key) || keys.has(item.key) || typeof item.id !== 'string' || !VIDEO_ID.test(item.id)) return false;
      keys.add(item.key);
    }
    if (data.current !== null && !keys.has(data.current)) return false;
    if (data.playing && data.current === null) return false;
    const wasPlaying = state.playing;
    const needsSeek = data.revision > state.revision && data.current === state.current && Math.abs(data.position - positionNow()) > 0.2;
    state = {queue: data.queue.map(({key, id}) => ({key, id})), current: data.current, playing: data.playing,
      position: Math.min(data.position, data.duration || MAX_DURATION), duration: data.duration,
      shuffle: data.shuffle, repeat: data.repeat, revision: data.revision, updatedAt: Date.now()};
    if (!wasPlaying && state.playing && !listening) text('Room music is playing. Tap LISTEN ON THIS DEVICE for clear audio directly from YouTube.');
    render(); syncPlayer(needsSeek); return true;
  }
  function onResult(result) {
    if (result && result.kind === 'add' && typeof result.ok === 'boolean') {
      text(result.ok ? `Added ${result.count} song${result.count === 1 ? '' : 's'} to the room queue.` : 'Could not add songs: the queue may be full or the request was invalid.');
    }
  }
  function reset() {
    if (importing) finishImport(null, 'Playlist import canceled.');
    listening = false; updateAudioSession();
    if (player) { try { player.stopVideo(); } catch (_) {} }
    loadedKey = null; currentTitle = ''; serial = 0; shuffleBag = []; shuffleHistory = []; state = freshState();
    panel.hidden = true; panel.classList.remove('compact'); toggle.setAttribute('aria-expanded', 'false');
    $('musicCompact').textContent = '−'; $('musicCompact').setAttribute('aria-label', 'Minimize music controls');
    text('Each person should tap LISTEN here to hear YouTube directly.'); render();
  }
  function render() {
    const current = track();
    const needsListening = state.playing && !listening;
    toggle.textContent = needsListening ? '♪ LISTEN' : '♪ MUSIC';
    toggle.setAttribute('aria-label', needsListening ? 'Room music is playing. Open music to listen on this device' : 'Open room music player');
    if (needsListening) toggle.classList.add('music-needs-listen');
    else toggle.classList.remove('music-needs-listen');
    $('musicNow').textContent = current ? `NOW: ${currentTitle || `YouTube ${current.id}`}` : 'Nothing in the queue yet';
    $('musicCount').textContent = String(state.queue.length);
    $('musicPlay').textContent = state.playing ? '❚❚ PAUSE' : '▶ PLAY';
    $('musicPlay').setAttribute('aria-label', state.playing ? 'Pause room music' : 'Play room music');
    $('musicShuffle').textContent = state.shuffle ? 'SHUFFLE ON' : 'SHUFFLE OFF';
    $('musicShuffle').setAttribute('aria-pressed', String(state.shuffle));
    $('musicRepeat').textContent = `REPEAT ${state.repeat.toUpperCase()}`;
    $('musicSeek').max = String(Math.floor(state.duration || 0));
    $('musicSeek').disabled = !current || !state.duration;
    if (document.activeElement !== $('musicSeek')) $('musicSeek').value = String(Math.floor(positionNow()));
    $('musicElapsed').textContent = asTime(positionNow());
    $('musicDuration').textContent = state.duration ? asTime(state.duration) : '–:––';
    $('musicListen').textContent = listening ? '♪ LISTENING ON THIS DEVICE' : '▶ LISTEN ON THIS DEVICE';
    if (listening) $('musicListen').classList.add('is-listening');
    else $('musicListen').classList.remove('is-listening');
    const signature = JSON.stringify([state.queue, state.current, currentTitle]);
    if (signature === queueSignature) return;
    queueSignature = signature;
    queueEl.replaceChildren();
    state.queue.forEach((item, i) => {
      const li = document.createElement('li');
      const pick = document.createElement('button'); pick.type = 'button'; pick.className = `btn-pixel${item.key === state.current ? ' current' : ''}`;
      pick.textContent = `${i + 1}. ${item.key === state.current && currentTitle ? currentTitle : `YouTube ${item.id}`}`;
      pick.setAttribute('aria-label', `Play queue item ${i + 1}, YouTube ${item.id}`);
      pick.onclick = () => request({kind: 'select', key: item.key});
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'btn-pixel'; remove.textContent = '×';
      remove.setAttribute('aria-label', `Remove queue item ${i + 1}`); remove.onclick = () => request({kind: 'remove', key: item.key});
      li.append(pick, remove); queueEl.appendChild(li);
    });
  }
  function loadAPI() {
    if (window.YT && typeof window.YT.Player === 'function') return Promise.resolve();
    if (apiPromise) return apiPromise;
    apiPromise = new Promise((resolve, reject) => {
      let done = false;
      const timeout = setTimeout(() => finish(new Error('YouTube did not respond.')), 15000);
      const previous = window.onYouTubeIframeAPIReady;
      function finish(error) { if (done) return; done = true; clearTimeout(timeout); if (error) reject(error); else resolve(); }
      window.onYouTubeIframeAPIReady = () => { if (typeof previous === 'function') previous(); finish(); };
      const script = document.createElement('script'); script.src = 'https://www.youtube.com/iframe_api';
      script.onerror = () => finish(new Error('Could not load YouTube.'));
      document.head.appendChild(script);
    }).catch(error => { apiPromise = null; throw error; });
    return apiPromise;
  }
  function ensurePlayer() {
    if (player) return Promise.resolve(player);
    if (playerPromise) return playerPromise;
    playerPromise = loadAPI().then(() => new Promise((resolve, reject) => {
      let settled = false;
      const timeout = setTimeout(() => { if (!settled) { settled = true; reject(new Error('YouTube player did not load.')); } }, 15000);
      try {
        new window.YT.Player('musicPlayer', {
          width: '200', height: '200',
          playerVars: {playsinline: 1, controls: 1, origin: window.location.origin, rel: 0},
          events: {
            onReady: e => { if (settled) return; settled = true; clearTimeout(timeout); player = e.target; player.setVolume(Number($('musicVolume').value)); resolve(player); syncPlayer(true); },
            onStateChange: onPlayerState,
            onError: onPlayerError,
            onAutoplayBlocked: () => { listening = false; updateAudioSession(); render(); text('Autoplay was blocked. Tap LISTEN, then press play in the YouTube player if needed.'); },
          },
        });
      } catch (error) { clearTimeout(timeout); settled = true; reject(error); }
    })).catch(error => { playerPromise = null; throw error; });
    return playerPromise;
  }
  function reportDuration() {
    const item = track();
    if (!player || !item || importing || typeof player.getVideoData !== 'function') return;
    const data = player.getVideoData();
    if (!data || data.video_id !== item.id) return;
    if (typeof data.title === 'string' && data.title !== currentTitle) { currentTitle = data.title.slice(0, 160); render(); }
    const duration = Number(player.getDuration());
    if (Number.isFinite(duration) && duration > 0 && Math.abs(duration - state.duration) >= 1 && Date.now() - lastDurationReport > 2000) {
      lastDurationReport = Date.now(); request({kind: 'duration', key: item.key, duration});
    }
  }
  function onPlayerState(event) {
    if (importing) {
      if (event.data === 5) {
        let ids = [];
        try { ids = event.target.getPlaylist() || []; } catch (_) {}
        if (Array.isArray(ids) && ids.length) finishImport(ids);
      }
      return;
    }
    reportDuration();
    if (event.data === 0 && listening && state.playing && track()) request({kind: 'ended', key: state.current});
  }
  function onPlayerError(event) {
    if (importing) { finishImport(null, 'Could not load this playlist. It may be private or unavailable.'); return; }
    text(`YouTube could not play this video (error ${Number(event.data) || 'unknown'}). Try another song or skip it.`);
  }
  function syncPlayer(forceSeek = false) {
    if (!player || importing) return;
    const item = track();
    if (!item) { if (loadedKey) { try { player.stopVideo(); } catch (_) {} } loadedKey = null; currentTitle = ''; return; }
    try {
      const position = positionNow();
      if (loadedKey !== item.key) {
        loadedKey = item.key; currentTitle = '';
        if (listening && !panel.hidden && state.playing) player.loadVideoById({videoId: item.id, startSeconds: position});
        else player.cueVideoById({videoId: item.id, startSeconds: position});
        render();
      } else {
        const localTime = Number(player.getCurrentTime());
        if ((forceSeek || (Number.isFinite(localTime) && Math.abs(localTime - position) > 2.5)) && typeof player.seekTo === 'function') player.seekTo(position, true);
        const playerState = player.getPlayerState();
        if (listening && !panel.hidden && state.playing && playerState !== 1 && playerState !== 3) player.playVideo();
        else if ((!listening || panel.hidden || !state.playing) && playerState === 1) player.pauseVideo();
      }
      reportDuration();
    } catch (_) { text('YouTube player is unavailable. Try reopening the music player.'); }
  }
  function finishImport(ids, error) {
    if (!importing) return;
    const pending = importing; importing = null; clearTimeout(pending.timer); loadedKey = null;
    if (ids && ids.length) {
      const inputLink = parseLink($('musicLink').value);
      if (inputLink && inputLink.type === 'playlist' && inputLink.id === pending.id) $('musicLink').value = '';
      const usable = ids.filter(id => typeof id === 'string' && VIDEO_ID.test(id));
      const room = MAX_QUEUE - state.queue.length;
      const chosen = usable.slice(0, Math.min(MAX_IMPORT, room));
      if (chosen.length && request({kind: 'add', ids: chosen})) text(`${isHost ? 'Added' : 'Requested'} ${chosen.length} playlist song${chosen.length === 1 ? '' : 's'}${usable.length > chosen.length ? ' (queue limit reached)' : ''}.`);
      else text('The playlist is empty or the room queue is full.');
    } else text(error || 'This playlist is empty or unavailable.');
    syncPlayer(true);
  }
  async function importPlaylist(id) {
    if (importing) { text('Wait for the current playlist import to finish.'); return; }
    try {
      text('Loading playlist in your YouTube player…');
      const target = await ensurePlayer();
      if (!inRoom() || panel.hidden) return;
      importing = {id, timer: setTimeout(() => finishImport(null, 'Playlist could not be loaded. It may be private, unavailable, or blocked by YouTube.'), 15000)};
      target.cuePlaylist({listType: 'playlist', list: id, index: 0});
    } catch (_) { text('Could not load YouTube. Check your connection and try again.'); }
  }
  toggle.onclick = () => {
    panel.hidden = false; toggle.setAttribute('aria-expanded', 'true'); render();
    ensurePlayer().catch(() => text('Could not load YouTube. Check your connection and reopen the player.'));
  };
  $('musicClose').onclick = () => {
    if (importing) finishImport(null, 'Playlist import canceled.');
    listening = false; updateAudioSession(); panel.hidden = true; toggle.setAttribute('aria-expanded', 'false');
    text('Tap LISTEN ON THIS DEVICE to hear YouTube directly.');
    if (player) { try { player.pauseVideo(); } catch (_) {} }
    render();
  };
  $('musicCompact').onclick = () => {
    const compact = panel.classList.toggle('compact');
    $('musicCompact').textContent = compact ? '+' : '−';
    $('musicCompact').setAttribute('aria-label', compact ? 'Expand music controls' : 'Minimize music controls');
  };
  $('musicListen').onclick = () => {
    listening = true; updateAudioSession(); render();
    if (player) { syncPlayer(true); if (state.playing) { try { player.playVideo(); } catch (_) {} } }
    else ensurePlayer().then(() => { if (!panel.hidden) syncPlayer(true); }).catch(() => { listening = false; updateAudioSession(); render(); text('Could not load YouTube. Check your connection and try again.'); });
    text(state.playing ? 'Listening here. If audio does not start, press play in the YouTube player.' : 'Ready to listen. Use PLAY to start room music.');
  };
  $('musicAddForm').onsubmit = event => {
    event.preventDefault();
    if (!inRoom()) { text('Join a room first.'); return; }
    const input = $('musicLink'), link = parseLink(input.value);
    if (!link) { text('Paste a valid YouTube video or playlist link.'); return; }
    if (link.type === 'playlist') importPlaylist(link.id);
    else if (state.queue.length >= MAX_QUEUE) text('The room queue is full (200 songs).');
    else if (request({kind: 'add', ids: [link.id]})) { input.value = ''; text(isHost ? 'Song added to the room queue.' : 'Song requested; waiting for the host.'); }
  };
  $('musicPlay').onclick = () => { if (!state.playing) { listening = true; updateAudioSession(); render(); if (player) syncPlayer(true); } request({kind: state.playing ? 'pause' : 'play'}); };
  $('musicPrev').onclick = () => request({kind: 'previous'});
  $('musicNext').onclick = () => request({kind: 'next'});
  $('musicShuffle').onclick = () => request({kind: 'shuffle', value: !state.shuffle});
  $('musicRepeat').onclick = () => request({kind: 'repeat', value: state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off'});
  $('musicSeek').onchange = () => request({kind: 'seek', position: Number($('musicSeek').value)});
  $('musicVolume').oninput = () => { if (player) { try { player.setVolume(Number($('musicVolume').value)); } catch (_) {} } };
  $('musicClear').onclick = () => request({kind: 'clear'});
  window.LofiMusic = {reset, snapshot, receive, handleRequest, parseLink, onResult, isListening: () => listening};
  render();
  setInterval(() => {
    if (!inRoom()) return;
    if (isHost && state.playing && state.duration && positionNow() >= state.duration) { advance(1, true); changed(true); }
    else if (isHost && state.current) broadcastToGuests({type: 'music_state', music: snapshot()});
    if (!panel.hidden) { render(); syncPlayer(); }
  }, 2000);
})();
