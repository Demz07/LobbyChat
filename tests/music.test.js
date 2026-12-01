const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup({host = true, playerAPI = true, mobile = false} = {}) {
  let now = 10000, nextTimer = 1;
  const timers = new Map(), intervals = [], elements = new Map(), broadcasts = [], outgoing = [], players = [];
  function element(id = '') {
    if (id && elements.has(id)) return elements.get(id);
    const classes = new Set();
    const el = {id, style:{}, hidden: id === 'musicPanel' || id === 'musicRestore', value: id === 'musicVolume' ? '70' : '', textContent: '', children: [],
      classList: {add: name => classes.add(name), remove: (...names) => names.forEach(name => classes.delete(name)), contains: name => classes.has(name), toggle(name) { if (classes.has(name)) {classes.delete(name); return false;} classes.add(name); return true; }},
      setAttribute(name, value) {this[name] = value;}, removeAttribute(name) { delete this[name]; },
      addEventListener(type, fn) {this['on' + type] = fn;},
      getBoundingClientRect() { return id === 'musicDragHandle' ? {left:0,top:0,width:300,height:38} : {left:Number.isFinite(parseFloat(this.style.left)) ? parseFloat(this.style.left) : 200,top:Number.isFinite(parseFloat(this.style.top)) ? parseFloat(this.style.top) : 40,width:300,height:250}; },
      setPointerCapture(id) {this.capturedPointer=id;}, hasPointerCapture(id) {return this.capturedPointer===id;}, releasePointerCapture() {this.capturedPointer=null;},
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
    cuePlaylist(data) {this.calls.push(['playlist',data]); if (this.playlistAuto !== false) queueMicrotask(() => this.events.onStateChange({target:this,data:5}));}
    getPlaylist() {return this.playlist;}
  }
  const document = {getElementById:element, createElement: () => element(), head: element(), activeElement:null};
  const window = {location:{origin:'https://example.test'}, innerWidth:800, innerHeight:600, matchMedia:()=>({matches:mobile}), addEventListener(type,fn){this['on'+type]=fn;}};
  if (playerAPI) window.YT = {Player:FakePlayer};
  const sandbox = {document, window, URL, AbortController, Math, Date:class extends Date {static now(){return now;}},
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

test('only queue edits are accepted or transmitted; snapshots contain no local playback state', () => {
  const host = setup(), guest = setup({host:false});
  assert.equal(host.music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ','M7lc1UVf-VE']}),true);
  const snapshot = plain(host.music.snapshot());
  assert.deepEqual(Object.keys(snapshot).sort(), ['queue','revision']);
  assert.equal(guest.music.receive(snapshot),true);
  assert.deepEqual(plain(guest.music.snapshot()),snapshot);
  assert.equal(host.music.handleRequest({kind:'play'}), false);
  assert.equal(host.music.handleRequest({kind:'seek',position:10}),false);
  assert.equal(host.music.handleRequest({kind:'add',ids:['invalid']}),false);
  const old = {...snapshot,revision:-1}; assert.equal(guest.music.receive(old),false);
  const invalid = plain(snapshot); invalid.revision++; invalid.queue[0].id='<script>';
  assert.equal(guest.music.receive(invalid),false);
  guest.element('musicLink').value='https://youtu.be/jNQXAC9IVRw';
  guest.element('musicAddForm').onsubmit({preventDefault(){}});
  assert.equal(guest.outgoing.at(-1).action.kind,'add');
  assert.equal(host.music.handleRequest(guest.outgoing.at(-1).action),true);
  guest.music.receive(plain(host.music.snapshot()));
  assert.equal(guest.music.snapshot().queue.length,3);
  guest.music.onResult({kind:'add',ok:false}); assert.match(guest.element('musicStatus').textContent,/Could not add/);
});

test('keyless search adds named results to the shared queue and validates peer titles', async () => {
  const host = setup(), guest = setup({host:false});
  const urls = [], options = [];
  guest.sandbox.fetch = async (url, opts) => { urls.push(new URL(url)); options.push(opts); return {ok:true, json:async () => ([
    {type:'video',videoId:'dQw4w9WgXcQ',title:'Song & melody',author:'Artist'},
    {type:'video',videoId:'bad',title:'Bad result'}, {type:'playlist',videoId:'M7lc1UVf-VE',title:'Not a video'}
  ])}; };
  guest.element('musicSearch').value='song name';
  guest.element('musicSearchForm').onsubmit({preventDefault(){}}); await flush();
  assert.equal(urls[0].origin,'https://yt.chocolatemoo53.com'); assert.equal(urls[0].pathname,'/api/v1/search');
  assert.equal(urls[0].searchParams.get('type'),'video'); assert.equal(urls[0].searchParams.get('q'),'song name');
  assert.equal(options[0].credentials,'omit'); assert.equal(options[0].referrerPolicy,'no-referrer');
  assert.equal(guest.element('musicSearchResults').children.length,1);
  const result = guest.element('musicSearchResults').children[0];
  assert.equal(result.children[0].textContent,'Song & melody — Artist'); result.children[1].onclick();
  const action = plain(guest.outgoing.at(-1).action);
  assert.deepEqual(action,{kind:'add',ids:['dQw4w9WgXcQ'],titles:['Song & melody']});
  assert.equal(host.music.handleRequest(action),true); assert.equal(guest.music.receive(plain(host.music.snapshot())),true);
  assert.equal(host.element('musicQueue').children[0].children[0].textContent,'1. Song & melody');
  assert.equal(guest.element('musicQueue').children[0].children[0].textContent,'1. Song & melody');
  assert.equal(host.music.handleRequest({kind:'add',ids:['jNQXAC9IVRw'],titles:['x'.repeat(161)]}),false);
  const invalid = plain(host.music.snapshot()); invalid.revision++; invalid.queue[0].title = {};
  assert.equal(guest.music.receive(invalid),false);
});

test('link and playlist titles load when opened without affecting local playback', async () => {
  const {sandbox, music, element, players} = setup();
  const requests=[];
  sandbox.fetch=async url => { const u=new URL(url); requests.push(u); const id=u.pathname.split('/').at(-1); return {ok:true,json:async()=>({videoId:id,title:`Song & ${id}`})}; };
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ','M7lc1UVf-VE','jNQXAC9IVRw']});
  assert.equal(requests.length,0); assert.equal(element('musicQueue').children[1].children[0].textContent,'2. Title unavailable');
  element('musicToggle').onclick(); await flush();
  assert.ok(requests.length>=2); assert.match(requests[0].pathname,/^\/api\/v1\/videos\//);
  assert.equal(element('musicQueue').children[1].children[0].textContent,'2. Song & M7lc1UVf-VE');
  element('musicPlay').onclick(); assert.equal(players[0].video,'dQw4w9WgXcQ'); assert.equal(players[0].state,1);
  assert.equal(music.snapshot().queue.length,3);
});

test('queue title lookups limit concurrency and skip unavailable videos', async () => {
  const {sandbox, music, element} = setup(); element('musicPanel').hidden=false;
  let active=0, max=0; const pending=[];
  sandbox.fetch=url=>{ active++; max=Math.max(max,active); return new Promise(resolve=>pending.push({url,done:response=>{active--;resolve(response);}})); };
  const ids=Array.from({length:6},(_,i)=>String(i).padStart(11,'0'));
  music.handleRequest({kind:'add',ids}); assert.equal(pending.length,2);
  while (pending.length) {
    const current=pending.shift(), id=new URL(current.url).pathname.split('/').at(-1);
    current.done(id===ids[0] ? {ok:false,status:404} : {ok:true,json:async()=>({videoId:id,title:'Named '+id})});
    await flush();
  }
  assert.equal(max,2); assert.equal(element('musicQueue').children[0].children[0].textContent,'1. Title unavailable');
  assert.equal(element('musicQueue').children[1].children[0].textContent,'2. Named 00000000001');
});

test('a later keyless search wins when an earlier response arrives last', async () => {
  const {sandbox, element} = setup(); let finishOld;
  sandbox.fetch=url=>new URL(url).searchParams.get('q')==='old'
    ? new Promise(resolve=>{finishOld=resolve;})
    : Promise.resolve({ok:true,json:async()=>([{type:'video',videoId:'M7lc1UVf-VE',title:'New'}])});
  element('musicSearch').value='old'; element('musicSearchForm').onsubmit({preventDefault(){}});
  element('musicSearch').value='new'; element('musicSearchForm').onsubmit({preventDefault(){}}); await flush();
  finishOld({ok:true,json:async()=>([{type:'video',videoId:'dQw4w9WgXcQ',title:'Old'}])}); await flush();
  assert.equal(element('musicSearchResults').children[0].children[0].textContent,'New');
});

test('service failures give a link fallback and title lookup stops until retried', async () => {
  const {sandbox, element, music} = setup(); let count=0;
  sandbox.fetch=async()=>{count++;return {ok:false,status:503};};
  element('musicSearch').value='track'; element('musicSearchForm').onsubmit({preventDefault(){}}); await flush();
  assert.match(element('musicSearchStatus').textContent,/paste a YouTube link/);
  element('musicPanel').hidden=false;
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ','M7lc1UVf-VE','jNQXAC9IVRw','kJQP7kiw5Fk']}); await flush();
  assert.equal(count,3); assert.match(element('musicTitleStatus').textContent,/unavailable/);
  assert.equal(element('musicQueue').children[0].children[0].textContent,'1. Title unavailable');
  sandbox.fetch=async url=>{const id=new URL(url).pathname.split('/').at(-1);return {ok:true,json:async()=>({videoId:id,title:'Recovered'})};};
  element('musicRefreshTitles').onclick(); await flush();
  assert.equal(element('musicQueue').children[0].children[0].textContent,'1. Recovered');
  let resolve; sandbox.fetch=()=>new Promise(r=>{resolve=r;});
  element('musicSearchForm').onsubmit({preventDefault(){}}); music.reset();
  resolve({ok:true,json:async()=>([{type:'video',videoId:'dQw4w9WgXcQ',title:'Old result'}])});
  await flush(); assert.equal(element('musicSearchResults').children.length,0);
});

test('closing the panel pauses lookups and reset discards stale metadata', async () => {
  const {sandbox, element, music}=setup(); element('musicPanel').hidden=false;
  const pending=[]; sandbox.fetch=url=>new Promise(resolve=>pending.push({url,resolve}));
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ','M7lc1UVf-VE','jNQXAC9IVRw']});
  assert.equal(pending.length,2); element('musicClose').onclick();
  for (const p of pending.slice()) {const id=new URL(p.url).pathname.split('/').at(-1);p.resolve({ok:true,json:async()=>({videoId:id,title:'Named'})});}
  await flush(); assert.equal(pending.length,2);
  element('musicToggle').onclick(); assert.equal(pending.length,3); music.reset();
  pending[2].resolve({ok:true,json:async()=>({videoId:'jNQXAC9IVRw',title:'Stale'})}); await flush();
  assert.equal(music.snapshot().queue.length,0);
});

test('host and guest select, play, seek, pause, shuffle and repeat independently while sharing queue edits', async () => {
  const host=setup(), guest=setup({host:false});
  host.music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ','M7lc1UVf-VE','jNQXAC9IVRw']});
  guest.music.receive(plain(host.music.snapshot()));
  host.element('musicToggle').onclick(); guest.element('musicToggle').onclick(); await flush();
  const hp=host.players[0], gp=guest.players[0];
  host.element('musicPlay').onclick(); guest.element('musicListen').onclick();
  assert.equal(hp.state,1); assert.equal(gp.state,1);
  guest.element('musicNext').onclick();
  assert.equal(gp.video,'M7lc1UVf-VE'); assert.equal(hp.video,'dQw4w9WgXcQ');
  guest.element('musicSeek').value='35'; guest.element('musicSeek').onchange();
  assert.equal(gp.time,35); assert.equal(hp.time,0);
  guest.element('musicShuffle').onclick(); guest.element('musicRepeat').onclick(); guest.element('musicPlay').onclick();
  assert.equal(gp.state,2); assert.equal(hp.state,1);
  assert.equal(guest.element('musicShuffle').textContent,'SHUFFLE ON');
  assert.equal(host.element('musicShuffle').textContent,'SHUFFLE OFF');
  assert.equal(guest.element('musicRepeat').textContent,'REPEAT ALL');
  assert.equal(host.element('musicRepeat').textContent,'REPEAT OFF');
  assert.equal(guest.outgoing.length,0);
  host.music.handleRequest({kind:'add',ids:['kJQP7kiw5Fk']});
  guest.music.receive(plain(host.music.snapshot()));
  assert.equal(gp.video,'M7lc1UVf-VE'); assert.equal(gp.state,2); assert.equal(gp.time,35);
  assert.equal(hp.video,'dQw4w9WgXcQ'); assert.equal(hp.state,1);
  assert.equal(guest.music.snapshot().queue.length,4);
});

test('deleting a currently selected track picks its successor locally; clear stops everyone', async () => {
  const host=setup(), guest=setup({host:false});
  host.music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ','M7lc1UVf-VE','jNQXAC9IVRw']}); guest.music.receive(plain(host.music.snapshot()));
  host.element('musicToggle').onclick(); guest.element('musicToggle').onclick(); await flush();
  host.element('musicPlay').onclick(); guest.element('musicPlay').onclick(); guest.element('musicNext').onclick();
  host.music.handleRequest({kind:'remove',key:'track-2'}); guest.music.receive(plain(host.music.snapshot()));
  assert.equal(host.players[0].video,'dQw4w9WgXcQ');
  assert.equal(guest.players[0].video,'jNQXAC9IVRw');
  assert.equal(guest.players[0].state,1);
  host.music.handleRequest({kind:'clear'}); guest.music.receive(plain(host.music.snapshot()));
  assert.equal(host.players[0].state,-1); assert.equal(guest.players[0].state,-1);
  assert.equal(guest.music.snapshot().queue.length,0);
});

test('music pauses only locally when mic turns on, prevents iframe bypass, and resumes from the same position', async () => {
  const host=setup(), guest=setup({host:false});
  host.music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ']}); guest.music.receive(plain(host.music.snapshot()));
  host.element('musicToggle').onclick(); guest.element('musicToggle').onclick(); await flush();
  host.element('musicPlay').onclick(); guest.element('musicPlay').onclick();
  const hp=host.players[0], gp=guest.players[0]; gp.time=37;
  guest.music.setMicActive(true);
  assert.equal(gp.state,2); assert.equal(hp.state,1);
  assert.equal(guest.element('musicPlay').textContent,'MIC ON · PAUSED');
  guest.element('musicPlay').onclick(); assert.equal(gp.state,2);
  gp.state=1; gp.events.onStateChange({target:gp,data:1}); assert.equal(gp.state,2);
  guest.music.setMicActive(false);
  assert.equal(gp.state,1); assert.equal(gp.time,37); assert.equal(hp.state,1);
  assert.equal(guest.outgoing.length,0);
});

test('already paused or closed music never resumes when mic turns off', async () => {
  const {music, element, players} = setup();
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ']});
  element('musicToggle').onclick(); await flush(); element('musicPlay').onclick(); element('musicPlay').onclick();
  music.setMicActive(true); music.setMicActive(false); assert.equal(players[0].state,2);
  element('musicPlay').onclick(); music.setMicActive(true); element('musicClose').onclick(); music.setMicActive(false);
  assert.equal(players[0].state,2); assert.equal(element('musicPanel').hidden,true); assert.equal(music.isListening(),false);
});

test('local end, repeat and shuffle operate without sharing transport commands', async () => {
  const {music, element, players, broadcasts} = setup();
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ','M7lc1UVf-VE','jNQXAC9IVRw','kJQP7kiw5Fk']});
  element('musicToggle').onclick(); await flush(); element('musicPlay').onclick();
  const p=players[0], sent=broadcasts.length;
  element('musicShuffle').onclick(); const seen=new Set([p.video]);
  for (let i=0;i<3;i++) {element('musicNext').onclick(); seen.add(p.video);}
  assert.equal(seen.size,4); element('musicNext').onclick(); assert.equal(p.state,2);
  element('musicShuffle').onclick(); element('musicRepeat').onclick(); element('musicRepeat').onclick();
  element('musicPlay').onclick(); const current=p.video; p.time=p.duration; p.state=0; p.events.onStateChange({target:p,data:0});
  assert.equal(p.video,current); assert.equal(p.time,0); assert.equal(p.state,1);
  assert.equal(broadcasts.length,sent);
});

test('playlist import restores local track and position; invalid playlist leaves queue unchanged', async () => {
  const {music, element, players} = setup();
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ']}); element('musicToggle').onclick(); await flush(); element('musicPlay').onclick();
  const p=players[0]; p.time=43; p.playlist=['M7lc1UVf-VE','jNQXAC9IVRw'];
  element('musicLink').value='https://www.youtube.com/playlist?list=PL123456789abc';
  element('musicAddForm').onsubmit({preventDefault(){}}); await flush(); await flush();
  assert.equal(music.snapshot().queue.length,3); assert.equal(p.video,'dQw4w9WgXcQ'); assert.equal(p.time,43); assert.equal(p.state,1);
  p.playlistAuto=false; element('musicLink').value='https://youtube.com/playlist?list=PL123456789abc';
  element('musicAddForm').onsubmit({preventDefault(){}}); await flush();
  p.events.onError({data:100});
  assert.equal(music.snapshot().queue.length,3);
  assert.match(element('musicStatus').textContent,/private or unavailable/);
  assert.equal(p.video,'dQw4w9WgXcQ'); assert.equal(p.state,1);
});

test('queue is bounded, supports duplicates, and late joiners receive only the queue', () => {
  const host=setup(), late=setup({host:false});
  assert.equal(host.music.handleRequest({kind:'add',ids:Array(201).fill('dQw4w9WgXcQ')}),false);
  assert.equal(host.music.handleRequest({kind:'add',ids:Array(200).fill('dQw4w9WgXcQ')}),true);
  const snap=plain(host.music.snapshot()); assert.equal(new Set(snap.queue.map(x=>x.key)).size,200);
  assert.equal(late.music.receive(snap),true); assert.equal(late.music.snapshot().queue.length,200);
  assert.equal(late.element('musicToggle').textContent,'♪ LISTEN');
  assert.equal(late.players.length,0);
  host.music.reset(); assert.equal(host.music.snapshot().queue.length,0);
});

test('autoplay denial is surfaced locally', async () => {
  const {music, element, players}=setup();
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ']}); element('musicToggle').onclick(); await flush(); element('musicPlay').onclick();
  players[0].events.onAutoplayBlocked();
  assert.match(element('musicStatus').textContent,/Autoplay was blocked/);
  assert.equal(element('musicPlay').textContent,'▶ PLAY');
});

test('mic active before playback blocks app and native player controls until turned off', async () => {
  const {music, element, players}=setup();
  music.setMicActive(true);
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ']}); element('musicToggle').onclick(); await flush();
  element('musicPlay').onclick(); assert.notEqual(players[0].state,1);
  element('musicListen').onclick(); assert.notEqual(players[0].state,1);
  players[0].state=1; players[0].events.onStateChange({target:players[0],data:1}); assert.equal(players[0].state,2);
  music.setMicActive(false); assert.equal(players[0].state,2);
  element('musicPlay').onclick(); assert.equal(players[0].state,1);
});

test('native player pause is local and does not resume after a mic cycle', async () => {
  const {music, element, players}=setup();
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ']}); element('musicToggle').onclick(); await flush(); element('musicPlay').onclick();
  const p=players[0]; p.state=2; p.time=22; p.events.onStateChange({target:p,data:2});
  assert.equal(element('musicPlay').textContent,'▶ PLAY');
  music.setMicActive(true); music.setMicActive(false); assert.equal(p.state,2); assert.equal(p.time,22);
});

test('mobile vinyl stays playing when tucked, with independent mic and restore behavior', async () => {
  const host=setup(), guest=setup({host:false,mobile:true});
  host.music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ','M7lc1UVf-VE']}); guest.music.receive(plain(host.music.snapshot()));
  host.element('musicToggle').onclick(); guest.element('musicToggle').onclick(); await flush();
  assert.equal(guest.element('musicPanel').classList.contains('compact'),true);
  assert.equal(guest.element('musicCompact').textContent,'+'); assert.equal(guest.element('musicCompact')['aria-expanded'],'false');
  host.element('musicPlay').onclick(); guest.element('musicMiniPlay').onclick();
  assert.equal(guest.element('musicMiniPlay').textContent,'❚❚ PAUSE');
  assert.equal(guest.element('musicRecord').classList.contains('playing'),true);
  guest.element('musicCompact').onclick(); guest.element('musicNext').onclick();
  const hp=host.players[0], gp=guest.players[0]; gp.time=42;
  const before=plain(guest.music.snapshot()); guest.element('musicHide').onclick();
  assert.equal(guest.element('musicPanel').hidden,true); assert.equal(guest.element('musicRestore').hidden,false);
  assert.equal(guest.element('musicToggle')['aria-expanded'],'false'); assert.equal(gp.state,1); assert.equal(hp.state,1);
  assert.match(guest.element('musicRestore').textContent,/PLAYING/);
  assert.equal(guest.music.isListening(),true); assert.deepEqual(plain(guest.music.snapshot()),before); assert.equal(guest.outgoing.length,0);
  guest.music.setMicActive(true); assert.equal(gp.state,2); assert.equal(hp.state,1); assert.match(guest.element('musicRestore').textContent,/PAUSED/);
  guest.music.setMicActive(false); assert.equal(gp.state,1); assert.equal(gp.time,42);
  guest.element('musicRestore').onclick(); await flush();
  assert.equal(guest.element('musicPanel').hidden,false); assert.equal(guest.element('musicRestore').hidden,true);
  assert.equal(guest.element('musicPanel').classList.contains('compact'),false); assert.equal(gp.state,1);
  assert.equal(gp.video,'M7lc1UVf-VE'); assert.equal(gp.time,42);
  guest.element('musicPlay').onclick(); assert.equal(gp.state,2);
  guest.element('musicHide').onclick(); assert.match(guest.element('musicRestore').textContent,/PAUSED/);
  guest.music.setMicActive(true); guest.music.setMicActive(false); assert.equal(gp.state,2);
  guest.element('musicToggle').onclick(); assert.equal(guest.element('musicRestore').hidden,true); assert.equal(gp.state,2);
  guest.element('musicClose').onclick(); assert.equal(guest.element('musicRestore').hidden,true);
  guest.element('musicToggle').onclick(); guest.element('musicHide').onclick(); guest.music.reset();
  assert.equal(guest.element('musicRestore').hidden,true); assert.equal(guest.element('musicPanel').hidden,true); assert.equal(gp.state,-1);
});

test('hiding before the YouTube player is ready preserves play intent; closing cancels it', async () => {
  const {music,element,players}=setup({mobile:true});
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ']});
  element('musicToggle').onclick(); element('musicMiniPlay').onclick(); element('musicHide').onclick();
  await flush(); assert.equal(element('musicPanel').hidden,true); assert.equal(players[0].state,1);
  element('musicRestore').onclick(); assert.equal(players[0].state,1);
  element('musicClose').onclick(); assert.equal(players[0].state,2);
  players[0].state=1; players[0].events.onStateChange({target:players[0],data:1}); assert.equal(players[0].state,2);
});

test('hiding during playlist import cancels it and restores local playback', async () => {
  const {music,element,players}=setup(); music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ']});
  element('musicToggle').onclick(); await flush(); element('musicPlay').onclick();
  players[0].time=25; players[0].playlistAuto=false;
  element('musicLink').value='https://youtube.com/playlist?list=PL123456789abc';
  element('musicAddForm').onsubmit({preventDefault(){}}); await flush();
  element('musicHide').onclick(); assert.equal(players[0].state,1); assert.equal(music.snapshot().queue.length,1);
  assert.equal(players[0].time,25); element('musicRestore').onclick(); assert.equal(players[0].state,1);
});

test('vinyl uses the current video thumbnail and updates animation, errors and reset', async () => {
  const {music,element,players}=setup({mobile:true});
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ','M7lc1UVf-VE']}); element('musicToggle').onclick(); await flush();
  const art=element('musicArtwork'), record=element('musicRecord');
  assert.equal(art.src,'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg');
  art.onload(); assert.equal(art.hidden,false); art.onerror(); assert.equal(art.hidden,true);
  element('musicMiniPlay').onclick(); assert.equal(record.classList.contains('playing'),true);
  element('musicCompact').onclick(); element('musicNext').onclick();
  assert.equal(art.src,'https://i.ytimg.com/vi/M7lc1UVf-VE/mqdefault.jpg'); assert.equal(art.hidden,true);
  element('musicPlay').onclick(); assert.equal(players[0].state,2); assert.equal(record.classList.contains('playing'),false);
  music.reset(); assert.equal(art.src,undefined); art.onload(); assert.equal(art.hidden,true); assert.equal(element('musicVinylTitle').textContent,'NO SONG YET');
});

test('hidden playback errors and autoplay blocks update the vinyl tab state', async () => {
  const {music,element,players}=setup(); music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ']});
  element('musicToggle').onclick(); await flush(); element('musicPlay').onclick(); element('musicHide').onclick();
  players[0].events.onAutoplayBlocked(); assert.match(element('musicRestore').textContent,/PAUSED/);
  element('musicRestore').onclick(); element('musicPlay').onclick(); element('musicHide').onclick();
  players[0].state=-1; players[0].events.onError({data:150});
  assert.match(element('musicRestore').textContent,/PAUSED/); assert.equal(element('musicRecord').classList.contains('playing'),false);
});

test('a tucked player advances and stops on queue changes without controlling other devices', async () => {
  const host=setup(), guest=setup({host:false});
  host.music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ','M7lc1UVf-VE']}); guest.music.receive(plain(host.music.snapshot()));
  host.element('musicToggle').onclick(); guest.element('musicToggle').onclick(); await flush();
  host.element('musicPlay').onclick(); guest.element('musicPlay').onclick(); guest.element('musicHide').onclick();
  const p=guest.players[0]; p.state=0; p.events.onStateChange({target:p,data:0});
  assert.equal(p.video,'M7lc1UVf-VE'); assert.equal(p.state,1); assert.equal(host.players[0].video,'dQw4w9WgXcQ');
  host.music.handleRequest({kind:'clear'}); guest.music.receive(plain(host.music.snapshot()));
  assert.equal(p.state,-1); assert.match(guest.element('musicRestore').textContent,/PAUSED/);
});

test('music panel drags by its header with pointer capture and stays in the viewport', async () => {
  const {element, sandbox} = setup();
  element('musicToggle').onclick(); await flush();
  const head=element('musicDragHandle'), panel=element('musicPanel');
  const target={closest:()=>null}; let prevented=0;
  const event=(id,x,y,extra={})=>({pointerId:id,clientX:x,clientY:y,pointerType:'touch',isPrimary:true,button:0,target,preventDefault(){prevented++;},...extra});
  head.onpointerdown(event(7,250,55)); assert.equal(head.capturedPointer,7);
  head.onpointermove(event(7,390,155));
  assert.equal(panel.style.left,'340px'); assert.equal(panel.style.top,'140px');
  assert.equal(panel.style.right,'auto'); assert.equal(panel.style.bottom,'auto');
  head.onpointermove(event(8,0,0)); assert.equal(panel.style.left,'340px');
  head.onpointermove(event(7,9999,9999)); assert.equal(panel.style.left,'500px'); assert.equal(panel.style.top,'317px');
  assert.equal(panel.style.maxHeight,'278px');
  head.onpointerup(event(7,9999,9999)); assert.equal(head.capturedPointer,null);
  assert.equal(panel.classList.contains('dragging'),false); assert.ok(prevented >= 3);
  sandbox.window.innerWidth=400; sandbox.window.innerHeight=300; sandbox.window.onresize();
  assert.equal(panel.style.left,'100px'); assert.equal(panel.style.top,'17px');
  element('musicClose').onclick(); element('musicToggle').onclick();
  assert.equal(panel.style.left,'100px'); assert.equal(panel.style.top,'17px');
});

test('header buttons are not drag handles, keyboard arrows move it, and room reset clears its position', async () => {
  const {element, music} = setup(); element('musicToggle').onclick(); await flush();
  const head=element('musicDragHandle'), panel=element('musicPanel');
  head.onpointerdown({pointerId:1,clientX:300,clientY:50,pointerType:'mouse',button:0,target:{closest:()=>({})},preventDefault(){throw Error('button was grabbed');}});
  assert.equal(head.capturedPointer,undefined);
  head.onpointerdown({pointerId:1,clientX:300,clientY:50,pointerType:'mouse',button:2,target:{closest:()=>null},preventDefault(){throw Error('right mouse grabbed');}});
  assert.equal(head.capturedPointer,undefined);
  let prevented=false;
  head.onkeydown({target:head,key:'ArrowLeft',shiftKey:true,preventDefault(){prevented=true;}});
  assert.equal(panel.style.left,'170px'); assert.equal(panel.style.top,'40px'); assert.equal(prevented,true);
  head.onkeydown({target:element('musicClose'),key:'ArrowRight',preventDefault(){throw Error('button key was grabbed');}});
  assert.equal(panel.style.left,'170px');
  music.reset(); assert.equal(panel.style.left,''); assert.equal(panel.style.top,''); assert.equal(panel.style.maxHeight,'');
});
