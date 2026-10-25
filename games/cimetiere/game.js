// Le Cimetière : base de jeu 3D à la première personne (Three.js).
// Ramasse tous les bonbons dans le cimetière pendant qu'un fantôme te poursuit.
// Rendu Three.js chargé depuis le CDN (voir l'importmap de index.html), sons synthétisés en WebAudio.
import * as THREE from "three";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";
import { makeGhost, makeStalker } from "./monsters.js";

const $ = (id) => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = (s) => String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(Math.floor(s % 60)).padStart(2, "0");

// --- Réglages du jeu ---------------------------------------------------------
const ARENA = 45;            // le terrain va de -ARENA à +ARENA sur x et z
const EYE = 1.6;             // hauteur des yeux
const WALK = 3.2, RUN = 5.6; // vitesses du joueur (m/s)
const CANDIES = 6;           // bonbons à ramasser pour gagner
const GHOST_SPEED = 2.1, GHOST_BOOST = 0.4; // vitesse du fantôme, + bonus par bonbon ramassé
const CATCH = 0.9;           // distance à laquelle le fantôme t'attrape
const LIT_SLOW = 0.25;       // vitesse du fantôme quand la lampe l'éclaire (×)
const TORCH = 55;            // puissance de la lampe torche
const DRAIN = 1 / 28;        // la batterie pleine tient 28 s lampe allumée
const BATTERIES = 5, CHARGE = 0.35; // piles posées dans le cimetière, et ce que chacune recharge
const CANDY_GAP = 20;         // distance minimale entre deux bonbons (et depuis le départ)

// --- Moteur ------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
$("stage").appendChild(renderer.domElement);

const scene = new THREE.Scene();
const SKY = 0x05040a;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.FogExp2(SKY, 0.045);

const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 200);
scene.add(camera); // nécessaire pour que la lampe torche (enfant de la caméra) soit rendue

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
resize(); addEventListener("resize", resize);

const controls = new PointerLockControls(camera, renderer.domElement);
function lock() { try { const p = renderer.domElement.requestPointerLock(); p && p.catch && p.catch(() => {}); } catch (e) {} }

// --- Lumières ----------------------------------------------------------------
// nuit très sombre et brume légère : sans lampe on ne voit presque rien, avec on voit loin
scene.add(new THREE.HemisphereLight(0x3a3f66, 0x0a0805, 0.22));
const moon = new THREE.DirectionalLight(0x7d8cc4, 0.22);
moon.position.set(-20, 30, -10);
scene.add(moon);

// Lampe torche accrochée à la caméra
const torch = new THREE.SpotLight(0xffe2b8, TORCH, 35, 0.42, 0.55, 1.2);
torch.position.set(0.25, -0.2, 0);
torch.castShadow = true;
torch.shadow.mapSize.set(1024, 1024);
torch.shadow.camera.near = 0.2;
camera.add(torch, torch.target);
torch.target.position.set(0, -0.3, -5);
let torchOn = true;

// Éclairs : de temps en temps tout le cimetière s'illumine, puis le tonnerre gronde
const lightning = new THREE.HemisphereLight(0xc8d2ff, 0x1a1a2a, 0);
scene.add(lightning);
let boltT = 0, boltWait = 0;
function storm(dt) {
  boltWait -= dt;
  if (boltWait <= 0) { boltT = 0.6; boltWait = rnd(10, 22); Sfx.thunder(rnd(0.3, 1.5)); }
  boltT = Math.max(0, boltT - dt);
  const on = boltT > 0 && Math.sin(boltT * 40) > -0.2; // deux ou trois flashs rapides
  lightning.intensity = on ? 0.8 + 3 * boltT / 0.6 : 0;
  const sky = on ? 0x2a2a40 : SKY;
  scene.background.setHex(sky); scene.fog.color.setHex(sky);
}

