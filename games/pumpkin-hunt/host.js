// Écran de l'ordinateur : salon, compte à rebours, jeu sur canvas, fin de partie.
const { W, H, COLORS, DOOR, GAS_R, JAW_R, ELEC_W, ELEC_H } = Hunt;
const $ = (id) => document.getElementById(id);
const code = Math.random().toString(36).slice(2, 6).toUpperCase();
const peer = new Peer("liveordie-" + code, PEER_OPTS);
peer.on("disconnected", () => { try { peer.reconnect(); } catch (e) {} });
peer.on("error", (e) => console.warn("PeerJS", e && e.type));
const registry = {};       // jeton -> joueur
const byPeer = {};         // peerId -> joueur
let phase = "lobby";       // lobby | countdown | play | over
let g = null;              // partie en cours

const padUrl = new URL("pad.html?room=" + code, location.href).href;
new QRCode($("qr"), { text: padUrl, width: 220, height: 220 });
$("url").textContent = padUrl;

const list = () => Object.values(registry);
const send = (p, m) => { try { p.conn && p.conn.open && p.conn.send(m); } catch (e) {} };
const sendAll = (m) => list().forEach((p) => send(p, m));
const freeSlot = () => { for (let i = 0; i < 4; i++) if (!list().some((p) => p.slot === i)) return i; return -1; };

function refreshLobby() {
  const ps = list().filter((p) => p.connected);
  $("players").innerHTML = ps.length
    ? ps.map((p) => `<span style="color:${p.color}">● ${p.name}</span>`).join(" &nbsp; ")
    : "En attente de prisonniers...";
  $("start").disabled = ps.length === 0;
}

// --- Réseau ---
peer.on("connection", (conn) => {
  conn.on("data", (m) => {
    if (!m || typeof m !== "object") return;
    let p = byPeer[conn.peer];
    if (m.type === "join") {
      const token = String(m.token || conn.peer);
      p = registry[token];
      if (p) { p.conn = conn; p.connected = true; byPeer[conn.peer] = p; }
      else {
        const slot = freeSlot();
        if (slot < 0 || phase === "play" || phase === "countdown") { send({ conn }, { type: "full" }); setTimeout(() => conn.close(), 300); return; }
        p = Hunt.newPlayer(slot, "Prisonnier " + (slot + 1));
        p.conn = conn; p.token = token; registry[token] = p; byPeer[conn.peer] = p;
      }
      send(p, { type: "hello", color: p.color, name: p.name, slot: p.slot });
      sendState(p, true);
      if (phase === "lobby" || phase === "over") refreshLobby();
      return;
    }
    if (!p) return;
    if (m.type === "move") { p.dx = +m.x || 0; p.dy = +m.y || 0; p.lastInput = g ? g.t : 0; }
    else if (m.type === "act" && g && phase === "play") g.action(p, m.a);
    else if (m.type === "replay" && phase === "over") { p.wantReplay = true; checkReplay(); }
  });
  conn.on("close", () => {
    const p = byPeer[conn.peer]; delete byPeer[conn.peer];
    if (!p || p.conn !== conn) return;
    p.connected = false; p.dx = p.dy = 0;
    if (phase === "lobby") { delete registry[p.token]; refreshLobby(); }
  });
});

function sendState(p, force) {
  const base = { type: "st", ph: phase === "countdown" ? "play" : phase, color: p.color, name: p.name, slot: p.slot };
  if (g && (phase === "play" || phase === "over")) Object.assign(base, g.snapshot(p));
  if (phase === "over" && overData) Object.assign(base, { rank: overData.rank[p.slot], total: overData.total, best: overData.best, quote: overData.quote, ready: p.wantReplay ? 1 : 0 });
  send(p, base);
}
let stTimer = 0;
setInterval(() => { stTimer++; if (phase === "play" || stTimer % 5 === 0) list().forEach((p) => p.connected && sendState(p)); }, 100);

// --- Meilleur score ---
function loadBest() { try { return JSON.parse(localStorage.getItem("liveordie.best")) || { score: 0, room: 0 }; } catch (e) { return { score: 0, room: 0 }; } }
function saveBest(b) { try { localStorage.setItem("liveordie.best", JSON.stringify(b)); } catch (e) {} }

// --- Canvas, images ---
const cv = $("game"), c = cv.getContext("2d");
const img = {};
["billy-puppet.png", "billy-mask.jpg", "billy-tricycle.jpg", "recorder.png", "beartrap.png", "spiral.jpg"].forEach((f) => { const i = new Image(); i.src = "img/" + f; img[f.split(".")[0]] = i; });
const ok = (i) => i && i.complete && i.naturalWidth > 0;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function mkCanvas(w, h) { const k = document.createElement("canvas"); k.width = w; k.height = h; return k; }
const bgCv = mkCanvas(W, H), decalCv = mkCanvas(W, H), lightCv = mkCanvas(W, H), staticCv = mkCanvas(160, 90);
const bg = bgCv.getContext("2d"), decal = decalCv.getContext("2d"), lg = lightCv.getContext("2d"), sg = staticCv.getContext("2d");
const glowCache = {};
function glow(color) {
  if (glowCache[color]) return glowCache[color];
  const k = mkCanvas(128, 128), x = k.getContext("2d"), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, color); gr.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  return (glowCache[color] = k);
}
const lightSprite = (() => { const k = mkCanvas(256, 256), x = k.getContext("2d"), gr = x.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, "rgba(0,0,0,1)"); gr.addColorStop(0.55, "rgba(0,0,0,.7)"); gr.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = gr; x.fillRect(0, 0, 256, 256); return k; })();
function drawGlow(color, x, y, r, a) { c.globalAlpha = a; c.drawImage(glow(color), x - r, y - r, r * 2, r * 2); c.globalAlpha = 1; }
function snow() {
  const d = sg.createImageData(160, 90);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  sg.putImageData(d, 0, 0);
}
function seeded(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// --- Thèmes de salle ---
const THEMES = {
  bath: { base: "#1f2b25", tile: 44, line: "#101713", tint: "rgba(70,200,100,", ambient: "#031008", name: "SALLE DE BAINS" },
  boiler: { base: "#2b1512", tile: 0, line: "#120706", tint: "rgba(220,40,25,", ambient: "#120202", name: "CHAUFFERIE" },
  morgue: { base: "#222b2b", tile: 64, line: "#0e1414", tint: "rgba(80,200,160,", ambient: "#020b0a", name: "MORGUE" },
  warehouse: { base: "#2a2520", tile: 0, line: "#100d0a", tint: "rgba(230,70,30,", ambient: "#0e0402", name: "ENTREPÔT" },
};
function buildBackground() {
  const th = THEMES[g.theme], R = seeded(g.room * 977 + 13);
  bg.setTransform(1, 0, 0, 1, 0, 0);
  bg.fillStyle = th.base; bg.fillRect(0, 0, W, H);
  if (th.tile) {
    for (let y = 0; y < H; y += th.tile) for (let x = 0; x < W; x += th.tile) {
      const v = R(); bg.fillStyle = `rgba(${v > 0.5 ? "255,255,255" : "0,0,0"},${0.02 + R() * 0.06})`; bg.fillRect(x, y, th.tile, th.tile);
    }
    bg.strokeStyle = th.line; bg.lineWidth = 2; bg.beginPath();
    for (let x = 0; x <= W; x += th.tile) { bg.moveTo(x, 0); bg.lineTo(x, H); }
    for (let y = 0; y <= H; y += th.tile) { bg.moveTo(0, y); bg.lineTo(W, y); }
    bg.stroke();
  } else if (g.theme === "boiler") {
    bg.strokeStyle = "rgba(0,0,0,.45)"; bg.lineWidth = 3;
    for (let i = -H; i < W; i += 16) { bg.beginPath(); bg.moveTo(i, 0); bg.lineTo(i + H, H); bg.stroke(); }
    bg.strokeStyle = "rgba(255,90,40,.06)"; bg.lineWidth = 1;
    for (let i = -H; i < W; i += 16) { bg.beginPath(); bg.moveTo(i + 4, 0); bg.lineTo(i + H + 4, H); bg.stroke(); }
    if (ok(img.spiral)) { bg.globalCompositeOperation = "lighter"; bg.globalAlpha = 0.13; bg.drawImage(img.spiral, W / 2 - 240, H / 2 - 150, 480, 320); bg.globalAlpha = 1; bg.globalCompositeOperation = "source-over"; }
  } else {
    bg.strokeStyle = "rgba(0,0,0,.35)"; bg.lineWidth = 2;
    for (let i = 0; i < 18; i++) { bg.beginPath(); let x = R() * W, y = R() * H; bg.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (R() - 0.5) * 60; y += (R() - 0.5) * 60; bg.lineTo(x, y); } bg.stroke(); }
    bg.strokeStyle = "rgba(200,170,40,.35)"; bg.lineWidth = 4; bg.setLineDash([26, 18]); bg.strokeRect(36, 110, W - 72, H - 150); bg.setLineDash([]);
  }
  // Taches, rouille, sang séché
  for (let i = 0; i < 40; i++) {
    const x = R() * W, y = R() * H, r = 20 + R() * 70, red = R() < 0.35;
    const gr = bg.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, red ? "rgba(90,0,8,.45)" : "rgba(40,25,10,.4)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    bg.fillStyle = gr; bg.fillRect(x - r, y - r, r * 2, r * 2);
  }
  bg.strokeStyle = "rgba(110,40,10,.3)"; bg.lineWidth = 3;
  for (let i = 0; i < 14; i++) { const x = R() * W, y = R() * H; bg.beginPath(); bg.moveTo(x, y); bg.lineTo(x + (R() - 0.5) * 8, y + 30 + R() * 80); bg.stroke(); }
  // Mur du haut : tuyaux
  const wg = bg.createLinearGradient(0, 0, 0, 78); wg.addColorStop(0, "#0a0a0a"); wg.addColorStop(1, "#1c1c1c");
  bg.fillStyle = wg; bg.fillRect(0, 0, W, 78);
  bg.fillStyle = "#000"; bg.fillRect(0, 74, W, 5);
  for (let i = 0; i < 4; i++) {
    const y = 10 + i * 15; bg.fillStyle = `rgb(${50 + i * 8},${44 + i * 6},${40 + i * 6})`; bg.fillRect(0, y, W, 8);
    bg.fillStyle = "rgba(255,255,255,.1)"; bg.fillRect(0, y, W, 2);
    for (let x = 30 + R() * 40; x < W; x += 110 + R() * 90) { bg.fillStyle = "#333"; bg.fillRect(x, y - 2, 8, 12); }
  }
  // Bords sombres
  const eg = bg.createLinearGradient(0, 0, 40, 0); eg.addColorStop(0, "rgba(0,0,0,.8)"); eg.addColorStop(1, "rgba(0,0,0,0)");
  bg.fillStyle = eg; bg.fillRect(0, 0, 40, H);
  bg.save(); bg.translate(W, 0); bg.scale(-1, 1); bg.fillStyle = eg; bg.fillRect(0, 0, 40, H); bg.restore();
  // Ombres des obstacles
  g.obstacles.forEach((o) => { bg.fillStyle = "rgba(0,0,0,.45)"; bg.beginPath(); bg.ellipse(o.x + 5, o.y + o.r * 0.7, o.r * 1.15, o.r * 0.6, 0, 0, 7); bg.fill(); });
}

