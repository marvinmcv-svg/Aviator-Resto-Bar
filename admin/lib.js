/* Aviator backoffice · shared client, state, formatters, labels, UI helpers. */
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const CFG = window.AVIATOR_CONFIG || {};
export const configured = !!(CFG.supabaseUrl && CFG.supabaseKey);
export const sb = configured ? createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true } }) : null;
export const SITE = CFG.siteUrl || location.origin;
export const TRACK = CFG.trackPath || "/radar/";
export const TZ = "America/La_Paz";

export const state = { me: null, stores: [], menu: [], reasons: [], storeFilter: null };

export const STATUS = {
  new: "Nuevo", confirmed: "Confirmado", preparing: "En preparación", grilling: "En la parrilla",
  ready: "Listo", out_for_delivery: "En camino", delivered: "Entregado", cancelled: "Cancelado",
};
export const NEXT = { new: ["confirmed", "Confirmar"], confirmed: ["preparing", "Empezar"], preparing: ["grilling", "A la parrilla"], grilling: ["ready", "¡Listo!"] };
export function nextStatus(o) {
  if (o.status === "ready") return o.service === "delivery" ? ["out_for_delivery", "Despachar"] : ["delivered", "Entregar"];
  if (o.status === "out_for_delivery") return ["delivered", "Entregado"];
  return NEXT[o.status] || null;
}
export const ROLE = { owner: "Dueño", admin: "Admin", manager: "Encargado", cashier: "Cajero", kitchen: "Cocina", rider: "Repartidor" };
export const CHANNEL = { web: "Web", avia: "AvIA", whatsapp: "WhatsApp", phone: "Teléfono", walk_in: "En el local", pedidosya: "PedidosYa", yango: "Yango" };
export const SERVICE = { delivery: "Delivery", pickup: "Para recoger", dine_in: "En el local" };
export const PAYMENT = { cash: "Efectivo", qr: "QR", card: "Tarjeta", pedidosya: "PedidosYa", yango: "Yango", other: "Otro" };
export const ERR = {
  forbidden: "No tenés permiso para eso.", owner_only: "Solo el dueño puede hacer eso.", weak_password: "La contraseña debe tener al menos 8 caracteres.",
  cannot_demote_self: "No podés quitarte permisos ni desactivarte a vos mismo.", email_taken: "Ese email ya tiene cuenta.", invalid_email: "Email inválido.",
  store_required: "Elegí una sucursal para ese rol.", kitchen_forbidden: "Cocina solo puede mover pedidos hasta 'Listo'.", rider_forbidden: "El repartidor solo puede despachar y entregar.",
  not_delivery: "Este pedido no es delivery.", cancel_reason_required: "Elegí un motivo de cancelación.", cancel_note_required: "Ese motivo necesita una nota.",
  cancel_needs_manager: "Una vez empezado, solo un encargado puede cancelar.", recall_needs_manager: "Solo un encargado puede volver atrás un pedido.",
  reopen_needs_manager: "Solo un encargado puede reabrir un pedido cerrado.", store_paused: "La sucursal está pausada.", invalid_phone: "Teléfono inválido (8 dígitos).",
  missing_name: "Falta el nombre.", missing_address: "Falta la dirección.", empty_order: "El pedido está vacío.", forbidden_store: "Solo podés cargar pedidos de tu sucursal.",
};
export function errMsg(e) {
  const m = String((e && (e.message || e.error_description || e.error)) || e || "");
  if (m.startsWith("sold_out:")) return `Agotado: ${m.slice(9)}`;
  if (m.startsWith("unknown_item:")) return `Producto inexistente: ${m.slice(13)}`;
  if (/Invalid login/i.test(m)) return "Email o contraseña incorrectos.";
  if (/fetch|network/i.test(m)) return "Sin conexión. Reintentá en un momento.";
  return ERR[m] || m || "Algo salió mal.";
}

