/* AvIA · deterministic tools. The model proposes tool calls; this file validates and executes them.
 * Every price, total, deal, opening hour and order is computed here from js/data.js — never by the model. */
"use strict";
const crypto = require("crypto");
const D = require("../js/data.js");
const C = require("../js/core.js");
const CFG = require("../js/config.js");

const TZ = D.config.timezone;
const CAT = D.catalog();
const money = (n) => C.money(n, D.config.currency);
const HAPPY = D.weekly.find((w) => w.id === "happy-lunch");
const KIND_RANK = { main: 0, promo: 1, combo: 1, drink: 2, side: 3, dessert: 3, extra: 4, sauce: 5 };
const CAT_NAME = Object.fromEntries([...D.menu.map((c) => [c.id, c.name]), ...D.addons.map((a) => [a.id, a.name]), ["bebidas", "Bebidas"], ["combos", "Promos"]]);

/* ---------------- search ---------------- */
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim();

// local word / English / slang → menu word. Two-word keys are matched first. Teach new words from avia_miss logs.
const SYNONYMS = {
  "sin carne": "sincarne", "papas fritas": "papas", "french fries": "papas", "onion rings": "aros", "aros de cebolla": "aros",
  "chicken wings": "alitas", "coca cola": "gaseosa", "lo de siempre": "usual", "2 litros": "jarra", "1 litro": "jarra",
  hamburguesa: "burger", hamburguesas: "burger", hambur: "burger", burguer: "burger", burgers: "burger", hamburger: "burger", burga: "burger",
  wings: "alitas", alita: "alitas", wing: "alitas", pollo: "pollo", chicken: "pollo",
  ribs: "costillas", costilla: "costillas", chancho: "cerdo", pork: "cerdo",
  bife: "steak", bistec: "steak", steaks: "steak", corte: "steak", cortes: "steak", churrasco: "steak", res: "steak",
  vegetariano: "sincarne", vegetariana: "sincarne", veggie: "sincarne", vegano: "sincarne", vegana: "sincarne", vegetarian: "sincarne",
  fries: "papas", papa: "papas", papitas: "papas", camote: "camotes",
  soda: "gaseosa", refresco: "gaseosa", gaseosas: "gaseosa", coca: "gaseosa", pepsi: "gaseosa", cola: "gaseosa", guarana: "gaseosa", agua: "gaseosa", sprite: "gaseosa", sevenup: "gaseosa",
  bebida: "bebida", bebidas: "bebida", tomar: "bebida", drink: "bebida", drinks: "bebida",
  juice: "jugo", jugos: "jugo", natural: "jugo",
  cerveza: "chopp", beer: "chopp", birra: "chopp", chop: "chopp", pacena: "chopp",
  postres: "postre", dulce: "postre", dessert: "postre", helado: "helado", shake: "milkshake", batido: "milkshake",
  grande: "boeing", grandes: "boeing", big: "boeing", doble: "boeing", "210": "boeing",
  chica: "hercules", chico: "hercules", pequena: "hercules", small: "hercules", normal: "hercules", "165": "hercules",
  ham: "jamon", jamon: "jamon",
  bacon: "bacon", tocino: "bacon", panceta: "bacon",
  queso: "queso", cheese: "queso", mozzarella: "mozzarella", muzzarella: "mozzarella",
  ensalada: "ensaladas", salad: "ensaladas", cesar: "caesar",
  picada: "piqueos", picar: "piqueos", picoteo: "piqueos", entrada: "piqueos", compartir: "piqueos", picadas: "piqueos",
  almuerzo: "lunch", mediodia: "lunch", promo: "lunch", promocion: "lunch",
  salsa: "salsa", salsas: "salsa", sauce: "salsa", picante: "hot",
  camarones: "camarones", shrimp: "camarones", mariscos: "camarones",
  vaso: "vaso", jarra: "jarra", litro: "jarra",
};
const STOP = new Set(["de", "la", "el", "los", "las", "un", "una", "con", "y", "o", "para", "por", "que", "quiero", "dame", "me", "mi", "tienen", "hay", "algo", "a", "en", "al", "del", "the", "a", "and", "with", "of", "porfa", "por favor", "favor", "unos", "unas", "tenes", "tenés"]);
const EXTRA_TAGS = (it) => {
  const t = [CAT_NAME[it.cat] || "", it.kind];
  if (it.size) t.push("burger", it.size);
  if (it.veg) t.push("sincarne");
  if (it.cat === "wings") t.push("pollo");
  if (it.id === "chicken-tenders") t.push("pollo");
  if (it.cat === "costillas") t.push("cerdo bbq");
  if (it.cat === "steaks") t.push("steak carne res parrilla");
  if (it.kind === "drink") t.push("bebida");
  if (it.cat === "postres") t.push("postre");
  if (it.id === "happy-lunch") t.push("lunch promo");
  if (it.id === "surf-turf") t.push("camarones");
  if (it.cat === "extras" || it.id === "extra-salsa") t.push("salsa");
  if (it.cat === "piqueos") t.push("piqueos");
  return t.join(" ");
};
const INDEX = Object.values(CAT).map((it) => ({ it, words: norm(`${it.name} ${it.desc} ${EXTRA_TAGS(it)}`).split(" "), nameWords: new Set(norm(it.name).split(" ")) }));
const CANON = new Set(Object.values(SYNONYMS)); // canonical words match whole words only ("chopp" ≠ "chopper")

