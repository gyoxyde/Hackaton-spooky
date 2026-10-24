// Effets visuels du hub : brume, braises, chauves-souris, éclairs, lampe torche, citrouille vivante
const $ = (id) => document.getElementById(id);

// ----- Canvas : brume + braises + chauves-souris -----
const cv = $("fx"), fx = cv.getContext("2d");
let W, H;
function resize() { W = cv.width = innerWidth; H = cv.height = innerHeight; }
resize(); addEventListener("resize", resize);

const fogs = Array.from({ length: 7 }, () => ({ x: Math.random() * 1.4 - 0.2, y: 0.55 + Math.random() * 0.45, r: 220 + Math.random() * 240, s: (Math.random() * 0.00004 + 0.00002) * (Math.random() < 0.5 ? -1 : 1) }));
const embers = Array.from({ length: 70 }, () => newEmber(true));
function newEmber(init) {
  return { x: Math.random() * W, y: init ? Math.random() * H : H + 10, v: 0.2 + Math.random() * 0.7, r: 0.8 + Math.random() * 2, ph: Math.random() * 6, hue: 20 + Math.random() * 25 };
}
const bats = [];
function spawnBat() {
  const dir = Math.random() < 0.5 ? 1 : -1;
  bats.push({ x: dir > 0 ? -40 : W + 40, y: 60 + Math.random() * H * 0.45, vx: dir * (2 + Math.random() * 2.5), s: 0.7 + Math.random() * 0.9, ph: Math.random() * 6 });
}
setInterval(() => { if (bats.length < 4 && !$("hub").hidden) spawnBat(); }, 2500);

function drawBat(b, t) {
  const flap = Math.sin(t * 0.02 + b.ph) * 0.8;
  fx.save(); fx.translate(b.x, b.y); fx.scale(b.s * Math.sign(b.vx), b.s);
  fx.fillStyle = "#0a0610";
  fx.beginPath(); fx.ellipse(0, 0, 6, 9, 0, 0, 7); fx.fill();
  [1, -1].forEach((side) => {
    fx.beginPath();
    fx.moveTo(0, -3);
    fx.quadraticCurveTo(side * 14, -18 - flap * 14, side * 30, -4 - flap * 10);
    fx.quadraticCurveTo(side * 22, 0, side * 18, 5);
    fx.quadraticCurveTo(side * 12, 0, side * 8, 7);
    fx.quadraticCurveTo(side * 4, 2, 0, 8);
    fx.fill();
  });
  fx.fillStyle = "#ff3b3b"; fx.fillRect(-3, -6, 1.5, 1.5); fx.fillRect(1.5, -6, 1.5, 1.5);
  fx.restore();
}

let tPrev = 0;
function frame(t) {
  fx.clearRect(0, 0, W, H);
  // brume
  fogs.forEach((f) => {
    f.x += f.s * (t - tPrev);
    if (f.x > 1.3) f.x = -0.3; if (f.x < -0.3) f.x = 1.3;
    const g = fx.createRadialGradient(f.x * W, f.y * H, 0, f.x * W, f.y * H, f.r);
    g.addColorStop(0, "rgba(120,90,170,.16)"); g.addColorStop(1, "rgba(120,90,170,0)");
    fx.fillStyle = g; fx.fillRect(0, 0, W, H);
  });
  // braises
  embers.forEach((e, i) => {
    e.y -= e.v; e.x += Math.sin(t * 0.001 + e.ph) * 0.4;
    if (e.y < -10) embers[i] = newEmber(false);
    const a = 0.4 + Math.sin(t * 0.004 + e.ph) * 0.3;
    fx.fillStyle = `hsla(${e.hue},100%,60%,${a})`;
    fx.shadowColor = `hsl(${e.hue},100%,55%)`; fx.shadowBlur = 8;
    fx.beginPath(); fx.arc(e.x, e.y, e.r, 0, 7); fx.fill();
  });
  fx.shadowBlur = 0;
  // chauves-souris
  for (let i = bats.length - 1; i >= 0; i--) {
    const b = bats[i];
    b.x += b.vx; b.y += Math.sin(t * 0.006 + b.ph) * 1.4;
    drawBat(b, t);
    if (b.x < -80 || b.x > W + 80) bats.splice(i, 1);
  }
  tPrev = t;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ----- Éclairs -----
(function lightning() {
  const el = $("lightning");
  setTimeout(() => {
    if (!$("hub").hidden) { el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); }
    lightning();
  }, 7000 + Math.random() * 11000);
})();

