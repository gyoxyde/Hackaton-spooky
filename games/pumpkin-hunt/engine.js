// Moteur de jeu "LIVE OR DIE" : logique pure, sans DOM, testable sous Node.
// Le rendu et le son consomment la liste g.events (vidée à chaque image par l'hôte).
(function (root) {
  const W = 960, H = 540;
  const COLORS = ["#4dabf7", "#69db7c", "#f783ac", "#ffd43b"];
  const REVIVE_TIME = 3;
  const PLATE_TIME = 2.5;
  const COMBO_WINDOW = 2.6;
  const DOOR = { x: W / 2, y: 44, w: 130, h: 62 };
  const POWER_DUR = { speed: 6, slow: 6 };
  const GAS_R = 85, JAW_R = 34, ELEC_W = 200, ELEC_H = 130, LASER_W = 9;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dseg = (px, py, x1, y1, x2, y2) => {
    const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1;
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1);
    return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
  };

  // Répliques de Jigsaw (anglais parlé + sous-titre français)
  const ROOM_LINES = [
    { en: "Hello. I want to play a game. Find the key before time runs out. Live or die, make your choice.", fr: "Bonjour. Je veux jouer à un jeu. Trouvez les clés avant la fin du temps. Vivre ou mourir : à vous de choisir." },
    { en: "Some of you will have to bleed for what you want. Who is willing to sacrifice?", fr: "Certains devront saigner pour obtenir ce qu'ils veulent. Qui est prêt à se sacrifier ?" },
    { en: "Most people are so ungrateful to be alive. But not you. Not anymore.", fr: "La plupart des gens ne sont pas reconnaissants d'être en vie. Pas vous. Plus maintenant." },
    { en: "Cause and effect. Every choice has a price.", fr: "Cause et conséquence. Chaque choix a un prix." },
    { en: "The test is not over. Look at the blades. Look at each other.", fr: "Le test n'est pas fini. Regardez les lames. Regardez-vous les uns les autres." },
    { en: "I want to see how far you will go to keep breathing.", fr: "Je veux voir jusqu'où vous irez pour continuer à respirer." },
  ];
  const TAUNTS = {
    key: { en: "Good. But the game is not over.", fr: "Bien. Mais le jeu n'est pas terminé." },
    death: { en: "One less player.", fr: "Un joueur de moins." },
    hurry: { en: "Time is running out.", fr: "Le temps presse." },
    billy: { en: "Billy has come to watch you.", fr: "Billy est venu vous observer." },
    cage: { en: "Together, or alone with blood on your hands.", fr: "Ensemble, ou seul avec du sang sur les mains." },
    clear: { en: "Congratulations. You are still alive.", fr: "Félicitations. Vous êtes toujours en vie." },
    revive: { en: "A second chance. Do not waste it.", fr: "Une seconde chance. Ne la gâchez pas." },
  };

  function newPlayer(slot, name) {
    return {
      slot, name, color: COLORS[slot], id: "",
      x: W / 2, y: H - 80, vx: 0, vy: 0, kx: 0, ky: 0, dx: 0, dy: 0,
      lives: 3, score: 0, pieces: 0, kills: 0, alive: true, connected: true,
      hit: 0, speedT: 0, pw: null, traps: 0, combo: 0, comboT: 0, mult: 1,
      reviveT: 0, reviving: false, deaths: 0, helped: 0, hasKey: false, onPlate: false,
      lastInput: 0, wantReplay: false, killedBy: "",
    };
  }

  function createGame(players, rng) {
    rng = rng || Math.random;
    const rand = (a, b) => a + rng() * (b - a);
    const g = {
      W, H, DOOR, t: 0, room: 0, over: false, calm: 0, time: 0, timeMax: 0, lastTick: 0, hurried: false,
      players, enemies: [], pieces: [], powers: [], traps: [], obstacles: [], hazards: [],
      events: [], evt: null, nextEvt: 30, slowT: 0, nextPiece: 0.5, nextPower: 12, nextMask: 6, nextRat: 5,
      keys: [], keyNeed: 1, keyDone: 0, cage: null, doorOpen: false, uid: 1, cleared: 0, seq: 0,
    };
    const ev = (type, o) => { g.events.push(Object.assign({ type }, o || {})); };
    const say = (l, delay) => ev("say", { en: l.en, fr: l.fr, delay: delay || 0 });
    const targets = () => players.filter((p) => p.alive && p.connected);
    const nearest = (list, x, y) => list.reduce((a, b) => (!a || Math.hypot(b.x - x, b.y - y) < Math.hypot(a.x - x, a.y - y) ? b : a), null);
    const spawnPoint = (i, n) => ({ x: W / 2 + (i - (n - 1) / 2) * 85, y: H - 125 });
    const inDoor = (x, y, m) => Math.abs(x - DOOR.x) < DOOR.w / 2 + (m || 0) && Math.abs(y - DOOR.y) < DOOR.h / 2 + (m || 0);

    // --- Construction d'une salle ---
    function freeSpot(r, tries) {
      for (let i = 0; i < (tries || 40); i++) {
        const x = rand(50, W - 50), y = rand(120, H - 60);
        if (g.obstacles.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + 8)) continue;
        return { x, y };
      }
      return { x: W / 2, y: H / 2 };
    }

    function buildRoom(n) {
      const np = players.length;
      const spawns = players.map((_, i) => spawnPoint(i, np));
      g.obstacles = []; g.hazards = []; g.enemies = []; g.pieces = []; g.powers = []; g.traps = [];
      g.keys = []; g.keyDone = 0; g.cage = null; g.doorOpen = false; g.slowT = 0; g.evt = null;
      const theme = ["bath", "boiler", "morgue", "warehouse"][(n - 1) % 4];
      g.theme = theme;
      // Obstacles (caisses, barils, piliers)
      const kinds = ["crate", "barrel", "pillar", "crate", "barrel"];
      for (let i = 0; i < 7; i++) {
        for (let tries = 0; tries < 60; tries++) {
          const kind = kinds[Math.floor(rng() * kinds.length)];
          const r = kind === "pillar" ? 20 : kind === "barrel" ? 17 : 20;
          const x = rand(60, W - 60), y = rand(120, H - 100);
          if (spawns.some((s) => Math.hypot(s.x - x, s.y - y) < r + 90)) continue;
          if (inDoor(x, y, 90)) continue;
          if (g.obstacles.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + 70)) continue;
          g.obstacles.push({ kind, x, y, r, seed: rng(), tilt: rand(-0.3, 0.3) });
          break;
        }
      }
      // Clés : loin du départ et éloignées entre elles
      g.keyNeed = n >= 6 ? 3 : n >= 3 ? 2 : 1;
      for (let k = 0; k < g.keyNeed; k++) {
        let kp = null;
        for (let i = 0; i < 120 && !kp; i++) {
          const s = freeSpot(20);
          if (s.y > H - 230) continue;
          if (inDoor(s.x, s.y, 120)) continue;
          if (spawns.some((sp) => Math.hypot(sp.x - s.x, sp.y - s.y) < 250)) continue;
          if (g.keys.some((q) => Math.hypot(q.x - s.x, q.y - s.y) < 230)) continue;
          kp = s;
        }
        kp = kp || { x: W * (0.2 + 0.3 * k), y: H * 0.4 };
        g.keys.push({ x: kp.x, y: kp.y, carrier: null, state: "free", age: 0 });
      }
      const kp = g.keys[0];
      // Cage de choix une salle sur deux dès la salle 2
      if (n >= 2 && n % 2 === 0) {
        const plates = [];
        for (let i = 0; i < 2; i++) {
          for (let tries = 0; tries < 60; tries++) {
            const s = freeSpot(26);
            if (Math.hypot(s.x - kp.x, s.y - kp.y) < 150) continue;
            if (plates.some((q) => Math.hypot(q.x - s.x, q.y - s.y) < 260)) continue;
            if (spawns.some((sp) => Math.hypot(sp.x - s.x, sp.y - s.y) < 110)) continue;
            if (inDoor(s.x, s.y, 80)) continue;
            plates.push({ x: s.x, y: s.y, r: 30, on: false });
            break;
          }
        }
        if (plates.length === 2) { g.cage = { x: kp.x, y: kp.y, r: 30, open: false, plates, prog: 0, need: 2 }; g.keys[0].state = "caged"; }
      }
      // Pièges
      const hz = [];
      const cnt = { jaws: Math.min(5, 2 + n), gas: Math.min(3, n), laser: n >= 2 ? Math.min(3, n - 1) : 0, elec: n >= 3 ? Math.min(2, n - 2) : 0, blade: n >= 3 ? Math.min(3, n - 2) : 0 };
      const warn = Math.max(1.2, 2.3 - 0.12 * n);
      const circles = () => g.hazards.filter((h) => h.kind === "jaws" || h.kind === "gas" || h.kind === "elec");
      const okPlace = (x, y, rr) => !spawns.some((s) => Math.hypot(s.x - x, s.y - y) < rr + 70)
        && !inDoor(x, y, rr + 30)
        && !circles().some((h) => Math.hypot(h.x - x, h.y - y) < h.rr + rr + 40);
      const place = (kind, rr, extra) => {
        for (let tries = 0; tries < 80; tries++) {
          const x = rand(70, W - 70), y = rand(130, H - 110);
          if (!okPlace(x, y, rr)) continue;
          const h = Object.assign({ id: g.uid++, kind, x, y, rr, state: "idle", t: rand(0.5, 3.5), warn, active: 0 }, extra || {});
          g.hazards.push(h); return h;
        }
        return null;
      };
      // Un piège à mâchoires garde la clé
      g.keys.forEach((q, i) => g.hazards.push({ id: g.uid++, kind: "jaws", x: q.x + (g.cage && i === 0 ? 70 : 0), y: q.y + (g.cage && i === 0 ? 0 : 55), rr: JAW_R, state: "idle", t: 1.2 + i * 0.7, warn, active: 0.5 }));
      for (let i = 0; i < cnt.jaws; i++) place("jaws", JAW_R, { active: 0.5 });
      for (let i = 0; i < cnt.gas; i++) place("gas", GAS_R, { active: 3.2 });
      for (let i = 0; i < cnt.elec; i++) place("elec", 100, { active: 1.4, w: ELEC_W, h: ELEC_H });
      for (let i = 0; i < cnt.laser; i++) {
        const horiz = rng() < 0.6;
        if (horiz) { const y = rand(190, H - 190); g.hazards.push({ id: g.uid++, kind: "laser", x: W / 2, y, x1: 40, y1: y, x2: W - 40, y2: y, rr: 0, state: "idle", t: rand(1, 4), warn, active: 0.9 }); }
        else { const x = rand(120, W - 120); g.hazards.push({ id: g.uid++, kind: "laser", x, y: H / 2, x1: x, y1: 100, x2: x, y2: H - 140, rr: 0, state: "idle", t: rand(1, 4), warn, active: 0.9 }); }
      }
      for (let i = 0; i < cnt.blade; i++) {
        const horiz = rng() < 0.5;
        const len = rand(220, 360);
        let x1, y1, x2, y2;
        if (horiz) { y1 = y2 = rand(170, H - 180); x1 = rand(60, W - 60 - len); x2 = x1 + len; }
        else { x1 = x2 = rand(100, W - 100); y1 = rand(130, H - 130 - len * 0.6); y2 = y1 + len * 0.6; }
        g.hazards.push({ id: g.uid++, kind: "blade", x: x1, y: y1, x1, y1, x2, y2, rr: 20, state: "active", t: 0, warn: 0, active: 1e9, u: rng(), dir: 1, speed: 120 + n * 12 });
      }
      hz.length = 0;
      // Bonbons de départ : des morceaux de puzzle
      for (let i = 0; i < 5; i++) addPiece();
    }

    function startRoom(n) {
      g.room = n;
      buildRoom(n);
      g.timeMax = Math.max(40, 78 - 6 * (n - 1));
      g.time = g.timeMax; g.lastTick = Math.ceil(g.time); g.hurried = false;
      g.calm = n === 1 ? 5 : 3.5;
      g.nextEvt = rand(22, 34);
      const np = players.length;
      players.forEach((p, i) => {
        const s = spawnPoint(i, np);
        p.x = s.x; p.y = s.y; p.vx = p.vy = p.kx = p.ky = 0; p.hasKey = false; p.onPlate = false;
        if (!p.alive && p.connected) { p.alive = true; p.lives = 1; p.hit = 2; p.reviveT = 0; ev("revive", { p, x: p.x, y: p.y, respawn: true }); }
        p.hit = Math.max(p.hit, 1.5);
      });
      const want = n >= 2 ? 1 + (n >= 5 ? 1 : 0) + (n >= 8 ? 1 : 0) : 0;
      for (let i = 0; i < want; i++) addBilly();
      ev("room", { n, theme: g.theme, time: g.timeMax });
      say(ROOM_LINES[Math.min(n - 1, ROOM_LINES.length - 1)], 0.4);
      if (want) say(TAUNTS.billy, 7);
      if (g.cage) say(TAUNTS.cage, 6);
    }

    // --- Entités ---
    function edgePoint(minDist) {
      const t = targets();
      let best = null;
      for (let i = 0; i < 24; i++) {
        const side = Math.floor(rng() * 3);
        const pt = side === 0 ? { x: rand(40, W - 40), y: -30 } : side === 1 ? { x: -30, y: rand(120, H - 40) } : { x: W + 30, y: rand(120, H - 40) };
        const d = t.length ? Math.min.apply(null, t.map((p) => Math.hypot(p.x - pt.x, p.y - pt.y))) : 999;
        if (!best || d > best.d) best = { pt, d };
        if (d > minDist) break;
      }
      return best.pt;
    }
    function addBilly() {
      const pt = edgePoint(320);
      g.enemies.push({ id: g.uid++, kind: "billy", x: pt.x, y: pt.y, r: 28, scale: 1, grow: 0, stun: 0, pause: 0, chomp: 0, age: 0, mouth: 0, face: 1, scared: false });
      ev("laugh", { x: pt.x, y: pt.y });
    }
    function addMask() {
      const pt = edgePoint(200);
      g.enemies.push({ id: g.uid++, kind: "mask", x: pt.x, y: pt.y, r: 12, age: 0, life: 15, ph: rng() * 6.28 });
    }
    function addRat() {
      const left = rng() < 0.5;
      g.enemies.push({ id: g.uid++, kind: "rat", x: left ? -20 : W + 20, y: rand(140, H - 60), r: 10, age: 0, life: 14, ang: 0, aim: 0, ph: rng() * 6.28, face: 1 });
    }
    function addPiece(x, y, kind) {
      if (kind == null) { const q = rng(); kind = q < 0.62 ? "small" : q < 0.92 ? "medium" : "big"; }
      if (x == null) {
        const circ = g.hazards.filter((h) => h.kind === "jaws" || h.kind === "gas");
        if (circ.length && rng() < 0.4) {
          const h = circ[Math.floor(rng() * circ.length)];
          const a = rng() * 6.28, d = h.rr + 28;
          x = clamp(h.x + Math.cos(a) * d, 30, W - 30); y = clamp(h.y + Math.sin(a) * d, 110, H - 30);
        } else { const s = freeSpot(14); x = s.x; y = s.y; }
      }
      const val = kind === "small" ? 10 : kind === "medium" ? 25 : 60;
      g.pieces.push({ id: g.uid++, kind, x, y, val, age: 0, life: kind === "big" ? 9 : 15, r: kind === "big" ? 12 : 9, rot: rng() * 6 });
    }
    function addPower(kind) {
      if (!kind) { const bag = ["speed", "life", "slow", "trap", "trap", "speed", "life"]; kind = bag[Math.floor(rng() * bag.length)]; }
      const s = freeSpot(16);
      g.powers.push({ id: g.uid++, kind, x: s.x, y: s.y, age: 0, life: 14 });
    }

    // --- Événements d'ambiance ---
    function startEvent() {
      const kind = rng() < 0.55 ? "blackout" : "strobe";
      const dur = kind === "blackout" ? 12 : 8;
      g.evt = { kind, t: dur, dur };
      ev("event", { kind, dur });
    }

    // --- Dégâts, mort, résurrection ---
    function hurt(p, src) {
      if (p.hit > 0 || !p.alive) return;
      const d = Math.hypot(p.x - src.x, p.y - src.y) || 1;
      const nx = (p.x - src.x) / d, ny = (p.y - src.y) / d;
      p.lives--; p.hit = 1.8; p.combo = 0; p.comboT = 0; p.mult = 1;
      if (src.kind === "billy") { p.kx = nx * 380; p.ky = ny * 380; src.chomp = 0.6; src.pause = 0.8; }
      else { p.kx = nx * 160; p.ky = ny * 160; }
      if (p.lives <= 0) kill(p, src.kind, src.x, src.y);
      else ev("hurt", { p, x: p.x, y: p.y, by: src.kind, ex: src.x, ey: src.y });
      if (src.kind === "mask" || src.kind === "rat") src.dead = true;
    }
    function kill(p, by, ex, ey) {
      p.lives = 0; p.alive = false; p.deaths++; p.reviveT = 0; p.dx = p.dy = 0; p.vx = p.vy = 0; p.killedBy = by;
      p.speedT = 0; p.pw = null;
      if (p.hasKey) { p.hasKey = false; const kk = g.keys.find((q) => q.carrier === p.slot && q.state === "carried"); if (kk) { kk.carrier = null; kk.state = "free"; kk.x = p.x; kk.y = p.y; ev("keydrop", { x: p.x, y: p.y }); } }
      ev("death", { p, x: p.x, y: p.y, by, ex: ex == null ? p.x : ex, ey: ey == null ? p.y : ey });
      if (!g.over) say(TAUNTS.death, 1.2);
    }

    function givePower(p, w) {
      const k = w.kind;
      if (k === "speed") { p.speedT = POWER_DUR.speed; p.pw = { k, t: POWER_DUR.speed, m: POWER_DUR.speed }; }
      else if (k === "slow") { g.slowT = POWER_DUR.slow; p.pw = { k, t: POWER_DUR.slow, m: POWER_DUR.slow }; }
      else if (k === "life") { p.lives = Math.min(5, p.lives + 1); p.pw = { k, t: 2, m: 2 }; }
      else if (k === "trap") { p.traps = Math.min(3, p.traps + 1); p.pw = { k, t: 3, m: 3 }; }
      ev("power", { p, kind: k, x: w.x, y: w.y });
    }

    // --- Pièges ---
    function hazardHits(h, p, margin) {
      const pr = 12 + (margin || 0);
      if (h.kind === "jaws" || h.kind === "gas" || h.kind === "blade") return Math.hypot(p.x - h.x, p.y - h.y) < h.rr + pr - (h.kind === "gas" ? 8 : 2);
      if (h.kind === "laser") return dseg(p.x, p.y, h.x1, h.y1, h.x2, h.y2) < LASER_W / 2 + pr - 3;
      if (h.kind === "elec") return Math.abs(p.x - h.x) < h.w / 2 + pr - 6 && Math.abs(p.y - h.y) < h.h / 2 + pr - 6;
      return false;
    }
    function hazardTouchesEnemy(h, e) {
      if (h.kind === "laser") return dseg(e.x, e.y, h.x1, h.y1, h.x2, h.y2) < LASER_W / 2 + e.r;
      if (h.kind === "elec") return Math.abs(e.x - h.x) < h.w / 2 + e.r && Math.abs(e.y - h.y) < h.h / 2 + e.r;
      return Math.hypot(e.x - h.x, e.y - h.y) < h.rr + e.r * 0.6;
    }

    function updateHazards(dt) {
      const tl = targets();
      g.hazards.forEach((h) => {
        if (h.kind === "blade") {
          const len = Math.hypot(h.x2 - h.x1, h.y2 - h.y1) || 1;
          h.u += (h.dir * h.speed * dt) / len;
          if (h.u > 1) { h.u = 1; h.dir = -1; } else if (h.u < 0) { h.u = 0; h.dir = 1; }
          h.x = h.x1 + (h.x2 - h.x1) * h.u; h.y = h.y1 + (h.y2 - h.y1) * h.u;
          h.spin = (h.spin || 0) + dt * 18;
        } else {
          h.t -= dt;
          if (h.state === "idle" && h.t <= 0) { h.state = "warn"; h.t = h.warn; h.armedHit = false; ev("warn", { h }); }
          else if (h.state === "warn" && h.t <= 0) {
            h.state = "active"; h.t = h.active; h.gasT = 0;
            ev("fire", { h });
            // Tir manqué de peu : bonus de sang-froid
            if (h.kind !== "gas") tl.forEach((p) => {
              if (!hazardHits(h, p, 0) && hazardHits(h, p, 30)) {
                const pts = 25 * p.mult; p.score += pts; ev("near", { p, pts, x: p.x, y: p.y });
              }
            });
          } else if (h.state === "active" && h.t <= 0) { h.state = h.kind === "jaws" ? "closed" : "idle"; h.t = h.kind === "jaws" ? 0.7 : rand(2.4, 4.5); if (h.state === "closed") h.closedFor = 0.7; }
          else if (h.state === "closed" && h.t <= 0) { h.state = "idle"; h.t = rand(2.2, 4.2); }
        }
        const live = h.state === "active";
        if (live) {
          tl.forEach((p) => { if (p.alive && hazardHits(h, p)) hurt(p, { kind: h.kind, x: h.x, y: h.y }); });
          g.enemies.forEach((e) => {
            if (e.kind === "billy" && hazardTouchesEnemy(h, e) && e.stun < 0.5 && h.kind !== "gas") { e.stun = 3; ev("snap", { x: e.x, y: e.y, kind: "billy", via: h.kind }); }
          });
        }
      });
    }

    // --- Mise à jour des joueurs ---
    function updatePlayers(dt) {
      players.forEach((p) => {
        p.reviving = false; p.onPlate = false;
        if (!p.alive) return;
        if (p.hit > 0) p.hit -= dt;
        if (p.speedT > 0) p.speedT -= dt;
        if (p.pw) { p.pw.t -= dt; if (p.pw.t <= 0) p.pw = null; }
        if (p.comboT > 0) { p.comboT -= dt; if (p.comboT <= 0) { p.combo = 0; p.mult = 1; } }
        if (!p.connected) { p.vx = p.vy = 0; return; }
        let ix = p.dx, iy = p.dy;
        if (g.t - p.lastInput > 1.5) { ix = 0; iy = 0; }
        const len = Math.hypot(ix, iy);
        if (len > 1) { ix /= len; iy /= len; }
        const sp = (225 * (p.speedT > 0 ? 1.5 : 1)) * (p.hasKey ? 0.92 : 1);
        const k = Math.min(1, dt * 14);
        p.vx += (ix * sp - p.vx) * k; p.vy += (iy * sp - p.vy) * k;
        p.x += (p.vx + p.kx) * dt; p.y += (p.vy + p.ky) * dt;
        const decay = Math.exp(-dt * 6); p.kx *= decay; p.ky *= decay;
        p.x = clamp(p.x, 18, W - 18); p.y = clamp(p.y, 24, H - 18);
        g.obstacles.forEach((o) => {
          const d = Math.hypot(p.x - o.x, p.y - o.y) || 0.01, m = o.r + 13;
          if (d < m) { p.x = o.x + ((p.x - o.x) / d) * m; p.y = o.y + ((p.y - o.y) / d) * m; }
        });

        // Morceaux de puzzle (score, combo)
        for (let i = g.pieces.length - 1; i >= 0; i--) {
          const c = g.pieces[i];
          if (Math.hypot(c.x - p.x, c.y - p.y) < 14 + c.r + 6) {
            g.pieces.splice(i, 1);
            p.pieces++; p.combo++; p.comboT = COMBO_WINDOW;
            const nm = Math.min(5, 1 + Math.floor(p.combo / 3));
            const up = nm > p.mult; p.mult = nm;
            const pts = c.val * p.mult; p.score += pts;
            ev("piece", { p, pts, kind: c.kind, x: c.x, y: c.y, combo: p.combo, mult: p.mult });
            if (up) ev("combo", { p, mult: p.mult, x: p.x, y: p.y });
          }
        }
        for (let i = g.powers.length - 1; i >= 0; i--) {
          const w = g.powers[i];
          if (Math.hypot(w.x - p.x, w.y - p.y) < 14 + 16) { g.powers.splice(i, 1); givePower(p, w); }
        }
        // Clés libres
        if (!p.hasKey) {
          const key = g.keys.find((q) => q.state === "free" && Math.hypot(q.x - p.x, q.y - p.y) < 30);
          if (key) {
            key.state = "carried"; key.carrier = p.slot; p.hasKey = true; p.score += 300;
            ev("keypick", { p, x: key.x, y: key.y });
            say(TAUNTS.key, 0.6);
          }
        }
        // Cage : sacrifice
        const cg = g.cage;
        if (cg && !cg.open && Math.hypot(cg.x - p.x, cg.y - p.y) < cg.r + 14 && p.hit <= 0) {
          if (p.lives >= 2) {
            p.lives--; p.hit = 1.8; p.score += 150; cg.open = true; g.keys[0].state = "free"; g.keys[0].x = cg.x; g.keys[0].y = cg.y;
            p.kx = (p.x - cg.x) * 6; p.ky = (p.y - cg.y) * 6;
            ev("sacrifice", { p, x: p.x, y: p.y });
            ev("cageopen", { x: cg.x, y: cg.y, by: "blood" });
          } else if (!cg.denied || g.t - cg.denied > 1) { cg.denied = g.t; ev("denied", { p, x: cg.x, y: cg.y }); }
        }
        // Plaques
        if (cg && !cg.open) cg.plates.forEach((pl) => { if (Math.hypot(pl.x - p.x, pl.y - p.y) < pl.r) { pl.on = true; p.onPlate = true; } });
      });

      // Cage : ouverture en coopération
      const cg = g.cage;
      if (cg && !cg.open) {
        const need = Math.min(2, Math.max(1, targets().length));
        const pressed = cg.plates.filter((pl) => targets().some((p) => Math.hypot(pl.x - p.x, pl.y - p.y) < pl.r)).length;
        cg.need = need;
        if (pressed >= need) cg.prog += dt / PLATE_TIME; else cg.prog = Math.max(0, cg.prog - dt * 0.8);
        cg.pressed = pressed;
        if (cg.prog >= 1) {
          cg.open = true; g.keys[0].state = "free"; g.keys[0].x = cg.x; g.keys[0].y = cg.y;
          targets().forEach((p) => { p.score += 200; });
          ev("cageopen", { x: cg.x, y: cg.y, by: "coop" });
        }
      }
      // Clés portées
      g.keys.forEach((k) => {
        if (k.state !== "carried") return;
        const c = players.find((p) => p.slot === k.carrier);
        if (c && c.alive) { k.x = c.x; k.y = c.y; if (inDoor(c.x, c.y, 0)) deliver(c, k); }
        else { k.state = "free"; k.carrier = null; }
      });
      // Résurrection
      const helpers = targets();
      players.forEach((d) => {
        if (d.alive) return;
        const near = helpers.filter((h) => Math.hypot(h.x - d.x, h.y - d.y) < 55);
        if (near.length) {
          near.forEach((h) => { h.reviving = true; });
          d.reviveT += dt * (near.length > 1 ? 1.6 : 1);
          if (d.reviveT >= REVIVE_TIME) {
            d.alive = true; d.lives = 1; d.hit = 2.5; d.reviveT = 0; d.vx = d.vy = d.kx = d.ky = 0;
            near.forEach((h) => { h.helped++; h.score += 200; });
            ev("revive", { p: d, x: d.x, y: d.y });
            say(TAUNTS.revive, 0.8);
          }
        } else d.reviveT = Math.max(0, d.reviveT - dt * 0.7);
      });
    }

    function deliver(c, k) {
      k.state = "used"; c.hasKey = false; c.score += 300; g.keyDone++;
      if (g.keyDone >= g.keyNeed) { g.doorOpen = true; ev("unlock", { p: c, left: 0 }); }
      else ev("keyin", { p: c, left: g.keyNeed - g.keyDone });
    }

    // --- Ennemis ---
    function updateEnemies(dt) {
      const tl = targets();
      const slow = g.slowT > 0 ? 0.4 : 1;
      const calm = g.calm > 0 ? 0.3 : 1;
      g.enemies.forEach((e) => {
        e.age += dt;
        if (e.dead) return;
        if (e.kind !== "billy" && e.age > e.life) { e.dead = true; e.expired = true; return; }
        const tgt = nearest(tl, e.x, e.y);
        if (e.kind === "billy") {
          e.grow = Math.min(0.5, e.grow + dt * 0.006);
          e.scale = Math.min(1.6, 0.95 + g.room * 0.05 + e.grow);
          e.r = 26 * e.scale;
          if (e.stun > 0) e.stun -= dt;
          if (e.pause > 0) e.pause -= dt;
          if (e.chomp > 0) e.chomp -= dt;
          e.mouth = tgt && Math.hypot(tgt.x - e.x, tgt.y - e.y) < 130 ? Math.min(1, e.mouth + dt * 5) : Math.max(0, e.mouth - dt * 3);
          if (e.chomp > 0) e.mouth = 1;
          if (!tgt || e.stun > 0 || e.pause > 0) return;
          const sp = Math.min(165, 52 + g.room * 10) * slow * calm;
          const d = Math.hypot(tgt.x - e.x, tgt.y - e.y) || 1;
          e.x += ((tgt.x - e.x) / d) * sp * dt; e.y += ((tgt.y - e.y) / d) * sp * dt;
          e.face = tgt.x < e.x ? -1 : 1;
          g.obstacles.forEach((o) => {
            const dd = Math.hypot(e.x - o.x, e.y - o.y) || 0.01, m = o.r + e.r * 0.7;
            if (dd < m) { e.x = o.x + ((e.x - o.x) / dd) * m; e.y = o.y + ((e.y - o.y) / dd) * m; }
          });
        } else if (e.kind === "mask") {
          if (!tgt) return;
          const sp = (110 + g.room * 7) * slow * calm;
          const d = Math.hypot(tgt.x - e.x, tgt.y - e.y) || 1;
          const px = -(tgt.y - e.y) / d, py = (tgt.x - e.x) / d;
          const wob = Math.sin(e.age * 3 + e.ph) * 70;
          e.x += (((tgt.x - e.x) / d) * sp + px * wob) * dt; e.y += (((tgt.y - e.y) / d) * sp + py * wob) * dt;
        } else if (e.kind === "rat") {
          if (!tgt) return;
          e.aim -= dt;
          if (e.aim <= 0) { e.aim = 1.1; e.ang = Math.atan2(tgt.y - e.y, tgt.x - e.x); }
          const sp = (150 + g.room * 5) * slow * calm;
          const lat = Math.sin(e.age * 9 + e.ph) * 150;
          const cx = Math.cos(e.ang), cy = Math.sin(e.ang);
          e.x += (cx * sp - cy * lat) * dt; e.y += (cy * sp + cx * lat) * dt;
          e.face = cx < 0 ? -1 : 1;
        }
      });
      // Contacts
      g.enemies.forEach((e) => {
        if (e.dead || (e.kind === "billy" && e.stun > 0)) return;
        tl.forEach((p) => {
          if (e.dead || !p.alive) return;
          const hr = e.kind === "billy" ? e.r * 0.85 : e.r;
          if (Math.hypot(e.x - p.x, e.y - p.y) < hr + 12) hurt(p, e);
        });
      });
      // Pièges à mâchoires posés par les joueurs
      for (let i = g.traps.length - 1; i >= 0; i--) {
        const tr = g.traps[i];
        tr.age += dt; tr.life -= dt;
        if (tr.life <= 0) { g.traps.splice(i, 1); continue; }
        if (tr.age < 0.8) continue;
        const hit = g.enemies.find((e) => !e.dead && Math.hypot(e.x - tr.x, e.y - tr.y) < tr.r + e.r * 0.7);
        if (hit) {
          const owner = players.find((p) => p.slot === tr.owner);
          if (hit.kind === "billy") { hit.stun = 4; if (owner) owner.score += 100; }
          else { hit.dead = true; hit.burned = true; if (owner) { owner.kills++; owner.score += 40; } }
          ev("snap", { x: tr.x, y: tr.y, kind: hit.kind, owner, via: "trap" });
          g.traps.splice(i, 1);
        }
      }
      g.enemies = g.enemies.filter((e) => !e.dead);
    }

    function spawner(dt) {
      if (g.calm > 0) return;
      const n = g.room;
      if (n >= 3 && (g.nextMask -= dt) <= 0) {
        g.nextMask = Math.max(2.5, 9 - n * 0.6) * rand(0.8, 1.3);
        if (g.enemies.filter((e) => e.kind === "mask").length < Math.min(5, 1 + n)) addMask();
      }
      if (n >= 2 && (g.nextRat -= dt) <= 0) {
        g.nextRat = Math.max(2.5, 9 - n * 0.7) * rand(0.8, 1.3);
        if (g.enemies.filter((e) => e.kind === "rat").length < Math.min(5, n)) addRat();
      }
      if ((g.nextPiece -= dt) <= 0) {
        g.nextPiece = rand(1, 2.2);
        if (g.pieces.length < 5 + players.length * 2) addPiece();
      }
      if ((g.nextPower -= dt) <= 0) { g.nextPower = rand(10, 16); if (g.powers.length < 2) addPower(); }
      if (n >= 2 && !g.evt && (g.nextEvt -= dt) <= 0) { g.nextEvt = rand(24, 38); startEvent(); }
    }

    // --- Boucle ---
    function step(dt) {
      dt = Math.min(Math.max(dt, 0), 0.05);
      if (g.over) return;
      g.t += dt; g.seq++;
      if (g.slowT > 0) g.slowT -= dt;
      if (g.evt) { g.evt.t -= dt; if (g.evt.t <= 0) { ev("eventend", { kind: g.evt.kind }); g.evt = null; } }
      if (g.calm > 0) g.calm -= dt;
      else {
        g.time -= dt;
        const c = Math.ceil(g.time);
        if (c !== g.lastTick) { g.lastTick = c; ev("tick", { left: c }); }
        if (!g.hurried && g.time < 15) { g.hurried = true; say(TAUNTS.hurry, 0); }
        if (g.time <= 0) { g.time = 0; timeout(); }
      }
      updatePlayers(dt);
      if (g.calm <= 0) updateHazards(dt);
      updateEnemies(dt);
      spawner(dt);
      g.pieces.forEach((c) => { c.age += dt; });
      g.pieces = g.pieces.filter((c) => c.age < c.life);
      g.powers.forEach((w) => { w.age += dt; });
      g.powers = g.powers.filter((w) => w.age < w.life);

      // Salle réussie : porte ouverte et tous les survivants dedans
      if (!g.over && g.doorOpen) {
        const tl = targets();
        if (tl.length && tl.every((p) => inDoor(p.x, p.y, 4))) {
          const bonus = Math.round(g.time) * 5 + 500 * g.room;
          tl.forEach((p) => { p.score += bonus; });
          g.cleared++;
          ev("roomclear", { n: g.room, bonus });
          say(TAUNTS.clear, 0.3);
          startRoom(g.room + 1);
          return;
        }
      }
      if (!g.over && !targets().length) finish();
    }

    function timeout() {
      ev("timeout", {});
      targets().forEach((p) => { p.lives = 0; kill(p, "timer", p.x, p.y); });
    }
    function finish() {
      g.over = true;
      ev("over", { result: result() });
    }
    function result() {
      return players.slice().sort((a, b) => b.score - a.score).map((p) => ({ slot: p.slot, name: p.name, color: p.color, score: p.score, pieces: p.pieces, kills: p.kills, helped: p.helped }));
    }

    function action(p, kind) {
      if (g.over || !p.alive || !p.connected) return;
      if (kind === "trap" && p.traps > 0) {
        p.traps--;
        g.traps.push({ id: g.uid++, x: p.x, y: p.y, r: 20, age: 0, life: 30, owner: p.slot });
        ev("trap", { p, x: p.x, y: p.y });
      }
    }

    function snapshot(p) {
      return {
        lives: p.lives, score: p.score, alive: p.alive, room: g.room, combo: p.combo, mult: p.mult,
        pw: p.pw ? { k: p.pw.k, f: Math.max(0, p.pw.t / p.pw.m) } : null, traps: p.traps,
        rev: p.alive ? 0 : p.reviveT / REVIVE_TIME, helping: p.reviving ? 1 : 0, key: p.hasKey ? 1 : 0,
        keys: g.keyNeed - g.keyDone, time: Math.max(0, Math.ceil(g.time)), plate: p.onPlate ? 1 : 0,
      };
    }

    players.forEach((p) => {
      Object.assign(p, {
        vx: 0, vy: 0, kx: 0, ky: 0, dx: 0, dy: 0, lives: 3, score: 0, pieces: 0, kills: 0,
        alive: true, hit: 0, speedT: 0, pw: null, traps: 0, combo: 0, comboT: 0, mult: 1,
        reviveT: 0, reviving: false, deaths: 0, helped: 0, hasKey: false, lastInput: 0, wantReplay: false, killedBy: "",
      });
    });
    startRoom(1);

    Object.assign(g, { step, action, snapshot, result, addPiece, addPower, startEvent, startRoom, targets, hurt, inDoor });
    return g;
  }

  const api = { W, H, COLORS, REVIVE_TIME, PLATE_TIME, COMBO_WINDOW, DOOR, POWER_DUR, GAS_R, JAW_R, ELEC_W, ELEC_H, LASER_W, newPlayer, createGame };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Hunt = api;
})(typeof window !== "undefined" ? window : globalThis);