// --- État de rendu ---
let particles = [], texts = [], fxs = [], corpses = {}, trails = {}, shake = 0, flash = 0, flashCol = "255,0,20", slowmo = 0, jump = 0;
let banner = null, say = null, saySched = [], evtLabel = "", strobePh = 0, flick = 1, flickT = 2, cdState = null, overData = null, overAt = 0, over0 = 0;
let timeScale = 1, last = 0, lastKnownLives = {};
const THEME_LABEL = (n) => `SALLE ${n}`;

function emit(n, o) { for (let i = 0; i < n && particles.length < 900; i++) particles.push(Object.assign({ x: 0, y: 0, vx: 0, vy: 0, life: 1, max: 1, size: 3, color: "#a00", g: 0, drag: 0, kind: "dot" }, typeof o === "function" ? o(i) : o)); }
function blood(x, y, n, power) {
  emit(n, () => { const a = rnd(0, 6.28), s = rnd(40, power || 260); return { x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rnd(0.5, 1.2), size: rnd(1.5, 4.5), color: Math.random() < 0.7 ? "#9b0014" : "#d4001f", g: 380, drag: 1.5, kind: "blood" }; });
}
function sparks(x, y, n, col) { emit(n, () => { const a = rnd(0, 6.28), s = rnd(80, 380); return { x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rnd(0.2, 0.6), size: rnd(1, 2.5), color: col || "#ffd070", g: 300, drag: 2, kind: "spark" }; }); }
function smoke(x, y, n, col) { emit(n, () => ({ x: x + rnd(-10, 10), y: y + rnd(-6, 6), vx: rnd(-20, 20), vy: rnd(-50, -10), life: rnd(0.8, 1.6), size: rnd(10, 24), color: col || "rgba(120,120,120,", g: 0, drag: 0.5, kind: "smoke" })); }
function stamp(x, y, r) {
  decal.fillStyle = `rgba(${90 + Math.random() * 40 | 0},0,10,${0.5 + Math.random() * 0.3})`;
  for (let i = 0; i < 6; i++) { decal.beginPath(); decal.ellipse(x + rnd(-r, r), y + rnd(-r, r) * 0.7, rnd(2, r * 0.5), rnd(2, r * 0.4), rnd(0, 3), 0, 7); decal.fill(); }
}
function floatText(x, y, text, color, size) { texts.push({ x, y, text, color: color || "#fff", life: 1.1, size: size || 18 }); }
function doShake(v) { shake = Math.max(shake, v); }
function doFlash(v, col) { flash = Math.max(flash, v); if (col) flashCol = col; }
function vib(p, pat) { if (p) send(p, { type: "vib", pat }); }

// --- Départ / compte à rebours ---
function startCountdown() {
  if (phase === "countdown" || phase === "play") return;
  Sfx.init();
  g = null; overData = null;
  Object.keys(registry).forEach((k) => { if (!registry[k].connected) delete registry[k]; });
  const ps = list().filter((p) => p.connected).sort((a, b) => a.slot - b.slot);
  if (!ps.length) return;
  phase = "countdown";
  $("lobby").hidden = true; $("stage").hidden = false; $("overBtns").hidden = true;
  Sfx.hush(); Sfx.stopAmbient();
  cdState = { t: 0, shown: 0, items: ["3", "2", "1", "JOUE."] };
  particles = []; texts = []; fxs = []; corpses = {}; trails = {}; saySched = []; say = null; banner = null; slowmo = 0;
  decal.clearRect(0, 0, W, H);
  ps.forEach((p) => { p.wantReplay = false; });
  sendAll({ type: "count", n: 4 });
  last = performance.now(); if (!raf) raf = requestAnimationFrame(loop);
}
function beginGame() {
  const ps = list().filter((p) => p.connected).sort((a, b) => a.slot - b.slot);
  if (!ps.length) { toLobby(); return; }
  g = Hunt.createGame(ps);
  phase = "play"; timeScale = 1;
  buildBackground();
  Sfx.startAmbient();
  sendAll({ type: "start" });
}
function toLobby() {
  phase = "lobby"; g = null; overData = null;
  Sfx.hush(); Sfx.stopAmbient();
  $("stage").hidden = true; $("lobby").hidden = false; $("overBtns").hidden = true;
  Object.keys(registry).forEach((k) => { const p = registry[k]; p.wantReplay = false; if (!p.connected) delete registry[k]; });
  sendAll({ type: "lobby" });
  refreshLobby();
}
function checkReplay() {
  const ps = list().filter((p) => p.connected);
  if (ps.length && ps.every((p) => p.wantReplay)) startCountdown();
}
$("start").onclick = startCountdown;
$("replay").onclick = startCountdown;
$("toLobby").onclick = toLobby;
$("mute").onclick = () => { Sfx.init(); Sfx.setMuted(!Sfx.muted); syncMute(); };
function syncMute() { $("mute").textContent = Sfx.muted ? "SON COUPÉ" : "SON"; $("mute").classList.toggle("off", Sfx.muted); }
syncMute();
addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (phase === "lobby" || phase === "over")) { e.preventDefault(); startCountdown(); }
  else if (e.key === "m" || e.key === "M") { Sfx.init(); Sfx.setMuted(!Sfx.muted); syncMute(); }
  else if ((e.key === "l" || e.key === "L") && phase === "over") toLobby();
  else if ((e.key === "f" || e.key === "F") && !document.fullscreenElement) document.documentElement.requestFullscreen?.();
  else if (e.key === "Escape" && phase === "play") { /* pas de pause : le temps compte */ }
});

// --- Boucle ---
let raf = 0;
function loop(now) {
  raf = 0;
  if (phase === "lobby") return;
  const raw = Math.min((now - last) / 1000, 0.05); last = now;
  if (phase === "countdown") { updateCountdown(raw); if (phase === "countdown") drawCountdown(); }
  if (phase !== "countdown") {
    if (phase === "play" && g) {
      slowmo = Math.max(0, slowmo - raw);
      timeScale = slowmo > 0 ? 0.3 : 1;
      if (!g.over) { g.step(raw * timeScale); handleEvents(); trackPlayers(raw); }
      else handleEvents();
      if (g.over && now > overAt) enterOver();
    }
    updateFx(raw);
    if (phase === "over") drawOver(now); else draw(now);
  }
  raf = requestAnimationFrame(loop);
}

function updateCountdown(dt) {
  const s = cdState; s.t += dt;
  const idx = Math.min(3, Math.floor(s.t / 0.95));
  if (idx !== s.shown || s.t === dt) {
    if (s.t === dt || idx !== s.shown) {
      s.shown = idx; s.local = 0; snow();
      if (idx < 3) { Sfx.play("shock"); Sfx.play("tick", { low: true }); sendAll({ type: "count", n: 3 - idx }); }
      else { Sfx.play("go"); }
      doShake(idx < 3 ? 16 : 24); flash = 0.9; flashCol = "255,255,255";
    }
  }
  s.local += dt; if (shake > 0) shake = Math.max(0, shake - dt * 60); flash = Math.max(0, flash - dt * 3);
  if (s.t >= 3.6) { phase = "play"; cdState = null; beginGame(); }
}
function drawCountdown() {
  const s = cdState;
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = "#000"; c.fillRect(0, 0, W, H);
  c.save();
  if (shake > 0) c.translate(rnd(-shake, shake) * 0.5, rnd(-shake, shake) * 0.5);
  // écran de minuteur rouge
  c.fillStyle = "#0a0000"; c.fillRect(W / 2 - 230, H / 2 - 190, 460, 330);
  c.strokeStyle = "#5a0010"; c.lineWidth = 6; c.strokeRect(W / 2 - 230, H / 2 - 190, 460, 330);
  c.fillStyle = "rgba(255,0,30,.05)"; for (let y = H / 2 - 190; y < H / 2 + 140; y += 4) c.fillRect(W / 2 - 230, y, 460, 1);
  const txt = s.items[s.shown], final = s.shown === 3;
  const k = Math.min(1, s.local / 0.28), e = 1 - Math.pow(1 - k, 3), scale = 2.4 - 1.4 * e;
  c.translate(W / 2, H / 2 - 20); c.scale(scale, scale);
  c.font = `bold ${final ? 96 : 220}px "Courier New", monospace`; c.textAlign = "center"; c.textBaseline = "middle";
  try { c.filter = k < 1 ? `blur(${(1 - k) * 8}px)` : "none"; } catch (err) {}
  c.shadowColor = final ? "#fff" : "#ff1030"; c.shadowBlur = 40;
  c.fillStyle = final ? "#fff" : "#e8001f"; c.fillText(txt, 0, 0);
  c.shadowBlur = 0; try { c.filter = "none"; } catch (err) {}
  c.restore();
  c.font = "16px 'Courier New', monospace"; c.textAlign = "center"; c.fillStyle = "#7a0014";
  c.fillText(final ? "LIVE OR DIE" : "LE JEU COMMENCE", W / 2, H / 2 + 175);
  if (flash > 0) { c.globalAlpha = flash * 0.5; c.imageSmoothingEnabled = false; c.drawImage(staticCv, 0, 0, W, H); c.imageSmoothingEnabled = true; c.globalAlpha = 1; }
}