// ----- Lampe torche + pupilles qui suivent la souris -----
const dark = $("dark");
addEventListener("pointermove", (e) => {
  dark.style.setProperty("--mx", e.clientX + "px");
  dark.style.setProperty("--my", e.clientY + "px");
  const p = $("pumpkin").getBoundingClientRect();
  const dx = e.clientX - (p.left + p.width / 2), dy = e.clientY - (p.top + p.height / 2);
  const d = Math.hypot(dx, dy) || 1, k = Math.min(d, 120) / 120;
  const tx = (dx / d) * 7 * k, ty = (dy / d) * 5 * k;
  document.querySelectorAll("#pupils circle").forEach((c) => (c.style.transform = `translate(${tx}px, ${ty}px)`));
});

// ----- Sang qui coule -----
const drips = $("drips");
for (let i = 0; i < 14; i++) {
  const d = document.createElement("i");
  d.style.left = 3 + (i / 14) * 94 + Math.random() * 4 + "%";
  d.style.width = 4 + Math.random() * 8 + "px";
  d.style.setProperty("--h", 30 + Math.random() * 110 + "px");
  d.style.animationDuration = 5 + Math.random() * 7 + "s";
  d.style.animationDelay = Math.random() * 6 + "s";
  drips.appendChild(d);
}

// ----- Machine à écrire : répliques de Saw -----
const lines = ["Veux-tu jouer à un jeu ?", "Live or die. Make your choice.", "Le jeu commence maintenant.", "Je veux voir comment tu choisis.", "Choisis ton jeu… ou il te choisira."];
const typeEl = $("type");
let li = 0, ci = 0, del = false;
(function typer() {
  const full = lines[li];
  ci += del ? -1 : 1;
  typeEl.textContent = full.slice(0, ci);
  let wait = del ? 25 : 70;
  if (!del && ci === full.length) { del = true; wait = 2200; }
  else if (del && ci === 0) { del = false; li = (li + 1) % lines.length; wait = 500; }
  setTimeout(typer, wait);
})();

// ----- Chrono façon piège de Saw -----
const t0 = Date.now();
setInterval(() => {
  const s = Math.floor((Date.now() - t0) / 1000);
  $("timer").textContent = String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}, 1000);

// ----- Citrouille qui parle -----
const talk = ["Ne me touche pas…", "Tu n'aurais pas dû venir.", "Je t'observe.", "Lance un jeu. Si tu l'oses.", "Joue avec moi…"];
let ti = 0;
$("pumpkin").addEventListener("click", () => {
  const p = $("pumpkin");
  $("bubble").textContent = talk[ti++ % talk.length];
  p.classList.add("talk");
  clearTimeout(p._t); p._t = setTimeout(() => p.classList.remove("talk"), 1800);
});

// ----- Cartes inclinées en 3D -----
document.querySelectorAll(".card.live").forEach((c) => {
  c.addEventListener("pointermove", (e) => {
    const r = c.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    c.style.transform = `rotateY(${x * 14}deg) rotateX(${-y * 14}deg) scale(1.04)`;
  });
  c.addEventListener("pointerleave", () => (c.style.transform = ""));
});

// ================= Écran d'accueil =================
// Neige de télé
const nz = $("noise"), nx = nz.getContext("2d");
let noiseBoost = 0;
const noiseTimer = setInterval(() => {
  if ($("gate").hidden) return clearInterval(noiseTimer);
  const img = nx.createImageData(nz.width, nz.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = v; img.data[i + 1] = v * (noiseBoost ? 1 : 0.7); img.data[i + 2] = v * (noiseBoost ? 1 : 0.7); img.data[i + 3] = 255;
  }
  nx.putImageData(img, 0, 0);
}, 70);

