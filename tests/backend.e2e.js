#!/usr/bin/env node
/* Live checks against the real Supabase project (creates test orders, then cancels them).
 *   E2E_OWNER=owner@… E2E_MANAGER=mgr@… E2E_KITCHEN=kit@… E2E_CASHIER=cash@… \
 *   node tests/backend.e2e.js <ownerPw> <managerPw> <kitchenPw> [cashierPw]
 * The manager, kitchen and cashier users must belong to the store in E2E_STORE (default "equipetrol"). */
"use strict";
const CFG = require("../js/config.js");
const assert = require("node:assert/strict");
const [ownerPw, managerPw, kitchenPw, cashierPw] = process.argv.slice(2);
const STORE = process.env.E2E_STORE || "equipetrol";
const OTHER = process.env.E2E_OTHER_STORE || "contenedores-norte";
if (!CFG.supabaseUrl || !CFG.supabaseKey) { console.error("Fill supabaseUrl / supabaseKey in js/config.js first."); process.exit(2); }
if (!ownerPw || !managerPw || !kitchenPw) { console.error("Usage: node tests/backend.e2e.js <ownerPw> <managerPw> <kitchenPw> [cashierPw]"); process.exit(2); }

const H = (jwt) => ({ apikey: CFG.supabaseKey, Authorization: `Bearer ${jwt || CFG.supabaseKey}`, "Content-Type": "application/json" });
async function login(email, password) {
  const r = await fetch(`${CFG.supabaseUrl}/auth/v1/token?grant_type=password`, { method: "POST", headers: H(), body: JSON.stringify({ email, password }) });
  const j = await r.json(); if (!r.ok) throw new Error(`login ${email}: ${j.error_description || j.msg}`); return j.access_token;
}
const rpc = async (fn, args, jwt) => { const r = await fetch(`${CFG.supabaseUrl}/rest/v1/rpc/${fn}`, { method: "POST", headers: H(jwt), body: JSON.stringify(args) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const get = async (path, jwt) => { const r = await fetch(`${CFG.supabaseUrl}/rest/v1/${path}`, { headers: H(jwt) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const patch = async (path, body, jwt) => { const r = await fetch(`${CFG.supabaseUrl}/rest/v1/${path}`, { method: "PATCH", headers: { ...H(jwt), Prefer: "return=representation" }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const upsert = async (path, body, jwt) => { const r = await fetch(`${CFG.supabaseUrl}/rest/v1/${path}`, { method: "POST", headers: { ...H(jwt), Prefer: "resolution=merge-duplicates" }, body: JSON.stringify(body) }); return { status: r.status }; };
const order = (extra = {}) => ({ payload: { client_ref: "e2e-" + Math.random().toString(36).slice(2), channel: "web", store: STORE, service: "pickup", customer_name: "Prueba E2E", customer_phone: "79999999", items: [{ id: "brownie", qty: 2, price: 0.01 }], notes: "TEST E2E — ignorar", ...extra } });
const created = [];
let pass = 0;
const ok = (name) => { pass++; console.log("✓", name); };

(async () => {
  const owner = await login(process.env.E2E_OWNER, ownerPw);
  const manager = await login(process.env.E2E_MANAGER, managerPw);
  const kitchen = await login(process.env.E2E_KITCHEN, kitchenPw);
  const cashier = cashierPw && process.env.E2E_CASHIER ? await login(process.env.E2E_CASHIER, cashierPw) : null;

  // public key can place + track, but not read orders/customers
  const p = order(); const a = await rpc("place_order", p);
  assert.equal(a.status, 200, JSON.stringify(a.body)); created.push(a.body.code); ok("anon places an order");
  assert.equal(+a.body.subtotal, 50, "server prices from menu_items (2 × brownie 25), ignoring client price"); ok("client price ignored");
  const dup = await rpc("place_order", p); assert.equal(dup.body.duplicate, true); assert.equal(dup.body.code, a.body.code); ok("idempotent client_ref");
  const t = await rpc("track_order", { token: a.body.tracking_token }); assert.equal(t.body.code, a.body.code); assert.ok(!("customer_phone" in t.body) && !("address" in t.body)); ok("track_order without personal data");
  assert.notEqual((await get("orders?select=id&limit=1")).status, 200, "anon cannot read orders"); ok("anon cannot read orders");
  assert.notEqual((await get("customers?select=id&limit=1")).status, 200, "anon cannot read customers"); ok("anon cannot read customers");

  // sold out + paused
  await upsert("store_item_availability", { store_id: STORE, item_id: "milkshake-oreo", available: false }, manager);
  const so = await rpc("place_order", order({ items: [{ id: "milkshake-oreo", qty: 1 }] })); assert.match(so.body.message, /^sold_out:/); ok("sold-out item rejected");
  await upsert("store_item_availability", { store_id: STORE, item_id: "milkshake-oreo", available: true }, manager);
  await patch(`stores?id=eq.${STORE}`, { is_paused: true, pause_reason: "e2e" }, manager);
  const pz = await rpc("place_order", order()); assert.equal(pz.body.message, "store_paused"); ok("paused store rejected");
  await patch(`stores?id=eq.${STORE}`, { is_paused: false, pause_reason: null }, manager);

  // status flow + role limits
  const id = (await get(`orders?select=id&code=eq.${a.body.code}`, manager)).body[0].id;
  assert.equal((await rpc("set_order_status", { p_order: id, p_status: "confirmed" }, kitchen)).status, 200); ok("kitchen confirms");
  assert.equal((await rpc("set_order_status", { p_order: id, p_status: "preparing" }, kitchen)).status, 200); ok("kitchen starts");
  const kc = await rpc("set_order_status", { p_order: id, p_status: "cancelled", p_cancel_reason: "other", p_note: "x" }, kitchen); assert.equal(kc.body.message, "kitchen_forbidden"); ok("kitchen can't cancel");
  if (cashier) { const cc = await rpc("set_order_status", { p_order: id, p_status: "cancelled", p_cancel_reason: "changed_mind" }, cashier); assert.equal(cc.body.message, "cancel_needs_manager"); ok("cashier can't cancel after cooking starts"); }
  const pr = await patch(`orders?id=eq.${id}`, { total: 1 }, manager); assert.notEqual(pr.status, 200); ok("staff can't overwrite total");
  // a manager sees only their store
  const b = await rpc("place_order", { payload: { ...order().payload, store: OTHER } }); if (b.body && b.body.code) created.push(b.body.code);
  const vis = await get(`orders?select=store_id&code=eq.${b.body.code}`, manager); assert.equal(vis.body.length, 0); ok("manager can't see other store");
  // audit
  const au = await get(`audit_log?select=id&entity=eq.orders&entity_id=eq.${a.body.code}`, owner); assert.ok(au.body.length >= 1); ok("audit rows for status changes");

  // cleanup: cancel test orders
  for (const code of created) {
    const r = await get(`orders?select=id&code=eq.${code}`, owner);
    if (r.body && r.body[0]) await rpc("set_order_status", { p_order: r.body[0].id, p_status: "cancelled", p_cancel_reason: "other", p_note: "Prueba automática E2E" }, owner);
  }
  console.log(`\n${pass} checks passed. Test orders cancelled: ${created.join(", ")}`);
})().catch((e) => { console.error("✗", e.message); process.exit(1); });
