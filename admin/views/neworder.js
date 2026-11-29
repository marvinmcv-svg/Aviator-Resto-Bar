/* Fast manual entry (phone / walk-in / WhatsApp / delivery apps) → place_order (server-priced). */
import { sb, state, esc, $, $$, money, toast, errMsg, myStores, CHANNEL, PAYMENT, isAdmin } from "../lib.js";

export default async function (view) {
  const cart = {};
  const items = state.menu.filter((m) => m.active);
  view.innerHTML = `<div class="vhead"><h1>Nuevo pedido</h1></div>
  <div class="grid2" style="align-items:start">
    <div class="card">
      <div class="grid2"><label class="field"><span>Teléfono</span><input class="input" id="np" inputmode="tel" placeholder="7xxxxxxx"></label><label class="field"><span>Nombre</span><input class="input" id="nn"></label></div>
      <p class="muted" id="nfound" style="margin:-6px 0 10px;font-size:.85rem"></p>
      <div class="grid3"><label class="field"><span>Canal</span><select class="input" id="nch">${["phone", "walk_in", "whatsapp", "pedidosya", "yango"].map((c) => `<option value="${c}">${CHANNEL[c]}</option>`).join("")}</select></label>
        <label class="field"><span>Servicio</span><select class="input" id="nsv"><option value="pickup">Para recoger</option><option value="delivery">Delivery</option><option value="dine_in">En el local</option></select></label>
        <label class="field"><span>Sucursal</span><select class="input" id="nst">${myStores().map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></label></div>
      <div id="naddr" hidden><label class="field"><span>Dirección</span><input class="input" id="na"></label><label class="field"><span>Referencia</span><input class="input" id="nr"></label></div>
      <div class="grid3"><label class="field"><span>Para las (opcional)</span><input class="input" type="time" id="nt"></label>
        <label class="field"><span>Pago</span><select class="input" id="npm"><option value="">—</option>${Object.entries(PAYMENT).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
        <label class="field"><span>Nota</span><input class="input" id="nnote"></label></div>
      <div id="ncart" class="card" style="background:var(--cream);margin:6px 0 12px"></div>
      <button class="btn btn--primary btn--lg btn--block" id="ngo">Registrar pedido</button>
    </div>
    <div class="card"><input class="input" id="nq" placeholder="Buscar en la carta…" style="margin-bottom:8px"><div id="nlist" style="max-height:60vh;overflow:auto"></div></div>
  </div>`;
  const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  function list() { const q = norm($("#nq", view).value); $("#nlist", view).innerHTML = items.filter((i) => !q || norm(i.name + i.category).includes(q)).map((i) => `<button class="btn btn--block" style="justify-content:space-between;margin-bottom:6px;border-radius:12px" data-add="${esc(i.id)}"><span>${esc(i.name)}</span><b>${money(i.price)}</b></button>`).join(""); }
  function renderCart() {
    const ls = Object.entries(cart); const tot = ls.reduce((a, [id, q]) => a + items.find((i) => i.id === id).price * q, 0);
    $("#ncart", view).innerHTML = ls.length ? ls.map(([id, q]) => { const it = items.find((i) => i.id === id); return `<div style="display:flex;justify-content:space-between;align-items:center;padding:3px 0"><span>${esc(it.name)}</span><span><button class="btn btn--sm" data-dec="${id}">−</button> <b>${q}</b> <button class="btn btn--sm" data-add="${id}">+</button> ${money(it.price * q)}</span></div>`; }).join("") + `<div style="text-align:right;font-weight:800;margin-top:6px">Total estimado ${money(tot)}</div>` : `<span class="muted">Sumá productos desde la derecha →</span>`;
  }
  view.addEventListener("click", (e) => { const a = e.target.closest("[data-add]"); const d = e.target.closest("[data-dec]"); if (a) { cart[a.dataset.add] = (cart[a.dataset.add] || 0) + 1; renderCart(); } if (d) { if (!--cart[d.dataset.dec]) delete cart[d.dataset.dec]; renderCart(); } });
  $("#nq", view).oninput = list;
  $("#nsv", view).onchange = () => ($("#naddr", view).hidden = $("#nsv", view).value !== "delivery");
  $("#np", view).onchange = async () => {
    const d = $("#np", view).value.replace(/\D/g, "").replace(/^591/, ""); if (!/^[67]\d{7}$/.test(d)) return;
    const { data: c } = await sb.from("customers").select("id, name, orders_count, blocked, allergies").eq("phone", "+591" + d).maybeSingle();
    if (!c) { $("#nfound", view).textContent = "Cliente nuevo"; return; }
    $("#nn", view).value = c.name || ""; $("#nfound", view).innerHTML = `Cliente conocido · ${c.orders_count} pedidos${c.allergies ? ` · ⚠ Alergias: ${esc(c.allergies)}` : ""}${c.blocked ? " · ⛔ BLOQUEADO" : ""}`;
    const { data: ad } = await sb.from("customer_addresses").select("address, reference").eq("customer_id", c.id).order("last_used_at", { ascending: false }).limit(1);
    if (ad && ad[0]) { $("#na", view).value = ad[0].address; $("#nr", view).value = ad[0].reference || ""; }
  };
  $("#ngo", view).onclick = async () => {
    const btn = $("#ngo", view); btn.disabled = true;
    const payload = { client_ref: "staff-" + crypto.randomUUID(), channel: $("#nch", view).value, store: $("#nst", view).value, service: $("#nsv", view).value,
      customer_name: $("#nn", view).value.trim(), customer_phone: $("#np", view).value.trim() || null, address: $("#na", view).value.trim() || null, reference: $("#nr", view).value.trim() || null,
      scheduled_for: $("#nt", view).value || null, payment_method: $("#npm", view).value || null, notes: $("#nnote", view).value.trim() || null,
      items: Object.entries(cart).map(([id, qty]) => ({ id, qty })) };
    const { data, error } = await sb.rpc("place_order", { payload });
    btn.disabled = false;
    if (error) return toast(errMsg(error), true);
    toast(`Pedido ${data.code} (#${data.order_no}) registrado · ${money(data.total)}`);
    location.hash = "#/orders";
  };
  list(); renderCart();
}
