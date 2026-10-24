const COLORS = ["#4dabf7", "#69db7c", "#f783ac", "#ffd43b"];
const W = 960, H = 540;
const code = Math.random().toString(36).slice(2, 6).toUpperCase();
const peer = new Peer("spookyhunt-" + code);
const players = {}; // peerId -> {x,y,dx,dy,color,lives,score,name}
let running = false;

const padUrl = new URL("pad.html?room=" + code, location.href).href;
new QRCode(document.getElementById("qr"), { text: padUrl, width: 220, height: 220 });
document.getElementById("url").textContent = padUrl;

const $ = (id) => document.getElementById(id);
const list = () => Object.values(players);

function refreshLobby() {
  $("players").innerHTML = list().length
    ? list().map((p) => `<span style="color:${p.color}">● ${p.name}</span>`).join(" &nbsp; ")
    : "En attente de joueurs...";
  $("start").disabled = list().length === 0;
}

peer.on("connection", (conn) => {
  conn.on("open", () => {
    if (list().length >= 4 || running) return conn.close();
    const i = list().length;
    players[conn.peer] = { x: 100 + i * 200, y: H / 2, dx: 0, dy: 0, color: COLORS[i], lives: 3, score: 0, name: "Joueur " + (i + 1), conn };
    conn.send({ type: "hello", color: COLORS[i], name: players[conn.peer].name });
    refreshLobby();
  });
  conn.on("data", (m) => {
    const p = players[conn.peer];
    if (p && m.type === "move") { p.dx = m.x; p.dy = m.y; }
  });
  conn.on("close", () => { delete players[conn.peer]; if (!running) refreshLobby(); });
});

// --- Jeu ---
const cv = $("game"), g = cv.getContext("2d");
let candies = [], pumpkin, last, over;

$("start").onclick = () => {
  running = true; over = false;
  $("lobby").hidden = true; cv.hidden = false; $("hud").hidden = false;
  pumpkin = { x: W / 2, y: 40, speed: 70 };
  candies = [];
  last = performance.now();
  list().forEach((p) => p.conn.send({ type: "start" }));
  requestAnimationFrame(loop);
};

function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05); last = now;
  update(dt); draw();
  if (!over) requestAnimationFrame(loop);
}

function update(dt) {
  const alive = list().filter((p) => p.lives > 0);
  if (!alive.length) return endGame();

  alive.forEach((p) => {
    p.x = Math.max(15, Math.min(W - 15, p.x + p.dx * 260 * dt));
    p.y = Math.max(15, Math.min(H - 15, p.y + p.dy * 260 * dt));
    if (p.hit > 0) p.hit -= dt;
    candies = candies.filter((c) => {
      if (Math.hypot(c.x - p.x, c.y - p.y) < 25) { p.score++; return false; }
      return true;
    });
    if (!(p.hit > 0) && Math.hypot(pumpkin.x - p.x, pumpkin.y - p.y) < 45) {
      p.lives--; p.hit = 1.5;
      p.conn.send({ type: "hurt", lives: p.lives });
    }
  });

  // La citrouille poursuit le joueur le plus proche et accélère
  const t = alive.reduce((a, b) => Math.hypot(a.x - pumpkin.x, a.y - pumpkin.y) < Math.hypot(b.x - pumpkin.x, b.y - pumpkin.y) ? a : b);
  const d = Math.hypot(t.x - pumpkin.x, t.y - pumpkin.y) || 1;
  pumpkin.speed += dt * 3;
  pumpkin.x += ((t.x - pumpkin.x) / d) * pumpkin.speed * dt;
  pumpkin.y += ((t.y - pumpkin.y) / d) * pumpkin.speed * dt;

  if (Math.random() < dt * 1.2 && candies.length < 8) candies.push({ x: 30 + Math.random() * (W - 60), y: 30 + Math.random() * (H - 60) });
  $("hud").innerHTML = list().map((p) => `<span style="color:${p.color}">${p.name}: 🍬${p.score} ${"❤".repeat(Math.max(p.lives, 0))}</span>`).join(" &nbsp; ");
}

function draw() {
  g.fillStyle = "#0d0816"; g.fillRect(0, 0, W, H);
  g.font = "22px serif"; g.textAlign = "center"; g.textBaseline = "middle";
  candies.forEach((c) => g.fillText("🍬", c.x, c.y));
  list().forEach((p) => {
    if (p.lives <= 0) return;
    g.globalAlpha = p.hit > 0 && Math.floor(p.hit * 10) % 2 ? 0.3 : 1;
    g.fillStyle = p.color;
    g.beginPath(); g.arc(p.x, p.y, 15, 0, 7); g.fill();
    g.fillStyle = "#000"; g.fillRect(p.x - 8, p.y - 5, 5, 5); g.fillRect(p.x + 3, p.y - 5, 5, 5);
    g.globalAlpha = 1;
  });
  g.font = "70px serif"; g.fillText("🎃", pumpkin.x, pumpkin.y);
  g.font = "20px serif"; g.fillText("😈", pumpkin.x, pumpkin.y + 4);
}

function endGame() {
  over = true;
  const sorted = list().sort((a, b) => b.score - a.score);
  g.fillStyle = "rgba(0,0,0,.85)"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#b3001b"; g.font = "bold 54px Courier New";
  g.fillText("GAME OVER", W / 2, 150);
  g.font = "italic 24px Courier New";
  g.fillText("« Live or die, make your choice. »", W / 2, 205);
  g.fillStyle = "#fff"; g.font = "28px Courier New";
  sorted.forEach((p, i) => { g.fillStyle = p.color; g.fillText(`${i + 1}. ${p.name} — ${p.score} bonbons`, W / 2, 280 + i * 40); });
  g.fillStyle = "#888"; g.font = "18px Courier New";
  g.fillText("Rafraîchis la page pour rejouer", W / 2, H - 40);
  list().forEach((p) => p.conn.send({ type: "over" }));
}
