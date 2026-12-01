// ==========================================
// 1. NETWORK & TURN/STUN CONFIG
// ==========================================
// Default global STUN servers work on most Wi-Fi and mobile connections.
const DEFAULT_ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
];

// OPTIONAL (Recommended for strict school/office Wi-Fi or mobile carrier CGNAT):
// Get a free Metered TURN API key (https://www.metered.ca/stun-turn) and paste your URL below:
// Example: 'https://yourapp.metered.live/api/v1/turn/credentials?apiKey=YOUR_KEY'
const TURN_API_URL = "";

async function getPeerConfig() {
  let iceServers = [...DEFAULT_ICE_SERVERS];
  if (TURN_API_URL) {
    try {
      const res = await fetch(TURN_API_URL);
      const turnServers = await res.json();
      if (Array.isArray(turnServers)) {
        iceServers = [...iceServers, ...turnServers];
      }
    } catch (e) {
      console.warn("Could not fetch TURN servers, falling back to STUN:", e);
    }
  }
  return {
    debug: 1,
    config: { iceServers },
  };
}

// ==========================================
// 2. PIXEL SPRITES & CHARACTER CLASS
// ==========================================
const SPRITE_IDLE = [
  [0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0],
  [0, 0, 1, 2, 2, 2, 2, 2, 1, 0, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 0, 0],
  [0, 1, 2, 1, 2, 2, 2, 1, 2, 1, 0, 0],
  [0, 1, 2, 1, 2, 2, 2, 1, 2, 1, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 0, 0],
  [0, 0, 1, 2, 2, 2, 2, 2, 1, 0, 0, 0],
  [0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0],
  [0, 0, 1, 2, 2, 2, 2, 2, 1, 0, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 3, 1, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 3, 3, 1, 0, 0],
  [0, 0, 1, 2, 2, 1, 1, 3, 1, 0, 0, 0],
  [0, 0, 1, 1, 1, 0, 1, 1, 0, 0, 0, 0],
];

const SPRITE_WALK = [
  [0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0],
  [0, 0, 1, 2, 2, 2, 2, 2, 1, 0, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 0, 0],
  [0, 1, 2, 1, 2, 2, 2, 1, 2, 1, 0, 0],
  [0, 1, 2, 1, 2, 2, 2, 1, 2, 1, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 0, 0],
  [0, 0, 1, 2, 2, 2, 2, 2, 1, 0, 0, 0],
  [0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0],
  [0, 0, 1, 2, 2, 2, 2, 2, 1, 0, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 0, 0],
  [1, 2, 2, 2, 2, 2, 2, 3, 3, 1, 0, 0],
  [1, 2, 1, 1, 0, 0, 1, 3, 3, 1, 0, 0],
  [1, 1, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0],
];

const COLOR_MAP = {
  1: "#000000",
  2: "#ffffff",
  3: "#b5b4ce",
  4: "#0ea5e9", // Boy Cap
  5: "#f43f5e", // Girl Bow
};

function drawPixelSprite(ctx, gender, isWalkingFrame, facing, scale) {
  const frame = (isWalkingFrame ? SPRITE_WALK : SPRITE_IDLE).map((r) => [...r]);
  if (gender === "boy") {
    frame[0][3] = 4;
    frame[0][4] = 4;
    frame[0][5] = 4;
    frame[0][6] = 4;
    frame[1][3] = 4;
    frame[1][4] = 4;
    frame[1][5] = 4;
  } else {
    frame[0][7] = 5;
    frame[0][8] = 5;
    frame[1][8] = 5;
    frame[2][8] = 5;
    frame[1][7] = 1;
  }

  ctx.save();
  ctx.scale(facing * scale, scale);
  const h = frame.length;
  const w = frame[0].length;
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const p = frame[r][c];
      if (p !== 0) {
        ctx.fillStyle = COLOR_MAP[p];
        ctx.fillRect(c - w / 2, r - h + 6, 1, 1);
      }
    }
  }
  ctx.restore();
}

class Character {
  constructor(id, name, gender, x, y) {
    this.id = id;
    this.name = name || "PLAYER";
    this.gender = gender || "boy";
    this.x = x;
    this.y = y;
    this.tx = x;
    this.ty = y;
    this.facing = 1;
    this.animTimer = 0;
    this.bubbleText = "";
    this.bubbleTimer = 0;
  }

