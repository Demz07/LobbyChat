const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadApp(options = {}) {
  const elements = new Map();
  const ctx = new Proxy({}, { get: (target, key) => key in target ? target[key] : key === 'measureText' ? () => ({ width: 20 }) : () => {} });
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      id, style: {}, value: '', textContent: '', dataset: {}, clientWidth: 400, clientHeight: 500,
      classList: { add() {}, remove() {}, toggle() {} },
      addEventListener(type, fn) { this['on' + type] = fn; },
      setAttribute(name, value) { this[name] = value; }, focus() {},
      getContext: () => ctx, appendChild() {}, remove() {},
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
    });
    return elements.get(id);
  }
  const document = { addEventListener() {}, getElementById: element, querySelector: () => null, querySelectorAll: () => [], createElement: () => element('created'), styleSheets: [] };
  const window = { location: { search: '', pathname: '/', origin: 'https://example.test' }, history: { replaceState() {} }, addEventListener() {}, innerWidth: 400 };
  Object.assign(window, options.window);
  Object.assign(document, options.document);
  const sandbox = { document, window, navigator: {}, URLSearchParams, Image: class { constructor() { this.complete = false; this.naturalWidth = 0; this.naturalHeight = 0; this.listeners = {}; } set src(value) { this._src = value; if (!this.naturalWidth) this.complete = false; } get src() { return this._src; } addEventListener(type, fn) { (this.listeners[type] ||= new Set()).add(fn); } removeEventListener(type, fn) { this.listeners[type]?.delete(fn); } dispatch(type) { for (const fn of [...(this.listeners[type] || [])]) fn(); } }, ResizeObserver: class { observe() {} }, requestAnimationFrame() {}, setTimeout: options.setTimeout || (() => {}), clearTimeout: options.clearTimeout || (() => {}), console, Math };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('app.js', 'utf8'), sandbox);
  if (!options.startupPending) vm.runInContext('finishStartup()', sandbox);
  return { sandbox, element, run: code => vm.runInContext(code, sandbox) };
}

test('startup tracks every local character, portrait, room and emote image exactly once', () => {
  const {run, element} = loadApp({startupPending:true});
  const files = [];
  function collect(dir) { for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) collect(path); else if (path.endsWith('.png') && path !== 'assets/favicon.png') files.push(path);
  } }
  collect('assets');
  const assets = Array.from(run('startupAssets'), image => image.src);
  assert.deepEqual(assets.slice().sort(), files.sort());
  assert.equal(new Set(assets).size, assets.length);
  assert.equal(element('startupPercent').textContent, '0%');
  assert.equal(element('startupProgress')['aria-valuenow'], '0');
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /id="app-mount" hidden/);
  assert.match(html, /id="startupProgress"[^>]*role="progressbar"/);
  run(`startupAssets[0].complete = true; startupAssets[0].naturalWidth = startupAssets[0].naturalHeight = 256; startupAssets[0].dispatch('load'); startupAssets[0].dispatch('load');`);
  const percent = Math.floor(100 / assets.length);
  assert.equal(element('startupPercent').textContent, `${percent}%`);
  assert.equal(element('startupFill').style.width, `${percent}%`);
  assert.equal(element('startupWalker').style.left, `${percent}%`);
  assert.equal(element('startupWalker').style.transform, `translateX(-${percent}%)`);
  assert.equal(run('startupComplete'), false);
  run(`startupAssets.slice(1).forEach(image => { image.complete = true; image.naturalWidth = image.naturalHeight = 256; image.dispatch('load'); });`);
  assert.equal(element('startupProgress')['aria-valuenow'], '100');
  assert.equal(element('startupScreen').hidden, true);
  assert.equal(element('app-mount').hidden, false);
  assert.equal(run('startupComplete'), true);
});

test('startup walks through right-facing Nightwave frames and respects reduced motion', () => {
  let reduced = false;
  const {run, sandbox} = loadApp({startupPending:true, window:{matchMedia:q => ({matches:q.includes('reduced-motion') && reduced})}, document:{body:{classList:{toggle(){}}}}});
  const frames = []; sandbox.frames = frames;
  run(`startupCtx.drawImage = image => frames.push(image.src);
    boyWalkFrames.forEach(image => {image.complete = true; image.naturalWidth = image.naturalHeight = 256;});
    for (let i = 0; i < 10; i++) drawStartupWalker(i * BOY_WALK_FRAME_MS);`);
  assert.deepEqual(frames, [0,1,2,3,4,5,6,7,8,0].map(i => `assets/frames/boy/walk-${i}.png`));
  reduced = true; run('drawStartupWalker(440)');
  assert.equal(frames.at(-1), 'assets/frames/boy/walk-0.png');
});

test('startup failures offer retry without claiming completion, and a successful retry opens the app', () => {
  const {run, element} = loadApp({startupPending:true});
  run(`startupAssets.forEach((image, i) => { image.complete = true; image.naturalWidth = image.naturalHeight = i ? 256 : 0; image.dispatch(i ? 'load' : 'error'); });`);
  assert.equal(run('startupComplete'), false);
  assert.equal(element('startupActions').hidden, false);
  assert.match(element('startupDetail').textContent, /1 image could not load/);
  assert.notEqual(element('startupProgress')['aria-valuenow'], '100');
  element('startupRetry').onclick();
  assert.equal(element('startupActions').hidden, true);
  run(`startupAssets[0].complete = true; startupAssets[0].naturalWidth = startupAssets[0].naturalHeight = 256; startupAssets[0].dispatch('load');`);
  assert.equal(run('startupComplete'), true);
  assert.equal(element('app-mount').hidden, false);
});

test('startup timeout allows continuing and ignores late events', () => {
  let timeout; let cleared = 0;
  const {run, element} = loadApp({startupPending:true, setTimeout:fn => {timeout = fn; return 1;}, clearTimeout:() => cleared++});
  timeout();
  assert.equal(element('startupActions').hidden, false);
  assert.match(element('startupDetail').textContent, /taking too long/);
  run(`startupAssets[0].complete = true; startupAssets[0].naturalWidth = startupAssets[0].naturalHeight = 256; startupAssets[0].dispatch('load');`);
  assert.equal(element('startupPercent').textContent, '0%');
  element('startupContinue').onclick();
  assert.equal(run('startupComplete'), true);
  assert.equal(element('app-mount').hidden, false);
  assert.ok(cleared > 0);
});

test('room attempts fail gracefully if the asynchronously loaded connection service is not ready', async () => {
  const {element} = loadApp();
  await element('create1v1Btn').onclick();
  assert.equal(element('loading-screen').hidden, true);
  assert.equal(element('menu-screen').style.display, 'flex');
  assert.equal(element('menuStatus').textContent, 'CONNECTION SERVICE NOT READY. TRY AGAIN.');
  element('joinCodeInput').value = 'ABCD';
  await element('joinBtn').onclick();
  assert.equal(element('menuStatus').textContent, 'CONNECTION SERVICE NOT READY. TRY AGAIN.');
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /peerjs[^>]+async/);
});

test('portrait orientation prompt waits until startup is finished', () => {
  const media = {matches:true, addEventListener() {}};
  const {run, element} = loadApp({startupPending:true, window:{matchMedia:() => media, screen:{orientation:{type:'portrait-primary', addEventListener(){}}}}, document:{body:{classList:{toggle(){}}}}});
  assert.equal(element('orientationPrompt').hidden, true);
  run('finishStartup()');
  assert.equal(element('orientationPrompt').hidden, false);
  assert.equal(element('app-mount').inert, true);
});

test('the selected rooms and eight characters are available', () => {
  const {run} = loadApp();
  assert.deepEqual(fs.readdirSync('assets').sort(), ['boy-preview.png', 'emotes', 'favicon.png', 'favicon.svg', 'frames', 'girl-preview.png', 'hinata.png', 'lofi-night.png', 'lofi-sunset.png', 'mintwave.png', 'naruto.png', 'neonwave.png', 'starwave.png']);
  assert.deepEqual(Array.from(run('SKINS')), ['boy', 'girl', 'mintwave', 'starwave', 'naruto', 'hinata', 'neonwave', 'emberwave']);
  assert.deepEqual(Array.from(run('AVATARS'), a => [a.id, a.name]), [['boy', 'Nightwave'], ['girl', 'Rosewave'], ['mintwave', 'Mintwave'], ['starwave', 'Starwave'], ['naruto', 'Naruto'], ['hinata', 'Hinata'], ['neonwave', 'Neonwave'], ['emberwave', 'Emberwave']]);
  assert.equal(run('characterImages.boy.src'), 'assets/frames/boy/idle-0.png');
  assert.equal(run('characterImages.girl.src'), 'assets/frames/girl/idle-0.png');
  assert.equal(run('characterImages.mintwave.src'), 'assets/mintwave.png');
  assert.equal(run('characterImages.starwave.src'), 'assets/starwave.png');
  assert.equal(run('roomImages.night.src'), 'assets/lofi-night.png');
  assert.deepEqual(Array.from(run('Object.keys(ENVIRONMENTS)')), ['night', 'sunset']);
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /<title>LofiChat/);
  assert.doesNotMatch(html, /environmentSelect/);
});

test('room art preserves its aspect ratio on portrait and landscape viewports', () => {
  const {run, sandbox} = loadApp();
  const calls = []; sandbox.calls = calls;
  run(`roomImages.night.complete = true; roomImages.night.naturalWidth = 1672; roomImages.night.naturalHeight = 941;
    const recorder = { save() {}, restore() {}, fillRect() {}, drawImage: (...args) => calls.push(args) };
    drawEnvironment(recorder, 320, 600); drawEnvironment(recorder, 900, 300);`);
  for (const [i, width, height] of [[0, 320, 600], [1, 900, 300]]) {
    const [, x, y, w, h] = calls[i];
    assert.ok(w <= width && h <= height);
    assert.ok(Math.abs(w / h - 1672 / 941) < 1e-10);
    assert.ok(Math.abs(x * 2 + w - width) < 1e-10);
    assert.ok(Math.abs(y * 2 + h - height) < 1e-10);
  }
});

test('character images render and invalid skins fall back to Boy', () => {
  const {run, sandbox} = loadApp(); const calls = []; sandbox.calls = calls;
  run(`Object.values(characterImages).forEach(image => { image.complete = true; image.naturalWidth = 64; image.naturalHeight = 96; });
    const recorder = { save() {}, restore() {}, scale() {}, drawImage: (...args) => calls.push(args), fillText() {} };
    SKINS.forEach(skin => drawPixelSprite(recorder, skin));`);
  assert.equal(calls.length, 8);
  assert.equal(run('new Character("p", "P", "cat", 0, 0).skin'), 'boy');
});

test('welcome sends the shared room and 1v1 capacity is enforced at join', () => {
  const {sandbox, run} = loadApp();
  run('isHost = true; roomMode = "1on1"; myId = "host"; localPlayer = new Character("host", "HOST", "boy", 100, 100)');
  const first = [], second = []; sandbox.first = first; sandbox.second = second;
  run('handleHostData({peer:"one", open:true, send:m=>first.push(m)}, {type:"join", name:"ONE", skin:"girl", x:20, y:20})');
  assert.equal(first[0].type, 'welcome'); assert.equal(first[0].environment, 'night');
  run('handleHostData({peer:"two", open:true, send:m=>second.push(m)}, {type:"join", name:"TWO", skin:"boy", x:20, y:20})');
  assert.equal(second[0].type, 'room_full');
  assert.equal(run('Object.keys(remotePlayers).length'), 1);
});

test('room floor movement targets stay on the same side-view line', () => {
  const {run, element} = loadApp();
  run('canvas.width = 400; canvas.height = 500; localPlayer = new Character("p", "P", "boy", 200, floorY(400, 500))');
  const wrap = element('canvas-wrap');
  wrap.ownerDocument = {createElement: () => ({style: {}, remove() {}})};
  wrap.onpointerdown({clientX: 300, clientY: 50});
  assert.equal(run('localPlayer.tx'), 300);
  assert.equal(run('localPlayer.ty'), Math.round(run('floorY(400, 500)')));
});

