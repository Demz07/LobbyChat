const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup({host = true, playerAPI = true} = {}) {
  let now = 10000, nextTimer = 1;
  const timers = new Map(), intervals = [], elements = new Map(), broadcasts = [], outgoing = [], players = [];
  function element(id = '') {
    if (id && elements.has(id)) return elements.get(id);
    const classes = new Set();
    const el = {id, hidden: id === 'musicPanel', value: id === 'musicVolume' ? '70' : '', textContent: '', children: [],
      classList: {add: name => classes.add(name), remove: name => classes.delete(name), toggle(name) { if (classes.has(name)) {classes.delete(name); return false;} classes.add(name); return true; }},
      setAttribute(name, value) {this[name] = value;},
      append(...items) {this.children.push(...items);}, appendChild(item) {this.children.push(item); return item;},
      replaceChildren(...items) {this.children = items;},
    };
    if (id) elements.set(id, el);
    return el;
  }
  class FakePlayer {
    constructor(id, options) {
      this.id = id; this.options = options; this.events = options.events; this.video = ''; this.state = -1; this.time = 0;
      this.duration = 120; this.playlist = []; this.calls = []; players.push(this);
      queueMicrotask(() => this.events.onReady({target:this}));
    }
    setVolume(v) {this.volume=v; this.calls.push(['volume',v]);}
    stopVideo() {this.state=-1; this.calls.push(['stop']);}
    pauseVideo() {this.state=2; this.calls.push(['pause']);}
    playVideo() {this.state=1; this.calls.push(['play']);}
    seekTo(time) {this.time=time; this.calls.push(['seek',time]);}
    getCurrentTime() {return this.time;}
    getPlayerState() {return this.state;}
    getDuration() {return this.duration;}
    getVideoData() {return {video_id:this.video, title:`Title ${this.video}`};}
    loadVideoById({videoId,startSeconds}) {this.video=videoId; this.time=startSeconds; this.state=1; this.calls.push(['load',videoId,startSeconds]);}
    cueVideoById({videoId,startSeconds}) {this.video=videoId; this.time=startSeconds; this.state=5; this.calls.push(['cue',videoId,startSeconds]);}
    cuePlaylist(data) {this.calls.push(['playlist',data]); queueMicrotask(() => this.events.onStateChange({target:this,data:5}));}
    getPlaylist() {return this.playlist;}
  }
  const document = {getElementById:element, createElement: () => element(), head: element(), activeElement:null};
  const window = {location:{origin:'https://example.test'}};
  if (playerAPI) window.YT = {Player:FakePlayer};
  const sandbox = {document, window, URL, Math, Date:class extends Date {static now(){return now;}},
    isHost:host, localPlayer:{id:host?'host':'guest'}, guestConn:{open:true,send:m=>outgoing.push(m)},
    broadcastToGuests:m=>broadcasts.push(m),
    setTimeout:fn=>{const id=nextTimer++; timers.set(id,fn); return id;}, clearTimeout:id=>timers.delete(id),
    setInterval:fn=>{intervals.push(fn); return intervals.length;}, console};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('music.js','utf8'), sandbox);
  return {sandbox, element, players, broadcasts, outgoing, music:window.LofiMusic,
    tick:ms=>{now += ms; intervals.forEach(fn=>fn());}, run:code=>vm.runInContext(code,sandbox)};
}
const flush = () => new Promise(resolve => setImmediate(resolve));
const plain = value => JSON.parse(JSON.stringify(value));