  speak(text) {
    this.bubbleText = text;
    this.bubbleTimer = 240;
  }

  update() {
    const dx = this.tx - this.x;
    const dy = this.ty - this.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 2) {
      this.x += (dx / dist) * 2.2;
      this.y += (dy / dist) * 2.2;
      this.animTimer++;
      if (dx !== 0) this.facing = dx > 0 ? 1 : -1;
    } else {
      this.animTimer = 0;
    }

    if (this.bubbleTimer > 0) this.bubbleTimer--;
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(Math.round(this.x), Math.round(this.y));

    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(-12, 14, 24, 6);

    ctx.font = '8px "Silkscreen", monospace';
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "center";
    ctx.fillText(this.name, 0, 29);

    const isMoving = Math.hypot(this.tx - this.x, this.ty - this.y) > 2;
    const walkFrame = isMoving && Math.floor(this.animTimer / 8) % 2 === 1;
    drawPixelSprite(ctx, this.gender, walkFrame, this.facing, 2.5);

    if (this.bubbleTimer > 0 && this.bubbleText) {
      this.drawSpeechBubble(ctx);
    }
    ctx.restore();
  }

  drawSpeechBubble(ctx) {
    ctx.save();
    ctx.font = '9px "Silkscreen", monospace';
    const txt = this.bubbleText;
    const w = Math.min(Math.max(ctx.measureText(txt).width + 16, 42), 180);
    const h = 24;
    const bx = -w / 2;
    const by = -48;

    ctx.fillStyle = "#000";
    ctx.fillRect(bx + 3, by + 3, w, h);

    ctx.fillStyle = "#000";
    ctx.fillRect(bx, by, w, h);
    ctx.fillStyle = "#fff";
    ctx.fillRect(bx + 2, by + 2, w - 4, h - 4);

    ctx.fillStyle = "#000";
    ctx.fillRect(-3, by + h, 6, 4);
    ctx.fillRect(-1, by + h + 4, 3, 3);
    ctx.fillStyle = "#fff";
    ctx.fillRect(-1, by + h, 3, 4);

    ctx.fillStyle = "#000";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(txt, 0, by + h / 2 + 1);
    ctx.restore();
  }
}

// ==========================================
// 3. MENU & AVATAR PREVIEW
// ==========================================
let selectedGender = "boy";
const previewCanvas = document.getElementById("previewCanvas");
const pCtx = previewCanvas.getContext("2d");
const pickBoyBtn = document.getElementById("pickBoyBtn");
const pickGirlBtn = document.getElementById("pickGirlBtn");
const joinCodeInput = document.getElementById("joinCodeInput");
const menuStatus = document.getElementById("menuStatus");

function renderPreview() {
  pCtx.clearRect(0, 0, 60, 60);
  pCtx.save();
  pCtx.translate(30, 38);
  drawPixelSprite(pCtx, selectedGender, false, 1, 2.8);
  pCtx.restore();
}
renderPreview();

pickBoyBtn.onclick = () => {
  selectedGender = "boy";
  pickBoyBtn.classList.add("blue");
  pickGirlBtn.style.background = "#fff";
  renderPreview();
};

pickGirlBtn.onclick = () => {
  selectedGender = "girl";
  pickGirlBtn.classList.remove("blue");
  pickGirlBtn.style.background = "#fda4af";
  renderPreview();
};

const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get("room")) {
  joinCodeInput.value = urlParams.get("room").toUpperCase();
  menuStatus.style.color = "#0ea5e9";
  menuStatus.textContent = "INVITE DETECTED! CLICK JOIN.";
}

// ==========================================
// 4. ROOM & MULTIPLAYER STATE
// ==========================================
let activePeer = null;
let isHost = false;
let roomMode = "1on1";
let roomId = "";
let myId = "";

let localPlayer = null;
const remotePlayers = {};
const hostConns = {};
let guestConn = null;

// Voice State
let localStream = null;
let silentStream = null;
let isMuted = false;
const activeMediaCalls = {}; // peerId -> MediaConnection
const audioEls = {}; // peerId -> <audio>

const menuScreen = document.getElementById("menu-screen");
const roomScreen = document.getElementById("room-screen");
const menuHeaderInfo = document.getElementById("menu-header-info");
const roomHeaderInfo = document.getElementById("room-header-info");
const roomControls = document.getElementById("room-controls");
const modeBadge = document.getElementById("modeBadge");
const roomCodeBtn = document.getElementById("roomCodeBtn");
const micBtn = document.getElementById("micBtn");

