/* Live kanban board per store. Realtime + refetch on reconnect/visibility + 60 s safety poll. */
import { sb, state, esc, $, $$, money, hm, ago, statusPill, STATUS, SERVICE, CHANNEL, nextStatus, storeSelect, isAdmin, beep, toast } from "../lib.js";
import { openOrder, setStatus } from "./order-actions.js";

const COLS = ["new", "confirmed", "preparing", "grilling", "ready", "out_for_delivery"];
export default async function (view, { setOrdersBadge }) {
  const role = state.me.role;
  view.innerHTML = `<div class="vhead"><h1>Pedidos</h1><div class="tools">${storeSelect("ost")}<label class="switch"><input type="checkbox" id="oclosed">Ver entregados hoy</label><span class="muted" id="olive">● en vivo</span></div></div><div class="board" id="board"></div>`;
  let orders = [], items = {}, seen = new Set(), first = true, timer;
  const store = () => $("#ost", view).value || null;
  async function load() {
    const since = new Date(Date.now() - 18 * 3600e3).toISOString();
    let q = sb.from("orders").select("*").gte("created_at", since).order("created_at", { ascending: true }).limit(300);
    if (store()) q = q.eq("store_id", store());
    const { data, error } = await q; if (error) return toast(error.message, true);
    orders = data || [];
    const ids = orders.map((o) => o.id);
    if (ids.length) { const { data: it } = await sb.from("order_items").select("order_id, name, qty").in("order_id", ids); items = {}; (it || []).forEach((i) => (items[i.order_id] ||= []).push(i)); }
    const fresh = orders.filter((o) => o.status === "new" && !seen.has(o.id));
    if (!first && fresh.length) { beep(); if (document.hidden && "Notification" in window && Notification.permission === "granted") new Notification("Nuevo pedido en Aviator", { body: fresh.map((o) => `#${o.order_no} ${o.customer_name} · ${money(o.total)}`).join("\n") }); }
    orders.forEach((o) => seen.add(o.id)); first = false;
    setOrdersBadge(orders.filter((o) => o.status === "new").length);
    render(fresh.map((o) => o.id));
  }
  function card(o, isNew) {
    const a = ago(o.created_at); const age = a < 10 ? "g" : a < 20 ? "a" : "r"; const nx = nextStatus(o);
    const canNext = nx && (role !== "kitchen" || ["confirmed", "preparing", "grilling", "ready"].includes(nx[0])) && (role !== "rider" || ["out_for_delivery", "delivered"].includes(nx[0]));
    return `<article class="ocard ${isNew ? "is-new" : ""}" data-id="${o.id}" style="border-top-color:var(--st-${o.status})">
      <div class="ocard__top"><div><div class="ocard__no">#${esc(o.order_no)}</div><div class="ocard__code">${esc(o.code)}</div></div><span class="age age--${age}">${a} min</span></div>
      <div class="ocard__meta"><span class="pill">${esc(SERVICE[o.service])}</span><span class="pill">${esc(CHANNEL[o.channel])}</span>${o.scheduled_for ? `<span class="pill">🕐 ${hm(o.scheduled_for)}</span>` : ""}${isAdmin() && !store() ? `<span class="pill">${esc((state.stores.find((s) => s.id === o.store_id) || {}).name)}</span>` : ""}</div>
      ${o.possible_duplicate ? `<div class="dup">⚠ posible duplicado</div>` : ""}
      <ul>${(items[o.id] || []).map((i) => `<li>${i.qty}× ${esc(i.name)}</li>`).join("")}</ul>
      <div class="ocard__foot"><b>${money(o.total)}</b>${canNext ? `<button class="btn btn--primary btn--sm" data-next="${o.id}">${esc(nx[1])}</button>` : ""}</div></article>`;
  }
  function render(freshIds = []) {
    const showClosed = $("#oclosed", view).checked;
    const cols = [...COLS, ...(showClosed ? ["delivered", "cancelled"] : [])];
    $("#board", view).innerHTML = cols.map((c) => { const list = orders.filter((o) => o.status === c); return `<section class="col"><h3>${statusPill(c)}<span>${list.length}</span></h3>${list.map((o) => card(o, freshIds.includes(o.id))).join("") || `<p class="muted" style="font-size:.85rem;padding:0 6px">Sin pedidos</p>`}</section>`; }).join("");
  }
  $("#board", view).addEventListener("click", async (e) => {
    const nb = e.target.closest("[data-next]");
    if (nb) { e.stopPropagation(); const o = orders.find((x) => x.id === nb.dataset.next); nb.disabled = true; if (await setStatus(o, nextStatus(o)[0])) load(); else nb.disabled = false; return; }
    const c = e.target.closest(".ocard"); if (c) openOrder(c.dataset.id, load);
  });
  $("#ost", view).onchange = () => { state.storeFilter = store(); load(); };
  $("#oclosed", view).onchange = () => render();
  if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
  const ch = sb.channel("orders-board").on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => load())
    .subscribe((s) => { $("#olive", view).textContent = s === "SUBSCRIBED" ? "● en vivo" : "○ reconectando"; if (s === "SUBSCRIBED") load(); });
  const onVis = () => { if (!document.hidden) load(); };
  document.addEventListener("visibilitychange", onVis); window.addEventListener("online", load);
  timer = setInterval(() => { load(); }, 60000);
  const tick = setInterval(() => render(), 30000); // refresh age timers
  await load();
  return () => { sb.removeChannel(ch); clearInterval(timer); clearInterval(tick); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("online", load); };
}
