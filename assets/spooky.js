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

  // Nappes d'accords sombres : la mineur, fa, mi (avec sol dièse), la mineur
  const chords = [[110, 130.81, 164.81], [87.31, 110, 130.81], [82.41, 103.83, 123.47], [110, 130.81, 164.81]];
  let ci = 0;
  (function pad() {
    if (musicOn) {
      const t = ctx.currentTime, dur = 8;
      const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 600; f.Q.value = 2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.09, t + 3); g.gain.linearRampToValueAtTime(0.001, t + dur);
      f.connect(g).connect(bus);
      chords[ci++ % chords.length].forEach((hz) => [-8, 8].forEach((cents) => {
        const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = hz; o.detune.value = cents;
        o.connect(f); o.start(t); o.stop(t + dur);
      }));
    }
    setTimeout(pad, 7000);
  })();

  // Tic-tac d'horloge, comme le compte à rebours d'un piège
  let tick = 0;
  setInterval(() => {
    if (!musicOn) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = tick++ % 2 ? 1800 : 1300; f.Q.value = 6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + 0.06);
  }, 1000);

  // Grosses notes de piano grave, rares et espacées
  const low = [55, 65.41, 82.41, 51.91];
  (function piano() {
    if (musicOn) {
      const t = ctx.currentTime, hz = low[Math.floor(Math.random() * low.length)];
      [1, 2, 3].forEach((m, k) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = k ? "sine" : "triangle"; o.frequency.value = hz * m;
        g.gain.setValueAtTime(0.28 / (k + 1), t); g.gain.exponentialRampToValueAtTime(0.0005, t + 5);
        o.connect(g).connect(bus); o.start(t); o.stop(t + 5);
      });
    }
    setTimeout(piano, 3500 + Math.random() * 4500);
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

// Visage de crâne démoniaque, dessiné une fois dans un canvas carré (opaque, fond noir)
function faceCanvas(S) {
  const f = document.createElement("canvas"); f.width = f.height = S;
  const g = f.getContext("2d"), cx = S / 2, r = S * 0.45;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = "#000"; g.fillRect(0, 0, S, S);
  // lueur rouge derrière la tête
  let gr = g.createRadialGradient(cx, cx, r * 0.4, cx, cx, S * 0.7);
  gr.addColorStop(0, "#500"); gr.addColorStop(1, "#000");
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  // mâchoire inférieure, grande ouverte
  g.fillStyle = "#b9b09a";
  g.beginPath(); g.moveTo(cx - r * 0.55, cx + r * 0.35);
  g.quadraticCurveTo(cx - r * 0.5, cx + r * 1.1, cx, cx + r * 1.15);
  g.quadraticCurveTo(cx + r * 0.5, cx + r * 1.1, cx + r * 0.55, cx + r * 0.35); g.fill();
  // bouche : gouffre noir
  gr = g.createRadialGradient(cx, cx + r * 0.6, r * 0.05, cx, cx + r * 0.6, r * 0.6);
  gr.addColorStop(0, "#000"); gr.addColorStop(0.7, "#200"); gr.addColorStop(1, "#400");
  g.fillStyle = gr;
  g.beginPath(); g.ellipse(cx, cx + r * 0.62, r * 0.46, r * 0.42, 0, 0, 7); g.fill();
  // crâne
  gr = g.createRadialGradient(cx, cx - r * 0.3, r * 0.1, cx, cx - r * 0.1, r * 0.95);
  gr.addColorStop(0, "#f4efdc"); gr.addColorStop(0.6, "#c9c0a4"); gr.addColorStop(1, "#4a3d2c");
  g.fillStyle = gr;
  g.beginPath(); g.ellipse(cx, cx - r * 0.15, r * 0.78, r * 0.9, 0, 0, 7); g.fill();
  // pommettes creusées
  g.fillStyle = "rgba(30,10,0,0.45)";
  [-1, 1].forEach((s) => { g.beginPath(); g.ellipse(cx + s * r * 0.55, cx + r * 0.22, r * 0.14, r * 0.3, s * 0.4, 0, 7); g.fill(); });
  // orbites creuses + braise rouge
  [-1, 1].forEach((s) => {
    const ex = cx + s * r * 0.33, ey = cx - r * 0.18;
    g.fillStyle = "#000";
    g.beginPath(); g.ellipse(ex, ey, r * 0.24, r * 0.3, s * 0.25, 0, 7); g.fill();
    gr = g.createRadialGradient(ex, ey + r * 0.03, 0, ex, ey + r * 0.03, r * 0.2);
    gr.addColorStop(0, "#fff"); gr.addColorStop(0.15, "#f33"); gr.addColorStop(0.5, "#a00"); gr.addColorStop(1, "rgba(80,0,0,0)");
    g.fillStyle = gr; g.beginPath(); g.arc(ex, ey + r * 0.03, r * 0.2, 0, 7); g.fill();
  });
  // cavité nasale
  g.fillStyle = "#000";
  g.beginPath(); g.moveTo(cx, cx + r * 0.0); g.lineTo(cx - r * 0.11, cx + r * 0.32); g.lineTo(cx - r * 0.02, cx + r * 0.27);
  g.lineTo(cx + r * 0.02, cx + r * 0.27); g.lineTo(cx + r * 0.11, cx + r * 0.32); g.fill();
  // dents irrégulières, haut et bas
  const tooth = (x, y, tw, th, dir) => {
    g.fillStyle = "#d8d0b0";
    g.beginPath(); g.moveTo(x - tw / 2, y); g.lineTo(x + tw / 2 + (rnd() - 0.5) * tw * 0.4, y);
    g.lineTo(x + (rnd() - 0.5) * tw * 0.6, y + dir * th); g.fill();
    g.strokeStyle = "rgba(40,20,0,0.7)"; g.lineWidth = 2; g.stroke();
  };
  for (let i = 0; i < 9; i++) {
    const t = (i - 4) / 4.4, x = cx + t * r * 0.44;
    tooth(x, cx + r * 0.36, r * 0.1, r * (0.12 + rnd() * 0.22), 1);
    tooth(x + r * 0.02, cx + r * 0.95 - Math.abs(t) * r * 0.12, r * 0.1, r * (0.1 + rnd() * 0.26), -1);
  }
  // fissures
  g.strokeStyle = "rgba(20,5,0,0.85)"; g.lineWidth = Math.max(2, r * 0.012);
  for (let k = 0; k < 6; k++) {
    let x = cx + (rnd() - 0.5) * r * 0.9, y = cx - r * (0.5 + rnd() * 0.4);
    g.beginPath(); g.moveTo(x, y);
    for (let j = 0; j < 7; j++) { x += (rnd() - 0.5) * r * 0.14; y += rnd() * r * 0.11; g.lineTo(x, y); }
    g.stroke();
  }
  // ombres sur les bords
  gr = g.createRadialGradient(cx, cx, r * 0.5, cx, cx, r * 1.15);
  gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,0.85)");
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  return f;
}

