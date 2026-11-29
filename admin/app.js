/* Aviator backoffice · auth, role-based navigation, hash router with lazy-loaded views. */
import { sb, configured, state, esc, $, ROLE, toast, errMsg, unlockAudio, storeName } from "./lib.js";

const NAV = [
  { id: "home", label: "Hoy", ico: "🛫", roles: ["owner", "admin", "manager"] },
  { id: "orders", label: "Pedidos", ico: "🧾", roles: ["owner", "admin", "manager", "cashier", "kitchen", "rider"] },
  { id: "neworder", label: "Nuevo pedido", ico: "➕", roles: ["owner", "admin", "manager", "cashier"] },
  { id: "customers", label: "Clientes", ico: "👥", roles: ["owner", "admin", "manager", "cashier"] },
  { id: "stores", label: "Sucursales", ico: "🏬", roles: ["owner", "admin", "manager"] },
  { id: "availability", label: "Agotados (86)", ico: "⛔", roles: ["owner", "admin", "manager", "cashier", "kitchen"] },
  { id: "menu", label: "Carta", ico: "🍔", roles: ["owner", "admin"] },
  { id: "reports", label: "Reportes", ico: "📊", roles: ["owner", "admin", "manager", "cashier"] },
  { id: "team", label: "Equipo", ico: "🧑‍✈️", roles: ["owner", "admin"] },
  { id: "audit", label: "Auditoría", ico: "🔎", roles: ["owner", "admin"] },
  { id: "account", label: "Mi cuenta", ico: "⚙️", roles: ["owner", "admin", "manager", "cashier", "kitchen", "rider"] },
];
let cleanup = null;
const allowed = () => NAV.filter((n) => n.roles.includes(state.me.role));

function showLogin(note) {
  $("#shell").hidden = true; $("#login").hidden = false;
  $("#loginNote").innerHTML = note ? `<div class="note">${note}</div>` : "";
}
if (!configured) {
  showLogin("El backend todavía no está conectado. Completá <b>supabaseUrl</b> y <b>supabaseKey</b> en <code>js/config.js</code> (ver README).");
  $("#lbtn").disabled = true;
} else {
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault(); $("#lerr").textContent = ""; $("#lbtn").disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: $("#lemail").value.trim(), password: $("#lpass").value });
    $("#lbtn").disabled = false;
    if (error) $("#lerr").textContent = errMsg(error);
  });
  sb.auth.onAuthStateChange((ev, session) => { if (ev === "SIGNED_IN" || ev === "INITIAL_SESSION") session ? boot(session) : showLogin(); if (ev === "SIGNED_OUT") showLogin(); });
}

let booted = false;
async function boot(session) {
  if (booted) return; booted = true;
  const { data: me, error } = await sb.from("staff").select("*").eq("user_id", session.user.id).maybeSingle();
  if (error || !me || !me.active) { booted = false; await sb.auth.signOut(); showLogin("Tu usuario no tiene acceso a la torre de control. Hablá con el dueño."); return; }
  state.me = me;
  const [st, mi, cr] = await Promise.all([
    sb.from("stores").select("*").order("sort"),
    sb.from("menu_items").select("*").order("sort"),
    sb.from("cancel_reasons").select("*").order("sort"),
  ]);
  state.stores = st.data || []; state.menu = mi.data || []; state.reasons = cr.data || [];
  state.storeFilter = me.store_id || null;
  $("#login").hidden = true; $("#shell").hidden = false;
  $("#me").innerHTML = `<b>${esc(me.full_name)}</b>${esc(ROLE[me.role])}${me.store_id ? ` · ${esc(storeName(me.store_id))}` : ""}<br><button class="btn btn--sm btn--ghost" id="logout" style="color:var(--cream);box-shadow:inset 0 0 0 1.5px rgba(246,240,218,.3);margin-top:8px">Cerrar sesión</button>`;
  $("#logout").onclick = async () => { booted = false; await sb.auth.signOut(); location.hash = ""; };
  document.addEventListener("pointerdown", unlockAudio, { once: true });
  renderNav(); route();
}
function renderNav() {
  const cur = (location.hash.replace(/^#\/?/, "").split("/")[0]) || allowed()[0].id;
  $("#nav").innerHTML = allowed().map((n) => `<a href="#/${n.id}" ${n.id === cur ? 'aria-current="page"' : ""}><span class="ico" aria-hidden="true">${n.ico}</span>${esc(n.label)}${n.id === "orders" ? '<span class="nbadge" id="nbadge" hidden>0</span>' : ""}</a>`).join("");
}
export function setOrdersBadge(n) {
  const b = document.getElementById("nbadge"); if (b) { b.hidden = !n; b.textContent = n; }
  document.title = n ? `(${n}) Pedidos · Aviator` : "Torre de control · Aviator";
}
window.addEventListener("hashchange", () => state.me && route());
async function route() {
  const [name, arg] = location.hash.replace(/^#\/?/, "").split("/");
  const nav = allowed().find((n) => n.id === name) || allowed()[0];
  if (nav.id !== name) { location.hash = `#/${nav.id}`; return; }
  renderNav();
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  const old = $("#view"); const view = old.cloneNode(false); old.replaceWith(view); // fresh element: no stale listeners
  view.innerHTML = `<div class="loading">Cargando…</div>`;
  try {
    const mod = await import(`./views/${nav.id}.js`);
    cleanup = (await mod.default(view, { arg, setOrdersBadge })) || null;
    view.focus({ preventScroll: true });
  } catch (e) { console.error(e); view.innerHTML = `<div class="card"><h2>Ups</h2><p>${esc(errMsg(e))}</p></div>`; toast(errMsg(e), true); }
}