// --- Suivi des joueurs (traînées, cadavres) ---
function trackPlayers(dt) {
  g.players.forEach((p) => {
    const t = trails[p.slot] || (trails[p.slot] = []);
    if (p.alive && (Math.abs(p.vx) + Math.abs(p.vy) > 20)) { t.push({ x: p.x, y: p.y, a: 1 }); }
    t.forEach((q) => { q.a -= dt * 3; });
    while (t.length && t[0].a <= 0) t.shift();
    if (t.length > 14) t.shift();
  });
  if (g.evt && g.evt.kind === "strobe") strobePh += dt * 16;
  flickT -= dt;
  if (flickT <= 0) { flick = 0.35 + Math.random() * 0.4; flickT = rnd(0.04, 0.12); if (Math.random() < 0.55) { flick = 1; flickT = rnd(2, 6); } }
  Sfx.setIntensity(clamp((g.room - 1) / 8 + (g.time < 15 ? 0.4 : 0), 0, 1));
  const low = g.players.some((p) => p.alive && p.lives === 1 && p.connected);
  if (low && Math.floor(g.t * 1.1) !== Math.floor((g.t - dt) * 1.1)) Sfx.play("heart");
}

// --- Événements du moteur ---
function handleEvents() {
  const evs = g.events.splice(0);
  evs.forEach((e) => {
    const p = e.p;
    switch (e.type) {
      case "room":
        buildBackground(); decal.clearRect(0, 0, W, H); corpses = {}; fxs = []; trails = {};
        banner = { n: e.n, theme: THEMES[e.theme].name, t: 3.2 };
        Sfx.play("room"); doShake(8); flash = 0.4; flashCol = "255,255,255";
        sendAll({ type: "room", n: e.n });
        break;
      case "say": saySched.push({ at: performance.now() + (e.delay || 0) * 1000, en: e.en, fr: e.fr }); break;
      case "hurt":
        blood(e.x, e.y, 26); stamp(e.x, e.y, 14); doShake(12); doFlash(0.3); Sfx.play("hurt");
        floatText(e.x, e.y - 24, "-1 VIE", "#ff3355", 20); vib(p, [200, 60, 200]); send(p, { type: "hurt", lives: p.lives, by: e.by });
        if (e.by === "billy") { sparks(e.x, e.y, 10, "#ff4040"); }
        break;
      case "death": onDeath(e); break;
      case "piece": Sfx.play(e.kind === "big" ? "bigpiece" : "piece"); sparks(e.x, e.y, 8, "#ffd43b"); floatText(e.x, e.y - 10, "+" + e.pts, "#ffd43b", 16); vib(p, 25); break;
      case "combo": Sfx.play("combo", { mult: e.mult }); floatText(e.x, e.y - 34, "COMBO x" + e.mult, "#ff7b00", 24); break;
      case "near": floatText(e.x, e.y - 30, "SANG-FROID +" + e.pts, "#9ff", 15); Sfx.play("near"); vib(p, 40); break;
      case "power":
        Sfx.play(e.kind === "life" ? "heal" : "power"); sparks(e.x, e.y, 16, "#7dff9a");
        floatText(e.x, e.y - 24, { speed: "ADRÉNALINE", slow: "MAGNÉTOPHONE : BILLY RALENTI", life: "+1 VIE", trap: "PIÈGE À MÂCHOIRES" }[e.kind], "#7dff9a", 15); vib(p, [40, 30, 40]);
        if (e.kind === "slow") Sfx.play("tape");
        break;
      case "warn": {
        const h = e.h; Sfx.play("warn");
        g.players.forEach((q) => { if (q.alive && Math.hypot(q.x - h.x, q.y - h.y) < 150) vib(q, 30); });
        break; }
      case "fire": onFire(e.h); break;
      case "keypick": Sfx.play("key"); sparks(e.x, e.y, 14, "#ffd43b"); floatText(e.x, e.y - 24, "CLÉ !", "#ffd43b", 22); vib(p, [60, 40, 60]); break;
      case "keydrop": floatText(e.x, e.y - 20, "CLÉ LÂCHÉE", "#ffd43b", 14); break;
      case "keyin": Sfx.play("key"); floatText(DOOR.x, DOOR.y + 50, "ENCORE " + e.left + " CLÉ" + (e.left > 1 ? "S" : ""), "#ffd43b", 18); break;
      case "unlock": Sfx.play("unlock"); doShake(10); floatText(DOOR.x, DOOR.y + 50, "PORTE OUVERTE", "#5cff7a", 22); sendAll({ type: "vib", pat: [80, 40, 80] }); break;
      case "roomclear": Sfx.play("clear"); floatText(W / 2, H / 2, "SALLE RÉUSSIE +" + e.bonus, "#5cff7a", 28); break;
      case "timeout": Sfx.play("timeout"); doFlash(1, "255,0,0"); doShake(30); break;
      case "tick":
        if (e.left <= 10 && e.left > 0) Sfx.play("beep", { hi: e.left <= 3 });
        else if (e.left > 10) Sfx.play("tick");
        break;
      case "cageopen": Sfx.play("cage"); sparks(e.x, e.y, 24, "#cfd8dc"); floatText(e.x, e.y - 40, e.by === "coop" ? "LIBÉRÉ ENSEMBLE" : "PAYÉ EN SANG", e.by === "coop" ? "#7dd3ff" : "#ff3355", 18); break;
      case "sacrifice": blood(e.x, e.y, 30); stamp(e.x, e.y, 16); doShake(10); doFlash(0.3); Sfx.play("hurt"); vib(p, [250, 60, 250]); send(p, { type: "hurt", lives: p.lives, by: "sacrifice" }); break;
      case "denied": Sfx.play("denied"); floatText(e.x, e.y - 40, "PAS ASSEZ DE SANG", "#ff6677", 14); vib(p, 120); break;
      case "snap": Sfx.play("snap"); sparks(e.x, e.y, 18); doShake(5); floatText(e.x, e.y - 30, e.kind === "billy" ? "BILLY PIÉGÉ !" : "NEUTRALISÉ", "#ffd43b", 16); break;
      case "trap": Sfx.play("trap"); floatText(e.x, e.y - 20, "PIÈGE POSÉ", "#ccc", 13); break;
      case "revive": Sfx.play("revive"); sparks(e.x, e.y, 30, "#aaf"); floatText(e.x, e.y - 30, e.respawn ? "REVENU" : "RESSUSCITÉ", "#aaf", 18); delete corpses[p.slot]; vib(p, [100, 50, 100, 50, 300]); send(p, { type: "revive" }); break;
      case "event":
        Sfx.play(e.kind === "blackout" ? "blackout" : "strobe"); doShake(8);
        evtLabel = e.kind === "blackout" ? "PANNE DE COURANT" : "LUMIÈRES DÉFAILLANTES";
        break;
      case "eventend": evtLabel = ""; break;
      case "laugh": Sfx.play("laugh"); break;
      case "over": overAt = performance.now() + 2800; overData = buildOver(e.result); sendAll({ type: "gameover" }); break;
    }
  });
  // répliques programmées
  const now = performance.now();
  for (let i = saySched.length - 1; i >= 0; i--) {
    if (now >= saySched[i].at) {
      const s = saySched.splice(i, 1)[0];
      say = { en: s.en, fr: s.fr, t: Math.max(4.5, s.en.length * 0.075), max: 0 }; say.max = say.t;
      Sfx.play("tape"); Sfx.speak(s.en); sendAll({ type: "say", fr: s.fr });
    }
  }
}

