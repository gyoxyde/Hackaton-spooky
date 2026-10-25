// Les monstres du Cimetière. Chacun renvoie la même interface, utilisée par game.js :
//   root       : le groupe Three.js à placer dans la scène (le monstre regarde vers +z)
//   center     : hauteur visée par la lampe pour savoir s'il est éclairé
//   face       : position du visage par rapport à root (pour le screamer)
//   reset()    : remet le monstre à zéro entre deux parties
//   update(dt, t, lit, dist) -> { pace, step, crack } : animation ; pace multiplie sa vitesse,
//                step / crack signalent un pas / un craquement d'os (pour les sons)
//   scare(dt, t) : animation du screamer, le monstre collé au visage
//   voice      : ses sons (idle, step, crack, spotted, scream), joués via l'objet Sfx de game.js

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// --- Le fantôme (premier monstre, gardé de côté) ------------------------------
export function makeGhost(THREE) {
  const root = new THREE.Group();
  // pas de lueur propre : dans le noir il se fond dans la nuit, seule la lampe le révèle
  const sheet = new THREE.MeshStandardMaterial({ color: 0xdfe6ff, emissive: 0x6a7aa0, emissiveIntensity: 0, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
  const eyes = new THREE.MeshBasicMaterial({ color: 0xff1020 }); // s'allument quand il est tout près
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 24, 16), sheet); head.position.y = 1.75;
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.7, 24, 1, true), sheet); body.position.y = 1.05;
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), eyes), eyeR = eyeL.clone();
  eyeL.position.set(-0.16, 1.8, 0.4); eyeR.position.set(0.16, 1.8, 0.4);
  root.add(head, body, eyeL, eyeR);
  const setEyes = (k) => eyes.color.setRGB(k, 0.06 * k, 0.12 * k);

  return {
    root, center: 1.3, face: { y: 1.75, z: 0.4 },
    reset() {},
    update(dt, t, lit, dist) {
      sheet.emissiveIntensity += ((lit ? 1.8 : 0) - sheet.emissiveIntensity) * Math.min(1, dt * 8);
      setEyes(lit ? 1 : clamp(1.4 - dist / 8, 0, 1)); // dans le noir, les yeux n'apparaissent qu'à moins de 10 m
      if (lit) { root.position.x += rnd(-0.03, 0.03); root.position.z += rnd(-0.03, 0.03); } // il tremble
      root.position.y = Math.sin(t * 1.7) * 0.15;
      return { pace: 1, step: false, crack: false };
    },
    scare() { setEyes(1); sheet.emissiveIntensity = 1.8; },
    voice: {
      idleEvery: [4, 8],
      idle(S, p) {
        const d = S.at(p.x, p.y + 1.6, p.z);
        S.tone(rnd(260, 320), 1.8, "sine", 0.5, 150, 0, d); S.tone(rnd(330, 380), 1.5, "triangle", 0.2, 180, 0.15, d);
      },
      scream(S) {
        [600, 640, 910].forEach((f) => S.tone(f, 1.3, "sawtooth", 0.18, 180));
        S.noise(1.3, 0.7, 1200, { type: "highpass" });
      },
    },
  };
}

