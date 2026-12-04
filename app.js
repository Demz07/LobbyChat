// Mobile browsers require a user gesture for fullscreen/orientation lock,
// and some do not support locking at all. Never trap users on those browsers.
const orientationPrompt = document.getElementById("orientationPrompt");
const orientationHelp = document.getElementById("orientationHelp");
const landscapeBtn = document.getElementById("landscapeBtn");
const portraitContinueBtn = document.getElementById("portraitContinueBtn");
const orientationAppMount = document.getElementById("app-mount");
const coarsePointer = window.matchMedia?.("(pointer: coarse)");
const portraitViewport = window.matchMedia?.("(orientation: portrait)");
let startupComplete = false;
let portraitDismissed = false;
let lockedLandscape = false;
let orientationPreviousFocus = null;

function physicalPortrait() {
  // Viewport orientation can flip when the on-screen keyboard opens. Prefer
  // the device orientation so typing in landscape doesn't reopen the prompt.
  const type = window.screen?.orientation?.type;
  if (typeof type === "string" && /^(portrait|landscape)/.test(type)) return type.startsWith("portrait");
  if (typeof window.orientation === "number") return Math.abs(window.orientation) % 180 === 0;
  return !!portraitViewport?.matches;
}
function updateOrientationPrompt() {
  if (!coarsePointer) return;
  const mobile = coarsePointer.matches;
  const portrait = physicalPortrait();
  document.body.classList.toggle("mobile-landscape", mobile && !portrait);
  if (!mobile || !portrait) portraitDismissed = false;
  const show = startupComplete && mobile && portrait && !portraitDismissed;
  const wasHidden = orientationPrompt.hidden;
  orientationPrompt.hidden = !show;
  orientationAppMount.inert = show;
  if (show) {
    const supportsLock = typeof window.screen?.orientation?.lock === "function";
    landscapeBtn.hidden = !supportsLock;
    orientationHelp.textContent = supportsLock
      ? "LofiChat feels best in landscape. Rotate your device, or try landscape mode."
      : "Rotate your phone sideways for the best view. Your browser does not support locking the screen.";
    if (wasHidden) { orientationPreviousFocus = document.activeElement; orientationPrompt.focus(); }
  } else if (!wasHidden && orientationPreviousFocus?.isConnected) {
    orientationPreviousFocus.focus();
    orientationPreviousFocus = null;
  }
}
function onMediaChange(query) {
  if (!query) return;
  if (query.addEventListener) query.addEventListener("change", updateOrientationPrompt);
  else if (query.addListener) query.addListener(updateOrientationPrompt);
}
onMediaChange(coarsePointer);
onMediaChange(portraitViewport);
window.screen?.orientation?.addEventListener?.("change", updateOrientationPrompt);
window.addEventListener("orientationchange", updateOrientationPrompt);
updateOrientationPrompt();
portraitContinueBtn.onclick = () => {
  portraitDismissed = true;
  updateOrientationPrompt();
};
landscapeBtn.onclick = async () => {
  let enteredFullscreen = false;
  try {
    const orientation = window.screen?.orientation;
    if (!orientation || typeof orientation.lock !== "function") throw new Error("Orientation lock unavailable");
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
      enteredFullscreen = true;
    }
    await orientation.lock("landscape");
    lockedLandscape = true;
    updateOrientationPrompt();
    if (!orientationPrompt.hidden) orientationHelp.textContent = "Landscape mode is on. Turn your phone sideways if needed.";
  } catch (_) {
    // If the browser refuses the lock, don't leave the user in fullscreen.
    if (enteredFullscreen && document.fullscreenElement && document.exitFullscreen) {
      try { await document.exitFullscreen(); } catch (_) { /* Browser owns fullscreen state. */ }
    }
    orientationHelp.textContent = "Could not lock the screen. Turn your phone sideways, or continue in portrait.";
  }
};
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && lockedLandscape) {
    try { window.screen?.orientation?.unlock?.(); } catch (_) { /* Browser controls orientation. */ }
    lockedLandscape = false;
  }
});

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
// 2. CHARACTERS
// ==========================================
// Display names are separate from the stable IDs exchanged between peers.
// Add future avatar choices here without changing existing room IDs.
const AVATARS = [
  { id: "boy", name: "Nightwave" },
  { id: "girl", name: "Rosewave" },
  { id: "mintwave", name: "Mintwave" },
  { id: "starwave", name: "Starwave" },
  { id: "naruto", name: "Naruto" },
  { id: "hinata", name: "Hinata" },
  { id: "neonwave", name: "Neonwave" },
  { id: "emberwave", name: "Emberwave" },
];
const SKINS = AVATARS.map(avatar => avatar.id);
const EMOTE_NAMES = ["heart", "happy", "sad", "angry"];
const EMOTE_DURATION_MS = 2400;
const emoteImages = Object.fromEntries(EMOTE_NAMES.map(name => {
  const image = new Image();
  image.src = `assets/emotes/${name}.png`;
  return [name, image];
}));
// The supplied Boy frames share a transparent 256px canvas. Keep a common
// crop and baseline across idle and walk, preserving every original frame.
const BOY_IDLE_FRAME_MS = 150;
const GIRL_IDLE_FRAME_MS = 150;
const MINTWAVE_IDLE_FRAME_MS = 150;
const STARWAVE_IDLE_FRAME_MS = 150;
const NARUTO_IDLE_FRAME_MS = 150;
const HINATA_IDLE_FRAME_MS = 150;
const NEONWAVE_IDLE_FRAME_MS = 150;
const EMBERWAVE_IDLE_FRAME_MS = 150;
const BOY_WALK_FRAME_MS = 110;
const GIRL_WALK_FRAME_MS = 110;
const MINTWAVE_WALK_FRAME_MS = 110;
const STARWAVE_WALK_FRAME_MS = 110;
const NARUTO_WALK_FRAME_MS = 110;
const HINATA_WALK_FRAME_MS = 110;
const NEONWAVE_WALK_FRAME_MS = 110;
const EMBERWAVE_WALK_FRAME_MS = 110;
// A full nine-frame cycle lasts 990ms, matching Hinata's right walk.
const HINATA_LEFT_WALK_FRAME_MS = 110;
const boyIdleFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/boy/idle-${index}.png`;
  return image;
});
const boyWalkFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/boy/walk-${index}.png`;
  return image;
});
const girlIdleFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/girl/idle-${index}.png`;
  return image;
});
const girlWalkFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/girl/walk-right-${index}.png`;
  return image;
});
// Rosewave's left walk uses the supplied artwork, not a mirrored right walk.
const girlWalkLeftFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/girl/walk-left-${index}.png`;
  return image;
});
// Mintwave keeps a separate still as a loading fallback and picker portrait.
const mintwaveIdleFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/mintwave/idle-${index}.png`;
  return image;
});
// Mintwave uses separate supplied frames for both walking directions.
const mintwaveWalkFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/mintwave/walk-right-${index}.png`;
  return image;
});
const mintwaveWalkLeftFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/mintwave/walk-left-${index}.png`;
  return image;
});
// Starwave keeps a separate still as a loading fallback and picker portrait.
const starwaveIdleFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/starwave/idle-${index}.png`;
  return image;
});
const starwaveWalkFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/starwave/walk-${index}.png`;
  return image;
});
// Starwave's left walk has its own artwork; the existing walk faces right.
const starwaveWalkLeftFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/starwave/walk-left-${index}.png`;
  return image;
});
// Keep Naruto’s front-facing idle and two supplied walking directions separate.
const narutoIdleFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/naruto/idle-${index}.png`;
  return image;
});
const narutoWalkRightFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  // Play the supplied right-walk sequence backwards without mirroring the art.
  image.src = `assets/frames/naruto/walk-right-v2-${8 - index}.png`;
  return image;
});
const narutoWalkLeftFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/naruto/walk-left-${index}.png`;
  return image;
});
// Hinata has separate idle, right-facing and left-facing artwork.
const hinataIdleFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/hinata/idle-${index}.png`;
  return image;
});
const hinataWalkRightFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/hinata/walk-right-${index}.png`;
  return image;
});
const hinataWalkLeftFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/hinata/walk-left-png-${index}.png`;
  return image;
});
// Supplied idle frames share a fixed crop and remain separate from the picker still.
const neonwaveIdleFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/neonwave/idle-${index}.png`;
  return image;
});
// Neonwave's walking directions use their own supplied artwork, never mirrored.
const neonwaveWalkRightFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/neonwave/walk-right-${index}.png`;
  return image;
});
const neonwaveWalkLeftFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/neonwave/walk-left-${index}.png`;
  return image;
});
// The first supplied idle frame is also Emberwave's still portrait.
const emberwaveIdleFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/emberwave/idle-${index}.png`;
  return image;
});
// Emberwave uses separately supplied walking directions without mirroring.
const emberwaveWalkRightFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/emberwave/walk-right-${index}.png`;
  return image;
});
const emberwaveWalkLeftFrames = Array.from({ length: 9 }, (_, index) => {
  const image = new Image();
  image.src = `assets/frames/emberwave/walk-left-${index}.png`;
  return image;
});
const characterImages = {
  boy: boyIdleFrames[0],
  girl: girlIdleFrames[0],
  mintwave: new Image(),
  starwave: new Image(),
  naruto: new Image(),
  hinata: new Image(),
  neonwave: new Image(),
  emberwave: emberwaveIdleFrames[0],
};
// Mintwave keeps her original still for the picker and while frames load.
characterImages.mintwave.src = "assets/mintwave.png";
// Starwave keeps his original still for the picker and while frames load.
characterImages.starwave.src = "assets/starwave.png";
// The original stills remain in the picker and serve as animation fallbacks.
characterImages.naruto.src = "assets/naruto.png";
characterImages.hinata.src = "assets/hinata.png";
// Neonwave keeps the supplied still for the picker and animation fallback.
characterImages.neonwave.src = "assets/neonwave.png";
// Picker portraits are separate from the in-room sprites.
const boyPreviewImage = new Image();
boyPreviewImage.src = "assets/boy-preview.png";
const girlPreviewImage = new Image();
girlPreviewImage.src = "assets/girl-preview.png";
const PICKER_PORTRAITS = {
  boy: { image: boyPreviewImage, crop: [306, 112, 613, 1080] },
  girl: { image: girlPreviewImage, crop: [272, 13, 692, 1241] },
  mintwave: { image: characterImages.mintwave, crop: [41, 0, 176, 256] },
  starwave: { image: characterImages.starwave, crop: [146, 11, 283, 580] },
  naruto: { image: characterImages.naruto, crop: [262, 13, 480, 1015] },
  hinata: { image: characterImages.hinata, crop: [542, 82, 1025, 1925] },
  neonwave: { image: characterImages.neonwave, crop: [223, 18, 612, 988] },
  emberwave: { image: emberwaveIdleFrames[0], crop: [60, 2, 132, 252] },
};

function drawPixelSprite(ctx, skin, options = {}) {
  const { facing = 1, scale = 2.5, time = 0, idleTime = time, moving = false } = options;
  let image = characterImages[skin] || characterImages.boy;
  if (skin === "boy") {
    const frames = moving ? boyWalkFrames : boyIdleFrames;
    const frameMs = moving ? BOY_WALK_FRAME_MS : BOY_IDLE_FRAME_MS;
    const index = Math.floor(Math.max(0, moving ? time : idleTime) / frameMs) % frames.length;
    const frame = frames[index];
    if (frame.complete && frame.naturalWidth && frame.naturalHeight) image = frame;
  } else if (skin === "girl") {
    const idleIndex = Math.floor(Math.max(0, idleTime) / GIRL_IDLE_FRAME_MS) % girlIdleFrames.length;
    const idle = girlIdleFrames[idleIndex];
    if (idle.complete && idle.naturalWidth && idle.naturalHeight) image = idle;
    if (moving) {
      const frames = facing < 0 ? girlWalkLeftFrames : girlWalkFrames;
      const index = Math.floor(Math.max(0, time) / GIRL_WALK_FRAME_MS) % frames.length;
      const frame = frames[index];
      if (frame.complete && frame.naturalWidth && frame.naturalHeight) image = frame;
    }
  } else if (skin === "mintwave") {
    const idleIndex = Math.floor(Math.max(0, idleTime) / MINTWAVE_IDLE_FRAME_MS) % mintwaveIdleFrames.length;
    const idle = mintwaveIdleFrames[idleIndex];
    if (idle.complete && idle.naturalWidth && idle.naturalHeight) image = idle;
    if (moving) {
      const frames = facing < 0 ? mintwaveWalkLeftFrames : mintwaveWalkFrames;
      const index = Math.floor(Math.max(0, time) / MINTWAVE_WALK_FRAME_MS) % frames.length;
      const frame = frames[index];
      if (frame.complete && frame.naturalWidth && frame.naturalHeight) image = frame;
    }
  } else if (skin === "starwave") {
    const idleIndex = Math.floor(Math.max(0, idleTime) / STARWAVE_IDLE_FRAME_MS) % starwaveIdleFrames.length;
    const idle = starwaveIdleFrames[idleIndex];
    if (idle.complete && idle.naturalWidth && idle.naturalHeight) image = idle;
    if (moving) {
      const frames = facing < 0 ? starwaveWalkLeftFrames : starwaveWalkFrames;
      const index = Math.floor(Math.max(0, time) / STARWAVE_WALK_FRAME_MS) % frames.length;
      const frame = frames[index];
      if (frame.complete && frame.naturalWidth && frame.naturalHeight) image = frame;
    }
  } else if (skin === "naruto") {
    // Both walk directions have their own artwork to preserve outfit details.
    // Fall back to idle or the original portrait while frames load.
    const idleIndex = Math.floor(Math.max(0, idleTime) / NARUTO_IDLE_FRAME_MS) % narutoIdleFrames.length;
    const idle = narutoIdleFrames[idleIndex];
    if (idle.complete && idle.naturalWidth && idle.naturalHeight) image = idle;
    if (moving) {
      const frames = facing < 0 ? narutoWalkLeftFrames : narutoWalkRightFrames;
      const index = Math.floor(Math.max(0, time) / NARUTO_WALK_FRAME_MS) % frames.length;
      const frame = frames[index];
      if (frame.complete && frame.naturalWidth && frame.naturalHeight) image = frame;
    }
  } else if (skin === "hinata") {
    const idleIndex = Math.floor(Math.max(0, idleTime) / HINATA_IDLE_FRAME_MS) % hinataIdleFrames.length;
    const idle = hinataIdleFrames[idleIndex];
    if (idle.complete && idle.naturalWidth && idle.naturalHeight) image = idle;
    // Both walk directions use their own artwork; idle is the loading fallback.
    if (moving) {
      const frames = facing < 0 ? hinataWalkLeftFrames : hinataWalkRightFrames;
      const frameMs = facing < 0 ? HINATA_LEFT_WALK_FRAME_MS : HINATA_WALK_FRAME_MS;
      const index = Math.floor(Math.max(0, time) / frameMs) % frames.length;
      const frame = frames[index];
      if (frame.complete && frame.naturalWidth && frame.naturalHeight) image = frame;
    }
  } else if (skin === "neonwave") {
    if (!moving) {
      const index = Math.floor(Math.max(0, idleTime) / NEONWAVE_IDLE_FRAME_MS) % neonwaveIdleFrames.length;
      const idle = neonwaveIdleFrames[index];
      if (idle.complete && idle.naturalWidth && idle.naturalHeight) image = idle;
    } else if (facing !== 0) {
      const frames = facing < 0 ? neonwaveWalkLeftFrames : neonwaveWalkRightFrames;
      const index = Math.floor(Math.max(0, time) / NEONWAVE_WALK_FRAME_MS) % frames.length;
      const frame = frames[index];
      if (frame.complete && frame.naturalWidth && frame.naturalHeight) image = frame;
    }
  } else if (skin === "emberwave") {
    if (!moving) {
      const index = Math.floor(Math.max(0, idleTime) / EMBERWAVE_IDLE_FRAME_MS) % emberwaveIdleFrames.length;
      const idle = emberwaveIdleFrames[index];
      if (idle.complete && idle.naturalWidth && idle.naturalHeight) image = idle;
    } else if (facing !== 0) {
      const frames = facing < 0 ? emberwaveWalkLeftFrames : emberwaveWalkRightFrames;
      const index = Math.floor(Math.max(0, time) / EMBERWAVE_WALK_FRAME_MS) % frames.length;
      const frame = frames[index];
      if (frame.complete && frame.naturalWidth && frame.naturalHeight) image = frame;
    }
  }
  if (!image || !image.complete || !image.naturalWidth || !image.naturalHeight) return;
  ctx.save();
  // Only Nightwave mirrors the east-facing walk; the others use their own
  // left and right artwork without mirroring, including idle fallbacks.
  const forwardStill = skin === "girl" || skin === "mintwave" || skin === "starwave" || skin === "naruto" || skin === "hinata" || skin === "neonwave" || skin === "emberwave";
  ctx.scale(moving && !forwardStill ? facing : 1, 1);
  ctx.imageSmoothingEnabled = false;
  if (skin === "boy") {
    // Common union of the supplied idle and walk frames, with fixed baseline.
    const height = 15.3 * scale;
    const width = height * 135 / 236;
    ctx.drawImage(image, 61, 8, 135, 236,
      -width / 2, 4 * scale - height, width, height);
  } else if (skin === "starwave") {
    // Idle and walk frames share one crop and baseline. The separately sized portrait
    // is used as a fallback while the animation frames load.
    const height = 18.4 * scale;
    if (image === characterImages.starwave) {
      const width = height * 283 / 580;
      ctx.drawImage(image, 146, 11, 283, 580, -width / 2, 4 * scale - height, width, height);
    } else {
      const pixelScale = height / 256;
      ctx.drawImage(image, 61, 0, 137, 256, -67 * pixelScale, 4 * scale - height, 137 * pixelScale, height);
    }
  } else if (skin === "naruto" || skin === "hinata") {
    // Naruto is slightly taller; preserve the same height in every animation.
    const height = (skin === "naruto" ? 18.2 : 16.5) * scale;
    if (skin === "naruto" && image !== characterImages.naruto) {
      // Fixed union of idle and both walks; preserve center and baseline.
      const pixelScale = height / 253;
      ctx.drawImage(image, 64, 0, 126, 253, -64 * pixelScale, 4 * scale - height, 126 * pixelScale, height);
    } else if (skin === "hinata" && image !== characterImages.hinata) {
      // One crop across idle and both walks keeps her centered and on the floor.
      const pixelScale = height / 248;
      ctx.drawImage(image, 51, 5, 152, 248, -77 * pixelScale, 4 * scale - height, 152 * pixelScale, height);
    } else {
      // The supplied stills are kept as loading fallbacks.
      const [x, y, cropWidth, cropHeight] = PICKER_PORTRAITS[skin].crop;
      const width = height * cropWidth / cropHeight;
      ctx.drawImage(image, x, y, cropWidth, cropHeight, -width / 2, 4 * scale - height, width, height);
    }
  } else if (skin === "neonwave") {
    // Keep each supplied sequence consistently cropped and on the same floor.
    const [x, y, cropWidth, cropHeight] = image === characterImages.neonwave
      ? PICKER_PORTRAITS.neonwave.crop
      : moving ? (facing < 0 ? [64, 4, 125, 249] : [67, 4, 122, 251]) : [53, 6, 155, 244];
    const height = 17 * scale;
    const width = height * cropWidth / cropHeight;
    ctx.drawImage(image, x, y, cropWidth, cropHeight, -width / 2, 4 * scale - height, width, height);
  } else if (skin === "emberwave") {
    // Fixed crops for each sequence share the same height and floor anchor.
    const [x, y, cropWidth, cropHeight] = moving && image !== characterImages.emberwave
      ? (facing < 0 ? [67, 2, 128, 251] : [63, 4, 132, 248]) : [60, 2, 132, 252];
    const height = 16.5 * scale;
    const width = height * cropWidth / cropHeight;
    ctx.drawImage(image, x, y, cropWidth, cropHeight, -width / 2, 4 * scale - height, width, height);
  } else if (skin === "mintwave") {
    // The union of idle and both walks includes the left-facing hair.
    // Keep the original canvas center, height and common foot baseline.
    const height = 16.5 * scale;
    const pixelScale = height / 256;
    ctx.drawImage(image, 19, 0, 210, 256, -109 * pixelScale, 4 * scale - height, 210 * pixelScale, height);
  } else {
    // Rosewave's shared idle/walk bounds include both directions without
    // clipping her hair, preserving her height, canvas center and baseline.
    const height = 16.5 * scale;
    const pixelScale = height / 252;
    ctx.drawImage(image, 44, 0, 159, 252, -84 * pixelScale, 4 * scale - height, 159 * pixelScale, height);
  }
  ctx.restore();
}

// Animation phases are local visual state, not shared over the network. Start
// each browser at a random point and spread successive characters across the
// nine-frame idle cycle so same-skin players don't move in lockstep.
const IDLE_CYCLE_MS = 9 * 150;
let nextIdlePhase = Math.floor(Math.random() * IDLE_CYCLE_MS);
function takeIdlePhase() {
  const phase = nextIdlePhase;
  nextIdlePhase = (nextIdlePhase + 4 * 150) % IDLE_CYCLE_MS;
  return phase;
}

class Character {
  constructor(id, name, skin, x, y) {
    this.id = id;
    this.name = name || "PLAYER";
    this.skin = SKINS.includes(skin) ? skin : "boy";
    this.x = x;
    this.y = y;
    this.tx = x;
    this.ty = y;
    this.facing = 1;
    this.idlePhase = takeIdlePhase();
    // Advance Hinata's left walk with rendered movement, not wall-clock gaps.
    this.hinataLeftWalkTime = 0;
    this.hinataLeftWalkLastTime = null;
    this.bubbleText = "";
    this.bubbleTimer = 0;
    this.emote = null;
    this.emoteStartedAt = 0;
  }

  speak(text) {
    this.bubbleText = text;
    this.bubbleTimer = 240;
  }

  showEmote(name) {
    if (!EMOTE_NAMES.includes(name)) return false;
    this.emote = name;
    this.emoteStartedAt = Date.now();
    return true;
  }

  update() {
    const dx = this.tx - this.x;
    const dy = this.ty - this.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 2) {
      this.x += (dx / dist) * 2.2;
      this.y += (dy / dist) * 2.2;
      if (dx !== 0) this.facing = dx > 0 ? 1 : -1;
    }

    if (this.bubbleTimer > 0) this.bubbleTimer--;
  }

  draw(ctx, time = 0) {
    ctx.save();
    const scale = characterScale(canvas.height);
    ctx.translate(Math.round(this.x), Math.round(floorY(canvas.width, canvas.height)));

    // Ground shadow stays anchored beneath the sprite.
    ctx.fillStyle = "rgba(26, 24, 36, 0.22)";
    ctx.beginPath();
    ctx.ellipse(0, 4.15 * scale, 4.5 * scale, Math.max(1, 0.55 * scale), 0, 0, Math.PI * 2);
    ctx.fill();

    // Name Tag below feet
    ctx.font = '8px "Silkscreen", monospace';
    ctx.textAlign = "center";
    const nameWidth = ctx.measureText(this.name).width + 10;
    ctx.fillStyle = "#293548";
    ctx.fillRect(-nameWidth / 2, 4.9 * scale + 4, nameWidth, 13);
    ctx.fillStyle = "#fff9e8";
    ctx.fillText(this.name, 0, 4.9 * scale + 13);

    const moving = Math.hypot(this.tx - this.x, this.ty - this.y) > 2;
    const hinataWalkingLeft = this.skin === "hinata" && moving && this.facing < 0;
    if (hinataWalkingLeft) {
      if (this.hinataLeftWalkLastTime !== null) {
        // A slow or suspended render must not jump over animation frames.
        this.hinataLeftWalkTime += Math.min(HINATA_LEFT_WALK_FRAME_MS, Math.max(0, time - this.hinataLeftWalkLastTime));
      }
      this.hinataLeftWalkLastTime = time;
    } else {
      this.hinataLeftWalkTime = 0;
      this.hinataLeftWalkLastTime = null;
    }
    drawPixelSprite(ctx, this.skin, {
      facing: this.facing,
      scale,
      time: hinataWalkingLeft ? this.hinataLeftWalkTime : time,
      idleTime: time + this.idlePhase,
      moving,
    });

    // Keep text/voice bubbles readable even when an emote is active.
    const hasTextBubble = this.bubbleTimer > 0 && this.bubbleText;
    const hasVoiceBubble = !hasTextBubble && isVoiceActive(this.id, time);
    if (hasTextBubble) this.drawSpeechBubble(ctx);
    else if (hasVoiceBubble) this.drawSpeechBubble(ctx, time, true);

    this.drawEmote(ctx, scale, !!(hasTextBubble || hasVoiceBubble));
    ctx.restore();
  }

  drawEmote(ctx, scale, hasBubble = false) {
    if (!this.emote) return;
    const elapsed = Date.now() - this.emoteStartedAt;
    if (elapsed >= EMOTE_DURATION_MS) { this.emote = null; return; }
    const image = emoteImages[this.emote];
    if (!image || !image.complete || !image.naturalWidth) return;
    // Pop above the head; move beside it while a chat/voice bubble is shown.
    const size = Math.max(22, Math.min(46, scale * 3));
    const offset = Math.max(20, 6 * scale);
    const center = hasBubble ? (this.x + offset + size / 2 > canvas.width - 2 ? -offset : offset) : 0;
    const x = Math.max(2 - this.x, Math.min(center - size / 2, canvas.width - this.x - size - 2));
    const pop = Math.min(1, Math.max(0, elapsed) / 160);
    const desiredY = hasBubble ? -13 * scale - size / 2 : -15 * scale - size - 3;
    const y = Math.max(2 - floorY(canvas.width, canvas.height), desiredY - 4 * pop);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = Math.min(1, (EMOTE_DURATION_MS - elapsed) / 300);
    const drawSize = size * (0.65 + 0.35 * pop);
    ctx.drawImage(image, x + (size - drawSize) / 2, y + (size - drawSize) / 2, drawSize, drawSize);
    ctx.restore();
  }

  drawSpeechBubble(ctx, time = 0, voice = false) {
    ctx.save();
    ctx.font = '9px "Silkscreen", monospace';
    const txt = this.bubbleText;
    const w = voice ? 42 : Math.min(Math.max(ctx.measureText(txt).width + 16, 42), 180);
    const h = 24;
    // Keep the bubble inside the scene, including when a player is at an edge.
    const bx = Math.max(2 - this.x, Math.min(-w / 2, canvas.width - this.x - w - 4));
    const by = Math.max(2 - floorY(canvas.width, canvas.height), -15 * characterScale(canvas.height) - h - 4);
    const tailX = Math.max(bx + 4, Math.min(0, bx + w - 4));

    ctx.fillStyle = "#000";
    ctx.fillRect(bx + 3, by + 3, w, h);

    ctx.fillStyle = "#000";
    ctx.fillRect(bx, by, w, h);
    ctx.fillStyle = "#fff";
    ctx.fillRect(bx + 2, by + 2, w - 4, h - 4);

    ctx.fillStyle = "#000";
    ctx.fillRect(tailX - 3, by + h, 6, 4);
    ctx.fillRect(tailX - 1, by + h + 4, 3, 3);
    ctx.fillStyle = "#fff";
    ctx.fillRect(tailX - 1, by + h, 3, 4);

    ctx.fillStyle = "#000";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (voice) {
      // Three dots pulse in sequence while speech is detected.
      const activeDot = Math.floor(time / 250) % 3;
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i === activeDot ? "#34303c" : "#b9b3b6";
        ctx.fillRect(bx + w / 2 + (i - 1) * 8 - 2, by + h / 2 - 2, 4, 4);
      }
    } else {
      ctx.fillText(txt, bx + w / 2, by + h / 2 + 1);
    }
    ctx.restore();
  }
}

// ==========================================
// 3. MENU & AVATAR PREVIEW
// ==========================================
let skinIndex = 0;
let selectedSkin = SKINS[skinIndex];
const previewCanvas = document.getElementById("previewCanvas");
const pCtx = previewCanvas.getContext("2d");
const previewLoading = document.getElementById("previewLoading");
const previewError = document.getElementById("previewError");

function updatePickerLoadState() {
  const image = PICKER_PORTRAITS[selectedSkin]?.image;
  const ready = !!(image && image.complete && image.naturalWidth && image.naturalHeight);
  const failed = !image || (image.complete && !ready);
  previewCanvas.hidden = !ready;
  previewLoading.hidden = ready || failed;
  previewError.hidden = !failed;
  return ready;
}
const skinLabel = document.getElementById("skinLabel");
const joinCodeInput = document.getElementById("joinCodeInput");
const menuStatus = document.getElementById("menuStatus");

function updatePreviewLabel() {
  const avatar = AVATARS[skinIndex];
  selectedSkin = avatar.id;
  skinLabel.textContent = avatar.name.toUpperCase();
  previewCanvas.setAttribute("aria-label", `${avatar.name} avatar preview`);
  updatePickerLoadState();
}
updatePreviewLabel();

// Changes are reflected immediately in room creation and accessible labels.
// The canvas only animates the visual transition between the two portraits.
const PICKER_TRANSITION_MS = 260;
let pickerTransition = null;
function selectSkin(index, direction = 1) {
  if (index === skinIndex) return;
  const previous = selectedSkin;
  skinIndex = index;
  updatePreviewLabel();
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  pickerTransition = reducedMotion ? null : { previous, direction, start: null };
}
document.getElementById("prevSkinBtn").onclick = () => {
  selectSkin((skinIndex - 1 + SKINS.length) % SKINS.length, -1);
};
document.getElementById("nextSkinBtn").onclick = () => {
  selectSkin((skinIndex + 1) % SKINS.length, 1);
};
document.getElementById("randomSkinBtn").onclick = () => {
  // Pick uniformly from the other characters so the button always changes it.
  if (SKINS.length < 2) return;
  const offset = 1 + Math.floor(Math.random() * (SKINS.length - 1));
  selectSkin((skinIndex + offset) % SKINS.length, 1);
};

const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get("room")) {
  joinCodeInput.value = urlParams.get("room").toUpperCase();
  menuStatus.style.color = "#e4c5ae";
  menuStatus.textContent = "INVITE DETECTED! CLICK JOIN.";
}

// ==========================================
// 4. ROOM & MULTIPLAYER STATE
// ==========================================
let activePeer = null;
let isHost = false;
let roomMode = "1on1";
let roomId = "";
// Only the host changes the shared background.
let environment = "night";
const ENVIRONMENTS = {
  night: { src: "assets/lofi-night.png", width: 1672, height: 941 },
  sunset: { src: "assets/lofi-sunset.png", width: 1672, height: 941 },
};
const backgroundSelect = document.getElementById("backgroundSelect");
function setEnvironment(value) {
  if (!Object.hasOwn(ENVIRONMENTS, value)) return false;
  environment = value;
  backgroundSelect.value = value;
  resizeCanvas();
  return true;
}
backgroundSelect.addEventListener("change", () => {
  if (!isHost || !localPlayer) { backgroundSelect.value = environment; return; }
  if (setEnvironment(backgroundSelect.value)) broadcastToGuests({ type: "environment", environment });
});
// The selector overlays the scene; changing it must not move the character.
document.getElementById("backgroundControl").addEventListener("pointerdown", event => event.stopPropagation());
let myId = "";

let localPlayer = null;
const remotePlayers = {};
const hostConns = {};
let guestConn = null;

let localStream = null;
let silentStream = null;
let micBusy = false;
let micGeneration = 0;
const activeMediaCalls = {};
const audioEls = {};
// Audio is analysed locally; no raw audio or speaking-state messages are sent.
let voiceAudioContext = null;
const voiceMonitors = {};

const menuScreen = document.getElementById("menu-screen");
const loadingScreen = document.getElementById("loading-screen");
const loadingTitle = document.getElementById("loadingTitle");
const loadingDetail = document.getElementById("loadingDetail");
let pendingRoomAttempt = null;

function beginRoomAttempt(kind, code = "") {
  if (pendingRoomAttempt) return null;
  const attempt = { kind, peer: null, timer: null };
  pendingRoomAttempt = attempt;
  menuStatus.textContent = "";
  menuScreen.style.display = "none";
  loadingTitle.textContent = kind === "create" ? "PREPARING YOUR ROOM" : "JOINING YOUR ROOM";
  loadingDetail.textContent = kind === "create" ? "Finding a cozy spot for you" : `Connecting to ${code}`;
  loadingScreen.hidden = false;
  attempt.timer = setTimeout(() => failRoomAttempt(attempt, kind === "create" ? "COULD NOT CREATE ROOM. TRY AGAIN." : "ROOM NOT FOUND. TRY AGAIN."), 15000);
  return attempt;
}

function finishRoomAttempt(attempt) {
  if (pendingRoomAttempt !== attempt) return false;
  clearTimeout(attempt.timer);
  pendingRoomAttempt = null;
  loadingScreen.hidden = true;
  return true;
}

function failRoomAttempt(attempt, message) {
  if (!finishRoomAttempt(attempt)) return;
  // Invalidate the attempt before destroying the peer; close/error events can
  // fire synchronously and must not affect a later retry.
  if (activePeer === attempt.peer) activePeer = null;
  guestConn = null;
  localPlayer = null;
  if (attempt.peer) attempt.peer.destroy();
  menuScreen.style.display = "flex";
  menuStatus.style.color = "#f2aaa3";
  menuStatus.textContent = message;
}
const roomScreen = document.getElementById("room-screen");
const menuHeaderInfo = document.getElementById("menu-header-info");
const roomHeaderInfo = document.getElementById("room-header-info");
const roomControls = document.getElementById("room-controls");
const modeBadge = document.getElementById("modeBadge");
const roomCodeBtn = document.getElementById("roomCodeBtn");
const micBtn = document.getElementById("micBtn");

function enterRoomUI() {
  loadingScreen.hidden = true;
  document.getElementById("pixel-window").classList.add("in-room");
  menuScreen.style.display = "none";
  menuHeaderInfo.style.display = "none";
  roomScreen.style.display = "flex";
  roomHeaderInfo.style.display = "flex";
  roomControls.style.display = "flex";
  backgroundSelect.disabled = !isHost;
  backgroundSelect.title = isHost ? "Choose the room background" : "The host chooses the room background";
  resizeCanvas();
  updateHeaderInfo();
}

function updateHeaderInfo() {
  const count = 1 + Object.keys(remotePlayers).length;
  modeBadge.textContent =
    roomMode === "1on1" ? `1v1(${count}/2)` : `GRP(${count})`;
  roomCodeBtn.textContent = `${roomId} [COPY]`;
}

roomCodeBtn.onclick = async () => {
  const shareUrl = `${window.location.origin}${window.location.pathname}?room=${roomId}`;
  try {
    if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error("Clipboard unavailable");
    await navigator.clipboard.writeText(shareUrl);
    roomCodeBtn.textContent = "LINK COPIED";
  } catch (_) {
    // The code remains visible and usable even without clipboard permission.
    roomCodeBtn.textContent = `${roomId} (SHARE CODE)`;
  }
  setTimeout(updateHeaderInfo, 2000);
};

document.getElementById("create1v1Btn").onclick = () => startHost("1on1");
document.getElementById("createGroupBtn").onclick = () => startHost("group");

async function startHost(mode) {
  const attempt = beginRoomAttempt("create");
  if (!attempt) return;
  isHost = true;
  window.LofiMusic?.reset();
  roomMode = mode;
  roomId = Math.random().toString(36).substring(2, 6).toUpperCase();
  const hostPeerId = `lofichat-${roomId}-host`;

  let peerConfig;
  try {
    peerConfig = await getPeerConfig();
    if (pendingRoomAttempt !== attempt) return;
    activePeer = attempt.peer = new Peer(hostPeerId, peerConfig);
  } catch (_) {
    failRoomAttempt(attempt, typeof Peer === "undefined" ? "CONNECTION SERVICE NOT READY. TRY AGAIN." : "COULD NOT CREATE ROOM. TRY AGAIN.");
    return;
  }

  activePeer.on("open", (id) => {
    if (!finishRoomAttempt(attempt)) return;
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
      floorY(canvas.width, canvas.height),
    );
  });

  activePeer.on("connection", (conn) => {
    if (activePeer !== attempt.peer) return;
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

  activePeer.on("call", call => {
    if (activePeer === attempt.peer) handleIncomingCall(call);
  });

  activePeer.on("error", (err) => {
    if (pendingRoomAttempt === attempt) failRoomAttempt(attempt, "COULD NOT CREATE ROOM. TRY AGAIN.");
    else if (activePeer === attempt.peer) console.warn("Room connection error", err);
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
    remotePlayers[pid] = new Character(pid, d.name, d.skin, fromRoomX(d.x), floorY(canvas.width, canvas.height));
    updateHeaderInfo();

    const playersSnapshot = [
      {
        id: myId,
        name: localPlayer.name,
        skin: localPlayer.skin,
        x: toRoomX(localPlayer.x),
        y: localPlayer.y,
      },
    ];
    Object.values(remotePlayers).forEach((p) => {
      if (p.id !== pid) {
        playersSnapshot.push({
          id: p.id,
          name: p.name,
          skin: p.skin,
          x: toRoomX(p.x),
          y: p.y,
        });
      }
    });

    conn.send({ type: "welcome", mode: roomMode, environment, players: playersSnapshot, music: window.LofiMusic?.snapshot() });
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
  } else if (d.type === "music_action" && hostConns[pid] === conn && remotePlayers[pid]) {
    const accepted = window.LofiMusic?.handleRequest(d.action) === true;
    if (d.action?.kind === "add") conn.send({ type: "music_result", ok: accepted, kind: "add", count: accepted ? d.action.ids.length : 0 });
  } else if (d.type === "move" && remotePlayers[pid]) {
    remotePlayers[pid].tx = fromRoomX(d.tx);
    remotePlayers[pid].ty = floorY(canvas.width, canvas.height);
    broadcastToGuests({ type: "move", peerId: pid, tx: d.tx, ty: d.ty }, pid);
  } else if (d.type === "chat" && remotePlayers[pid]) {
    remotePlayers[pid].speak(d.text);
    broadcastToGuests({ type: "chat", peerId: pid, text: d.text }, pid);
  } else if (d.type === "emote" && remotePlayers[pid] && remotePlayers[pid].showEmote(d.emote)) {
    // Identify the sender from the connection, not the supplied payload.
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
    menuStatus.style.color = "#f2aaa3";
    menuStatus.textContent = "ENTER A VALID ROOM CODE!";
    return;
  }

  const attempt = beginRoomAttempt("join", code);
  if (!attempt) return;
  isHost = false;
  window.LofiMusic?.reset();
  roomId = code;

  let peerConfig;
  try {
    peerConfig = await getPeerConfig();
    if (pendingRoomAttempt !== attempt) return;
    activePeer = attempt.peer = new Peer(peerConfig);
  } catch (_) {
    failRoomAttempt(attempt, typeof Peer === "undefined" ? "CONNECTION SERVICE NOT READY. TRY AGAIN." : "COULD NOT CONNECT. TRY AGAIN.");
    return;
  }

  activePeer.on("open", (id) => {
    if (pendingRoomAttempt !== attempt) return;
    myId = id;
    const myName = (
      document.getElementById("nameInput").value.trim() || "GUEST"
    ).toUpperCase();
    try {
      guestConn = activePeer.connect(`lofichat-${roomId}-host`, { reliable: true });
    } catch (_) {
      failRoomAttempt(attempt, "COULD NOT CONNECT. TRY AGAIN.");
      return;
    }

    let welcomed = false;
    guestConn.on("open", () => {
      if (pendingRoomAttempt !== attempt) return;
      const startX = Math.max(32, wrap.clientWidth / 2);
      const startY = floorY(wrap.clientWidth, wrap.clientHeight);
      guestConn.send({
        type: "join",
        name: myName,
        skin: selectedSkin,
        x: 0.5,
        y: startY,
      });
      localPlayer = new Character(myId, myName, selectedSkin, startX, startY);
    });

    guestConn.on("data", (d) => {
      if (!d || typeof d !== "object" || (!welcomed && pendingRoomAttempt !== attempt)) return;
      if (d.type === "room_full" && !welcomed) {
        failRoomAttempt(attempt, "ROOM IS FULL (1v1 MAX 2)!");
        return;
      }

      if (d.type === "welcome" && !welcomed && localPlayer) {
        if (!finishRoomAttempt(attempt)) return;
        welcomed = true;
        roomMode = d.mode;
        window.LofiMusic?.receive(d.music);
        if (!setEnvironment(d.environment)) setEnvironment("night");
        window.history.replaceState({}, "", `?room=${roomId}`);
        enterRoomUI();
        // The room canvas is measurable only after it becomes visible.
        localPlayer.x = localPlayer.tx = canvas.width / 2;
        localPlayer.y = localPlayer.ty = floorY(canvas.width, canvas.height);
        guestConn.send({ type: "move", tx: toRoomX(localPlayer.tx), ty: localPlayer.ty });
        d.players.forEach((p) => {
          const ch = new Character(p.id, p.name, p.skin, fromRoomX(p.x), floorY(canvas.width, canvas.height));
          remotePlayers[p.id] = ch;
        });
        updateHeaderInfo();
      } else if (d.type === "music_state" && welcomed) {
        window.LofiMusic?.receive(d.music);
      } else if (d.type === "music_result" && welcomed) {
        window.LofiMusic?.onResult(d);
      } else if (d.type === "environment") {
        setEnvironment(d.environment);
      } else if (d.type === "player_joined") {
        remotePlayers[d.id] = new Character(d.id, d.name, d.skin, fromRoomX(d.x), floorY(canvas.width, canvas.height));
        updateHeaderInfo();
        if (localStream) callPeer(d.id);
      } else if (d.type === "player_left") {
        delete remotePlayers[d.peerId];
        removePeerMedia(d.peerId);
        updateHeaderInfo();
      } else if (d.type === "move" && remotePlayers[d.peerId]) {
        remotePlayers[d.peerId].tx = fromRoomX(d.tx);
        remotePlayers[d.peerId].ty = floorY(canvas.width, canvas.height);
      } else if (d.type === "chat" && remotePlayers[d.peerId]) {
        remotePlayers[d.peerId].speak(d.text);
      } else if (d.type === "emote" && remotePlayers[d.peerId]) {
        remotePlayers[d.peerId].showEmote(d.emote);
      }
    });

    guestConn.on("close", () => {
      if (welcomed) leaveRoom();
      else failRoomAttempt(attempt, "COULD NOT CONNECT. TRY AGAIN.");
    });
  });

  activePeer.on("call", call => {
    if (activePeer === attempt.peer) handleIncomingCall(call);
  });

  activePeer.on("error", () => {
    if (pendingRoomAttempt === attempt) failRoomAttempt(attempt, "COULD NOT CONNECT. TRY AGAIN.");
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

// Detect speech from the local mic or an already received remote voice stream.
// Analysers are not connected to the speakers, so the local mic never echoes.
function monitorVoice(peerId, stream) {
  removeVoiceMonitor(peerId);
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx || !stream || !stream.getAudioTracks().length) return;
    voiceAudioContext = voiceAudioContext || new AudioCtx();
    const source = voiceAudioContext.createMediaStreamSource(stream);
    const analyser = voiceAudioContext.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    voiceMonitors[peerId] = { stream, source, analyser, samples: new Uint8Array(analyser.fftSize), lastSound: -Infinity };
    if (voiceAudioContext.state === "suspended") voiceAudioContext.resume().catch(() => {});
  } catch (error) {
    // Voice playback and text chat remain usable without audio analysis.
    console.warn("Voice activity indicator unavailable", error);
  }
}

function removeVoiceMonitor(peerId) {
  const monitor = voiceMonitors[peerId];
  if (!monitor) return;
  monitor.source.disconnect();
  monitor.analyser.disconnect();
  delete voiceMonitors[peerId];
}

function isVoiceActive(peerId, time) {
  const monitor = voiceMonitors[peerId];
  if (!monitor || !voiceAudioContext || voiceAudioContext.state !== "running") return false;
  const track = monitor.stream.getAudioTracks()[0];
  if (!track || !track.enabled || track.muted || track.readyState === "ended") {
    monitor.lastSound = -Infinity;
    return false;
  }
  monitor.analyser.getByteTimeDomainData(monitor.samples);
  let sum = 0;
  for (const sample of monitor.samples) sum += ((sample - 128) / 128) ** 2;
  if (Math.sqrt(sum / monitor.samples.length) > 0.025) monitor.lastSound = time;
  // A short hold avoids flickering between syllables.
  return time - monitor.lastSound < 350;
}

function unlockMobileAudio() {
  if (voiceAudioContext && voiceAudioContext.state === "suspended") voiceAudioContext.resume().catch(() => {});
  Object.values(audioEls).forEach((audio) => {
    if (audio.paused && audio.srcObject) audio.play().catch(() => {});
  });
}

// Some phones route audio like a call while the microphone is open. Declare
// the intended session where supported, without relying on the experimental API.
function updateRoomAudioSession() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = localStream ? "play-and-record" : (window.LofiMusic?.isListening?.() ? "playback" : "auto");
  } catch (_) { /* Browser controls audio routing. */ }
}

function audioSender(call) {
  if (!call?.peerConnection) return null;
  return call.peerConnection.getSenders().find(sender => sender.track?.kind === "audio") ||
    call.peerConnection.getTransceivers?.().find(t => t.receiver?.track?.kind === "audio")?.sender || null;
}

micBtn.onclick = async () => {
  if (micBusy) return;
  micBusy = true;
  micBtn.disabled = true;
  unlockMobileAudio();
  const generation = micGeneration;
  try {
    if (localStream) {
      const oldStream = localStream;
      localStream = null;
      removeVoiceMonitor(myId);
      // Actually release the capture device rather than only disabling its
      // track: otherwise some phones stay in low-quality call audio mode.
      oldStream.getTracks().forEach(track => track.stop());
      micBtn.textContent = "MIC OFF";
      micBtn.setAttribute("aria-label", "Turn microphone on");
      micBtn.classList.remove("active");
      micBtn.classList.add("muted");
      updateRoomAudioSession();
      window.LofiMusic?.setMicActive?.(false);
      const silentTrack = getSilentAudioStream()?.getAudioTracks()[0] || null;
      await Promise.all(Object.values(activeMediaCalls).map(call => {
        const sender = audioSender(call);
        return sender ? sender.replaceTrack(silentTrack).catch(() => {}) : Promise.resolve();
      }));
    } else {
      // Stop local music before requesting microphone capture so it cannot
      // leak through the mic while the browser permission prompt is open.
      window.LofiMusic?.setMicActive?.(true);
      try { if (navigator.audioSession) navigator.audioSession.type = "play-and-record"; } catch (_) {}
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      // Permission may resolve after the user leaves the room.
      if (generation !== micGeneration) { stream.getTracks().forEach(track => track.stop()); return; }
      localStream = stream;
      monitorVoice(myId, stream);
      micBtn.textContent = "MIC ON";
      micBtn.setAttribute("aria-label", "Turn microphone off");
      micBtn.classList.remove("muted");
      micBtn.classList.add("active");
      updateRoomAudioSession();
      const realTrack = stream.getAudioTracks()[0];
      await Promise.all(Object.keys(remotePlayers).map(async pid => {
        const sender = audioSender(activeMediaCalls[pid]);
        if (sender) {
          try { await sender.replaceTrack(realTrack); return; } catch (_) {}
        }
        if (localStream === stream) callPeer(pid);
      }));
    }
  } catch (err) {
    if (generation === micGeneration && !localStream) window.LofiMusic?.setMicActive?.(false);
    updateRoomAudioSession();
    if (generation === micGeneration) alert("Mic permission denied or unavailable: " + err.message);
  } finally {
    micBusy = false;
    micBtn.disabled = false;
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
  monitorVoice(peerId, stream);
  audioEls[peerId].srcObject = stream;
  audioEls[peerId].play().catch(() => {});
}

function removePeerMedia(peerId) {
  removeVoiceMonitor(peerId);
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
  micGeneration++;
  window.LofiMusic?.reset();
  Object.keys(voiceMonitors).forEach(removeVoiceMonitor);
  if (voiceAudioContext) { voiceAudioContext.close().catch(() => {}); voiceAudioContext = null; }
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
// 6. CANVAS & CHAT
// ==========================================
const canvas = document.getElementById("lobbyCanvas");
const wrap = document.getElementById("canvas-wrap");
const sceneStage = document.getElementById("scene-stage");
const ctx = canvas.getContext("2d");

// Fit the landscape artwork inside the available stage without stretching or
// cropping. The same calculation works in portrait, landscape, and PiP.
function resizeCanvas() {
  const availableWidth = sceneStage.clientWidth;
  const availableHeight = sceneStage.clientHeight;
  if (availableWidth <= 0 || availableHeight <= 0) return;
  const { width: sourceWidth, height: sourceHeight } = ENVIRONMENTS[environment];
  const ratio = sourceWidth / sourceHeight;
  const width = Math.min(availableWidth, availableHeight * ratio);
  const height = width / ratio;
  wrap.style.width = `${width}px`;
  wrap.style.height = `${height}px`;
  const oldWidth = canvas.width;
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  if (oldWidth > 0) {
    const players = [localPlayer, ...Object.values(remotePlayers)].filter(Boolean);
    for (const player of players) {
      player.x = player.x / oldWidth * canvas.width;
      player.tx = player.tx / oldWidth * canvas.width;
      player.y = player.ty = floorY(canvas.width, canvas.height);
    }
  }
}
new ResizeObserver(resizeCanvas).observe(sceneStage);

wrap.addEventListener("pointerdown", (e) => {
  unlockMobileAudio();
  if (!localPlayer) return;
  const rect = canvas.getBoundingClientRect();
  // Mintwave's long hair extends farther during her walking cycle.
  const halfWidth = localPlayer.skin === "mintwave" ? 7.1 : 6;
  const margin = Math.min(canvas.width / 2, Math.max(24, halfWidth * characterScale(canvas.height) + 2));
  const x = Math.round(Math.max(margin, Math.min(canvas.width - margin, e.clientX - rect.left)));
  const y = Math.round(floorY(canvas.width, canvas.height));

  localPlayer.tx = x;
  localPlayer.ty = y;

  const tap = wrap.ownerDocument.createElement("div");
  tap.className = "tap-target";
  tap.style.left = `${x}px`;
  tap.style.top = `${y}px`;
  wrap.appendChild(tap);
  setTimeout(() => tap.remove(), 400);

  if (isHost) {
    broadcastToGuests({ type: "move", peerId: myId, tx: toRoomX(x), ty: y });
  } else if (guestConn && guestConn.open) {
    guestConn.send({ type: "move", tx: toRoomX(x), ty: y });
  }
});

// Compact emote picker. All clients animate the same named asset locally.
const emoteToggle = document.getElementById("emoteToggle");
const emoteTray = document.getElementById("emoteTray");
function setEmoteTrayOpen(open) {
  emoteTray.hidden = !open;
  emoteToggle.setAttribute("aria-expanded", String(open));
}
emoteToggle.onclick = () => setEmoteTrayOpen(emoteTray.hidden);
emoteTray.addEventListener("keydown", event => {
  if (event.key === "Escape") { setEmoteTrayOpen(false); emoteToggle.focus(); }
});
function sendEmote(name) {
  if (!localPlayer || !localPlayer.showEmote(name)) return;
  if (isHost) broadcastToGuests({ type: "emote", peerId: myId, emote: name });
  else if (guestConn && guestConn.open) guestConn.send({ type: "emote", emote: name });
  setEmoteTrayOpen(false);
}
EMOTE_NAMES.forEach(name => {
  document.getElementById(`emote-${name}`).onclick = () => sendEmote(name);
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
        width: 720,
        height: 480,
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
        pinBtn.textContent = "PIN";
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
        pinBtn.textContent = "PIN";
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

// The canvas itself is sized to the room art's landscape aspect ratio.
const roomImages = Object.fromEntries(Object.entries(ENVIRONMENTS).map(([id, config]) => {
  const image = new Image();
  image.src = config.src;
  return [id, image];
}));
// The startup loader tracks the actual images already used by the app, not a
// simulated timer. Shared image objects are counted only once.
const startupAssets = [...new Set([
  ...Object.values(emoteImages), ...boyIdleFrames, ...boyWalkFrames,
  ...girlIdleFrames, ...girlWalkFrames, ...girlWalkLeftFrames,
  ...mintwaveIdleFrames, ...mintwaveWalkFrames, ...mintwaveWalkLeftFrames,
  ...starwaveIdleFrames, ...starwaveWalkFrames, ...starwaveWalkLeftFrames,
  ...narutoIdleFrames, ...narutoWalkRightFrames, ...narutoWalkLeftFrames,
  ...hinataIdleFrames, ...hinataWalkRightFrames, ...hinataWalkLeftFrames,
  ...neonwaveIdleFrames, ...neonwaveWalkRightFrames, ...neonwaveWalkLeftFrames,
  ...emberwaveIdleFrames, ...emberwaveWalkRightFrames, ...emberwaveWalkLeftFrames,
  ...Object.values(characterImages), ...Object.values(PICKER_PORTRAITS).map(portrait => portrait.image),
  ...Object.values(roomImages),
])];
const startupScreen = document.getElementById("startupScreen");
const startupCanvas = document.getElementById("startupCanvas");
const startupCtx = startupCanvas.getContext("2d");
const startupWalker = document.getElementById("startupWalker");
const startupFill = document.getElementById("startupFill");
const startupPercent = document.getElementById("startupPercent");
const startupProgress = document.getElementById("startupProgress");
const startupDetail = document.getElementById("startupDetail");
const startupActions = document.getElementById("startupActions");
let startupGeneration = 0;
let startupTimer = null;
let startupCleanup = [];

function cancelStartupWatch() {
  startupGeneration++;
  clearTimeout(startupTimer);
  startupTimer = null;
  startupCleanup.forEach(cleanup => cleanup());
  startupCleanup = [];
}
function finishStartup() {
  if (startupComplete) return;
  cancelStartupWatch();
  startupComplete = true;
  startupScreen.hidden = true;
  orientationAppMount.hidden = false;
  updateOrientationPrompt();
}
function setStartupProgress(loaded, total) {
  const percent = total ? Math.floor(loaded * 100 / total) : 100;
  startupFill.style.width = `${percent}%`;
  startupWalker.style.left = `${percent}%`;
  // Keep the walker inside the bar at both ends.
  startupWalker.style.transform = `translateX(-${percent}%)`;
  startupPercent.textContent = `${percent}%`;
  startupProgress.setAttribute("aria-valuenow", String(percent));
}
function startAssetLoading(retry = false) {
  cancelStartupWatch();
  const generation = startupGeneration;
  const pending = new Set(startupAssets);
  const failed = new Set();
  let loaded = 0;
  startupActions.hidden = true;
  startupDetail.textContent = "Loading the artwork";
  setStartupProgress(0, startupAssets.length);
  function update() {
    setStartupProgress(loaded, startupAssets.length);
    if (pending.size) return;
    if (failed.size) {
      startupDetail.textContent = `${failed.size} image${failed.size === 1 ? "" : "s"} could not load. Retry or continue with missing artwork.`;
      startupActions.hidden = false;
      cancelStartupWatch();
    } else finishStartup();
  }
  startupTimer = setTimeout(() => {
    if (generation !== startupGeneration) return;
    startupDetail.textContent = "Some images are taking too long. Retry or continue with missing artwork.";
    startupActions.hidden = false;
    cancelStartupWatch();
  }, 15000);
  for (const image of startupAssets) {
    if (retry && !(image.complete && image.naturalWidth && image.naturalHeight)) image.src = image.src;
    const settle = success => {
      if (generation !== startupGeneration || !pending.has(image)) return;
      pending.delete(image);
      if (success) loaded++; else failed.add(image);
      update();
    };
    const onLoad = () => settle(!!(image.naturalWidth && image.naturalHeight));
    const onError = () => settle(false);
    image.addEventListener("load", onLoad);
    image.addEventListener("error", onError);
    startupCleanup.push(() => { image.removeEventListener("load", onLoad); image.removeEventListener("error", onError); });
    if (image.complete) settle(!!(image.naturalWidth && image.naturalHeight));
  }
  if (!startupAssets.length) update();
}
document.getElementById("startupRetry").onclick = () => startAssetLoading(true);
document.getElementById("startupContinue").onclick = finishStartup;
startAssetLoading();

// Animate only the supplied right-facing walk; its position tracks real progress.
function drawStartupWalker(time) {
  startupCtx.clearRect(0, 0, startupCanvas.width, startupCanvas.height);
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const index = reducedMotion ? 0 : Math.floor(Math.max(0, time) / BOY_WALK_FRAME_MS) % boyWalkFrames.length;
  const frame = boyWalkFrames[index];
  const image = frame.complete && frame.naturalWidth && frame.naturalHeight ? frame :
    boyWalkFrames.find(candidate => candidate.complete && candidate.naturalWidth && candidate.naturalHeight);
  if (!image) return;
  startupCtx.imageSmoothingEnabled = false;
  startupCtx.drawImage(image, 61, 8, 135, 236, 16, 10, 56, 98);
}

// Network positions are fractions of room width, so players stay visible
// when a desktop and phone have differently sized landscape scenes.
function toRoomX(x) { return canvas.width ? x / canvas.width : 0.5; }
function fromRoomX(x) {
  return (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0.5) * canvas.width;
}
// A shared room scale keeps both characters larger on every screen; the
// sprite proportions make Boy taller while keeping both on the same floor.
function characterScale(height) { return Math.max(2.8, Math.min(16.5, height / 31)); }
function floorY(width, height) {
  return Math.max(0, height - (4.9 * characterScale(height) + 18));
}
function drawEnvironment(ctx, width, height) {
  ctx.fillStyle = "#122e37";
  ctx.fillRect(0, 0, width, height);
  const roomImage = roomImages[environment];
  if (!roomImage.complete || !roomImage.naturalWidth || !roomImage.naturalHeight || width <= 0 || height <= 0) return;
  const scale = Math.min(width / roomImage.naturalWidth, height / roomImage.naturalHeight);
  const imageWidth = roomImage.naturalWidth * scale;
  const imageHeight = roomImage.naturalHeight * scale;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(roomImage, (width - imageWidth) / 2, (height - imageHeight) / 2, imageWidth, imageHeight);
  ctx.restore();
}

function drawPickerPortrait(skin, offsetX = 0, offsetY = 0, size = 1, opacity = 1) {
  pCtx.save();
  pCtx.globalAlpha = opacity;
  pCtx.translate(48 + offsetX, 86 + offsetY);
  pCtx.scale(size, size);
  pCtx.translate(-48, -86);
  const portrait = PICKER_PORTRAITS[skin];
  const image = portrait && portrait.image;
  if (image && image.complete && image.naturalWidth && image.naturalHeight) {
    // Crop transparent margins and give all portraits the same height.
    const [x, y, cropWidth, cropHeight] = portrait.crop;
    const width = 82 * cropWidth / cropHeight;
    pCtx.drawImage(image, x, y, cropWidth, cropHeight,
      (96 - width) / 2, 4, width, 82);
  }
  pCtx.restore();
}

function renderLoop(time = 0) {
  if (!startupComplete) drawStartupWalker(time);
  // Portraits slide gently like a carousel, with a small pop on arrival.
  if (menuScreen.style.display !== "none") {
    pCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    pCtx.save();
    pCtx.scale(previewCanvas.width / 96, previewCanvas.height / 96);
    pCtx.imageSmoothingEnabled = false;
    if (pickerTransition && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) pickerTransition = null;
    const portraitReady = updatePickerLoadState();
    if (!portraitReady) {
      // Start a fresh transition only after the selected still is available.
      if (pickerTransition) pickerTransition.start = null;
    } else if (pickerTransition) {
      if (pickerTransition.start === null) pickerTransition.start = time;
      const progress = Math.max(0, Math.min(1, (time - pickerTransition.start) / PICKER_TRANSITION_MS));
      const ease = 1 - Math.pow(1 - progress, 3);
      const direction = pickerTransition.direction;
      drawPickerPortrait(pickerTransition.previous, -direction * 15 * ease, 0, 1 - 0.04 * ease, 1 - ease);
      drawPickerPortrait(selectedSkin, direction * 15 * (1 - ease), 4 * (1 - ease),
        0.94 + 0.06 * ease + 0.02 * Math.sin(Math.PI * progress), ease);
      if (progress >= 1) pickerTransition = null;
    } else {
      drawPickerPortrait(selectedSkin);
    }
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
      c.draw(ctx, time);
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
    window.innerWidth <= 900 ||
    window.matchMedia?.("(pointer: coarse)").matches ||
    ["BUTTON", "SPAN"].includes(e.target.tagName)
  )
    return;
  isDragging = true;
  const rect = pixelWindow.getBoundingClientRect();
  startX = e.clientX;
  startY = e.clientY;
  initLeft = rect.left;
  initTop = rect.top;
  pixelWindow.style.transform = "none";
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
