/* Team (owner/admin): list, create users, change role/store/active, reset password. */
import { sb, state, esc, $, toast, errMsg, modal, ROLE, storeName } from "../lib.js";

export default async function (view) {
  const roles = state.me.role === "owner" ? Object.keys(ROLE) : Object.keys(ROLE).filter((r) => r !== "owner");
  const storeOpts = (sel) => `<option value="">— (todas)</option>` + state.stores.map((s) => `<option value="${s.id}" ${sel === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("");
  async function load() {
    const { data, error } = await sb.from("staff").select("*").order("created_at");
    if (error) return toast(errMsg(error), true);
    view.innerHTML = `<div class="vhead"><h1>Equipo</h1><button class="btn btn--primary" id="tnew">+ Nuevo usuario</button></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nombre</th><th>Email</th><th>Rol</th><th>Sucursal</th><th>Activo</th><th></th></tr></thead><tbody>
      ${(data || []).map((s) => `<tr data-id="${s.user_id}"><td><b>${esc(s.full_name)}</b>${s.user_id === state.me.user_id ? " (vos)" : ""}</td><td>${esc(s.email || "")}</td>
        <td><select class="input" name="role" ${s.role === "owner" && state.me.role !== "owner" ? "disabled" : ""}>${Object.keys(ROLE).map((r) => `<option value="${r}" ${s.role === r ? "selected" : ""} ${!roles.includes(r) ? "disabled" : ""}>${ROLE[r]}</option>`).join("")}</select></td>
        <td><select class="input" name="store">${storeOpts(s.store_id)}</select></td>
        <td><label class="switch"><input type="checkbox" name="active" ${s.active ? "checked" : ""}></label></td>
        <td><div class="actions"><button class="btn btn--sm btn--primary" data-save>Guardar</button><button class="btn btn--sm" data-pw>Contraseña</button></div></td></tr>`).join("")}</tbody></table></div>
      <p class="muted" style="font-size:.85rem;margin-top:10px">Cocina, cajeros, encargados y repartidores necesitan una sucursal. Dueño y admin ven todas.</p>`;
    $("#tnew", view).onclick = create;
  }
  view.addEventListener("click", async (e) => {
    const tr = e.target.closest("tr[data-id]"); if (!tr) return; const id = tr.dataset.id; const g = (n) => tr.querySelector(`[name=${n}]`);
    if (e.target.closest("[data-save]")) {
      const { error } = await sb.rpc("admin_update_staff", { p_user: id, p_role: g("role").value, p_store: g("store").value || null, p_active: g("active").checked });
      error ? toast(errMsg(error), true) : (toast("Guardado"), load());
    }
    if (e.target.closest("[data-pw]")) {
      const m = modal(`<div class="dhead"><h3>Nueva contraseña</h3><button class="x" data-close aria-label="Cerrar">✕</button></div><label class="field"><span>Mínimo 8 caracteres</span><input class="input" type="password" id="np" autocomplete="new-password"></label><button class="btn btn--primary btn--block" id="nok">Cambiar</button>`);
      $("#nok", m.box).onclick = async () => { const { error } = await sb.rpc("admin_set_password", { p_user: id, p_password: $("#np", m.box).value }); error ? toast(errMsg(error), true) : (toast("Contraseña cambiada"), m.close()); };
    }
  });
  function create() {
    const m = modal(`<div class="dhead"><h3>Nuevo usuario</h3><button class="x" data-close aria-label="Cerrar">✕</button></div>
      <label class="field"><span>Nombre</span><input class="input" id="cn"></label><label class="field"><span>Email</span><input class="input" type="email" id="ce"></label>
      <label class="field"><span>Teléfono</span><input class="input" id="cp"></label><label class="field"><span>Contraseña temporal</span><input class="input" type="text" id="cw" value="${Math.random().toString(36).slice(2, 8)}Av!"></label>
      <div class="grid2"><label class="field"><span>Rol</span><select class="input" id="cr">${roles.map((r) => `<option value="${r}" ${r === "cashier" ? "selected" : ""}>${ROLE[r]}</option>`).join("")}</select></label><label class="field"><span>Sucursal</span><select class="input" id="cs">${storeOpts(null)}</select></label></div>
      <button class="btn btn--primary btn--block" id="cok">Crear</button>`);
    $("#cok", m.box).onclick = async () => {
      const { error } = await sb.rpc("admin_create_staff", { p_email: $("#ce", m.box).value, p_password: $("#cw", m.box).value, p_full_name: $("#cn", m.box).value.trim(), p_role: $("#cr", m.box).value, p_store: $("#cs", m.box).value || null, p_phone: $("#cp", m.box).value || null });
      if (error) return toast(errMsg(error), true);
      toast("Usuario creado. Pasale la contraseña temporal en privado."); m.close(); load();
    };
  }
  await load();
}
