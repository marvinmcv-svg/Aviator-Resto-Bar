/* Branches: hours, pause with auto-resume, delivery/pick-up toggles, prep minutes, fee, WhatsApp, address. */
import { sb, state, esc, $, $$, toast, errMsg, myStores, isAdmin } from "../lib.js";

export default async function (view) {
  async function load() {
    const { data } = await sb.from("stores").select("*").order("sort"); state.stores = data || state.stores;
    const list = myStores();
    view.innerHTML = `<div class="vhead"><h1>Sucursales</h1></div><div class="grid2">${list.map((s) => `<form class="card" data-id="${s.id}">
      <div class="dhead"><h2>${esc(s.name)}</h2>${s.is_paused ? `<span class="pill" style="background:#fff0cc">⏸ Pausada${s.paused_until ? ` hasta ${new Date(s.paused_until).toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/La_Paz" })}` : ""}</span>` : `<span class="pill" style="background:#dff5e5">Recibiendo pedidos</span>`}</div>
      <div class="actions" style="margin-bottom:12px">${s.is_paused ? `<button type="button" class="btn btn--primary" data-resume>▶ Reanudar pedidos</button>` : [15, 30, 60].map((m) => `<button type="button" class="btn" data-pause="${m}">⏸ ${m} min</button>`).join("") + `<button type="button" class="btn" data-pause="0">⏸ Hasta que reanude</button>`}</div>
      <label class="field"><span>Motivo de pausa</span><input class="input" name="pause_reason" value="${esc(s.pause_reason || "")}" placeholder="Ej: cocina saturada"></label>
      <div class="actions" style="margin-bottom:12px"><label class="switch"><input type="checkbox" name="accepts_pickup" ${s.accepts_pickup ? "checked" : ""}>Para recoger</label><label class="switch"><input type="checkbox" name="accepts_delivery" ${s.accepts_delivery ? "checked" : ""}>Delivery</label></div>
      <div class="grid2"><label class="field"><span>Abre</span><input class="input" type="time" name="open_time" value="${esc((s.open_time || "").slice(0, 5))}"></label><label class="field"><span>Cierra</span><input class="input" type="time" name="close_time" value="${esc((s.close_time || "").slice(0, 5))}"></label></div>
      <div class="grid2"><label class="field"><span>Minutos de preparación</span><input class="input" type="number" min="1" max="240" name="prep_minutes" value="${s.prep_minutes}"></label><label class="field"><span>Costo de envío (Bs, vacío = a cotizar)</span><input class="input" type="number" min="0" step="0.5" name="delivery_fee" value="${s.delivery_fee ?? ""}"></label></div>
      <label class="field"><span>WhatsApp (con 591)</span><input class="input" name="whatsapp" value="${esc(s.whatsapp)}"></label>
      <label class="field"><span>Dirección</span><input class="input" name="address" value="${esc(s.address || "")}"></label>
      <button class="btn btn--primary">Guardar</button></form>`).join("")}</div>`;
  }
  view.addEventListener("click", async (e) => {
    const f = e.target.closest("form[data-id]"); if (!f) return; const id = f.dataset.id;
    const p = e.target.closest("[data-pause]"); const r = e.target.closest("[data-resume]");
    if (p) { const m = +p.dataset.pause; await upd(id, { is_paused: true, pause_reason: f.pause_reason.value || null, paused_until: m ? new Date(Date.now() + m * 60000).toISOString() : null }, m ? `Pausada ${m} minutos` : "Pausada"); }
    if (r) await upd(id, { is_paused: false, paused_until: null, pause_reason: null }, "Recibiendo pedidos de nuevo");
  });
  view.addEventListener("submit", async (e) => {
    e.preventDefault(); const f = e.target;
    await upd(f.dataset.id, { accepts_pickup: f.accepts_pickup.checked, accepts_delivery: f.accepts_delivery.checked, open_time: f.open_time.value || null, close_time: f.close_time.value || null,
      prep_minutes: +f.prep_minutes.value || 20, delivery_fee: f.delivery_fee.value === "" ? null : +f.delivery_fee.value, whatsapp: f.whatsapp.value.replace(/\D/g, ""), address: f.address.value.trim() || null, pause_reason: f.pause_reason.value || null }, "Sucursal guardada");
  });
  async function upd(id, patch, msg) { const { error } = await sb.from("stores").update(patch).eq("id", id); if (error) return toast(errMsg(error), true); toast(msg); load(); }
  await load();
}