// --- Décor -------------------------------------------------------------------
const colliders = []; // obstacles circulaires { x, z, r } pour les collisions du joueur

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(ARENA * 4, ARENA * 4),
  new THREE.MeshStandardMaterial({ color: 0x1c2216, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Lune
const moonDisc = new THREE.Mesh(new THREE.SphereGeometry(4, 24, 16), new THREE.MeshBasicMaterial({ color: 0xd8dcff, fog: false }));
moonDisc.position.set(-60, 45, -90);
scene.add(moonDisc);

// Grille en fer forgé tout autour du terrain (un seul InstancedMesh pour tous les barreaux)
{
  const per = Math.floor(ARENA * 2 / 0.6), n = per * 4;
  const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 2.2, 0.06), new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.6, roughness: 0.5 }), n);
  const m = new THREE.Matrix4();
  let k = 0;
  for (let side = 0; side < 4; side++) for (let i = 0; i < per; i++) {
    const t = -ARENA + i * 0.6, a = side < 2 ? t : (side === 2 ? -ARENA : ARENA), b = side < 2 ? (side === 0 ? -ARENA : ARENA) : t;
    m.makeTranslation(a, 1.1, b); bars.setMatrixAt(k++, m);
  }
  scene.add(bars);
}

function free(x, z, r) {
  if (Math.hypot(x, z) < 5) return false; // garde le point de départ dégagé
  return colliders.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + r);
}
function freeSpot(r) {
  for (let i = 0; i < 200; i++) {
    const x = rnd(-ARENA + 2, ARENA - 2), z = rnd(-ARENA + 2, ARENA - 2);
    if (free(x, z, r)) return [x, z];
  }
  return [rnd(-ARENA + 2, ARENA - 2), rnd(-ARENA + 2, ARENA - 2)];
}

// Pierres tombales et croix
const stone = new THREE.MeshStandardMaterial({ color: 0x5a5a62, roughness: 0.95 });
for (let i = 0; i < 160; i++) {
  const [x, z] = freeSpot(0.9);
  const g = new THREE.Group();
  if (Math.random() < 0.7) {
    const h = rnd(0.8, 1.4);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.8, h, 0.2), stone);
    slab.position.y = h / 2;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.2, 16, 1, false, 0, Math.PI), stone);
    top.rotation.set(Math.PI / 2, Math.PI / 2, 0);
    top.position.y = h;
    g.add(slab, top);
  } else {
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.6, 0.16), stone); v.position.y = 0.8;
    const hz = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.16, 0.16), stone); hz.position.y = 1.15;
    g.add(v, hz);
  }
  g.position.set(x, 0, z);
  g.rotation.set(rnd(-0.12, 0.12), rnd(0, Math.PI * 2), rnd(-0.12, 0.12)); // tombes de travers
  g.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  scene.add(g);
  colliders.push({ x, z, r: 0.5 });
}

// Arbres morts
const bark = new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 1 });
function branch(parent, len, rad, depth) {
  const b = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.6, rad, len, 6), bark);
  b.position.y = len / 2; b.castShadow = true;
  const pivot = new THREE.Group(); pivot.add(b); parent.add(pivot);
  if (depth > 0) for (let i = 0; i < 2 + (Math.random() < 0.5); i++) {
    const tip = new THREE.Group(); tip.position.y = len * rnd(0.6, 1); b.add(tip);
    tip.position.y -= len / 2; // repère de la branche centré : on remonte depuis le bas
    tip.rotation.set(rnd(0.4, 0.9), rnd(0, Math.PI * 2), 0, "YXZ");
    branch(tip, len * 0.65, rad * 0.6, depth - 1);
  }
  return pivot;
}
for (let i = 0; i < 32; i++) {
  const [x, z] = freeSpot(1.2);
  const t = new THREE.Group();
  branch(t, rnd(2.5, 3.8), 0.22, 3);
  t.position.set(x, 0, z);
  scene.add(t);
  colliders.push({ x, z, r: 0.45 });
}

