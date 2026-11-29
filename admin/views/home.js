/* Today: KPIs, live counts per status, store status, latest orders. */
import { sb, state, esc, $, money, hm, today, statusPill, STATUS, SERVICE, CHANNEL, storeName, myStores } from "../lib.js";
import { openOrder } from "./order-actions.js";

export default async function (view) {
  view.innerHTML = `<div class="vhead"><h1>Hoy en el hangar</h1><span class="muted">${new Date().toLocaleDateString("es-BO", { weekday: "long", day: "numeric", month: "long", timeZone: "America/La_Paz" })}</span></div><div id="hk"></div>`;
  async function load() {
    const d = today();
    const [{ data: r }, { data: orders }] = await Promise.all([
      sb.rpc("report_summary", { p_from: d, p_to: d, p_store: state.me.store_id || null }),
      sb.from("orders").select("id, code, order_no, status, total, created_at, customer_name, service, channel, store_id").eq("business_day", d).order("created_at", { ascending: false }).limit(200),
    ]);
    const rep = r || {}; const os = orders || [];
    const counts = Object.keys(STATUS).map((s) => `<span class="pill" style="margin:2px">${statusPill(s)} <b>${os.filter((o) => o.status === s).length}</b></span>`).join("");
    const now = new Date(); const nowMin = +new Intl.DateTimeFormat("en-GB", { hour: "numeric", timeZone: "America/La_Paz", hourCycle: "h23" }).format(now) * 60 + now.getMinutes();
    const stStatus = (s) => { if (s.is_paused) return `<span class="pill" style="background:#fff0cc">⏸ Pausada${s.pause_reason ? `: ${esc(s.pause_reason)}` : ""}</span>`; if (!s.open_time) return `<span class="pill">Horario sin cargar</span>`; const o = +s.open_time.slice(0, 2) * 60 + +s.open_time.slice(3, 5), c = +s.close_time.slice(0, 2) * 60 + +s.close_time.slice(3, 5) || 1440; return nowMin >= o && nowMin < c ? `<span class="pill" style="background:#dff5e5">● Abierta</span>` : `<span class="pill" style="background:#ffe1df">Cerrada</span>`; };
    $("#hk", view).innerHTML = `<div class="kpis">
        <div class="kpi"><small>Pedidos</small><b>${rep.orders || 0}</b></div>
        <div class="kpi"><small>Ventas</small><b>${money(rep.revenue)}</b></div>
        <div class="kpi"><small>Ticket promedio</small><b>${money(rep.avg_ticket)}</b></div>
        <div class="kpi ${(rep.cancelled_pct || 0) >= 3 ? "kpi--bad" : "kpi--ok"}"><small>Cancelados</small><b>${rep.cancelled || 0}</b><em>${rep.cancelled_pct || 0}%</em></div></div>
      <div class="card" style="margin-bottom:12px"><h3 style="font-size:1.1rem;margin-bottom:8px">En vivo</h3>${counts}</div>
      <div class="card" style="margin-bottom:12px"><h3 style="font-size:1.1rem;margin-bottom:8px">Sucursales</h3>${myStores().map((s) => `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--cream-2)"><b>${esc(s.name)}</b>${stStatus(s)}</div>`).join("")}</div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>#</th><th>Código</th><th>Hora</th><th>Cliente</th><th>Sucursal</th><th>Servicio</th><th>Canal</th><th>Estado</th><th>Total</th></tr></thead><tbody>
      ${os.slice(0, 12).map((o) => `<tr data-id="${o.id}" style="cursor:pointer"><td>${esc(o.order_no)}</td><td>${esc(o.code)}</td><td>${hm(o.created_at)}</td><td>${esc(o.customer_name)}</td><td>${esc(storeName(o.store_id))}</td><td>${esc(SERVICE[o.service])}</td><td>${esc(CHANNEL[o.channel])}</td><td>${statusPill(o.status)}</td><td>${money(o.total)}</td></tr>`).join("") || `<tr><td colspan="9" class="empty">Todavía no hay pedidos hoy ✈️</td></tr>`}</tbody></table></div>`;
    $("tbody", view).onclick = (e) => { const tr = e.target.closest("tr[data-id]"); if (tr) openOrder(tr.dataset.id, load); };
  }
  let t; const ch = sb.channel("home").on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => { clearTimeout(t); t = setTimeout(load, 800); }).subscribe();
  await load();
  return () => { sb.removeChannel(ch); clearTimeout(t); };
}
