// ==========================================
// 1. NETWORK & TURN/STUN CONFIG
// ==========================================
const DEFAULT_ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
];

// OPTIONAL (For strict school/office Wi-Fi or mobile carrier CGNAT):
// Get a free Metered TURN API key (https://www.metered.ca/stun-turn) and paste URL here:
const TURN_API_URL = "";

async function getPeerConfig() {
  let iceServers = [...DEFAULT_ICE_SERVERS];
  if (TURN_API_URL) {
    try {
      const res = await fetch(TURN_API_URL);
      const turnServers = await res.json();
      if (Array.isArray(turnServers))
        iceServers = [...iceServers, ...turnServers];
    } catch (e) {
      console.warn("Could not fetch TURN servers, falling back to STUN:", e);
    }
  }
  return { debug: 1, config: { iceServers } };
}

// ==========================================
// 2. PIXEL SPRITES, SKINS & ANIMATIONS
// ==========================================
// 0: empty, 1: black outline, 2: white body, 3: shadow (#b5b4ce), 6: blush/accent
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

// Sitting cute pose (^ ^) inspired by reference sprite
const SPRITE_SIT = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0],
  [0, 0, 1, 2, 2, 2, 2, 2, 1, 0, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 0, 0],
  [0, 1, 2, 1, 2, 2, 2, 1, 2, 1, 0, 0],
  [0, 1, 1, 2, 1, 2, 1, 2, 1, 1, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 0, 0],
  [0, 0, 1, 2, 2, 2, 2, 2, 1, 0, 0, 0],
  [0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0],
  [0, 0, 1, 2, 2, 2, 2, 2, 1, 0, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 3, 3, 1, 0, 0],
  [0, 1, 2, 2, 2, 1, 3, 3, 1, 0, 0, 0],
  [0, 1, 1, 1, 1, 0, 1, 1, 0, 0, 0, 0],
];

// Wave pose (arm raised)
const SPRITE_WAVE = [
  [0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0],
  [0, 0, 1, 2, 2, 2, 2, 2, 1, 0, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 0, 0],
  [0, 1, 2, 1, 2, 2, 2, 1, 2, 1, 0, 0],
  [0, 1, 2, 1, 2, 2, 2, 1, 2, 1, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 0, 0],
  [0, 0, 1, 2, 2, 2, 2, 2, 1, 0, 1, 1],
  [0, 0, 0, 1, 1, 1, 1, 1, 0, 1, 2, 1],
  [0, 0, 1, 2, 2, 2, 2, 2, 1, 2, 1, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 1, 1, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 2, 3, 1, 0, 0],
  [0, 1, 2, 2, 2, 2, 2, 3, 3, 1, 0, 0],
  [0, 0, 1, 2, 2, 1, 1, 3, 1, 0, 0, 0],
  [0, 0, 1, 1, 1, 0, 1, 1, 0, 0, 0, 0],
];

const SKINS = ["boy", "girl", "cat", "frog", "angel", "devil"];

const COLOR_MAP = {
  1: "#000000",
  2: "#ffffff",
  3: "#b5b4ce",
};