function queryTokens(q) {
  let s = ` ${norm(q)} `;
  const dropped = new Set();
  // "sin X" drops X (except the two-word synonym "sin carne")
  for (const [k, v] of Object.entries(SYNONYMS)) if (k.includes(" ")) s = s.replace(new RegExp(` ${k} `, "g"), ` ${v} `);
  s = s.replace(/ (sin|without|no) ([a-z0-9ñ]+)/g, (_, __, w) => { dropped.add(SYNONYMS[w] || w); return " "; });
  const toks = s.trim().split(" ").filter((w) => w && !STOP.has(w)).map((w) => SYNONYMS[w] || w);
  return { toks: [...new Set(toks)], dropped };
}
function search(query, limit = 8) {
  const { toks, dropped } = queryTokens(query);
  if (!toks.length && !dropped.size) return [];
  const wantVeg = toks.includes("sincarne") || dropped.has("carne");
  const res = [];
  for (const { it, words, nameWords } of INDEX) {
    let score = 0;
    for (const t of toks) {
      if (t === "sincarne" && it.veg && it.kind === "main") { score += 2; continue; }
      if (words.some((w) => w === t || (!CANON.has(t) && t.length >= 3 && w.startsWith(t)))) score += 1;
      if (nameWords.has(t)) score += 0.5; // a hit in the product name beats a hit in its description
    }
    if (dropped.size && words.some((w) => dropped.has(w))) score -= 3;
    if (wantVeg && !it.veg) score -= 3;
    if (!toks.length && wantVeg && it.veg && it.kind === "main") score += 1;
    if (score > 0) res.push({ it, score });
  }
  res.sort((a, b) => b.score - a.score || (KIND_RANK[a.it.kind] - KIND_RANK[b.it.kind]) || a.it.sort - b.it.sort);
  return res.slice(0, limit);
}
const brief = (it) => ({ id: it.id, name: it.name, price: it.price, price_text: money(it.price), category: CAT_NAME[it.cat] || it.cat, veg: it.veg || undefined });

/* ---------------- resolve item names/ids ---------------- */
const SIZE_WORDS = { hercules: "hercules", boeing: "boeing", grande: "boeing", chica: "hercules", chico: "hercules", "165": "hercules", "210": "boeing" };
function siblingInSize(id, size) {
  const it = CAT[id]; if (!it) return null;
  const sz = SIZE_WORDS[norm(size)] || norm(size);
  if (!it.size) return { error: `${it.name} no viene en tamaños.` };
  const base = id.replace(/-(h|b)$/, "");
  const cand = CAT[`${base}-${sz === "boeing" ? "b" : sz === "hercules" ? "h" : "x"}`];
  return cand ? { item: cand } : { error: `${it.short} viene en Hércules (165 g) o Boeing (210 g).` };
}
function resolve(query, size) {
  const q = String(query || "").trim();
  if (CAT[q]) { if (size) { const s = siblingInSize(q, size); return s.item ? { item: s.item } : { error: s.error }; } return { item: CAT[q] }; }
  const hits = search(size ? `${q} ${size}` : q, 12);
  if (!hits.length) return { miss: true };
  const top = hits[0].score;
  let best = hits.filter((h) => h.score === top);
  // narrow by numbers in the query ("12 alitas", "jarra 1 litro")
  const nums = (norm(q).match(/\d+/g) || []);
  if (best.length > 1 && nums.length) { const f = best.filter((h) => nums.some((n) => norm(h.it.name).split(" ").includes(n))); if (f.length) best = f; }
  // exact name match wins
  const exact = best.filter((h) => norm(h.it.short) === norm(q) || norm(h.it.name) === norm(q));
  if (exact.length === 1) return { item: exact[0].it };
  if (best.length === 1) return { item: best[0].it };
  return { options: best.slice(0, 6).map((h) => brief(h.it)) };
}

/* ---------------- cart helpers ---------------- */
const total = (cart) => Object.entries(cart || {}).reduce((a, [id, q]) => a + (CAT[id] ? CAT[id].price * q : 0), 0);
const lines = (cart) => Object.entries(cart || {}).filter(([id]) => CAT[id]).map(([id, q]) => ({ id, name: CAT[id].name, qty: q, unit: CAT[id].price, total: CAT[id].price * q }));
const cartView = (cart) => ({ lines: lines(cart).map((l) => ({ ...l, total_text: money(l.total) })), total: total(cart), total_text: money(total(cart)), items: Object.values(cart).reduce((a, b) => a + b, 0) });
const clampQty = (q) => Math.max(1, Math.min(50, Number.isFinite(+q) ? Math.round(+q) : 1));

/* ---------------- combos & promos ---------------- */
const partMatches = (part, id) => part.startsWith("@") ? CAT[id] && CAT[id].cat === part.slice(1) : part === id;
function happyActiveAt(now, minutes) {
  const p = C.localParts(TZ, now); const m = minutes == null ? p.minutes : minutes;
  return HAPPY.days.includes(p.day) && m >= C.toMin(HAPPY.from) && m < C.toMin(HAPPY.to);
}
function comboDefs() {
  return D.combos.filter((c) => !c.ref && CAT[c.id]).map((c) => ({ ...c, parts: c.parts || [] }));
}
function partsPrice(parts) { return parts.reduce((a, p) => a + (p.startsWith("@") ? Math.min(...Object.values(CAT).filter((i) => i.cat === p.slice(1)).map((i) => i.price)) : CAT[p].price), 0); }
/** Try to swap parts in cart for a combo. Returns {cart, missing} or null. Drink may be missing (the combo adds it). */
function swapCombo(cart, combo) {
  if (!combo.parts.length) return null;
  const c = { ...cart }; const missing = [];
  for (const part of combo.parts) {
    const id = Object.keys(c).find((k) => c[k] > 0 && partMatches(part, k));
    if (id) { c[id] -= 1; if (!c[id]) delete c[id]; }
    else missing.push(part);
  }
  if (missing.length === combo.parts.length) return null;
  const onlyDrink = missing.every((p) => CAT[p] && CAT[p].kind === "drink");
  if (missing.length && !(onlyDrink && missing.length === 1)) return null;
  c[combo.id] = (c[combo.id] || 0) + 1;
  return { cart: c, missing };
}
function comboAvailable(combo, now, minutes) { return combo.window !== "happy-lunch" || happyActiveAt(now, minutes); }