test('character chooser and chat controls remain functional', () => {
  const {run, element, sandbox} = loadApp();
  assert.equal(element('skinLabel').textContent, 'NIGHTWAVE');
  assert.equal(element('previewCanvas')['aria-label'], 'Nightwave avatar preview');
  element('nextSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'girl');
  assert.equal(element('skinLabel').textContent, 'ROSEWAVE');
  assert.equal(element('previewCanvas')['aria-label'], 'Rosewave avatar preview');
  element('nextSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'mintwave');
  assert.equal(element('skinLabel').textContent, 'MINTWAVE');
  assert.equal(element('previewCanvas')['aria-label'], 'Mintwave avatar preview');
  element('nextSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'starwave');
  assert.equal(element('skinLabel').textContent, 'STARWAVE');
  assert.equal(element('previewCanvas')['aria-label'], 'Starwave avatar preview');
  element('nextSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'naruto');
  assert.equal(element('skinLabel').textContent, 'NARUTO');
  element('nextSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'hinata');
  assert.equal(element('previewCanvas')['aria-label'], 'Hinata avatar preview');
  element('nextSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'neonwave');
  assert.equal(element('previewCanvas')['aria-label'], 'Neonwave avatar preview');
  element('nextSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'emberwave');
  assert.equal(element('previewCanvas')['aria-label'], 'Emberwave avatar preview');
  element('nextSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'boy');
  element('prevSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'emberwave');
  element('prevSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'neonwave');
  element('prevSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'hinata');
  element('prevSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'naruto');
  element('prevSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'starwave');
  element('prevSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'mintwave');
  element('prevSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'girl');
  element('prevSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'boy');
  const messages = []; sandbox.messages = messages;
  run('isHost = true; myId = "host"; localPlayer = new Character("host", "HOST", "boy", 100, 100); hostConns.guest = { open: true, send: m => messages.push(m) }');
  element('chat-input').value = '  hello  ';
  element('send-btn').onclick();
  assert.equal(run('localPlayer.bubbleText'), 'hello');
  assert.equal(messages[0].type, 'chat');
  assert.equal(messages[0].text, 'hello');
  assert.equal(element('chat-input').value, '');
});

test('invite button reports copy success and keeps the code visible on failure', async () => {
  const {run, element, sandbox} = loadApp();
  run('roomId = "AB12"');
  let copied = '';
  sandbox.navigator.clipboard = { writeText: async text => { copied = text; } };
  await element('roomCodeBtn').onclick();
  assert.equal(copied, 'https://example.test/?room=AB12');
  assert.equal(element('roomCodeBtn').textContent, 'LINK COPIED');
  sandbox.navigator.clipboard.writeText = async () => { throw new Error('denied'); };
  await element('roomCodeBtn').onclick();
  assert.match(element('roomCodeBtn').textContent, /AB12/);
});

test('scene fits a landscape rectangle in portrait and landscape stages', () => {
  const {run, element} = loadApp();
  const stage = element('scene-stage'), wrap = element('canvas-wrap');
  stage.clientWidth = 360; stage.clientHeight = 600;
  run('resizeCanvas()');
  assert.equal(wrap.style.width, '360px');
  assert.ok(Math.abs(parseFloat(wrap.style.height) - 360 * 941 / 1672) < 0.01);
  stage.clientWidth = 900; stage.clientHeight = 300;
  run('resizeCanvas()');
  assert.ok(Math.abs(parseFloat(wrap.style.width) - 300 * 1672 / 941) < 0.01);
  assert.equal(wrap.style.height, '300px');
});

test('players stay at the same relative position across scene sizes', () => {
  const {run, element, sandbox} = loadApp();
  const stage = element('scene-stage'); stage.clientWidth = 800; stage.clientHeight = 600;
  run('resizeCanvas(); localPlayer = new Character("host", "HOST", "boy", 400, 100)');
  assert.equal(run('toRoomX(localPlayer.x)'), 0.5);
  stage.clientWidth = 320; stage.clientHeight = 500;
  run('resizeCanvas()');
  assert.equal(run('localPlayer.x'), 160);
  assert.equal(run('fromRoomX(0.75)'), 240);
  const first = []; sandbox.first = first;
  run('isHost = true; roomMode = "1on1"; myId = "host"; handleHostData({peer:"one", open:true, send:m=>first.push(m)}, {type:"join", name:"ONE", skin:"girl", x:0.75, y:0})');
  assert.equal(run('remotePlayers.one.x'), 240);
  assert.equal(first[0].players[0].x, 0.5);
});

test('desktop window starts centered and releases its transform before dragging', () => {
  const css = fs.readFileSync('style.css', 'utf8');
  assert.match(css, /left:\s*50%;\s*top:\s*50%;\s*transform:\s*translate\(-50%,\s*-50%\)/);
  const {element, sandbox} = loadApp();
  sandbox.window.innerWidth = 1200;
  const win = element('pixel-window');
  win.getBoundingClientRect = () => ({left: 100, top: 50});
  element('win-header').onmousedown({target: {tagName: 'HEADER'}, clientX: 120, clientY: 70});
  assert.equal(win.style.transform, 'none');
  assert.equal(win.style.left, '100px');
  assert.equal(win.style.top, '50px');
});

test('entering a room switches to a window sized around the landscape scene', () => {
  const {run, element} = loadApp();
  const classes = [];
  element('pixel-window').classList.add = name => classes.push(name);
  element('scene-stage').clientWidth = 600;
  element('scene-stage').clientHeight = 400;
  run('enterRoomUI()');
  assert.deepEqual(classes, ['in-room']);
  assert.equal(element('canvas-wrap').style.width, '600px');
  assert.ok(Math.abs(parseFloat(element('canvas-wrap').style.height) - 600 * 941 / 1672) < 0.01);
  const css = fs.readFileSync('style.css', 'utf8');
  assert.match(css, /#pixel-window\s*\{[^}]*aspect-ratio:\s*3\s*\/\s*2/s);
  assert.match(css, /#pixel-window\.in-room \.chat-bar\s*\{[^}]*position:\s*static/s);
});

test('host background selection broadcasts and is sent to new guests', () => {
  const {run, sandbox, element} = loadApp();
  const sent = []; sandbox.sent = sent;
  run('isHost = true; roomMode = "group"; myId = "host"; localPlayer = new Character("host", "HOST", "boy", 100, 100); hostConns.existing = {open:true, send:m=>sent.push(m)}');
  element('backgroundSelect').value = 'sunset';
  element('backgroundSelect').onchange();
  assert.equal(run('environment'), 'sunset');
  assert.equal(sent[0].type, 'environment');
  assert.equal(sent[0].environment, 'sunset');
  const welcome = []; sandbox.welcome = welcome;
  run('handleHostData({peer:"new", open:true, send:m=>welcome.push(m)}, {type:"join", name:"NEW", skin:"girl", x:0.5, y:0})');
  assert.equal(welcome[0].environment, 'sunset');
  run('handleHostData({peer:"new"}, {type:"environment", environment:"night"})');
  assert.equal(run('environment'), 'sunset');
  assert.equal(run('setEnvironment("not-a-room")'), false);
  run('isHost = false');
  element('backgroundSelect').value = 'night';
  element('backgroundSelect').onchange();
  assert.equal(run('environment'), 'sunset');
  assert.equal(element('backgroundSelect').value, 'sunset');
});

test('new backgrounds use their own aspect ratio and preserve the supplied images', () => {
  const {run, element, sandbox} = loadApp();
  const image = fs.readFileSync('assets/lofi-night.png');
  const image2 = fs.readFileSync('assets/lofi-sunset.png');
  for (const png of [image, image2]) {
    assert.equal(png.readUInt32BE(16), 1672);
    assert.equal(png.readUInt32BE(20), 941);
  }
  assert.equal(run('roomImages.night.src'), 'assets/lofi-night.png');
  assert.equal(run('roomImages.sunset.src'), 'assets/lofi-sunset.png');
  const stage = element('scene-stage'); stage.clientWidth = 836; stage.clientHeight = 600;
  run('setEnvironment("sunset")');
  assert.ok(Math.abs(parseFloat(element('canvas-wrap').style.height) - 470.5) < 0.01);
  const calls = []; sandbox.calls = calls;
  run(`roomImages.sunset.complete = true; roomImages.sunset.naturalWidth = 1672; roomImages.sunset.naturalHeight = 941;
    drawEnvironment({fillRect(){}, save(){}, restore(){}, drawImage:(...args) => calls.push(args)}, 836, 471)`);
  const [, x, y, w, h] = calls[0];
  assert.ok(w <= 836 && h <= 471);
  assert.ok(Math.abs(w / h - 1672 / 941) < 1e-10);
  assert.ok(Math.abs(x * 2 + w - 836) < 1e-10);
  assert.ok(Math.abs(y * 2 + h - 471) < 1e-10);
});

test('guest receives the host background on welcome and on later changes', async () => {
  const {run, sandbox, element} = loadApp();
  const handlers = {}, peerHandlers = {}, outgoing = [];
  const conn = { open: true, on: (type, fn) => { handlers[type] = fn; }, send: m => outgoing.push(m) };
  sandbox.Peer = class {
    on(type, fn) { peerHandlers[type] = fn; }
    connect() { return conn; }
    destroy() {}
  };
  sandbox.clearTimeout = () => {};
  element('joinCodeInput').value = 'AB12';
  await element('joinBtn').onclick();
  peerHandlers.open('guest');
  handlers.open();
  handlers.data({type:'welcome', mode:'1on1', environment:'sunset', players:[]});
  assert.equal(run('environment'), 'sunset');
  assert.equal(element('backgroundSelect').value, 'sunset');
  assert.equal(element('backgroundSelect').disabled, true);
  handlers.data({type:'environment', environment:'night'});
  assert.equal(run('environment'), 'night');
  assert.equal(element('backgroundSelect').value, 'night');
  handlers.data({type:'environment', environment:'invalid'});
  assert.equal(run('environment'), 'night');
  assert.equal(outgoing[0].type, 'join');
});

test('Boy idle uses all nine supplied PNGs in order', () => {
  const {run, sandbox} = loadApp();
  const crypto = require('node:crypto');
  const hashes = new Set();
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/boy/idle-${i}.png`);
    assert.equal(png.readUInt32BE(16), 256);
    assert.equal(png.readUInt32BE(20), 256);
    assert.equal(run(`boyIdleFrames[${i}].src`), `assets/frames/boy/idle-${i}.png`);
    hashes.add(crypto.createHash('sha256').update(png).digest('hex'));
  }
  assert.equal(hashes.size, 9);
  const calls = []; sandbox.calls = calls;
  run(`
    boyIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const frameRecorder = { save() {}, restore() {}, scale() {}, drawImage: (...args) => calls.push(args) };
    for (let frame = 0; frame < 10; frame++) drawPixelSprite(frameRecorder, 'boy', {time: frame * BOY_IDLE_FRAME_MS});
  `);
  for (let i = 0; i < 10; i++) {
    assert.equal(calls[i][0].src, `assets/frames/boy/idle-${i % 9}.png`);
    assert.deepEqual(Array.from(calls[i].slice(1, 5)), [61, 8, 135, 236]);
    assert.deepEqual(Array.from(calls[i].slice(5)), Array.from(calls[0].slice(5)));
  }
});

test('Girl idle uses all nine supplied frames in order', () => {
  const {run, sandbox} = loadApp();
  const hashes = new Set();
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/girl/idle-${i}.png`);
    assert.equal(png.readUInt32BE(16), 256);
    assert.equal(png.readUInt32BE(20), 256);
    assert.equal(png[25], 6);
    assert.equal(run(`girlIdleFrames[${i}].src`), `assets/frames/girl/idle-${i}.png`);
    hashes.add(require('node:crypto').createHash('sha256').update(png).digest('hex'));
  }
  assert.equal(hashes.size, 9);
  const calls = [], scales = []; sandbox.calls = calls; sandbox.scales = scales;
  run(`girlIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const recorder = { save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => calls.push(args) };
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'girl', {time: i * GIRL_IDLE_FRAME_MS, facing: -1});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(calls[i][0].src, `assets/frames/girl/idle-${i % 9}.png`);
    assert.deepEqual(Array.from(calls[i].slice(1, 5)), [44, 0, 159, 252]);
    assert.deepEqual(Array.from(calls[i].slice(5)), Array.from(calls[0].slice(5)));
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
});

test('idle and walk animation time still reaches room characters', () => {
  const {run, sandbox, element} = loadApp();
  const calls = []; sandbox.calls = calls;
  run(`drawPixelSprite = (_ctx, skin, options) => calls.push({ skin, ...options });
    menuScreen.style.display = 'block'; roomScreen.style.display = 'none';
    renderLoop(450);
    menuScreen.style.display = 'none'; roomScreen.style.display = 'flex';
    localPlayer = new Character('p', 'PLAYER', 'boy', 100, 100);
    renderLoop(900);
    localPlayer.tx = 150;
    renderLoop(1050);`);
  assert.equal(calls.length, 2); // Picker never draws an animated fallback.
  assert.equal(calls[0].time, 900);
  assert.equal(calls[0].moving, false);
  assert.equal(calls[1].time, 1050);
  assert.equal(calls[1].moving, true);
});

test('Boy walk uses all nine supplied east-facing frames and mirrors west', () => {
  const {run, sandbox} = loadApp();
  const crypto = require('node:crypto');
  const hashes = new Set();
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/boy/walk-${i}.png`);
    assert.equal(png.readUInt32BE(16), 256);
    assert.equal(png.readUInt32BE(20), 256);
    assert.equal(run(`boyWalkFrames[${i}].src`), `assets/frames/boy/walk-${i}.png`);
    hashes.add(crypto.createHash('sha256').update(png).digest('hex'));
  }
  assert.equal(hashes.size, 9);
  const draws = [], scales = []; sandbox.draws = draws; sandbox.scales = scales;
  run(`
    boyIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    boyWalkFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const walkRecorder = { save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => draws.push(args) };
    for (let frame = 0; frame < 10; frame++) drawPixelSprite(walkRecorder, 'boy', {time: frame * BOY_WALK_FRAME_MS, moving: true, facing: 1});
    drawPixelSprite(walkRecorder, 'boy', {time: 4 * BOY_WALK_FRAME_MS, moving: true, facing: -1});
    drawPixelSprite(walkRecorder, 'boy', {time: 0, moving: false, facing: -1});
  `);
  for (let i = 0; i < 10; i++) {
    assert.equal(draws[i][0].src, `assets/frames/boy/walk-${i % 9}.png`);
    assert.deepEqual(Array.from(draws[i].slice(1, 5)), [61, 8, 135, 236]);
    assert.deepEqual(Array.from(draws[i].slice(5)), Array.from(draws[0].slice(5)));
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
  assert.equal(draws[10][0].src, 'assets/frames/boy/walk-4.png');
  assert.deepEqual(Array.from(scales[10]), [-1, 1]);
  assert.equal(draws[11][0].src, 'assets/frames/boy/idle-0.png');
  assert.deepEqual(Array.from(scales[11]), [1, 1]);
});

test('Rosewave uses the nine right walk frames and a separate unmirrored left walk', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    '3a0c1d5a51eff7a9e97f480b6ba8d1cb252e1345fb98204dd4cd7c1efb388d90',
    '906e05b6cc675c04f372266cb873f06672569ab0a7a2ad1427fa36a573aaab8c',
    'dd41be44a2c7cb4361aa0db920cc45cad4c4fb1637a70ac240b9375fdcf05267',
    '9f43b1bafb362e234b2b02927eb1ec7eb999c45377d1704abd58646902c12003',
    'e0f631249b2a417fac545f3fc0f0dc651d0ff977c7ce46f79492466b0e4253aa',
    'e2352e14441f229f0c830fdcc149bec1c3f2ee92305bdd31858bf84a2fcc0dda',
    'f062839a4935c0fded5620e3c46ed2d2676df4458efc7b14afd6456bac3002e8',
    '8d0288434db13c2c3e3c3b4003401bbfc19c9a84e6e89ad173a406d4220e5b17',
    '5f1782950a85c60c9328fa6b3a971a3cd0f776b1502ebba743bb81690340fec7',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/girl/walk-right-${i}.png`);
    assert.equal(png.readUInt32BE(16), 256);
    assert.equal(png.readUInt32BE(20), 256);
    assert.equal(png[25], 6);
    assert.equal(run(`girlWalkFrames[${i}].src`), `assets/frames/girl/walk-right-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
  }
  const draws = [], scales = []; sandbox.draws = draws; sandbox.scales = scales;
  run(`girlIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    girlWalkFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    girlWalkLeftFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const recorder = { save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => draws.push(args) };
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'girl', {time: i * GIRL_WALK_FRAME_MS, moving: true, facing: 1});
    drawPixelSprite(recorder, 'girl', {time: 4 * GIRL_WALK_FRAME_MS, moving: true, facing: -1});
    drawPixelSprite(recorder, 'girl', {time: 0, moving: false, facing: -1});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(draws[i][0].src, `assets/frames/girl/walk-right-${i % 9}.png`);
    assert.deepEqual(Array.from(draws[i].slice(1, 5)), [44, 0, 159, 252]);
    assert.deepEqual(Array.from(draws[i].slice(1)), Array.from(draws[0].slice(1)));
    assert.ok(Math.abs(draws[i][6] + draws[i][8] - 4 * 2.5) < 1e-9);
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
  assert.equal(draws[10][0].src, 'assets/frames/girl/walk-left-4.png');
  assert.deepEqual(Array.from(scales[10]), [1, 1]);
  assert.equal(draws[11][0].src, 'assets/frames/girl/idle-0.png');
  assert.deepEqual(Array.from(scales[11]), [1, 1]);
  assert.deepEqual(Array.from(draws[10].slice(1)), Array.from(draws[11].slice(1)));
});

test('Rosewave uses all nine supplied left walks without mirroring and falls back to idle', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    '449a39431fcb223a6e15bb981229b801efcc215834393d86a345d6bc8e2d8b33',
    '449acaf113c5f9a6b56e32296eef128c89791ac4722a03e7644d1efc346a8e42',
    '0192eeffa3062c33df2f82f7cbf09d65171eb8fa9a8a47a0a8512ecc32a0e0b4',
    'cfa1dca7e39ef3892d6abe4bd711c602a26247f7381e2dfbcf0b2188e2788227',
    'deb288c425750c54fb2a120cccff28f0add0c490284b532db213219be3cb05de',
    '33359e84206779792a3ca31763518e1b51bb88659d1becbb898c56e932989760',
    '64bb43ddffb168523787757e5d1c07176382773557f801ef4f150af14a007724',
    '2c4842d4348e7b08f2919aac1f6ed7bbdf3ad59eec04768a73ff2af7d81ade74',
    'af5da27cb88222677b42d6d48d915b3a0b5f717855251971cf6cb067d7f79d4c',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/girl/walk-left-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`girlWalkLeftFrames[${i}].src`), `assets/frames/girl/walk-left-${i}.png`);
  }
  const calls = [], scales = []; sandbox.calls = calls; sandbox.scales = scales;
  run(`girlIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    girlWalkLeftFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    girlWalkFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => calls.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'girl', {time:i * GIRL_WALK_FRAME_MS, moving:true, facing:-1, scale:10});
    drawPixelSprite(recorder, 'girl', {time:4 * GIRL_WALK_FRAME_MS, moving:true, facing:1, scale:10});
    drawPixelSprite(recorder, 'girl', {time:0, moving:false, facing:-1, scale:10});
    girlWalkLeftFrames[0].complete = false;
    drawPixelSprite(recorder, 'girl', {time:0, moving:true, facing:-1, scale:10});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(calls[i][0].src, `assets/frames/girl/walk-left-${i % 9}.png`);
    assert.deepEqual(Array.from(calls[i].slice(1,5)), [44, 0, 159, 252]);
    assert.deepEqual(Array.from(calls[i].slice(1)), Array.from(calls[0].slice(1)));
    assert.equal(calls[i][8], 165);
    assert.equal(calls[i][6] + calls[i][8], 40);
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
  assert.equal(calls[10][0].src, 'assets/frames/girl/walk-right-4.png');
  assert.equal(calls[11][0].src, 'assets/frames/girl/idle-0.png');
  assert.equal(calls[12][0].src, 'assets/frames/girl/idle-0.png');
  for (let i = 10; i < 13; i++) {
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
    assert.deepEqual(Array.from(calls[i].slice(1)), Array.from(calls[0].slice(1)));
  }
});

test('movement selects the correct direction and returns to idle at the destination', () => {
  const {run, sandbox} = loadApp();
  const calls = []; sandbox.calls = calls;
  run(`
    drawPixelSprite = (_ctx, _skin, options) => calls.push(options);
    const boy = new Character('p', 'PLAYER', 'boy', 100, 100);
    boy.tx = 140; boy.update(); boy.draw(ctx, 110);
    boy.tx = 50; boy.update(); boy.draw(ctx, 220);
    boy.tx = boy.x; boy.ty = boy.y; boy.update(); boy.draw(ctx, 330);
  `);
  assert.equal(calls[0].moving, true); assert.equal(calls[0].facing, 1);
  assert.equal(calls[1].moving, true); assert.equal(calls[1].facing, -1);
  assert.equal(calls[2].moving, false);
});

test('larger room characters scale consistently and stay inside the scene', () => {
  const {run, element} = loadApp();
  assert.equal(run('characterScale(560)'), 16.5);
  assert.ok(run('characterScale(200)') > 200 / 34);
  assert.ok(run('characterScale(560)') > 15);
  assert.ok(run('floorY(900, 560) + 4.9 * characterScale(560) + 17 <= 560'));
  run('canvas.width = 900; canvas.height = 560; localPlayer = new Character("p", "P", "boy", 450, floorY(900, 560))');
  const wrap = element('canvas-wrap');
  wrap.ownerDocument = {createElement: () => ({style: {}, remove() {}})};
  wrap.onpointerdown({clientX: 0, clientY: 0});
  assert.ok(run('localPlayer.tx') >= run('6 * characterScale(560)'));
  wrap.onpointerdown({clientX: 900, clientY: 0});
  assert.ok(run('localPlayer.tx') <= 900 - run('6 * characterScale(560)'));
});


test('room sprites share a foot baseline with Nightwave shorter than both girls and Starwave taller', () => {
  const {run, sandbox} = loadApp();
  const calls = []; sandbox.calls = calls;
  run(`Object.values(characterImages).forEach(image => {
      image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256;
    });
    const recorder = {save() {}, restore() {}, scale() {}, drawImage: (...args) => calls.push(args)};
    drawPixelSprite(recorder, 'boy', {scale: 10});
    drawPixelSprite(recorder, 'girl', {scale: 10});
    drawPixelSprite(recorder, 'mintwave', {scale: 10});
    drawPixelSprite(recorder, 'starwave', {scale: 10});`);
  const [boy, girl, mint, star] = calls;
  assert.deepEqual(Array.from(girl.slice(1, 5)), [44, 0, 159, 252]);
  assert.equal(girl[6] + girl[8], boy[6] + boy[8]);
  assert.equal(boy[6] + boy[8], mint[6] + mint[8]);
  assert.equal(boy[6] + boy[8], star[6] + star[8]);
  // Account for transparent padding in the shortest and tallest idle frames.
  assert.ok(boy[8] * 229 / 236 < girl[8] * 238 / 250);
  assert.ok(boy[8] * 229 / 236 < mint[8] * 249 / 256);
  assert.ok(star[8] * 247 / 256 > girl[8]);
  assert.ok(star[8] * 247 / 256 > mint[8]);
  assert.ok(girl[8] > 19 * 11 / 15 * 10); // larger than the previous room size
});

test('picker shows dots while a still loads, handles failure, and never draws animated fallbacks', () => {
  const {run, sandbox, element} = loadApp();
  const sprites = [], portraits = []; sandbox.sprites = sprites; sandbox.portraits = portraits;
  run(`drawPixelSprite = (...args) => sprites.push(args); pCtx.drawImage = (...args) => portraits.push(args[0].src);
    menuScreen.style.display = 'block'; roomScreen.style.display = 'none'; renderLoop(100);`);
  assert.equal(element('previewCanvas').hidden, true);
  assert.equal(element('previewLoading').hidden, false);
  assert.equal(element('previewError').hidden, true);
  assert.deepEqual(sprites, []); assert.deepEqual(portraits, []);
  run(`boyPreviewImage.complete = true; boyPreviewImage.naturalWidth = 1254; boyPreviewImage.naturalHeight = 1254; renderLoop(200); renderLoop(900);`);
  assert.equal(element('previewCanvas').hidden, false);
  assert.equal(element('previewLoading').hidden, true);
  assert.equal(element('previewError').hidden, true);
  assert.deepEqual(portraits, ['assets/boy-preview.png', 'assets/boy-preview.png']);
  element('nextSkinBtn').onclick();
  assert.equal(element('previewCanvas').hidden, true);
  assert.equal(element('previewLoading').hidden, false);
  run('renderLoop(1200); girlPreviewImage.complete = true; renderLoop(1300)');
  assert.equal(element('previewLoading').hidden, true);
  assert.equal(element('previewError').hidden, false);
  assert.equal(element('previewCanvas').hidden, true);
  assert.deepEqual(sprites, []);
  run('girlPreviewImage.naturalWidth = 1230; girlPreviewImage.naturalHeight = 1278; renderLoop(1400)');
  assert.equal(element('previewCanvas').hidden, false);
  assert.equal(element('previewError').hidden, true);
  assert.equal(run('pickerTransition.start'), 1400);
  assert.deepEqual(sprites, []);
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /id="previewLoading"[^>]*role="status"[^>]*aria-label="Loading character image"[^>]*><span><\/span><span><\/span><span><\/span>/);
});

test('picker uses both supplied portraits separately from room sprites', () => {
  const {run, sandbox, element} = loadApp();
  assert.equal(run('boyPreviewImage.src'), 'assets/boy-preview.png');
  assert.equal(run('girlPreviewImage.src'), 'assets/girl-preview.png');
  assert.equal(run('characterImages.girl.src'), 'assets/frames/girl/idle-0.png');
  for (const [name, width, height] of [['boy', 1254, 1254], ['girl', 1230, 1278]]) {
    const png = fs.readFileSync(`assets/${name}-preview.png`);
    assert.equal(png.readUInt32BE(16), width);
    assert.equal(png.readUInt32BE(20), height);
  }
  const images = [], characters = []; sandbox.images = images; sandbox.characters = characters;
  element('previewCanvas').width = 192;
  element('previewCanvas').height = 192;
  run(`
    boyPreviewImage.complete = true; boyPreviewImage.naturalWidth = 1254; boyPreviewImage.naturalHeight = 1254;
    girlPreviewImage.complete = true; girlPreviewImage.naturalWidth = 1230; girlPreviewImage.naturalHeight = 1278;
    pCtx.drawImage = (...args) => images.push(args);
    drawPixelSprite = (_ctx, skin) => characters.push(skin);
    menuScreen.style.display = 'block'; roomScreen.style.display = 'none';
    renderLoop(100); skinIndex = 1; updatePreviewLabel(); renderLoop(200);
  `);
  assert.equal(images.length, 2);
  assert.equal(images[0][0].src, 'assets/boy-preview.png');
  assert.deepEqual(Array.from(images[0].slice(1, 5)), [306, 112, 613, 1080]);
  assert.equal(images[1][0].src, 'assets/girl-preview.png');
  assert.deepEqual(Array.from(images[1].slice(1, 5)), [272, 13, 692, 1241]);
  assert.equal(images[0][8], 82);
  assert.equal(images[1][8], 82);
  assert.deepEqual(characters, []);
});

test('room shadows are soft translucent ovals', () => {
  const {run, sandbox} = loadApp();
  const ellipses = [], fills = []; sandbox.ellipses = ellipses; sandbox.fills = fills;
  run(`canvas.height = 560;
    const shadowCtx = {save() {}, restore() {}, translate() {}, beginPath() {},
      ellipse: (...args) => ellipses.push(args), fill() { fills.push(this.fillStyle); },
      fillRect() {}, fillText() {}, measureText() { return {width: 20}; }};
    drawPixelSprite = () => {};
    new Character('p', 'P', 'boy', 200, 100).draw(shadowCtx, 0);`);
  assert.equal(ellipses.length, 1);
  assert.ok(ellipses[0][2] > ellipses[0][3]);
  assert.equal(fills[0], 'rgba(26, 24, 36, 0.22)');
});

test('voice activity detects sound, holds briefly, and stops for muted or removed streams', () => {
  const {run, sandbox} = loadApp();
  const track = {enabled: true, muted: false, readyState: 'live'};
  const stream = {getAudioTracks: () => [track]};
  let amplitude = 0, disconnected = 0;
  sandbox.stream = stream;
  sandbox.window.AudioContext = class {
    constructor() { this.state = 'running'; }
    createMediaStreamSource() { return {connect() {}, disconnect() { disconnected++; }}; }
    createAnalyser() { return {fftSize: 0, getByteTimeDomainData(data) { data.fill(128 + amplitude); }, disconnect() { disconnected++; }}; }
  };
  run('monitorVoice("peer", stream)');
  assert.equal(run('isVoiceActive("peer", 0)'), false);
  amplitude = 16;
  assert.equal(run('isVoiceActive("peer", 100)'), true);
  amplitude = 0;
  assert.equal(run('isVoiceActive("peer", 300)'), true);
  assert.equal(run('isVoiceActive("peer", 450)'), false);
  amplitude = 16;
  assert.equal(run('isVoiceActive("peer", 500)'), true);
  track.enabled = false;
  assert.equal(run('isVoiceActive("peer", 501)'), false);
  track.enabled = true; track.muted = true;
  assert.equal(run('isVoiceActive("peer", 502)'), false);
  track.muted = false; track.readyState = 'ended';
  assert.equal(run('isVoiceActive("peer", 503)'), false);
  run('removeVoiceMonitor("peer")');
  assert.equal(disconnected, 2);
  assert.equal(run('isVoiceActive("peer", 504)'), false);
});

test('voice bubble animates three dots and chat text takes priority', () => {
  const {run, sandbox} = loadApp();
  const dots = [], labels = []; sandbox.dots = dots; sandbox.labels = labels;
  run(`canvas.height = 560;
    const bubbleCtx = {save() {}, restore() {}, translate() {}, beginPath() {}, ellipse() {}, fill() {},
      fillRect(...args) { if (args[2] === 4 && args[3] === 4) dots.push(this.fillStyle); },
      fillText(text) { labels.push(text); }, measureText() { return {width: 20}; }};
    drawPixelSprite = () => {}; isVoiceActive = () => true;
    const speaker = new Character('p', 'PLAYER', 'boy', 200, 100);
    speaker.draw(bubbleCtx, 0); speaker.draw(bubbleCtx, 250);
    speaker.speak('hello'); speaker.draw(bubbleCtx, 500);`);
  assert.deepEqual(dots, ['#34303c', '#b9b3b6', '#b9b3b6', '#b9b3b6', '#34303c', '#b9b3b6']);
  assert.ok(labels.includes('hello'));
});

test('pixel emote assets, picker and local pop-up work', () => {
  const {run, sandbox, element} = loadApp();
  const names = ['heart', 'happy', 'sad', 'angry'];
  assert.deepEqual(Array.from(run('EMOTE_NAMES')), names);
  for (const name of names) {
    const png = fs.readFileSync(`assets/emotes/${name}.png`);
    assert.equal(png.readUInt32BE(16), 32);
    assert.equal(png.readUInt32BE(20), 32);
    assert.equal(png[25], 6);
    assert.equal(run(`emoteImages.${name}.src`), `assets/emotes/${name}.png`);
  }
  const sent = [], drawn = []; sandbox.sent = sent; sandbox.drawn = drawn;
  run(`canvas.width = 800; canvas.height = 450; isHost = true; myId = 'host';
    localPlayer = new Character('host', 'HOST', 'boy', 400, 400);
    hostConns.one = {open: true, send: m => sent.push(m)};
    emoteImages.heart.complete = true; emoteImages.heart.naturalWidth = 32;`);
  element('emoteTray').hidden = true;
  element('emoteToggle').onclick();
  assert.equal(element('emoteTray').hidden, false);
  assert.equal(element('emoteToggle')['aria-expanded'], 'true');
  element('emote-heart').onclick();
  assert.equal(element('emoteTray').hidden, true);
  assert.equal(run('localPlayer.emote'), 'heart');
  assert.equal(sent[0].type, 'emote');
  assert.equal(sent[0].peerId, 'host');
  assert.equal(sent[0].emote, 'heart');
  run(`localPlayer.emoteStartedAt = Date.now() - 200;
    localPlayer.drawEmote({save() {}, restore() {}, drawImage: (...args) => drawn.push(args)}, characterScale(canvas.height));`);
  assert.equal(drawn.length, 1);
  assert.equal(drawn[0][0].src, 'assets/emotes/heart.png');
  run('localPlayer.emoteStartedAt = Date.now() - EMOTE_DURATION_MS; localPlayer.drawEmote({}, 10)');
  assert.equal(run('localPlayer.emote'), null);
  run('sendEmote("not-real")');
  assert.equal(sent.length, 1);
});

test('host relays only valid emotes from the actual joined sender', () => {
  const {run, sandbox} = loadApp();
  const sent = [], self = []; sandbox.sent = sent; sandbox.self = self;
  run(`isHost = true; myId = 'host';
    remotePlayers.alice = new Character('alice', 'ALICE', 'girl', 100, 100);
    hostConns.alice = {open: true, send: m => self.push(m)};
    hostConns.bob = {open: true, send: m => sent.push(m)};
    handleHostData({peer: 'alice'}, {type: 'emote', peerId: 'bob', emote: 'happy'});`);
  assert.equal(run('remotePlayers.alice.emote'), 'happy');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].peerId, 'alice');
  assert.equal(sent[0].emote, 'happy');
  assert.equal(self.length, 0);
  run(`handleHostData({peer: 'alice'}, {type: 'emote', emote: '__proto__'});
    handleHostData({peer: 'outsider'}, {type: 'emote', emote: 'sad'});`);
  assert.equal(sent.length, 1);
  assert.equal(run('remotePlayers.alice.emote'), 'happy');
});

test('guest sends and receives emotes through the host', async () => {
  const {run, sandbox, element} = loadApp();
  const handlers = {}, peerHandlers = {}, outgoing = [];
  const conn = {open: true, on: (type, fn) => {handlers[type] = fn;}, send: m => outgoing.push(m)};
  sandbox.Peer = class {on(type, fn) {peerHandlers[type] = fn;} connect() {return conn;} destroy() {}};
  sandbox.clearTimeout = () => {};
  element('joinCodeInput').value = 'AB12';
  await element('joinBtn').onclick();
  peerHandlers.open('guest'); handlers.open();
  handlers.data({type:'welcome', mode:'1on1', environment:'night', players:[{id:'host', name:'HOST', skin:'boy', x:0.5}]});
  element('emote-sad').onclick();
  assert.equal(run('localPlayer.emote'), 'sad');
  assert.equal(outgoing.at(-1).type, 'emote');
  assert.equal(outgoing.at(-1).emote, 'sad');
  handlers.data({type:'emote', peerId:'host', emote:'angry'});
  assert.equal(run('remotePlayers.host.emote'), 'angry');
  handlers.data({type:'emote', peerId:'host', emote:'constructor'});
  assert.equal(run('remotePlayers.host.emote'), 'angry');
  handlers.data({type:'emote', peerId:'missing', emote:'heart'});
});

test('creating a room shows a three-dot loader without an animated character until the peer opens', async () => {
  const {run, sandbox, element} = loadApp();
  const handlers = {}, timers = [], cleared = [];
  let created = 0;
  sandbox.setTimeout = fn => { timers.push(fn); return timers.length; };
  sandbox.clearTimeout = id => cleared.push(id);
  sandbox.Peer = class {constructor() {created++;} on(type, fn) {handlers[type] = fn;} destroy() {}};
  await element('create1v1Btn').onclick();
  assert.equal(element('loading-screen').hidden, false);
  assert.equal(element('menu-screen').style.display, 'none');
  assert.equal(element('loadingTitle').textContent, 'PREPARING YOUR ROOM');
  await element('createGroupBtn').onclick();
  assert.equal(created, 1);
  const draws = []; sandbox.draws = draws;
  run(`drawPixelSprite = (_ctx, skin, options) => draws.push({skin, ...options}); renderLoop(450)`);
  assert.deepEqual(draws, []);
  const html = fs.readFileSync('index.html', 'utf8');
  assert.doesNotMatch(html, /id="loadingCanvas"/);
  assert.match(html, /class="loading-dots" aria-hidden="true"><span><\/span><span><\/span><span><\/span>/);
  handlers.open('host');
  assert.equal(element('loading-screen').hidden, true);
  assert.equal(element('room-screen').style.display, 'flex');
  assert.equal(run('localPlayer.id'), 'host');
  assert.deepEqual(cleared, [1]);
  timers[0](); // A late timeout must not undo a successful join.
  assert.equal(element('room-screen').style.display, 'flex');
});

test('connection timeout returns to menu and ignores stale peer events on retry', async () => {
  const {run, sandbox, element} = loadApp();
  const peers = [], timers = [];
  sandbox.setTimeout = fn => { timers.push(fn); return timers.length; };
  sandbox.clearTimeout = () => {};
  sandbox.Peer = class {constructor() {this.handlers = {}; peers.push(this);} on(t, fn) {this.handlers[t] = fn;} destroy() {this.destroyed = true;}};
  await element('create1v1Btn').onclick();
  timers[0]();
  assert.equal(peers[0].destroyed, true);
  assert.equal(element('loading-screen').hidden, true);
  assert.equal(element('menu-screen').style.display, 'flex');
  assert.match(element('menuStatus').textContent, /TRY AGAIN/);
  await element('createGroupBtn').onclick();
  peers[0].handlers.open('stale');
  assert.equal(element('loading-screen').hidden, false);
  assert.equal(run('localPlayer'), null);
  peers[1].handlers.open('new-host');
  assert.equal(run('localPlayer.id'), 'new-host');
  assert.equal(run('roomMode'), 'group');
});

test('joining displays the loader through welcome and handles full or failed rooms', async () => {
  const {run, sandbox, element} = loadApp();
  const peers = [], connections = [];
  sandbox.Peer = class {
    constructor() {this.handlers = {}; peers.push(this);}
    on(t, fn) {this.handlers[t] = fn;}
    connect() {const conn = {open:true, handlers:{}, on(t, fn) {this.handlers[t] = fn;}, send() {}}; connections.push(conn); return conn;}
    destroy() {this.destroyed = true;}
  };
  element('joinCodeInput').value = 'AB12';
  await element('joinBtn').onclick();
  assert.equal(element('loadingTitle').textContent, 'JOINING YOUR ROOM');
  assert.equal(element('loadingDetail').textContent, 'Connecting to AB12');
  peers[0].handlers.open('guest'); connections[0].handlers.open();
  assert.equal(element('loading-screen').hidden, false);
  connections[0].handlers.data({type:'room_full'});
  assert.equal(element('loading-screen').hidden, true);
  assert.match(element('menuStatus').textContent, /ROOM IS FULL/);
  assert.equal(peers[0].destroyed, true);
  await element('joinBtn').onclick();
  peers[1].handlers.open('guest2'); connections[1].handlers.open();
  connections[0].handlers.data({type:'welcome', mode:'1on1', environment:'night', players:[]});
  assert.equal(element('loading-screen').hidden, false);
  connections[1].handlers.data({type:'welcome', mode:'1on1', environment:'night', players:[]});
  assert.equal(element('loading-screen').hidden, true);
  assert.equal(element('room-screen').style.display, 'flex');
  assert.equal(run('localPlayer.id'), 'guest2');
});

test('peer construction and pre-welcome errors leave the loader and allow retry', async () => {
  const {sandbox, element} = loadApp();
  sandbox.Peer = class {constructor() {throw new Error('offline');}};
  await element('create1v1Btn').onclick();
  assert.equal(element('loading-screen').hidden, true);
  assert.equal(element('menu-screen').style.display, 'flex');
  assert.match(element('menuStatus').textContent, /TRY AGAIN/);
  const handlers = {};
  sandbox.Peer = class {on(t, fn) {handlers[t] = fn;} destroy() {}};
  element('joinCodeInput').value = 'AB12';
  await element('joinBtn').onclick();
  assert.equal(element('loading-screen').hidden, false);
  handlers.error({type:'network'});
  assert.equal(element('loading-screen').hidden, true);
  assert.match(element('menuStatus').textContent, /COULD NOT CONNECT/);
});

test('favicon uses local pixel assets', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /rel="icon" href="assets\/favicon\.svg"/);
  assert.match(html, /rel="alternate icon" href="assets\/favicon\.png"/);
  assert.match(fs.readFileSync('assets/favicon.svg', 'utf8'), /shape-rendering="crispEdges"/);
  const png = fs.readFileSync('assets/favicon.png');
  assert.equal(png.readUInt32BE(16), 32);
  assert.equal(png.readUInt32BE(20), 32);
});

test('mobile portrait prompt supports manual rotation and an accessible fallback', () => {
  const listeners = {};
  const coarse = {matches: true, addEventListener(_event, fn) {listeners.coarse = fn;}};
  const portrait = {matches: true, addEventListener(_event, fn) {listeners.viewport = fn;}};
  const orientation = {type: 'portrait-primary', addEventListener(_event, fn) {listeners.orientation = fn;}};
  const bodyClasses = {toggle(name, enabled) {this[name] = enabled;}};
  const {element} = loadApp({window: {matchMedia: q => q.includes('pointer') ? coarse : portrait, screen: {orientation}}, document: {body: {classList: bodyClasses}}});
  assert.equal(element('orientationPrompt').hidden, false);
  assert.equal(element('app-mount').inert, true);
  assert.equal(element('landscapeBtn').hidden, true);
  assert.match(element('orientationHelp').textContent, /Rotate your phone/);
  element('portraitContinueBtn').onclick();
  assert.equal(element('orientationPrompt').hidden, true);
  assert.equal(element('app-mount').inert, false);
  orientation.type = 'landscape-primary'; listeners.orientation();
  assert.equal(bodyClasses['mobile-landscape'], true);
  // A portrait-shaped visual viewport (e.g. the keyboard) must not block landscape.
  portrait.matches = true; listeners.viewport();
  assert.equal(element('orientationPrompt').hidden, true);
  orientation.type = 'portrait-primary'; listeners.orientation();
  assert.equal(element('orientationPrompt').hidden, false);
});

test('landscape button requests fullscreen and locks only on a user action', async () => {
  const handlers = {}, calls = [];
  const media = {matches: true, addEventListener() {}};
  const orientation = {type:'portrait-primary', addEventListener() {}, async lock(value) {calls.push(value);}, unlock() {calls.push('unlock');}};
  const body = {classList:{toggle() {}}};
  const document = {body, documentElement: {async requestFullscreen() {calls.push('fullscreen'); document.fullscreenElement = {}; }}, addEventListener(type, fn) {handlers[type] = fn;}};
  const {element, sandbox} = loadApp({window: {matchMedia: () => media, screen:{orientation}}, document});
  // The document inside the VM is copied, so set fullscreen state on it.
  sandbox.document.documentElement.requestFullscreen = async () => {calls.push('fullscreen'); sandbox.document.fullscreenElement = {};};
  assert.deepEqual(calls, []);
  assert.equal(element('landscapeBtn').hidden, false);
  await element('landscapeBtn').onclick();
  assert.deepEqual(calls, ['fullscreen', 'landscape']);
  sandbox.document.fullscreenElement = null;
  handlers.fullscreenchange();
  assert.deepEqual(calls, ['fullscreen', 'landscape', 'unlock']);
});

test('rejected orientation lock exits only newly entered fullscreen and offers portrait', async () => {
  const calls = [], media = {matches:true, addEventListener() {}};
  const orientation = {type:'portrait-primary', addEventListener() {}, async lock() {throw new Error('not supported');}};
  const {element, sandbox} = loadApp({window:{matchMedia:() => media, screen:{orientation}}, document:{body:{classList:{toggle() {}}}, documentElement:{}}});
  sandbox.document.documentElement.requestFullscreen = async () => {calls.push('enter'); sandbox.document.fullscreenElement = {};};
  sandbox.document.exitFullscreen = async () => {calls.push('exit'); sandbox.document.fullscreenElement = null;};
  await element('landscapeBtn').onclick();
  assert.deepEqual(calls, ['enter', 'exit']);
  assert.match(element('orientationHelp').textContent, /Could not lock/);
  assert.equal(element('orientationPrompt').hidden, false);
  element('portraitContinueBtn').onclick();
  assert.equal(element('orientationPrompt').hidden, true);
});

test('Mintwave uses nine supplied idle frames in order with a fixed crop and baseline', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    'f5872f89cd430421e9f2e97cbeddd38bab34ea8b8bbd17afb95c668300f7528b',
    '3858f9f14fb82b0743910f9f990895c9324291f1671aa46d5238ffa21cdb45b4',
    '70553e7a97c591ce560cccde346d2c36241ac8a250c2e5306a43677f745b7bcd',
    '0650469f0a890a9ccb60dd22d8e14212fc298bb9bbcc92c189367dfd47840ef0',
    'b2d23ce8c7ee66b78be9fc802be9b97137d6d51f041fa4a49d6fa3237718caf9',
    'eac722dbcef0059ae7464d8747156903f5ea289866cc9eb090727f11e2e68ace',
    'd87ad5a2b509d304e504e81c62bca27fed7027d2f486fcd605613b392e074c2e',
    '912f4cf1be04a28d1c08b166438bc29c44ad5840257e3257526a9049834169de',
    'e2d3f81800c78f7b2c97725dc9ca0ad5f00f9b21262c0a2c0ecf04a798442eb2',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/mintwave/idle-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`mintwaveIdleFrames[${i}].src`), `assets/frames/mintwave/idle-${i}.png`);
  }
  const calls = [], scales = []; sandbox.calls = calls; sandbox.scales = scales;
  run(`mintwaveIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => calls.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'mintwave', {time:i * MINTWAVE_IDLE_FRAME_MS, scale:10, facing:-1});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(calls[i][0].src, `assets/frames/mintwave/idle-${i % 9}.png`);
    assert.deepEqual(Array.from(calls[i].slice(1,5)), [19, 0, 210, 256]);
    assert.deepEqual(Array.from(calls[i].slice(5)), Array.from(calls[0].slice(5)));
    assert.equal(calls[i][6] + calls[i][8], 40);
    assert.equal(calls[i][8], 165);
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
});

test('Mintwave keeps her exact supplied still in the picker and as a loading fallback', () => {
  const {run, sandbox, element} = loadApp();
  const png = fs.readFileSync('assets/mintwave.png');
  assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), '2bcf6a8f3636c9dc7b48b160e9fe778331b8841e81430f8380c5204143e025c2');
  const calls = [], previews = []; sandbox.calls = calls; sandbox.previews = previews;
  element('previewCanvas').width = 192; element('previewCanvas').height = 192;
  run(`characterImages.mintwave.complete = true; characterImages.mintwave.naturalWidth = 256; characterImages.mintwave.naturalHeight = 256;
    const recorder = {save() {}, restore() {}, scale() {}, drawImage: (...args) => calls.push(args)};
    drawPixelSprite(recorder, 'mintwave', {time:0, scale:10});
    pCtx.drawImage = (...args) => previews.push(args);
    menuScreen.style.display = 'block'; roomScreen.style.display = 'none';
    skinIndex = 2; updatePreviewLabel(); renderLoop(300);`);
  assert.equal(calls[0][0].src, 'assets/mintwave.png');
  assert.deepEqual(Array.from(calls[0].slice(1,5)), [19, 0, 210, 256]);
  assert.equal(previews.length, 1);
  assert.equal(previews[0][0].src, 'assets/mintwave.png');
  assert.deepEqual(Array.from(previews[0].slice(1,5)), [41, 0, 176, 256]);
});

test('Mintwave is preserved for other players when a guest joins and late guests receive the snapshot', () => {
  const {run, sandbox} = loadApp();
  const first = [], late = []; sandbox.first = first; sandbox.late = late;
  run(`isHost = true; roomMode = 'group'; myId = 'host'; canvas.width = 400; canvas.height = 220;
    localPlayer = new Character('host', 'HOST', 'boy', 200, 100);
    handleHostData({peer:'mint', open:true, send:m=>first.push(m)}, {type:'join', name:'MINT', skin:'mintwave', x:0.5});
    handleHostData({peer:'late', open:true, send:m=>late.push(m)}, {type:'join', name:'LATE', skin:'girl', x:0.5});`);
  assert.equal(run('remotePlayers.mint.skin'), 'mintwave');
  assert.equal(late[0].type, 'welcome');
  assert.equal(late[0].players.find(p => p.id === 'mint').skin, 'mintwave');
  assert.equal(run('new Character("p", "PLAYER", "mintwave", 0, 0).skin'), 'mintwave');
});

test('Mintwave uses the right walk frames and a separate unmirrored left walk', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    '6fffee2f9d583e421bb8be518d88d2a832db0757ecbde0551b555667ccc52652',
    'd3a0c4af408a43ec99891b03d04eac56ae3c54cf123b31caffe56aee0020dfea',
    'cd0ad06eafe2b9e8141cf965f9fae331324c2eed50cdc9d9295e0103fec72e06',
    '2e79c2a052fe45c7d39fee462cfc7aa8bddd423c409d22680909e35c6a9048fe',
    '52d9a31a06168b6f07663f15d3dba03392f8b02d69a8579b70fb34ea202e9d1d',
    'bb06b2815cbb277d0b9b09426e97ea7a12eb4b0eb897af33378e26dc2e5b1a0b',
    'e9235a61d49860ab2adf4a8ed1f6f40f8e85100b3672d6583b80a0418d705dc8',
    '1f0b2e1cf2ae9cfa1244413bcb218e5ba9e1b5b24a5e2b43da41c00186f33713',
    'c07aa0b5cb22029ee825616c78c956dadd6521e989623ae0e0fa02634e145f58',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/mintwave/walk-right-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`mintwaveWalkFrames[${i}].src`), `assets/frames/mintwave/walk-right-${i}.png`);
  }
  const calls = [], scales = []; sandbox.calls = calls; sandbox.scales = scales;
  run(`mintwaveIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    mintwaveWalkFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    mintwaveWalkLeftFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => calls.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'mintwave', {time:i * MINTWAVE_WALK_FRAME_MS, moving:true, facing:1, scale:10});
    drawPixelSprite(recorder, 'mintwave', {time:4 * MINTWAVE_WALK_FRAME_MS, moving:true, facing:-1, scale:10});
    drawPixelSprite(recorder, 'mintwave', {time:0, moving:false, facing:-1, scale:10});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(calls[i][0].src, `assets/frames/mintwave/walk-right-${i % 9}.png`);
    assert.deepEqual(Array.from(calls[i].slice(1,5)), [19, 0, 210, 256]);
    assert.deepEqual(Array.from(calls[i].slice(1)), Array.from(calls[0].slice(1)));
    assert.equal(calls[i][8], 165);
    assert.equal(calls[i][6] + calls[i][8], 40);
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
  assert.equal(calls[10][0].src, 'assets/frames/mintwave/walk-left-4.png');
  assert.deepEqual(Array.from(scales[10]), [1, 1]);
  assert.equal(calls[11][0].src, 'assets/frames/mintwave/idle-0.png');
  assert.deepEqual(Array.from(scales[11]), [1, 1]);
  assert.deepEqual(Array.from(calls[11].slice(1)), Array.from(calls[0].slice(1)));
});

test('Mintwave uses all nine supplied left-facing frames without mirroring and falls back to idle', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    '48bcfc794231d582bb24aefd0aac79aeed2e91107be4157c24c4c7def6624967',
    'e1cd3ad2a60a46135c0038c1c45c5070ed163250a90072eeb97e39d09383808c',
    'bac7201d1b567b548bb52f6243ddd1cb8403d9f04cf94a23cc958805d53b9941',
    '433553a58e85f77a4a09bc6dc3fef2cbb57cbfdac8a78a5d68be1e575cd9874b',
    '0c53a1d452fbed7592be48b72a27bc9a74879ed0f39e50a1c0b73fa95585c846',
    '0492913aaee22cd162c0f2f0c313264a371cfc33e81289d88bae22872d762f43',
    '157ae0e1a029b9d286596c97e2dd51631578abaf3e4c97b4cc74d1cc0f20aabe',
    '6168fef69e86cd2fdd836939488138bceccb60df8c5d75acdd9c50e2ffc1f5bc',
    '233fa0ec2bb57d12707c515fbbd7879adbe5c3251cefe275cff28995e739c3fc',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/mintwave/walk-left-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`mintwaveWalkLeftFrames[${i}].src`), `assets/frames/mintwave/walk-left-${i}.png`);
  }
  const calls = [], scales = []; sandbox.calls = calls; sandbox.scales = scales;
  run(`mintwaveIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    mintwaveWalkLeftFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    mintwaveWalkFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => calls.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'mintwave', {time:i * MINTWAVE_WALK_FRAME_MS, moving:true, facing:-1, scale:10});
    drawPixelSprite(recorder, 'mintwave', {time:4 * MINTWAVE_WALK_FRAME_MS, moving:true, facing:1, scale:10});
    drawPixelSprite(recorder, 'mintwave', {time:0, moving:false, facing:-1, scale:10});
    mintwaveWalkLeftFrames[0].complete = false;
    drawPixelSprite(recorder, 'mintwave', {time:0, moving:true, facing:-1, scale:10});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(calls[i][0].src, `assets/frames/mintwave/walk-left-${i % 9}.png`);
    assert.deepEqual(Array.from(calls[i].slice(1,5)), [19, 0, 210, 256]);
    assert.deepEqual(Array.from(calls[i].slice(1)), Array.from(calls[0].slice(1)));
    assert.equal(calls[i][8], 165);
    assert.equal(calls[i][6] + calls[i][8], 40);
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
  assert.equal(calls[10][0].src, 'assets/frames/mintwave/walk-right-4.png');
  assert.equal(calls[11][0].src, 'assets/frames/mintwave/idle-0.png');
  assert.equal(calls[12][0].src, 'assets/frames/mintwave/idle-0.png');
  for (let i = 10; i < 13; i++) {
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
    assert.deepEqual(Array.from(calls[i].slice(1)), Array.from(calls[0].slice(1)));
  }
});

test('Mintwave can walk in both directions without her hair clipping at the edges', () => {
  const {run, element} = loadApp();
  run('canvas.width = 900; canvas.height = 560; localPlayer = new Character("p", "P", "mintwave", 450, floorY(900, 560))');
  const wrap = element('canvas-wrap');
  wrap.ownerDocument = {createElement: () => ({style: {}, remove() {}})};
  wrap.onpointerdown({clientX: 0, clientY: 0});
  assert.ok(run('localPlayer.tx') >= run('109 / 256 * 16.5 * characterScale(560)'));
  wrap.onpointerdown({clientX: 900, clientY: 0});
  assert.ok(run('localPlayer.tx') <= 900 - run('109 / 256 * 16.5 * characterScale(560)'));
});

test('Starwave keeps the exact supplied still for the picker and animation loading fallback', () => {
  const {run, sandbox, element} = loadApp();
  const png = fs.readFileSync('assets/starwave.png');
  assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), 'e47ec831b027b2bcb1a0bc82d6479cd192cc32df18e0f8c76f8ef5feeb74d809');
  assert.equal(png.readUInt32BE(16), 577); assert.equal(png.readUInt32BE(20), 600); assert.equal(png[25], 6);
  const calls = [], scales = [], previews = []; sandbox.calls = calls; sandbox.scales = scales; sandbox.previews = previews;
  element('previewCanvas').width = 192; element('previewCanvas').height = 192;
  run(`characterImages.starwave.complete = true; characterImages.starwave.naturalWidth = 577; characterImages.starwave.naturalHeight = 600;
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => calls.push(args)};
    drawPixelSprite(recorder, 'starwave', {time:0, scale:10});
    drawPixelSprite(recorder, 'starwave', {time:150, moving:true, facing:1, scale:10});
    drawPixelSprite(recorder, 'starwave', {time:500, moving:true, facing:-1, scale:10});
    pCtx.drawImage = (...args) => previews.push(args);
    menuScreen.style.display = 'block'; roomScreen.style.display = 'none';
    skinIndex = 3; updatePreviewLabel(); renderLoop(300);`);
  assert.equal(calls.length, 3);
  for (const call of calls) {
    assert.equal(call[0].src, 'assets/starwave.png');
    assert.deepEqual(Array.from(call.slice(1, 5)), [146, 11, 283, 580]);
    assert.deepEqual(Array.from(call.slice(5)), Array.from(calls[0].slice(5)));
    assert.ok(Math.abs(call[6] + call[8] - 40) < 1e-9);
    assert.ok(call[8] > 165); // Taller than Rosewave and Mintwave.
  }
  for (const scale of scales) assert.deepEqual(Array.from(scale), [1, 1]);
  assert.equal(previews.length, 1);
  assert.equal(previews[0][0].src, 'assets/starwave.png');
  assert.deepEqual(Array.from(previews[0].slice(1, 5)), [146, 11, 283, 580]);
});

test('Starwave is preserved for other players and late guests', () => {
  const {run, sandbox} = loadApp();
  const first = [], late = []; sandbox.first = first; sandbox.late = late;
  run(`isHost = true; roomMode = 'group'; myId = 'host'; canvas.width = 400; canvas.height = 220;
    localPlayer = new Character('host', 'HOST', 'boy', 200, 100);
    handleHostData({peer:'star', open:true, send:m=>first.push(m)}, {type:'join', name:'STAR', skin:'starwave', x:0.5});
    handleHostData({peer:'late', open:true, send:m=>late.push(m)}, {type:'join', name:'LATE', skin:'girl', x:0.5});`);
  assert.equal(run('remotePlayers.star.skin'), 'starwave');
  assert.equal(late[0].type, 'welcome');
  assert.equal(late[0].players.find(p => p.id === 'star').skin, 'starwave');
});

test('Starwave uses all nine supplied idle frames in order', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    '868971090d6321ab8f23652d7f9eae62cf24544d0dc4b4a3c1fb454713442348',
    '7a31651084d0ad1c810524995f72ef1795f9c7a6beac99ee56f7b7495a29baf9',
    '031b8b00bb30bac11552783a02efc7a6a9e3b466faeb09b5532cd63c396f13db',
    'c045d4d27f8bb5c953d5d69d5a3c03c5df25b33d0b6080ac980a2cf9d6f4cee8',
    '7f7640a3b08f7b4e5029c8f0be577c936b97b691a6370f40996e4b45bb5c7616',
    'f7d994dd7d06665420f342c5a3bd1a7595fdf1f65ef34b9096a6e57c79c70ad8',
    '451ef365c1175a7dc87ab3f8f6818c703b2acb445eb0a431e80a5195247ed846',
    '2c2eba7fa73ebdda03f137dd024f674d40dc99ea65f46f73d4eda82028de027b',
    'e5f138d44469a9dba6d1b3d1eee611510aeb20a3300b0c5d638dd57e039b2c27',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/starwave/idle-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`starwaveIdleFrames[${i}].src`), `assets/frames/starwave/idle-${i}.png`);
  }
  const calls = [], scales = []; sandbox.calls = calls; sandbox.scales = scales;
  run(`starwaveIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => calls.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'starwave', {time:i * STARWAVE_IDLE_FRAME_MS, scale:10, facing:-1});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(calls[i][0].src, `assets/frames/starwave/idle-${i % 9}.png`);
    assert.deepEqual(Array.from(calls[i].slice(1,5)), [61, 0, 137, 256]);
    assert.deepEqual(Array.from(calls[i].slice(5)), Array.from(calls[0].slice(5)));
    assert.ok(Math.abs(calls[i][6] + calls[i][8] - 40) < 1e-9);
    assert.ok(calls[i][8] * 247 / 256 > 165); // Taller than the two girl avatars, even on the shortest frame.
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
});


