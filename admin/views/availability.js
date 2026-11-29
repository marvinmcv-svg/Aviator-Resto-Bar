/* "86": mark items sold out per store. Instantly blocks web and AvIA orders for them. */
import { sb, state, esc, $, toast, errMsg, storeSelect } from "../lib.js";

export default async function (view) {
  view.innerHTML = `<div class="vhead"><h1>Agotados (86)</h1><div class="tools">${storeSelect("ast", false)}<input class="input" id="aq" placeholder="Buscar…" style="width:200px"></div></div>
    <p class="muted" style="margin-top:-8px">Tocá un producto para marcarlo agotado en esta sucursal. La web y AvIA dejan de aceptarlo al instante.</p><div class="tiles" id="tiles"></div>`;
  let off = new Set();
  const store = () => $("#ast", view).value;
  async function load() {
    const { data, error } = await sb.from("store_item_availability").select("item_id, available").eq("store_id", store());
    if (error) return toast(errMsg(error), true);
    off = new Set((data || []).filter((r) => !r.available).map((r) => r.item_id)); render();
  }
  function render() {
    const q = $("#aq", view).value.toLowerCase();
    $("#tiles", view).innerHTML = state.menu.filter((m) => m.active && (!q || m.name.toLowerCase().includes(q))).map((m) => `<button class="tile ${off.has(m.id) ? "off" : ""}" data-id="${esc(m.id)}" aria-pressed="${off.has(m.id)}">${esc(m.name)}<small>${off.has(m.id) ? "AGOTADO" : "Disponible"}</small></button>`).join("");
  }
  $("#tiles", view).onclick = async (e) => {
    const b = e.target.closest("[data-id]"); if (!b) return; const id = b.dataset.id; const available = off.has(id);
    const { error } = await sb.from("store_item_availability").upsert({ store_id: store(), item_id: id, available, updated_at: new Date().toISOString(), updated_by: state.me.user_id });
    if (error) return toast(errMsg(error), true);
    available ? off.delete(id) : off.add(id); render(); toast(available ? "Disponible de nuevo" : "Marcado como agotado");
  };
  $("#ast", view).onchange = load; $("#aq", view).oninput = render;
  const ch = sb.channel("avail").on("postgres_changes", { event: "*", schema: "public", table: "store_item_availability" }, load).subscribe();
  await load();
  return () => sb.removeChannel(ch);
}
