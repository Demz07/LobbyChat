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
const SKINS = ["boy", "girl", "cat", "frog", "angel", "devil", "scarf", "snowman", "reindeer"];

// Generated, transparent character sprites. The drawn sprites remain as a
// fallback until the images have loaded (or if an asset is unavailable).
const characterImages = Object.fromEntries(SKINS.map(skin => {
  const image = new Image();
  image.src = `assets/characters/${skin}.png`;
  return [skin, image];
}));
const EMOTES = ["sit", "wave", "love", "mad", "dance", "sleep"];
const emoteImages = Object.fromEntries(EMOTES.map(emote => {
  const image = new Image();
  image.src = `assets/emotes/${emote}.png`;
  return [emote, image];
}));

// A 16 x 20 pixel base gives every character a shared silhouette, while the
// palettes, hairstyles and accessories make each outfit immediately distinct.
const CHARACTER_FRAME = [
  ".....111111.....",
  "...1122222211...",
  "..122222222221..",
  ".1222222222221..",
  ".1222222222221..",
  ".1222222222221..",
  ".1222222222221..",
  ".1222222222331..",
  "..12222222331...",
  "...111111111....",
  "....1444441.....",
  "...144444441....",
  "..14444444441...",
  "..14444445541...",
  "..14444445541...",
  "..11444445511...",
  "....1441141.....",
  "....1441141.....",
  "....111..11.....",
  "................",
];

const CHARACTER_PALETTES = {
  boy:      ["#f6c6a4", "#dc977f", "#61b4a9", "#438c86"],
  girl:     ["#f9cba8", "#e6a18e", "#ef8581", "#c85f6a"],
  cat:      ["#fcfaf0", "#b8c7d0", "#e5b878", "#c9905d"],
  frog:     ["#fcfaf0", "#b8c7d0", "#81bc78", "#599962"],
  angel:    ["#fcfaf0", "#b8c7d0", "#e6d9f3", "#b8a9d4"],
  devil:    ["#fcfaf0", "#b8c7d0", "#e8847d", "#bd5e62"],
  scarf:    ["#fcfaf0", "#b8c7d0", "#f6f5ec", "#bdcbd0"],
  snowman:  ["#fcfaf0", "#b8c7d0", "#f6f5ec", "#bdcbd0"],
  reindeer: ["#fcfaf0", "#b8c7d0", "#f6f5ec", "#bdcbd0"],
};