test('Starwave uses all nine supplied right walk frames and the separate left walk', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    '6443e40c5250809a6af7927c8569f6555cbbe0450bcd01597971246cbc2023b2',
    '7b732ec4b37c9202527638c7a648f34ce697df126ab47bb0832d412049b70afd',
    'efce1152a1ec9a7a3387e51139cc0db4b38e98d6cd1b00dd5507f08b1126cc3a',
    '945e92ead187b7086fec1cd685bbaa8241b48d480a0c9b2b69db85634796f0e7',
    '41e62734fc37a843539abf493ceb0744045cbe87baf7cf1f463b6382a2e4309f',
    '45ab3cb5e479940fec726701a247d510d8f988023b5415cc05e390ddb1debbdc',
    '34e1fc0a704ae4601c8cfd0db0bc41cc72be552fb92e3e32b1e8a2ceaa555ab8',
    '8e4d3b3ca78b97c5cc8196f132ce3fa34e974ba70458b0bceac8c7fa9e1e0394',
    '8736fe8acd126405cc50759cc701970ec10b9aa6f306d0790541002d3823efda',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/starwave/walk-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`starwaveWalkFrames[${i}].src`), `assets/frames/starwave/walk-${i}.png`);
  }
  const calls = [], scales = []; sandbox.calls = calls; sandbox.scales = scales;
  run(`starwaveIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    starwaveWalkFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    starwaveWalkLeftFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => calls.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'starwave', {time:i * STARWAVE_WALK_FRAME_MS, moving:true, facing:1, scale:10});
    drawPixelSprite(recorder, 'starwave', {time:4 * STARWAVE_WALK_FRAME_MS, moving:true, facing:-1, scale:10});
    drawPixelSprite(recorder, 'starwave', {time:0, moving:false, facing:-1, scale:10});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(calls[i][0].src, `assets/frames/starwave/walk-${i % 9}.png`);
    assert.deepEqual(Array.from(calls[i].slice(1)), Array.from(calls[0].slice(1)));
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
    assert.ok(Math.abs(calls[i][6] + calls[i][8] - 40) < 1e-9);
  }
  assert.equal(calls[10][0].src, 'assets/frames/starwave/walk-left-4.png');
  assert.deepEqual(Array.from(scales[10]), [1, 1]);
  assert.equal(calls[11][0].src, 'assets/frames/starwave/idle-0.png');
  assert.deepEqual(Array.from(scales[11]), [1, 1]);
  assert.deepEqual(Array.from(calls[11].slice(1)), Array.from(calls[0].slice(1)));
});

test('Starwave uses all supplied left walks unmirrored and falls back to idle', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    '2964e9496218437db1d44fe956182b81f6d5c00647383e4d788958229134d42d',
    '772eee76080f17a82171052211481a127d21e7533116b733369baaecdf880b66',
    '4e5caae7fd1e37b48cdab9e440b3f949ab17e31036b96b1cf122ce7264959083',
    '484daca58b89fbcd12b9c5a3af5cfa98b169a6276b58bbb68aec6c1d0ed0b3e7',
    'bf9b3e3abf7858165bf90c52b9d4242decdb1954c3cf26c0ce7266e958e59a8b',
    '469fc71baf297228f02f51f76d02b16c766225c35fcd8a6026617f1ca0683a40',
    '8270113c05e411435a707c1a918abea887882ccb53c2edfcd55b7f691b2d4e26',
    '7fc96487fbc7a7e898d51020eb16e8983162109b05938e49c6408638822e3570',
    'cdff9de8536678360916210f8b44e4ae87a5282875b8de949cce9d9d82663ccb',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/starwave/walk-left-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`starwaveWalkLeftFrames[${i}].src`), `assets/frames/starwave/walk-left-${i}.png`);
  }
  const calls = [], scales = []; sandbox.calls = calls; sandbox.scales = scales;
  run(`starwaveIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    starwaveWalkLeftFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    starwaveWalkFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => calls.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'starwave', {time:i * STARWAVE_WALK_FRAME_MS, moving:true, facing:-1, scale:10});
    drawPixelSprite(recorder, 'starwave', {time:4 * STARWAVE_WALK_FRAME_MS, moving:true, facing:1, scale:10});
    drawPixelSprite(recorder, 'starwave', {time:0, moving:false, facing:-1, scale:10});
    starwaveWalkLeftFrames[0].complete = false;
    drawPixelSprite(recorder, 'starwave', {time:0, moving:true, facing:-1, scale:10});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(calls[i][0].src, `assets/frames/starwave/walk-left-${i % 9}.png`);
    assert.deepEqual(Array.from(calls[i].slice(1,5)), [61, 0, 137, 256]);
    assert.deepEqual(Array.from(calls[i].slice(1)), Array.from(calls[0].slice(1)));
    assert.ok(Math.abs(calls[i][6] + calls[i][8] - 40) < 1e-9);
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
  assert.equal(calls[10][0].src, 'assets/frames/starwave/walk-4.png');
  assert.equal(calls[11][0].src, 'assets/frames/starwave/idle-0.png');
  assert.equal(calls[12][0].src, 'assets/frames/starwave/idle-0.png');
  for (let i = 10; i < 13; i++) {
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
    assert.deepEqual(Array.from(calls[i].slice(1)), Array.from(calls[0].slice(1)));
  }
});

