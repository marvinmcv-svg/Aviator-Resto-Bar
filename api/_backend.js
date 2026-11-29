/* AvIA · calls the public Supabase RPCs (place_order, track_order) with the publishable key. 6 s timeout.
 * Returns { ok: true, data } | { ok: false, business: true, code } | { ok: false, unreachable: true } | null (not configured). */
"use strict";
const CFG = require("../js/config.js");
const BUSINESS = /^(store_paused|delivery_unavailable|pickup_unavailable|sold_out:.+|invalid_phone|missing_address|missing_name|rate_limited|customer_blocked|unknown_item:.+|unknown_store|dine_in_unavailable|empty_order)$/;

async function rpc(fn, args, fetchImpl = globalThis.fetch) {
  if (!CFG.supabaseUrl || !CFG.supabaseKey) return null;
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const res = await fetchImpl(`${CFG.supabaseUrl}/rest/v1/rpc/${fn}`, { method: "POST", signal: ctl.signal,
      headers: { apikey: CFG.supabaseKey, Authorization: `Bearer ${CFG.supabaseKey}`, "Content-Type": "application/json" }, body: JSON.stringify(args) });
    const j = await res.json().catch(() => null);
    if (res.ok) return { ok: true, data: j };
    const msg = String((j && (j.message || j.error)) || "").trim();
    if (BUSINESS.test(msg)) return { ok: false, business: true, code: msg };
    return { ok: false, unreachable: true, status: res.status, msg };
  } catch (e) { return { ok: false, unreachable: true, msg: String(e && e.message) }; } finally { clearTimeout(t); }
}
module.exports = {
  placeOrder: (payload) => rpc("place_order", { payload }),
  trackOrder: (token) => rpc("track_order", { token }),
  rpc,
};
