// Sons synthétisés avec WebAudio : aucun fichier audio.
// L'AudioContext est créé au premier clic (Sfx.init()).
const Sfx = (() => {
  let ctx = null, master = null, noiseBuf = null, amb = null, timer = null;
  let muted = false, intensity = 0, nextBeat = 0, beatN = 0, nextDrip = 0;
  try { muted = localStorage.getItem("liveordie.muted") === "1"; } catch (e) {}

  function init() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp); comp.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  // Briques de base
  function env(g, t, a, d, peak, end) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(end || 0.0001, t + a + d);
  }
  function osc(type, f0, f1, t, dur, vol, dest) {
    if (!ctx) return null;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    env(g, t, 0.008, dur, vol);
    o.connect(g); g.connect(dest || master);
    o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  function noise(t, dur, vol, ftype, f0, f1, q, dest) {
    if (!ctx) return;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = ftype || "lowpass";
    f.frequency.setValueAtTime(f0 || 1000, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    if (q) f.Q.value = q;
    const g = ctx.createGain(); env(g, t, 0.01, dur, vol);
    s.connect(f); f.connect(g); g.connect(dest || master);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  const sounds = {
    tick(o) { const t = ctx.currentTime; noise(t, 0.04, 0.35, "bandpass", 2600, 1800, 6); osc("sine", 1700, 900, t, 0.05, 0.12); if (o && o.low) osc("sine", 220, 120, t, 0.12, 0.2); },
    beep(o) { const t = ctx.currentTime, f = (o && o.hi) ? 1320 : 880; osc("square", f, f, t, 0.13, 0.12); },
    // Choc du compte à rebours : oscillateur 110 -> 30 Hz + bruit court
    shock() { const t = ctx.currentTime; osc("sine", 110, 30, t, 0.5, 0.9); osc("triangle", 220, 50, t, 0.3, 0.3); noise(t, 0.18, 0.5, "lowpass", 1800, 200); },
    go() { const t = ctx.currentTime; osc("sawtooth", 60, 30, t, 1.2, 0.35); noise(t, 0.6, 0.4, "lowpass", 3000, 100); osc("sine", 90, 25, t, 0.8, 0.8); },
    piece() { const t = ctx.currentTime; osc("triangle", 880, 880, t, 0.1, 0.18); osc("triangle", 1320, 1320, t + 0.07, 0.16, 0.18); },
    bigpiece() { const t = ctx.currentTime; [660, 880, 1100, 1480].forEach((f, i) => osc("triangle", f, f, t + i * 0.06, 0.2, 0.16)); },
    combo(o) { const t = ctx.currentTime, b = 500 + ((o && o.mult) || 2) * 90; osc("square", b, b * 1.5, t, 0.18, 0.08); osc("square", b * 1.5, b * 2, t + 0.09, 0.2, 0.08); },
    hurt() { const t = ctx.currentTime; osc("sawtooth", 180, 50, t, 0.35, 0.4); noise(t, 0.25, 0.5, "lowpass", 2400, 300); osc("sine", 70, 40, t, 0.3, 0.7); },
    death() {
      const t = ctx.currentTime;
      osc("sine", 90, 22, t, 1.6, 1.0); osc("sawtooth", 400, 40, t, 1.0, 0.35);
      noise(t, 0.9, 0.7, "lowpass", 3500, 150); noise(t + 0.05, 0.3, 0.5, "bandpass", 1200, 600, 3);
      osc("sawtooth", 70, 69, t + 0.2, 1.8, 0.12);
    },
    power() { const t = ctx.currentTime; [440, 554, 659, 880].forEach((f, i) => osc("sawtooth", f, f, t + i * 0.05, 0.18, 0.08)); },
    heal() { const t = ctx.currentTime; osc("sine", 520, 780, t, 0.4, 0.25); osc("sine", 780, 1040, t + 0.15, 0.4, 0.2); },
    room() { const t = ctx.currentTime; [55, 82.4, 110].forEach((f) => osc("sawtooth", f, f * 0.97, t, 2.2, 0.16)); noise(t, 1.2, 0.25, "lowpass", 400, 120); osc("sine", 40, 30, t, 2, 0.5); },
    laugh() {
      // Petit rire saccadé et grave, façon marionnette
      const t = ctx.currentTime;
      for (let i = 0; i < 7; i++) {
        const tt = t + i * 0.13, f = 260 + (i % 2 ? 40 : 0) - i * 8;
        const o = ctx.createOscillator(), g = ctx.createGain(), bp = ctx.createBiquadFilter();
        o.type = "sawtooth"; o.frequency.setValueAtTime(f, tt); o.frequency.exponentialRampToValueAtTime(f * 0.7, tt + 0.1);
        bp.type = "bandpass"; bp.frequency.value = 900 + (i % 2) * 300; bp.Q.value = 4;
        env(g, tt, 0.01, 0.1, 0.35);
        o.connect(bp); bp.connect(g); g.connect(master); o.start(tt); o.stop(tt + 0.14);
      }
    },
    revive() { const t = ctx.currentTime; [392, 523, 659, 784].forEach((f, i) => osc("sine", f, f, t + i * 0.1, 0.5, 0.2)); },
    trap() { const t = ctx.currentTime; osc("square", 300, 120, t, 0.08, 0.2); noise(t, 0.1, 0.3, "highpass", 3000, 2000); },
    jaws() { const t = ctx.currentTime; noise(t, 0.06, 0.8, "bandpass", 2200, 1500, 5); osc("square", 160, 40, t, 0.15, 0.4); noise(t + 0.08, 0.35, 0.5, "lowpass", 1200, 200); osc("triangle", 1100, 700, t + 0.02, 0.3, 0.15); },
    gas() { const t = ctx.currentTime; noise(t, 3, 0.4, "highpass", 3500, 1500); },
    laser() { const t = ctx.currentTime; osc("sawtooth", 2400, 1800, t, 0.8, 0.12); osc("square", 120, 110, t, 0.8, 0.12); },
    elec() { const t = ctx.currentTime; for (let i = 0; i < 8; i++) noise(t + i * 0.11, 0.06, 0.4, "highpass", 2500 + Math.random() * 3000, 2000); osc("sawtooth", 60, 60, t, 1.2, 0.15); },
    warn() { const t = ctx.currentTime; osc("square", 760, 760, t, 0.1, 0.07); osc("square", 520, 520, t + 0.12, 0.1, 0.07); },
    key() { const t = ctx.currentTime; [1500, 2100, 1800, 2600].forEach((f, i) => osc("triangle", f, f, t + i * 0.05, 0.25, 0.1)); noise(t, 0.2, 0.2, "highpass", 5000, 4000); },
    unlock() { const t = ctx.currentTime; osc("square", 90, 40, t, 0.2, 0.5); noise(t, 0.3, 0.5, "lowpass", 1500, 300); [523, 659, 784].forEach((f, i) => osc("triangle", f, f, t + 0.2 + i * 0.1, 0.4, 0.15)); },
    clear() { const t = ctx.currentTime; [392, 494, 587, 784].forEach((f, i) => osc("triangle", f, f, t + i * 0.12, 0.6, 0.15)); },
    tape() { const t = ctx.currentTime; osc("square", 200, 100, t, 0.05, 0.25); noise(t, 0.15, 0.25, "bandpass", 3000, 1500, 2); noise(t + 0.5, 0.4, 0.07, "highpass", 4000, 3000); },
    cage() { const t = ctx.currentTime; osc("sawtooth", 80, 40, t, 0.5, 0.3); noise(t, 0.5, 0.4, "bandpass", 1000, 400, 4); },
    denied() { const t = ctx.currentTime; osc("square", 150, 140, t, 0.2, 0.18); osc("square", 110, 100, t + 0.15, 0.25, 0.18); },
    near() { const t = ctx.currentTime; noise(t, 0.25, 0.25, "bandpass", 500, 3000, 2); },
    plate() { const t = ctx.currentTime; osc("square", 200, 260, t, 0.08, 0.14); },
    timeout() { const t = ctx.currentTime; osc("square", 880, 880, t, 1.4, 0.15); noise(t + 1.2, 0.5, 0.6, "lowpass", 3000, 200); },
    breath() { const t = ctx.currentTime; noise(t, 0.7, 0.2, "bandpass", 500, 900, 1.5); noise(t + 0.8, 0.9, 0.2, "bandpass", 800, 400, 1.5); },
    chain() { const t = ctx.currentTime; for (let i = 0; i < 5; i++) noise(t + i * 0.05 + Math.random() * 0.03, 0.05, 0.25, "bandpass", 3000 + Math.random() * 2500, 2500, 8); },
    heart() { const t = ctx.currentTime; osc("sine", 60, 40, t, 0.15, 0.7); osc("sine", 55, 35, t + 0.17, 0.15, 0.5); },
    strobe() { const t = ctx.currentTime; noise(t, 0.4, 0.3, "highpass", 2000, 6000); },
    blackout() { const t = ctx.currentTime; osc("sawtooth", 120, 30, t, 0.8, 0.3); noise(t, 0.5, 0.4, "lowpass", 2000, 100); },
    snap() { const t = ctx.currentTime; sounds.jaws(); osc("sawtooth", 200, 300, t + 0.1, 0.4, 0.1); },
    over() { const t = ctx.currentTime; [55, 58, 82].forEach((f) => osc("sawtooth", f, f * 0.6, t, 3.5, 0.18)); noise(t, 2, 0.3, "lowpass", 600, 80); },
    click() { const t = ctx.currentTime; osc("square", 600, 300, t, 0.03, 0.15); },
  };

  function play(name, o) {
    if (!ctx || muted) return;
    try { if (ctx.state === "suspended") ctx.resume(); sounds[name] && sounds[name](o); } catch (e) {}
  }

  // Voix de Jigsaw : synthèse vocale du navigateur, grave et lente (si disponible)
  function speak(text) {
    if (muted || !("speechSynthesis" in window)) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "en-US"; u.pitch = 0.1; u.rate = 0.72; u.volume = 1;
      speechSynthesis.speak(u);
    } catch (e) {}
  }
  function hush() { try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) {} }

  // Ambiance : nappe grave, souffle métallique, battement, gouttes
  function startAmbient() {
    if (!ctx || amb) return;
    const out = ctx.createGain(); out.gain.value = 0.0001; out.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 3);
    out.connect(master);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 220; lp.connect(out);
    const oscs = [55, 55.4, 82.5].map((f, i) => { const o = ctx.createOscillator(); o.type = i === 2 ? "triangle" : "sawtooth"; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = i === 2 ? 0.12 : 0.18; o.connect(g); g.connect(lp); o.start(); return o; });
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 90; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    const ns = ctx.createBufferSource(); ns.buffer = noiseBuf; ns.loop = true;
    const nf = ctx.createBiquadFilter(); nf.type = "bandpass"; nf.frequency.value = 600; nf.Q.value = 0.8;
    const ng = ctx.createGain(); ng.gain.value = 0.05;
    const lfo2 = ctx.createOscillator(), lg2 = ctx.createGain(); lfo2.frequency.value = 0.11; lg2.gain.value = 300; lfo2.connect(lg2); lg2.connect(nf.frequency); lfo2.start();
    ns.connect(nf); nf.connect(ng); ng.connect(out); ns.start();
    amb = { out, oscs, lfo, lfo2, ns };
    nextBeat = ctx.currentTime + 0.5; beatN = 0; nextDrip = ctx.currentTime + 2;
    timer = setInterval(schedule, 100);
  }
  function stopAmbient() {
    if (!amb) return;
    clearInterval(timer); timer = null;
    const a = amb; amb = null;
    try { a.out.gain.cancelScheduledValues(ctx.currentTime); a.out.gain.setValueAtTime(a.out.gain.value, ctx.currentTime); a.out.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.8); } catch (e) {}
    setTimeout(() => { try { a.oscs.forEach((o) => o.stop()); a.lfo.stop(); a.lfo2.stop(); a.ns.stop(); a.out.disconnect(); } catch (e) {} }, 1000);
  }
  function setIntensity(v) { intensity = Math.max(0, Math.min(1, v)); }

  // Ordonnanceur : pouls grave et industriel dont le tempo monte avec l'intensité
  function schedule() {
    if (!ctx || !amb || muted) { if (ctx && nextBeat < ctx.currentTime) nextBeat = ctx.currentTime + 0.2; return; }
    const now = ctx.currentTime;
    while (nextBeat < now + 0.25) {
      const bpm = 70 + intensity * 70, step = 60 / bpm / 2;
      const s = beatN % 8;
      if (s === 0 || s === 3) osc("sine", 62, 34, nextBeat, 0.25, 0.5 + intensity * 0.2);
      if (intensity > 0.3 && s % 2 === 1) noise(nextBeat, 0.03, 0.08 + intensity * 0.1, "highpass", 6000, 5000);
      if (intensity > 0.55 && s === 4) osc("sawtooth", 41.2, 40, nextBeat, step * 2, 0.12);
      beatN++; nextBeat += step;
    }
    if (now > nextDrip) {
      nextDrip = now + 3 + Math.random() * 6;
      const f = 1200 + Math.random() * 900; osc("sine", f, f * 0.5, now, 0.2, 0.05);
      if (Math.random() < 0.3) sounds.chain();
    }
  }

  function setMuted(m) {
    muted = m;
    try { localStorage.setItem("liveordie.muted", m ? "1" : "0"); } catch (e) {}
    if (master) master.gain.value = m ? 0 : 0.8;
    if (m) hush();
  }
  return { init, play, speak, hush, startAmbient, stopAmbient, setIntensity, setMuted, get muted() { return muted; }, get ready() { return !!ctx; } };
})();
if (typeof module !== "undefined") module.exports = Sfx;