// --- Bonbons -----------------------------------------------------------------
const candies = [];
const candyGeo = new THREE.SphereGeometry(0.17, 16, 12);
const wrapGeo = new THREE.ConeGeometry(0.1, 0.18, 8);
for (let i = 0; i < CANDIES; i++) {
  const color = [0xff7b00, 0xb3001b, 0x9b5cff][i % 3];
  const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.2 });
  const g = new THREE.Group();
  const ball = new THREE.Mesh(candyGeo, mat);
  const l = new THREE.Mesh(wrapGeo, mat), r = new THREE.Mesh(wrapGeo, mat);
  l.rotation.z = Math.PI / 2; l.position.x = 0.22;
  r.rotation.z = -Math.PI / 2; r.position.x = -0.22;
  // la lumière n'est jamais cachée (voir setTaken) : seul l'aspect du bonbon disparaît
  const look = new THREE.Group(); look.add(ball, l, r);
  const light = new THREE.PointLight(color, 3, 5, 1.5);
  g.add(look, light);
  g.userData = { look, light };
  scene.add(g);
  candies.push(g);
}

// Cacher une lumière (visible = false) change le nombre de lumières de la scène, ce qui force
// Three.js à recompiler tous les shaders : petit gel du jeu. On éteint donc la lumière à la place.
function setTaken(c, taken) {
  c.userData.taken = taken;
  c.userData.look.visible = !taken;
  c.userData.light.intensity = taken ? 0 : 3;
}

// --- Piles pour la lampe -----------------------------------------------------
const batteries = [];
{
  const body = new THREE.MeshStandardMaterial({ color: 0x3dff6a, emissive: 0x1fbf45, emissiveIntensity: 1.4 });
  const cap = new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.8, roughness: 0.3 });
  for (let i = 0; i < BATTERIES; i++) {
    const g = new THREE.Group();
    const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 12), body);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 8), cap); tip.position.y = 0.17;
    g.add(cell, tip);
    g.rotation.z = 0.5;
    scene.add(g);
    batteries.push(g);
  }
}

// --- Sortie : apparaît quand tous les bonbons sont ramassés ------------------
const gate = new THREE.Group();
{
  const pillar = new THREE.BoxGeometry(0.5, 3, 0.5);
  const l = new THREE.Mesh(pillar, stone), r = new THREE.Mesh(pillar, stone), top = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.4, 0.5), stone);
  l.position.set(-1.2, 1.5, 0); r.position.set(1.2, 1.5, 0); top.position.y = 3.1;
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.9), new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.45, side: THREE.DoubleSide }));
  veil.position.y = 1.45;
  // colonne de lumière visible de loin, à travers la brume
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 80, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.18, fog: false, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 40;
  gate.add(l, r, top, veil, beam);
  gate.userData.veil = veil;
}
scene.add(gate);
// lumière de la sortie : toujours dans la scène (éteinte tant que la grille est fermée), pour la même raison que les bonbons
const gateLight = new THREE.PointLight(0x7dffb0, 0, 12, 1.2);
scene.add(gateLight);
let exitOpen = false;

function openExit() {
  exitOpen = true;
  const side = Math.floor(Math.random() * 4), along = rnd(-ARENA * 0.6, ARENA * 0.6), edge = ARENA - 0.8;
  if (side < 2) gate.position.set(along, 0, side ? edge : -edge), gate.rotation.y = 0;
  else gate.position.set(side === 2 ? edge : -edge, 0, along), gate.rotation.y = Math.PI / 2;
  gate.visible = true;
  gate.updateMatrixWorld();
  gate.localToWorld(gateLight.position.set(0, 1.5, 1));
  gateLight.intensity = 6;
  showMsg("La grille s'est ouverte… cours vers la lumière verte !");
  Sfx.tone(110, 1.6, "sawtooth", 0.12, 70); // grincement
}

let msgTimer = 0;
function showMsg(text) {
  $("msg").textContent = text; $("msg").hidden = false;
  clearTimeout(msgTimer); msgTimer = setTimeout(() => ($("msg").hidden = true), 3500);
}