// --- Le Rôdeur : créature décharnée de près de 3 m ----------------------------
// Voûtée, côtes saillantes, bras interminables qui traînent au sol, tête cassée sur le côté.
// Elle avance par à-coups et sa tête part en spasmes ; prise dans la lampe, elle se fige et tremble.
export function makeStalker(THREE) {
  const skin = new THREE.MeshStandardMaterial({ color: 0xb9b0a4, roughness: 0.85 });
  const bone = new THREE.MeshStandardMaterial({ color: 0xd8cfbf, roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0c0505, roughness: 1 });
  const eyes = new THREE.MeshBasicMaterial({ color: 0xffffff });

  // segment de membre qui pend sous son articulation (on fait pivoter l'articulation)
  const seg = (parent, r1, r2, len, mat = skin, up = false) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, len, 7), mat);
    m.position.y = up ? len / 2 : -len / 2;
    parent.add(m);
    return m;
  };
  const joint = (parent, x, y, z) => { const j = new THREE.Group(); j.position.set(x, y, z); parent.add(j); return j; };

  const root = new THREE.Group();
  const body = joint(root, 0, 0, 0); // tout le corps : sert aux tremblements
  const hips = joint(body, 0, 1.45, 0);

  // jambes fines, genoux pliés
  const legs = [-1, 1].map((s) => {
    const hip = joint(hips, s * 0.15, 0, 0);
    seg(hip, 0.075, 0.05, 0.75);
    const knee = joint(hip, 0, -0.75, 0);
    seg(knee, 0.05, 0.03, 0.75);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.26), skin);
    foot.position.set(0, -0.77, 0.08); knee.add(foot);
    return { hip, knee };
  });

  // colonne penchée en avant, cage thoracique apparente
  const spine = joint(hips, 0, 0, 0);
  spine.rotation.x = 0.55;
  const torso = seg(spine, 0.12, 0.16, 0.9, skin, true);
  torso.scale.z = 0.7;
  for (let i = 0; i < 5; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.17 - i * 0.006, 0.016, 4, 12, Math.PI), bone);
    rib.rotation.x = Math.PI / 2; // l'arc passe par l'avant (+z)
    rib.scale.set(1, 0.8, 1);
    rib.position.y = 0.42 + i * 0.09;
    spine.add(rib);
  }
  const vertebrae = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 6), bone);
  vertebrae.position.set(0, 0.45, -0.1); spine.add(vertebrae);
  const chest = joint(spine, 0, 0.9, 0);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.62, 6), bone);
  collar.rotation.z = Math.PI / 2; chest.add(collar);

  // bras interminables, mains griffues qui traînent par terre
  const arms = [-1, 1].map((s) => {
    const shoulder = joint(chest, s * 0.27, 0, 0);
    seg(shoulder, 0.045, 0.035, 0.85);
    const elbow = joint(shoulder, 0, -0.85, 0);
    seg(elbow, 0.035, 0.022, 0.85);
    const hand = joint(elbow, 0, -0.85, 0);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.035), skin); palm.position.y = -0.05; hand.add(palm);
    for (let f = 0; f < 4; f++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.42, 5), bone);
      claw.rotation.x = Math.PI; // pointe vers le bas
      claw.position.set((f - 1.5) * 0.03, -0.31, 0);
      claw.rotation.z = (f - 1.5) * 0.12;
      hand.add(claw);
    }
    return { shoulder, elbow, s };
  });

  // cou étiré, crâne allongé, orbites vides et bouche béante
  const neck = joint(chest, 0, 0.04, 0.02);
  neck.rotation.z = 0.25; // cou tordu
  seg(neck, 0.05, 0.035, 0.45, skin, true);
  const head = joint(neck, 0, 0.45, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 14), skin);
  skull.scale.set(0.95, 1.5, 1); skull.position.y = 0.2; head.add(skull);
  const pupils = [];
  [-1, 1].forEach((s) => {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), dark);
    socket.scale.set(0.9, 1.15, 0.5); socket.position.set(s * 0.08, 0.3, 0.17); head.add(socket);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), eyes);
    pupil.position.set(s * 0.08, 0.29, 0.2); head.add(pupil); pupils.push(pupil);
  });
  // bouche béante qui descend jusqu'au menton, rangées de dents pointues
  const mouth = new THREE.Group(); mouth.position.set(0, 0.04, 0.17); head.add(mouth);
  const hole = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), dark);
  hole.scale.set(0.8, 1.9, 0.4); mouth.add(hole);
  for (let i = 0; i < 9; i++) {
    const a = (i / 8 - 0.5) * 1.7;
    [1, -1].forEach((v) => {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.075, 4), bone);
      tooth.position.set(Math.sin(a) * 0.072, v * (0.165 - Math.abs(a) * 0.045), 0.03);
      tooth.rotation.z = v > 0 ? Math.PI : 0; // dents du haut vers le bas, du bas vers le haut
      mouth.add(tooth);
    });
  }

  // --- animation ---
  let phase = 0, twitchT = 0, shiver = 0, lastSin = 0;
  const headRest = { x: -0.55, y: 0, z: 0.55 }; // tête relevée vers l'avant et cassée sur le côté
  head.rotation.set(headRest.x, headRest.y, headRest.z);
  root.updateMatrixWorld(true);
  const fp = head.localToWorld(new THREE.Vector3(0, 0.2, 0.2)); // visage, pour le screamer
  const setEyes = (k) => eyes.color.setRGB(k, 0.85 * k, 0.7 * k);

  function pose(open) {
    mouth.scale.y = open;
  }

  return {
    root, center: 1.9, face: { y: fp.y, z: fp.z },
    reset() { phase = 0; twitchT = 1; head.rotation.set(headRest.x, headRest.y, headRest.z); pose(1); },
    update(dt, t, lit, dist) {
      // démarche saccadée : il titube, accélère, ralentit (moyenne = 1)
      const pace = 0.4 + 1.2 * (0.5 + 0.5 * Math.sin(t * 2.6));
      if (!lit) phase += dt * 4.2 * pace;
      const sw = Math.sin(phase);
      legs.forEach((l, i) => {
        const w = i ? -sw : sw;
        l.hip.rotation.x = -0.35 + w * 0.45;
        l.knee.rotation.x = 0.7 + Math.max(0, -w) * 0.7;
      });
      hips.position.y = 1.45 - Math.abs(sw) * 0.06;
      spine.rotation.z = sw * 0.08;
      arms.forEach((a) => {
        a.shoulder.rotation.x = -0.85 + (a.s > 0 ? sw : -sw) * 0.18;
        a.shoulder.rotation.z = a.s * (0.03 + Math.sin(t * 1.3 + a.s) * 0.04);
        a.elbow.rotation.x = -0.6 + Math.sin(t * 2 + a.s) * 0.12;
      });
      const step = Math.sign(sw) !== Math.sign(lastSin) && !lit;
      lastSin = sw;

      // spasmes de la tête : elle part brusquement dans un angle impossible, puis reste figée
      let crack = false;
      twitchT -= dt;
      if (twitchT <= 0) {
        twitchT = lit ? rnd(0.12, 0.5) : rnd(0.8, 2.6);
        head.rotation.set(headRest.x + rnd(-0.4, 0.35), rnd(-0.7, 0.7), rnd(-1.1, 1.1));
        crack = true;
      } else {
        head.rotation.x += (headRest.x - head.rotation.x) * dt * 0.6;
      }

      // dans la lampe : il frissonne violemment, bouche grande ouverte
      shiver += ((lit ? 1 : 0) - shiver) * Math.min(1, dt * 6);
      body.position.set(rnd(-1, 1) * 0.025 * shiver, 0, rnd(-1, 1) * 0.025 * shiver);
      pose(1 + shiver * 0.6);
      setEyes(lit ? 1 : clamp(1.4 - dist / 8, 0, 1));
      root.position.y = 0;
      return { pace, step, crack };
    },
    scare(dt, t) {
      setEyes(1);
      pose(1.9 + Math.sin(t * 40) * 0.2); // la mâchoire se décroche
      head.rotation.set(headRest.x + 0.35 + rnd(-0.15, 0.15), rnd(-0.2, 0.2), rnd(-0.5, 0.5));
      arms.forEach((a) => { a.shoulder.rotation.x = -2.1; a.shoulder.rotation.z = -a.s * 0.25; a.elbow.rotation.x = -0.4; });
      body.position.set(rnd(-0.02, 0.02), 0, rnd(-0.02, 0.02));
    },
    voice: {
      idleEvery: [2.4, 3.4],
      // respiration rauque : inspiration sifflante, expiration qui gronde au fond de la gorge
      idle(S, p) {
        const d = S.at(p.x, p.y + 2.3, p.z);
        S.noise(0.9, 0.3, 900, { q: 2, attack: 0.6, slideTo: 1700, dest: d });
        S.noise(1.2, 0.45, 520, { q: 1.4, at: 1, attack: 0.08, slideTo: 220, dest: d });
        S.tone(rnd(52, 64), 1.2, "sawtooth", 0.4, 42, 1, S.filter("lowpass", 260, d));
      },
      // pas lourd + griffes qui raclent la terre
      step(S, p) {
        const d = S.at(p.x, p.y, p.z);
        S.noise(0.2, 0.55, 130, { type: "lowpass", dest: d });
        S.noise(0.4, 0.12, 1900, { q: 0.8, attack: 0.08, at: 0.05, slideTo: 1200, dest: d });
      },
      // craquements d'os quand la tête part en spasme
      crack(S, p) {
        const d = S.at(p.x, p.y + 2.4, p.z);
        const n = 3 + Math.floor(Math.random() * 4);
        let at = 0;
        for (let i = 0; i < n; i++) { S.noise(0.03, 0.9, rnd(1800, 3800), { type: "highpass", at, attack: 0.002, dest: d }); at += rnd(0.025, 0.07); }
        S.noise(0.08, 0.5, 400, { q: 3, attack: 0.003, dest: d });
      },
      // cri strident quand la lampe le surprend
      spotted(S, p) {
        const d = S.at(p.x, p.y + 2.4, p.z), sh = S.shaper(4, d);
        [1, 1.013, 1.49].forEach((m) => S.tone(360 * m, 1, "sawtooth", 0.13, 1150 * m, 0, sh));
        S.noise(0.9, 0.35, 3200, { q: 3, attack: 0.02, slideTo: 5200, dest: d });
      },
      // screamer : hurlement distordu, grondement grave, os qui craquent
      scream(S) {
        const sh = S.shaper(7);
        for (let i = 0; i < 5; i++) S.tone(rnd(280, 950), 1.7, "sawtooth", 0.09, rnd(110, 190), 0, sh);
        S.tone(46, 1.7, "square", 0.3, 28, 0, S.filter("lowpass", 180));
        S.noise(1.6, 0.8, 2600, { q: 0.7, attack: 0.01, slideTo: 500 });
        for (let i = 0; i < 8; i++) S.noise(0.03, 0.8, rnd(2000, 4000), { type: "highpass", at: 0.1 + i * rnd(0.04, 0.12), attack: 0.002 });
      },
    },
  };
}
