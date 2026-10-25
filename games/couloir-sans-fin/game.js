// Le Couloir sans fin : runner à la première personne dans un couloir hanté.
// Rendu canvas en fausse 3D (projection perspective), sons synthétisés en WebAudio.

const cv = document.getElementById("game");
const g = cv.getContext("2d");
const W = cv.width, H = cv.height;

// --- Projection -------------------------------------------------------------
const CX = W / 2, HY = H * 0.45, U = 260, D = 2;   // centre, horizon, échelle, distance focale
const WALL = 1.8, CEIL = 2.6, SEG = 2, FAR = 60;   // demi-largeur, plafond, longueur d'une dalle
let camX = 0, camY = 1, yaw = 0;   // yaw > 0 : on regarde vers la droite (pendant un virage)
const NEAR = 0.12;

// Coordonnées locales (x latéral, y hauteur, z devant le joueur) -> repère de l'œil.
// L'œil est à D derrière le joueur dans la direction du regard ; il pivote autour du joueur.
function toCam(x, y, z) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const dx = x - (camX - D * s), dz = z + D * c;
  return [dx * c - dz * s, y, dx * s + dz * c];
}
function projCam(p) {
  const k = D * U / p[2];
  return [CX + p[0] * k, HY + (camY - p[1]) * k, D / p[2]];
}
// Point derrière la caméra : s = -1, à ignorer par l'appelant.
function proj(x, y, z) {
  const c = toCam(x, y, z);
  return c[2] < NEAR ? [0, 0, -1] : projCam(c);
}
function clipNear(pts) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], ain = a[2] >= NEAR, bin = b[2] >= NEAR;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = (NEAR - a[2]) / (b[2] - a[2]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]);
    }
  }
  return out;
}
function fillPoly(cam, fill) {
  const pts = clipNear(cam);
  if (pts.length < 3) return;
  g.beginPath();
  pts.forEach((c, i) => { const p = projCam(c); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); });
  g.closePath(); g.fillStyle = fill; g.fill();
}
// Dessin immédiat (obstacles)
function quad(pts, fill) { fillPoly(pts.map((p) => toCam(...p)), fill); }

