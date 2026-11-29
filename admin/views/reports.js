/* Reports: date range + store, KPI tiles vs targets, SVG charts, top items, cancel reasons, CSV export. */
import { sb, state, esc, $, money, today, toast, errMsg, storeSelect, bars, csv, storeName, CHANNEL, SERVICE, STATUS } from "../lib.js";

const TARGETS = [
  ["avg_prep_min", "Preparación", "min", 15], ["avg_out_door_min", "Salida", "min", 20], ["avg_delivery_min", "Entrega", "min", 38],
  ["cancelled_pct", "Cancelados", "%", 3], ["late_pct", "Tarde (> 45 min)", "%", 20],
];
export default async function (view) {
  const d0 = new Date(Date.now() - 6 * 864e5); const from0 = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(d0);
  view.innerHTML = `<div class="vhead"><h1>Reportes</h1><div class="tools"><input class="input" type="date" id="rf" value="${from0}" style="width:auto"><input class="input" type="date" id="rt" value="${today()}" style="width:auto">${storeSelect("rs")}<button class="btn btn--primary" id="rgo">Ver</button><button class="btn" id="rcsv">CSV de pedidos</button></div></div><div id="rout"><div class="loading">Cargando…</div></div>`;
  async function load() {
    const { data: r, error } = await sb.rpc("report_summary", { p_from: $("#rf", view).value, p_to: $("#rt", view).value, p_store: $("#rs", view).value || null });
    if (error) return toast(errMsg(error), true);
    const tile = ([k, l, u, t]) => { const v = r[k]; const cls = v == null ? "" : v <= t ? "kpi--ok" : v <= t * 1.3 ? "kpi--warn" : "kpi--bad"; return `<div class="kpi ${cls}"><small>${l}</small><b>${v == null ? "—" : v + " " + u}</b><em>meta ≤ ${t} ${u}</em></div>`; };
    $("#rout", view).innerHTML = `<div class="kpis"><div class="kpi"><small>Pedidos</small><b>${r.orders}</b></div><div class="kpi"><small>Ventas</small><b>${money(r.revenue)}</b></div><div class="kpi"><small>Ticket</small><b>${money(r.avg_ticket)}</b></div><div class="kpi"><small>Clientes</small><b>${r.customers}</b><em>${r.new_customers} nuevos</em></div></div>
      <div class="kpis">${TARGETS.map(tile).join("")}</div>
      <div class="charts">
        <div class="card chart"><h3 style="font-size:1.05rem">Ventas por día</h3>${bars((r.by_day || []).map((x) => ({ label: x.day.slice(5), value: x.revenue })), { fmt: money })}</div>
        <div class="card chart"><h3 style="font-size:1.05rem">Pedidos por hora</h3>${bars((r.by_hour || []).map((x) => ({ label: x.hour + "h", value: x.orders })))}</div>
        <div class="card chart"><h3 style="font-size:1.05rem">Por sucursal</h3>${bars((r.by_store || []).map((x) => ({ label: storeName(x.store), value: x.revenue })), { fmt: money })}</div>
        <div class="card chart"><h3 style="font-size:1.05rem">Por canal</h3>${bars((r.by_channel || []).map((x) => ({ label: CHANNEL[x.channel] || x.channel, value: x.orders })))}</div>
        <div class="card chart"><h3 style="font-size:1.05rem">Por servicio</h3>${bars((r.by_service || []).map((x) => ({ label: SERVICE[x.service] || x.service, value: x.orders })))}</div>
        <div class="card"><h3 style="font-size:1.05rem;margin-bottom:8px">Más vendidos</h3><table class="tbl">${(r.top_items || []).map((x) => `<tr><td>${esc(x.item)}</td><td>${x.qty}</td><td>${money(x.revenue)}</td></tr>`).join("") || "<tr><td class='empty'>—</td></tr>"}</table></div>
        <div class="card"><h3 style="font-size:1.05rem;margin-bottom:8px">Motivos de cancelación</h3><table class="tbl">${(r.cancel_reasons || []).map((x) => `<tr><td>${esc(x.reason)}</td><td>${x.count}</td></tr>`).join("") || "<tr><td class='empty'>Sin cancelaciones 🎉</td></tr>"}</table></div>
      </div>`;
  }
  $("#rgo", view).onclick = load;
  $("#rcsv", view).onclick = async () => {
    let q = sb.from("orders").select("code, order_no, business_day, created_at, store_id, channel, service, status, customer_name, customer_phone, subtotal, delivery_fee, discount, total, payment_method, payment_status, cancel_reason")
      .gte("business_day", $("#rf", view).value).lte("business_day", $("#rt", view).value).order("created_at").limit(10000);
    if ($("#rs", view).value) q = q.eq("store_id", $("#rs", view).value);
    const { data, error } = await q; if (error) return toast(errMsg(error), true);
    csv((data || []).map((o) => ({ ...o, store_id: storeName(o.store_id), status: STATUS[o.status] })), `pedidos-aviator-${$("#rf", view).value}-${$("#rt", view).value}.csv`);
  };
  await load();
}