function onDeath(e) {
  const p = e.p, by = e.by;
  corpses[p.slot] = { x: e.x, y: e.y, by, t: 0, rot: rnd(-0.6, 0.6) };
  blood(e.x, e.y, 90, 340); stamp(e.x, e.y, 30); stamp(e.x + 10, e.y + 6, 26);
  for (let i = 0; i < 4; i++) stamp(e.x + rnd(-40, 40), e.y + rnd(-30, 30), 12);
  doShake(28); doFlash(0.75); slowmo = 0.9; Sfx.play("death");
  if (by === "jaws" || by === "timer") { fxs.push({ kind: "jaws", x: e.x, y: e.y, t: 0, dur: 0.9 }); Sfx.play("jaws"); }
  else if (by === "gas") { smoke(e.x, e.y, 24, "rgba(80,255,110,"); fxs.push({ kind: "cough", x: e.x, y: e.y, t: 0, dur: 1.2 }); }
  else if (by === "laser") { fxs.push({ kind: "slice", x: e.x, y: e.y, t: 0, dur: 0.6 }); sparks(e.x, e.y, 30, "#ff5060"); }
  else if (by === "elec") { fxs.push({ kind: "zap", x: e.x, y: e.y, t: 0, dur: 0.9 }); sparks(e.x, e.y, 40, "#9ff"); }
  else if (by === "blade") { fxs.push({ kind: "slice", x: e.x, y: e.y, t: 0, dur: 0.6 }); }
  else if (by === "billy") { jump = 0.32; Sfx.play("laugh"); }
  else { fxs.push({ kind: "slice", x: e.x, y: e.y, t: 0, dur: 0.5 }); }
  if (by === "timer") { doFlash(1, "255,0,0"); }
  floatText(e.x, e.y - 40, p.name + " EST MORT", "#ff3355", 24);
  vib(p, [600, 100, 300, 80, 200]);
  send(p, { type: "dead", by });
}
function onFire(h) {
  if (h.kind === "jaws") { Sfx.play("jaws"); sparks(h.x, h.y, 20); doShake(6); }
  else if (h.kind === "gas") { Sfx.play("gas"); }
  else if (h.kind === "laser") { Sfx.play("laser"); doShake(3); }
  else if (h.kind === "elec") { Sfx.play("elec"); doShake(4); }
}

function buildOver(result) {
  const rank = {}; result.forEach((r, i) => { rank[r.slot] = i + 1; });
  const best = loadBest(), top = result[0] ? result[0].score : 0;
  const rec = top > best.score;
  if (rec) saveBest({ score: top, room: Math.max(best.room, g.room) });
  else if (g.room > best.room) saveBest({ score: best.score, room: g.room });
  const QUOTES = ["Live or die, make your choice.", "Game over.", "The only thing you can do now is run.", "Cause and effect, John.", "I want to play a game.", "Oh yes, there will be blood.", "Most people are so ungrateful to be alive."];
  return { result, rank, total: result.length, best: { score: Math.max(best.score, top), room: Math.max(best.room, g.room), rec }, quote: QUOTES[Math.floor(Math.random() * QUOTES.length)], room: g.room, cleared: g.cleared };
}
function enterOver() {
  phase = "over"; over0 = performance.now(); Sfx.stopAmbient(); Sfx.play("over");
  $("overBtns").hidden = false;
  list().forEach((p) => { p.wantReplay = false; });
  sendAll({ type: "gameover" });
}

// --- Particules et effets ---
function updateFx(dt) {
  particles = particles.filter((p) => {
    p.life -= dt; if (p.life <= 0) { if (p.kind === "blood" && Math.random() < 0.3) { decal.fillStyle = "rgba(120,0,12,.6)"; decal.beginPath(); decal.arc(p.x, p.y, p.size * 0.8, 0, 7); decal.fill(); } return false; }
    const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy = p.vy * k + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; return true;
  });
  texts = texts.filter((t) => { t.life -= dt; t.y -= 28 * dt; return t.life > 0; });
  fxs = fxs.filter((f) => { f.t += dt; return f.t < f.dur; });
  Object.values(corpses).forEach((k) => { k.t += dt; });
  shake = Math.max(0, shake - dt * 50); flash = Math.max(0, flash - dt * 2.2); jump = Math.max(0, jump - dt);
  if (banner) { banner.t -= dt; if (banner.t <= 0) banner = null; }
  if (say) { say.t -= dt; if (say.t <= 0) say = null; }
  if (g && g.hazards) g.hazards.forEach((h) => {
    if (h.kind === "gas" && h.state === "active" && Math.random() < dt * 30) emit(1, { x: h.x + rnd(-h.rr, h.rr) * 0.8, y: h.y + rnd(-h.rr, h.rr) * 0.6, vx: rnd(-10, 10), vy: rnd(-25, -5), life: rnd(1, 2), size: rnd(18, 36), color: "rgba(80,255,110,", kind: "smoke" });
    if (h.kind === "blade" && Math.random() < dt * 8) sparks(h.x, h.y, 1, "#ffcf70");
  });
}

// --- Dessin du jeu ---
function draw(now) {
  const t = now / 1000;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = "#000"; c.fillRect(0, 0, W, H);
  c.save();
  if (shake > 0) c.translate(rnd(-shake, shake) * 0.6, rnd(-shake, shake) * 0.6);
  c.drawImage(bgCv, 0, 0);
  const th = THEMES[g.theme];
  drawDoor(t);
  c.drawImage(decalCv, 0, 0);
  g.cage && drawPlates(t);
  g.hazards.forEach((h) => drawHazardBase(h, t));
  g.traps.forEach((tr) => { if (ok(img.beartrap)) { c.globalAlpha = tr.age < 0.8 ? 0.5 : 1; c.drawImage(img.beartrap, tr.x - 22, tr.y - 15, 44, 30); c.globalAlpha = 1; } });
  g.pieces.forEach((p) => drawPiece(p, t));
  g.powers.forEach((w) => drawPower(w, t));
  g.keys.forEach((k) => k.state === "free" && drawKey(k.x, k.y, t, 1));
  Object.entries(corpses).forEach(([slot, k]) => drawCorpse(g.players.find((p) => p.slot == slot), k, t));
  g.cage && drawCage(t);
  g.obstacles.forEach(drawObstacle);
  g.enemies.forEach((e) => drawEnemy(e, t));
  g.players.forEach((p) => drawPlayer(p, t));
  g.keys.forEach((k) => { if (k.state === "carried") { const p = g.players.find((q) => q.slot === k.carrier); if (p) drawKey(p.x + Math.cos(t * 3) * 6, p.y - 30 + Math.sin(t * 3) * 3, t, 0.8); } });
  g.hazards.forEach((h) => drawHazardTop(h, t));
  fxs.forEach(drawFxEffect);
  drawParticles();
  drawLighting(t, th);
  c.restore();
  // Superpositions plein écran
  if (g.evt && g.evt.kind === "strobe") { c.fillStyle = `rgba(255,255,255,${Math.sin(strobePh) > 0.85 ? 0.12 : 0})`; c.fillRect(0, 0, W, H); }
  const vg = c.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.85)");
  c.fillStyle = vg; c.fillRect(0, 0, W, H);
  if (flash > 0) { c.fillStyle = `rgba(${flashCol},${flash * 0.6})`; c.fillRect(0, 0, W, H); }
  if (jump > 0 && ok(img["billy-mask"])) { c.globalAlpha = Math.min(1, jump * 3); const m = img["billy-mask"], sc = H / m.naturalHeight * 1.3; c.drawImage(m, W / 2 - m.naturalWidth * sc / 2, -20, m.naturalWidth * sc, m.naturalHeight * sc); c.globalAlpha = 1; }
  // scanlines légères
  c.fillStyle = "rgba(0,0,0,.12)"; for (let y = 0; y < H; y += 3) c.fillRect(0, y, W, 1);
  drawTexts();
  drawHud(t);
}

function drawDoor(t) {
  const d = DOOR, open = g.doorOpen;
  c.save(); c.translate(d.x, d.y);
  c.fillStyle = "#111"; c.fillRect(-d.w / 2 - 8, -d.h / 2 - 8, d.w + 16, d.h + 16);
  c.fillStyle = open ? "#0b2f14" : "#1a1a1a"; c.fillRect(-d.w / 2, -d.h / 2, d.w, d.h);
  c.strokeStyle = "#555"; c.lineWidth = 3; c.strokeRect(-d.w / 2, -d.h / 2, d.w, d.h);
  if (!open) {
    c.strokeStyle = "#333"; c.beginPath(); c.moveTo(0, -d.h / 2); c.lineTo(0, d.h / 2); c.stroke();
    for (let i = 0; i < g.keyNeed; i++) { const x = (i - (g.keyNeed - 1) / 2) * 30; c.fillStyle = i < g.keyDone ? "#ffd43b" : "#000"; c.beginPath(); c.arc(x, 4, 8, 0, 7); c.fill(); c.strokeStyle = "#777"; c.stroke(); c.fillStyle = i < g.keyDone ? "#000" : "#444"; c.fillRect(x - 1.5, 4, 3, 9); }
    const on = Math.sin(t * 5) > 0; c.fillStyle = on ? "#ff2020" : "#600"; c.beginPath(); c.arc(0, -d.h / 2 + 10, 5, 0, 7); c.fill();
  } else {
    drawGlow("rgba(80,255,120,.9)", 0, 10, 90, 0.5 + Math.sin(t * 6) * 0.1);
    c.fillStyle = "#5cff7a"; c.font = "bold 14px 'Courier New'"; c.textAlign = "center"; c.fillText("SORTIE", 0, 5);
  }
  c.fillStyle = open ? "#5cff7a" : "#d00"; c.font = "bold 10px 'Courier New'"; c.textAlign = "center"; c.fillText(open ? "EXIT" : "VERROUILLÉ", 0, d.h / 2 + 18);
  c.restore();
}

