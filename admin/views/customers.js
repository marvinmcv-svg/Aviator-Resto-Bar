/* CRM: segments, search, filters, sort, CSV, profile drawer. */
import { sb, state, esc, $, $$, money, dt, toast, errMsg, drawer, csv, storeName, statusPill } from "../lib.js";

const SEG = { vip: "VIP", frequent: "Frecuente", at_risk: "En riesgo", new: "Nuevo", occasional: "Ocasional", lost: "Perdido", none: "Sin pedidos" };
export default async function (view) {
  view.innerHTML = `<div class="vhead"><h1>Clientes</h1><div class="tools">
    <input class="input" id="cq" placeholder="Nombre o teléfono" style="width:220px">
    <select class="input" id="cseg" style="width:auto"><option value="">Todos los segmentos</option>${Object.entries(SEG).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
    <select class="input" id="cstore" style="width:auto"><option value="">Cualquier sucursal</option>${state.stores.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select>
    <label class="switch"><input type="checkbox" id="copt">Acepta marketing</label>
    <select class="input" id="csort" style="width:auto"><option value="last">Último pedido</option><option value="spent">Más gasto</option><option value="orders">Más pedidos</option><option value="name">Nombre</option></select>
    <button class="btn" id="ccsv">Exportar CSV</button></div></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Cliente</th><th>Teléfono</th><th>Segmento</th><th>Pedidos</th><th>Gastado</th><th>Último</th><th>Sucursal</th><th>Etiquetas</th></tr></thead><tbody id="cbody"><tr><td colspan="8" class="loading">Cargando…</td></tr></tbody></table></div>`;
  const { data, error } = await sb.from("customers").select("*").order("last_order_at", { ascending: false, nullsFirst: false }).limit(5000);
  if (error) return toast(errMsg(error), true);
  const all = data || [];
  const spentSorted = all.map((c) => +c.total_spent).sort((a, b) => b - a);
  const top10 = spentSorted[Math.max(0, Math.floor(all.length * 0.1) - 1)] || Infinity;
  const days = (d) => (d ? (Date.now() - new Date(d).getTime()) / 864e5 : Infinity);
  const seg = (c) => { const n = c.orders_count, dd = days(c.last_order_at); if (!n) return "none"; if (+c.total_spent >= 1000 || (+c.total_spent >= top10 && all.length >= 10)) return "vip"; if (dd > 60) return "lost"; if (n >= 3 && dd < 30) return "frequent"; if (n >= 2 && dd >= 30) return "at_risk"; if (n === 1) return "new"; return "occasional"; };
  all.forEach((c) => (c._seg = seg(c)));
  let rows = all;
  function render() {
    const q = $("#cq", view).value.toLowerCase().trim(), sg = $("#cseg", view).value, st = $("#cstore", view).value, opt = $("#copt", view).checked, so = $("#csort", view).value;
    rows = all.filter((c) => (!q || (c.name || "").toLowerCase().includes(q) || c.phone.includes(q.replace(/\D/g, ""))) && (!sg || c._seg === sg) && (!st || c.preferred_store === st) && (!opt || c.marketing_opt_in));
    rows.sort((a, b) => so === "spent" ? b.total_spent - a.total_spent : so === "orders" ? b.orders_count - a.orders_count : so === "name" ? (a.name || "").localeCompare(b.name || "") : new Date(b.last_order_at || 0) - new Date(a.last_order_at || 0));
    $("#cbody", view).innerHTML = rows.slice(0, 500).map((c) => `<tr data-id="${c.id}" style="cursor:pointer"><td><b>${esc(c.name || "—")}</b>${c.blocked ? " ⛔" : ""}</td><td>${esc(c.phone)}</td><td><span class="pill">${SEG[c._seg]}</span></td><td>${c.orders_count}</td><td>${money(c.total_spent)}</td><td>${dt(c.last_order_at)}</td><td>${esc(storeName(c.preferred_store))}</td><td>${(c.tags || []).map((t) => `<span class="pill">${esc(t)}</span>`).join(" ")}</td></tr>`).join("") || `<tr><td colspan="8" class="empty">Sin clientes con ese filtro</td></tr>`;
  }
  $$("input,select", $(".tools", view)).forEach((el) => el.addEventListener("input", render));
  $("#ccsv", view).onclick = () => csv(rows.map((c) => ({ nombre: c.name, telefono: c.phone, segmento: SEG[c._seg], pedidos: c.orders_count, gastado: c.total_spent, ultimo: c.last_order_at, sucursal: storeName(c.preferred_store), marketing: c.marketing_opt_in, etiquetas: (c.tags || []).join("|") })), "clientes-aviator.csv");
  $("#cbody", view).onclick = (e) => { const tr = e.target.closest("tr[data-id]"); if (tr) profile(all.find((c) => c.id === tr.dataset.id)); };
  render();

  async function profile(c) {
    const [{ data: orders }, { data: addrs }] = await Promise.all([
      sb.from("orders").select("id, code, status, total, created_at, store_id").eq("customer_id", c.id).order("created_at", { ascending: false }).limit(30),
      sb.from("customer_addresses").select("*").eq("customer_id", c.id).order("last_used_at", { ascending: false }),
    ]);
    const ids = (orders || []).map((o) => o.id); let fav = [];
    if (ids.length) { const { data: it } = await sb.from("order_items").select("name, qty").in("order_id", ids); const m = {}; (it || []).forEach((i) => (m[i.name] = (m[i.name] || 0) + i.qty)); fav = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 5); }
    const d = drawer(`<div class="dhead"><div><h2>${esc(c.name || c.phone)}</h2><span class="pill">${SEG[c._seg]}</span></div><button class="x" data-close aria-label="Cerrar">✕</button></div>
      <div class="kpis"><div class="kpi"><small>Pedidos</small><b>${c.orders_count}</b></div><div class="kpi"><small>Gastado</small><b>${money(c.total_spent)}</b></div></div>
      <div class="sec"><h4>Favoritos</h4>${fav.map(([n, q]) => `<span class="pill" style="margin:2px">${esc(n)} ×${q}</span>`).join("") || "<span class='muted'>—</span>"}</div>
      <div class="sec"><h4>Direcciones</h4>${(addrs || []).map((a) => `<div>${esc(a.address)}${a.reference ? ` · ${esc(a.reference)}` : ""}</div>`).join("") || "<span class='muted'>—</span>"}</div>
      <div class="sec"><h4>Datos</h4>
        <div class="grid2"><label class="field"><span>Nombre</span><input class="input" id="pn" value="${esc(c.name || "")}"></label><label class="field"><span>Cumpleaños</span><input class="input" type="date" id="pb" value="${esc(c.birthday || "")}"></label></div>
        <div class="grid2"><label class="field"><span>NIT / CI</span><input class="input" id="pnit" value="${esc(c.nit || "")}"></label><label class="field"><span>Razón social</span><input class="input" id="prs" value="${esc(c.razon_social || "")}"></label></div>
        <label class="field"><span>Etiquetas (separadas por coma)</span><input class="input" id="pt" value="${esc((c.tags || []).join(", "))}"></label>
        <label class="field"><span>Alergias</span><input class="input" id="pa" value="${esc(c.allergies || "")}"></label>
        <label class="field"><span>Notas</span><textarea class="input" id="pnotes" rows="2">${esc(c.notes || "")}</textarea></label>
        <div class="actions"><label class="switch"><input type="checkbox" id="po" ${c.marketing_opt_in ? "checked" : ""}>Acepta marketing</label><label class="switch"><input type="checkbox" id="pbl" ${c.blocked ? "checked" : ""}>Bloqueado</label></div>
        <button class="btn btn--primary" id="psave" style="margin-top:12px">Guardar</button></div>
      <div class="sec"><h4>Historial</h4><table class="tbl">${(orders || []).map((o) => `<tr><td>${esc(o.code)}</td><td>${dt(o.created_at)}</td><td>${esc(storeName(o.store_id))}</td><td>${statusPill(o.status)}</td><td>${money(o.total)}</td></tr>`).join("")}</table></div>`);
    $("#psave", d.box).onclick = async () => {
      const opt = $("#po", d.box).checked;
      const patch = { name: $("#pn", d.box).value.trim() || null, birthday: $("#pb", d.box).value || null, nit: $("#pnit", d.box).value.trim() || null, razon_social: $("#prs", d.box).value.trim() || null,
        tags: $("#pt", d.box).value.split(",").map((t) => t.trim()).filter(Boolean), allergies: $("#pa", d.box).value.trim() || null, notes: $("#pnotes", d.box).value.trim() || null,
        marketing_opt_in: opt, blocked: $("#pbl", d.box).checked, ...(opt && !c.marketing_opt_in ? { opt_in_at: new Date().toISOString(), opt_in_source: "backoffice" } : {}) };
      const { error: e } = await sb.from("customers").update(patch).eq("id", c.id);
      if (e) return toast(errMsg(e), true); Object.assign(c, patch); c._seg = seg(c); toast("Cliente guardado"); d.close(); render();
    };
  }
}