test('picker carousel changes selection immediately and slides both portraits before settling', () => {
  const {run, element, sandbox} = loadApp();
  const draws = [], moves = [], scales = []; sandbox.draws = draws; sandbox.moves = moves; sandbox.scales = scales;
  element('previewCanvas').width = 192; element('previewCanvas').height = 192;
  run(`boyPreviewImage.complete = girlPreviewImage.complete = true;
    boyPreviewImage.naturalWidth = girlPreviewImage.naturalWidth = 1000;
    boyPreviewImage.naturalHeight = girlPreviewImage.naturalHeight = 1000;
    pCtx.drawImage = (...args) => draws.push(args[0].src);
    pCtx.translate = (...args) => moves.push(args);
    pCtx.scale = (...args) => scales.push(args);
    menuScreen.style.display = 'block'; roomScreen.style.display = 'none';`);
  element('nextSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'girl');
  assert.equal(element('skinLabel').textContent, 'ROSEWAVE');
  assert.equal(element('previewCanvas')['aria-label'], 'Rosewave avatar preview');
  run('renderLoop(100); renderLoop(230);');
  assert.deepEqual(draws, ['assets/boy-preview.png', 'assets/girl-preview.png', 'assets/boy-preview.png', 'assets/girl-preview.png']);
  assert.ok(moves.some(([x, y]) => x > 48 && y > 86));
  assert.ok(scales.some(([x, y]) => x < 1 && y < 1));
  run('renderLoop(360)');
  assert.equal(run('pickerTransition'), null);
  draws.length = 0;
  run('renderLoop(400)');
  assert.deepEqual(draws, ['assets/girl-preview.png']);
  element('prevSkinBtn').onclick();
  assert.equal(run('pickerTransition.direction'), -1);
  element('nextSkinBtn').onclick(); // Rapid input updates the real selection, without locking controls.
  assert.equal(run('selectedSkin'), 'girl');
  assert.equal(run('pickerTransition.previous'), 'boy');
});

test('random character selects each alternative and never the current character', () => {
  const {run, element, sandbox} = loadApp();
  sandbox.Math = Object.create(Math);
  for (const [random, expected] of [[0, 'girl'], [0.15, 'mintwave'], [0.29, 'starwave'], [0.44, 'naruto'], [0.58, 'hinata'], [0.72, 'neonwave'], [0.99, 'emberwave']]) {
    run('skinIndex = 0; updatePreviewLabel();');
    sandbox.Math.random = () => random;
    element('randomSkinBtn').onclick();
    assert.equal(run('selectedSkin'), expected);
    assert.equal(element('previewCanvas')['aria-label'], `${run('AVATARS[skinIndex].name')} avatar preview`);
  }
  sandbox.Math.random = () => 0.99;
  element('randomSkinBtn').onclick();
  assert.notEqual(run('selectedSkin'), 'emberwave');
});

test('picker respects reduced motion, including preference changes mid-transition', () => {
  let reduce = false;
  const {run, element} = loadApp({document: {body: {classList: {toggle() {}}}}, window: {matchMedia: query => ({matches: query.includes('reduced-motion') && reduce})}});
  reduce = true;
  element('nextSkinBtn').onclick();
  assert.equal(run('selectedSkin'), 'girl');
  assert.equal(run('pickerTransition'), null);
  reduce = false;
  element('randomSkinBtn').onclick();
  assert.notEqual(run('pickerTransition'), null);
  reduce = true;
  run("menuScreen.style.display = 'block'; roomScreen.style.display = 'none'; renderLoop(100)");
  assert.equal(run('pickerTransition'), null);
});


test('Naruto and Hinata keep the supplied stills for picker and room, with a common floor', () => {
  const {run, sandbox, element} = loadApp();
  const expected = [
    ['naruto', '690084225e6fdf90c7d60e80ce462d8b2307af3d194b7a00192985da0226c6d7', [262, 13, 480, 1015], 1008, 1047],
    ['hinata', '030560dab57809dbeb9b6c0d060edf4c135a180aac0b27ef75e20bda0e18a1e5', [542, 82, 1025, 1925], 2048, 2048],
  ];
  const calls = [], scales = [], previews = []; sandbox.calls = calls; sandbox.scales = scales; sandbox.previews = previews;
  element('previewCanvas').width = element('previewCanvas').height = 192;
  run(`const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => calls.push(args)};
    pCtx.drawImage = (...args) => previews.push(args); menuScreen.style.display = 'block'; roomScreen.style.display = 'none';`);
  for (const [skin, hash, crop, width, height] of expected) {
    const png = fs.readFileSync(`assets/${skin}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hash);
    assert.equal(png.readUInt32BE(16), width); assert.equal(png.readUInt32BE(20), height); assert.equal(png[25], 6);
    run(`characterImages.${skin}.complete = true; characterImages.${skin}.naturalWidth = ${width}; characterImages.${skin}.naturalHeight = ${height};
      drawPixelSprite(recorder, '${skin}', {scale:10});
      drawPixelSprite(recorder, '${skin}', {scale:10, moving:true, facing:-1});
      skinIndex = SKINS.indexOf('${skin}'); updatePreviewLabel(); renderLoop(100);`);
    for (const draw of calls.splice(0)) {
      assert.equal(draw[0].src, `assets/${skin}.png`);
      assert.deepEqual(Array.from(draw.slice(1, 5)), crop);
      assert.ok(Math.abs(draw[6] + draw[8] - 40) < 1e-9);
      assert.ok(Math.abs(draw[8] - (skin === 'naruto' ? 182 : 165)) < 1e-9);
    }
    assert.deepEqual(scales.splice(0).map(scale => Array.from(scale)), [[1, 1], [1, 1]]);
    const preview = previews.pop();
    assert.equal(preview[0].src, `assets/${skin}.png`);
    assert.deepEqual(Array.from(preview.slice(1, 5)), crop);
  }
});

test('Neonwave uses the still in the picker and as a movement and idle fallback', () => {
  const {run, sandbox, element} = loadApp();
  const png = fs.readFileSync('assets/neonwave.png');
  assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), 'ef8de83c143036b40b66f60b9b741a432fa0a7c9a3f72407391bac9a95568eff');
  assert.equal(png.readUInt32BE(16), 1024); assert.equal(png.readUInt32BE(20), 1024); assert.equal(png[25], 6);
  const draws = [], scales = [], previews = []; sandbox.draws = draws; sandbox.scales = scales; sandbox.previews = previews;
  element('previewCanvas').width = element('previewCanvas').height = 192;
  run(`characterImages.neonwave.complete = true; characterImages.neonwave.naturalWidth = characterImages.neonwave.naturalHeight = 1024;
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => draws.push(args)};
    for (const options of [{time:0}, {time:300}, {moving:true, facing:1, time:400}, {moving:true, facing:-1, time:800}]) drawPixelSprite(recorder, 'neonwave', {...options, scale:10});
    pCtx.drawImage = (...args) => previews.push(args);
    menuScreen.style.display = 'block'; roomScreen.style.display = 'none';
    skinIndex = SKINS.indexOf('neonwave'); updatePreviewLabel(); renderLoop(100); renderLoop(600);`);
  assert.equal(draws.length, 4);
  for (const draw of draws) {
    assert.equal(draw[0].src, 'assets/neonwave.png');
    assert.deepEqual(Array.from(draw.slice(1,5)), [223,18,612,988]);
    assert.ok(Math.abs(draw[8] - 170) < 1e-9);
    assert.ok(Math.abs(draw[6] + draw[8] - 40) < 1e-9);
    assert.deepEqual(Array.from(draw.slice(1)), Array.from(draws[0].slice(1)));
  }
  assert.deepEqual(scales.map(scale => Array.from(scale)), [[1,1],[1,1],[1,1],[1,1]]);
  assert.deepEqual(previews.map(draw => draw[0].src), ['assets/neonwave.png', 'assets/neonwave.png']);
  assert.equal(element('skinLabel').textContent, 'NEONWAVE');
  assert.equal(element('previewCanvas')['aria-label'], 'Neonwave avatar preview');
  assert.ok(run('startupAssets.includes(characterImages.neonwave)'));
});

test('Neonwave uses the nine exact idle frames in order with a fixed crop and baseline', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    'c33eaffbf65fc885740a7101dffd1b7f108d48748f44c933981e5f5dad576dd7',
    '7436fadd0139ca93cbe3f89ab506401f632db57921f20217a731155c6ae87102',
    '96ecf54aba3d0818b859ac47dbfde5d8b23534f2fdd5e1d6b860dc36330a18d1',
    'b32c92def9916e4e7a5927c7d7ddfe5e2dec04f99d83d2623e93463c338e11b0',
    'a57db234d9e4bf6e9f8864a5ca66a29a1a8578f3741c0f6d6243cf06cd04ed67',
    'c74c1837a22e415c168f435285d000d751199f85a9a75e765c7ab6092f848982',
    '644275fbfb687a3652a661c3b555a48f44a425a9c90f0d47d87c6df9de93c850',
    'a4867bec4a29da9f4efec99e407d2f83f8dbbf00b9b58f4919a81e1bb9de3b1f',
    '7b5bbd1822720b154f37c7d4e19ed3bcd0cb01703873dbce1f11a52dc5e2bc65',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/neonwave/idle-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`neonwaveIdleFrames[${i}].src`), `assets/frames/neonwave/idle-${i}.png`);
    assert.equal(run(`startupAssets.includes(neonwaveIdleFrames[${i}])`), true);
  }
  const draws = [], scales = []; sandbox.draws = draws; sandbox.scales = scales;
  run(`characterImages.neonwave.complete = true; characterImages.neonwave.naturalWidth = characterImages.neonwave.naturalHeight = 1024;
    neonwaveIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = image.naturalHeight = 256; });
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => draws.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'neonwave', {time:i * NEONWAVE_IDLE_FRAME_MS, scale:10, facing:-1});
    drawPixelSprite(recorder, 'neonwave', {time:0, idleTime:300, scale:10});
    neonwaveIdleFrames[0].complete = false;
    drawPixelSprite(recorder, 'neonwave', {time:0, scale:10});
    drawPixelSprite(recorder, 'neonwave', {time:0, scale:10, moving:true, facing:-1});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(draws[i][0].src, `assets/frames/neonwave/idle-${i % 9}.png`);
    assert.deepEqual(Array.from(draws[i].slice(1, 5)), [53,6,155,244]);
    assert.deepEqual(Array.from(draws[i].slice(1)), Array.from(draws[0].slice(1)));
    assert.ok(Math.abs(draws[i][8] - 170) < 1e-9);
    assert.ok(Math.abs(draws[i][6] + draws[i][8] - 40) < 1e-9);
  }
  assert.equal(draws[10][0].src, 'assets/frames/neonwave/idle-2.png');
  assert.equal(draws[11][0].src, 'assets/neonwave.png');
  assert.equal(draws[12][0].src, 'assets/neonwave.png');
  assert.ok(Math.abs(draws[11][6] + draws[11][8] - 40) < 1e-9);
  assert.deepEqual(scales.map(scale => Array.from(scale)), Array.from({length:13}, () => [1,1]));
});