// Décor : les polygones sont collectés puis triés du plus loin au plus proche.
let polys = [];
function addPoly(pts, r, gg, b, k, bias = 0) {
  // ce qui est entièrement derrière le joueur ne se voit pas (mais l'œil, lui, est 2 m en arrière)
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  if (Math.max(...pts.map(([x, , z]) => (x - camX) * sy + z * cy)) < -0.3) return;
  const cam = pts.map((p) => toCam(...p));
  let depth = 0;
  cam.forEach((c) => { depth += c[2]; });
  depth /= cam.length;
  if (Math.max(...cam.map((c) => c[2])) < NEAR) return;
  polys.push({ cam, depth: depth - bias, fill: rgb(r, gg, b, k * fog(depth - D)) });
}
function flushPolys() {
  polys.sort((a, b) => b.depth - a.depth);
  polys.forEach((p) => fillPoly(p.cam, p.fill));
  polys = [];
}
const fog = (z) => Math.max(0, Math.min(1, 1 - z / (FAR * 0.75)));
const rgb = (r, gg, b, k) => `rgb(${r * k | 0},${gg * k | 0},${b * k | 0})`;
const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// --- Sons -------------------------------------------------------------------
const Sfx = (() => {
  let ctx = null, master = null, noiseBuf = null, drone = null;
  let muted = false;
  try { muted = localStorage.getItem("couloir.muted") === "1"; } catch (e) {}

  function init() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function osc(type, f0, f1, t, dur, vol) {
    const o = ctx.createOscillator(), gn = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn); gn.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(t, dur, vol, type, f0, f1) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(gn); gn.connect(master); s.start(t); s.stop(t + dur + 0.05);
  }
  const sounds = {
    step() { const t = ctx.currentTime; osc("sine", 90, 45, t, 0.09, 0.25); noise(t, 0.05, 0.08, "lowpass", 900, 200); },
    jump() { const t = ctx.currentTime; noise(t, 0.3, 0.2, "bandpass", 400, 2200); },
    slide() { const t = ctx.currentTime; noise(t, 0.45, 0.22, "lowpass", 2500, 300); },
    swap() { const t = ctx.currentTime; noise(t, 0.12, 0.08, "highpass", 3000, 1500); },
    candy() { const t = ctx.currentTime; osc("triangle", 880, 880, t, 0.1, 0.15); osc("triangle", 1320, 1320, t + 0.07, 0.16, 0.15); },
    beat() { const t = ctx.currentTime; osc("sine", 60, 40, t, 0.15, 0.5); osc("sine", 55, 38, t + 0.18, 0.15, 0.35); },
    scream() {
      const t = ctx.currentTime;
      osc("sawtooth", 900, 140, t, 1.1, 0.5); osc("square", 640, 90, t, 1.0, 0.25);
      noise(t, 1.0, 0.6, "bandpass", 3000, 400); osc("sine", 80, 30, t, 1.2, 0.8);
    },
  };
  function play(name) { if (ctx && sounds[name]) sounds[name](); }


  // --- Musique : boîte à musique en la mineur, de plus en plus rapide -------
  // Mélodie en demi-temps (0 = silence), MIDI.
  const MELODY = [69, 72, 76, 72, 77, 76, 72, 0, 69, 72, 76, 81, 80, 76, 71, 0,
                  69, 72, 76, 72, 77, 76, 72, 69, 68, 71, 74, 71, 69, 0, 0, 0];
  const BASS = [45, 45, 41, 41, 40, 40, 45, 44];
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  let mus = null, tempo = 1;

  function bell(f, t, vol, dur) {
    osc("sine", f, f, t, dur, vol);
    osc("triangle", f * 2.01, f * 2.01, t, dur * 0.4, vol * 0.25);
  }
  function startMusic() {
    if (!ctx || mus) return;
    mus = { step: 0, next: ctx.currentTime + 0.1 };
    mus.timer = setInterval(() => {
      const beat = 0.24 / tempo;
      while (mus && mus.next < ctx.currentTime + 0.15) {
        const i = mus.step % MELODY.length, t = mus.next;
        const m = MELODY[i];
        // désaccord léger qui grandit avec la vitesse : la boîte à musique se dérègle
        const wob = 1 + (Math.random() - 0.5) * 0.012 * tempo;
        if (m) bell(hz(m) * wob, t, 0.11, 0.9);
        if (i % 4 === 0) { const b = hz(BASS[(i / 4) % BASS.length]); osc("triangle", b, b, t, beat * 3.5, 0.13); }
        if (tempo > 1.6 && i % 2 === 1) noise(t, 0.04, 0.05, "highpass", 6000, 4000);
        mus.step++; mus.next += beat;
      }
    }, 25);
  }
  function stopMusic() { if (mus) { clearInterval(mus.timer); mus = null; } }
  function setTempo(k) { tempo = k; }

  // Coup orchestral dissonant au moment du screamer, puis la boîte à musique qui meurt.
  function stinger() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const f = ctx.createBiquadFilter(); f.type = "lowpass";
    f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(6000, t + 0.08);
    f.frequency.exponentialRampToValueAtTime(300, t + 2.5);
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    f.connect(gn); gn.connect(master);
    // grappe de demi-tons (cordes stridentes) + octave grave
    [57, 58, 59, 63, 64, 70, 71, 45, 46].forEach((m) => {
      [-0.08, 0.08].forEach((det) => {
        const o = ctx.createOscillator(); o.type = "sawtooth";
        o.frequency.setValueAtTime(hz(m + det), t);
        o.frequency.exponentialRampToValueAtTime(hz(m + det - 1.5), t + 2.8);   // tout glisse vers le bas
        o.connect(f); o.start(t); o.stop(t + 2.9);
      });
    });
    // timbale
    osc("sine", 70, 35, t, 1.2, 0.9); noise(t, 0.3, 0.5, "lowpass", 600, 80);
    // la boîte à musique ralentit et se désaccorde
    [76, 72, 69, 68, 64].forEach((m, i) => bell(hz(m) * (1 - i * 0.025), t + 1.3 + i * (0.35 + i * 0.12), 0.12, 1.4));
  }

  function startDrone() {
    if (!ctx || drone) return;
    const gn = ctx.createGain(); gn.gain.value = 0.05;
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 320;
    const oscs = [55, 55.7, 82.4].map((fr) => { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = fr; o.connect(f); o.start(); return o; });
    f.connect(gn); gn.connect(master);
    drone = { gn, oscs };
  }
  function stopDrone() {
    if (!drone) return;
    const d = drone; drone = null;
    d.gn.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
    d.oscs.forEach((o) => o.stop(ctx.currentTime + 1));
  }
  function toggle() {
    muted = !muted;
    try { localStorage.setItem("couloir.muted", muted ? "1" : "0"); } catch (e) {}
    if (master) master.gain.value = muted ? 0 : 0.8;
    return muted;
  }
  return { init, play, startDrone, stopDrone, startMusic, stopMusic, setTempo, stinger, toggle, get muted() { return muted; } };
})();

