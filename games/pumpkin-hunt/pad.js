// Manette téléphone : joystick flottant, état en temps réel envoyé par l'ordinateur.
const $ = (id) => document.getElementById(id);
const room = new URLSearchParams(location.search).get("room");
let token;
try { token = sessionStorage.getItem("liveordie.token"); } catch (e) {}
if (!token) { token = Math.random().toString(36).slice(2) + Date.now().toString(36); try { sessionStorage.setItem("liveordie.token", token); } catch (e) {} }

let peer, conn, ph = "lobby", wasAlive = true, gone = false, retry = 0, tries = 0;
let ix = 0, iy = 0, sentAt = 0;
const vib = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
const show = (id, on) => { $(id).hidden = !on; };

function setMsg(html, withBtn) {
  $("msg").innerHTML = html + (withBtn ? '<button id="retryBtn">Réessayer</button>' : "");
  show("msg", true);
  if (withBtn) $("retryBtn").onclick = () => location.reload();
}

function connect() {
  if (!room) { setMsg("<h2>SALLE INTROUVABLE</h2><p class='small'>Scanne le QR code affiché sur l'écran.</p>"); return; }
  peer = new Peer(PEER_OPTS);
  peer.on("open", () => link());
  peer.on("error", (e) => {
    if (conn && conn.open) return;
    if (e && e.type === "peer-unavailable") setMsg("<h2>SALLE INTROUVABLE</h2><p class='small'>Vérifie que la partie est ouverte sur l'ordinateur, puis rescanne le QR code.</p>", true);
    else setMsg("<h2>ERREUR RÉSEAU</h2><p class='small'>" + ((e && e.type) || "inconnue") + "</p>", true);
  });
  peer.on("disconnected", () => { try { peer.reconnect(); } catch (e) {} });
}
function link() {
  if (conn) { try { conn.close(); } catch (e) {} }
  const c = conn = peer.connect("liveordie-" + room, { reliable: false });
  let opened = false;
  const giveUp = setTimeout(() => {
    if (opened || conn !== c) return;
    try { c.close(); } catch (e) {}
    if (++tries < 4) { setMsg("<h2>CONNEXION...</h2><p class='small'>Essai " + (tries + 1) + " sur 4</p>"); link(); }
    else setMsg("<h2>IMPOSSIBLE DE JOINDRE L'ORDINATEUR</h2><p class='small'>Désactive le VPN, mets le téléphone sur le même wifi que l'ordinateur (ou en 4G), puis réessaie.</p>", true);
  }, 8000);
  c.on("open", () => { opened = true; clearTimeout(giveUp); tries = 0; retry = 0; show("msg", false); c.send({ type: "join", token }); });
  c.on("data", onData);
  c.on("close", () => {
    if (gone || conn !== c || !opened) return;
    setMsg("<h2>DÉCONNECTÉ</h2><p class='small'>Reconnexion...</p>");
    if (retry++ < 15) setTimeout(() => { if (peer && !peer.destroyed && conn === c) link(); }, 2000);
    else setMsg("<h2>DÉCONNECTÉ</h2>", true);
  });
}

function setColor(c) { document.documentElement.style.setProperty("--pc", c); }
function hearts(n) {
  const max = Math.max(3, n); let s = "";
  for (let i = 0; i < max; i++) s += `<span class="${i < n ? "" : "lost"}">&#10084;</span>`;
  $("hearts").innerHTML = s;
}
const PW = { speed: "ADRÉNALINE", slow: "BILLY RALENTI", life: "SOIGNÉ", trap: "PIÈGE" };
const fmt = (s) => String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");

function onData(m) {
  if (!m || !m.type) return;
  if (m.type === "hello") { setColor(m.color); $("name").textContent = m.name; show("msg", false); }
  else if (m.type === "full") { gone = true; setMsg("<h2>SALLE PLEINE</h2><p class='small'>La partie est déjà lancée ou complète.</p>", true); }
  else if (m.type === "count") { if (m.n <= 3) { $("countN").textContent = m.n; const n = $("countN"); n.style.animation = "none"; void n.offsetWidth; n.style.animation = ""; vib(120); } show("count", true); }
  else if (m.type === "start") { show("count", false); show("over", false); show("dead", false); vib([40, 40, 200]); $("sub").textContent = ""; }
  else if (m.type === "lobby") { show("count", false); show("over", false); show("dead", false); }
  else if (m.type === "hurt") { vib([200, 60, 200]); const a = $("app"); a.classList.remove("hurt"); void a.offsetWidth; a.classList.add("hurt"); }
  else if (m.type === "dead") { vib([600, 100, 300, 80, 200]); $("deadBy").textContent = ({ jaws: "Les mâchoires se sont refermées.", gas: "Tu as respiré le gaz.", laser: "Tranché par le laser.", elec: "Électrocuté.", blade: "Déchiqueté par la lame.", billy: "Billy t'a attrapé.", timer: "Le temps est écoulé.", mask: "Le masque t'a eu.", rat: "Dévoré par les rats." }[m.by] || "Tu n'as pas survécu."); show("dead", true); }
  else if (m.type === "revive") { show("dead", false); vib([100, 50, 100, 50, 300]); }
  else if (m.type === "say") $("sub").textContent = m.fr || "";
  else if (m.type === "vib") vib(m.pat);
  else if (m.type === "gameover") { if (ph !== "over") { show("dead", false); } }
  else if (m.type === "st") onState(m);
}