// Draws pixel character + skin accessory + dynamic facial expressions
function drawPixelSprite(ctx, skin, options = {}) {
  const {
    pose = "idle", // 'idle' | 'walk' | 'sit' | 'wave'
    expression = "normal", // 'normal' | 'blink' | 'mad' | 'sleep' | 'happy'
    bobY = 0, // 0 or 1 for breathing idle
    facing = 1,
    scale = 2.5,
  } = options;

  let base = SPRITE_IDLE;
  if (pose === "walk") base = SPRITE_WALK;
  else if (pose === "sit") base = SPRITE_SIT;
  else if (pose === "wave") base = SPRITE_WAVE;

  const frame = base.map((r) => [...r]);

  // Apply facial expression overrides on standing frames
  if (pose !== "sit") {
    if (expression === "blink" || expression === "sleep") {
      frame[3][3] = 2;
      frame[3][7] = 2;
      frame[4][3] = 1;
      frame[4][7] = 1;
    } else if (expression === "mad") {
      // Squinting angry eyes (> <) like reference sprite row 2 col 3
      frame[3][3] = 1;
      frame[3][4] = 2;
      frame[3][7] = 2;
      frame[3][8] = 1;
      frame[4][3] = 2;
      frame[4][4] = 1;
      frame[4][7] = 1;
      frame[4][8] = 2;
    } else if (expression === "happy") {
      frame[3][3] = 1;
      frame[4][3] = 2;
      frame[3][7] = 1;
      frame[4][7] = 2;
    }
  }

  ctx.save();
  ctx.scale(facing * scale, scale);

  const h = frame.length;
  const w = frame[0].length;
  const headTopRow = pose === "sit" ? 2 : 0;
  const oy = pose === "idle" ? bobY : 0;

  // Draw base body pixels
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const p = frame[r][c];
      if (p !== 0) {
        ctx.fillStyle = COLOR_MAP[p];
        const rowShift = r < 8 && pose === "idle" ? oy : 0;
        ctx.fillRect(c - w / 2, r - h + 6 + rowShift, 1, 1);
      }
    }
  }

  // Draw Skin Accessory relative to head top
  const hx = -w / 2;
  const hy = headTopRow - h + 6 + (pose === "idle" ? oy : 0);

  if (skin === "boy") {
    // Cyan Cap
    ctx.fillStyle = "#0ea5e9";
    ctx.fillRect(hx + 3, hy, 5, 1);
    ctx.fillRect(hx + 2, hy + 1, 6, 1);
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(hx + 7, hy + 1, 3, 1); // cap brim
  } else if (skin === "girl") {
    // Pink Bow
    ctx.fillStyle = "#f43f5e";
    ctx.fillRect(hx + 6, hy - 1, 2, 2);
    ctx.fillRect(hx + 8, hy, 2, 2);
    ctx.fillStyle = "#be123c";
    ctx.fillRect(hx + 7, hy, 1, 1);
  } else if (skin === "cat") {
    // Cat Ears & Tail
    ctx.fillStyle = "#111111";
    ctx.fillRect(hx + 2, hy - 2, 2, 2);
    ctx.fillRect(hx + 7, hy - 2, 2, 2);
    ctx.fillStyle = "#fda4af"; // pink inner ear
    ctx.fillRect(hx + 2, hy - 1, 1, 1);
    ctx.fillRect(hx + 8, hy - 1, 1, 1);
    // Cute tail
    ctx.fillStyle = "#111111";
    ctx.fillRect(hx - 1, hy + 11, 1, 2);
    ctx.fillRect(hx - 2, hy + 9, 1, 2);
  } else if (skin === "frog") {
    // Green Frog Hood + Bulging Eyes
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(hx + 2, hy - 1, 7, 2);
    ctx.fillRect(hx + 2, hy - 2, 2, 1);
    ctx.fillRect(hx + 7, hy - 2, 2, 1);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(hx + 2, hy - 1, 2, 1);
    ctx.fillRect(hx + 7, hy - 1, 2, 1);
    ctx.fillStyle = "#000000";
    ctx.fillRect(hx + 3, hy - 1, 1, 1);
    ctx.fillRect(hx + 7, hy - 1, 1, 1);
  } else if (skin === "angel") {
    // Floating Golden Halo
    ctx.fillStyle = "#facc15";
    ctx.fillRect(hx + 3, hy - 3, 5, 1);
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(hx + 4, hy - 3, 3, 1);
  } else if (skin === "devil") {
    // Red Devil Horns & Tail
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(hx + 2, hy - 2, 1, 2);
    ctx.fillRect(hx + 8, hy - 2, 1, 2);
    ctx.fillRect(hx + 1, hy - 3, 1, 1);
    ctx.fillRect(hx + 9, hy - 3, 1, 1);
    // Tail
    ctx.fillRect(hx - 1, hy + 11, 1, 1);
    ctx.fillRect(hx - 2, hy + 10, 1, 1);
    ctx.fillRect(hx - 3, hy + 9, 2, 1);
  }

  ctx.restore();
}

class Character {
  constructor(id, name, skin, x, y) {
    this.id = id;
    this.name = name || "PLAYER";
    this.skin = skin || "boy";
    this.x = x;
    this.y = y;
    this.tx = x;
    this.ty = y;
    this.facing = 1;
    this.animTimer = 0;
    this.idleTick = 0;
    this.emote = null; // null | 'sit' | 'wave' | 'love' | 'mad' | 'dance' | 'sleep'
    this.emoteTimer = 0;
    this.bubbleText = "";
    this.bubbleTimer = 0;
  }

  speak(text) {
    this.bubbleText = text;
    this.bubbleTimer = 240;
  }

  triggerEmote(emoteName) {
    if (
      this.emote === emoteName &&
      ["sit", "sleep", "dance"].includes(emoteName)
    ) {
      this.emote = null;
      this.emoteTimer = 0;
      return;
    }
    this.emote = emoteName;
    // 'sit', 'sleep', 'dance' persist until cancelled or moved; burst emotes auto-clear
    this.emoteTimer = ["sit", "sleep", "dance"].includes(emoteName)
      ? 999999
      : 160;
  }