/* ---------------- branches ---------------- */
function findBranch(name) {
  const n = norm(name); if (!n) return null;
  return D.branches.find((b) => b.id === n || norm(b.name) === n || norm(b.name).includes(n) || n.includes(norm(b.name)) || norm(b.short).includes(n) || norm(b.address).includes(n)) || null;
}
const mapsLink = (b) => `https://www.google.com/maps/search/?api=1&query=${b.lat},${b.lng}`;
function branchInfo(b, now) {
  const s = C.branchStatus(b, TZ, now);
  return { id: b.id, name: b.name, address: b.address, hours: b.open ? `todos los días ${b.open}–${C.fmtClose(b.close)}` : "por confirmar (consultar por WhatsApp)", status: s.state, status_text: s.label, whatsapp: b.whatsapp, perks: b.perks, maps: mapsLink(b) };
}

/* ---------------- state ---------------- */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v, n) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) : "");
function sanitizeCart(c) {
  const o = {}; let n = 0;
  for (const [id, q] of Object.entries(c && typeof c === "object" ? c : {})) { if (!CAT[id] || n >= 30) continue; const qq = Math.round(+q); if (qq > 0) { o[id] = Math.min(50, qq); n++; } }
  return o;
}
const normPhone = (p) => { const d = String(p || "").replace(/\D/g, "").replace(/^591/, ""); return /^[67]\d{7}$/.test(d) ? d : null; };
function sanitizeState(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  const o = s.order && typeof s.order === "object" ? s.order : {};
  const order = {};
  if (["pickup", "delivery"].includes(o.service) && (o.service !== "delivery" || D.config.delivery)) order.service = o.service;
  if (o.branch && D.branches.some((b) => b.id === o.branch)) order.branch = o.branch;
  if (str(o.address, 200)) order.address = str(o.address, 200);
  if (str(o.reference, 200)) order.reference = str(o.reference, 200);
  if (o.location && Number.isFinite(+o.location.lat) && Number.isFinite(+o.location.lng) && Math.abs(o.location.lat) <= 90 && Math.abs(o.location.lng) <= 180) order.location = { lat: +(+o.location.lat).toFixed(6), lng: +(+o.location.lng).toFixed(6) };
  if (o.when === "asap" || /^([01]\d|2[0-3]):[0-5]\d$/.test(o.when || "")) order.when = o.when;
  if (["efectivo", "qr", "tarjeta"].includes(o.payment)) order.payment = o.payment;
  if (str(o.name, 60)) order.name = str(o.name, 60);
  if (normPhone(o.phone)) order.phone = normPhone(o.phone);
  if (str(o.notes, 200)) order.notes = str(o.notes, 200);
  const history = (Array.isArray(s.history) ? s.history : []).slice(0, 3).map((h) => ({
    id: str(h && h.id, 20), at: Number.isFinite(+(h && h.at)) ? +h.at : 0, branch: D.branches.some((b) => b.id === (h && h.branch)) ? h.branch : null,
    service: ["pickup", "delivery"].includes(h && h.service) ? h.service : "pickup", cart: sanitizeCart(h && h.cart), track: h && UUID.test(h.track || "") ? h.track : null,
  })).filter((h) => Object.keys(h.cart).length);
  let placed = null;
  const p = s.placed;
  if (p && typeof p === "object" && /^[a-f0-9]{12}$/.test(p.token || "") && String(p.url || "").startsWith("https://wa.me/")) placed = { token: p.token, id: str(p.id, 20), url: p.url, total: +p.total || 0, branch: str(p.branch, 40), track: UUID.test(p.track || "") ? p.track : null };
  return {
    cart: sanitizeCart(s.cart), prevCart: s.prevCart ? sanitizeCart(s.prevCart) : null, order,
    stage: ["browsing", "awaiting_confirmation", "placed"].includes(s.stage) ? s.stage : "browsing",
    token: /^[a-f0-9]{12}$/.test(s.token || "") ? s.token : null, upsold: !!s.upsold, newsShown: !!s.newsShown, history, placed,
  };
}

/* ---------------- yes detection (confirmation guard) ---------------- */
const YES = /^(si+|sí+|s|ok+|okey|okay|dale+|de una|listo|confirmo|confirmar|confirma|confirmado|sí,? confirmar|si,? confirmar|correcto|perfecto|va|vamos|claro|por supuesto|yes|yep|sure|go|go ahead|confirm|exacto|eso|asi es|así es|mandalo|mándalo|envialo|envíalo|hacelo|hágale|bueno|sip|sii)\b/;
const NOT_YES = /\b(no|pero|cambi\w*|quit\w*|saca\w*|agreg\w*|anad\w*|suma\w*|esper\w*|mejor|wait|change|remove|add|but|otro|otra|menos|mas)\b/;
function isYes(text) {
  const t = norm(text).replace(/ñ/g, "n");
  if (!t || t.length > 60) return false;
  if (NOT_YES.test(` ${t} `)) return false;
  return YES.test(t) || /^(si|ok|dale|listo|confirm)/.test(t);
}