// --- État de la partie ------------------------------------------------------
const LANES = [-1, 0, 1];
let state = "menu";
let dist, speed, lane, jumpY, jumpV, jumpG = 15, slideT, slideAge, slideHeld = false, obstacles, nextRow, candies, deathT, stepAcc, beatAcc, shake, flash;
let junction, prevRoom, nextJ, pendingTurn;   // salle de virage à venir / celle qu'on vient de passer
let best = 0;
try { best = +localStorage.getItem("couloir.best") || 0; } catch (e) {}

const trapImg = new Image();
trapImg.src = "../pumpkin-hunt/img/beartrap.png";

function reset() {
  dist = 0; speed = 12; lane = 0; camX = 0; jumpY = 0; jumpV = 0; slideT = 0; slideAge = 0;
  obstacles = []; nextRow = 30; candies = 0; deathT = 0; stepAcc = 0; beatAcc = 0; shake = 0; flash = 0;
  junction = null; prevRoom = null; nextJ = 140 + Math.random() * 60; pendingTurn = 0; yaw = 0;
}
reset();

// Une "rangée" d'obstacles : il reste toujours au moins un passage possible.
function spawnRow(z) {
  const r = Math.random();
  const hard = Math.min(1, dist / 1500);
  if (r < 0.15 + hard * 0.05) { obstacles.push({ type: "pit", lane: 0, z }); return; }
  if (r < 0.32 + hard * 0.08) { obstacles.push({ type: "bar", lane: 0, z }); return; }
  const shuffled = LANES.slice().sort(() => Math.random() - 0.5);
  const blocked = Math.random() < 0.35 + hard * 0.4 ? 2 : 1;
  shuffled.slice(0, blocked).forEach((l) => {
    const t = Math.random();
    obstacles.push({ type: t < 0.45 ? "coffin" : t < 0.75 ? "trap" : "blade", lane: l, z });
  });
  if (Math.random() < 0.6) {
    const free = shuffled[blocked];
    for (let i = 0; i < 3; i++) obstacles.push({ type: "candy", lane: free, z: z + 1.5 + i * 1.6 });
  }
}

// --- Entrées ----------------------------------------------------------------
function move(dir) {
  // près d'une salle de virage, gauche/droite sert à tourner (on peut appuyer un peu en avance)
  if (junction && junction.sides[dir > 0 ? "R" : "L"] && junction.z + WALL < 14) { pendingTurn = dir; return; }
  const nl = Math.max(-1, Math.min(1, lane + dir));
  if (nl !== lane) { lane = nl; Sfx.play("swap"); }
}
function jump() {
  if (jumpY > 0.001 || jumpV > 0) return;
  // durée du saut réglée sur la vitesse : on franchit toujours ~9 m, sommet à 0,95
  const T = Math.max(0.38, 9 / speed);
  jumpV = 3.8 / T; jumpG = 2 * jumpV / T;
  slideT = 0; Sfx.play("jump");
}
function slide() {
  if (jumpY > 0.001) { jumpV = Math.min(jumpV, -jumpV - 6); return; }   // retombée rapide
  if (slideT > 0) return;   // déjà en glissade : maintenir la touche la prolonge (voir update)
  Sfx.play("slide");
  slideT = 0.7; slideAge = 0;
}

addEventListener("keydown", (e) => {
  if (e.code === "KeyM") { toggleMute(); return; }
  if (state !== "play") {
    if ((e.code === "Space" || e.code === "Enter") && !(state === "dead" && deathT < 1.2)) { e.preventDefault(); start(); }
    return;
  }
  if (e.code === "ArrowDown" || e.code === "KeyS") slideHeld = true;
  if (e.repeat) { e.preventDefault(); return; }
  switch (e.code) {
    case "ArrowLeft": case "KeyA": case "KeyQ": move(-1); break;
    case "ArrowRight": case "KeyD": move(1); break;
    case "ArrowUp": case "KeyW": case "KeyZ": case "Space": jump(); break;
    case "ArrowDown": case "KeyS": slide(); break;
    default: return;
  }
  e.preventDefault();
});

addEventListener("keyup", (e) => { if (e.code === "ArrowDown" || e.code === "KeyS") slideHeld = false; });
addEventListener("blur", () => { slideHeld = false; });

// Glissements tactiles pour jouer sur téléphone
let touch0 = null;
cv.addEventListener("touchstart", (e) => { const t = e.touches[0]; touch0 = [t.clientX, t.clientY]; }, { passive: true });
cv.addEventListener("touchend", (e) => {
  if (!touch0 || state !== "play") return;
  const t = e.changedTouches[0], dx = t.clientX - touch0[0], dy = t.clientY - touch0[1];
  touch0 = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 25) { jump(); return; }
  if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 1 : -1); else if (dy < 0) jump(); else slide();
});