test('Neonwave uses the nine supplied right-walk frames in order without mirroring', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    'f1b88bd3373b6348d241c6e3177cb18b3fa5b1b52d152ee9cd5a8d2acf5b967a',
    '9968b20a4210aca0913a50b2a55ab54eed3f767c4a0a282de902fb51e8dd97d9',
    'df8c0651efd63ec4bb54d6cc6074e12dd9e66718f1aa48e285675531df61f304',
    'aa712b12fa4a2fdfd83aa10171566887e6b5c9fdfe3468e49429aabbee113f42',
    'c8e32607d560d6c22919f731e621af2fd50e811f8fb196923a09122f1b5d1b80',
    'a60b9b4c447d456de2ee59c40947c426ff586091d0c6c8e81a188af79763935c',
    '860fd31ea3f9de228ce5d8f611127ad0dc0668b1c04b43f74211bc84ed43b2de',
    '864daf0d9f9dbb59e2d9a3f260eff465309d90e99b117d94b3ef73eaa001579b',
    'b8638bfdfbb9517f2af122afa23b63cb4f967f76a435f765932b3ccdee9bff04',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/neonwave/walk-right-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`neonwaveWalkRightFrames[${i}].src`), `assets/frames/neonwave/walk-right-${i}.png`);
    assert.equal(run(`startupAssets.includes(neonwaveWalkRightFrames[${i}])`), true);
  }
  const draws = [], scales = []; sandbox.draws = draws; sandbox.scales = scales;
  run(`characterImages.neonwave.complete = true; characterImages.neonwave.naturalWidth = characterImages.neonwave.naturalHeight = 1024;
    neonwaveIdleFrames.forEach(image => {image.complete = true; image.naturalWidth = image.naturalHeight = 256;});
    neonwaveWalkRightFrames.forEach(image => {image.complete = true; image.naturalWidth = image.naturalHeight = 256;});
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => draws.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'neonwave', {time:i * NEONWAVE_WALK_FRAME_MS, moving:true, facing:1, scale:10});
    drawPixelSprite(recorder, 'neonwave', {time:300, moving:false, facing:1, scale:10});
    drawPixelSprite(recorder, 'neonwave', {time:300, moving:true, facing:-1, scale:10});
    neonwaveWalkRightFrames[0].complete = false;
    drawPixelSprite(recorder, 'neonwave', {time:0, moving:true, facing:1, scale:10});
    neonwaveWalkRightFrames[0].complete = true;
    for (const time of [0,109,110,989,990]) drawPixelSprite(recorder, 'neonwave', {time, moving:true, facing:1, scale:10});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(draws[i][0].src, `assets/frames/neonwave/walk-right-${i % 9}.png`);
    assert.deepEqual(Array.from(draws[i].slice(1,5)), [67,4,122,251]);
    assert.deepEqual(Array.from(draws[i].slice(1)), Array.from(draws[0].slice(1)));
    assert.ok(Math.abs(draws[i][8] - 170) < 1e-9);
    assert.ok(Math.abs(draws[i][6] + draws[i][8] - 40) < 1e-9);
  }
  assert.equal(draws[10][0].src, 'assets/frames/neonwave/idle-2.png');
  assert.equal(draws[11][0].src, 'assets/neonwave.png');
  assert.equal(draws[12][0].src, 'assets/neonwave.png');
  assert.deepEqual(draws.slice(13).map(draw => draw[0].src), [0,0,1,8,0].map(i => `assets/frames/neonwave/walk-right-${i}.png`));
  assert.deepEqual(scales.map(scale => Array.from(scale)), Array.from({length:18}, () => [1,1]));
});

test('Neonwave follows the right walk cycle during movement and keeps a still left fallback', () => {
  const {run, sandbox} = loadApp(); const draws = []; sandbox.draws = draws;
  run(`canvas.width = 900; canvas.height = 500;
    characterImages.neonwave.complete = true; characterImages.neonwave.naturalWidth = characterImages.neonwave.naturalHeight = 1024;
    [neonwaveIdleFrames, neonwaveWalkRightFrames].forEach(frames => frames.forEach(image => { image.complete = true; image.naturalWidth = image.naturalHeight = 256; }));
    ctx.drawImage = image => draws.push(image.src);
    const player = new Character('n', 'NEONWAVE', 'neonwave', 50, 100); player.tx = 500;
    for (let i = 0; i < 70; i++) {player.update(); player.draw(ctx, i * 16);}
    player.tx = player.x - 40; player.update(); player.draw(ctx, 1120);
    player.tx = player.x; player.draw(ctx, 1136);`);
  const frames = draws.slice(0,70).filter((src, i, all) => i === 0 || src !== all[i-1]);
  assert.deepEqual(frames, [0,1,2,3,4,5,6,7,8,0,1].map(i => `assets/frames/neonwave/walk-right-${i}.png`));
  assert.equal(draws[70], 'assets/neonwave.png');
  assert.match(draws[71], /neonwave\/idle-/);
});

test('Neonwave uses the nine supplied left-walk frames in order without mirroring', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    'b2d33f282f22a42477a084787d5ff98209e1ca7c657c9a6aeb7dfc5bad03e62f',
    'f24073f0d969a20dcda0d4afb31c475945610e0f08ad2d44dcb962f747558b36',
    '9b7f03f4b7233c32b0156ef460fb7d4f0d2e3f4024381765783c3ab4fc2d2606',
    'bc01f3c6043d38ecaf09898a26741737c149bf341bd053501b0da57b973f7b2b',
    '080be621bd6d169aea466a765859f74d323598277f1464c1a0f7014d218379cb',
    '63306cf148182ca697f520a49c42a7f93e0771695d4fb0b66e622c880d7f7873',
    'e1d8fba53b3a77d66a96c5970b7bce86e8003b09e51ca9cb9cbda57d41612fbb',
    '3606db536187e9c2b9aefd9e0d1580d53cac6a81d0c770239703f6a8ac5e70c4',
    '84cdd195da12d89de146e0f3c362be48494bdd4661bf7ef7ca3575fd0ad4efb7',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/neonwave/walk-left-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`neonwaveWalkLeftFrames[${i}].src`), `assets/frames/neonwave/walk-left-${i}.png`);
    assert.equal(run(`startupAssets.includes(neonwaveWalkLeftFrames[${i}])`), true);
  }
  const draws = [], scales = []; sandbox.draws = draws; sandbox.scales = scales;
  run(`characterImages.neonwave.complete = true; characterImages.neonwave.naturalWidth = characterImages.neonwave.naturalHeight = 1024;
    [neonwaveIdleFrames, neonwaveWalkRightFrames, neonwaveWalkLeftFrames].forEach(frames => frames.forEach(image => {image.complete = true; image.naturalWidth = image.naturalHeight = 256;}));
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => draws.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'neonwave', {time:i * NEONWAVE_WALK_FRAME_MS, moving:true, facing:-1, scale:10});
    drawPixelSprite(recorder, 'neonwave', {time:300, moving:false, facing:-1, scale:10});
    drawPixelSprite(recorder, 'neonwave', {time:330, moving:true, facing:1, scale:10});
    neonwaveWalkLeftFrames[0].complete = false;
    drawPixelSprite(recorder, 'neonwave', {time:0, moving:true, facing:-1, scale:10});
    neonwaveWalkLeftFrames[0].complete = true;
    for (const time of [0,109,110,989,990]) drawPixelSprite(recorder, 'neonwave', {time, moving:true, facing:-1, scale:10});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(draws[i][0].src, `assets/frames/neonwave/walk-left-${i % 9}.png`);
    assert.deepEqual(Array.from(draws[i].slice(1,5)), [64,4,125,249]);
    assert.deepEqual(Array.from(draws[i].slice(1)), Array.from(draws[0].slice(1)));
    assert.ok(Math.abs(draws[i][8] - 170) < 1e-9);
    assert.ok(Math.abs(draws[i][6] + draws[i][8] - 40) < 1e-9);
  }
  assert.equal(draws[10][0].src, 'assets/frames/neonwave/idle-2.png');
  assert.equal(draws[11][0].src, 'assets/frames/neonwave/walk-right-3.png');
  assert.equal(draws[12][0].src, 'assets/neonwave.png');
  assert.deepEqual(draws.slice(13).map(draw => draw[0].src), [0,0,1,8,0].map(i => `assets/frames/neonwave/walk-left-${i}.png`));
  assert.deepEqual(scales.map(scale => Array.from(scale)), Array.from({length:18}, () => [1,1]));
});