function drawObstacle(o) {
  c.save(); c.translate(o.x, o.y);
  if (o.kind === "crate") {
    c.rotate(o.tilt); const s = o.r * 1.7;
    c.fillStyle = "#4a3722"; c.fillRect(-s / 2, -s / 2, s, s); c.strokeStyle = "#2a1d10"; c.lineWidth = 2; c.strokeRect(-s / 2, -s / 2, s, s);
    c.beginPath(); c.moveTo(-s / 2, -s / 2); c.lineTo(s / 2, s / 2); c.moveTo(s / 2, -s / 2); c.lineTo(-s / 2, s / 2); c.stroke();
  } else if (o.kind === "barrel") {
    const gr = c.createLinearGradient(-o.r, 0, o.r, 0); gr.addColorStop(0, "#3b1710"); gr.addColorStop(0.5, "#7a3a1c"); gr.addColorStop(1, "#2a0f0a");
    c.fillStyle = gr; c.beginPath(); c.arc(0, 0, o.r, 0, 7); c.fill(); c.strokeStyle = "#1a0a06"; c.lineWidth = 2; c.stroke();
    c.strokeStyle = "rgba(0,0,0,.5)"; c.beginPath(); c.arc(0, 0, o.r * 0.6, 0, 7); c.stroke();
  } else {
    const gr = c.createRadialGradient(-o.r * 0.3, -o.r * 0.3, 2, 0, 0, o.r); gr.addColorStop(0, "#6a6a66"); gr.addColorStop(1, "#2b2b29");
    c.fillStyle = gr; c.beginPath(); c.arc(0, 0, o.r, 0, 7); c.fill(); c.strokeStyle = "#111"; c.lineWidth = 2; c.stroke();
  }
  c.restore();
}

function drawPlates(t) {
  const cg = g.cage;
  cg.plates.forEach((pl) => {
    c.save(); c.translate(pl.x, pl.y);
    const on = g.targets().some((p) => Math.hypot(pl.x - p.x, pl.y - p.y) < pl.r);
    c.fillStyle = on ? "rgba(120,200,255,.35)" : "rgba(30,30,30,.7)"; c.beginPath(); c.arc(0, 0, pl.r, 0, 7); c.fill();
    c.strokeStyle = on ? "#7dd3ff" : "#666"; c.lineWidth = 3; c.setLineDash([8, 6]); c.lineDashOffset = -t * 20; c.stroke(); c.setLineDash([]);
    c.fillStyle = on ? "#bfe8ff" : "#888"; c.font = "bold 12px 'Courier New'"; c.textAlign = "center"; c.fillText("PLAQUE", 0, 4);
    if (on) drawGlow("rgba(120,200,255,.8)", 0, 0, 60, 0.4);
    c.restore();
  });
}
function drawCage(t) {
  const cg = g.cage; c.save(); c.translate(cg.x, cg.y);
  if (!cg.open) {
    c.strokeStyle = "#8a8f94"; c.lineWidth = 4; c.fillStyle = "rgba(0,0,0,.5)"; c.beginPath(); c.arc(0, 0, cg.r, 0, 7); c.fill(); c.stroke();
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; c.beginPath(); c.moveTo(Math.cos(a) * cg.r, Math.sin(a) * cg.r); c.lineTo(Math.cos(a + 0.4) * cg.r * 0.2, Math.sin(a + 0.4) * cg.r * 0.2); c.stroke(); }
    drawKey(0, 0, t, 0.8, true);
    if (cg.prog > 0) { c.strokeStyle = "#7dd3ff"; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, cg.r + 8, -1.57, -1.57 + 6.283 * cg.prog); c.stroke(); }
    c.fillStyle = "#ddd"; c.font = "bold 11px 'Courier New'"; c.textAlign = "center";
    c.fillText(cg.need >= 2 ? "2 PLAQUES ou 1 VIE" : "1 PLAQUE ou 1 VIE", 0, -cg.r - 14);
  }
  c.restore();
}

function drawKey(x, y, t, s, noBob) {
  c.save(); c.translate(x, y + (noBob ? 0 : Math.sin(t * 3 + x) * 3)); c.scale(s, s);
  drawGlow("rgba(255,210,60,.9)", 0, 0, 34, 0.5);
  c.strokeStyle = "#ffd43b"; c.fillStyle = "#ffd43b"; c.lineWidth = 4;
  c.beginPath(); c.arc(-10, 0, 7, 0, 7); c.stroke(); c.beginPath(); c.moveTo(-3, 0); c.lineTo(16, 0); c.stroke();
  c.fillRect(10, 0, 3, 8); c.fillRect(15, 0, 3, 6);
  c.restore();
}
function puzzlePath(s) {
  c.beginPath(); const h = s / 2;
  c.moveTo(-h, -h); c.lineTo(-s * 0.15, -h); c.arc(0, -h - s * 0.1, s * 0.2, Math.PI * 1.2, Math.PI * 1.8, false); c.lineTo(h, -h);
  c.lineTo(h, -s * 0.15); c.arc(h + s * 0.1, 0, s * 0.2, Math.PI * 1.7, Math.PI * 0.3, false); c.lineTo(h, h); c.lineTo(-h, h); c.closePath();
}
function drawPiece(p, t) {
  if (p.life - p.age < 3 && Math.floor(p.age * 8) % 2) return;
  c.save(); c.translate(p.x, p.y + Math.sin(t * 3 + p.id) * 2); c.rotate(Math.sin(t * 2 + p.id) * 0.3);
  const col = p.kind === "small" ? "#c1121f" : p.kind === "medium" ? "#e6e6e6" : "#ffd43b";
  drawGlow(col, 0, 0, p.kind === "big" ? 36 : 22, 0.45);
  c.fillStyle = col; puzzlePath(p.kind === "big" ? 20 : 15); c.fill(); c.strokeStyle = "rgba(0,0,0,.6)"; c.lineWidth = 1.5; c.stroke();
  c.restore();
}
function drawPower(w, t) {
  if (w.life - w.age < 3 && Math.floor(w.age * 8) % 2) return;
  c.save(); c.translate(w.x, w.y + Math.sin(t * 3) * 3);
  drawGlow("rgba(120,255,150,.9)", 0, 0, 34, 0.4);
  c.fillStyle = "rgba(0,0,0,.6)"; c.beginPath(); c.arc(0, 0, 17, 0, 7); c.fill(); c.strokeStyle = "#5cff7a"; c.lineWidth = 2; c.stroke();
  if (w.kind === "life") { c.fillStyle = "#fff"; c.fillRect(-3, -9, 6, 18); c.fillRect(-9, -3, 18, 6); c.fillStyle = "#d00"; c.fillRect(-1.5, -7, 3, 14); c.fillRect(-7, -1.5, 14, 3); }
  else if (w.kind === "speed") { c.rotate(-0.7); c.fillStyle = "#cfe"; c.fillRect(-9, -3, 14, 6); c.fillStyle = "#7dff9a"; c.fillRect(-7, -2, 9, 4); c.fillStyle = "#ccc"; c.fillRect(5, -1, 7, 2); c.fillRect(-12, -4, 3, 8); }
  else if (w.kind === "slow") { c.fillStyle = "#9cf"; c.fillRect(-10, -7, 20, 14); c.fillStyle = "#000"; c.beginPath(); c.arc(-4, 0, 3, 0, 7); c.arc(4, 0, 3, 0, 7); c.fill(); }
  else if (ok(img.beartrap)) c.drawImage(img.beartrap, -13, -9, 26, 18);
  c.restore();
}