// --- Monstre (voir monsters.js) ---------------------------------------------
// "rodeur" : la créature décharnée (par défaut) · "fantome" : le premier monstre, gardé de côté.
// Pour essayer l'autre : games/cimetiere/index.html?monstre=fantome
const MONSTER = new URLSearchParams(location.search).get("monstre") === "fantome" ? "fantome" : "rodeur";
const monster = (MONSTER === "fantome" ? makeGhost : makeStalker)(THREE);
const beast = monster.root;
scene.add(beast);

// --- Sons (WebAudio, aucun fichier) -------------------------------------------
const Sfx = {
  ctx: null, out: null, muted: false,
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 1; this.out.connect(c.destination);
    // bruit blanc réutilisable
    this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // vent : bruit filtré dont la fréquence ondule
    const wind = c.createBufferSource(); wind.buffer = this.noiseBuf; wind.loop = true;
    const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 400; bp.Q.value = 0.8;
    const lfo = c.createOscillator(), lfoG = c.createGain(); lfo.frequency.value = 0.08; lfoG.gain.value = 250;
    lfo.connect(lfoG).connect(bp.frequency);
    const wg = c.createGain(); wg.gain.value = 0.12;
    wind.connect(bp).connect(wg).connect(this.out); wind.start(); lfo.start();
    // bourdon grave
    [55, 55.6, 82.4].forEach((f) => {
      const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.value = 0.035;
      o.connect(g).connect(this.out); o.start();
    });
  },
  setMuted(m) {
    this.muted = m;
    try { localStorage.setItem("cimetiere.muted", m ? "1" : "0"); } catch (e) {}
    if (this.out) this.out.gain.value = m ? 0 : 1;
  },
  tone(freq, dur, type = "sine", vol = 0.2, slideTo, at = 0, dest = this.out) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur);
  },
  hiss(dur, vol, freq, type = "lowpass") {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.out); s.start(t); s.stop(t + dur);
  },
  // bruit filtré avec attaque réglable : souffles, craquements, raclements
  noise(dur, vol, freq, { type = "bandpass", q = 1, at = 0, attack = 0.005, slideTo, dest = this.out } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; s.loop = true;
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
    if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(dest); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  },
  filter(type, freq, dest = this.out, q = 1) {
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; f.connect(dest); return f;
  },
  // distorsion (saturation) pour les cris
  shaper(amount, dest = this.out) {
    const w = this.ctx.createWaveShaper(), n = 1024, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) curve[i] = Math.tanh((i / (n - 1) * 2 - 1) * amount);
    w.curve = curve; w.connect(dest); return w;
  },
  // son 3D : un nœud qui fait venir le son de (x, y, z) dans le cimetière
  at(x, y, z) {
    const pn = this.ctx.createPanner();
    pn.panningModel = "HRTF"; pn.distanceModel = "inverse"; pn.refDistance = 2; pn.rolloffFactor = 1.4;
    if (pn.positionX) { pn.positionX.value = x; pn.positionY.value = y; pn.positionZ.value = z; } else pn.setPosition(x, y, z);
    pn.connect(this.out);
    return pn;
  },
  // l'oreille suit la caméra
  listen(pos, dir) {
    if (!this.ctx) return;
    const L = this.ctx.listener;
    if (L.positionX) {
      L.positionX.value = pos.x; L.positionY.value = pos.y; L.positionZ.value = pos.z;
      L.forwardX.value = dir.x; L.forwardY.value = dir.y; L.forwardZ.value = dir.z;
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else { L.setPosition(pos.x, pos.y, pos.z); L.setOrientation(dir.x, dir.y, dir.z, 0, 1, 0); }
  },
  chime(v) {
    if (!this.ctx) return;
    const d = this.at(v.x, v.y, v.z);
    this.tone(1568, 0.6, "sine", 0.25, null, 0, d); this.tone(2349, 0.5, "sine", 0.15, null, 0.12, d);
  },
  // voix du monstre (définies dans monsters.js), sans erreur si l'audio n'est pas prêt
  voice(name, pos) { if (this.ctx && monster.voice[name]) monster.voice[name](this, pos); },
  step(run) { this.hiss(0.09, run ? 0.25 : 0.15, 700); },
  heart() { this.tone(62, 0.18, "sine", 0.6, 40); this.tone(58, 0.16, "sine", 0.45, 38, 0.22); },
  pickup() { this.tone(880, 0.25, "triangle", 0.2, 1320); this.tone(1320, 0.35, "triangle", 0.15, 1760, 0.1); },
  thunder(at) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; s.loop = true; f.type = "lowpass"; f.frequency.value = 180;
    g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 3);
    s.connect(f).connect(g).connect(this.out); s.start(t); s.stop(t + 3);
  },
  win() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.6, "triangle", 0.18, null, i * 0.15)); },
};
try { Sfx.muted = localStorage.getItem("cimetiere.muted") === "1"; } catch (e) {}
function syncMute() { $("mute").classList.toggle("off", Sfx.muted); }
syncMute();
$("mute").onclick = () => { Sfx.init(); Sfx.setMuted(!Sfx.muted); syncMute(); $("mute").blur(); };

