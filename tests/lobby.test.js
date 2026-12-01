const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadApp() {
  const elements = new Map();
  const ctx = new Proxy({}, { get: (_, key) => key === 'measureText' ? () => ({ width: 20 }) : () => {} });
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      id, style: {}, value: '', textContent: '', dataset: {}, clientWidth: 400, clientHeight: 500,
      classList: { add() {}, remove() {}, toggle() {} },
      addEventListener(type, fn) { this['on' + type] = fn; },
      getContext: () => ctx, appendChild() {}, remove() {},
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
    });
    return elements.get(id);
  }
  const document = { getElementById: element, querySelectorAll: () => [], createElement: () => element('created'), styleSheets: [] };
  const window = { location: { search: '', pathname: '/', origin: 'https://example.test' }, history: { replaceState() {} }, addEventListener() {}, innerWidth: 400 };
  const sandbox = { document, window, navigator: {}, URLSearchParams, Image: class { constructor() { this.complete = false; this.naturalWidth = 0; this.naturalHeight = 0; } }, ResizeObserver: class { observe() {} }, requestAnimationFrame() {}, setTimeout() {}, console, Math };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('app.js', 'utf8'), sandbox);
  return { sandbox, element, run: code => vm.runInContext(code, sandbox) };
}

test('host can change the world and broadcasts it; a guest cannot', () => {
  const { sandbox, element, run } = loadApp();
  run('isHost = true; localPlayer = new Character("host", "HOST", "boy", 100, 100)');
  const messages = [];
  sandbox.messages = messages;
  run('hostConns.guest = { open: true, send: m => messages.push(m) }');
  element('environmentSelect').value = 'snow';
  element('environmentSelect').onchange();
  assert.equal(run('environment'), 'snow');
  assert.equal(messages[0].type, 'environment');
  assert.equal(messages[0].environment, 'snow');
  assert.equal(element('environmentName').textContent, 'SNOW DAY');
  run('isHost = false');
  element('environmentSelect').value = 'garden';
  element('environmentSelect').onchange();
  assert.equal(run('environment'), 'snow');
  assert.equal(messages.length, 1);
  run('setEnvironment("not-a-world")');
  assert.equal(run('environment'), 'snow');
});

test('welcome contains current world and 1v1 capacity is enforced at join', () => {
  const { sandbox, run } = loadApp();
  run('isHost = true; roomMode = "1on1"; myId = "host"; localPlayer = new Character("host", "HOST", "boy", 100, 100); setEnvironment("garden")');
  const first = [], second = [];
  sandbox.first = first; sandbox.second = second;
  run('handleHostData({peer:"one", open:true, send:m=>first.push(m)}, {type:"join", name:"ONE", skin:"scarf", x:20, y:20})');
  assert.equal(first[0].type, 'welcome');
  assert.equal(first[0].environment, 'garden');
  run('handleHostData({peer:"two", open:true, send:m=>second.push(m)}, {type:"join", name:"TWO", skin:"cat", x:20, y:20})');
  assert.equal(second[0].type, 'room_full');
  assert.equal(run('Object.keys(remotePlayers).length'), 1);
  run('handleHostData({peer:"one"}, {type:"environment", environment:"snow"})');
  assert.equal(run('environment'), 'garden');
});

test('all environments and character skins render without errors', () => {
  const { run } = loadApp();
  run('ENVIRONMENTS.forEach(world => drawEnvironment(ctx, 320, 600, world)); SKINS.forEach(skin => drawPixelSprite(ctx, skin))');
});


test('generated worlds are loaded locally and drawn when ready', () => {
  const { run } = loadApp();
  assert.equal(run('worldImages.meadow.src'), 'assets/meadow-world.png?v=fountain1');
  assert.equal(run('worldImages.garden.src'), 'assets/garden-world.png?v=fountain1');
  assert.equal(run('worldImages.snow.src'), 'assets/snow-world.png?v=fountain1');
  // Exercise both the nine-slice image path and its procedural loading fallback.
  run('Object.values(worldImages).forEach(image => { image.complete = true; image.naturalWidth = 1024; image.naturalHeight = 1024; }); ENVIRONMENTS.forEach(world => drawEnvironment(ctx, 320, 600, world))');
});

test('character frames fit their grid and all poses render', () => {
  const { run } = loadApp();
  assert.equal(run('CHARACTER_FRAME.length'), 20);
  assert.equal(run('CHARACTER_FRAME.every(row => row.length === 16)'), true);
  run('SKINS.forEach(skin => ["idle", "walk", "sit", "wave"].forEach(pose => ["normal", "blink", "mad", "happy", "sleep"].forEach(expression => drawPixelSprite(ctx, skin, { pose, expression }))))');
});


test('fountain water animates at the artwork position on different viewport shapes', () => {
  const { sandbox, run } = loadApp();
  const frames = [];
  sandbox.frames = frames;
  run(`
    const recorder = { fillStyle: '', fillRect: (...args) => frames.push(args) };
    drawFountainWater(recorder, 320, 600, 'meadow', 0);
    drawFountainWater(recorder, 320, 600, 'meadow', 240);
  `);
  assert.notDeepEqual(frames.slice(0, 4), frames.slice(4, 8));
  const portrait = run('fountainPosition(320, 600, "meadow")');
  const landscape = run('fountainPosition(600, 320, "meadow")');
  assert.ok(portrait.x > 250 && portrait.y > 540);
  assert.ok(landscape.x > 540 && landscape.y > 250);
});


test('generated character assets are used for every skin and can render', () => {
  const { run, sandbox } = loadApp();
  const skins = Array.from(run('SKINS'));
  for (const skin of skins) {
    assert.equal(fs.existsSync(`assets/characters/${skin}.png`), true, skin);
    assert.equal(run(`characterImages["${skin}"].src`), `assets/characters/${skin}.png`);
  }
  assert.equal(fs.existsSync('assets/emotes/sit.png'), true);
  const calls = [];
  sandbox.calls = calls;
  run(`
    Object.values(characterImages).forEach(image => { image.complete = true; image.naturalWidth = 64; image.naturalHeight = 96; });
    const recorder = { save() {}, restore() {}, scale() {}, translate() {}, rotate() {}, drawImage: (...args) => calls.push(args) };
    SKINS.forEach(skin => ['idle', 'walk', 'sit', 'wave'].forEach(pose => drawPixelSprite(recorder, skin, { pose })));
  `);
  assert.equal(calls.length, skins.length * 4);
});


test('generated emote images exist and are rendered for every emote', () => {
  const { run, sandbox } = loadApp();
  const names = Array.from(run('EMOTES'));
  for (const name of names) {
    assert.equal(fs.existsSync(`assets/emotes/${name}.png`), true, name);
    assert.equal(run(`emoteImages["${name}"].src`), `assets/emotes/${name}.png`);
    assert.match(fs.readFileSync('index.html', 'utf8'), new RegExp(`data-emote="${name}"[^>]*><img src="assets/emotes/${name}\\.png"`));
  }
  const calls = [];
  sandbox.calls = calls;
  run(`
    Object.values(emoteImages).forEach(image => { image.complete = true; image.naturalWidth = 48; image.naturalHeight = 48; });
    const emoteRecorder = { save() {}, restore() {}, drawImage: (...args) => calls.push(args) };
    EMOTES.forEach(name => { const character = new Character('p', 'PLAYER', 'boy', 0, 0); character.emote = name; character.drawEmoteParticle(emoteRecorder); });
  `);
  assert.equal(calls.length, names.length);
});