function onState(s) {
  if (s.color) setColor(s.color);
  if (s.name) $("name").textContent = s.name;
  const prev = ph; ph = s.ph;
  if (ph === "lobby") { show("over", false); show("dead", false); show("count", false); $("sub").textContent = "En attente du lancement..."; $("clock").textContent = "--:--"; return; }
  if (ph === "over") {
    show("count", false); show("dead", false); show("over", true);
    $("quote").textContent = "« " + (s.quote || "Game over.") + " »";
    $("rank").textContent = s.rank ? `Classement : ${s.rank}/${s.total}` : "";
    $("finalScore").textContent = "Score : " + (s.score || 0);
    $("best").textContent = s.best ? (s.best.rec ? "NOUVEAU RECORD !" : "Record : " + s.best.score) : "";
    $("replay").disabled = !!s.ready; $("replay").textContent = s.ready ? "En attente des autres..." : "Rejouer";
    return;
  }
  show("over", false); show("count", false);
  hearts(s.lives || 0);
  $("score").textContent = s.score || 0;
  $("room").textContent = "SALLE " + (s.room || 1);
  $("clock").textContent = fmt(s.time || 0); $("clock").classList.toggle("low", (s.time || 99) <= 10);
  $("mult").hidden = !(s.mult > 1); $("mult").textContent = "x" + s.mult;
  $("key").hidden = !s.key;
  if (s.pw) { show("pwWrap", true); $("pwName").textContent = PW[s.pw.k] || ""; $("pwFill").style.width = Math.round(s.pw.f * 100) + "%"; } else show("pwWrap", false);
  const tb = $("trapBtn"); tb.hidden = !(s.traps > 0 && s.alive); $("trapN").textContent = s.traps || 0;
  if (!s.alive) { show("dead", true); $("revFill").style.width = Math.round((s.rev || 0) * 100) + "%"; }
  else if (!wasAlive) show("dead", false);
  wasAlive = !!s.alive;
}

// --- Joystick flottant (pointeur unique) ---
const zone = $("zone"), base = $("base"), knob = $("knob");
let pid = null, ox = 0, oy = 0;
const R = 70;
function sendMove(force) {
  const now = performance.now();
  if (!force && now - sentAt < 30) return;
  sentAt = now;
  try { conn && conn.open && conn.send({ type: "move", x: +ix.toFixed(2), y: +iy.toFixed(2) }); } catch (e) {}
}
function place(x, y) { base.style.left = x + "px"; base.style.top = y + "px"; }
function down(e) {
  if (pid !== null) return;
  e.preventDefault(); pid = e.pointerId; zone.setPointerCapture(pid);
  const r = zone.getBoundingClientRect(); ox = e.clientX - r.left; oy = e.clientY - r.top; place(ox, oy);
  zone.classList.add("active"); move(e);
}
function move(e) {
  if (e.pointerId !== pid) return;
  e.preventDefault();
  let dx = e.clientX - zone.getBoundingClientRect().left - ox, dy = e.clientY - zone.getBoundingClientRect().top - oy;
  const l = Math.hypot(dx, dy);
  if (l > R) { dx = dx / l * R; dy = dy / l * R; }
  knob.style.left = 48 + dx + "px"; knob.style.top = 48 + dy + "px";
  ix = dx / R; iy = dy / R;
  if (Math.hypot(ix, iy) < 0.12) { ix = 0; iy = 0; }
  sendMove(false);
}
function up(e) {
  if (e.pointerId !== pid) return;
  pid = null; ix = iy = 0; knob.style.left = knob.style.top = "48px"; zone.classList.remove("active");
  base.style.left = "50%"; base.style.top = "58%";
  sendMove(true);
}
zone.addEventListener("pointerdown", down);
zone.addEventListener("pointermove", move);
zone.addEventListener("pointerup", up);
zone.addEventListener("pointercancel", up);
// Renvoi régulier : un paquet perdu ne doit pas laisser le joueur coincé en mouvement
setInterval(() => sendMove(true), 120);

$("trapBtn").addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); vib(30); try { conn && conn.open && conn.send({ type: "act", a: "trap" }); } catch (err) {} });
$("replay").onclick = () => { try { conn && conn.open && conn.send({ type: "replay" }); } catch (e) {} vib(40); $("replay").disabled = true; $("replay").textContent = "En attente des autres..."; };
document.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener("contextmenu", (e) => e.preventDefault());
connect();