test('Neonwave follows the left walk cycle during movement, switches right and returns to idle', () => {
  const {run, sandbox} = loadApp(); const draws = []; sandbox.draws = draws;
  run(`canvas.width = 900; canvas.height = 500;
    characterImages.neonwave.complete = true; characterImages.neonwave.naturalWidth = characterImages.neonwave.naturalHeight = 1024;
    [neonwaveIdleFrames, neonwaveWalkRightFrames, neonwaveWalkLeftFrames].forEach(frames => frames.forEach(image => { image.complete = true; image.naturalWidth = image.naturalHeight = 256; }));
    ctx.drawImage = image => draws.push(image.src);
    const player = new Character('n', 'NEONWAVE', 'neonwave', 600, 100); player.tx = 0;
    for (let i = 0; i < 70; i++) {player.update(); player.draw(ctx, i * 16);}
    player.tx = player.x + 40; player.update(); player.draw(ctx, 1120);
    player.tx = player.x; player.draw(ctx, 1136);`);
  const frames = draws.slice(0,70).filter((src, i, all) => i === 0 || src !== all[i-1]);
  assert.deepEqual(frames, [0,1,2,3,4,5,6,7,8,0,1].map(i => `assets/frames/neonwave/walk-left-${i}.png`));
  assert.match(draws[70], /neonwave\/walk-right-/);
  assert.match(draws[71], /neonwave\/idle-/);
});

test('Emberwave uses the nine exact idle frames, with the first as a still picker and movement fallback', () => {
  const {run, sandbox, element} = loadApp();
  const hashes = [
    '06d139579bc4206c982036fb3ddcc7e32eb45619399ed5de286845638e5a95e0',
    '9c3a3589dd87d5f4ce7890c56de05082868e5e60e6bf4de65a12f9b4a71be333',
    '3271084a9163aff9a1582ae2968aa60aaae2f77e7ed1a153a4c3fbc403d362bd',
    'b2122b567554af8d8c29f5c6b430e1780295a562a6aec6484cbc3d5dddf7c5cd',
    'f190cb8f24a99233aaf848809a0dc036e831cefe9739ec64da74e6a5addb16ff',
    'f8f74505e74ad39e71a30d06571180c9bbc4d74031c1d7a1abd1bf7d8301b5bc',
    'c630b1a90dba6d89fc2bc8f1255508a11b7dcd535ecff568a2c84b9c5b6552aa',
    'a8283430e504a319a7141e70466714b582e3cc497066457398d1ce48159f492e',
    '08f058e2fed1c30c3614856908567ffe784e7e3ef9553338d9ed419b5db2091a',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/emberwave/idle-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`emberwaveIdleFrames[${i}].src`), `assets/frames/emberwave/idle-${i}.png`);
    assert.equal(run(`startupAssets.includes(emberwaveIdleFrames[${i}])`), true);
  }
  assert.equal(run('PICKER_PORTRAITS.emberwave.image === emberwaveIdleFrames[0]'), true);
  assert.equal(run('characterImages.emberwave === emberwaveIdleFrames[0]'), true);
  const draws = [], scales = [], previews = []; sandbox.draws = draws; sandbox.scales = scales; sandbox.previews = previews;
  element('previewCanvas').width = element('previewCanvas').height = 192;
  run(`emberwaveIdleFrames.forEach(image => {image.complete = true; image.naturalWidth = image.naturalHeight = 256;});
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => draws.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'emberwave', {time:i * EMBERWAVE_IDLE_FRAME_MS, scale:10, facing:-1});
    drawPixelSprite(recorder, 'emberwave', {time:0, idleTime:300, scale:10});
    drawPixelSprite(recorder, 'emberwave', {time:300, moving:true, facing:-1, scale:10});
    drawPixelSprite(recorder, 'emberwave', {time:300, moving:true, facing:1, scale:10});
    emberwaveIdleFrames[2].complete = false;
    drawPixelSprite(recorder, 'emberwave', {time:300, scale:10});
    pCtx.drawImage = (...args) => previews.push(args);
    menuScreen.style.display = 'block'; roomScreen.style.display = 'none';
    skinIndex = SKINS.indexOf('emberwave'); updatePreviewLabel(); renderLoop(0); renderLoop(600);`);
  for (let i = 0; i < 10; i++) {
    assert.equal(draws[i][0].src, `assets/frames/emberwave/idle-${i % 9}.png`);
    assert.deepEqual(Array.from(draws[i].slice(1,5)), [60,2,132,252]);
    assert.deepEqual(Array.from(draws[i].slice(1)), Array.from(draws[0].slice(1)));
    assert.ok(Math.abs(draws[i][8] - 165) < 1e-9);
    assert.ok(Math.abs(draws[i][6] + draws[i][8] - 40) < 1e-9);
  }
  assert.equal(draws[10][0].src, 'assets/frames/emberwave/idle-2.png');
  for (const i of [11,12,13]) assert.equal(draws[i][0].src, 'assets/frames/emberwave/idle-0.png');
  assert.deepEqual(scales.map(scale => Array.from(scale)), Array.from({length:14}, () => [1,1]));
  assert.deepEqual(previews.map(draw => draw[0].src), ['assets/frames/emberwave/idle-0.png', 'assets/frames/emberwave/idle-0.png']);
  assert.deepEqual(Array.from(previews[0].slice(1,5)), [60,2,132,252]);
  assert.equal(element('skinLabel').textContent, 'EMBERWAVE');
  assert.equal(element('previewCanvas')['aria-label'], 'Emberwave avatar preview');
});

test('Emberwave uses the nine exact east-walk frames in order without mirroring', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    '60a68742601f250d391f056da7e347acbe828135c8759ca491c8278a34c4df36',
    'cec980ae0d5039b8979317a58e5a483f51de40282cccbd6a39f6d81324fe87ef',
    '1dbcc15d043cd52c2cfc4ff7463fdf028081e8f92de996ae8f4bb3f2336cfb4e',
    '85fa3b58cfc4c92a6e82df89f8f6e99be687040f3c5b24a5a9d7b9869678aec1',
    '8cf601af5906f820a001e4330e9b0bb9d780de971dabbea3f7342d349e000d36',
    '59e2c923ca1c9415c4b6037110fd5e5c56a05fa4e6c4681f061accc204a7fe93',
    '30bbf16dc265470716805e9f23a008ed0a3fb247a4a3745092e212177e8f77a0',
    '9e02d1e925387e1f2718aa5d39e5e8a9f66651f90949b37ae7bc7e7228b08866',
    '7c902823e29d43949f3b1f962c8763621f7e78285485e62348b7468d5770968a',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/emberwave/walk-right-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`emberwaveWalkRightFrames[${i}].src`), `assets/frames/emberwave/walk-right-${i}.png`);
    assert.equal(run(`startupAssets.includes(emberwaveWalkRightFrames[${i}])`), true);
  }
  const draws = [], scales = []; sandbox.draws = draws; sandbox.scales = scales;
  run(` [emberwaveIdleFrames, emberwaveWalkRightFrames].forEach(frames => frames.forEach(image => {image.complete = true; image.naturalWidth = image.naturalHeight = 256;}));
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => draws.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'emberwave', {time:i * EMBERWAVE_WALK_FRAME_MS, moving:true, facing:1, scale:10});
    drawPixelSprite(recorder, 'emberwave', {time:300, moving:false, facing:1, scale:10});
    drawPixelSprite(recorder, 'emberwave', {time:300, moving:true, facing:-1, scale:10});
    emberwaveWalkRightFrames[0].complete = false;
    drawPixelSprite(recorder, 'emberwave', {time:0, moving:true, facing:1, scale:10});
    emberwaveWalkRightFrames[0].complete = true;
    for (const time of [0,109,110,989,990]) drawPixelSprite(recorder, 'emberwave', {time, moving:true, facing:1, scale:10});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(draws[i][0].src, `assets/frames/emberwave/walk-right-${i % 9}.png`);
    assert.deepEqual(Array.from(draws[i].slice(1,5)), [63,4,132,248]);
    assert.deepEqual(Array.from(draws[i].slice(1)), Array.from(draws[0].slice(1)));
    assert.ok(Math.abs(draws[i][8] - 165) < 1e-9);
    assert.ok(Math.abs(draws[i][6] + draws[i][8] - 40) < 1e-9);
  }
  assert.equal(draws[10][0].src, 'assets/frames/emberwave/idle-2.png');
  assert.equal(draws[11][0].src, 'assets/frames/emberwave/idle-0.png');
  assert.equal(draws[12][0].src, 'assets/frames/emberwave/idle-0.png');
  assert.deepEqual(draws.slice(13).map(draw => draw[0].src), [0,0,1,8,0].map(i => `assets/frames/emberwave/walk-right-${i}.png`));
  assert.deepEqual(scales.map(scale => Array.from(scale)), Array.from({length:18}, () => [1,1]));
});

test('Emberwave follows the east cycle during movement and retains the still fallback facing west', () => {
  const {run, sandbox} = loadApp(); const draws = []; sandbox.draws = draws;
  run(`canvas.width = 900; canvas.height = 500;
    [emberwaveIdleFrames, emberwaveWalkRightFrames].forEach(frames => frames.forEach(image => {image.complete = true; image.naturalWidth = image.naturalHeight = 256;}));
    ctx.drawImage = image => draws.push(image.src);
    const player = new Character('e', 'EMBERWAVE', 'emberwave', 50, 100); player.tx = 500;
    for (let i = 0; i < 70; i++) {player.update(); player.draw(ctx, i * 16);}
    player.tx = player.x - 40; player.update(); player.draw(ctx, 1120);
    player.tx = player.x; player.draw(ctx, 1136);`);
  const frames = draws.slice(0,70).filter((src, i, all) => i === 0 || src !== all[i-1]);
  assert.deepEqual(frames, [0,1,2,3,4,5,6,7,8,0,1].map(i => `assets/frames/emberwave/walk-right-${i}.png`));
  assert.equal(draws[70], 'assets/frames/emberwave/idle-0.png');
  assert.match(draws[71], /emberwave\/idle-/);
});

test('Emberwave uses the nine exact west-walk frames in order without mirroring', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    'c581ba43d10f9901732bd6787f0113f44a9017d9e1b788ec825eb73e37aeb607',
    'aabc8723a93c8c4b7aad65cedb4d1e96cc2b2e45caa382f510663acc2ec894a1',
    '4bae5028697eceea85d01b05fd834e2f32d3c5cbcf203c63cd65086ea1d77092',
    'ca63209be827c295ebf3e7fd17700cef165581b484cfb993b615d4698205f545',
    '14a60c9703c2aed14ef3aa763a2f4a3e38dda8ba6c35dd1b6fceac7db111101e',
    'dc8051eca7195d96407f1819fc8f931f6bf41ec7dd69eaaa65102866b279a66b',
    '6d0f1329dab6f5c9a5390fcd94751592efd5061f1b6b8334939fa53ac41b96c0',
    '3f50bf1652f2ec8cfe59ed45ff2bdb410bcabf2f5c30d88c80e5898f104f4145',
    'c325122786f865a9c54cf34bf8f224f869b158d4d19bb81c7c2735923b49455d',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/emberwave/walk-left-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`emberwaveWalkLeftFrames[${i}].src`), `assets/frames/emberwave/walk-left-${i}.png`);
    assert.equal(run(`startupAssets.includes(emberwaveWalkLeftFrames[${i}])`), true);
  }
  const draws = [], scales = []; sandbox.draws = draws; sandbox.scales = scales;
  run(` [emberwaveIdleFrames, emberwaveWalkRightFrames, emberwaveWalkLeftFrames].forEach(frames => frames.forEach(image => {image.complete = true; image.naturalWidth = image.naturalHeight = 256;}));
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => draws.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'emberwave', {time:i * EMBERWAVE_WALK_FRAME_MS, moving:true, facing:-1, scale:10});
    drawPixelSprite(recorder, 'emberwave', {time:300, moving:false, facing:-1, scale:10});
    drawPixelSprite(recorder, 'emberwave', {time:330, moving:true, facing:1, scale:10});
    emberwaveWalkLeftFrames[0].complete = false;
    drawPixelSprite(recorder, 'emberwave', {time:0, moving:true, facing:-1, scale:10});
    emberwaveWalkLeftFrames[0].complete = true;
    for (const time of [0,109,110,989,990]) drawPixelSprite(recorder, 'emberwave', {time, moving:true, facing:-1, scale:10});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(draws[i][0].src, `assets/frames/emberwave/walk-left-${i % 9}.png`);
    assert.deepEqual(Array.from(draws[i].slice(1,5)), [67,2,128,251]);
    assert.deepEqual(Array.from(draws[i].slice(1)), Array.from(draws[0].slice(1)));
    assert.ok(Math.abs(draws[i][8] - 165) < 1e-9);
    assert.ok(Math.abs(draws[i][6] + draws[i][8] - 40) < 1e-9);
  }
  assert.equal(draws[10][0].src, 'assets/frames/emberwave/idle-2.png');
  assert.equal(draws[11][0].src, 'assets/frames/emberwave/walk-right-3.png');
  assert.equal(draws[12][0].src, 'assets/frames/emberwave/idle-0.png');
  assert.deepEqual(draws.slice(13).map(draw => draw[0].src), [0,0,1,8,0].map(i => `assets/frames/emberwave/walk-left-${i}.png`));
  assert.deepEqual(scales.map(scale => Array.from(scale)), Array.from({length:18}, () => [1,1]));
});