function enterRoomUI() {
  menuScreen.style.display = "none";
  menuHeaderInfo.style.display = "none";
  roomScreen.style.display = "flex";
  roomHeaderInfo.style.display = "flex";
  roomControls.style.display = "flex";
  resizeCanvas();
  updateHeaderInfo();
}

function updateHeaderInfo() {
  const count = 1 + Object.keys(remotePlayers).length;
  modeBadge.textContent =
    roomMode === "1on1" ? `1v1(${count}/2)` : `GRP(${count})`;
  modeBadge.style.background = roomMode === "1on1" ? "#38bdf8" : "#4ade80";
  roomCodeBtn.textContent = `${roomId} [COPY]`;
}

roomCodeBtn.onclick = () => {
  const shareUrl = `${window.location.origin}${window.location.pathname}?room=${roomId}`;
  navigator.clipboard.writeText(shareUrl);
  roomCodeBtn.textContent = "COPIED!";
  setTimeout(updateHeaderInfo, 1200);
};

document.getElementById("create1v1Btn").onclick = () => startHost("1on1");
document.getElementById("createGroupBtn").onclick = () => startHost("group");

async function startHost(mode) {
  menuStatus.style.color = "#333";
  menuStatus.textContent = "CREATING ROOM...";
  isHost = true;
  roomMode = mode;
  roomId = Math.random().toString(36).substring(2, 6).toUpperCase();
  const hostPeerId = `pixellobby-${roomId}-host`;

  const peerConfig = await getPeerConfig();
  activePeer = new Peer(hostPeerId, peerConfig);

  activePeer.on("open", (id) => {
    myId = id;
    const myName = (
      document.getElementById("nameInput").value.trim() || "HOST"
    ).toUpperCase();
    window.history.replaceState({}, "", `?room=${roomId}`);
    enterRoomUI();
    localPlayer = new Character(
      myId,
      myName,
      selectedGender,
      canvas.width / 2,
      canvas.height / 2,
    );
  });

  activePeer.on("connection", (conn) => {
    if (roomMode === "1on1" && Object.keys(hostConns).length >= 1) {
      conn.on("open", () => {
        conn.send({ type: "room_full" });
        setTimeout(() => conn.close(), 300);
      });
      return;
    }

    conn.on("data", (d) => handleHostData(conn, d));
    conn.on("close", () => {
      const pid = conn.peer;
      delete hostConns[pid];
      delete remotePlayers[pid];
      removePeerMedia(pid);
      updateHeaderInfo();
      broadcastToGuests({ type: "player_left", peerId: pid });
    });
  });

  activePeer.on("call", handleIncomingCall);

  activePeer.on("error", (err) => {
    menuStatus.style.color = "#ef4444";
    menuStatus.textContent = "ERR: " + err.type;
  });
}

function handleHostData(conn, d) {
  const pid = conn.peer;
  if (d.type === "join") {
    hostConns[pid] = conn;
    remotePlayers[pid] = new Character(pid, d.name, d.gender, d.x, d.y);
    updateHeaderInfo();

    const playersSnapshot = [
      {
        id: myId,
        name: localPlayer.name,
        gender: localPlayer.gender,
        x: localPlayer.x,
        y: localPlayer.y,
      },
    ];
    Object.values(remotePlayers).forEach((p) => {
      if (p.id !== pid) {
        playersSnapshot.push({
          id: p.id,
          name: p.name,
          gender: p.gender,
          x: p.x,
          y: p.y,
        });
      }
    });

    conn.send({ type: "welcome", mode: roomMode, players: playersSnapshot });
    broadcastToGuests(
      {
        type: "player_joined",
        id: pid,
        name: d.name,
        gender: d.gender,
        x: d.x,
        y: d.y,
      },
      pid,
    );

    if (localStream) callPeer(pid);
  } else if (d.type === "move" && remotePlayers[pid]) {
    remotePlayers[pid].tx = d.tx;
    remotePlayers[pid].ty = d.ty;
    broadcastToGuests({ type: "move", peerId: pid, tx: d.tx, ty: d.ty }, pid);
  } else if (d.type === "chat" && remotePlayers[pid]) {
    remotePlayers[pid].speak(d.text);
    broadcastToGuests({ type: "chat", peerId: pid, text: d.text }, pid);
  }
}