const muteBtn = document.getElementById("mute");
function toggleMute() { muteBtn.classList.toggle("off", Sfx.toggle()); }
muteBtn.classList.toggle("off", Sfx.muted);
muteBtn.addEventListener("click", (e) => { e.currentTarget.blur(); toggleMute(); });

const $ = (id) => document.getElementById(id);
$("best1").textContent = best;
$("play").addEventListener("click", start);
$("again").addEventListener("click", start);

function start() {
  Sfx.init(); Sfx.startDrone(); Sfx.startMusic();
  reset(); state = "play";
  $("menu").hidden = true; $("over").hidden = true;
}

function die() {
  state = "dead"; deathT = 0; shake = 1;
  Sfx.stopDrone(); Sfx.stopMusic(); Sfx.play("scream"); Sfx.stinger();
  const m = Math.floor(dist);
  const record = m > best;
  if (record) { best = m; try { localStorage.setItem("couloir.best", best); } catch (e) {} }
  setTimeout(() => {
    $("dist").textContent = m; $("candies").textContent = candies;
    $("best2").textContent = best; $("best1").textContent = best;
    $("newbest").hidden = !record; $("over").hidden = false;
  }, 1300);
}

// --- Logique ----------------------------------------------------------------
function newJunction() {
  const r = Math.random();
  const sides = r < 0.38 ? { L: true, R: false } : r < 0.76 ? { L: false, R: true } : { L: true, R: true };
  junction = { z: FAR + 12, sides: { F: false, B: true, ...sides } };
}

// On change de repère : la nouvelle direction devient "devant", la caméra pivote ensuite de 90° vers elle.
function turn(dir) {
  const J = junction.z, s = junction.sides;
  const sides = dir > 0 ? { F: s.R, R: s.B, B: s.L, L: s.F } : { F: s.L, L: s.B, B: s.R, R: s.F };
  prevRoom = { z: dir > 0 ? -camX : camX, sides };
  camX = Math.max(-1.4, Math.min(1.4, dir > 0 ? J : -J));
  lane = 0; yaw = -dir * Math.PI / 2;
  junction = null; pendingTurn = 0; obstacles = [];
  nextRow = 14; nextJ = 160 + Math.random() * 120;
  Sfx.play("slide");
}

function update(dt) {
  if (state === "dead") { deathT += dt; shake *= 0.94; return; }
  if (state !== "play") { dist = (dist || 0) + dt * 3; camX = Math.sin(dist * 0.1) * 0.3; return; }   // menu : lente dérive

  speed = Math.min(36, 12 + dist * 0.012);
  Sfx.setTempo(speed / 12 * 0.6 + 0.4);
  const dz = speed * dt;
  dist += dz;

  camX += (lane - camX) * Math.min(1, dt * 14);
  if (jumpV !== 0 || jumpY > 0) {
    jumpV -= jumpG * dt; jumpY += jumpV * dt;
    if (jumpY <= 0) { jumpY = 0; jumpV = 0; Sfx.play("step"); }
  }
  if (slideT > 0) {
    slideAge += dt; slideT -= dt;
    if (slideHeld && jumpY === 0) slideT = Math.max(slideT, 0.17);
  }
  const slideK = slideT > 0 ? Math.min(1, slideT * 6, slideAge * 10) : 0;
  const bob = jumpY > 0 || slideT > 0 ? 0 : Math.sin(dist * 1.6) * 0.035;
  camY = 1 + jumpY - slideK * 0.55 + bob;

  stepAcc += dz;
  if (stepAcc > 2 && jumpY === 0) { stepAcc = 0; Sfx.play("step"); }
  beatAcc += dt;
  if (beatAcc > Math.max(0.45, 1.3 - speed * 0.025)) { beatAcc = 0; Sfx.play("beat"); }

  yaw *= Math.max(0, 1 - dt * 9);
  if (prevRoom && (prevRoom.z -= dz) < -45) prevRoom = null;
  nextJ -= dz;
  if (!junction && nextJ <= 0) newJunction();
  if (junction) {
    junction.z -= dz;
    const wall = junction.z + WALL;   // distance au mur du fond
    if (pendingTurn && wall <= 4.2) turn(pendingTurn);
    else if (wall < 0.6) return die();
  }

  nextRow -= dz;
  if (nextRow <= 0 && junction && junction.z - 16 < FAR) nextRow = 5;   // pas d'obstacle juste avant un virage
  if (nextRow <= 0) {
    spawnRow(FAR);
    nextRow = speed * (0.75 + Math.random() * 0.55);   // au moins 0,75 s pour réagir
  }

  const pl = Math.round(camX);
  for (const o of obstacles) {
    o.z -= dz;
    if (o.done || o.z > 0.35) continue;
    o.done = true;
    const same = o.type === "pit" || o.type === "bar" || o.lane === pl;
    if (!same) continue;
    if (o.type === "candy") { if (jumpY < 1.3) { o.taken = true; candies++; Sfx.play("candy"); flash = 0.25; } continue; }
    if (o.type === "coffin") return die();
    if ((o.type === "trap" || o.type === "pit") && jumpY < 0.3) return die();
    if ((o.type === "bar" || o.type === "blade") && slideT <= 0) return die();
  }
  obstacles = obstacles.filter((o) => o.z > -1.5);
  if (flash > 0) flash -= dt;
}