function drawHazardBase(h, t) {
  const warn = h.state === "warn", act = h.state === "active", blink = Math.sin(t * 20) > 0;
  c.save();
  if (h.kind === "jaws") {
    c.translate(h.x, h.y);
    if (ok(img.beartrap)) { c.globalAlpha = h.state === "closed" ? 0.5 : 0.95; c.drawImage(img.beartrap, -JAW_R - 8, -JAW_R * 0.7, JAW_R * 2 + 16, (JAW_R * 2 + 16) * 0.68); c.globalAlpha = 1; }
    if (warn) { c.strokeStyle = blink ? "#ff2a3d" : "#5a0010"; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, JAW_R + 4, 0, 7); c.stroke(); c.fillStyle = "#ff2a3d"; c.font = "bold 16px 'Courier New'"; c.textAlign = "center"; if (blink) c.fillText("!", 0, -JAW_R - 8); }
  } else if (h.kind === "gas") {
    c.translate(h.x, h.y);
    c.fillStyle = "#222"; c.beginPath(); c.arc(0, 0, 11, 0, 7); c.fill(); c.strokeStyle = "#444"; c.lineWidth = 3; c.stroke();
    c.fillStyle = "#6f6"; c.font = "bold 10px 'Courier New'"; c.textAlign = "center"; c.fillText("GAZ", 0, 4);
    if (warn) { c.strokeStyle = blink ? "rgba(90,255,110,.9)" : "rgba(40,120,50,.5)"; c.lineWidth = 3; c.setLineDash([10, 8]); c.lineDashOffset = -t * 30; c.beginPath(); c.arc(0, 0, GAS_R * (0.7 + 0.3 * (1 - h.t / h.warn)), 0, 7); c.stroke(); c.setLineDash([]); }
  } else if (h.kind === "elec") {
    c.translate(h.x, h.y);
    c.fillStyle = "#15171a"; c.fillRect(-h.w / 2, -h.h / 2, h.w, h.h);
    c.strokeStyle = "rgba(255,255,255,.07)"; c.lineWidth = 1; for (let x = -h.w / 2; x < h.w / 2; x += 12) { c.beginPath(); c.moveTo(x, -h.h / 2); c.lineTo(x, h.h / 2); c.stroke(); }
    c.strokeStyle = warn ? (blink ? "#ffe34d" : "#4a4000") : "#8a7a10"; c.lineWidth = 5; c.setLineDash([14, 10]); c.strokeRect(-h.w / 2, -h.h / 2, h.w, h.h); c.setLineDash([]);
    if (warn && blink) { c.fillStyle = "rgba(255,230,70,.12)"; c.fillRect(-h.w / 2, -h.h / 2, h.w, h.h); }
  } else if (h.kind === "laser") {
    c.fillStyle = "#222"; c.fillRect(h.x1 - 8, h.y1 - 8, 16, 16); c.fillRect(h.x2 - 8, h.y2 - 8, 16, 16);
    c.fillStyle = warn || act ? "#f33" : "#611"; c.beginPath(); c.arc(h.x1, h.y1, 4, 0, 7); c.arc(h.x2, h.y2, 4, 0, 7); c.fill();
    if (warn) { c.strokeStyle = blink ? "rgba(255,40,50,.8)" : "rgba(120,0,10,.4)"; c.lineWidth = 2; c.setLineDash([12, 10]); c.beginPath(); c.moveTo(h.x1, h.y1); c.lineTo(h.x2, h.y2); c.stroke(); c.setLineDash([]); }
  } else if (h.kind === "blade") {
    c.strokeStyle = "#0a0a0a"; c.lineWidth = 8; c.beginPath(); c.moveTo(h.x1, h.y1); c.lineTo(h.x2, h.y2); c.stroke();
    c.strokeStyle = "#3a3a3a"; c.lineWidth = 2; c.setLineDash([6, 8]); c.stroke(); c.setLineDash([]);
  }
  c.restore();
}
function drawHazardTop(h, t) {
  const act = h.state === "active";
  if (h.kind === "jaws" && act) {
    c.save(); c.translate(h.x, h.y);
    const k = 1 - h.t / h.active;
    c.fillStyle = "#b9bec4"; c.strokeStyle = "#222"; c.lineWidth = 1.5;
    for (let s = -1; s <= 1; s += 2) {
      c.save(); c.translate(0, s * JAW_R * (1 - Math.min(1, k * 4)));
      for (let i = -4; i <= 4; i++) { c.beginPath(); c.moveTo(i * 8 - 4, 0); c.lineTo(i * 8, -s * 14); c.lineTo(i * 8 + 4, 0); c.closePath(); c.fill(); c.stroke(); }
      c.restore();
    }
    drawGlow("rgba(255,60,60,.8)", 0, 0, 50, 0.4); c.restore();
  } else if (h.kind === "gas" && act) {
    drawGlow("rgba(80,255,110,.5)", h.x, h.y, GAS_R * 1.4, 0.55 + Math.sin(t * 4) * 0.1);
  } else if (h.kind === "laser" && act) {
    c.save(); c.globalCompositeOperation = "lighter";
    c.strokeStyle = "rgba(255,30,40,.55)"; c.lineWidth = 22; c.beginPath(); c.moveTo(h.x1, h.y1); c.lineTo(h.x2, h.y2); c.stroke();
    c.strokeStyle = "#ff3040"; c.lineWidth = 8; c.stroke(); c.strokeStyle = "#fff"; c.lineWidth = 3; c.stroke();
    c.restore();
  } else if (h.kind === "elec" && act) {
    c.save(); c.globalCompositeOperation = "lighter"; c.strokeStyle = "#aef"; c.lineWidth = 2;
    for (let n = 0; n < 5; n++) { c.beginPath(); let x = h.x + rnd(-h.w / 2, h.w / 2), y = h.y - h.h / 2; c.moveTo(x, y); while (y < h.y + h.h / 2) { x += rnd(-18, 18); y += rnd(12, 24); c.lineTo(clamp(x, h.x - h.w / 2, h.x + h.w / 2), y); } c.stroke(); }
    c.fillStyle = "rgba(120,200,255,.18)"; c.fillRect(h.x - h.w / 2, h.y - h.h / 2, h.w, h.h); c.restore();
  } else if (h.kind === "blade") {
    c.save(); c.translate(h.x, h.y); c.rotate(h.spin || 0);
    c.fillStyle = "#aab0b6"; c.strokeStyle = "#222"; c.lineWidth = 1.5;
    c.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, r = i % 2 ? 14 : 22; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); c.stroke();
    c.fillStyle = "#7a0010"; c.beginPath(); c.arc(0, 0, 8, 0, 7); c.fill(); c.fillStyle = "#222"; c.beginPath(); c.arc(0, 0, 3, 0, 7); c.fill();
    c.restore();
  }
}

function drawPlayer(p, t) {
  const tr = trails[p.slot] || [];
  if (p.alive) {
    tr.forEach((q) => { c.globalAlpha = Math.max(0, q.a) * 0.35; c.fillStyle = p.color; c.beginPath(); c.arc(q.x, q.y, 9 * q.a, 0, 7); c.fill(); });
    c.globalAlpha = 1;
  }
  if (!p.alive) return;
  if (!p.connected) c.globalAlpha = 0.35;
  else if (p.hit > 0 && Math.floor(p.hit * 12) % 2) c.globalAlpha = 0.35;
  drawGlow(p.color, p.x, p.y, 40, 0.5);
  c.fillStyle = "rgba(0,0,0,.5)"; c.beginPath(); c.ellipse(p.x, p.y + 11, 12, 5, 0, 0, 7); c.fill();
  c.fillStyle = p.color; c.strokeStyle = "#000"; c.lineWidth = 2;
  c.beginPath(); c.arc(p.x, p.y, 13, 0, 7); c.fill(); c.stroke();
  c.fillStyle = "#111"; c.fillRect(p.x - 7, p.y - 5, 4, 5); c.fillRect(p.x + 3, p.y - 5, 4, 5);
  c.strokeStyle = "#111"; c.beginPath(); c.arc(p.x, p.y + 4, 4, 0.1, Math.PI - 0.1); c.stroke();
  if (p.speedT > 0) { c.strokeStyle = "rgba(120,255,150,.7)"; c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y, 18 + Math.sin(t * 12) * 2, 0, 7); c.stroke(); }
  c.globalAlpha = 1;
  c.font = "bold 11px 'Courier New'"; c.textAlign = "center"; c.fillStyle = "#fff"; c.strokeStyle = "#000"; c.lineWidth = 3;
  const label = p.name.replace("Prisonnier ", "P"); c.strokeText(label, p.x, p.y - 24); c.fillText(label, p.x, p.y - 24);
  if (p.reviving) { c.strokeStyle = "#aaf"; c.setLineDash([4, 4]); c.beginPath(); c.arc(p.x, p.y, 55, 0, 7); c.stroke(); c.setLineDash([]); }
}
function drawCorpse(p, k, t) {
  if (!p) return;
  c.save(); c.translate(k.x, k.y);
  c.fillStyle = "rgba(110,0,12,.7)"; c.beginPath(); c.ellipse(0, 2, 26, 15, 0, 0, 7); c.fill();
  c.rotate(k.rot + 1.2); c.fillStyle = p.color; c.globalAlpha = 0.55; c.beginPath(); c.ellipse(0, 0, 14, 8, 0, 0, 7); c.fill();
  c.globalAlpha = 1; c.fillStyle = "#111"; c.font = "bold 10px 'Courier New'"; c.textAlign = "center"; c.rotate(-k.rot - 1.2); c.fillText("x x", 0, -2);
  c.restore();
  // âme qui s'élève
  const a = clamp(1 - k.t / 2.5, 0.25, 1);
  c.globalAlpha = a * 0.6 + (Math.sin(t * 3) * 0.05); c.fillStyle = p.color;
  const fy = k.y - 24 - Math.min(28, k.t * 30) + Math.sin(t * 2) * 3;
  c.beginPath(); c.arc(k.x, fy, 9, Math.PI, 0); c.lineTo(k.x + 9, fy + 14); for (let i = 0; i < 3; i++) c.lineTo(k.x + 9 - (i + 1) * 6, fy + (i % 2 ? 14 : 9)); c.closePath(); c.fill();
  c.fillStyle = "#000"; c.fillRect(k.x - 5, fy - 2, 3, 4); c.fillRect(k.x + 2, fy - 2, 3, 4);
  c.globalAlpha = 1;
  if (p.reviveT > 0) {
    c.strokeStyle = "#aaf"; c.lineWidth = 5; c.beginPath(); c.arc(k.x, k.y, 30, -1.57, -1.57 + 6.283 * (p.reviveT / Hunt.REVIVE_TIME)); c.stroke();
  } else if (p.connected) { c.strokeStyle = "rgba(170,170,255,.35)"; c.lineWidth = 2; c.setLineDash([3, 5]); c.beginPath(); c.arc(k.x, k.y, 30, 0, 7); c.stroke(); c.setLineDash([]); }
  c.font = "10px 'Courier New'"; c.textAlign = "center"; c.fillStyle = "rgba(200,200,255,.7)"; c.fillText("RESTE À CÔTÉ POUR RÉANIMER", k.x, k.y + 46);
}