// --- État de la partie -------------------------------------------------------
let state = "menu"; // menu | play | pause | dying | over
let got = 0, elapsed = 0, stamina = 1, battery = 1, dieT = 0, heartT = 0, stepT = 0, chimeT = 0, idleT = 0, spotT = 0, wasLit = false, bob = 0;
let best = 0;
try { best = +localStorage.getItem("cimetiere.best") || 0; } catch (e) {}
const keys = {};

function showBest() { $("best1").textContent = $("best2").textContent = best ? fmt(best) : "—"; }
showBest();
$("total").textContent = CANDIES;

function reset() {
  got = 0; elapsed = 0; stamina = 1; battery = 1; dieT = 0;
  camera.position.set(0, EYE, 0);
  camera.rotation.set(0, 0, 0);
  // bonbons éparpillés : on cherche des places loin du départ et loin les uns des autres
  const placed = [{ x: 0, z: 0 }];
  candies.forEach((c) => {
    let x, z, gap = CANDY_GAP;
    for (let tries = 0; ; tries++) {
      [x, z] = freeSpot(0.6);
      if (placed.every((o) => Math.hypot(o.x - x, o.z - z) > gap)) break;
      if (tries % 50 === 49) gap *= 0.85; // si la carte est trop pleine, on relâche un peu la contrainte
    }
    placed.push({ x, z });
    c.position.set(x, 0.8, z);
    setTaken(c, false);
  });
  batteries.forEach((b) => { const [x, z] = freeSpot(0.6); b.position.set(x, 0.4, z); b.visible = true; });
  // le fantôme apparaît loin du joueur
  const a = Math.random() * Math.PI * 2;
  beast.position.set(Math.cos(a) * ARENA * 0.8, 0, Math.sin(a) * ARENA * 0.8);
  monster.reset();
  torchOn = true;
  exitOpen = false; gate.visible = false; gateLight.intensity = 0; $("msg").hidden = true;
  boltWait = rnd(6, 14);
  $("got").textContent = 0;
}

function start() {
  Sfx.init();
  reset();
  state = "play";
  ["menu", "over", "pause"].forEach((id) => ($(id).hidden = true));
  $("hud").hidden = $("cross").hidden = $("stam").hidden = false;
  lock();
}

function end(won) {
  state = "over";
  controls.unlock();
  $("hud").hidden = $("cross").hidden = $("msg").hidden = $("stam").hidden = true;
  $("overTitle").textContent = won ? "TU T'EN ES SORTI" : "IL T'A EU";
  $("overTitle").classList.toggle("dead", !won);
  $("overScore").textContent = won ? fmt(elapsed) : `${got} / ${CANDIES} 🍬 · ${fmt(elapsed)}`;
  const record = won && (!best || elapsed < best);
  if (record) { best = elapsed; try { localStorage.setItem("cimetiere.best", best); } catch (e) {} }
  $("newbest").hidden = !record;
  showBest();
  $("over").hidden = false;
  if (won) Sfx.win();
}

function die() {
  state = "dying"; dieT = 0;
  controls.unlock();
  Sfx.voice("scream");
  $("flash").classList.add("on");
  setTimeout(() => $("flash").classList.remove("on"), 120);
}