  update() {
    const dx = this.tx - this.x;
    const dy = this.ty - this.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 2) {
      // Moving cancels persistent emotes
      if (this.emote) {
        this.emote = null;
        this.emoteTimer = 0;
      }
      this.x += (dx / dist) * 2.2;
      this.y += (dy / dist) * 2.2;
      this.animTimer++;
      if (dx !== 0) this.facing = dx > 0 ? 1 : -1;
    } else {
      this.animTimer = 0;
      this.idleTick++;
    }

    if (this.emoteTimer > 0) {
      this.emoteTimer--;
      if (this.emoteTimer === 0) this.emote = null;
    }

    if (this.bubbleTimer > 0) this.bubbleTimer--;
  }

  draw(ctx) {
    ctx.save();
    let offsetX = 0;
    let offsetY = 0;
    let pose = "idle";
    let expression = "normal";
    let bobY = 0;

    const isMoving = Math.hypot(this.tx - this.x, this.ty - this.y) > 2;

    if (isMoving) {
      pose = Math.floor(this.animTimer / 8) % 2 === 1 ? "walk" : "idle";
    } else {
      // Natural Idle Blink + Subtle Breathing
      const blinkCycle = this.idleTick % 190;
      if (blinkCycle > 180) expression = "blink";
      if (Math.floor(this.idleTick / 32) % 2 === 1) bobY = 0.6;

      // Active Emote Overrides
      if (this.emote === "sit") {
        pose = "sit";
      } else if (this.emote === "wave") {
        pose = Math.floor(this.idleTick / 10) % 2 === 0 ? "wave" : "idle";
        expression = "happy";
      } else if (this.emote === "love") {
        expression = "happy";
        offsetY = -Math.abs(Math.sin(this.idleTick * 0.2)) * 12;
      } else if (this.emote === "mad") {
        expression = "mad";
        offsetX = this.idleTick % 4 < 2 ? -1 : 1;
      } else if (this.emote === "dance") {
        pose = Math.floor(this.idleTick / 10) % 2 === 0 ? "walk" : "wave";
        offsetY = Math.floor(this.idleTick / 10) % 2 === 0 ? -3 : 0;
        if (this.idleTick % 24 === 0) this.facing *= -1;
      } else if (this.emote === "sleep") {
        pose = "sit";
        expression = "sleep";
      }
    }

    ctx.translate(Math.round(this.x + offsetX), Math.round(this.y + offsetY));

    // Ground Shadow (shrinks slightly if jumping)
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(-12, 14 - Math.round(offsetY), 24, 6);

    // Name Tag below feet
    ctx.font = '8px "Silkscreen", monospace';
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "center";
    ctx.fillText(this.name, 0, 29 - Math.round(offsetY));

    drawPixelSprite(ctx, this.skin, {
      pose,
      expression,
      bobY,
      facing: this.facing,
      scale: 2.5,
    });

    // Floating Emote Particles
    if (this.emote && !isMoving) {
      this.drawEmoteParticle(ctx);
    }

    // Speech Bubble
    if (this.bubbleTimer > 0 && this.bubbleText) {
      this.drawSpeechBubble(ctx);
    }

    ctx.restore();
  }

  drawEmoteParticle(ctx) {
    ctx.save();
    const floatY = -36 - Math.sin(this.idleTick * 0.12) * 4;
    ctx.font = '12px "Silkscreen", monospace';
    ctx.textAlign = "center";

    if (this.emote === "love") {
      ctx.fillStyle = "#f43f5e";
      ctx.fillText("♥", 0, floatY);
    } else if (this.emote === "mad") {
      ctx.fillStyle = "#ef4444";
      ctx.fillText("💢", 14, -30 + (this.idleTick % 6 < 3 ? -1 : 1));
    } else if (this.emote === "dance") {
      ctx.fillStyle = "#0ea5e9";
      ctx.fillText("♪", Math.sin(this.idleTick * 0.15) * 14, floatY);
    } else if (this.emote === "sleep") {
      ctx.font = '10px "Silkscreen", monospace';
      ctx.fillStyle = "#64748b";
      const zY = -28 - (this.idleTick % 45) * 0.4;
      ctx.fillText("zZ", 12, zY);
    } else if (this.emote === "wave") {
      ctx.fillStyle = "#f59e0b";
      ctx.fillText("✦", 16, floatY + 6);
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
    const by = -52;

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
// 3. MENU & ANIMATED AVATAR PREVIEW
// ==========================================
let skinIndex = 0;
let selectedSkin = SKINS[skinIndex];
const previewCanvas = document.getElementById("previewCanvas");
const pCtx = previewCanvas.getContext("2d");
const skinLabel = document.getElementById("skinLabel");
const joinCodeInput = document.getElementById("joinCodeInput");
const menuStatus = document.getElementById("menuStatus");

let previewTick = 0;
function updatePreviewLabel() {
  selectedSkin = SKINS[skinIndex];
  skinLabel.textContent = selectedSkin.toUpperCase();
}
updatePreviewLabel();

document.getElementById("prevSkinBtn").onclick = () => {
  skinIndex = (skinIndex - 1 + SKINS.length) % SKINS.length;
  updatePreviewLabel();
};
document.getElementById("nextSkinBtn").onclick = () => {
  skinIndex = (skinIndex + 1) % SKINS.length;
  updatePreviewLabel();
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

let localStream = null;
let silentStream = null;
let isMuted = false;
const activeMediaCalls = {};
const audioEls = {};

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
      selectedSkin,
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
    remotePlayers[pid] = new Character(pid, d.name, d.skin, d.x, d.y);
    updateHeaderInfo();

    const playersSnapshot = [
      {
        id: myId,
        name: localPlayer.name,
        skin: localPlayer.skin,
        x: localPlayer.x,
        y: localPlayer.y,
        emote: localPlayer.emote,
      },
    ];
    Object.values(remotePlayers).forEach((p) => {
      if (p.id !== pid) {
        playersSnapshot.push({
          id: p.id,
          name: p.name,
          skin: p.skin,
          x: p.x,
          y: p.y,
          emote: p.emote,
        });
      }
    });

    conn.send({ type: "welcome", mode: roomMode, players: playersSnapshot });
    broadcastToGuests(
      {
        type: "player_joined",
        id: pid,
        name: d.name,
        skin: d.skin,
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
  } else if (d.type === "emote" && remotePlayers[pid]) {
    remotePlayers[pid].triggerEmote(d.emote);
    broadcastToGuests({ type: "emote", peerId: pid, emote: d.emote }, pid);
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
        skin: selectedSkin,
        x: startX,
        y: startY,
      });
      localPlayer = new Character(myId, myName, selectedSkin, startX, startY);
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
          const ch = new Character(p.id, p.name, p.skin, p.x, p.y);
          if (p.emote) ch.triggerEmote(p.emote);
          remotePlayers[p.id] = ch;
        });
        updateHeaderInfo();
      } else if (d.type === "player_joined") {
        remotePlayers[d.id] = new Character(d.id, d.name, d.skin, d.x, d.y);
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
      } else if (d.type === "emote" && remotePlayers[d.peerId]) {
        remotePlayers[d.peerId].triggerEmote(d.emote);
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
function getSilentAudioStream() {
  if (silentStream) return silentStream;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0;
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
    if (audio.paused && audio.srcObject) audio.play().catch(() => {});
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
  if (answerStream) call.answer(answerStream);
  else call.answer();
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
// 6. CANVAS, CHAT, EMOTES & RENDER LOOP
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

// Chat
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

// Emotes Tray
const emoteTray = document.getElementById("emote-tray");
const emoteToggleBtn = document.getElementById("emoteToggleBtn");

emoteToggleBtn.onclick = () => {
  emoteTray.classList.toggle("open");
};

document.querySelectorAll(".emote-btn").forEach((btn) => {
  btn.onclick = () => {
    unlockMobileAudio();
    if (!localPlayer) return;
    const em = btn.dataset.emote;
    localPlayer.triggerEmote(em);
    emoteTray.classList.remove("open");

    if (isHost) {
      broadcastToGuests({ type: "emote", peerId: myId, emote: em });
    } else if (guestConn && guestConn.open) {
      guestConn.send({ type: "emote", emote: em });
    }
  };
});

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
  // Animate Menu Preview (Idle Breathing & Blinking)
  if (menuScreen.style.display !== "none") {
    previewTick++;
    pCtx.clearRect(0, 0, 76, 76);
    pCtx.save();
    pCtx.translate(38, 48);
    const expr = previewTick % 180 > 170 ? "blink" : "normal";
    const bob = Math.floor(previewTick / 32) % 2 === 1 ? 0.6 : 0;
    drawPixelSprite(pCtx, selectedSkin, {
      pose: "idle",
      expression: expr,
      bobY: bob,
      facing: 1,
      scale: 3,
    });
    pCtx.restore();
  }

  // Render Lobby Room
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
