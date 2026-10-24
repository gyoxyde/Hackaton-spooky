const room = new URLSearchParams(location.search).get("room");
const status = document.getElementById("status");
const stick = document.getElementById("stick");
const knob = document.getElementById("knob");

const peer = new Peer();
let conn;

peer.on("open", () => {
  conn = peer.connect("spookyhunt-" + room, { reliable: false });
  conn.on("open", () => (status.textContent = "Connecté ! En attente du lancement..."));
  conn.on("data", (m) => {
    if (m.type === "hello") { status.style.color = m.color; status.textContent = m.name + " — prêt !"; }
    if (m.type === "start") status.textContent = "Fuis la citrouille !";
    if (m.type === "hurt") { navigator.vibrate?.(300); status.textContent = "Aïe ! ❤ x" + m.lives; }
    if (m.type === "over") status.textContent = "Game over";
  });
  conn.on("close", () => (status.textContent = "Déconnecté"));
});
peer.on("error", () => (status.textContent = "Salle introuvable"));

function move(e) {
  e.preventDefault();
  const t = e.touches ? e.touches[0] : e;
  const r = stick.getBoundingClientRect();
  let x = (t.clientX - r.left - r.width / 2) / (r.width / 2);
  let y = (t.clientY - r.top - r.height / 2) / (r.height / 2);
  const len = Math.hypot(x, y);
  if (len > 1) { x /= len; y /= len; }
  knob.style.left = 75 + x * 75 + "px";
  knob.style.top = 75 + y * 75 + "px";
  conn?.open && conn.send({ type: "move", x, y });
}
function release() {
  knob.style.left = knob.style.top = "75px";
  conn?.open && conn.send({ type: "move", x: 0, y: 0 });
}
stick.addEventListener("touchstart", move);
stick.addEventListener("touchmove", move);
stick.addEventListener("touchend", release);
stick.addEventListener("mousedown", (e) => { move(e); window.onmousemove = move; window.onmouseup = () => { window.onmousemove = null; release(); }; });