// --- Rendu ------------------------------------------------------------------
let torches = [];

// Un tronçon droit de couloir : départ (ox, oz) au milieu du sol, direction (ux, uz), de t=a à t=b.
// phase décale le découpage en dalles pour que le décor défile avec la distance.
function corridorPiece(ox, oz, ux, uz, a, b, phase, t, lit) {
  const px = uz, pz = -ux;   // vecteur "droite" du tronçon
  const P = (tt, lat, y) => [ox + ux * tt + px * lat, y, oz + uz * tt + pz * lat];
  let t0 = a;
  while (t0 < b) {
    const idx = Math.floor((t0 + phase) / SEG + 1e-6);
    const t1 = Math.min(b, (idx + 1) * SEG - phase);
    const torch = !lit ? 0 : idx % 5 === 0 ? 1 : (idx % 5 === 1 || idx % 5 === 4) ? 0.5 : 0;
    const flick = 0.85 + Math.sin(t * 13 + idx) * 0.08 + Math.sin(t * 31 + idx * 3) * 0.07;
    const L = 0.45 + 0.55 * torch * flick, alt = idx % 2 ? 1 : 0.85;

    addPoly([P(t0, -WALL, 0), P(t0, WALL, 0), P(t1, WALL, 0), P(t1, -WALL, 0)], 70, 48, 40, L * alt);
    addPoly([P(t0, -WALL, CEIL), P(t0, WALL, CEIL), P(t1, WALL, CEIL), P(t1, -WALL, CEIL)], 30, 22, 26, L);
    addPoly([P(t0, -WALL, 0), P(t0, -WALL, CEIL), P(t1, -WALL, CEIL), P(t1, -WALL, 0)], 64, 52, 60, L * alt);
    addPoly([P(t0, WALL, 0), P(t0, WALL, CEIL), P(t1, WALL, CEIL), P(t1, WALL, 0)], 58, 48, 56, L * alt);
    // plinthes + lignes des couloirs
    addPoly([P(t0, -WALL, 0), P(t0, -WALL, 0.25), P(t1, -WALL, 0.25), P(t1, -WALL, 0)], 25, 15, 15, L, 0.01);
    addPoly([P(t0, WALL, 0), P(t0, WALL, 0.25), P(t1, WALL, 0.25), P(t1, WALL, 0)], 25, 15, 15, L, 0.01);
    [-0.5, 0.5].forEach((x) => addPoly([P(t0, x - 0.015, 0), P(t0, x + 0.015, 0), P(t1, x + 0.015, 0), P(t1, x - 0.015, 0)], 30, 20, 16, L, 0.01));

    if (t1 - t0 > SEG * 0.9) {
      // portes condamnées
      if (lit && idx % 7 === 3) {
        const sx = hash(idx) < 0.5 ? -WALL : WALL, ta = t0 + 0.3, tb = t0 + 1.6;
        addPoly([P(ta, sx, 0), P(ta, sx, 2.0), P(tb, sx, 2.0), P(tb, sx, 0)], 60, 10, 12, 1, 0.02);
        addPoly([P(ta + 0.1, sx, 0.1), P(ta + 0.1, sx, 1.9), P(tb - 0.1, sx, 1.9), P(tb - 0.1, sx, 0.1)], 12, 6, 8, 1, 0.03);
      }
      // taches de sang au sol
      if (hash(idx * 3.1) < 0.18) {
        const bx = (hash(idx * 7.7) - 0.5) * 2.6, bt = t0 + 0.8;
        addPoly([P(bt - 0.12, bx - 0.35, 0), P(bt - 0.18, bx + 0.1, 0), P(bt - 0.05, bx + 0.38, 0), P(bt + 0.15, bx + 0.2, 0), P(bt + 0.12, bx - 0.3, 0)], 110, 0, 10, 0.8, 0.02);
      }
      if (lit && idx % 5 === 0) {
        const p = P(t0 + 1, (idx / 5) % 2 ? -WALL + 0.05 : WALL - 0.05, 1.7);
        torches.push({ p, idx });
      }
    }
    t0 = t1;
  }
}