function drawEnemy(e, t) {
  if (e.kind === "billy") {
    c.save(); c.translate(e.x, e.y); const s = e.scale;
    c.fillStyle = "rgba(0,0,0,.5)"; c.beginPath(); c.ellipse(0, 28 * s, 36 * s, 9 * s, 0, 0, 7); c.fill();
    if (e.stun > 0) c.rotate(Math.sin(t * 30) * 0.08);
    c.scale(s * (e.face || 1) * 1, s);
    const rot = e.age * (e.stun > 0 ? 0 : 9);
    const wheel = (x, y, r) => { c.strokeStyle = "#0a0a0a"; c.lineWidth = 5; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); c.strokeStyle = "#b3001b"; c.lineWidth = 1.5; for (let i = 0; i < 6; i++) { const a = rot + i * 1.047; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.stroke(); } };
    wheel(-18, 26, 11); wheel(18, 26, 11); wheel(0, 14, 17);
    c.strokeStyle = "#8a0a1a"; c.lineWidth = 4; c.beginPath(); c.moveTo(0, 14); c.lineTo(-8, -6); c.moveTo(-14, -12); c.lineTo(8, -16); c.stroke();
    // marionnette : mâchoire qui s'ouvre
    if (ok(img["billy-puppet"])) {
      const im = img["billy-puppet"], w = 74, h = w * im.naturalHeight / im.naturalWidth, x0 = -w / 2, y0 = -h * 0.86 + Math.sin(t * 6 + e.id) * 1.5;
      const split = im.naturalHeight * 0.62, drop = e.mouth * 13;
      c.drawImage(im, 0, 0, im.naturalWidth, split, x0, y0, w, h * 0.62);
      if (drop > 0.5) { c.fillStyle = "#1a0004"; c.fillRect(x0 + w * 0.3, y0 + h * 0.62, w * 0.4, drop); c.fillStyle = "#e8e0c8"; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(x0 + w * 0.32 + i * 6, y0 + h * 0.62); c.lineTo(x0 + w * 0.35 + i * 6, y0 + h * 0.62 + 5); c.lineTo(x0 + w * 0.38 + i * 6, y0 + h * 0.62); c.fill(); } }
      c.drawImage(im, 0, split, im.naturalWidth, im.naturalHeight - split, x0, y0 + h * 0.62 + drop, w, h * 0.38);
      c.globalCompositeOperation = "lighter";
      const f = 0.6 + Math.sin(t * 17 + e.id) * 0.25;
      drawGlow("rgba(255,20,30,.95)", x0 + w * 0.42, y0 + h * 0.33, 14, f); drawGlow("rgba(255,20,30,.95)", x0 + w * 0.62, y0 + h * 0.33, 14, f);
      c.globalCompositeOperation = "source-over";
    }
    c.restore();
    if (e.stun > 0) { c.fillStyle = "#ffd43b"; for (let i = 0; i < 3; i++) { const a = t * 5 + i * 2.1; c.fillText("*", e.x + Math.cos(a) * 28, e.y - 62 * s + Math.sin(a) * 8); } }
    if (e.chomp > 0) drawGlow("rgba(255,0,20,.9)", e.x, e.y, 80 * s, 0.4);
  } else if (e.kind === "mask") {
    c.save(); c.translate(e.x, e.y + Math.sin(t * 5 + e.ph) * 4); c.globalAlpha = 0.75 + Math.sin(t * 9 + e.ph) * 0.2;
    drawGlow("rgba(255,20,40,.8)", 0, 0, 28, 0.6);
    if (ok(img["billy-puppet"])) { const im = img["billy-puppet"]; c.drawImage(im, 0, 0, im.naturalWidth, im.naturalHeight * 0.75, -17, -15, 34, 30); }
    c.restore();
  } else if (e.kind === "rat") {
    c.save(); c.translate(e.x, e.y); c.scale(e.face || 1, 1); const w = Math.sin(t * 30 + e.ph) * 2;
    c.fillStyle = "#2a2624"; c.beginPath(); c.ellipse(0, 0, 11, 6, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(9, 0, 5, 4, 0, 0, 7); c.fill();
    c.strokeStyle = "#4a3a3a"; c.lineWidth = 2; c.beginPath(); c.moveTo(-10, 0); c.quadraticCurveTo(-18, w * 2, -22, -w); c.stroke();
    c.fillStyle = "#f22"; c.fillRect(11, -2, 2, 2);
    c.fillStyle = "#1a1615"; c.fillRect(-5 + w, 5, 3, 3); c.fillRect(3 - w, 5, 3, 3);
    c.restore();
  }
}

function drawFxEffect(f) {
  const k = f.t / f.dur;
  if (f.kind === "jaws") {
    c.save(); c.translate(f.x, f.y); const o = Math.max(0, 1 - k * 3) * 50;
    c.fillStyle = "#c9ced3"; c.strokeStyle = "#111";
    for (let s = -1; s <= 1; s += 2) for (let i = -5; i <= 5; i++) { c.beginPath(); const y = s * (o + 4); c.moveTo(i * 10 - 5, y); c.lineTo(i * 10, y - s * 22); c.lineTo(i * 10 + 5, y); c.closePath(); c.fill(); c.stroke(); }
    c.restore();
  } else if (f.kind === "slice") {
    c.save(); c.globalCompositeOperation = "lighter"; c.strokeStyle = `rgba(255,60,70,${1 - k})`; c.lineWidth = 6 * (1 - k); c.beginPath(); c.moveTo(f.x - 70, f.y + 40); c.lineTo(f.x + 70, f.y - 40); c.stroke(); c.restore();
  } else if (f.kind === "zap") {
    c.save(); c.globalCompositeOperation = "lighter"; c.strokeStyle = `rgba(160,230,255,${1 - k})`; c.lineWidth = 2;
    for (let n = 0; n < 4; n++) { c.beginPath(); let x = f.x, y = f.y; c.moveTo(x, y); for (let i = 0; i < 6; i++) { x += rnd(-30, 30); y += rnd(-30, 30); c.lineTo(x, y); } c.stroke(); }
    c.restore();
  } else if (f.kind === "cough") {
    drawGlow("rgba(90,255,110,.8)", f.x, f.y, 60 + k * 40, 0.4 * (1 - k));
  }
}
function drawParticles() {
  particles.forEach((p) => {
    const a = clamp(p.life / (p.kind === "smoke" ? 1.2 : 0.6), 0, 1);
    if (p.kind === "smoke") { c.globalAlpha = a * 0.22; c.fillStyle = p.color + "1)"; c.beginPath(); c.arc(p.x, p.y, p.size * (2 - a), 0, 7); c.fill(); }
    else if (p.kind === "spark") { c.globalCompositeOperation = "lighter"; c.globalAlpha = a; c.fillStyle = p.color; c.fillRect(p.x, p.y, p.size, p.size); c.globalCompositeOperation = "source-over"; }
    else { c.globalAlpha = Math.min(1, a * 2); c.fillStyle = p.color; c.fillRect(p.x, p.y, p.size, p.size); }
  });
  c.globalAlpha = 1;
}
function drawTexts() {
  c.textAlign = "center";
  texts.forEach((t) => { c.globalAlpha = Math.min(1, t.life * 2); c.font = `bold ${t.size}px 'Courier New'`; c.lineWidth = 4; c.strokeStyle = "#000"; c.strokeText(t.text, t.x, t.y); c.fillStyle = t.color; c.fillText(t.text, t.x, t.y); });
  c.globalAlpha = 1;
}

// Éclairage : pénombre, panne de courant, lumières qui clignotent
function drawLighting(t, th) {
  const black = g.evt && g.evt.kind === "blackout";
  const fade = black ? clamp(Math.min(g.evt.dur - g.evt.t, g.evt.t) * 2, 0, 1) : 0;
  const base = 0.5 + fade * 0.46;
  const a = clamp(base + (1 - flick) * 0.35, 0, 0.97);
  lg.globalCompositeOperation = "source-over"; lg.clearRect(0, 0, W, H);
  lg.fillStyle = th.ambient; lg.globalAlpha = a; lg.fillRect(0, 0, W, H); lg.globalAlpha = 1;
  lg.globalCompositeOperation = "destination-out";
  g.players.forEach((p) => { if (p.alive) { const r = black ? 135 : 210; lg.globalAlpha = 1; lg.drawImage(lightSprite, p.x - r, p.y - r, r * 2, r * 2); } });
  g.keys.forEach((k) => { if (k.state === "free") lg.drawImage(lightSprite, k.x - 60, k.y - 60, 120, 120); });
  lg.drawImage(lightSprite, DOOR.x - 90, DOOR.y - 70, 180, 140);
  g.hazards.forEach((h) => { if (h.state === "warn" || h.state === "active") lg.drawImage(lightSprite, h.x - 70, h.y - 70, 140, 140); });
  if (!black) { const cx = W / 2 + Math.sin(t * 0.3) * 40; lg.drawImage(lightSprite, cx - 300, 60, 600, 480); }
  lg.globalCompositeOperation = "source-over";
  c.drawImage(lightCv, 0, 0);
  // teinte rouge / verte glauque
  c.fillStyle = th.tint + (0.07 + (1 - flick) * 0.05) + ")"; c.fillRect(0, 0, W, H);
  // halos additifs des pièges
  c.globalCompositeOperation = "lighter";
  g.hazards.forEach((h) => {
    if (h.state === "warn") drawGlow("rgba(255,20,30,.8)", h.x, h.y, (h.kind === "gas" ? GAS_R : 60) + 20, 0.25 + 0.2 * Math.sin(t * 20));
  });
  g.enemies.forEach((e) => { if (e.kind === "billy") drawGlow("rgba(255,20,30,.7)", e.x, e.y - 20, 90, 0.18); });
  c.globalCompositeOperation = "source-over";
}

