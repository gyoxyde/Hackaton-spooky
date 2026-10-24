// Musique d'ambiance + screamer, générés avec WebAudio (aucun fichier externe)
let ctx, master, musicOn = true;

function startMusic() {
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain();
  master.gain.value = 0.25;
  master.connect(ctx.destination);

  // Drone grave dissonant
  [55, 58.27, 82.41].forEach((f) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    o.type = "sawtooth"; o.frequency.value = f; g.gain.value = 0.15;
    lfo.frequency.value = 0.1 + Math.random() * 0.2; lg.gain.value = 0.1;
    lfo.connect(lg).connect(g.gain);
    o.connect(g).connect(master);
    o.start(); lfo.start();
  });

  // Notes de boîte à musique inquiétante
  const scale = [329.63, 349.23, 311.13, 293.66, 246.94, 349.23];
  let i = 0;
  setInterval(() => {
    if (!musicOn) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "triangle"; o.frequency.value = scale[i++ % scale.length] * (Math.random() < 0.15 ? 0.5 : 1);
    g.gain.setValueAtTime(0.3, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.8);
    o.connect(g).connect(master);
    o.start(); o.stop(ctx.currentTime + 1.8);
  }, 900);
}

function screamer() {
  const c = document.getElementById("scream");
  c.hidden = false;
  c.width = innerWidth; c.height = innerHeight;
  const g = c.getContext("2d");
  const w = c.width, h = c.height, cx = w / 2, cy = h / 2, r = Math.min(w, h) * 0.45;

  // Cri : bruit blanc + sirène stridente
  if (ctx) {
    const len = ctx.sampleRate * 1.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let k = 0; k < len; k++) d[k] = (Math.random() * 2 - 1) * (1 - k / len);
    const n = ctx.createBufferSource(); n.buffer = buf;
    const o = ctx.createOscillator(); o.type = "sawtooth";
    o.frequency.setValueAtTime(600, ctx.currentTime);
    o.frequency.linearRampToValueAtTime(1800, ctx.currentTime + 1.2);
    const gain = ctx.createGain(); gain.gain.value = 1;
    n.connect(gain); o.connect(gain); gain.connect(ctx.destination);
    n.start(); o.start(); o.stop(ctx.currentTime + 1.5);
  }

  let frames = 0;
  (function draw() {
    const sh = () => (Math.random() - 0.5) * 40;
    g.fillStyle = frames % 2 ? "#300" : "#000";
    g.fillRect(0, 0, w, h);
    g.save(); g.translate(sh(), sh());
    // crâne
    g.fillStyle = "#f2f2e8";
    g.beginPath(); g.ellipse(cx, cy - r * 0.1, r * 0.7, r * 0.85, 0, 0, 7); g.fill();
    g.fillRect(cx - r * 0.4, cy + r * 0.55, r * 0.8, r * 0.4);
    g.fillStyle = "#000";
    g.beginPath(); g.ellipse(cx - r * 0.3, cy - r * 0.2, r * 0.18, r * 0.25, 0, 0, 7); g.fill();
    g.beginPath(); g.ellipse(cx + r * 0.3, cy - r * 0.2, r * 0.18, r * 0.25, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(cx, cy + r * 0.05); g.lineTo(cx - r * 0.08, cy + r * 0.25); g.lineTo(cx + r * 0.08, cy + r * 0.25); g.fill();
    g.fillRect(cx - r * 0.35, cy + r * 0.6, r * 0.7, r * 0.2);
    g.fillStyle = "#f2f2e8";
    for (let t = 0; t < 6; t++) g.fillRect(cx - r * 0.35 + t * r * 0.12 + 4, cy + r * 0.58, r * 0.04, r * 0.24);
    // yeux rouges
    g.fillStyle = "#f00";
    g.beginPath(); g.arc(cx - r * 0.3, cy - r * 0.2, r * 0.05, 0, 7); g.fill();
    g.beginPath(); g.arc(cx + r * 0.3, cy - r * 0.2, r * 0.05, 0, 7); g.fill();
    g.restore();
    if (++frames < 90) requestAnimationFrame(draw);
    else c.hidden = true;
  })();
}

document.addEventListener("DOMContentLoaded", () => {
  const gate = document.getElementById("gate");
  if (!gate) return;
  document.getElementById("enter").onclick = () => {
    gate.hidden = true;
    document.getElementById("hub").hidden = false;
    startMusic();
    // Screamer aléatoire entre 10 et 40 s après l'entrée
    setTimeout(screamer, 10000 + Math.random() * 30000);
  };
  document.getElementById("mute").onclick = (e) => {
    musicOn = !musicOn;
    master.gain.value = musicOn ? 0.25 : 0;
    e.target.textContent = musicOn ? "🔊" : "🔇";
  };
  // Clic sur la citrouille = screamer immédiat
  document.getElementById("pumpkin").onclick = screamer;
});