// Salle de virage centrée en (0, cz). sides = côtés ouverts { F, B, L, R }. skip = côté relié au couloir principal.
function drawRoom(room, skip, t, arrow) {
  const cz = room.z, S = room.sides, Wl = WALL;
  for (const [x0, x1] of [[-Wl, 0], [0, Wl]]) for (const [z0, z1] of [[cz - Wl, cz], [cz, cz + Wl]]) {
    addPoly([[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]], 66, 44, 38, 0.55);
    addPoly([[x0, CEIL, z0], [x1, CEIL, z0], [x1, CEIL, z1], [x0, CEIL, z1]], 30, 22, 26, 0.55);
  }
  const walls = {
    F: [[-Wl, cz + Wl], [Wl, cz + Wl]], B: [[Wl, cz - Wl], [-Wl, cz - Wl]],
    L: [[-Wl, cz - Wl], [-Wl, cz + Wl]], R: [[Wl, cz + Wl], [Wl, cz - Wl]],
  };
  const dirs = { F: [0, 1], B: [0, -1], L: [-1, 0], R: [1, 0] };
  for (const k of ["F", "B", "L", "R"]) {
    if (k === skip) continue;
    const [[ax, az], [bx, bz]] = walls[k];
    if (!S[k]) {
      for (let i = 0; i < 2; i++) {
        const u0 = i / 2, u1 = (i + 1) / 2;
        const A = [ax + (bx - ax) * u0, az + (bz - az) * u0], B = [ax + (bx - ax) * u1, az + (bz - az) * u1];
        addPoly([[A[0], 0, A[1]], [A[0], CEIL, A[1]], [B[0], CEIL, B[1]], [B[0], 0, B[1]]], 70, 56, 64, 0.6);
      }
    } else {
      const [ux, uz] = dirs[k];
      corridorPiece(ux * Wl, cz + uz * Wl, ux, uz, 0, 28, 0, t, false);
    }
  }
  // flèche(s) de sang sur le mur du fond pour indiquer le virage
  if (arrow && !S.F) {
    const z = cz + Wl - 0.02, pulse = 0.75 + 0.25 * Math.sin(t * 8);
    [["L", -1], ["R", 1]].forEach(([k, d]) => {
      if (!S[k]) return;
      addPoly([[0, 1.15, z], [d * 0.5, 1.15, z], [d * 0.5, 1.35, z], [0, 1.35, z]], 200, 10, 20, pulse, 0.05);
      addPoly([[d * 0.5, 0.95, z], [d * 1.05, 1.25, z], [d * 0.5, 1.55, z]], 200, 10, 20, pulse, 0.05);
    });
  }
}

function drawCorridor(t) {
  torches = [];
  const a = prevRoom ? prevRoom.z + WALL : -1.5;
  const b = junction ? Math.min(FAR, junction.z - WALL) : FAR;
  if (b > a) corridorPiece(0, 0, 0, 1, a, b, dist, t, true);
  if (junction && junction.z - WALL < FAR) drawRoom(junction, "B", t, true);
  if (prevRoom) drawRoom(prevRoom, "F", t, false);
  flushPolys();

  // torches murales (après les murs pour que la lueur passe devant)
  g.globalCompositeOperation = "lighter";
  for (const { p: [x, y, z], idx } of torches) {
    const c = toCam(x, y, z);
    if (c[2] < 0.4) continue;
    const p = projCam(c), r = p[2] * U, f = fog(c[2] - D);
    const fl = 0.8 + Math.sin(t * 17 + idx) * 0.2;
    const gr = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 1.4);
    gr.addColorStop(0, `rgba(255,170,60,${0.55 * f * fl})`);
    gr.addColorStop(1, "rgba(255,80,0,0)");
    g.fillStyle = gr; g.fillRect(p[0] - r * 1.4, p[1] - r * 1.4, r * 2.8, r * 2.8);
    g.fillStyle = `rgba(255,230,140,${f})`;
    g.beginPath(); g.ellipse(p[0], p[1] - r * 0.05 * fl, r * 0.05, r * 0.11 * fl, 0, 0, Math.PI * 2); g.fill();
  }
  g.globalCompositeOperation = "source-over";
}