function broadcastToGuests(payload, excludePeerId = null) {
  Object.entries(hostConns).forEach(([pid, c]) => {
    if (pid !== excludePeerId && c.open) c.send(payload);
  });
}

document.getElementById("joinBtn").onclick = async () => {
  const code = joinCodeInput.value.trim().toUpperCase();
  if (!code || code.length < 3) {
    menuStatus.style.color = "#ef4444";
    menuStatus.textContent = "ENTER A VALID ROOM CODE!";
    return;
  }

  menuStatus.style.color = "#333";
  menuStatus.textContent = `JOINING ${code}...`;
  isHost = false;
  roomId = code;

  const peerConfig = await getPeerConfig();
  activePeer = new Peer(peerConfig);

  activePeer.on("open", (id) => {
    myId = id;
    const myName = (
      document.getElementById("nameInput").value.trim() || "GUEST"
    ).toUpperCase();
    guestConn = activePeer.connect(`pixellobby-${roomId}-host`, {
      reliable: true,
    });

    const timeout = setTimeout(() => {
      if (!localPlayer) {
        menuStatus.style.color = "#ef4444";
        menuStatus.textContent = "ROOM NOT FOUND!";
        activePeer.destroy();
      }
    }, 8000);

    guestConn.on("open", () => {
      const startX = 120 + Math.random() * 100;
      const startY = 160 + Math.random() * 100;
      guestConn.send({
        type: "join",
        name: myName,
        gender: selectedGender,
        x: startX,
        y: startY,
      });
      localPlayer = new Character(myId, myName, selectedGender, startX, startY);
    });

    guestConn.on("data", (d) => {
      clearTimeout(timeout);
      if (d.type === "room_full") {
        menuStatus.style.color = "#ef4444";
        menuStatus.textContent = "ROOM IS FULL (1v1 MAX 2)!";
        activePeer.destroy();
        localPlayer = null;
        return;
      }

      if (d.type === "welcome") {
        roomMode = d.mode;
        window.history.replaceState({}, "", `?room=${roomId}`);
        enterRoomUI();
        d.players.forEach((p) => {
          remotePlayers[p.id] = new Character(p.id, p.name, p.gender, p.x, p.y);
        });
        updateHeaderInfo();
      } else if (d.type === "player_joined") {
        remotePlayers[d.id] = new Character(d.id, d.name, d.gender, d.x, d.y);
        updateHeaderInfo();
        if (localStream) callPeer(d.id);
      } else if (d.type === "player_left") {
        delete remotePlayers[d.peerId];
        removePeerMedia(d.peerId);
        updateHeaderInfo();
      } else if (d.type === "move" && remotePlayers[d.peerId]) {
        remotePlayers[d.peerId].tx = d.tx;
        remotePlayers[d.peerId].ty = d.ty;
      } else if (d.type === "chat" && remotePlayers[d.peerId]) {
        remotePlayers[d.peerId].speak(d.text);
      }
    });

    guestConn.on("close", () => leaveRoom());
  });

  activePeer.on("call", handleIncomingCall);

  activePeer.on("error", () => {
    menuStatus.style.color = "#ef4444";
    menuStatus.textContent = "COULD NOT CONNECT!";
  });
};

// ==========================================
// 5. VOICE CALLING (CROSS-NETWORK & MOBILE)
// ==========================================
// Silent audio track allows receiving voice cleanly even before enabling your own mic
function getSilentAudioStream() {
  if (silentStream) return silentStream;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0; // completely silent
    const dst = ctx.createMediaStreamDestination();
    osc.connect(gain);
    gain.connect(dst);
    osc.start();
    silentStream = dst.stream;
    return silentStream;
  } catch (e) {
    return null;
  }
}

function unlockMobileAudio() {
  Object.values(audioEls).forEach((audio) => {
    if (audio.paused && audio.srcObject) {
      audio.play().catch(() => {});
    }
  });
}