test('Emberwave follows the west walk cycle, switches east and returns to idle', () => {
  const {run, sandbox} = loadApp(); const draws = []; sandbox.draws = draws;
  run(`canvas.width = 900; canvas.height = 500;
    [emberwaveIdleFrames, emberwaveWalkRightFrames, emberwaveWalkLeftFrames].forEach(frames => frames.forEach(image => {image.complete = true; image.naturalWidth = image.naturalHeight = 256;}));
    ctx.drawImage = image => draws.push(image.src);
    const player = new Character('e', 'EMBERWAVE', 'emberwave', 600, 100); player.tx = 0;
    for (let i = 0; i < 70; i++) {player.update(); player.draw(ctx, i * 16);}
    player.tx = player.x + 40; player.update(); player.draw(ctx, 1120);
    player.tx = player.x; player.draw(ctx, 1136);`);
  const frames = draws.slice(0,70).filter((src, i, all) => i === 0 || src !== all[i-1]);
  assert.deepEqual(frames, [0,1,2,3,4,5,6,7,8,0,1].map(i => `assets/frames/emberwave/walk-left-${i}.png`));
  assert.match(draws[70], /emberwave\/walk-right-/);
  assert.match(draws[71], /emberwave\/idle-/);
});

test('Emberwave is preserved in multiplayer join and welcome snapshots', () => {
  const {run, sandbox} = loadApp(); const messages = []; sandbox.messages = messages;
  run(`isHost = true; roomMode = 'group'; myId = 'host'; canvas.width = 400; canvas.height = 220;
    localPlayer = new Character('host', 'HOST', 'emberwave', 200, 100);
    handleHostData({peer:'guest', open:true, send:m=>messages.push(m)}, {type:'join', name:'GUEST', skin:'emberwave', x:0.5});`);
  assert.equal(run('remotePlayers.guest.skin'), 'emberwave');
  assert.equal(messages[0].players.find(p => p.id === 'host').skin, 'emberwave');
});

test('Neonwave is preserved in join messages and welcome snapshots', () => {
  const {run, sandbox} = loadApp(); const messages = []; sandbox.messages = messages;
  run(`isHost = true; roomMode = 'group'; myId = 'host'; canvas.width = 400; canvas.height = 220;
    localPlayer = new Character('host', 'HOST', 'neonwave', 200, 100);
    handleHostData({peer:'guest', open:true, send:m=>messages.push(m)}, {type:'join', name:'GUEST', skin:'neonwave', x:0.5});`);
  assert.equal(run('remotePlayers.guest.skin'), 'neonwave');
  assert.equal(messages[0].players.find(p => p.id === 'host').skin, 'neonwave');
});

test('Naruto and Hinata remain valid in the host snapshot for late guests', () => {
  const {run, sandbox} = loadApp(); const messages = []; sandbox.messages = messages;
  run(`isHost = true; roomMode = 'group'; myId = 'host'; canvas.width = 400; canvas.height = 220;
    localPlayer = new Character('host', 'HOST', 'naruto', 200, 100);
    handleHostData({peer:'h', open:true, send() {}}, {type:'join', name:'H', skin:'hinata', x:0.5});
    handleHostData({peer:'late', open:true, send:m=>messages.push(m)}, {type:'join', name:'LATE', skin:'boy', x:0.5});`);
  assert.equal(run('remotePlayers.h.skin'), 'hinata');
  assert.equal(messages[0].players.find(p => p.id === 'host').skin, 'naruto');
  assert.equal(messages[0].players.find(p => p.id === 'h').skin, 'hinata');
});

test('Naruto uses all supplied idle frames in order and when left walk frames are loading', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    'cce478589e71845a7b2767f091fa4e3b3e3d07ea8fb6c718c03f7b1648e16e42',
    '35d373a0cdb5f4f5c9542bc6f1676d1dde6d9fb97f97dd54a48e7896c0e5a600',
    'a323ba2d84015c1a5f160c3b0807d6fc9db1faef19fdc3e43d80b80f725274b3',
    '86973760891ac5c53ea2300782b2d525e78409bc28338a9b48c5fc1dd74cca3e',
    '495ecd6f410b9ff12d74e916a8a0ba01a2a043c1e436eedd90655bed332d4355',
    '5418965bc0024468f78aacbf923c9b3450c2d85bf35a7ad638dd1a948043381b',
    'c593f0ea3b441848973715c354f351381092e389cd5c94348feeaa0ba7a57941',
    '6bdb70a562c43ef75241abe1ed4df3e219c8ee777cc4a3461d8b7066479a8195',
    '3e11a85ade8e913b9a4c881c776c574a7b9c5bbc9859667e08dae9aa4ea399af',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/naruto/idle-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`narutoIdleFrames[${i}].src`), `assets/frames/naruto/idle-${i}.png`);
  }
  const draws = [], scales = []; sandbox.draws = draws; sandbox.scales = scales;
  run(`narutoIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => draws.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'naruto', {time:i * NARUTO_IDLE_FRAME_MS, scale:10});
    drawPixelSprite(recorder, 'naruto', {time:4 * NARUTO_IDLE_FRAME_MS, moving:true, facing:-1, scale:10});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(draws[i][0].src, `assets/frames/naruto/idle-${i % 9}.png`);
    assert.deepEqual(Array.from(draws[i].slice(1,5)), [64, 0, 126, 253]);
    assert.deepEqual(Array.from(draws[i].slice(5)), Array.from(draws[0].slice(5)));
    assert.ok(Math.abs(draws[i][6] + draws[i][8] - 40) < 1e-9);
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
  assert.equal(draws[10][0].src, 'assets/frames/naruto/idle-4.png');
  assert.deepEqual(Array.from(draws[10].slice(1)), Array.from(draws[4].slice(1)));
  assert.deepEqual(Array.from(scales[10]), [1, 1]);
});

test('Naruto uses the supplied right walk frames without mirroring and falls back to idle while frames load', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    '3345cd41172e93150e25a90e43e16d0df81f70b0c08fcb465e28a5658e0e684f',
    '4f6c47e6fd2a8876e108a96dd137863bc490ac239eddecff5cc5ddf18f572650',
    '6baeea4cb3faef910e1c9ac3f7ff8439b280139d63159f92e71d7154ac55ba84',
    'e93eda41b673c229e142468fd2cd3f796a2082081c774a6258fd384158b5b48a',
    '03e240168201f678215bd0e68678b4fb8b1db6720586986de505af8de0910997',
    '4d426818f2a4eb325c0799832c8b5e1325c658bea97accd68ba40b24644d03ed',
    'f9f89211293094660b27f4730e81a10d12e731f56fd486f994b91c5f9e5b7155',
    '5afffbe21d6fb016a10ab956501bd6ebde171750a2fa5ff43382d71a7af0ff3a',
    'f0b829574f292ccba078336e72ac5fecff6a47ff3193ed1fe93ca7762fdd19d4',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/naruto/walk-right-v2-${8 - i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`narutoWalkRightFrames[${i}].src`), `assets/frames/naruto/walk-right-v2-${8 - i}.png`);
  }
  const calls = [], scales = []; sandbox.calls = calls; sandbox.scales = scales;
  run(`narutoIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    narutoWalkRightFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => calls.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'naruto', {time:i * NARUTO_WALK_FRAME_MS, moving:true, facing:1, scale:10});
    drawPixelSprite(recorder, 'naruto', {time:4 * NARUTO_IDLE_FRAME_MS, moving:true, facing:-1, scale:10});
    drawPixelSprite(recorder, 'naruto', {time:0, moving:false, facing:1, scale:10});
    narutoWalkRightFrames[0].complete = false;
    drawPixelSprite(recorder, 'naruto', {time:0, moving:true, facing:1, scale:10});
    narutoWalkRightFrames[0].complete = true;
    for (const time of [0, 109, 110, 989, 990]) drawPixelSprite(recorder, 'naruto', {time, moving:true, facing:1, scale:10});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(calls[i][0].src, `assets/frames/naruto/walk-right-v2-${8 - (i % 9)}.png`);
    assert.deepEqual(Array.from(calls[i].slice(1,5)), [64, 0, 126, 253]);
    assert.deepEqual(Array.from(calls[i].slice(1)), Array.from(calls[0].slice(1)));
    assert.ok(Math.abs(calls[i][6] + calls[i][8] - 40) < 1e-9);
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
  assert.equal(calls[10][0].src, 'assets/frames/naruto/idle-4.png');
  assert.deepEqual(Array.from(scales[10]), [1, 1]);
  assert.equal(calls[11][0].src, 'assets/frames/naruto/idle-0.png');
  assert.equal(calls[12][0].src, 'assets/frames/naruto/idle-0.png');
  assert.deepEqual(Array.from(calls[11].slice(1)), Array.from(calls[0].slice(1)));
  assert.deepEqual(calls.slice(13).map(call => call[0].src), [0,0,1,8,0].map(i => `assets/frames/naruto/walk-right-v2-${8 - i}.png`));
});

test('Naruto uses the right-walk frames in reverse order while actually moving', () => {
  const {run, sandbox} = loadApp(); const draws = []; sandbox.draws = draws;
  run(`canvas.width = 900; canvas.height = 500;
    [narutoIdleFrames, narutoWalkRightFrames, narutoWalkLeftFrames].forEach(frames => frames.forEach(image => {
      image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256;
    }));
    ctx.drawImage = image => draws.push(image.src);
    const naruto = new Character('n', 'NARUTO', 'naruto', 50, 100); naruto.tx = 500;
    for (let i = 0; i < 70; i++) { naruto.update(); naruto.draw(ctx, i * 16); }
    naruto.tx = naruto.x - 40; naruto.update(); naruto.draw(ctx, 1120);
    naruto.tx = naruto.x; naruto.draw(ctx, 1136);`);
  const frames = draws.slice(0,70).filter((src, i, all) => i === 0 || src !== all[i - 1]);
  assert.deepEqual(frames, [0,1,2,3,4,5,6,7,8,0,1].map(i => `assets/frames/naruto/walk-right-v2-${8 - i}.png`));
  assert.match(draws[70], /naruto\/walk-left-/);
  assert.match(draws[71], /naruto\/idle-/);
});

test('Naruto uses all supplied left-facing walks without mirroring, then returns to idle', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    '5d6b4e1ed3ee79dcad16bbe01294e66e56b937808b25234f9347289f451ef242',
    'c857cf7d5ec2715b8c881c3f46d022fe77c6d82fd957aee1dc561efd218bccbc',
    '30a91c925285599cfae945eca0a50933f61a2ee346be8bc536aa3a441c4c08e5',
    '66c2bfe13d7254cf44d60451f69e89d790cd76f9f6cee3f83d7256706bedf534',
    'fd776752af665610d5a2e093afa90be25fa2deb727f7e45f5de85aec9992589c',
    'e1ebaef091edae73b83cd263789a20eb57955e9e826416276c7caf27ed804380',
    'bee3a92e88ddb2c50766ed0b5f750dd19f7d5b405ff51cbd3d007fcb492b8d2d',
    '7669d06155a1a8f04de7d0196e30587812ed024fbdcadccec961327e34b264a2',
    'ead333dd412c5576045a5f7f1b6621dfeb6a76909fde447c1d8d5ae30628ca02',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/naruto/walk-left-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`narutoWalkLeftFrames[${i}].src`), `assets/frames/naruto/walk-left-${i}.png`);
  }
  const calls = [], scales = []; sandbox.calls = calls; sandbox.scales = scales;
  run(`narutoIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    narutoWalkLeftFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    narutoWalkRightFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => calls.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'naruto', {time:i * NARUTO_WALK_FRAME_MS, moving:true, facing:-1, scale:10});
    drawPixelSprite(recorder, 'naruto', {time:4 * NARUTO_WALK_FRAME_MS, moving:true, facing:1, scale:10});
    drawPixelSprite(recorder, 'naruto', {time:0, moving:false, facing:-1, scale:10});
    narutoWalkLeftFrames[0].complete = false;
    drawPixelSprite(recorder, 'naruto', {time:0, moving:true, facing:-1, scale:10});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(calls[i][0].src, `assets/frames/naruto/walk-left-${i % 9}.png`);
    assert.deepEqual(Array.from(calls[i].slice(1,5)), [64, 0, 126, 253]);
    assert.deepEqual(Array.from(calls[i].slice(1)), Array.from(calls[0].slice(1)));
    assert.ok(Math.abs(calls[i][6] + calls[i][8] - 40) < 1e-9);
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
  assert.equal(calls[10][0].src, 'assets/frames/naruto/walk-right-v2-4.png');
  assert.equal(calls[11][0].src, 'assets/frames/naruto/idle-0.png');
  assert.equal(calls[12][0].src, 'assets/frames/naruto/idle-0.png');
  assert.deepEqual(Array.from(scales[10]), [1, 1]);
  assert.deepEqual(Array.from(scales[11]), [1, 1]);
  assert.deepEqual(Array.from(scales[12]), [1, 1]);
  assert.deepEqual(Array.from(calls[10].slice(1)), Array.from(calls[0].slice(1)));
  assert.deepEqual(Array.from(calls[11].slice(1)), Array.from(calls[0].slice(1)));
});


test('Naruto stays slightly taller in idle, both walks and portrait fallback', () => {
  const {run, sandbox} = loadApp();
  const calls = []; sandbox.calls = calls;
  run(`characterImages.naruto.complete = characterImages.hinata.complete = true;
    characterImages.naruto.naturalWidth = characterImages.hinata.naturalWidth = 256;
    characterImages.naruto.naturalHeight = characterImages.hinata.naturalHeight = 256;
    [narutoIdleFrames, narutoWalkRightFrames, narutoWalkLeftFrames].forEach(frames => frames.forEach(image => {
      image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256;
    }));
    const recorder = {save() {}, restore() {}, scale() {}, drawImage: (...args) => calls.push(args)};
    drawPixelSprite(recorder, 'naruto', {scale:10});
    drawPixelSprite(recorder, 'naruto', {scale:10, moving:true, facing:1});
    drawPixelSprite(recorder, 'naruto', {scale:10, moving:true, facing:-1});
    narutoIdleFrames[0].complete = false;
    drawPixelSprite(recorder, 'naruto', {scale:10});
    drawPixelSprite(recorder, 'hinata', {scale:10});`);
  const [idle, right, left, fallback, hinata] = calls;
  assert.match(idle[0].src, /idle-0/);
  assert.match(right[0].src, /walk-right-v2-8/);
  assert.match(left[0].src, /walk-left-0/);
  assert.equal(fallback[0].src, 'assets/naruto.png');
  for (const draw of [idle, right, left, fallback]) {
    assert.ok(Math.abs(draw[8] - 182) < 1e-9);
    assert.ok(Math.abs(draw[6] + draw[8] - 40) < 1e-9);
    assert.ok(draw[8] > hinata[8] && draw[8] < 184);
  }
  assert.ok(Math.abs(hinata[6] + hinata[8] - 40) < 1e-9);
});

test('Hinata uses all supplied idle frames in order and while walk frames load', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    'b4bd87c275bb67c4e8c602e9a125f2fc244fcf6bef41e015e89068ffb07e8173',
    'bbd86216ed201ced03f758fa78b7527282eff2f47466283ea5033327c0cccc7f',
    '1cddbc6f8abb4950125e15894bf816fc572511c43bacdd5d693708726caf3899',
    '41ca1b83717f6face14b05998de278d2a3165bf215fc3621321237366beda50b',
    '0d838724dee200cf137563a87d3eba22c0d2fbf0ce4a68dd6dd9101cc9ae8ebb',
    '397935126ced19bfd1f0fc42bc18a4efb7913b642021bc319ef8d724fb2b34e7',
    '31a89033bccc37bc599bee1b46d720e235e363a92a55d522a45caca37d901e23',
    'f7875ab778183e43e8bb467492ba76bc693e7f9bb2b9a91e7196e0c70b3009d0',
    '38bd296b85c7b4840dbd5b765e3fa26916d5f668cc2f16db726cea7f1a2dcba5',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/hinata/idle-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`hinataIdleFrames[${i}].src`), `assets/frames/hinata/idle-${i}.png`);
  }
  const draws = [], scales = []; sandbox.draws = draws; sandbox.scales = scales;
  run(`hinataIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => draws.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'hinata', {time:i * HINATA_IDLE_FRAME_MS, scale:10});
    drawPixelSprite(recorder, 'hinata', {time:4 * HINATA_IDLE_FRAME_MS, moving:true, facing:-1, scale:10});
    drawPixelSprite(recorder, 'hinata', {time:4 * HINATA_IDLE_FRAME_MS, moving:true, facing:1, scale:10});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(draws[i][0].src, `assets/frames/hinata/idle-${i % 9}.png`);
    assert.deepEqual(Array.from(draws[i].slice(1,5)), [51, 5, 152, 248]);
    assert.deepEqual(Array.from(draws[i].slice(5)), Array.from(draws[0].slice(5)));
    assert.ok(Math.abs(draws[i][6] + draws[i][8] - 40) < 1e-9);
    assert.equal(draws[i][8], 165);
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
  for (const i of [10, 11]) {
    assert.equal(draws[i][0].src, 'assets/frames/hinata/idle-4.png');
    assert.deepEqual(Array.from(draws[i].slice(1)), Array.from(draws[4].slice(1)));
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
});