function drawObstacle(o, t) {
  if (o.taken || o.z < -0.5 || proj(o.lane, 0.5, o.z)[2] <= 0) return;
  const f = fog(o.z), x = o.lane;
  if (o.type === "pit") {
    quad([[-WALL, 0.01, o.z - 0.2], [WALL, 0.01, o.z - 0.2], [WALL, 0.01, o.z + 1.6], [-WALL, 0.01, o.z + 1.6]], "#000");
    const a = proj(-WALL, 0.01, o.z - 0.2), b = proj(WALL, 0.01, o.z - 0.2);
    g.strokeStyle = rgb(140, 20, 20, f); g.lineWidth = 2;
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    return;
  }
  if (o.type === "bar") {
    // poutre rouillée en travers + chaînes
    quad([[-WALL, 1.05, o.z], [WALL, 1.05, o.z], [WALL, 1.4, o.z], [-WALL, 1.4, o.z]], rgb(122, 52, 30, f));
    quad([[-WALL, 1.05, o.z], [WALL, 1.05, o.z], [WALL, 1.1, o.z], [-WALL, 1.1, o.z]], rgb(60, 20, 10, f));
    g.strokeStyle = rgb(90, 90, 90, f); g.lineWidth = Math.max(1, 3 * proj(0, 0, o.z)[2]);
    [-1.2, 1.2].forEach((cx) => { const a = proj(cx, 1.4, o.z), b = proj(cx, CEIL, o.z); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); });
    // gouttes de sang
    g.fillStyle = rgb(170, 0, 20, f);
    for (let i = 0; i < 5; i++) {
      const p = proj(-1.4 + i * 0.7, 1.05 - ((t * 0.6 + i * 0.37) % 1) * 0.6, o.z);
      g.fillRect(p[0] - 1, p[1], 2, 4 * p[2]);
    }
    return;
  }
  if (o.type === "blade") {
    // lame qui se balance dans un seul couloir
    const sw = Math.sin(t * 5 + o.z) * 0.25;
    const top = proj(x, CEIL, o.z), c = proj(x + sw, 1.2, o.z), s = c[2];
    g.strokeStyle = rgb(110, 110, 110, f); g.lineWidth = Math.max(1, 3 * s);
    g.beginPath(); g.moveTo(top[0], top[1]); g.lineTo(c[0], c[1]); g.stroke();
    g.fillStyle = rgb(200, 200, 210, f);
    g.beginPath(); g.ellipse(c[0], c[1], 0.45 * s * U, 0.14 * s * U, 0, 0, Math.PI); g.fill();
    g.fillStyle = rgb(150, 0, 20, f);
    g.beginPath(); g.ellipse(c[0], c[1] + 0.1 * s * U, 0.3 * s * U, 0.04 * s * U, 0, 0, Math.PI); g.fill();
    return;
  }
  if (o.type === "coffin") {
    const w = 0.42, h = 1.7;
    quad([[x - w, 0, o.z], [x + w, 0, o.z], [x + w * 1.25, h * 0.7, o.z], [x + w * 0.8, h, o.z], [x - w * 0.8, h, o.z], [x - w * 1.25, h * 0.7, o.z]], rgb(80, 44, 24, f));
    quad([[x - 0.05, 0.6, o.z - 0.01], [x + 0.05, 0.6, o.z - 0.01], [x + 0.05, 1.4, o.z - 0.01], [x - 0.05, 1.4, o.z - 0.01]], rgb(190, 170, 140, f));
    quad([[x - 0.22, 1.1, o.z - 0.01], [x + 0.22, 1.1, o.z - 0.01], [x + 0.22, 1.2, o.z - 0.01], [x - 0.22, 1.2, o.z - 0.01]], rgb(190, 170, 140, f));
    return;
  }
  if (o.type === "trap") {
    const p = proj(x, 0, o.z), s = p[2] * U;
    if (trapImg.complete && trapImg.naturalWidth) {
      g.globalAlpha = f;
      const w = 0.9 * s, h = w * trapImg.naturalHeight / trapImg.naturalWidth;
      g.drawImage(trapImg, p[0] - w / 2, p[1] - h * 0.85, w, h);
      g.globalAlpha = 1;
    } else {
      g.fillStyle = rgb(150, 150, 150, f);
      g.beginPath(); g.ellipse(p[0], p[1] - 0.05 * s, 0.4 * s, 0.1 * s, 0, 0, Math.PI * 2); g.fill();
    }
    return;
  }
  if (o.type === "candy") {
    const y = 0.55 + Math.sin(t * 4 + o.z) * 0.06;
    const p = proj(x, y, o.z), s = p[2] * U, a = t * 3 + o.z;
    g.save(); g.translate(p[0], p[1]); g.rotate(Math.sin(a) * 0.5);
    g.globalAlpha = f;
    g.fillStyle = "#ff7b00";
    g.beginPath(); g.ellipse(0, 0, 0.11 * s, 0.08 * s, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ffd23f";
    [-1, 1].forEach((d) => { g.beginPath(); g.moveTo(d * 0.1 * s, 0); g.lineTo(d * 0.2 * s, -0.07 * s); g.lineTo(d * 0.2 * s, 0.07 * s); g.closePath(); g.fill(); });
    g.restore(); g.globalAlpha = 1;
  }
}