// --- HUD ---
function fmtTime(s) { s = Math.max(0, Math.ceil(s)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); }
function drawHud(t) {
  c.textBaseline = "alphabetic";
  // minuteur
  const low = g.time < 10 && g.calm <= 0, lim = low && Math.sin(t * 16) > 0;
  c.save(); c.translate(W / 2 + 195 + (low ? rnd(-1.5, 1.5) : 0), 6);
  c.fillStyle = "rgba(10,0,0,.9)"; c.fillRect(-92, 0, 184, 54); c.strokeStyle = low ? "#ff1030" : "#5a0010"; c.lineWidth = 3; c.strokeRect(-92, 0, 184, 54);
  c.font = "bold 40px 'Courier New'"; c.textAlign = "center"; c.shadowColor = "#ff1030"; c.shadowBlur = low ? 22 : 12;
  c.fillStyle = lim ? "#ffffff" : "#ff1a38"; c.fillText(fmtTime(g.calm > 0 ? g.timeMax : g.time), 0, 40); c.shadowBlur = 0;
  c.restore();
  c.font = "bold 12px 'Courier New'"; c.textAlign = "center"; c.fillStyle = "#c4c4c4";
  c.fillText(`SALLE ${g.room}  ·  CLÉS ${g.keyDone}/${g.keyNeed}`, W / 2 + 195, 74);
  if (evtLabel) { c.fillStyle = Math.sin(t * 8) > 0 ? "#ff3355" : "#7a1020"; c.fillText("! " + evtLabel + " !", W / 2 + 195, 90); }
  // cartes joueurs
  c.textAlign = "left";
  g.players.forEach((p, i) => {
    const x = 10, y = 10 + i * 50;
    c.fillStyle = "rgba(0,0,0,.65)"; c.fillRect(x, y, 214, 44); c.fillStyle = p.color; c.fillRect(x, y, 4, 44);
    c.font = "bold 12px 'Courier New'"; c.fillStyle = p.connected ? p.color : "#666"; c.fillText(p.name + (p.connected ? "" : " (déco.)"), x + 10, y + 14);
    c.fillStyle = "#fff"; c.fillText(String(p.score), x + 10, y + 36);
    for (let h = 0; h < Math.max(3, p.lives); h++) { drawHeart(x + 90 + h * 17, y + 28, 6, h < p.lives ? "#e8001f" : "#3a1015"); }
    if (!p.alive) { c.fillStyle = "#ff3355"; c.font = "bold 11px 'Courier New'"; c.fillText("MORT", x + 160, y + 14); }
    else { if (p.hasKey) { c.fillStyle = "#ffd43b"; c.fillText("CLÉ", x + 160, y + 14); } if (p.mult > 1) { c.fillStyle = "#ff7b00"; c.fillText("x" + p.mult, x + 190, y + 36); } }
    if (p.pw) { c.fillStyle = "#222"; c.fillRect(x + 10, y + 40, 194, 3); c.fillStyle = "#5cff7a"; c.fillRect(x + 10, y + 40, 194 * (p.pw.t / p.pw.m), 3); }
    if (p.traps > 0) { c.fillStyle = "#ccc"; c.font = "10px 'Courier New'"; c.fillText("PIÈGES x" + p.traps, x + 130, y + 36); }
  });
  // TV de Billy + magnétophone + sous-titres
  if (say) {
    c.fillStyle = "rgba(0,0,0,.72)"; c.fillRect(0, H - 80, W, 80);
    c.fillStyle = Math.sin(t * 6) > 0 ? "#f22" : "#600"; c.beginPath(); c.arc(30, H - 76, 5, 0, 7); c.fill(); c.font = "bold 10px 'Courier New'"; c.fillStyle = "#c33"; c.textAlign = "left"; c.fillText("REC", 40, H - 72);
    if (ok(img.recorder)) c.drawImage(img.recorder, 14, H - 64, 82, 50);
    c.textAlign = "center"; c.fillStyle = "#fff"; c.font = "italic 17px 'Courier New'"; wrapText(`« ${say.en} »`, W / 2 + 40, H - 62, W - 260, 19);
    c.fillStyle = "#aaa"; c.font = "13px 'Courier New'"; wrapText(say.fr, W / 2 + 40, H - 24, W - 260, 16);
    drawTv(W - 156, 8, 146, 100, t);
  }
  if (banner) {
    const k = banner.t > 2.7 ? (3.2 - banner.t) / 0.5 : banner.t < 0.5 ? banner.t / 0.5 : 1;
    c.globalAlpha = clamp(k, 0, 1); c.fillStyle = "rgba(0,0,0,.6)"; c.fillRect(0, H / 2 - 70, W, 120);
    c.textAlign = "center"; c.shadowColor = "#ff1030"; c.shadowBlur = 24; c.fillStyle = "#e8001f"; c.font = "bold 64px 'Courier New'"; c.fillText("SALLE " + banner.n, W / 2, H / 2 - 4);
    c.shadowBlur = 0; c.fillStyle = "#bbb"; c.font = "18px 'Courier New'"; c.fillText(banner.theme, W / 2, H / 2 + 32); c.globalAlpha = 1;
  }
}
function drawTv(x, y, w, h, t) {
  c.fillStyle = "#101010"; c.fillRect(x - 6, y - 6, w + 12, h + 12); c.strokeStyle = "#444"; c.strokeRect(x - 6, y - 6, w + 12, h + 12);
  c.fillStyle = "#050000"; c.fillRect(x, y, w, h);
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  if (ok(img["billy-puppet"])) { const im = img["billy-puppet"]; c.globalAlpha = 0.95; c.drawImage(im, x + w * 0.05, y + h * 0.1 + Math.sin(t * 3) * 2, w * 0.9, w * 0.9 * im.naturalHeight / im.naturalWidth); c.globalAlpha = 1; }
  if (Math.random() < 0.25) snow(); c.globalAlpha = 0.14 + (Math.random() < 0.08 ? 0.3 : 0); c.imageSmoothingEnabled = false; c.drawImage(staticCv, x, y, w, h); c.imageSmoothingEnabled = true; c.globalAlpha = 1;
  c.fillStyle = "rgba(255,0,0,.1)"; for (let yy = y; yy < y + h; yy += 3) c.fillRect(x, yy, w, 1);
  c.restore();
}
function wrapText(text, x, y, maxW, lh) {
  const words = text.split(" "); let line = "", yy = y, lines = [];
  words.forEach((w) => { const t = line ? line + " " + w : w; if (c.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; });
  lines.push(line); if (lines.length > 2) yy -= lh * (lines.length - 1) * 0.5;
  lines.forEach((l, i) => c.fillText(l, x, yy + i * lh));
}
function drawHeart(x, y, s, col) {
  c.fillStyle = col; c.beginPath(); c.moveTo(x, y + s * 0.9);
  c.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.6, y - s * 1.3, x, y - s * 0.4);
  c.bezierCurveTo(x + s * 0.6, y - s * 1.3, x + s * 1.6, y - s * 0.2, x, y + s * 0.9); c.fill();
}

// --- Écran de fin ---
function drawOver(now) {
  const t = (now - over0) / 1000;
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = "#050000"; c.fillRect(0, 0, W, H);
  if (ok(img["billy-tricycle"])) { c.globalAlpha = 0.28; const im = img["billy-tricycle"], s = Math.max(W / im.naturalWidth, H / im.naturalHeight); c.drawImage(im, W / 2 - im.naturalWidth * s / 2, H / 2 - im.naturalHeight * s / 2, im.naturalWidth * s, im.naturalHeight * s); c.globalAlpha = 1; }
  if (Math.random() < 0.15) snow(); c.globalAlpha = 0.06; c.imageSmoothingEnabled = false; c.drawImage(staticCv, 0, 0, W, H); c.imageSmoothingEnabled = true; c.globalAlpha = 1;
  const vg = c.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, H); vg.addColorStop(0, "rgba(40,0,0,.2)"); vg.addColorStop(1, "rgba(0,0,0,.9)"); c.fillStyle = vg; c.fillRect(0, 0, W, H);
  const d = overData; if (!d) return;
  c.textAlign = "center"; c.textBaseline = "alphabetic";
  c.save(); c.translate(W / 2, 90); const sc = 1 + Math.max(0, 0.6 - t) * 1.5; c.scale(sc, sc);
  c.shadowColor = "#ff1030"; c.shadowBlur = 30; c.fillStyle = "#c4001f"; c.font = "bold 74px 'Courier New'"; c.fillText("GAME OVER", 0, 0); c.restore();
  // gouttes de sang
  c.fillStyle = "#8e0016"; for (let i = 0; i < 14; i++) { const x = W / 2 - 250 + i * 38 + (i * 37 % 11), len = Math.min(70, t * (22 + (i * 13) % 30)); c.fillRect(x, 96, 4, len); c.beginPath(); c.arc(x + 2, 96 + len, 4, 0, 7); c.fill(); }
  c.shadowBlur = 0; c.fillStyle = "#d9d9d9"; c.font = "italic 19px 'Courier New'"; c.fillText("« " + d.quote + " »", W / 2, 150);
  c.fillStyle = "#999"; c.font = "14px 'Courier New'"; c.fillText(`Salle atteinte : ${d.room}   ·   Salles réussies : ${d.cleared}`, W / 2, 178);
  d.result.forEach((r, i) => {
    const k = clamp((t - 0.6 - i * 0.35) / 0.3, 0, 1); if (k <= 0) return;
    const y = 215 + i * 48; c.globalAlpha = k; c.fillStyle = "rgba(0,0,0,.6)"; c.fillRect(W / 2 - 320 + (1 - k) * 80, y - 28, 640, 40);
    c.fillStyle = r.color; c.fillRect(W / 2 - 320 + (1 - k) * 80, y - 28, 5, 40);
    c.textAlign = "left"; c.font = "bold 22px 'Courier New'"; c.fillText(`${i + 1}. ${r.name}`, W / 2 - 300 + (1 - k) * 80, y);
    c.textAlign = "right"; c.fillStyle = "#fff"; c.fillText(String(r.score), W / 2 + 305, y);
    c.font = "12px 'Courier New'"; c.fillStyle = "#999"; c.fillText(`${r.pieces} pièces · ${r.helped} réanim.`, W / 2 + 150, y - 2);
    const pl = list().find((p) => p.slot === r.slot); if (pl && pl.wantReplay) { c.fillStyle = "#5cff7a"; c.fillText("PRÊT", W / 2 + 80, y - 2); }
    c.globalAlpha = 1;
  });
  c.textAlign = "center";
  const by = 215 + d.result.length * 48 + 18;
  c.font = "bold 16px 'Courier New'"; c.fillStyle = d.best.rec && Math.sin(t * 6) > 0 ? "#ffd43b" : "#ff7b00";
  c.fillText(d.best.rec ? `NOUVEAU RECORD : ${d.best.score}` : `Meilleur score : ${d.best.score}  ·  Meilleure salle : ${d.best.room}`, W / 2, by);
}

// Sécurité : un défaut de rendu ne doit pas bloquer la partie
addEventListener("error", () => {});