test('Hinata uses the supplied right walk frames without mirroring and falls back to idle while frames load', () => {
  const {run, sandbox} = loadApp();
  const hashes = [
    '5cc542fc8eecf9186721dcdfa135825777cb50dc9c7a8c1eea9eda97987a39e0',
    'c4a57eb25653387d4c158d6163e56ea4536da2d05f088298375eef62dc199a66',
    '12930c580f262ebfe9440651a8197094499c41c0cff3a84bab3cc965a18656eb',
    'e8386ed2b96a9714abb9e9080f883582c34709d58513dc78d1fed5c40c5a913f',
    'feec6b2d4e4ce96e4bde652e97daa895e4e305df006b450175e9263da8b0cea3',
    '4481e5c88a96a1c19a34af5596c9e67b78a3980a3d5c8b7ea9ebf1d2a3625a49',
    'd76e94f8d438c3d6b630d63cc76cee2eadc342672a8ab39af9b615c765859694',
    'fd5fa12a9db0828877bfe624ce2697a0b56afb216674026f00f7d2d8e0e129a1',
    '066dd8e7f9e467365cdc3053240868563ca107c10393da2a97d4fd6d6d8676c5',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/hinata/walk-right-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`hinataWalkRightFrames[${i}].src`), `assets/frames/hinata/walk-right-${i}.png`);
  }
  const calls = [], scales = []; sandbox.calls = calls; sandbox.scales = scales;
  run(`hinataIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    hinataWalkRightFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => calls.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'hinata', {time:i * HINATA_WALK_FRAME_MS, moving:true, facing:1, scale:10});
    drawPixelSprite(recorder, 'hinata', {time:4 * HINATA_IDLE_FRAME_MS, moving:true, facing:-1, scale:10});
    drawPixelSprite(recorder, 'hinata', {time:0, moving:false, facing:1, scale:10});
    hinataWalkRightFrames[0].complete = false;
    drawPixelSprite(recorder, 'hinata', {time:0, moving:true, facing:1, scale:10});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(calls[i][0].src, `assets/frames/hinata/walk-right-${i % 9}.png`);
    assert.deepEqual(Array.from(calls[i].slice(1,5)), [51, 5, 152, 248]);
    assert.deepEqual(Array.from(calls[i].slice(1)), Array.from(calls[0].slice(1)));
    assert.ok(Math.abs(calls[i][6] + calls[i][8] - 40) < 1e-9);
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
  assert.equal(calls[10][0].src, 'assets/frames/hinata/idle-4.png');
  assert.deepEqual(Array.from(scales[10]), [1, 1]);
  assert.equal(calls[11][0].src, 'assets/frames/hinata/idle-0.png');
  assert.equal(calls[12][0].src, 'assets/frames/hinata/idle-0.png');
  assert.deepEqual(Array.from(calls[11].slice(1)), Array.from(calls[0].slice(1)));
});

test('Hinata uses the new supplied left-walk PNGs in order without mirroring', () => {
  const {run, sandbox} = loadApp();
  assert.equal(run('HINATA_LEFT_WALK_FRAME_MS'), 110);
  const hashes = [
    '06ea03bf1b8bb6a8528e3522cf4bfd6c49a72e35eefe05a79e571b0155428d16',
    'f31310868f8c2b2e057c2c3515dadc96bbac5955313587377b28d4f2c65a4e64',
    'd12fe5968a3d6f4a461de0fb38f1b00939cf3b4585eae0763d2fd0935131f41d',
    '8a3f7b2d1c092195102af4e088e612df67385469c4e22134607bf03ff9f21b87',
    '1f8b8f9b7238b43dd79195afecf8eb0667ac9dd0b9fa44af3e598c32fae200a7',
    '2c405d307c4e84f80104b4d9100d8967bc73ba78d0e839b202fd9f22edcbdfea',
    'a64d4aefc98f62a3f2c7eacb31365151c8e64c03ac7bbe178a17cbb9df033cac',
    '71c39531805820014323f01c622db0ea02290d23ba2d9391df7ab35d4f9b8857',
    '5e289d5b5bcaa942e8c6efdb053b8fc2b70ac668d3d790b07535a4006c01b15e',
  ];
  for (let i = 0; i < 9; i++) {
    const png = fs.readFileSync(`assets/frames/hinata/walk-left-png-${i}.png`);
    assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'), hashes[i]);
    assert.equal(png.readUInt32BE(16), 256); assert.equal(png.readUInt32BE(20), 256); assert.equal(png[25], 6);
    assert.equal(run(`hinataWalkLeftFrames[${i}].src`), `assets/frames/hinata/walk-left-png-${i}.png`);
  }
  const calls = [], scales = []; sandbox.calls = calls; sandbox.scales = scales;
  run(`hinataIdleFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    hinataWalkLeftFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    hinataWalkRightFrames.forEach(image => { image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256; });
    const recorder = {save() {}, restore() {}, scale: (...args) => scales.push(args), drawImage: (...args) => calls.push(args)};
    for (let i = 0; i < 10; i++) drawPixelSprite(recorder, 'hinata', {time:i * HINATA_LEFT_WALK_FRAME_MS, moving:true, facing:-1, scale:10});
    drawPixelSprite(recorder, 'hinata', {time:4 * HINATA_WALK_FRAME_MS, moving:true, facing:1, scale:10});
    drawPixelSprite(recorder, 'hinata', {time:0, moving:false, facing:-1, scale:10});
    hinataWalkLeftFrames[0].complete = false;
    drawPixelSprite(recorder, 'hinata', {time:0, moving:true, facing:-1, scale:10});
    hinataWalkLeftFrames[0].complete = true;
    for (const time of [0, 109, 110, 989, 990]) drawPixelSprite(recorder, 'hinata', {time, moving:true, facing:-1, scale:10});`);
  for (let i = 0; i < 10; i++) {
    assert.equal(calls[i][0].src, `assets/frames/hinata/walk-left-png-${i % 9}.png`);
    assert.deepEqual(Array.from(calls[i].slice(1,5)), [51, 5, 152, 248]);
    assert.deepEqual(Array.from(calls[i].slice(1)), Array.from(calls[0].slice(1)));
    assert.ok(Math.abs(calls[i][6] + calls[i][8] - 40) < 1e-9);
    assert.deepEqual(Array.from(scales[i]), [1, 1]);
  }
  assert.equal(calls[10][0].src, 'assets/frames/hinata/walk-right-4.png');
  assert.equal(calls[11][0].src, 'assets/frames/hinata/idle-0.png');
  assert.equal(calls[12][0].src, 'assets/frames/hinata/idle-0.png');
  for (const i of [10, 11, 12]) assert.deepEqual(Array.from(scales[i]), [1, 1]);
  assert.deepEqual(Array.from(calls[10].slice(1)), Array.from(calls[0].slice(1)));
  assert.deepEqual(Array.from(calls[11].slice(1)), Array.from(calls[0].slice(1)));
  assert.deepEqual(calls.slice(13).map(call => call[0].src), [0,0,1,8,0].map(i => `assets/frames/hinata/walk-left-png-${i}.png`));
});

test('Hinata begins each left walk at frame zero and advances through all nine frames in order', () => {
  const {run, sandbox} = loadApp(); const calls = []; sandbox.calls = calls;
  run(`drawPixelSprite = (_ctx, skin, options) => calls.push({skin, ...options});
    const hinata = new Character('h', 'HINATA', 'hinata', 200, 100);
    hinata.facing = -1; hinata.tx = 0;
    for (let i = 0; i <= 9; i++) hinata.draw(ctx, 123456 + i * HINATA_LEFT_WALK_FRAME_MS);
    hinata.tx = hinata.x; hinata.draw(ctx, 124500);
    hinata.tx = hinata.x + 40; hinata.facing = 1; hinata.draw(ctx, 124510);
    hinata.tx = 0; hinata.facing = -1; hinata.draw(ctx, 124520);
    hinata.draw(ctx, 124630);`);
  assert.deepEqual(calls.slice(0,10).map(call => Math.floor(call.time / 110) % 9), [0,1,2,3,4,5,6,7,8,0]);
  assert.equal(calls[0].moving, true); assert.equal(calls[10].moving, false);
  assert.equal(calls[11].time, 124510); // Right-walk clock remains unchanged.
  assert.equal(calls[12].time, 0); assert.equal(calls[13].time, 110);
  assert.equal(calls[12].idleTime - 124520, calls[0].idleTime - 123456);
});

test('Hinata follows the left cycle during real movement and returns to idle on a short walk', () => {
  const {run, sandbox} = loadApp(); const calls = []; sandbox.calls = calls;
  run(`drawPixelSprite = (_ctx, _skin, options) => calls.push(options);
    const hinata = new Character('h', 'HINATA', 'hinata', 500, 100);
    hinata.tx = 0;
    for (let i = 0; i < 70; i++) { hinata.update(); hinata.draw(ctx, 27000 + i * 16); }
    hinata.tx = hinata.x + 30; hinata.update(); hinata.draw(ctx, 28120);
    hinata.tx = hinata.x - 5;
    for (let i = 0; i < 5; i++) { hinata.update(); hinata.draw(ctx, 28136 + i * 16); }`);
  const frames = calls.slice(0,70).map(call => Math.floor(call.time / 110) % 9)
    .filter((frame, i, all) => i === 0 || frame !== all[i - 1]);
  assert.deepEqual(frames, [0,1,2,3,4,5,6,7,8,0,1]);
  assert.equal(calls[70].facing, 1);
  assert.equal(calls[71].facing, -1); assert.equal(calls[71].time, 0);
  assert.equal(calls.at(-1).moving, false);
});

test('Hinata does not skip left-walk frames when rendering stalls', () => {
  const {run, sandbox} = loadApp(); const calls = []; sandbox.calls = calls;
  run(`drawPixelSprite = (_ctx, _skin, options) => calls.push(options);
    const hinata = new Character('h', 'HINATA', 'hinata', 200, 100);
    hinata.facing = -1; hinata.tx = 0;
    for (const time of [1000, 1070, 2070, 2080, 2190]) hinata.draw(ctx, time);
    hinata.tx = hinata.x; hinata.draw(ctx, 2200);
    hinata.tx = 0; hinata.draw(ctx, 5000);`);
  assert.deepEqual(calls.slice(0,5).map(call => Math.floor(call.time / 110) % 9), [0,0,1,1,2]);
  assert.equal(calls[5].moving, false);
  assert.equal(calls[6].time, 0);
});

test('each player has a separate local idle phase for every avatar without changing walking timing', () => {
  const {run, sandbox} = loadApp(); const draws = []; sandbox.draws = draws;
  run(`nextIdlePhase = 0;
    [boyIdleFrames, girlIdleFrames, mintwaveIdleFrames, starwaveIdleFrames, narutoIdleFrames, hinataIdleFrames, neonwaveIdleFrames, emberwaveIdleFrames,
      boyWalkFrames].forEach(frames => frames.forEach(image => {
      image.complete = true; image.naturalWidth = 256; image.naturalHeight = 256;
    }));
    ctx.drawImage = (image) => draws.push(image.src);
    canvas.width = 900; canvas.height = 560;
    const pairs = SKINS.map(skin => [new Character('a', 'A', skin, 100, 100), new Character('b', 'B', skin, 200, 100)]);
    pairs.forEach(([a, b]) => { a.draw(ctx, 0); b.draw(ctx, 0); a.draw(ctx, 150); b.draw(ctx, 150); });
    const [a, b] = pairs[0]; a.tx = a.x + 20; b.tx = b.x + 20; a.draw(ctx, 440); b.draw(ctx, 440);`);
  for (let i = 0; i < 8; i++) {
    const [a, b, nextA, nextB] = draws.slice(i * 4, i * 4 + 4);
    assert.notEqual(a, b, `same idle frame for ${i}`);
    const number = src => Number(src.match(/idle-(\d+)\.png$/)[1]);
    assert.equal(number(nextA), (number(a) + 1) % 9);
    assert.equal(number(nextB), (number(b) + 1) % 9);
  }
  assert.match(draws[32], /walk-4\.png$/);
  assert.equal(draws[32], draws[33]); // Movement timing is unchanged.
  assert.notEqual(run('pairs[0][0].idlePhase'), run('pairs[0][1].idlePhase'));
});

test('player idle phases are local and excluded from the room snapshot', () => {
  const {run, sandbox} = loadApp(); const messages = []; sandbox.messages = messages;
  run(`isHost = true; roomMode = 'group'; myId = 'host'; canvas.width = 400; canvas.height = 220;
    localPlayer = new Character('host', 'HOST', 'naruto', 200, 100);
    handleHostData({peer:'h', open:true, send() {}}, {type:'join', name:'H', skin:'hinata', x:0.5});
    handleHostData({peer:'late', open:true, send:m=>messages.push(m)}, {type:'join', name:'LATE', skin:'boy', x:0.5});`);
  assert.ok(messages[0].players.length >= 2);
  assert.ok(messages[0].players.every(player => !('idlePhase' in player)));
});

test('music actions are accepted only from joined connections and welcome includes the queue', () => {
  const {run, sandbox} = loadApp(); const accepted = [], replies = []; sandbox.accepted = accepted; sandbox.replies = replies;
  sandbox.window.LofiMusic = {snapshot: () => ({queue: [{key:'track-1',id:'dQw4w9WgXcQ'}]}), handleRequest: action => {accepted.push(action); return true;}};
  run(`isHost = true; roomMode = 'group'; myId = 'host'; canvas.width = 400; canvas.height = 220;
    localPlayer = new Character('host', 'HOST', 'boy', 200, 100);
    const alice = {peer:'alice', open:true, send:m=>replies.push(m)};
    handleHostData({peer:'outsider'}, {type:'music_action', action:{kind:'clear'}});
    handleHostData(alice, {type:'join', name:'ALICE', skin:'girl', x:0.5});
    handleHostData({peer:'alice'}, {type:'music_action', action:{kind:'clear'}});
    handleHostData(alice, {type:'music_action', action:{kind:'add', ids:['dQw4w9WgXcQ']}});`);
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0].kind, 'add');
  assert.equal(replies[0].music.queue[0].id, 'dQw4w9WgXcQ');
  assert.equal(replies.at(-1).type, 'music_result');
  assert.equal(replies.at(-1).ok, true);
});

test('guest receives music only from its host connection after welcome', async () => {
  const {sandbox, element} = loadApp(); const handlers = {}, peerHandlers = {}, received = [], results = [];
  sandbox.window.LofiMusic = {reset() {}, receive: value => received.push(value), onResult: value => results.push(value)};
  const conn = {open: true, on: (type, fn) => {handlers[type] = fn;}, send() {}};
  sandbox.Peer = class {on(type, fn) {peerHandlers[type] = fn;} connect() {return conn;} destroy() {}};
  element('joinCodeInput').value = 'AB12'; await element('joinBtn').onclick(); peerHandlers.open('guest'); handlers.open();
  handlers.data({type:'music_state', music:{revision:1}}); assert.equal(received.length,0);
  handlers.data({type:'welcome', mode:'1on1', environment:'night', music:{revision:2}, players:[{id:'host', name:'HOST', skin:'boy', x:0.5}]});
  handlers.data({type:'music_state', music:{revision:3}}); handlers.data({type:'music_result', kind:'add', ok:true});
  assert.equal(received.length,2); assert.equal(received[0].revision,2); assert.equal(received[1].revision,3); assert.equal(results.length,1);
});

test('turning the mic off releases capture and can restore it to an existing call', async () => {
  const {run, sandbox, element} = loadApp();
  const tracks = [], session = {type:'auto'}, requests = [];
  sandbox.navigator.audioSession = session;
  sandbox.navigator.mediaDevices = {getUserMedia: async options => {
    requests.push({options, session:session.type});
    const track = {kind:'audio', stopped:false, stop(){this.stopped=true;}};
    tracks.push(track);
    return {getTracks:() => [track], getAudioTracks:() => [track]};
  }};
  const sender = {track:{kind:'audio'}, replacements:[], async replaceTrack(track) {this.replacements.push(track); this.track=track;}};
  sandbox.sender = sender;
  sandbox.window.LofiMusic = {isListening: () => true};
  run(`myId = 'me'; remotePlayers.other = {}; activePeer = {call(){ throw Error('unexpected new call'); }};
    activeMediaCalls.other = {peerConnection: {getSenders: () => [sender], getTransceivers: () => [{sender, receiver:{track:{kind:'audio'}}}]}};`);
  await element('micBtn').onclick();
  assert.equal(requests[0].session, 'play-and-record');
  assert.equal(sender.track, tracks[0]);
  assert.equal(element('micBtn').textContent, 'MIC ON');
  await element('micBtn').onclick();
  assert.equal(tracks[0].stopped, true);
  assert.equal(run('localStream'), null);
  assert.equal(sender.track, null);
  assert.equal(session.type, 'playback');
  assert.equal(element('micBtn').textContent, 'MIC OFF');
  await element('micBtn').onclick();
  assert.equal(sender.track, tracks[1]);
  assert.equal(session.type, 'play-and-record');
  assert.equal(requests.length, 2);
});

test('a microphone permission granted after leaving does not keep the microphone open', async () => {
  const {run, sandbox, element} = loadApp();
  let grant; const track = {kind:'audio', stopped:false, stop(){this.stopped=true;}};
  sandbox.navigator.mediaDevices = {getUserMedia: () => new Promise(resolve => { grant = resolve; })};
  const pending = element('micBtn').onclick();
  run('micGeneration++');
  grant({getTracks:() => [track], getAudioTracks:() => [track]});
  await pending;
  assert.equal(track.stopped,true);
  assert.equal(run('localStream'),null);
});

test('mic pauses local music before permission and resumes after stopping capture', async () => {
  const {run, sandbox, element} = loadApp();
  const events=[]; let grant;
  sandbox.window.LofiMusic={setMicActive: active => events.push(`music:${active}`),isListening:()=>true};
  sandbox.navigator.mediaDevices={getUserMedia:()=>{events.push('request'); return new Promise(resolve=>{grant=resolve;});}};
  const track={kind:'audio',stop(){events.push('stop');}};
  const pending=element('micBtn').onclick();
  assert.deepEqual(events,['music:true','request']);
  grant({getTracks:()=>[track],getAudioTracks:()=>[track]}); await pending;
  assert.equal(run('!!localStream'),true);
  await element('micBtn').onclick();
  assert.deepEqual(events,['music:true','request','stop','music:false']);
});

test('denied microphone permission restores local music state', async () => {
  const {sandbox, element} = loadApp(); const events=[];
  sandbox.alert=() => {}; sandbox.window.LofiMusic={setMicActive: active=>events.push(active),isListening:()=>true};
  sandbox.navigator.mediaDevices={getUserMedia:async()=>{throw new Error('denied');}};
  await element('micBtn').onclick();
  assert.deepEqual(events,[true,false]);
});