function drawFlashlight(t) {
  const fl = 1 + Math.sin(t * 9) * 0.02 + (Math.random() < 0.01 ? -0.15 : 0);
  const gr = g.createRadialGradient(CX, HY + 60, 80 * fl, CX, HY + 60, 560 * fl);
  gr.addColorStop(0, "rgba(0,0,0,0)");
  gr.addColorStop(0.55, "rgba(0,0,0,.35)");
  gr.addColorStop(1, "rgba(0,0,0,.92)");
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
}

// Battement rouge sur les bords : la chose derrière toi se rapproche quand tu vas vite.
function drawDread(t) {
  const k = Math.min(1, (speed - 12) / 24);
  const pulse = 0.5 + 0.5 * Math.sin(t * (4 + k * 6));
  const gr = g.createRadialGradient(CX, H / 2, H * 0.35, CX, H / 2, W * 0.65);
  gr.addColorStop(0, "rgba(120,0,0,0)");
  gr.addColorStop(1, `rgba(150,0,10,${0.15 + k * 0.35 * pulse})`);
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
}

function drawHud() {
  g.font = "bold 22px 'Courier New', monospace";
  g.textAlign = "left"; g.fillStyle = "#ff7b00";
  g.fillText(`${Math.floor(dist)} m`, 24, 40);
  g.fillStyle = "#ffd23f"; g.fillText(`🍬 ${candies}`, 24, 70);
  g.textAlign = "right"; g.fillStyle = "#777"; g.font = "16px 'Courier New', monospace";
  g.fillText(`RECORD ${best} m`, W - 24, 70);
  g.fillStyle = Math.floor(performance.now() / 600) % 2 ? "#e03131" : "#600";
  g.fillText("● REC", W - 24, 96);
}

// Le visage qui surgit quand on meurt
function drawScreamer() {
  const k = Math.min(1, deathT / 0.25);
  const s = 0.4 + k * 1.1, jitter = (Math.random() - 0.5) * 30 * (1 - Math.min(1, deathT));
  g.fillStyle = `rgba(80,0,0,${Math.min(0.7, deathT)})`; g.fillRect(0, 0, W, H);
  g.save(); g.translate(CX + jitter, H / 2 + jitter * 0.5); g.scale(s, s);
  g.fillStyle = "#d8d2c4";
  g.beginPath(); g.ellipse(0, 0, 170, 220, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#000";
  [-1, 1].forEach((d) => { g.beginPath(); g.ellipse(d * 65, -50, 42, 60, d * 0.25, 0, Math.PI * 2); g.fill(); });
  g.fillStyle = "#e00020";
  [-1, 1].forEach((d) => { g.beginPath(); g.arc(d * 65, -45, 8, 0, Math.PI * 2); g.fill(); });
  g.fillStyle = "#000";
  g.beginPath(); g.ellipse(0, 105, 60, 85 + Math.sin(deathT * 40) * 8, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#b3001b";
  g.beginPath(); g.ellipse(-70, 20, 30, 12, 0, 0, Math.PI * 2); g.ellipse(70, 20, 30, 12, 0, 0, Math.PI * 2); g.fill();
  g.restore();
  if (Math.random() < 0.3) { g.fillStyle = "rgba(255,255,255,.08)"; g.fillRect(0, Math.random() * H, W, 6); }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000;
  update(dt);

  g.save();
  if (shake > 0.01) g.translate((Math.random() - 0.5) * 24 * shake, (Math.random() - 0.5) * 24 * shake);
  g.fillStyle = "#000"; g.fillRect(-20, -20, W + 40, H + 40);
  drawCorridor(t);
  obstacles.slice().sort((a, b) => b.z - a.z).forEach((o) => drawObstacle(o, t));
  drawFlashlight(t);
  if (state === "play") { drawDread(t); drawHud(); }
  if (flash > 0) { g.fillStyle = `rgba(255,170,40,${flash * 0.4})`; g.fillRect(0, 0, W, H); }
  g.restore();
  if (state === "dead" && deathT < 1.3) drawScreamer();

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
