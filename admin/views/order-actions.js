/* Order detail drawer: timeline, customer, address, payment, rider, notes, recall, cancel, WhatsApp, tracking link. */
import { sb, state, esc, $, $$, drawer, modal, toast, errMsg, money, hm, dt, statusPill, STATUS, SERVICE, CHANNEL, PAYMENT, nextStatus, isMgr, waLink, trackLink, storeName } from "../lib.js";

const PREV = { confirmed: "new", preparing: "confirmed", grilling: "preparing", ready: "grilling", out_for_delivery: "ready", delivered: "ready", cancelled: "new" };

export async function setStatus(o, status, extra = {}) {
  const { error } = await sb.rpc("set_order_status", { p_order: o.id, p_status: status, p_note: extra.note || null, p_cancel_reason: extra.reason || null });
  if (error) { toast(errMsg(error), true); return false; }
  toast(`${o.code} → ${STATUS[status]}`); return true;
}
export function cancelDialog(o, onDone) {
  const m = modal(`<div class="dhead"><h3>Cancelar ${esc(o.code)}</h3><button class="x" data-close aria-label="Cerrar">✕</button></div>
    <label class="field"><span>Motivo</span><select class="input" id="cr"><option value="">Elegí un motivo</option>${state.reasons.map((r) => `<option value="${esc(r.code)}">${esc(r.label)}</option>`).join("")}</select></label>
    <label class="field"><span>Nota</span><textarea class="input" id="cn" rows="2"></textarea></label>
    <div class="actions" style="justify-content:flex-end"><button class="btn" data-close>Volver</button><button class="btn btn--danger" id="cok">Cancelar pedido</button></div>`);
  $("#cok", m.box).onclick = async () => { if (await setStatus(o, "cancelled", { reason: $("#cr", m.box).value, note: $("#cn", m.box).value })) { m.close(); onDone && onDone(); } };
}
export async function openOrder(id, onChange) {
  const [{ data: o, error }, { data: items }, { data: events }, { data: riders }] = await Promise.all([
    sb.from("orders").select("*").eq("id", id).single(),
    sb.from("order_items").select("*").eq("order_id", id).order("id"),
    sb.from("order_events").select("*").eq("order_id", id).order("created_at"),
    sb.from("staff").select("user_id, full_name, store_id").eq("role", "rider").eq("active", true),
  ]);
  if (error) return toast(errMsg(error), true);
  const nx = nextStatus(o); const closed = ["delivered", "cancelled"].includes(o.status);
  const maps = o.lat && o.lng ? `https://www.google.com/maps?q=${o.lat},${o.lng}` : o.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address + ", Santa Cruz de la Sierra")}` : null;
  const d = drawer(`<div class="dhead"><div><h2>#${esc(o.order_no)} · ${esc(o.code)}</h2><div style="margin-top:6px">${statusPill(o.status)} <span class="pill">${esc(SERVICE[o.service])}</span> <span class="pill">${esc(CHANNEL[o.channel])}</span> <span class="pill">${esc(storeName(o.store_id))}</span></div></div><button class="x" data-close aria-label="Cerrar">✕</button></div>
    ${o.possible_duplicate ? `<p class="dup">⚠ Posible duplicado: mismo cliente, sucursal y monto en menos de 3 minutos.</p>` : ""}
    <div class="actions">${nx && !closed ? `<button class="btn btn--primary btn--lg" id="dnext">${esc(nx[1])}</button>` : ""}
      ${isMgr() && o.status !== "new" ? `<button class="btn" id="drecall">↶ Volver a ${esc(STATUS[PREV[o.status]])}</button>` : ""}
      ${!closed ? `<button class="btn btn--danger" id="dcancel">Cancelar</button>` : ""}</div>
    <div class="sec"><h4>Pedido</h4>${(items || []).map((i) => `<div style="display:flex;justify-content:space-between"><span>${i.qty}× ${esc(i.name)}</span><span>${money(i.line_total)}</span></div>`).join("")}
      <div style="display:flex;justify-content:space-between;margin-top:6px;opacity:.7"><span>Subtotal</span><span>${money(o.subtotal)}</span></div>
      ${+o.delivery_fee ? `<div style="display:flex;justify-content:space-between;opacity:.7"><span>Envío</span><span>${money(o.delivery_fee)}</span></div>` : ""}
      ${+o.discount ? `<div style="display:flex;justify-content:space-between;opacity:.7"><span>Descuento</span><span>− ${money(o.discount)}</span></div>` : ""}
      <div style="display:flex;justify-content:space-between;font-weight:800;margin-top:4px"><span>Total</span><span>${money(o.total)}</span></div>
      ${o.scheduled_for ? `<p><b>Programado:</b> ${dt(o.scheduled_for)}</p>` : ""}${o.notes ? `<p><b>Nota:</b> ${esc(o.notes)}</p>` : ""}</div>
    <div class="sec"><h4>Cliente</h4><p style="margin:0"><b>${esc(o.customer_name)}</b> · ${esc(o.customer_phone || "sin teléfono")}</p>
      ${o.address ? `<p style="margin:4px 0">${esc(o.address)}${o.reference ? ` · ${esc(o.reference)}` : ""}</p>` : ""}
      <div class="actions" style="margin-top:8px">${o.customer_phone ? `<a class="btn btn--wa btn--sm" target="_blank" rel="noopener" href="${esc(waLink(o.customer_phone, `¡Hola ${o.customer_name}! Te escribimos de Aviator ${storeName(o.store_id)} por tu pedido ${o.code}.`))}">WhatsApp al cliente</a>` : ""}
      ${maps ? `<a class="btn btn--sm" target="_blank" rel="noopener" href="${esc(maps)}">Ver en el mapa ↗</a>` : ""}<button class="btn btn--sm" id="dcopy">Copiar link de seguimiento</button></div></div>
    <div class="sec"><h4>Pago y entrega</h4><div class="grid2">
      <label class="field"><span>Método</span><select class="input" id="dpm"><option value="">—</option>${Object.entries(PAYMENT).map(([k, v]) => `<option value="${k}" ${o.payment_method === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <label class="field"><span>Estado</span><select class="input" id="dps">${[["pending", "Pendiente"], ["paid", "Pagado"], ["refunded", "Devuelto"]].map(([k, v]) => `<option value="${k}" ${o.payment_status === k ? "selected" : ""}>${v}</option>`).join("")}</select></label></div>
      ${o.service === "delivery" ? `<label class="field"><span>Repartidor</span><select class="input" id="drider"><option value="">—</option>${(riders || []).filter((r) => r.store_id === o.store_id).map((r) => `<option value="${r.user_id}" ${o.rider_id === r.user_id ? "selected" : ""}>${esc(r.full_name)}</option>`).join("")}</select></label>` : ""}
      <label class="field"><span>Notas internas</span><textarea class="input" id="dnotes" rows="2">${esc(o.notes || "")}</textarea></label>
      <button class="btn btn--sm" id="dsave">Guardar cambios</button></div>
    <div class="sec"><h4>Línea de tiempo</h4><ul class="tl">${(events || []).map((e) => `<li><span>${statusPill(e.status)} ${esc(e.note || "")}</span><span>${hm(e.created_at)}</span></li>`).join("")}</ul></div>`);
  const refresh = () => { d.close(); onChange && onChange(); };
  const b = d.box;
  if ($("#dnext", b)) $("#dnext", b).onclick = async () => { if (await setStatus(o, nx[0])) refresh(); };
  if ($("#drecall", b)) $("#drecall", b).onclick = async () => { if (await setStatus(o, PREV[o.status], { note: "Vuelto atrás" })) refresh(); };
  if ($("#dcancel", b)) $("#dcancel", b).onclick = () => cancelDialog(o, refresh);
  $("#dcopy", b).onclick = async () => { try { await navigator.clipboard.writeText(trackLink(o.tracking_token)); toast("Link copiado"); } catch { prompt("Link de seguimiento", trackLink(o.tracking_token)); } };
  $("#dsave", b).onclick = async () => {
    const patch = { payment_method: $("#dpm", b).value || null, payment_status: $("#dps", b).value, notes: $("#dnotes", b).value || null };
    if ($("#drider", b)) patch.rider_id = $("#drider", b).value || null;
    const { error: e } = await sb.from("orders").update(patch).eq("id", o.id);
    e ? toast(errMsg(e), true) : (toast("Guardado"), refresh());
  };
}