function drawPixelSprite(ctx, skin, options = {}) {
  const { pose = "idle", expression = "normal", bobY = 0, facing = 1, scale = 2.5 } = options;
  const image = characterImages[skin];
  if (image && image.complete && image.naturalWidth && image.naturalHeight) {
    // Animate the generated still sprite gently while keeping its feet planted.
    ctx.save();
    ctx.scale(facing, 1);
    ctx.translate(0, 6 * scale + Math.round(bobY));
    if (pose === "walk") ctx.rotate(-0.08);
    if (pose === "wave") ctx.rotate(0.12);
    const height = (pose === "sit" ? 19 : 24) * scale;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, -8 * scale, -height, 16 * scale, height);
    ctx.restore();
    return;
  }
  const colors = CHARACTER_PALETTES[skin] || CHARACTER_PALETTES.scarf;
  const palette = { "1": "#293548", "2": colors[0], "3": colors[1], "4": colors[2], "5": colors[3] };
  const frame = CHARACTER_FRAME.map(row => row.split(""));
  if (pose === "walk") {
    frame[16] = "..111441.1411...".split("");
    frame[17] = "..14411...1441..".split("");
    frame[18] = "..1111....1111..".split("");
  } else if (pose === "sit") {
    frame[16] = "..14444444441...".split("");
    frame[17] = "..14441144441...".split("");
    frame[18] = "..1111..11111...".split("");
  }
  ctx.save();
  ctx.scale(facing * scale, scale);
  const shift = pose === "idle" ? Math.round(bobY) : 0;
  const px = (x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(x - 8, y - 14 + (y < 10 ? shift : 0), w, h); };
  frame.forEach((row, y) => row.forEach((color, x) => {
    if (palette[color]) px(x, y, 1, 1, palette[color]);
  }));

  // Eyes, cheeks, collar and a small highlight add expression at pixel scale.
  const dark = "#293548";
  const eyeY = expression === "blink" || expression === "sleep" ? 6 : 5;
  px(4, eyeY, 1, expression === "normal" || expression === "mad" ? 2 : 1, dark);
  px(10, eyeY, 1, expression === "normal" || expression === "mad" ? 2 : 1, dark);
  if (expression === "mad") { px(3, 4, 2, 1, dark); px(10, 4, 2, 1, dark); }
  px(3, 7, 1, 1, "#eea7a2"); px(11, 7, 1, 1, "#eea7a2");
  px(7, 8, 1, 1, colors[1]);
  px(6, 10, 3, 1, "#fff9e8");
  px(6, 12, 1, 2, colors[3]);
  if (pose === "wave") { px(13, 9, 2, 1, dark); px(14, 7, 1, 3, dark); px(14, 8, 1, 1, colors[0]); }

  if (skin === "boy" || skin === "girl") {
    const hair = skin === "boy" ? "#80515a" : "#edbf58";
    const highlight = skin === "boy" ? "#b5766b" : "#ffe18a";
    px(3, 1, 9, 1, dark); px(2, 2, 11, 2, hair);
    px(2, 4, 3, 1, hair); px(5, 4, 2, 1, hair); px(10, 4, 3, 1, hair);
    px(4, 2, 5, 1, highlight);
    if (skin === "girl") { px(1, 2, 2, 6, dark); px(1, 3, 1, 4, hair); px(11, 2, 2, 2, "#e9827d"); }
  } else if (skin === "cat") {
    px(2, -1, 3, 3, dark); px(10, -1, 3, 3, dark);
    px(3, 0, 1, 2, "#ef9a9b"); px(11, 0, 1, 2, "#ef9a9b");
    px(13, 14, 1, 3, dark); px(14, 12, 1, 3, dark);
  } else if (skin === "frog") {
    px(2, -1, 4, 3, dark); px(9, -1, 4, 3, dark);
    px(3, 0, 2, 2, "#87cb7a"); px(10, 0, 2, 2, "#87cb7a");
    px(4, 0, 1, 1, dark); px(10, 0, 1, 1, dark); px(3, 2, 9, 1, "#87cb7a");
  } else if (skin === "angel") {
    px(4, -3, 7, 1, dark); px(3, -2, 9, 1, "#e6ae51"); px(5, -2, 5, 1, "#ffeb95");
  } else if (skin === "devil") {
    px(2, -2, 2, 4, dark); px(11, -2, 2, 4, dark);
    px(2, -2, 1, 3, "#dd6b6b"); px(12, -2, 1, 3, "#dd6b6b");
  } else if (skin === "scarf" || skin === "snowman") {
    px(3, 9, 9, 2, "#9f3e59"); px(4, 9, 7, 1, "#e17c85");
    if (skin === "scarf") px(4, 11, 2, 4, "#9f3e59");
    else { px(7, 7, 4, 1, "#ef9a4c"); px(8, 12, 1, 1, dark); px(8, 15, 1, 1, dark); }
  } else if (skin === "reindeer") {
    px(3, -3, 1, 4, dark); px(1, -2, 3, 1, dark); px(11, -3, 1, 4, dark); px(11, -2, 3, 1, dark);
    px(7, 7, 2, 2, "#cf5962");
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
    ctx.fillStyle = "#6c947d88";
    ctx.fillRect(-14, 14 - Math.round(offsetY), 28, 5);

    // Name Tag below feet
    ctx.font = '8px "Silkscreen", monospace';
    ctx.textAlign = "center";
    const nameWidth = ctx.measureText(this.name).width + 10;
    ctx.fillStyle = "#293548";
    ctx.fillRect(-nameWidth / 2, 19 - Math.round(offsetY), nameWidth, 13);
    ctx.fillStyle = "#fff9e8";
    ctx.fillText(this.name, 0, 28 - Math.round(offsetY));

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
    const floatY = -64 - Math.sin(this.idleTick * 0.12) * 4;
    ctx.font = '12px "Silkscreen", monospace';
    ctx.textAlign = "center";

    const image = emoteImages[this.emote];
    if (image && image.complete && image.naturalWidth && image.naturalHeight) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(image, -12, floatY - 20, 24, 24);
    } else if (this.emote === "sit") {
      ctx.fillStyle = "#64748b";
      ctx.fillText("SIT", 0, floatY);
    } else if (this.emote === "love") {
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
    const by = -90;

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
let environment = "meadow";
const ENVIRONMENTS = ["meadow", "garden", "snow"];
const environmentSelect = document.getElementById("environmentSelect");

function setEnvironment(value) {
  if (!ENVIRONMENTS.includes(value)) return;
  environment = value;
  environmentSelect.value = value;
  document.getElementById("environmentName").textContent = value === "snow" ? "SNOW DAY" : value.toUpperCase();
}
environmentSelect.addEventListener("change", () => {
  if (!isHost || !localPlayer) return;
  setEnvironment(environmentSelect.value);
  broadcastToGuests({ type: "environment", environment });
});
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
  document.getElementById("environment-control").style.display = isHost ? "block" : "none";
  document.getElementById("environment-guest").style.display = isHost ? "none" : "block";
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
      if (hostConns[pid] !== conn) return;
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
  if (!d || typeof d !== "object") return;
  if (d.type === "join") {
    // Capacity must also be checked here: several connections can open before joining.
    if (!hostConns[pid] && roomMode === "1on1" && Object.keys(hostConns).length >= 1) {
      conn.send({ type: "room_full" });
      setTimeout(() => conn.close(), 300);
      return;
    }
    if (hostConns[pid]) return;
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

    conn.send({ type: "welcome", mode: roomMode, environment, players: playersSnapshot });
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

    let welcomed = false;
    const timeout = setTimeout(() => {
      if (!welcomed) {
        menuStatus.style.color = "#ef4444";
        menuStatus.textContent = "ROOM NOT FOUND!";
        if (activePeer) activePeer.destroy();
        localPlayer = null;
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
      if (d.type === "room_full") {
        clearTimeout(timeout);
        menuStatus.style.color = "#ef4444";
        menuStatus.textContent = "ROOM IS FULL (1v1 MAX 2)!";
        activePeer.destroy();
        localPlayer = null;
        return;
      }

      if (d.type === "welcome") {
        welcomed = true;
        clearTimeout(timeout);
        roomMode = d.mode;
        setEnvironment(d.environment || "meadow");
        window.history.replaceState({}, "", `?room=${roomId}`);
        enterRoomUI();
        d.players.forEach((p) => {
          const ch = new Character(p.id, p.name, p.skin, p.x, p.y);
          if (p.emote) ch.triggerEmote(p.emote);
          remotePlayers[p.id] = ch;
        });
        updateHeaderInfo();
      } else if (d.type === "environment") {
        setEnvironment(d.environment);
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

    guestConn.on("close", () => {
      clearTimeout(timeout);
      if (welcomed) leaveRoom();
      else {
        localPlayer = null;
        if (activePeer) activePeer.destroy();
      }
    });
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

// Generated world art is preloaded locally; the procedural version below is a
// fallback if an image is unavailable (including while it is still loading).
const worldImages = Object.fromEntries(["meadow", "garden", "snow"].map(world => {
  const image = new Image();
  image.src = `assets/${world}-world.png?v=fountain1`;
  return [world, image];
}));

// Source coordinates of each fountain's water basin in the 1024px artwork.
// The fountains all sit in the bottom-right nine-slice, so this mapping keeps
// the overlay anchored to the artwork as the viewport changes aspect ratio.
const FOUNTAIN_CENTERS = {
  meadow: { x: 872 / 1024, y: 897 / 1024 },
  garden: { x: 867 / 1024, y: 885 / 1024 },
  snow: { x: 866 / 1024, y: 884 / 1024 },
};

function fountainPosition(width, height, world) {
  const center = FOUNTAIN_CENTERS[world] || FOUNTAIN_CENTERS.meadow;
  const unit = Math.min(width, height) / 1024;
  return { x: width - (1 - center.x) * 1024 * unit,
    y: height - (1 - center.y) * 1024 * unit, unit };
}

// Small pixel glints and droplets cycle over the fixed water, not the scenery.
function drawFountainWater(ctx, width, height, world, time = 0) {
  const { x, y, unit } = fountainPosition(width, height, world);
  const phase = Math.floor(time / 240) % 4;
  const rect = (dx, dy, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x + dx * unit), Math.round(y + dy * unit),
      Math.max(1, Math.round(w * unit)), Math.max(1, Math.round(h * unit)));
  };
  const ripple = [
    [[-29, 3, 13, 4], [17, 12, 9, 4]],
    [[-25, 7, 10, 4], [20, 6, 12, 4]],
    [[-20, 12, 13, 4], [16, 2, 9, 4]],
    [[-26, 7, 10, 4], [20, 9, 12, 4]],
  ][phase];
  ripple.forEach(([dx, dy, w, h]) => rect(dx, dy, w, h, "#a5f3e2"));
  // A little spray jumps above the spout and back down again.
  rect(-4, -43 - [0, 5, 9, 4][phase], 6, 6, "#daf9eb");
  rect(phase % 2 ? 13 : -17, -28 - [3, 8, 3, 0][phase], 5, 5, "#80dfd5");
}

function drawEnvironment(ctx, width, height, world, time = 0) {
  const image = worldImages[world];
  if (image && image.complete && image.naturalWidth && image.naturalHeight) {
    // Nine slices keep trees and the fountain proportionate on tall and wide screens.
    const sx = [0, image.naturalWidth * .21, image.naturalWidth * .79, image.naturalWidth];
    const sy = [0, image.naturalHeight * .21, image.naturalHeight * .79, image.naturalHeight];
    const edge = Math.min(width, height) * .21;
    const dx = [0, edge, width - edge, width];
    const dy = [0, edge, height - edge, height];
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
      ctx.drawImage(image, sx[x], sy[y], sx[x + 1] - sx[x], sy[y + 1] - sy[y],
        dx[x], dy[y], dx[x + 1] - dx[x], dy[y + 1] - dy[y]);
    }
    ctx.restore();
    drawFountainWater(ctx, width, height, world, time);
    return;
  }
  const palettes = {
    meadow: { ground: "#c4e3a8", tile: "#b8d99e", dark: "#519c6c", light: "#80c984", trunk: "#b77f68", flower: "#f5e6a1" },
    garden: { ground: "#e4d8aa", tile: "#dace9e", dark: "#588f67", light: "#8dbb7b", trunk: "#aa725e", flower: "#ed9a9d" },
    snow: { ground: "#e4f0e9", tile: "#d9e9e5", dark: "#538c84", light: "#8ec6ad", trunk: "#a57b6b", flower: "#ffffff" },
  };
  const p = palettes[world] || palettes.meadow;
  ctx.fillStyle = p.ground;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = p.tile;
  const tile = 32;
  for (let y = 0; y < height; y += tile) {
    for (let x = 0; x < width; x += tile) {
      if ((x / tile + y / tile) % 2 === 0) ctx.fillRect(x, y, tile, tile);
    }
  }
  // Deterministic decoration, mostly along the edges, leaving a clear play area.
  const pixel = (x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
  function tree(x, y, size = 4) {
    const rect = (a, b, w, h, color) => pixel(x + a * size, y + b * size, w * size, h * size, color);
    rect(2, 11, 6, 1, "#8baa91");
    rect(4, 7, 2, 4, "#36484a"); rect(4, 7, 2, 3, p.trunk);
    rect(2, 1, 6, 1, "#36484a"); rect(1, 2, 8, 6, "#36484a"); rect(2, 8, 6, 1, "#36484a");
    rect(2, 2, 6, 5, p.dark); rect(4, 2, 4, 5, p.light); rect(3, 7, 4, 1, p.light);
    rect(5, 3, 1, 1, world === "snow" ? "#ffffff" : "#a7da96");
  }
  function plant(x, y, flower) {
    pixel(x + 4, y + 5, 3, 8, p.dark); pixel(x, y + 6, 4, 3, p.dark); pixel(x + 7, y + 8, 4, 3, p.dark);
    pixel(x + 1, y + 5, 3, 2, p.light); pixel(x + 7, y + 7, 3, 2, p.light);
    if (flower) { pixel(x + 2, y + 1, 7, 5, p.flower); pixel(x + 4, y + 2, 3, 3, "#dfad65"); }
  }
  tree(8, 58, 3); tree(Math.max(8, width - 42), 90, 3);
  tree(12, Math.max(130, height - 80), 3); tree(Math.max(10, width - 48), Math.max(150, height - 74), 4);
  for (let i = 0; i < 18; i++) {
    const x = (i * 79 + 17) % Math.max(width - 12, 1);
    const y = 60 + (i * 113 + 19) % Math.max(height - 75, 1);
    if (x < width * .22 || x > width * .78 || y > height * .82) plant(x, y, i % 3 === 0);
  }
  // Procedural fallback fountain while the image loads or if it fails.
  const { x: cx, y: cy, unit } = fountainPosition(width, height, world);
  const fountainRect = (x, y, w, h, color) =>
    pixel(cx + x * unit, cy + y * unit, Math.max(1, w * unit), Math.max(1, h * unit), color);
  fountainRect(-55, -30, 110, 85, "#354c54");
  fountainRect(-48, -24, 96, 70, "#e7e2cc");
  fountainRect(-39, -18, 78, 50, "#4ba6a6");
  fountainRect(-29, -10, 58, 34, "#69c9bc");
  fountainRect(-9, -45, 18, 37, "#398d94");
  drawFountainWater(ctx, width, height, world, time);
}

function renderLoop(time = 0) {
  // Animate Menu Preview (Idle Breathing & Blinking)
  if (menuScreen.style.display !== "none") {
    previewTick++;
    pCtx.clearRect(0, 0, 96, 96);
    pCtx.save();
    pCtx.translate(48, 60);
    const expr = previewTick % 180 > 170 ? "blink" : "normal";
    const bob = Math.floor(previewTick / 32) % 2 === 1 ? 0.6 : 0;
    drawPixelSprite(pCtx, selectedSkin, {
      pose: "idle",
      expression: expr,
      bobY: bob,
      facing: 1,
      scale: 3.5,
    });
    pCtx.restore();
  }

  // Render Lobby Room
  if (roomScreen.style.display === "flex") {
    drawEnvironment(ctx, canvas.width, canvas.height, environment, time);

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
