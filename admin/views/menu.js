/* Menu editor (owner/admin). Remember: the website reads js/data.js — update it too. */
import { sb, state, esc, $, $$, toast, errMsg } from "../lib.js";

export default async function (view) {
  view.innerHTML = `<div class="vhead"><h1>Carta</h1><input class="input" id="mq" placeholder="Buscar…" style="width:220px"></div>
    <div class="note">⚠ Los precios que cobra la base de datos salen de acá. La web muestra los de <code>js/data.js</code>: si cambiás un precio, actualizá los dos (ver README).</div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Producto</th><th>Descripción</th><th>Precio (Bs)</th><th>Sin carne</th><th>Activo</th><th></th></tr></thead><tbody id="mb"></tbody></table></div>`;
  function render() {
    const q = $("#mq", view).value.toLowerCase();
    $("#mb", view).innerHTML = state.menu.filter((m) => !q || m.name.toLowerCase().includes(q)).map((m) => `<tr data-id="${esc(m.id)}">
      <td><input class="input" name="name" value="${esc(m.name)}"><small class="muted">${esc(m.id)} · ${esc(m.category)}</small></td>
      <td><input class="input" name="description" value="${esc(m.description)}"></td>
      <td><input class="input" name="price" type="number" min="0" step="0.5" value="${m.price}" style="width:100px"></td>
      <td><label class="switch"><input type="checkbox" name="veg" ${m.veg ? "checked" : ""}></label></td>
      <td><label class="switch"><input type="checkbox" name="active" ${m.active ? "checked" : ""}></label></td>
      <td><button class="btn btn--sm btn--primary" data-save>Guardar</button></td></tr>`).join("");
  }
  $("#mq", view).oninput = render;
  $("#mb", view).onclick = async (e) => {
    if (!e.target.closest("[data-save]")) return; const tr = e.target.closest("tr"); const id = tr.dataset.id; const g = (n) => tr.querySelector(`[name=${n}]`);
    const patch = { name: g("name").value.trim(), description: g("description").value.trim(), price: +g("price").value, veg: g("veg").checked, active: g("active").checked };
    if (!patch.name || !(patch.price >= 0)) return toast("Nombre y precio son obligatorios", true);
    const { error } = await sb.from("menu_items").update(patch).eq("id", id);
    if (error) return toast(errMsg(error), true);
    Object.assign(state.menu.find((m) => m.id === id), patch); toast("Guardado. Acordate de actualizar js/data.js");
  };
  render();
}