export const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
export const money = (n) => `Bs ${Number(n || 0).toLocaleString("es-BO", { maximumFractionDigits: 2 })}`;
export const hm = (iso) => (iso ? new Date(iso).toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ }) : "");
export const dt = (iso) => (iso ? new Date(iso).toLocaleString("es-BO", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ }) : "");
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
export const ago = (iso) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
export const storeName = (id) => (state.stores.find((s) => s.id === id) || {}).name || id || "Todas";
export const isAdmin = () => ["owner", "admin"].includes(state.me && state.me.role);
export const isMgr = () => ["owner", "admin", "manager"].includes(state.me && state.me.role);
export const myStores = () => (isAdmin() ? state.stores : state.stores.filter((s) => s.id === state.me.store_id));
export const statusPill = (s) => `<span class="pill pill--st" style="background:var(--st-${s})">${esc(STATUS[s] || s)}</span>`;
export const waLink = (phone, text) => `https://wa.me/${String(phone || "").replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
export const trackLink = (t) => `${SITE}${TRACK}?t=${t}`;

let toastT;
export function toast(msg, bad = false) { const t = $("#toast"); t.textContent = msg; t.classList.toggle("bad", bad); t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2800); }

function layer(html, cls) {
  const root = $("#layer"); const scrim = document.createElement("div"); scrim.className = "scrim";
  const box = document.createElement("div"); box.className = cls; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.innerHTML = html;
  root.append(scrim, box);
  const prev = document.activeElement;
  const close = () => { scrim.remove(); box.remove(); document.removeEventListener("keydown", onKey); if (prev && prev.focus) prev.focus(); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey); scrim.onclick = close;
  $$("[data-close]", box).forEach((b) => (b.onclick = close));
  setTimeout(() => { const f = box.querySelector("input,select,textarea,button:not([data-close])"); if (f) f.focus(); }, 30);
  return { box, close };
}
export const drawer = (html) => layer(html, "drawer");
export const modal = (html) => layer(html, "modal");
export function confirmBox(text, okLabel = "Confirmar") {
  return new Promise((res) => {
    const m = modal(`<h3 style="margin-bottom:10px">${esc(text)}</h3><div class="actions" style="justify-content:flex-end;margin-top:16px"><button class="btn" data-close>Cancelar</button><button class="btn btn--primary" id="okb">${esc(okLabel)}</button></div>`);
    $("#okb", m.box).onclick = () => { m.close(); res(true); };
    $$("[data-close]", m.box).forEach((b) => b.addEventListener("click", () => res(false)));
  });
}

let audioCtx = null;
export function unlockAudio() { try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === "suspended") audioCtx.resume(); } catch {} }
export function beep() {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
  [0, 0.18, 0.36].forEach((d, i) => { const o = audioCtx.createOscillator(); const g = audioCtx.createGain(); o.frequency.value = [880, 1175, 1568][i]; o.connect(g); g.connect(audioCtx.destination); g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.3, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.16); o.start(t + d); o.stop(t + d + 0.18); });
}
export function csv(rows, filename) {
  if (!rows.length) return toast("No hay datos para exportar", true);
  const cols = Object.keys(rows[0]);
  const q = (v) => { const s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const blob = new Blob(["﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => q(r[c])).join(","))].join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function storeSelect(id, withAll = true) {
  const opts = myStores().map((s) => `<option value="${esc(s.id)}" ${state.storeFilter === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("");
  return `<select class="input" id="${id}" style="width:auto">${withAll && isAdmin() ? `<option value="">Todas las sucursales</option>` : ""}${opts}</select>`;
}
/** Simple SVG bar chart. data: [{label, value}] */
export function bars(data, { h = 160, fmt = (v) => v } = {}) {
  if (!data.length) return `<p class="empty">Sin datos</p>`;
  const max = Math.max(...data.map((d) => +d.value || 0), 1); const w = Math.max(300, data.length * 34); const bw = w / data.length;
  return `<svg viewBox="0 0 ${w} ${h + 30}" role="img">${data.map((d, i) => { const bh = Math.round(((+d.value || 0) / max) * h); return `<rect x="${i * bw + 4}" y="${h - bh + 4}" width="${bw - 8}" height="${bh}" rx="5" fill="var(--red)"><title>${esc(d.label)}: ${esc(fmt(d.value))}</title></rect><text x="${i * bw + bw / 2}" y="${h + 20}" text-anchor="middle">${esc(String(d.label).slice(0, 12))}</text>`; }).join("")}</svg>`;
}
