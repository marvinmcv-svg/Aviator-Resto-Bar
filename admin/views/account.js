/* My account: profile summary + change own password. */
import { sb, state, esc, $, toast, errMsg, ROLE, storeName } from "../lib.js";

export default async function (view) {
  const me = state.me;
  view.innerHTML = `<div class="vhead"><h1>Mi cuenta</h1></div><div class="grid2" style="align-items:start">
    <div class="card"><h2 style="font-size:1.5rem">${esc(me.full_name)}</h2><p>${esc(me.email || "")}</p><p><span class="pill">${esc(ROLE[me.role])}</span> <span class="pill">${esc(me.store_id ? storeName(me.store_id) : "Todas las sucursales")}</span></p></div>
    <form class="card" id="pw"><h3 style="font-size:1.2rem;margin-bottom:10px">Cambiar contraseña</h3>
      <label class="field"><span>Nueva contraseña (mín. 8)</span><input class="input" type="password" id="p1" autocomplete="new-password" minlength="8" required></label>
      <label class="field"><span>Repetila</span><input class="input" type="password" id="p2" autocomplete="new-password" required></label>
      <button class="btn btn--primary">Guardar</button></form></div>`;
  $("#pw", view).onsubmit = async (e) => {
    e.preventDefault(); const a = $("#p1", view).value;
    if (a.length < 8) return toast("Mínimo 8 caracteres", true); if (a !== $("#p2", view).value) return toast("No coinciden", true);
    const { error } = await sb.auth.updateUser({ password: a }); error ? toast(errMsg(error), true) : (toast("Contraseña actualizada"), e.target.reset());
  };
}