micBtn.onclick = async () => {
  unlockMobileAudio();

  if (!localStream) {
    try {
      localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      micBtn.textContent = "MIC:ON";
      micBtn.classList.add("active");

      const realTrack = localStream.getAudioTracks()[0];

      // Replace silent track on any existing calls, or call peers directly
      Object.keys(remotePlayers).forEach((pid) => {
        const existingCall = activeMediaCalls[pid];
        if (existingCall && existingCall.peerConnection) {
          const sender = existingCall.peerConnection
            .getSenders()
            .find((s) => s.track && s.track.kind === "audio");
          if (sender) {
            sender.replaceTrack(realTrack).catch(() => callPeer(pid));
            return;
          }
        }
        callPeer(pid);
      });
    } catch (err) {
      alert("Mic permission denied or unavailable: " + err.message);
    }
  } else {
    isMuted = !isMuted;
    localStream.getAudioTracks()[0].enabled = !isMuted;
    micBtn.classList.toggle("muted", isMuted);
    micBtn.textContent = isMuted ? "MUTE" : "MIC:ON";
  }
};

function callPeer(targetPeerId) {
  if (!activePeer || !localStream) return;
  const call = activePeer.call(targetPeerId, localStream);
  if (call) {
    activeMediaCalls[targetPeerId] = call;
    call.on("stream", (stream) => attachAudio(targetPeerId, stream));
  }
}

function handleIncomingCall(call) {
  const answerStream = localStream || getSilentAudioStream();
  if (answerStream) {
    call.answer(answerStream);
  } else {
    call.answer();
  }
  activeMediaCalls[call.peer] = call;
  call.on("stream", (stream) => attachAudio(call.peer, stream));
}

function attachAudio(peerId, stream) {
  if (!audioEls[peerId]) {
    const audio = document.createElement("audio");
    audio.autoplay = true;
    audio.playsInline = true;
    document.getElementById("audio-container").appendChild(audio);
    audioEls[peerId] = audio;
  }
  audioEls[peerId].srcObject = stream;
  audioEls[peerId].play().catch(() => {});
}

function removePeerMedia(peerId) {
  if (activeMediaCalls[peerId]) {
    activeMediaCalls[peerId].close();
    delete activeMediaCalls[peerId];
  }
  if (audioEls[peerId]) {
    audioEls[peerId].remove();
    delete audioEls[peerId];
  }
}

function leaveRoom() {
  if (pipWin && !pipWin.closed) pipWin.close();
  if (localStream) {
    localStream.getTracks().forEach((t) => t.stop());
    localStream = null;
  }
  if (activePeer) {
    activePeer.destroy();
    activePeer = null;
  }
  window.location.href = window.location.pathname;
}
document.getElementById("leaveBtn").onclick = leaveRoom;

// ==========================================
// 6. CANVAS INTERACTION & RENDER LOOP
// ==========================================
const canvas = document.getElementById("lobbyCanvas");
const wrap = document.getElementById("canvas-wrap");
const ctx = canvas.getContext("2d");

function resizeCanvas() {
  if (wrap.clientWidth > 0 && wrap.clientHeight > 0) {
    canvas.width = wrap.clientWidth;
    canvas.height = wrap.clientHeight;
  }
}
new ResizeObserver(resizeCanvas).observe(wrap);

wrap.addEventListener("pointerdown", (e) => {
  unlockMobileAudio();
  if (!localPlayer) return;
  const rect = canvas.getBoundingClientRect();
  const x = Math.round(e.clientX - rect.left);
  const y = Math.round(e.clientY - rect.top);

  localPlayer.tx = x;
  localPlayer.ty = y;

  const tap = wrap.ownerDocument.createElement("div");
  tap.className = "tap-target";
  tap.style.left = `${x}px`;
  tap.style.top = `${y}px`;
  wrap.appendChild(tap);
  setTimeout(() => tap.remove(), 400);

  if (isHost) {
    broadcastToGuests({ type: "move", peerId: myId, tx: x, ty: y });
  } else if (guestConn && guestConn.open) {
    guestConn.send({ type: "move", tx: x, ty: y });
  }
});

const chatInput = document.getElementById("chat-input");
const sendBtn = document.getElementById("send-btn");

function sendChat() {
  unlockMobileAudio();
  const txt = chatInput.value.trim();
  if (!txt || !localPlayer) return;
  localPlayer.speak(txt);

  if (isHost) {
    broadcastToGuests({ type: "chat", peerId: myId, text: txt });
  } else if (guestConn && guestConn.open) {
    guestConn.send({ type: "chat", text: txt });
  }
  chatInput.value = "";
}

sendBtn.onclick = sendChat;
chatInput.onkeydown = (e) => {
  if (e.key === "Enter") sendChat();
};

