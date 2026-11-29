/* Audit log (owner/admin): who changed what and when, readable before → after. */
import { sb, state, esc, $, dt, toast, errMsg } from "../lib.js";

const ENT = { stores: "Sucursal", menu_items: "Carta", store_item_availability: "Agotados", staff: "Equipo", orders: "Pedido" };
export default async function (view) {
  view.innerHTML = `<div class="vhead"><h1>Auditoría</h1><div class="tools"><select class="input" id="ae" style="width:auto"><option value="">Todo</option>${Object.entries(ENT).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select><input class="input" id="aq" placeholder="Buscar id / código" style="width:200px"></div></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>Cambio</th></tr></thead><tbody id="ab"></tbody></table></div>`;
  const { data: staff } = await sb.from("staff").select("user_id, full_name");
  const who = (id) => (id ? ((staff || []).find((s) => s.user_id === id) || {}).full_name || "Sistema" : "Web / AvIA");
  const val = (v) => (v == null ? "∅" : typeof v === "object" ? JSON.stringify(v) : String(v));
  const diff = (r) => {
    if (r.action !== "update") return `<span class="pill">${r.action === "insert" ? "Alta" : "Baja"}</span>`;
    return Object.entries(r.data || {}).map(([k, v]) => `<div class="diff"><b>${esc(k)}</b>: <del>${esc(val(v.from))}</del> → <ins>${esc(val(v.to))}</ins></div>`).join("");
  };
  async function load() {
    let q = sb.from("audit_log").select("*").order("created_at", { ascending: false }).limit(300);
    if ($("#ae", view).value) q = q.eq("entity", $("#ae", view).value);
    if ($("#aq", view).value.trim()) q = q.ilike("entity_id", `%${$("#aq", view).value.trim()}%`);
    const { data, error } = await q; if (error) return toast(errMsg(error), true);
    $("#ab", view).innerHTML = (data || []).map((r) => `<tr><td>${dt(r.created_at)}</td><td>${esc(who(r.actor))}</td><td>${esc(ENT[r.entity] || r.entity)} <small class="muted">${esc(r.entity_id || "")}</small></td><td>${diff(r)}</td></tr>`).join("") || `<tr><td colspan="4" class="empty">Sin cambios registrados</td></tr>`;
  }
  $("#ae", view).onchange = load; let t; $("#aq", view).oninput = () => { clearTimeout(t); t = setTimeout(load, 300); };
  await load();
}