// Version d'un seul canal RVB du visage (pour l'aberration chromatique)
function tintCanvas(src, color) {
  const t = document.createElement("canvas"); t.width = src.width; t.height = src.height;
  const g = t.getContext("2d");
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = "multiply"; g.fillStyle = color; g.fillRect(0, 0, t.width, t.height);
  return t;
}

// Son du cri : choc sub-grave, bruit distordu, voix à formants, le tout passé dans un limiteur
function screamSound() {
  if (!ctx) return;
  try {
    ctx.resume && ctx.resume();
    const t = ctx.currentTime + 0.02, hit = t + 0.32, end = t + 1.6;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 6; comp.ratio.value = 14; comp.attack.value = 0.002; comp.release.value = 0.15;
    const out = ctx.createGain(); out.gain.value = 0.9;
    comp.connect(out).connect(ctx.destination);

    const curve = new Float32Array(1024);
    for (let k = 0; k < 1024; k++) { const x = k / 512 - 1; curve[k] = Math.tanh(x * 6); }
    const dist = ctx.createWaveShaper(); dist.curve = curve; dist.oversample = "2x";

    // montée sourde avant le choc
    const rise = ctx.createOscillator(), riseG = ctx.createGain();
    rise.type = "sawtooth"; rise.frequency.setValueAtTime(30, t); rise.frequency.exponentialRampToValueAtTime(70, hit);
    riseG.gain.setValueAtTime(0.001, t); riseG.gain.exponentialRampToValueAtTime(0.25, hit);
    rise.connect(riseG).connect(comp); rise.start(t); rise.stop(hit + 0.02);

    // choc sub-grave
    const sub = ctx.createOscillator(), subG = ctx.createGain();
    sub.frequency.setValueAtTime(110, hit); sub.frequency.exponentialRampToValueAtTime(28, hit + 0.5);
    subG.gain.setValueAtTime(1.2, hit); subG.gain.exponentialRampToValueAtTime(0.001, hit + 0.7);
    sub.connect(subG).connect(comp); sub.start(hit); sub.stop(hit + 0.75);

    // bruit blanc distordu
    const len = Math.floor(ctx.sampleRate * 1.3);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let k = 0; k < len; k++) d[k] = Math.random() * 2 - 1;
    const n = ctx.createBufferSource(); n.buffer = buf;
    const nf = ctx.createBiquadFilter(); nf.type = "highpass"; nf.frequency.value = 600;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.7, hit); ng.gain.exponentialRampToValueAtTime(0.15, hit + 0.5); ng.gain.exponentialRampToValueAtTime(0.001, end);
    n.connect(nf).connect(dist); dist.connect(ng).connect(comp); n.start(hit); n.stop(end);

    // voix : sawtooth désaccordées, hauteur qui grimpe puis chute, vibrato rapide
    const voice = ctx.createGain(), vg = ctx.createGain();
    vg.gain.setValueAtTime(0.001, hit); vg.gain.linearRampToValueAtTime(0.9, hit + 0.04);
    vg.gain.setValueAtTime(0.9, hit + 0.8); vg.gain.exponentialRampToValueAtTime(0.001, end);
    const vd = ctx.createWaveShaper(); vd.curve = curve; vd.oversample = "2x";
    voice.connect(vd);
    // formants de voix (bandpass en parallèle), qui glissent vers un « aaah » ouvert
    [[700, 1100, 8], [1200, 1800, 10], [2600, 3200, 12]].forEach(([f0, f1, q], i) => {
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = q;
      bp.frequency.setValueAtTime(f0, hit); bp.frequency.linearRampToValueAtTime(f1, hit + 0.5); bp.frequency.linearRampToValueAtTime(f0 * 0.8, end);
      const bg = ctx.createGain(); bg.gain.value = [1.4, 1, 0.6][i];
      vd.connect(bp).connect(bg).connect(vg);
    });
    vg.connect(comp);
    const vib = ctx.createOscillator(), vibG = ctx.createGain();
    vib.frequency.value = 14; vibG.gain.value = 40; vib.connect(vibG);
    [[0, 1], [-9, 1.003], [7, 0.5], [0, 2.01]].forEach(([cents, mult]) => {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.detune.value = cents;
      o.frequency.setValueAtTime(260 * mult, hit);
      o.frequency.exponentialRampToValueAtTime(900 * mult, hit + 0.45);
      o.frequency.exponentialRampToValueAtTime(380 * mult, end);
      vibG.connect(o.frequency);
      o.connect(voice); o.start(hit); o.stop(end);
    });
    vib.start(hit); vib.stop(end);
  } catch (e) {}
}