// ==========================================
// 7. ALWAYS-ON-TOP FLOATING OVERLAY (PiP)
// ==========================================
let pipWin = null;
const pinBtn = document.getElementById("pinBtn");
const pixelWindow = document.getElementById("pixel-window");
const appMount = document.getElementById("app-mount");
const pipPlaceholder = document.getElementById("pip-placeholder");

pinBtn.onclick = async () => {
  if (pipWin && !pipWin.closed) {
    pipWin.close();
    return;
  }

  if ("documentPictureInPicture" in window) {
    try {
      pipWin = await window.documentPictureInPicture.requestWindow({
        width: 360,
        height: 520,
      });

      [...document.styleSheets].forEach((sheet) => {
        try {
          const cssRules = [...sheet.cssRules].map((r) => r.cssText).join("");
          const style = pipWin.document.createElement("style");
          style.textContent = cssRules;
          pipWin.document.head.appendChild(style);
        } catch (e) {
          if (sheet.href) {
            const link = pipWin.document.createElement("link");
            link.rel = "stylesheet";
            link.href = sheet.href;
            pipWin.document.head.appendChild(link);
          }
        }
      });

      pipWin.document.body.classList.add("in-pip");
      pipWin.document.body.appendChild(pixelWindow);

      pipPlaceholder.style.display = "flex";
      pinBtn.textContent = "UNPIN";
      pinBtn.classList.add("pin-on");

      setTimeout(resizeCanvas, 50);

      pipWin.addEventListener("pagehide", () => {
        pipWin = null;
        appMount.appendChild(pixelWindow);
        pipPlaceholder.style.display = "none";
        pinBtn.textContent = "PIN TOP";
        pinBtn.classList.remove("pin-on");
        setTimeout(resizeCanvas, 50);
      });
      return;
    } catch (err) {
      console.warn("Doc PiP failed:", err);
    }
  }

  if (document.pictureInPictureEnabled && canvas.captureStream) {
    const video = document.getElementById("fallbackPipVideo");
    video.srcObject = canvas.captureStream(30);
    await video.play();
    await video.requestPictureInPicture();
    pinBtn.textContent = "PINNED(VIEW)";
    video.addEventListener(
      "leavepictureinpicture",
      () => {
        pinBtn.textContent = "PIN TOP";
      },
      { once: true },
    );
  } else {
    alert(
      "Always-on-Top Floating Window requires HTTPS (GitHub Pages) in Chrome, Edge, or Firefox!",
    );
  }
};

document.getElementById("returnTabBtn").onclick = () => {
  if (pipWin && !pipWin.closed) pipWin.close();
};

function renderLoop() {
  if (roomScreen.style.display === "flex") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const allChars = [];
    if (localPlayer) allChars.push(localPlayer);
    Object.values(remotePlayers).forEach((p) => allChars.push(p));

    allChars.sort((a, b) => a.y - b.y);
    allChars.forEach((c) => {
      c.update();
      c.draw(ctx);
    });
  }

  if (pipWin && !pipWin.closed) {
    pipWin.requestAnimationFrame(renderLoop);
  } else {
    requestAnimationFrame(renderLoop);
  }
}
requestAnimationFrame(renderLoop);

// ==========================================
// 8. DRAGGABLE DESKTOP WINDOW
// ==========================================
const winHeader = document.getElementById("win-header");
let isDragging = false,
  startX,
  startY,
  initLeft,
  initTop;

winHeader.addEventListener("mousedown", (e) => {
  if (
    pipWin ||
    window.innerWidth < 600 ||
    ["BUTTON", "SPAN"].includes(e.target.tagName)
  )
    return;
  isDragging = true;
  const rect = pixelWindow.getBoundingClientRect();
  startX = e.clientX;
  startY = e.clientY;
  initLeft = rect.left;
  initTop = rect.top;
  pixelWindow.style.bottom = "auto";
  pixelWindow.style.right = "auto";
  pixelWindow.style.left = `${initLeft}px`;
  pixelWindow.style.top = `${initTop}px`;
});

window.addEventListener("mousemove", (e) => {
  if (!isDragging) return;
  pixelWindow.style.left = `${initLeft + (e.clientX - startX)}px`;
  pixelWindow.style.top = `${initTop + (e.clientY - startY)}px`;
});
window.addEventListener("mouseup", () => (isDragging = false));
