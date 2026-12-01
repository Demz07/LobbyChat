// Room music uses YouTube's official embedded player on each device. Only the
// queue edits travel over PeerJS; playback and audio stay on each device.
(() => {
  'use strict';
  const MAX_QUEUE = 200;
  const MAX_IMPORT = 200;
  const MAX_DURATION = 7 * 24 * 60 * 60;
  const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
  const LIST_ID = /^[A-Za-z0-9_-]{10,80}$/;
  const $ = id => document.getElementById(id);
  const panel = $('musicPanel');
  const dragHandle = $('musicDragHandle');
  const toggle = $('musicToggle');
  const restore = $('musicRestore');
  const status = $('musicStatus');
  const queueEl = $('musicQueue');
  let state;
  let serial = 0;
  // Shuffle and playback are local; only the host-managed queue is shared.
  let shuffleBag = [];
  let shuffleHistory = [];
  let player = null;
  let playerPromise = null;
  let apiPromise = null;
  let listening = false;
  let micActive = false;
  let resumeAfterMic = false;
  let loadedKey = null;
  let importing = null;
  let currentTitle = '';
  let queueSignature = '';
  let drag = null;
  let panelPosition = null;
  let openedOnce = false;
  let tucked = false;
  let artworkId = null;
  let searchGeneration = 0;
  let metadataGeneration = 0;
  const titleCache = new Map();
  const titlePending = new Set();
  const titleFailed = new Set();
  // Public community instance: no account or key required. See the privacy note in the UI.
  const SEARCH_PROVIDER = 'https://yt.chocolatemoo53.com';
  const cleanTitle = value => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 160) : '';
  let titleWork = [];
  let titleActive = 0;
  let titleStopped = false;
  async function providerJSON(path, params = {}) {
    const url = new URL(path, SEARCH_PROVIDER);
    Object.entries(params).forEach(([name, value]) => url.searchParams.set(name, value));
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url.toString(), {signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer'});
      if (response.status === 404) { const error = new Error('Video unavailable'); error.missing = true; throw error; }
      if (!response.ok) throw new Error('Search provider unavailable');
      return await response.json();
    } finally { clearTimeout(timeout); }
  }
  function cacheTitle(id, title) {
    const value = cleanTitle(title);
    if (VIDEO_ID.test(id) && value) { titleCache.set(id, value); titleFailed.delete(id); return true; }
    return false;
  }
  function titleFor(item) {
    return titleCache.get(item.id) || item.title || (item.key === state.current && currentTitle) || 'Title unavailable';
  }
  // Limit requests to the volunteer service and stop on provider/network failure.
  // Closing the player pauses new lookups, and resetting invalidates old responses.
  function pumpTitles() {
    while (!panel.hidden && inRoom() && !titleStopped && titleActive < 2 && titleWork.length) {
      const id = titleWork.shift();
      if (titleCache.has(id) || !state.queue.some(item => item.id === id)) { titlePending.delete(id); continue; }
      const generation = metadataGeneration;
      titleActive++;
      providerJSON(`/api/v1/videos/${id}`, {fields: 'title,videoId'}).then(data => {
        if (generation !== metadataGeneration) return;
        if (!data || data.videoId !== id || !cacheTitle(id, data.title)) titleFailed.add(id);
        render();
      }).catch(error => {
        if (generation !== metadataGeneration) return;
        titleFailed.add(id);
        if (!error.missing) {
          titleStopped = true;
          titleWork.forEach(queued => { titlePending.delete(queued); titleFailed.add(queued); });
          titleWork = [];
          $('musicTitleStatus').textContent = 'Title service unavailable. Try ↻ TITLES later.';
        }
      }).finally(() => {
        if (generation !== metadataGeneration) return;
        titleActive--; titlePending.delete(id);
        if (!titleStopped && !titleWork.length && !titleActive && $('musicTitleStatus').textContent === 'Loading queue titles…') {
          $('musicTitleStatus').textContent = titleFailed.size ? 'Some titles are unavailable. Try ↻ TITLES later.' : 'Queue titles updated.';
        }
        pumpTitles();
      });
    }
  }
  function lookupQueueTitles(retry = false) {
    if (retry) { titleFailed.clear(); titleStopped = false; }
    const ids = [...new Set(state.queue.map(item => item.id))].filter(id => !titleCache.has(id) && !titlePending.has(id) && !titleFailed.has(id));
    ids.forEach(id => { titlePending.add(id); titleWork.push(id); });
    if (retry) $('musicTitleStatus').textContent = (titleWork.length || titleActive) ? 'Loading queue titles…' : 'All available queue titles are already loaded.';
    pumpTitles();
  }
  function showSearchResults(items) {
    const list = $('musicSearchResults'); list.replaceChildren();
    items.forEach(item => {
      const li = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = item.channel ? `${item.title} — ${item.channel}` : item.title;
      const button = document.createElement('button'); button.type = 'button'; button.className = 'btn-pixel'; button.textContent = '+ ADD';
      button.setAttribute('aria-label', `Add ${item.title} to the queue`);
      button.onclick = () => {
        if (state.queue.length >= MAX_QUEUE) { text('The room queue is full (200 songs).'); return; }
        if (request({kind: 'add', ids: [item.id], titles: [item.title]})) text(isHost ? 'Song added to the room queue.' : 'Song requested; waiting for the host.');
      };
      li.append(label, button); list.appendChild(li);
    });
  }
  async function searchYouTube(query) {
    const generation = ++searchGeneration;
    const message = $('musicSearchStatus');
    $('musicSearchResults').replaceChildren();
    if (!inRoom()) { message.textContent = 'Join a room first.'; return; }
    if (!query) { message.textContent = 'Enter a song or artist.'; return; }
    message.textContent = 'Searching YouTube…';
    try {
      const data = await providerJSON('/api/v1/search', {type: 'video', q: query});
      if (generation !== searchGeneration || !inRoom()) return;
      if (!Array.isArray(data)) throw new Error('Invalid provider response');
      const items = data.filter(item => item && item.type === 'video').map(item => ({
        id: item.videoId, title: cleanTitle(item.title), channel: cleanTitle(item.author),
      })).filter(item => VIDEO_ID.test(item.id || '') && item.title).slice(0, 10);
      showSearchResults(items);
      message.textContent = items.length ? `${items.length} results — choose ADD to put a song in the room queue.` : 'No results. Try another search.';
    } catch (error) {
      if (generation === searchGeneration) message.textContent = 'Search service unavailable. Try again or paste a YouTube link below.';
    }
  }

  // Keep the header, artwork and compact play button reachable while allowing the
  // rest of the panel to scroll if it is dragged towards the bottom edge.
  function viewportBounds() {
    const v = window.visualViewport;
    return {left: v ? v.offsetLeft : 0, top: v ? v.offsetTop : 0,
      width: v ? v.width : window.innerWidth, height: v ? v.height : window.innerHeight};
  }
  function placePanel(left, top) {
    if (panel.hidden) return;
    const bounds = viewportBounds();
    const rect = panel.getBoundingClientRect();
    const headHeight = dragHandle.getBoundingClientRect().height;
    const minHeight = Math.min(bounds.height, headHeight + 245);
    const x = Math.max(bounds.left, Math.min(left, bounds.left + Math.max(0, bounds.width - rect.width)));
    const y = Math.max(bounds.top, Math.min(top, bounds.top + Math.max(0, bounds.height - minHeight)));
    panelPosition = {left: x, top: y};
    panel.style.left = `${x}px`; panel.style.top = `${y}px`;
    panel.style.right = 'auto'; panel.style.bottom = 'auto';
    panel.style.maxHeight = `${Math.max(0, bounds.top + bounds.height - y - 5)}px`;
  }
  function keepPanelInView() {
    if (panelPosition && !panel.hidden) placePanel(panelPosition.left, panelPosition.top);
  }
  function endDrag(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag = null; panel.classList.remove('dragging');
    if (dragHandle.hasPointerCapture?.(event.pointerId)) dragHandle.releasePointerCapture(event.pointerId);
  }
  dragHandle.addEventListener('pointerdown', event => {
    if (drag || event.isPrimary === false || (event.pointerType === 'mouse' && event.button !== 0) || event.target.closest('button, input, select, a')) return;
    const rect = panel.getBoundingClientRect();
    drag = {pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top};
    panel.classList.add('dragging');
    dragHandle.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  dragHandle.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    placePanel(drag.left + event.clientX - drag.x, drag.top + event.clientY - drag.y);
    event.preventDefault();
  });
  dragHandle.addEventListener('pointerup', endDrag);
  dragHandle.addEventListener('pointercancel', endDrag);
  dragHandle.addEventListener('lostpointercapture', endDrag);
  dragHandle.addEventListener('keydown', event => {
    if (event.target !== dragHandle || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    const rect = panel.getBoundingClientRect(), step = event.shiftKey ? 30 : 10;
    const x = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
    const y = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    placePanel(rect.left + x, rect.top + y); event.preventDefault();
  });
  window.addEventListener('resize', keepPanelInView);
  window.visualViewport?.addEventListener('resize', keepPanelInView);
  window.visualViewport?.addEventListener('scroll', keepPanelInView);

  function freshState() {
    return {queue: [], current: null, playing: false, position: 0, updatedAt: Date.now(), duration: 0, shuffle: false, repeat: 'off', revision: 0};
  }
  state = freshState();
  const inRoom = () => !!localPlayer;
  const playerAvailable = () => !panel.hidden || tucked;
  const text = value => { status.textContent = value; };
  const updateAudioSession = () => { if (typeof updateRoomAudioSession === 'function') updateRoomAudioSession(); };
  function positionNow() {
    // The actual player is the clock: do not advance through buffering or ads.
    if (player && loadedKey === state.current && !importing) {
      try {
        const time = Number(player.getCurrentTime());
        if (Number.isFinite(time) && time >= 0) return Math.min(state.duration || MAX_DURATION, time);
      } catch (_) {}
    }
    return Math.min(state.duration || MAX_DURATION, Math.max(0, state.position));
  }
  function snapshot() {
    // Never send playback choices or position to other devices.
    return {queue: state.queue.map(({key, id, title}) => title ? {key, id, title} : {key, id}), revision: state.revision};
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

  // Reconcile queue edits without replacing this device's playback state.
  function replaceQueue(queue, revision) {
    const previous = state.queue;
    const oldKeys = new Set(previous.map(item => item.key));
    const oldIndex = previous.findIndex(item => item.key === state.current);
    state.queue = queue.map(({key, id, title}) => {
      const cleaned = cleanTitle(title);
      return cleaned ? {key, id, title: cleaned} : {key, id};
    });
    state.queue.forEach(item => { if (item.title) cacheTitle(item.id, item.title); });
    state.revision = revision;
    const keys = new Set(state.queue.map(item => item.key));
    shuffleBag = shuffleBag.filter(key => keys.has(key));
    shuffleHistory = shuffleHistory.filter(key => keys.has(key));
    if (!state.queue.length) {
      state.current = null; state.position = 0; state.duration = 0; state.playing = false;
      resumeAfterMic = false; shuffleBag = []; shuffleHistory = [];
    } else if (!keys.has(state.current)) {
      setCurrent(state.queue[Math.min(Math.max(oldIndex, 0), state.queue.length - 1)].key);
      shuffleBag = shuffleBag.filter(key => key !== state.current);
    }
    if (state.shuffle) {
      const added = state.queue.filter(item => !oldKeys.has(item.key) && item.key !== state.current).map(item => item.key);
      shuffleBag = shuffleKeys([...shuffleBag, ...added]);
    }
    render(); syncPlayer(); lookupQueueTitles();
  }
  function handleRequest(action) {
    if (!isHost || !inRoom() || !action || typeof action !== 'object') return false;
    let queue = state.queue.slice();
    switch (action.kind) {
      case 'add':
        if (!Array.isArray(action.ids) || !action.ids.length || action.ids.length > MAX_IMPORT || !action.ids.every(id => typeof id === 'string' && VIDEO_ID.test(id)) || queue.length + action.ids.length > MAX_QUEUE) return false;
        if (action.titles !== undefined && (!Array.isArray(action.titles) || action.titles.length !== action.ids.length || !action.titles.every(title => typeof title === 'string' && title.length <= 160))) return false;
        queue.push(...action.ids.map((id, i) => {
          const title = cleanTitle(action.titles?.[i]);
          return title ? {key: `track-${++serial}`, id, title} : {key: `track-${++serial}`, id};
        }));
        break;
      case 'remove': {
        const i = queue.findIndex(item => item.key === action.key);
        if (i < 0) return false;
        queue.splice(i, 1); break;
      }
      case 'clear': queue = []; break;
      default: return false; // Network peers cannot control local playback.
    }
    replaceQueue(queue, state.revision + 1);
    broadcastToGuests({type: 'music_state', music: snapshot()});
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
    if (!data || !Array.isArray(data.queue) || data.queue.length > MAX_QUEUE || !Number.isSafeInteger(data.revision) || data.revision < state.revision) return false;
    const keys = new Set();
    for (const item of data.queue) {
      if (!item || typeof item.key !== 'string' || !/^track-\d{1,12}$/.test(item.key) || keys.has(item.key) || typeof item.id !== 'string' || !VIDEO_ID.test(item.id)) return false;
      if (item.title !== undefined && (typeof item.title !== 'string' || item.title.length > 160)) return false;
      keys.add(item.key);
    }
    replaceQueue(data.queue, data.revision);
    return true;
  }
  function localAction(action) {
    if (!inRoom()) { text('Join a room first.'); return false; }
    const current = track();
    let restart = false;
    switch (action.kind) {
      case 'play':
        if (panel.hidden) { text('Open the music player to listen.'); return false; }
        if (!current) { text('Add a song first.'); return false; }
        if (micActive) { text('Music is paused while your mic is on. Turn MIC OFF to listen.'); return false; }
        if (state.duration && positionNow() >= state.duration) { state.position = 0; restart = true; }
        listening = true; state.playing = true; state.updatedAt = Date.now(); updateAudioSession(); break;
      case 'pause':
        if (!current) return false;
        freezePosition(); state.playing = false; resumeAfterMic = false; break;
      case 'seek':
        if (!current || !Number.isFinite(action.position) || action.position < 0 || action.position > MAX_DURATION) return false;
        state.position = Math.min(action.position, state.duration || MAX_DURATION); state.updatedAt = Date.now(); break;
      case 'next': if (!current) return false; advance(1); break;
      case 'previous': if (!current) return false; advance(-1); break;
      case 'select':
        if (typeof action.key !== 'string' || !state.queue.some(item => item.key === action.key)) return false;
        setCurrent(action.key); if (state.shuffle) resetShuffle(); break;
      case 'shuffle': if (typeof action.value !== 'boolean') return false; state.shuffle = action.value; if (state.shuffle) resetShuffle(); else { shuffleBag = []; shuffleHistory = []; } break;
      case 'repeat': if (!['off', 'all', 'one'].includes(action.value)) return false; state.repeat = action.value; break;
      case 'ended':
        if (!current || !state.playing) return false;
        advance(1, true); break;
      default: return false;
    }
    render();
    const forceSeek = restart || ['seek', 'next', 'previous', 'select'].includes(action.kind) || (action.kind === 'ended' && state.playing);
    syncPlayer(forceSeek);
    return true;
  }
  function setMicActive(active) {
    if (micActive === active) return;
    micActive = active;
    if (active) {
      resumeAfterMic = state.playing && listening && playerAvailable();
      if (state.playing) { freezePosition(); state.playing = false; }
      // Pause even while a playlist is being cued, and reject iframe play events.
      if (player) { try { player.pauseVideo(); } catch (_) {} }
      text('Music paused on this device while your mic is on.');
    } else {
      const resume = resumeAfterMic && listening && playerAvailable() && !!track();
      resumeAfterMic = false;
      if (resume) {
        state.playing = true; state.updatedAt = Date.now();
        text('Resuming music here. If blocked, tap PLAY.');
      } else text('Your mic is off. Play music here when ready.');
    }
    render(); syncPlayer(); updateAudioSession();
  }
  function onResult(result) {
    if (result && result.kind === 'add' && typeof result.ok === 'boolean') {
      text(result.ok ? `Added ${result.count} song${result.count === 1 ? '' : 's'} to the room queue.` : 'Could not add songs: the queue may be full or the request was invalid.');
    }
  }
  function reset() {
    if (importing) finishImport(null, 'Playlist import canceled.');
    listening = false; micActive = false; resumeAfterMic = false; updateAudioSession();
    if (player) { try { player.stopVideo(); } catch (_) {} }
    loadedKey = null; currentTitle = ''; serial = 0; shuffleBag = []; shuffleHistory = []; state = freshState();
    searchGeneration++; metadataGeneration++; titleCache.clear(); titlePending.clear(); titleFailed.clear();
    titleWork = []; titleActive = 0; titleStopped = false;
    $('musicSearchResults').replaceChildren(); $('musicSearch').value = '';
    $('musicSearchStatus').textContent = '';
    $('musicTitleStatus').textContent = '';
    panel.hidden = true; restore.hidden = true; tucked = false; openedOnce = false; panel.classList.remove('compact', 'dragging'); drag = null; panelPosition = null;
    panel.style.left = ''; panel.style.top = ''; panel.style.right = ''; panel.style.bottom = ''; panel.style.maxHeight = '';
    toggle.setAttribute('aria-expanded', 'false');
    setCompact(false);
    text('Each person should tap LISTEN here to hear YouTube directly.'); render();
  }
  function render() {
    const current = track();
    const needsListening = !!current && !listening;
    const artwork = $('musicArtwork');
    if ((current?.id || null) !== artworkId) {
      artworkId = current?.id || null; artwork.hidden = true;
      if (artworkId) artwork.src = `https://i.ytimg.com/vi/${artworkId}/mqdefault.jpg`;
      else artwork.removeAttribute('src');
    }
    $('musicVinylTitle').textContent = current ? titleFor(current) : 'NO SONG YET';
    if (state.playing && !micActive) $('musicRecord').classList.add('playing');
    else $('musicRecord').classList.remove('playing');
    $('musicMiniPlay').disabled = !current || micActive;
    $('musicMiniPlay').textContent = micActive ? 'MIC ON · PAUSED' : state.playing ? '❚❚ PAUSE' : '▶ PLAY';
    $('musicMiniPlay').setAttribute('aria-label', micActive ? 'Music paused while microphone is on' : state.playing ? 'Pause music on this device' : 'Play music on this device');
    restore.textContent = state.playing && !micActive ? '♫ MUSIC · PLAYING' : '♫ MUSIC · PAUSED';
    restore.setAttribute('aria-label', state.playing && !micActive ? 'Open music panel; music is playing' : 'Open music panel; music is paused');
    toggle.textContent = needsListening ? '♪ LISTEN' : '♪ MUSIC';
    toggle.setAttribute('aria-label', needsListening ? 'Open music to listen on this device' : 'Open room music player');
    if (needsListening) toggle.classList.add('music-needs-listen');
    else toggle.classList.remove('music-needs-listen');
    $('musicNow').textContent = current ? `NOW: ${currentTitle || titleFor(current)}` : 'Nothing in the queue yet';
    $('musicCount').textContent = String(state.queue.length);
    $('musicPlay').textContent = micActive ? 'MIC ON · PAUSED' : state.playing ? '❚❚ PAUSE' : '▶ PLAY';
    if (micActive) panel.classList.add('mic-paused'); else panel.classList.remove('mic-paused');
    $('musicPlay').setAttribute('aria-label', micActive ? 'Music paused while microphone is on' : state.playing ? 'Pause music on this device' : 'Play music on this device');
    $('musicShuffle').textContent = state.shuffle ? 'SHUFFLE ON' : 'SHUFFLE OFF';
    $('musicShuffle').setAttribute('aria-pressed', String(state.shuffle));
    $('musicRepeat').textContent = `REPEAT ${state.repeat.toUpperCase()}`;
    $('musicSeek').max = String(Math.floor(state.duration || 0));
    $('musicSeek').disabled = !current || !state.duration;
    if (document.activeElement !== $('musicSeek')) $('musicSeek').value = String(Math.floor(positionNow()));
    $('musicElapsed').textContent = asTime(positionNow());
    $('musicDuration').textContent = state.duration ? asTime(state.duration) : '–:––';
    $('musicListen').textContent = listening && state.playing ? '♪ LISTENING ON THIS DEVICE' : '▶ LISTEN ON THIS DEVICE';
    if (listening && (state.playing || micActive)) $('musicListen').classList.add('is-listening');
    else $('musicListen').classList.remove('is-listening');
    const signature = JSON.stringify([state.queue, state.current, currentTitle, state.queue.map(titleFor)]);
    if (signature === queueSignature) return;
    queueSignature = signature;
    queueEl.replaceChildren();
    state.queue.forEach((item, i) => {
      const li = document.createElement('li');
      const pick = document.createElement('button'); pick.type = 'button'; pick.className = `btn-pixel${item.key === state.current ? ' current' : ''}`;
      pick.textContent = `${i + 1}. ${titleFor(item)}`;
      pick.setAttribute('aria-label', `Select queue item ${i + 1}, ${titleFor(item)}`);
      pick.onclick = () => localAction({kind: 'select', key: item.key});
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
          playerVars: {playsinline: 1, controls: 0, origin: window.location.origin, rel: 0},
          events: {
            onReady: e => { if (settled) return; settled = true; clearTimeout(timeout); player = e.target; player.getIframe?.()?.setAttribute('tabindex', '-1'); player.setVolume(Number($('musicVolume').value)); resolve(player); syncPlayer(true); },
            onStateChange: onPlayerState,
            onError: onPlayerError,
            onAutoplayBlocked: () => { state.playing = false; render(); text('Autoplay was blocked. Open music and tap PLAY to retry.'); },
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
    let changed = false;
    if (typeof data.title === 'string' && data.title !== currentTitle) { currentTitle = cleanTitle(data.title); cacheTitle(item.id, currentTitle); changed = true; }
    const duration = Number(player.getDuration());
    if (Number.isFinite(duration) && duration > 0 && duration <= MAX_DURATION && Math.abs(duration - state.duration) >= 1) {
      state.duration = duration; changed = true;
    }
    if (changed) render();
  }
  function onPlayerState(event) {
    if (importing) {
      if (event.data === 1 && micActive) { try { event.target.pauseVideo(); } catch (_) {} }
      if (event.data === 5) {
        let ids = [];
        try { ids = event.target.getPlaylist() || []; } catch (_) {}
        if (Array.isArray(ids) && ids.length) finishImport(ids);
      }
      return;
    }
    reportDuration();
    // Native YouTube controls must not bypass the microphone safety pause.
    if (event.data === 1 && (micActive || (panel.hidden && (!tucked || !listening || !state.playing)))) {
      try { event.target.pauseVideo(); } catch (_) {}
      if (micActive) text('Music is paused while your mic is on. Turn MIC OFF to listen.');
      return;
    }
    // Ignore delayed state events after a newer player command.
    if (typeof event.target.getPlayerState === 'function' && event.target.getPlayerState() !== event.data) return;
    if (event.data === 1 && track()) {
      listening = true; state.playing = true; updateAudioSession(); render();
    } else if (event.data === 2 && state.playing) {
      freezePosition(); state.playing = false; resumeAfterMic = false; render();
    } else if (event.data === 0 && listening && state.playing && track()) {
      localAction({kind: 'ended'});
    }
  }
  function onPlayerError(event) {
    if (importing) { finishImport(null, 'Could not load this playlist. It may be private or unavailable.'); return; }
    freezePosition(); state.playing = false; resumeAfterMic = false; render();
    text(`YouTube could not play this video (error ${Number(event.data) || 'unknown'}). Try another song or skip it.`);
  }
  function syncPlayer(forceSeek = false) {
    if (!player || importing) return;
    const item = track();
    if (!item) { if (loadedKey) { try { player.stopVideo(); } catch (_) {} } loadedKey = null; currentTitle = ''; return; }
    try {
      const position = forceSeek ? state.position : positionNow();
      if (loadedKey !== item.key) {
        loadedKey = item.key; currentTitle = '';
        if (listening && playerAvailable() && !micActive && state.playing) player.loadVideoById({videoId: item.id, startSeconds: position});
        else player.cueVideoById({videoId: item.id, startSeconds: position});
        render();
      } else {
        if (forceSeek && typeof player.seekTo === 'function') player.seekTo(position, true);
        const playerState = player.getPlayerState();
        if (listening && playerAvailable() && !micActive && state.playing && playerState !== 1 && playerState !== 3) player.playVideo();
        else if ((!listening || !playerAvailable() || micActive || !state.playing) && playerState === 1) player.pauseVideo();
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
      freezePosition();
      importing = {id, timer: setTimeout(() => finishImport(null, 'Playlist could not be loaded. It may be private, unavailable, or blocked by YouTube.'), 15000)};
      target.cuePlaylist({listType: 'playlist', list: id, index: 0});
    } catch (_) { text('Could not load YouTube. Check your connection and try again.'); }
  }
  function setCompact(compact) {
    if (compact) panel.classList.add('compact'); else panel.classList.remove('compact');
    $('musicCompact').textContent = compact ? '+' : '−';
    $('musicCompact').setAttribute('aria-label', compact ? 'Expand music controls' : 'Minimize music controls');
    $('musicCompact').setAttribute('aria-expanded', String(!compact));
    $('musicCompact').setAttribute('title', compact ? 'Expand controls' : 'Minimize controls');
  }
  function openPanel() {
    if (!inRoom()) return;
    if (!openedOnce) {
      openedOnce = true;
      if (window.matchMedia?.('(max-width: 520px), (pointer: coarse)').matches) setCompact(true);
    }
    restore.hidden = true; tucked = false;
    panel.hidden = false; toggle.setAttribute('aria-expanded', 'true'); keepPanelInView(); render(); lookupQueueTitles();
    ensurePlayer().catch(() => text('Could not load YouTube. Check your connection and reopen the player.'));
  }
  toggle.onclick = openPanel;
  restore.onclick = () => { openPanel(); $('musicHide').focus?.(); };
  $('musicHide').onclick = () => {
    if (panel.hidden) return;
    if (importing) finishImport(null, 'Playlist import canceled.');
    tucked = true; panel.hidden = true; drag = null; panel.classList.remove('dragging');
    restore.hidden = false; toggle.setAttribute('aria-expanded', 'false');
    text(state.playing ? 'Music continues locally while the panel is tucked away.' : 'Music is paused on this device.');
    render(); restore.focus?.();
  };
  $('musicClose').onclick = () => {
    if (importing) finishImport(null, 'Playlist import canceled.');
    freezePosition(); state.playing = false; resumeAfterMic = false;
    listening = false; updateAudioSession(); panel.hidden = true; tucked = false; restore.hidden = true; drag = null; panel.classList.remove('dragging'); toggle.setAttribute('aria-expanded', 'false');
    text('Tap LISTEN ON THIS DEVICE to hear YouTube directly.');
    if (player) { try { player.pauseVideo(); } catch (_) {} }
    render();
  };
  $('musicCompact').onclick = () => {
    setCompact(!panel.classList.contains('compact'));
    keepPanelInView();
  };
  $('musicListen').onclick = () => {
    if (!localAction({kind: 'play'})) return;
    if (!player) ensurePlayer().then(() => { if (playerAvailable()) syncPlayer(); }).catch(() => { listening = false; state.playing = false; updateAudioSession(); render(); text('Could not load YouTube. Check your connection and try again.'); });
    text('Playing on this device. If audio does not start, tap PLAY again.');
  };
  $('musicSearchForm').onsubmit = event => {
    event.preventDefault();
    searchYouTube($('musicSearch').value.trim().slice(0, 120));
  };
  $('musicRefreshTitles').onclick = () => {
    $('musicTitleStatus').textContent = 'Retrying queue titles…'; lookupQueueTitles(true);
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
  $('musicArtwork').onload = () => {
    const art = $('musicArtwork');
    if (artworkId && (!art.currentSrc || art.currentSrc === art.src)) art.hidden = false;
  };
  $('musicArtwork').onerror = () => { $('musicArtwork').hidden = true; };
  const togglePlayback = () => {
    if (!localAction({kind: state.playing ? 'pause' : 'play'})) return;
    text(state.playing ? 'Playing on this device. If audio does not start, tap PLAY again.' : 'Music paused on this device.');
    if (!player) ensurePlayer().catch(() => { listening = false; state.playing = false; updateAudioSession(); render(); text('Could not load YouTube. Check your connection and try again.'); });
  };
  $('musicPlay').onclick = togglePlayback;
  $('musicMiniPlay').onclick = togglePlayback;
  $('musicPrev').onclick = () => localAction({kind: 'previous'});
  $('musicNext').onclick = () => localAction({kind: 'next'});
  $('musicShuffle').onclick = () => localAction({kind: 'shuffle', value: !state.shuffle});
  $('musicRepeat').onclick = () => localAction({kind: 'repeat', value: state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off'});
  $('musicSeek').onchange = () => localAction({kind: 'seek', position: Number($('musicSeek').value)});
  $('musicVolume').oninput = () => { if (player) { try { player.setVolume(Number($('musicVolume').value)); } catch (_) {} } };
  $('musicClear').onclick = () => request({kind: 'clear'});
  window.LofiMusic = {reset, snapshot, receive, handleRequest, parseLink, onResult, setMicActive, isListening: () => listening};
  render();
  setInterval(() => {
    if (!inRoom()) return;
    if (playerAvailable()) { render(); syncPlayer(); }
  }, 2000);
})();