function screamer() {
  if (screamed) return;
  screamed = true;
  const c = document.getElementById("scream");
  c.hidden = false;
  c.width = innerWidth; c.height = innerHeight;
  const g = c.getContext("2d");
  const w = c.width, h = c.height;

  const S = Math.floor(Math.min(1024, Math.max(w, h)));
  const face = faceCanvas(S);
  const chan = [tintCanvas(face, "#f00"), tintCanvas(face, "#0f0"), tintCanvas(face, "#00f")];
  // neige de télé : petit bruit réétiré à chaque image, agrandi
  const nz = document.createElement("canvas"); nz.width = 160; nz.height = 90;
  const ng = nz.getContext("2d"), nimg = ng.createImageData(160, 90);

  screamSound();
  navigator.vibrate && navigator.vibrate([200, 50, 200]);

  const T = 1650, HIT = 340, t0 = performance.now();
  (function draw(now) {
    const e = (now || performance.now()) - t0;
    if (e >= T) { c.hidden = true; return; }
    const cw = c.width, ch = c.height, base = Math.max(cw, ch) / S;
    g.globalCompositeOperation = "source-over";
    g.fillStyle = "#000"; g.fillRect(0, 0, cw, ch);

    let sc, alpha, shake, split;
    if (e < HIT) {
      // calme : le visage émerge lentement de l'obscurité
      const p = e / HIT;
      sc = base * (0.28 + 0.1 * p); alpha = 0.04 + 0.22 * p * p; shake = 1 + 3 * p; split = 0;
    } else {
      const p = (e - HIT) / (T - HIT);
      sc = base * (0.5 + 2.4 * (1 - Math.pow(1 - Math.min(1, p * 2.2), 3)) + p * 0.6);
      alpha = p > 0.88 ? (1 - p) / 0.12 : 1;
      shake = 55 * (1 - p * 0.6); split = 10 + 26 * (1 - p);
    }
    const sx = () => (Math.random() - 0.5) * 2 * shake, sy = () => (Math.random() - 0.5) * 2 * shake;
    const rot = e < HIT ? 0 : (Math.random() - 0.5) * 0.08;
    g.save();
    g.translate(cw / 2 + sx(), ch / 2 + sy()); g.rotate(rot); g.scale(sc, sc);
    g.globalAlpha = Math.max(0, alpha);
    g.globalCompositeOperation = "lighter";
    chan.forEach((im, i) => g.drawImage(im, -S / 2 + (i - 1) * split / sc, -S / 2 + (i === 1 ? 0 : (i - 1) * split * 0.3 / sc)));
    g.restore();
    g.globalAlpha = 1;

    // neige
    const px = nimg.data;
    for (let k = 0; k < px.length; k += 4) { const v = Math.random() * 255; px[k] = px[k + 1] = px[k + 2] = v; px[k + 3] = 255; }
    ng.putImageData(nimg, 0, 0);
    g.globalCompositeOperation = "screen"; g.globalAlpha = e < HIT ? 0.05 : 0.28;
    g.imageSmoothingEnabled = false; g.drawImage(nz, 0, 0, cw, ch);
    g.globalAlpha = 1; g.globalCompositeOperation = "source-over";

    // bandes de balayage décalées
    if (e >= HIT) for (let k = 0; k < 4; k++) {
      const y = Math.random() * ch; g.drawImage(c, 0, y, cw, 14 + Math.random() * 30, (Math.random() - 0.5) * 120, y, cw, 20);
    }

    // flashs alternés rouge / blanc / noir
    if (e >= HIT && e < HIT + 650) {
      const r = Math.random();
      if (r < 0.28) { g.fillStyle = "#f00"; g.globalAlpha = 0.55; g.fillRect(0, 0, cw, ch); }
      else if (r < 0.46) { g.fillStyle = "#fff"; g.globalAlpha = 0.85; g.fillRect(0, 0, cw, ch); }
      else if (r < 0.58) { g.fillStyle = "#000"; g.globalAlpha = 1; g.fillRect(0, 0, cw, ch); }
      g.globalAlpha = 1;
    }
    if (e >= HIT && e < HIT + 60) { g.fillStyle = "#fff"; g.fillRect(0, 0, cw, ch); } // éclair de l'impact
    requestAnimationFrame(draw);
  })();
}

document.addEventListener("DOMContentLoaded", () => {
  const gate = document.getElementById("gate");
  if (!gate) return;
  document.getElementById("enter").onclick = () => {
    startMusic();
    const reveal = () => {
      gate.hidden = true;
      document.getElementById("hub").hidden = false;
      // Screamer aléatoire entre 10 et 40 s après l'arrivée dans le hub
      setTimeout(screamer, 10000 + Math.random() * 30000);
    };
    (window.runIntro || ((done) => done()))(reveal);
  };
  document.getElementById("mute").onclick = (e) => {
    musicOn = !musicOn;
    master.gain.value = musicOn ? 0.35 : 0;
    e.target.textContent = musicOn ? "🔊" : "🔇";
  };
});
