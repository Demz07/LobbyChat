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
    const el = {id, style:{}, hidden: id === 'musicPanel', value: id === 'musicVolume' ? '70' : '', textContent: '', children: [],
      classList: {add: name => classes.add(name), remove: (...names) => names.forEach(name => classes.delete(name)), contains: name => classes.has(name), toggle(name) { if (classes.has(name)) {classes.delete(name); return false;} classes.add(name); return true; }},
      setAttribute(name, value) {this[name] = value;},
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
  const document = {getElementById:element, createElement: tag => {
    const el = element();
    if (tag === 'textarea') Object.defineProperty(el, 'innerHTML', {set(value) { el.value = value.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'"); }});
    return el;
  }, head: element(), activeElement:null};
  const window = {location:{origin:'https://example.test'}, innerWidth:800, innerHeight:600, addEventListener(type,fn){this['on'+type]=fn;}};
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

test('search adds a named result to the shared queue and validates peer titles', async () => {
  const host = setup(), guest = setup({host:false}); guest.sandbox.window.LOFI_YOUTUBE_API_KEY = 'public-test-key';
  const urls = [];
  guest.sandbox.fetch = async url => { urls.push(new URL(url)); return {ok:true, json:async () => ({items:[
    {id:{videoId:'dQw4w9WgXcQ'}, snippet:{title:'Song &amp; melody',channelTitle:'Artist'}},
    {id:{videoId:'bad'},snippet:{title:'Bad result'}}
  ]})}; };
  guest.element('musicSearch').value='song name';
  guest.element('musicSearchForm').onsubmit({preventDefault(){}}); await flush();
  assert.equal(urls[0].pathname,'/youtube/v3/search'); assert.equal(urls[0].searchParams.get('videoEmbeddable'),'true');
  assert.equal(urls[0].searchParams.get('q'),'song name');
  assert.equal(guest.element('musicSearchResults').children.length,1);
  const result = guest.element('musicSearchResults').children[0];
  assert.equal(result.children[0].textContent,'Song & melody — Artist');
  result.children[1].onclick();
  const action = plain(guest.outgoing.at(-1).action);
  assert.deepEqual(action,{kind:'add',ids:['dQw4w9WgXcQ'],titles:['Song & melody']});
  assert.equal(host.music.handleRequest(action),true);
  assert.equal(guest.music.receive(plain(host.music.snapshot())),true);
  assert.equal(host.element('musicQueue').children[0].children[0].textContent,'1. Song & melody');
  assert.equal(guest.element('musicQueue').children[0].children[0].textContent,'1. Song & melody');
  assert.equal(host.music.handleRequest({kind:'add',ids:['jNQXAC9IVRw'],titles:['x'.repeat(161)]}),false);
  const invalid = plain(host.music.snapshot()); invalid.revision++; invalid.queue[0].title = {};
  assert.equal(guest.music.receive(invalid),false);
});

test('link and playlist titles are fetched in batches without affecting local playback', async () => {
  const {sandbox, music, element, players} = setup(); sandbox.window.LOFI_YOUTUBE_API_KEY='public-test-key';
  const requests=[];
  sandbox.fetch=async url => { const u=new URL(url); requests.push(u); return {ok:true,json:async()=>({items:u.searchParams.get('id').split(',').map(id=>({id,snippet:{title:`Song &amp; ${id}`}}))})}; };
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ','M7lc1UVf-VE','jNQXAC9IVRw']});
  assert.equal(element('musicQueue').children[1].children[0].textContent,'2. Title unavailable');
  await flush(); assert.equal(requests.length,1); assert.equal(requests[0].pathname,'/youtube/v3/videos');
  assert.equal(element('musicQueue').children[1].children[0].textContent,'2. Song & M7lc1UVf-VE');
  element('musicToggle').onclick(); await flush(); element('musicPlay').onclick();
  assert.equal(players[0].video,'dQw4w9WgXcQ'); assert.equal(players[0].state,1);
  assert.equal(music.snapshot().queue.length,3);
});

test('title lookup batches large queues and ignores unavailable videos', async () => {
  const {sandbox, music, element} = setup(); sandbox.window.LOFI_YOUTUBE_API_KEY='test';
  const batches=[]; sandbox.fetch=async url => {
    const ids=new URL(url).searchParams.get('id').split(','); batches.push(ids);
    return {ok:true,json:async()=>({items:ids.slice(1).map(id=>({id,snippet:{title:'Named '+id}}))})};
  };
  const ids=Array.from({length:101},(_,i)=>String(i).padStart(11,'0'));
  assert.equal(music.handleRequest({kind:'add',ids}),true); await flush();
  assert.deepEqual(batches.map(batch=>batch.length),[50,50,1]);
  assert.equal(element('musicQueue').children[0].children[0].textContent,'1. Title unavailable');
  assert.equal(element('musicQueue').children[1].children[0].textContent,'2. Named 00000000001');
});

test('a later search wins when an earlier response arrives last', async () => {
  const {sandbox, element} = setup(); sandbox.window.LOFI_YOUTUBE_API_KEY='test';
  let finishOld;
  sandbox.fetch=url=>new URL(url).searchParams.get('q')==='old'
    ? new Promise(resolve=>{finishOld=resolve;})
    : Promise.resolve({ok:true,json:async()=>({items:[{id:{videoId:'M7lc1UVf-VE'},snippet:{title:'New'}}]})});
  element('musicSearch').value='old'; element('musicSearchForm').onsubmit({preventDefault(){}});
  element('musicSearch').value='new'; element('musicSearchForm').onsubmit({preventDefault(){}}); await flush();
  finishOld({ok:true,json:async()=>({items:[{id:{videoId:'dQw4w9WgXcQ'},snippet:{title:'Old'}}]})}); await flush();
  assert.equal(element('musicSearchResults').children[0].children[0].textContent,'New');
});

test('search handles missing configuration, quota errors, stale results and title retry', async () => {
  const {sandbox, element, music} = setup();
  element('musicSearch').value='track'; element('musicSearchForm').onsubmit({preventDefault(){}}); await flush();
  assert.match(element('musicSearchStatus').textContent,/not configured/);
  sandbox.window.LOFI_YOUTUBE_API_KEY='test';
  sandbox.fetch=async()=>({ok:false});
  element('musicSearchForm').onsubmit({preventDefault(){}}); await flush();
  assert.match(element('musicSearchStatus').textContent,/quota/);
  music.handleRequest({kind:'add',ids:['dQw4w9WgXcQ']}); await flush();
  assert.equal(element('musicQueue').children[0].children[0].textContent,'1. Title unavailable');
  sandbox.fetch=async()=>({ok:true,json:async()=>({items:[{id:'dQw4w9WgXcQ',snippet:{title:'Recovered'}}]})});
  element('musicRefreshTitles').onclick(); await flush();
  assert.equal(element('musicQueue').children[0].children[0].textContent,'1. Recovered');
  let resolve; sandbox.fetch=()=>new Promise(r=>{resolve=r;});
  element('musicSearchForm').onsubmit({preventDefault(){}}); music.reset();
  resolve({ok:true,json:async()=>({items:[{id:{videoId:'dQw4w9WgXcQ'},snippet:{title:'Old result'}}]})});
  await flush(); assert.equal(element('musicSearchResults').children.length,0);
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
  head.onpointermove(event(7,9999,9999)); assert.equal(panel.style.left,'500px'); assert.equal(panel.style.top,'337px');
  assert.equal(panel.style.maxHeight,'258px');
  head.onpointerup(event(7,9999,9999)); assert.equal(head.capturedPointer,null);
  assert.equal(panel.classList.contains('dragging'),false); assert.ok(prevented >= 3);
  sandbox.window.innerWidth=400; sandbox.window.innerHeight=300; sandbox.window.onresize();
  assert.equal(panel.style.left,'100px'); assert.equal(panel.style.top,'37px');
  element('musicClose').onclick(); element('musicToggle').onclick();
  assert.equal(panel.style.left,'100px'); assert.equal(panel.style.top,'37px');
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