test('validates YouTube video and playlist links without accepting lookalike domains', () => {
  const {music} = setup();
  for (const url of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?t=4', 'https://music.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ']) {
    assert.deepEqual(plain(music.parseLink(url)), {type:'video',id:'dQw4w9WgXcQ'});
  }
  assert.deepEqual(plain(music.parseLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123456789abc')), {type:'playlist',id:'PL123456789abc'});
  for (const url of ['https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ', 'https://user@youtube.com/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', 'https://youtube.com/watch?v=bad', 'https://youtube.com/playlist?list=bad', 'https://evil.test/youtu.be/dQw4w9WgXcQ']) assert.equal(music.parseLink(url), null);
});

test('host owns the temporary queue, validates actions, and supports transport and modes', () => {
  const {music, broadcasts, tick} = setup();
  assert.equal(music.handleRequest({kind:'add', ids:['dQw4w9WgXcQ','M7lc1UVf-VE']}), true);
  let snap = music.snapshot();
  assert.deepEqual(plain(snap.queue), [{key:'track-1',id:'dQw4w9WgXcQ'}, {key:'track-2',id:'M7lc1UVf-VE'}]);
  assert.equal(snap.current,'track-1'); assert.equal(snap.playing,false);
  assert.equal(music.handleRequest({kind:'add',ids:['bad']}),false);
  assert.equal(music.handleRequest({kind:'seek',position:NaN}),false);
  assert.equal(music.handleRequest({kind:'shuffle',value:'true'}),false);
  assert.equal(music.handleRequest({kind:'duration',key:'track-2',duration:20}),false);
  assert.equal(music.handleRequest({kind:'duration',key:'track-1',duration:10}),true);
  music.handleRequest({kind:'play'}); tick(4000);
  assert.equal(music.snapshot().position,4);
  music.handleRequest({kind:'pause'}); tick(4000);
  assert.equal(music.snapshot().position,4);
  music.handleRequest({kind:'seek',position:7}); assert.equal(music.snapshot().position,7);
  music.handleRequest({kind:'next'}); assert.equal(music.snapshot().current,'track-2');
  music.handleRequest({kind:'previous'}); assert.equal(music.snapshot().current,'track-1');
  music.handleRequest({kind:'repeat',value:'all'}); music.handleRequest({kind:'previous'}); assert.equal(music.snapshot().current,'track-2');
  music.handleRequest({kind:'shuffle',value:true}); assert.equal(music.snapshot().shuffle,true);
  music.handleRequest({kind:'remove',key:'track-2'}); assert.equal(music.snapshot().current,'track-1');
  music.handleRequest({kind:'clear'}); assert.equal(music.snapshot().queue.length,0); assert.equal(music.snapshot().playing,false);
  assert.ok(broadcasts.some(m=>m.type==='music_state'));
  music.reset(); assert.equal(music.snapshot().queue.length,0);
});

test('host advances tracks at their duration and repeat one restarts the current track', () => {
  const {music, tick} = setup();
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ','M7lc1UVf-VE']});
  music.handleRequest({kind:'duration',key:'track-1',duration:5});
  music.handleRequest({kind:'play'}); tick(5000);
  assert.equal(music.snapshot().current,'track-2'); assert.equal(music.snapshot().playing,true);
  music.handleRequest({kind:'duration',key:'track-2',duration:5});
  music.handleRequest({kind:'repeat',value:'one'}); tick(5000);
  assert.equal(music.snapshot().current,'track-2'); assert.equal(music.snapshot().position,0); assert.equal(music.snapshot().duration,0);
  music.handleRequest({kind:'repeat',value:'off'}); music.handleRequest({kind:'duration',key:'track-2',duration:5}); tick(5000);
  assert.equal(music.snapshot().playing,false);
});

test('guests receive validated, timestamped snapshots and send actions to the host', () => {
  const host = setup(), guest = setup({host:false});
  host.music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ']}); host.music.handleRequest({kind:'duration',key:'track-1',duration:100}); host.music.handleRequest({kind:'play'}); host.tick(6000);
  assert.equal(guest.music.receive(plain(host.music.snapshot())),true);
  assert.equal(guest.music.snapshot().position,6);
  guest.tick(3000); assert.equal(guest.music.snapshot().position,9);
  guest.element('musicNext').onclick(); assert.equal(guest.outgoing.at(-1).type,'music_action'); assert.equal(guest.outgoing.at(-1).action.kind,'next');
  const snapshot = plain(host.music.snapshot()); snapshot.revision = -1;
  assert.equal(guest.music.receive(snapshot),false);
  snapshot.revision = 100; snapshot.queue[0].id = '<script>';
  assert.equal(guest.music.receive(snapshot),false);
  guest.music.onResult({kind:'add',ok:false}); assert.match(guest.element('musicStatus').textContent,/Could not add/);
});

test('playlist import cues the visible player, queues returned videos, and restores room playback', async () => {
  const {music, element, players} = setup();
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ']});
  music.handleRequest({kind:'play'});
  element('musicToggle').onclick(); await flush();
  const player = players[0]; assert.ok(player);
  element('musicListen').onclick();
  assert.ok(player.calls.some(c=>c[0]==='play' || c[0]==='load'));
  player.playlist=['M7lc1UVf-VE','jNQXAC9IVRw'];
  element('musicLink').value='https://www.youtube.com/playlist?list=PL123456789abc';
  element('musicAddForm').onsubmit({preventDefault(){}}); await flush(); await flush();
  assert.ok(player.calls.some(c=>c[0]==='playlist' && c[1].list==='PL123456789abc'));
  assert.deepEqual(plain(music.snapshot().queue.map(item=>item.id)),['dQw4w9WgXcQ','M7lc1UVf-VE','jNQXAC9IVRw']);
  assert.equal(music.snapshot().playing,true);
  assert.ok(player.calls.some(c=>c[0]==='load' && c[1]==='dQw4w9WgXcQ'));
  assert.equal(player.state, 1);
  element('musicClose').onclick();
  assert.equal(element('musicPanel').hidden,true);
  assert.equal(player.state,2); assert.equal(music.snapshot().playing,true);
});

test('autoplay denial is surfaced and does not pause the room', async () => {
  const {music, element, players} = setup();
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ']}); music.handleRequest({kind:'play'});
  element('musicToggle').onclick(); await flush(); element('musicListen').onclick();
  players[0].events.onAutoplayBlocked();
  assert.match(element('musicStatus').textContent,/Autoplay was blocked/);
  assert.equal(music.snapshot().playing,true);
});

test('shuffle plays each queued track once, respects history and stops without repeat', () => {
  const {music} = setup();
  music.handleRequest({kind:'add', ids:['dQw4w9WgXcQ','M7lc1UVf-VE','jNQXAC9IVRw','kJQP7kiw5Fk']});
  music.handleRequest({kind:'shuffle', value:true}); music.handleRequest({kind:'play'});
  const seen = new Set([music.snapshot().current]);
  for (let i = 0; i < 3; i++) { music.handleRequest({kind:'next'}); seen.add(music.snapshot().current); }
  assert.equal(seen.size, 4);
  const last = music.snapshot().current;
  music.handleRequest({kind:'previous'}); const previous = music.snapshot().current;
  assert.notEqual(previous, last);
  music.handleRequest({kind:'next'}); assert.equal(music.snapshot().current, last);
  music.handleRequest({kind:'next'}); assert.equal(music.snapshot().playing,false);
  music.handleRequest({kind:'repeat',value:'all'}); music.handleRequest({kind:'play'}); music.handleRequest({kind:'next'});
  assert.notEqual(music.snapshot().current,last);
});

test('queue has a bounded size, preserves duplicate videos, and clears on reset', () => {
  const {music} = setup();
  assert.equal(music.handleRequest({kind:'add',ids:Array(201).fill('dQw4w9WgXcQ')}),false);
  assert.equal(music.handleRequest({kind:'add',ids:Array(200).fill('dQw4w9WgXcQ')}),true);
  const snap = music.snapshot(); assert.equal(snap.queue.length,200);
  assert.equal(new Set(snap.queue.map(item=>item.key)).size,200);
  assert.equal(music.handleRequest({kind:'add',ids:['M7lc1UVf-VE']}),false);
  music.reset(); assert.equal(music.snapshot().queue.length,0);
  assert.equal(music.handleRequest({kind:'add',ids:['M7lc1UVf-VE']}),true);
  assert.equal(music.snapshot().queue[0].key,'track-1');
});

test('unavailable playlist reports an error and does not alter the room queue', async () => {
  const {music, element, players} = setup();
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ']});
  element('musicToggle').onclick(); await flush();
  element('musicLink').value='https://youtube.com/playlist?list=PL123456789abc';
  element('musicAddForm').onsubmit({preventDefault(){}}); await flush();
  players[0].events.onError({data:100});
  assert.match(element('musicStatus').textContent,/private or unavailable/);
  assert.equal(music.snapshot().queue.length,1);
});

test('guests are prompted to listen directly, can minimize while listening, and closing stops only local audio', async () => {
  const host = setup(), guest = setup({host:false});
  host.music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ']});
  host.music.handleRequest({kind:'play'});
  guest.music.receive(plain(host.music.snapshot()));
  assert.equal(guest.element('musicToggle').textContent, '♪ LISTEN');
  assert.match(guest.element('musicStatus').textContent, /directly from YouTube/);
  guest.element('musicToggle').onclick(); await flush();
  guest.element('musicListen').onclick();
  assert.equal(guest.music.isListening(), true);
  assert.equal(guest.element('musicToggle').textContent, '♪ MUSIC');
  assert.equal(guest.players[0].state,1);
  guest.element('musicCompact').onclick();
  assert.equal(guest.element('musicPanel').hidden,false);
  assert.equal(guest.players[0].state,1);
  guest.element('musicClose').onclick();
  assert.equal(guest.element('musicPanel').hidden,true);
  assert.equal(guest.music.isListening(), false);
  assert.equal(guest.players[0].state,2);
  assert.equal(guest.music.snapshot().playing,true);
  assert.equal(guest.element('musicToggle').textContent, '♪ LISTEN');
});