// Réplique tapée à l'arrivée, puis les yeux apparaissent
(function () {
  const txt = "Bonjour. Je veux jouer à un jeu.";
  let i = 0;
  setTimeout(function go() {
    $("gtype").textContent = txt.slice(0, ++i);
    if (i < txt.length) setTimeout(go, 70 + Math.random() * 60);
    else setTimeout(() => $("watch").classList.add("on"), 800);
  }, 900);
})();

// Séquence déclenchée par « Jouer » : orage, trois éclairs, puis le hub
function thunder(big) {
  if (typeof ctx === "undefined" || !ctx) return;
  const t = ctx.currentTime, len = ctx.sampleRate * (big ? 3 : 2);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let k = 0; k < len; k++) d[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / len, 2);
  const n = ctx.createBufferSource(); n.buffer = buf;
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(1800, t); lp.frequency.exponentialRampToValueAtTime(120, t + 1.5);
  const g = ctx.createGain(); g.gain.value = big ? 1.1 : 0.7;
  n.connect(lp).connect(g).connect(ctx.destination); n.start(t);
  const o = ctx.createOscillator(), og = ctx.createGain();
  o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(28, t + 1.2);
  og.gain.setValueAtTime(0.8, t); og.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
  o.connect(og).connect(ctx.destination); o.start(t); o.stop(t + 1.7);
}
function drawBolt(cvs, x0) {
  const g = cvs.getContext("2d"), w = cvs.width, h = cvs.height;
  const branch = (x, y, ang, len, width) => {
    g.beginPath(); g.moveTo(x, y);
    for (let i = 0; i < len; i++) {
      ang += (Math.random() - 0.5) * 0.9;
      x += Math.sin(ang) * 18; y += Math.cos(ang) * 18;
      g.lineTo(x, y);
      if (Math.random() < 0.06 && width > 1.5) branch(x, y, ang + (Math.random() - 0.5) * 1.6, len - i - 5, width * 0.5);
    }
    g.lineWidth = width; g.stroke();
  };
  g.clearRect(0, 0, w, h);
  g.strokeStyle = "#fff"; g.shadowColor = "#9db4ff"; g.shadowBlur = 30; g.lineCap = "round";
  branch(x0, -10, 0, Math.ceil(h / 18) + 4, 6);
}
window.runIntro = function (done) {
  const gate = $("gate"), box = $("countdown"), bolt = $("bolt");
  [...gate.children].forEach((el) => { if (el.id !== "noise" && el.id !== "countdown") el.style.visibility = "hidden"; });
  bolt.width = innerWidth; bolt.height = innerHeight;
  box.hidden = false;
  box.style.background = "#000";
  noiseBoost = 0;
  const flash = (x, big, after) => {
    drawBolt(bolt, x);
    box.style.background = big ? "#e8edff" : "#8fa0d8";
    document.body.classList.remove("shake"); void document.body.offsetWidth; document.body.classList.add("shake");
    thunder(big);
    setTimeout(() => { bolt.getContext("2d").clearRect(0, 0, bolt.width, bolt.height); box.style.background = "#05060d"; }, 120);
    setTimeout(() => { drawBolt(bolt, x + 8); box.style.background = "#cfd8ff"; }, 220);
    setTimeout(() => { bolt.getContext("2d").clearRect(0, 0, bolt.width, bolt.height); box.style.background = "#000"; if (after) after(); }, 330);
  };
  setTimeout(() => flash(innerWidth * 0.25, false), 700);
  setTimeout(() => flash(innerWidth * 0.7, false), 1600);
  setTimeout(() => {
    $("clabel").textContent = "Le jeu t'attend.";
    flash(innerWidth * 0.5, true, () => setTimeout(done, 500));
  }, 2500);
};
