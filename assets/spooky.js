// Musique d'ambiance + screamer, générés avec WebAudio (aucun fichier externe)
let ctx, master, musicOn = true;

function startMusic() {
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain();
  master.gain.value = 0.35;
  master.connect(ctx.destination);

  // Réverbération de cave : bruit qui s'éteint sur 4 s
  const rl = ctx.sampleRate * 4;
  const ir = ctx.createBuffer(2, rl, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let k = 0; k < rl; k++) d[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / rl, 2.5);
  }
  const reverb = ctx.createConvolver(); reverb.buffer = ir;
  const wet = ctx.createGain(); wet.gain.value = 0.6;
  const bus = ctx.createGain();
  bus.connect(master); bus.connect(reverb); reverb.connect(wet).connect(master);

  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let k = 0; k < nd.length; k++) nd[k] = Math.random() * 2 - 1;

  // Drone grave : deux sawtooth désaccordées + triton, filtre qui respire
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 220; lp.Q.value = 6;
  const droneGain = ctx.createGain(); droneGain.gain.value = 0.16;
  lp.connect(droneGain).connect(bus);
  [55, 55.4, 77.78].forEach((f) => {
    const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f;
    o.connect(lp); o.start();
  });
  const sweep = ctx.createOscillator(); sweep.frequency.value = 0.07;
  const sweepG = ctx.createGain(); sweepG.gain.value = 140;
  sweep.connect(sweepG).connect(lp.frequency); sweep.start();

  // Vent glacial
  const wind = ctx.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 500; bp.Q.value = 3;
  const windG = ctx.createGain(); windG.gain.value = 0.05;
  const windLfo = ctx.createOscillator(); windLfo.frequency.value = 0.09;
  const windLfoG = ctx.createGain(); windLfoG.gain.value = 300;
  windLfo.connect(windLfoG).connect(bp.frequency); windLfo.start();
  wind.connect(bp).connect(windG).connect(bus); wind.start();

  // Battement de cœur
  function thump(t, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(75, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.18);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.3);
  }
  (function heart() {
    if (musicOn) { const t = ctx.currentTime; thump(t, 0.55); thump(t + 0.28, 0.35); }
    setTimeout(heart, 1700);
  })();

  // Boîte à musique : berceuse en la mineur harmonique, volontairement un peu fausse
  const N = { E4: 329.63, G4s: 415.3, A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, A5: 880 };
  const tune = [
    ["E5", 1], ["C5", 1], ["A4", 2], ["B4", 1], ["G4s", 1], ["E4", 2],
    ["A4", 1], ["C5", 1], ["E5", 1], ["F5", 2], ["E5", 1], ["D5", 1],
    ["C5", 1], ["B4", 1], ["G4s", 1], ["A4", 3],
  ];
  function bell(freq, t) {
    const cents = (Math.random() - 0.5) * 50; // légèrement désaccordée
    [[1, 0.28, 2.4], [2.76, 0.1, 1.2], [5.4, 0.04, 0.5]].forEach(([mult, vol, dur]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = freq * mult; o.detune.value = cents;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      o.connect(g).connect(bus); o.start(t); o.stop(t + dur);
    });
  }
  let step = 0;
  (function play() {
    const [name, beats] = tune[step % tune.length];
    // la mélodie se désagrège : parfois une note manque, parfois elle descend d'une octave
    if (musicOn && Math.random() > 0.12) bell(N[name] * (Math.random() < 0.1 ? 0.5 : 1), ctx.currentTime);
    step++;
    const pause = step % tune.length === 0 ? 4000 + Math.random() * 4000 : 0;
    setTimeout(play, beats * 520 + pause + (Math.random() - 0.5) * 60);
  })();

  // Événements aléatoires : grondement qui monte, ou chuchotement filtré
  (function haunt() {
    if (musicOn) {
      const t = ctx.currentTime;
      if (Math.random() < 0.5) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sawtooth"; o.frequency.setValueAtTime(40, t); o.frequency.exponentialRampToValueAtTime(90, t + 5);
        g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.12, t + 4); g.gain.linearRampToValueAtTime(0.001, t + 6);
        const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 300;
        o.connect(f).connect(g).connect(bus); o.start(t); o.stop(t + 6);
      } else {
        const s = ctx.createBufferSource(); s.buffer = noiseBuf;
        const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 8;
        f.frequency.setValueAtTime(2800, t); f.frequency.exponentialRampToValueAtTime(900, t + 1.6);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.12, t + 0.5); g.gain.linearRampToValueAtTime(0.001, t + 1.8);
        s.connect(f).connect(g).connect(bus); s.start(t); s.stop(t + 2);
      }
    }
    setTimeout(haunt, 9000 + Math.random() * 12000);
  })();
}

let screamed = false;
function screamer() {
  if (screamed) return;
  screamed = true;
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
    if (++frames < 60) requestAnimationFrame(draw);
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
    master.gain.value = musicOn ? 0.35 : 0;
    e.target.textContent = musicOn ? "🔊" : "🔇";
  };
});