/* ---------------- WhatsApp message (same format as the web funnel) ---------------- */
function waMessage(st, b, extra) {
  const o = st.order; const L = [];
  L.push(`¡Hola Aviator ${b.name}! ✈️ Quiero hacer un pedido ${o.service === "delivery" ? "para *delivery*" : "para *recoger*"}:`, "");
  lines(st.cart).forEach((l) => L.push(`• ${l.qty}× ${l.name} — ${money(l.total)}`));
  L.push("", `*Total: ${money(extra.total)}*`, `🕐 ${o.when === "asap" ? "Lo antes posible" : `Para las ${o.when}`}`);
  if (o.service === "delivery") { if (o.address) L.push(`📍 ${o.address}`); if (o.reference) L.push(`Ref: ${o.reference}`); }
  if (o.location) L.push(`📌 Pin: https://www.google.com/maps?q=${o.location.lat},${o.location.lng}`);
  L.push("", `Nombre: ${o.name}`, `WhatsApp: ${o.phone}`);
  if (o.payment) L.push(`Pago: ${o.payment}`);
  if (o.notes) L.push(`Nota: ${o.notes}`);
  L.push("", `Pedido *${extra.code}* (vía AvIA)`);
  if (extra.track) L.push(`Seguí tu pedido: ${extra.track}`);
  return L.join("\n");
}
const waUrl = (num, text) => `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
const trackUrl = (t) => `${CFG.siteUrl}${CFG.trackPath}?t=${t}`;

/* ---------------- order validation ---------------- */
function orderProblems(st, now) {
  const o = st.order; const miss = [];
  if (!Object.keys(st.cart).length) miss.push("productos");
  if (!o.service) miss.push("service");
  if (!o.branch) miss.push("branch");
  if (o.service === "delivery" && !o.address && !o.location) miss.push("address");
  if (!o.when) miss.push("when");
  if (!o.name) miss.push("name");
  if (!o.phone) miss.push("phone");
  const errors = [];
  if (o.branch && o.when) {
    const b = D.branches.find((x) => x.id === o.branch); const p = C.localParts(TZ, now);
    const at = o.when === "asap" ? p.minutes : C.toMin(o.when);
    if (o.when !== "asap" && at < p.minutes) errors.push("La hora elegida ya pasó.");
    if (C.isOpenAt(b, at) === false) errors.push(`${b.name} está cerrada a esa hora (abre ${b.open}–${C.fmtClose(b.close)}).`);
    for (const c of comboDefs()) if (st.cart[c.id] && !comboAvailable(c, now, at)) errors.push(`${c.name} es solo de lunes a viernes de ${HAPPY.from} a ${HAPPY.to}.`);
  }
  return { missing: miss, errors };
}
const tokenFor = (st) => crypto.createHash("sha256").update(JSON.stringify([Object.entries(st.cart).sort(), st.order])).digest("hex").slice(0, 12);

/* ---------------- tool definitions (names are the contract) ---------------- */
const S = (props, required = []) => ({ type: "object", properties: props, required, additionalProperties: false });
const TOOLS = [
  { name: "search_menu", description: "Busca en la carta por nombre, ingrediente o tipo (ej: 'alitas', 'sin carne', 'boeing', 'gaseosa'). Usala antes de hablar de cualquier producto.", input_schema: S({ query: { type: "string" } }, ["query"]) },
  { name: "get_item_details", description: "Precio, tamaño, descripción y promos de un producto. Incluye aviso de alérgenos.", input_schema: S({ item: { type: "string", description: "id o nombre" } }, ["item"]) },
  { name: "get_whats_new", description: "Novedades: promo del día, Happy Lunch y platos para compartir.", input_schema: S({}) },
  { name: "get_branches", description: "Sucursales: dirección, horario, si está abierta ahora, WhatsApp.", input_schema: S({ name: { type: "string" } }) },
  { name: "get_deals", description: "Promos vigentes y sugerencias según el carrito (con total_if_accepted ya calculado).", input_schema: S({}) },
  { name: "cart_add", description: "Agrega productos al carrito. Si hay ambigüedad devuelve opciones.", input_schema: S({ items: { type: "array", items: S({ item: { type: "string" }, qty: { type: "integer" }, size: { type: "string", description: "hercules | boeing (solo burgers)" } }, ["item"]) } }, ["items"]) },
  { name: "cart_remove", description: "Quita un producto del carrito.", input_schema: S({ item: { type: "string" } }, ["item"]) },
  { name: "cart_set_qty", description: "Cambia la cantidad de un producto.", input_schema: S({ item: { type: "string" }, qty: { type: "integer" } }, ["item", "qty"]) },
  { name: "cart_clear", description: "Vacía el carrito.", input_schema: S({}) },
  { name: "cart_view", description: "Muestra el carrito y el total.", input_schema: S({}) },
  { name: "cart_undo", description: "Deshace el último cambio del carrito.", input_schema: S({}) },
  { name: "cart_swap_to_combo", description: "Reemplaza productos del carrito por una promo (ej: happy-lunch).", input_schema: S({ combo_id: { type: "string" } }, ["combo_id"]) },
  { name: "suggest_upsell", description: "Una sola sugerencia por conversación (bebida, acompañamiento o promo).", input_schema: S({}) },
  { name: "get_my_orders", description: "Mi Vuelo: los últimos pedidos de este dispositivo.", input_schema: S({}) },
  { name: "reorder", description: "Carga un pedido anterior (lo de siempre). index 0 = el último.", input_schema: S({ index: { type: "integer" } }) },
  { name: "set_order_details", description: "Guarda los datos del pedido y devuelve qué falta.", input_schema: S({ service: { type: "string", enum: ["pickup", "delivery"] }, branch: { type: "string" }, address: { type: "string" }, reference: { type: "string" }, when: { type: "string", description: "asap o HH:MM" }, name: { type: "string" }, phone: { type: "string" }, payment: { type: "string", enum: ["efectivo", "qr", "tarjeta"] }, notes: { type: "string" } }) },
  { name: "request_location", description: "Muestra el botón para compartir ubicación (Aterrizaje con Pin).", input_schema: S({}) },
  { name: "prepare_order", description: "Verifica el pedido y muestra el resumen para confirmar. Después terminá tu turno y esperá el sí.", input_schema: S({}) },
  { name: "place_order", description: "Confirma el pedido. SOLO después de un sí explícito del cliente al resumen.", input_schema: S({ token: { type: "string" } }, ["token"]) },
  { name: "get_order_status", description: "Radar Aviator: estado real del último pedido.", input_schema: S({}) },
  { name: "handoff_to_human", description: "Pasa la conversación a una persona por WhatsApp.", input_schema: S({ reason: { type: "string" }, summary: { type: "string" } }, ["reason"]) },
  { name: "show_options", description: "Muestra 2 a 4 botones de respuesta rápida.", input_schema: S({ options: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 4 } }, ["options"]) },
  { name: "log_miss", description: "Registra algo que el cliente pidió y no pudiste resolver.", input_schema: S({ text: { type: "string" }, reason: { type: "string" } }, ["text"]) },
];
const openaiTools = () => TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));

/* ---------------- tool execution ---------------- */
/**
 * ctx: { state (sanitized, mutated), now: Date, emit(ev), backend?: {placeOrder, trackOrder}, guard?: {allowPlace: boolean} }
 */
async function runTool(name, input, ctx) {
  const st = ctx.state; const now = ctx.now || new Date(); const emit = ctx.emit || (() => {});
  input = input && typeof input === "object" ? input : {};
  const touchCart = (next) => { st.prevCart = { ...st.cart }; st.cart = sanitizeCart(next); invalidate(); emit({ type: "cart", cart: st.cart }); return cartView(st.cart); };
  const invalidate = () => { if (st.stage === "awaiting_confirmation") { st.stage = "browsing"; st.token = null; } };
  switch (name) {
    case "search_menu": {
      const r = search(input.query);
      if (!r.length) { logMiss(input.query, "search_empty"); return { results: [], note: "No está en la carta. No inventes: ofrecé algo parecido o pasá con una persona." }; }
      return { results: r.map((h) => brief(h.it)) };
    }
    case "get_item_details": {
      const r = resolve(input.item);
      if (r.options) return { options: r.options };
      if (!r.item) { logMiss(input.item, "item_unknown"); return { error: "No encontré ese producto en la carta." }; }
      const it = r.item;
      const promos = [];
      if (it.size === "hercules" || it.size === "boeing") promos.push(`Happy Lunch ${money(HAPPY.price)}: hamburguesa + papas + chopp Paceña (o Pepsi / 7up), de lunes a viernes ${HAPPY.from}–${HAPPY.to}.`);
      const cat = D.menu.find((c) => c.id === it.cat);
      return { ...brief(it), size: it.size ? D.sizes[it.size] : undefined, description: [it.size ? D.base : "", it.desc].filter(Boolean).join(". ") || "Sin descripción publicada.", note: cat && cat.note, promos,
        allergens: "No tenemos información de alérgenos publicada: consultá directamente con la sucursal antes de pedir." };
    }
    case "get_whats_new": {
      st.newsShown = true;
      const hs = C.promoStatus(HAPPY, TZ, now);
      return { happy_lunch: { price: money(HAPPY.price), desc: HAPPY.desc, schedule: `lunes a viernes ${HAPPY.from}–${HAPPY.to}`, status: hs.label },
        para_compartir: D.combos.filter((c) => c.share).map((c) => ({ id: c.id, name: c.name, price: money(c.price), note: c.note })),
        new_items: Object.values(CAT).filter((i) => i.hot).map(brief) };
    }
    case "get_branches": {
      const list = input.name ? [findBranch(input.name)].filter(Boolean) : D.branches;
      if (!list.length) return { error: "No tenemos una sucursal con ese nombre.", branches: D.branches.map((b) => b.name) };
      return { now: C.localParts(TZ, now).hhmm, branches: list.map((b) => branchInfo(b, now)), call_center: D.config.callCenter };
    }
    case "get_deals": return deals(st, now);
    case "cart_add": {
      const items = Array.isArray(input.items) ? input.items.slice(0, 10) : [];
      const next = { ...st.cart }; const added = []; const options = []; const errors = [];
      for (const x of items) {
        const r = resolve(x && x.item, x && x.size);
        if (r.error) { errors.push(r.error); continue; }
        if (r.options) { options.push({ for: x.item, options: r.options }); continue; }
        if (!r.item) { errors.push(`"${x && x.item}" no está en la carta.`); logMiss(x && x.item, "cart_add_unknown"); continue; }
        if (!next[r.item.id] && Object.keys(next).length >= 30) { errors.push("Máximo 30 productos distintos."); continue; }
        next[r.item.id] = Math.min(50, (next[r.item.id] || 0) + clampQty(x.qty));
        added.push({ id: r.item.id, name: r.item.name, qty: clampQty(x.qty) });
      }
      const out = added.length ? touchCart(next) : cartView(st.cart);
      if (options.length) emit({ type: "options", options: options[0].options.slice(0, 4).map((o) => `${o.name} · ${o.price_text}`) });
      return { added, needs_choice: options.length ? options : undefined, errors: errors.length ? errors : undefined, cart: out };
    }
    case "cart_remove": {
      const r = resolveInCart(st.cart, input.item); if (!r) return { error: "Eso no está en tu carrito.", cart: cartView(st.cart) };
      const n = { ...st.cart }; delete n[r]; return { removed: CAT[r].name, cart: touchCart(n) };
    }
    case "cart_set_qty": {
      const r = resolveInCart(st.cart, input.item) || (resolve(input.item).item || {}).id; if (!r) return { error: "No encontré ese producto." };
      const n = { ...st.cart }; const q = Math.round(+input.qty); if (q <= 0) delete n[r]; else n[r] = Math.min(50, q); return { cart: touchCart(n) };
    }
    case "cart_clear": return { cart: touchCart({}) };
    case "cart_view": return { cart: cartView(st.cart) };
    case "cart_undo": {
      if (!st.prevCart) return { error: "No hay nada para deshacer.", cart: cartView(st.cart) };
      const prev = st.prevCart; st.prevCart = null; st.cart = prev; invalidate(); emit({ type: "cart", cart: st.cart }); return { cart: cartView(st.cart) };
    }
    case "cart_swap_to_combo": {
      const combo = comboDefs().find((c) => c.id === input.combo_id || norm(c.name) === norm(input.combo_id));
      if (!combo) return { error: "Esa promo no existe." };
      if (!comboAvailable(combo, now, orderMinutes(st, now))) return { error: `${combo.name} es solo de lunes a viernes de ${HAPPY.from} a ${HAPPY.to}.` };
      const r = swapCombo(st.cart, combo); if (!r) return { error: `Tu carrito no tiene lo necesario para ${combo.name}.` };
      return { swapped_to: combo.name, includes: combo.note, cart: touchCart(r.cart) };
    }
    case "suggest_upsell": {
      if (st.upsold) return { suggestion: null, note: "Ya sugeriste algo en esta conversación." };
      st.upsold = true; return { suggestion: upsell(st, now) };
    }
    case "get_my_orders": return { orders: st.history.map((h, i) => ({ index: i, id: h.id, when: new Date(h.at).toISOString(), branch: (D.branches.find((b) => b.id === h.branch) || {}).name, items: lines(h.cart).map((l) => `${l.qty}× ${l.name}`), total: money(total(h.cart)) })) };
    case "reorder": {
      const h = st.history[Math.max(0, Math.min(2, input.index | 0))]; if (!h) return { error: "No tenés pedidos guardados en este dispositivo." };
      if (h.branch) st.order.branch = h.branch; st.order.service = h.service === "delivery" && D.config.delivery ? "delivery" : "pickup";
      return { loaded: h.id, branch: st.order.branch, cart: touchCart(h.cart) };
    }
    case "set_order_details": return setDetails(st, input, now);
    case "request_location": {
      if (!D.config.delivery) return { error: "Por ahora tomamos pedidos para recoger en la sucursal." };
      emit({ type: "location" }); return { shown: true };
    }
    case "prepare_order": {
      const { missing, errors } = orderProblems(st, now);
      if (missing.length || errors.length) return { ready: false, missing, errors };
      st.stage = "awaiting_confirmation"; st.token = tokenFor(st);
      const summary = readback(st);
      emit({ type: "readback", summary }); emit({ type: "options", options: ["Sí, confirmar", "Cambiar algo"] });
      return { ready: true, token: st.token, total: money(total(st.cart)), instruction: "Mostrá que el resumen está arriba y preguntá si confirma. NO digas que está confirmado. Terminá tu turno." };
    }
    case "place_order": return placeOrder(st, input.token, ctx);
    case "get_order_status": {
      const h = st.history[0];
      if (!h) return { error: "No veo pedidos recientes en este dispositivo." };
      const b = D.branches.find((x) => x.id === h.branch);
      if (b) emit({ type: "handoff", url: waUrl(b.whatsapp, `¡Hola Aviator ${b.name}! Consulto por mi pedido ${h.id}`), to: `Aviator ${b.name}` });
      if (!h.track || !ctx.backend) return { order: h.id, status: "unknown", note: "No tengo el estado en vivo de este pedido. Ofrecé el botón para consultar a la sucursal." };
      const r = await ctx.backend.trackOrder(h.track);
      if (!r || !r.ok) return { order: h.id, status: "unknown", note: "No pude consultar el radar ahora. Ofrecé el botón de WhatsApp." };
      emit({ type: "track", url: trackUrl(h.track), code: r.data.code });
      return { order: r.data.code, status: r.data.status, status_text: STATUS_ES[r.data.status] || r.data.status, events: (r.data.events || []).map((e) => ({ status: STATUS_ES[e.status] || e.status, at: e.at })), note: "No inventes horarios ni etapas. El botón del radar ya aparece." };
    }
    case "handoff_to_human": {
      const b = D.branches.find((x) => x.id === st.order.branch);
      const to = b ? b.whatsapp : D.config.callCenter;
      emit({ type: "handoff", url: waUrl(to, `¡Hola Aviator! ${str(input.reason, 120)}${input.summary ? `\n\n${str(input.summary, 500)}` : ""}`), to: b ? `Aviator ${b.name}` : "la central de Aviator" });
      return { shown: true };
    }
    case "show_options": {
      const o = (Array.isArray(input.options) ? input.options : []).map((x) => str(x, 40)).filter(Boolean).slice(0, 4);
      if (o.length >= 2) emit({ type: "options", options: o });
      return { shown: o.length >= 2 };
    }
    case "log_miss": logMiss(input.text, input.reason || "model"); return { logged: true };
    default: return { error: `Herramienta desconocida: ${name}` };
  }
}
const STATUS_ES = { new: "Recibido", confirmed: "Confirmado", preparing: "En preparación", grilling: "En la parrilla", ready: "Listo", out_for_delivery: "En camino", delivered: "Entregado", cancelled: "Cancelado" };
function logMiss(text, reason) { try { console.log(JSON.stringify({ evt: "avia_miss", text: str(text, 200), reason, at: new Date().toISOString() })); } catch {} }
function resolveInCart(cart, q) {
  if (cart[q]) return q;
  const n = norm(q); const ids = Object.keys(cart);
  const m = ids.filter((id) => norm(CAT[id].name).includes(n) || n.includes(norm(CAT[id].short)));
  if (m.length === 1) return m[0];
  const r = resolve(q); return r.item && cart[r.item.id] ? r.item.id : null;
}
function orderMinutes(st, now) { const w = st.order.when; return w && w !== "asap" ? C.toMin(w) : C.localParts(TZ, now).minutes; }

function deals(st, now) {
  const at = orderMinutes(st, now); const cur = total(st.cart);
  const hs = C.promoStatus(HAPPY, TZ, now);
  const combos = comboDefs().map((c) => { const sep = c.parts.length ? partsPrice(c.parts) : null; return { id: c.id, name: c.name, price: money(c.price), includes: c.note, available_now: comboAvailable(c, now, at), separately: sep ? money(sep) : undefined, saving: sep && sep > c.price ? money(sep - c.price) : undefined, compared_with: c.parts.length ? "una burger Hércules + papas Aviator + gaseosa 500 ml por separado" : undefined }; });
  const hints = [];
  for (const c of comboDefs()) {
    if (!comboAvailable(c, now, at)) continue;
    const r = swapCombo(st.cart, c); if (!r) continue;
    const after = total(r.cart);
    if (after >= cur && !r.missing.length) continue;
    const adds = r.missing.map((p) => CAT[p].name).join(" y ");
    if (r.missing.length) hints.push({ type: "almost_combo", combo_id: c.id, text: after > cur ? `Por ${money(after - cur)} más pasás a ${c.name} y te suma ${adds}.` : `Pasando a ${c.name} pagás ${money(cur - after)} menos y encima te suma ${adds}.`, total_if_accepted: money(after) });
    else hints.push({ type: "switch_to_combo", combo_id: c.id, text: `Con ${c.name} pagás ${money(cur - after)} menos por lo mismo.`, total_if_accepted: money(after) });
  }
  if (happyActiveAt(now, at) && Object.keys(st.cart).some((id) => CAT[id].size)) hints.push({ type: "promo_of_the_day", text: `Happy Lunch activo: hamburguesa + papas + chopp o gaseosa a ${money(HAPPY.price)}.`, applies_to: Object.keys(st.cart).filter((id) => CAT[id].size).map((id) => CAT[id].name) });
  return { today: { happy_lunch: hs.label }, combos, para_compartir: D.combos.filter((c) => c.share).map((c) => ({ id: c.id, name: c.name, price: money(c.price), note: c.note })), hints, cart_total: money(cur), rule: "Citá total_if_accepted tal cual. No sumes vos." };
}
function upsell(st, now) {
  const d = deals(st, now).hints.find((h) => h.type === "switch_to_combo" || h.type === "almost_combo");
  if (d) return { type: "combo", ...d };
  const ids = Object.keys(st.cart);
  const mains = ids.filter((id) => CAT[id].kind === "main").reduce((a, id) => a + st.cart[id], 0);
  if (!mains) return null; // never suggest a main to someone who only has drinks/sides
  if (!ids.some((id) => CAT[id].kind === "drink")) { const dr = mains >= 3 ? CAT["jugo-jarra"] : CAT["gaseosa-500"]; return { type: "drink", item: brief(dr), text: `¿Le sumamos ${dr.name} (${money(dr.price)})?` }; }
  if (ids.some((id) => CAT[id].size) && !ids.some((id) => CAT[id].kind === "side")) return { type: "addon", item: brief(CAT["papas-aviator"]), text: `¿Unas Papas fritas Aviator (${money(15)}) para acompañar?` };
  if (ids.some((id) => CAT[id].cat === "wings")) return { type: "addon", item: brief(CAT["extra-salsa"]), text: `¿Una salsa extra (${money(5)}) para las alitas?` };
  return null;
}
function setDetails(st, input, now) {
  const o = st.order; const errors = [];
  const before = JSON.stringify(o);
  if (input.service) { if (input.service === "delivery" && !D.config.delivery) errors.push("Por ahora tomamos pedidos para recoger en la sucursal (delivery por confirmar)."); else if (["pickup", "delivery"].includes(input.service)) o.service = input.service; }
  if (input.branch) { const b = findBranch(input.branch); if (b) o.branch = b.id; else errors.push(`No tenemos la sucursal "${str(input.branch, 40)}". Opciones: ${D.branches.map((x) => x.name).join(", ")}.`); }
  if (input.address) o.address = str(input.address, 200);
  if (input.reference) o.reference = str(input.reference, 200);
  if (input.when) {
    const w = norm(input.when);
    const asap = /^(asap|ya|ahora|lo antes posible|cuanto antes|ahorita)$/.test(w);
    const m = String(input.when).match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
    let hhmm = null;
    if (m) { let h = +m[1]; const mm = m[2] || "00"; if (/pm/i.test(m[3] || "") && h < 12) h += 12; if (h < 24 && +mm < 60) hhmm = `${String(h).padStart(2, "0")}:${mm}`; }
    if (asap) o.when = "asap";
    else if (hhmm) { if (C.toMin(hhmm) < C.localParts(TZ, now).minutes) errors.push("Esa hora ya pasó. ¿Para qué hora lo querés?"); else o.when = hhmm; }
    else errors.push("La hora debe ser 'asap' o HH:MM.");
  }
  if (input.name) o.name = str(input.name, 60);
  if (input.phone) { const p = normPhone(input.phone); if (p) o.phone = p; else errors.push("El WhatsApp debe tener 8 dígitos y empezar con 6 o 7."); }
  if (input.payment && ["efectivo", "qr", "tarjeta"].includes(input.payment)) o.payment = input.payment;
  if (input.notes) o.notes = str(input.notes, 200);
  if (JSON.stringify(o) !== before && st.stage === "awaiting_confirmation") { st.stage = "browsing"; st.token = null; }
  const { missing, errors: hourErrors } = orderProblems(st, now);
  return { saved: o, errors: [...errors, ...hourErrors], missing, next: missing[0] ? `Preguntá: ${missing[0]}` : "Llamá a prepare_order." };
}
function readback(st) {
  const o = st.order; const b = D.branches.find((x) => x.id === o.branch);
  const L = ["✈️ PLAN DE VUELO", ""];
  lines(st.cart).forEach((l) => L.push(`${l.qty}× ${l.name}`.padEnd(30, " ") + money(l.total)));
  L.push("", "TOTAL".padEnd(30, " ") + money(total(st.cart)), "");
  L.push(`${o.service === "delivery" ? "Delivery" : "Para recoger"} · Aviator ${b.name}`);
  if (o.service === "delivery") L.push(o.address || "📍 Pin compartido");
  L.push(`Hora: ${o.when === "asap" ? "lo antes posible" : o.when}`, `A nombre de: ${o.name} · ${o.phone}`);
  if (o.notes) L.push(`Nota: ${o.notes}`);
  return L.join("\n");
}
async function placeOrder(st, token, ctx) {
  const emit = ctx.emit || (() => {}); const now = ctx.now || new Date();
  // Idempotent: a repeated yes / repeated call returns the same order, never a second one.
  if (st.placed && st.placed.token === token) { replayOrder(st, emit); return { ok: true, duplicate: true, code: st.placed.id, note: "Ya estaba confirmado: decile que toque el botón de WhatsApp." }; }
  if (ctx.guard && !ctx.guard.allowPlace) return { error: "Todavía no confirmó. Mostrá el resumen y esperá un sí explícito." };
  if (st.stage !== "awaiting_confirmation" || !st.token || token !== st.token || tokenFor(st) !== token) return { error: "El pedido cambió o no fue preparado. Llamá a prepare_order de nuevo." };
  const { missing, errors } = orderProblems(st, now);
  if (missing.length || errors.length) { st.stage = "browsing"; st.token = null; return { error: "Faltan datos o hay un problema.", missing, errors }; }
  const b = D.branches.find((x) => x.id === st.order.branch);
  let code = "AV-" + token.slice(0, 5).toUpperCase().replace(/[01IOL]/g, "X"), tot = total(st.cart), track = null;
  if (ctx.backend) {
    const o = st.order;
    const r = await ctx.backend.placeOrder({ client_ref: `avia-${token}-${o.phone}`, channel: "avia", store: b.id, service: o.service, customer_name: o.name, customer_phone: "+591" + o.phone,
      address: o.address || null, reference: o.reference || null, lat: o.location ? o.location.lat : null, lng: o.location ? o.location.lng : null,
      scheduled_for: o.when === "asap" ? null : o.when, notes: [o.notes, o.payment ? `Pago: ${o.payment}` : ""].filter(Boolean).join(" · ") || null,
      items: Object.entries(st.cart).map(([id, qty]) => ({ id, qty })) });
    if (r && r.ok) { code = r.data.code; tot = +r.data.total; track = r.data.tracking_token; }
    else if (r && r.business) { st.stage = "browsing"; st.token = null; return { error: BUSINESS_ES(r.code), instruction: "Explicale el motivo y ofrecé una alternativa (otra sucursal, quitar el producto)." }; }
    else console.log(JSON.stringify({ evt: "avia_backend_unreachable", code }));
  }
  const text = waMessage(st, b, { code, total: tot, track: track ? trackUrl(track) : null });
  const entry = { id: code, at: now.getTime(), branch: b.id, service: st.order.service, cart: { ...st.cart }, track };
  st.placed = { token, id: code, url: waUrl(b.whatsapp, text), total: tot, branch: b.name, track };
  st.stage = "placed"; st.history = [entry, ...st.history].slice(0, 3);
  emit({ type: "order", id: code, url: st.placed.url, track: track ? trackUrl(track) : null, branch: `Aviator ${b.name}`, total: tot, entry });
  return { ok: true, code, total: money(tot), branch: b.name, instruction: "Decile que toque el botón verde para enviarlo por WhatsApp a la sucursal. No pegues links." };
}
function replayOrder(st, emit) { const p = st.placed; emit({ type: "order", id: p.id, url: p.url, track: p.track ? trackUrl(p.track) : null, branch: `Aviator ${p.branch}`, total: p.total }); }
const BUSINESS_ES = (code) => {
  const c = String(code || "");
  if (c.startsWith("sold_out:")) return `Se nos acabó ${c.split(":")[1]} en esa sucursal.`;
  return ({ store_paused: "Esa sucursal pausó los pedidos por un rato.", delivery_unavailable: "El delivery no está disponible ahora.", pickup_unavailable: "Esa sucursal no está tomando pedidos para recoger ahora.", invalid_phone: "El número de WhatsApp no es válido.", missing_address: "Falta la dirección.", rate_limited: "Hubo varios pedidos seguidos con ese número. Hay que esperar unos minutos.", customer_blocked: "No se pudo registrar el pedido; hay que hablar con la sucursal." })[c] || "La sucursal no pudo aceptar el pedido.";
};

/* ---------------- compact menu index for the prompt ---------------- */
function menuIndex() {
  const by = {};
  for (const it of Object.values(CAT)) (by[CAT_NAME[it.cat] || it.cat] ||= []).push(`${it.id}=${it.short}${it.size ? "" : ""} ${it.price}${it.veg && it.kind === "main" ? " (sin carne)" : ""}`);
  return Object.entries(by).map(([k, v]) => `${k}: ${v.join("; ")}`).join("\n");
}

module.exports = { TOOLS, openaiTools, runTool, sanitizeState, isYes, search, resolve, SYNONYMS, menuIndex, deals, total, cartView, tokenFor, waMessage, STATUS_ES, HAPPY, norm };