$("play").onclick = start;
$("again").onclick = start;
$("resume").onclick = lock;
controls.addEventListener("lock", () => {
  if (state === "pause") { state = "play"; $("pause").hidden = true; }
});
controls.addEventListener("unlock", () => {
  if (state === "play") { state = "pause"; $("pause").hidden = false; }
});

addEventListener("keydown", (e) => {
  keys[e.code] = true;
  const k = e.key.toLowerCase(); // e.key pour M et F : suit la disposition du clavier (AZERTY / QWERTY)
  if (k === "m") { Sfx.init(); Sfx.setMuted(!Sfx.muted); syncMute(); }
  if (k === "f" && state === "play" && battery > 0) { torchOn = !torchOn; Sfx.tone(1800, 0.04, "square", 0.1); }
  if (e.code === "Enter" && (state === "menu" || state === "over")) start();
});
addEventListener("keyup", (e) => { keys[e.code] = false; });
addEventListener("blur", () => { for (const k in keys) keys[k] = false; });

// --- Boucle ------------------------------------------------------------------
const tmp = new THREE.Vector3(), look = new THREE.Vector3(), toBeast = new THREE.Vector3();
let last = performance.now();

function update(dt, t) {
  // déplacement (e.code = touche physique : Z sur AZERTY = KeyW)
  const fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const side = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const moving = fwd || side;
  const running = moving && (keys.ShiftLeft || keys.ShiftRight) && stamina > 0.05;
  stamina = clamp(stamina + (running ? -0.3 : 0.18) * dt, 0, 1);
  if (moving) {
    const sp = (running ? RUN : WALK) * dt / Math.hypot(fwd, side);
    controls.moveForward(fwd * sp);
    controls.moveRight(side * sp);
  }
  // collisions : on repousse le joueur hors des tombes et des arbres
  const p = camera.position;
  for (const c of colliders) {
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), min = c.r + 0.3;
    if (d < min && d > 0) { p.x = c.x + dx / d * min; p.z = c.z + dz / d * min; }
  }
  p.x = clamp(p.x, -ARENA + 0.5, ARENA - 0.5);
  p.z = clamp(p.z, -ARENA + 0.5, ARENA - 0.5);

  // balancement de la tête + bruits de pas
  if (moving) {
    bob += dt * (running ? 13 : 9);
    stepT -= dt;
    if (stepT <= 0) { Sfx.step(running); stepT = running ? 0.3 : 0.45; }
  }
  p.y = EYE + Math.sin(bob) * 0.05;

  // bonbons : ils flottent, tournent, et se ramassent en passant dessus
  candies.forEach((c, i) => {
    if (c.userData.taken) return;
    c.position.y = 0.8 + Math.sin(t * 2 + i) * 0.12;
    c.rotation.y += dt * 1.5;
    if (Math.hypot(c.position.x - p.x, c.position.z - p.z) < 1) {
      setTaken(c, true); got++;
      $("got").textContent = got;
      Sfx.pickup();
      if (got === CANDIES) openExit();
    }
  });

  // piles : rechargent la lampe
  batteries.forEach((b, i) => {
    if (!b.visible) return;
    b.position.y = 0.4 + Math.sin(t * 2.5 + i) * 0.08;
    b.rotation.y += dt * 2;
    if (Math.hypot(b.position.x - p.x, b.position.z - p.z) < 1) {
      b.visible = false;
      battery = Math.min(1, battery + CHARGE);
      Sfx.tone(660, 0.12, "square", 0.12); Sfx.tone(990, 0.2, "square", 0.1, null, 0.08);
    }
  });
  if (torchOn) battery = Math.max(0, battery - DRAIN * dt);
  if (battery <= 0 && torchOn) { torchOn = false; Sfx.tone(300, 0.3, "sawtooth", 0.15, 80); }

  // sortie : il suffit de l'atteindre
  if (exitOpen) {
    gate.userData.veil.material.opacity = 0.35 + Math.sin(t * 4) * 0.12;
    if (Math.hypot(gate.position.x - p.x, gate.position.z - p.z) < 1.8) { end(true); return; }
  }

  // monstre : fonce droit sur le joueur à travers les tombes, de plus en plus vite
  // pris dans le faisceau de la lampe, il se fige presque
  camera.getWorldDirection(look);
  toBeast.set(beast.position.x - p.x, beast.position.y + monster.center - p.y, beast.position.z - p.z);
  const lit = torchOn && toBeast.length() < 22 && look.angleTo(toBeast) < torch.angle * 0.9;
  tmp.set(p.x - beast.position.x, 0, p.z - beast.position.z);
  const dist = tmp.length();
  const ev = monster.update(dt, t, lit, dist);
  const speed = (GHOST_SPEED + GHOST_BOOST * got) * (lit ? LIT_SLOW : ev.pace);
  beast.position.addScaledVector(tmp.normalize(), Math.min(dist, speed * dt));
  beast.lookAt(p.x, beast.position.y, p.z);
  if (ev.step) Sfx.voice("step", beast.position);
  if (ev.crack) Sfx.voice("crack", beast.position);
  spotT -= dt;
  if (lit && !wasLit && spotT <= 0) { Sfx.voice("spotted", beast.position); spotT = 4; } // la lampe le surprend
  wasLit = lit;
  if (dist < CATCH && state === "play") die();

  // lampe : grésille quand le fantôme approche ou que la batterie est presque vide, cœur qui bat plus vite
  const fear = clamp(1 - dist / 18, 0, 1);
  const flicker = (fear > 0.5 && Math.random() < fear * 0.25) || (battery < 0.15 && Math.random() < 0.12);
  torch.intensity = torchOn ? TORCH * (flicker ? 0.15 : 1) * (battery < 0.15 ? 0.6 : 1) : 0;
  if (fear > 0) {
    heartT -= dt;
    if (heartT <= 0) { Sfx.heart(); heartT = 1.3 - fear; }
  }

  // sons 3D : le bonbon le plus proche tinte, le monstre respire / gémit
  Sfx.listen(p, look);
  chimeT -= dt;
  if (chimeT <= 0) {
    chimeT = 1.6;
    let near = null, nd = Infinity;
    candies.forEach((c) => { const d = !c.userData.taken && c.position.distanceTo(p); if (d && d < nd) { nd = d; near = c; } });
    if (near) Sfx.chime(near.position);
  }
  idleT -= dt;
  if (idleT <= 0) { idleT = rnd(...monster.voice.idleEvery); if (dist < 35) Sfx.voice("idle", beast.position); }

  storm(dt);
  $("stam").firstChild.style.width = stamina * 100 + "%";
  $("stam").classList.toggle("low", stamina < 0.25);
  $("batt").firstChild.style.width = battery * 100 + "%";
  $("batt").classList.toggle("low", battery < 0.15);
  elapsed += dt;
  $("time").textContent = fmt(elapsed);
}

function dying(dt) {
  // screamer : le monstre se colle au visage, la caméra tremble
  dieT += dt;
  monster.scare(dt, dieT);
  camera.getWorldDirection(tmp); tmp.y = 0; tmp.normalize();
  beast.position.copy(camera.position).addScaledVector(tmp, 0.55 + monster.face.z);
  beast.position.y = camera.position.y - monster.face.y;
  beast.lookAt(camera.position.x, beast.position.y, camera.position.z);
  camera.position.x += rnd(-0.03, 0.03); camera.position.z += rnd(-0.03, 0.03);
  torch.intensity = Math.random() < 0.5 ? TORCH : 0;
  if (dieT > 1.3) end(false);
}

function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (state === "play") update(dt, now / 1000);
  else if (state === "dying") dying(dt);
  else if (state === "menu") { camera.rotation.y += dt * 0.05; } // lent panoramique derrière le menu
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
renderer.compile(scene, camera); // la sortie est encore visible ici : ses shaders sont prêts d'avance
reset();
requestAnimationFrame(loop);
