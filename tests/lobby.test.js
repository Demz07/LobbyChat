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
  const sandbox = { document, window, navigator: {}, URLSearchParams, ResizeObserver: class { observe() {} }, requestAnimationFrame() {}, setTimeout() {}, console, Math };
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
