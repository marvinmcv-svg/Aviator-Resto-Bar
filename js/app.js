/* Aviator · site script: rendering, carousel, cart, WhatsApp funnel, live open/closed, AvIA chat + voice. */
(function () {
  "use strict";
  const D = window.AVIATOR, CFG = window.AVIATOR_CONFIG || {}, C = window.AVIATOR_CORE;
  const TZ = D.config.timezone, CUR = D.config.currency;
  const CAT = D.catalog();
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => C.money(n, CUR);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const icon = (id, cls = "") => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const sstore = { get(k, d) { try { const v = sessionStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const waUrl = (num, text) => `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
  const branchById = (id) => D.branches.find((b) => b.id === id);
  const fmtPhone = (d) => String(d).replace(/^591/, "").replace(/(\d{4})(\d{4})/, "$1-$2");

  /* ---------------- toast ---------------- */
  let toastT;
  function toast(html) { const t = $("#toast"); t.innerHTML = html; t.classList.add("is-on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("is-on"), 2600); }

  /* ---------------- cart (shared with AvIA) ---------------- */
  let cart = sanitizeCart(store.get("aviator.cart", {}));
  function sanitizeCart(c) { const o = {}; for (const [id, q] of Object.entries(c || {})) if (CAT[id]) o[id] = Math.max(1, Math.min(50, q | 0)); return o; }
  const cartCount = () => Object.values(cart).reduce((a, b) => a + b, 0);
  const cartTotal = () => Object.entries(cart).reduce((a, [id, q]) => a + CAT[id].price * q, 0);
  const cartLines = () => Object.entries(cart).map(([id, q]) => ({ id, qty: q, name: CAT[id].name, price: CAT[id].price, total: CAT[id].price * q }));
  function setCart(next, opts = {}) {
    cart = sanitizeCart(next); store.set("aviator.cart", cart); renderCartUI();
    if (opts.bump) $$("[data-count]").forEach((b) => { b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump"); });
  }
  function addToCart(id, qty = 1) {
    if (!CAT[id]) return;
    const n = { ...cart }; n[id] = Math.min(50, (n[id] || 0) + qty);
    setCart(n, { bump: true });
    toast(`<b>+${qty}</b> ${esc(CAT[id].name)} · ${money(cartTotal())}`);
  }
  function renderCartUI() {
    const n = cartCount();
    $$("[data-count]").forEach((b) => { b.textContent = n; b.hidden = !n; });
    const mc = $("#mbarCart"); mc.hidden = !n; $("span", mc).textContent = `${n} · ${money(cartTotal())}`;
    const body = $("#drawerBody");
    body.innerHTML = n ? cartLines().map((l) => `
      <div class="cline"><div class="cline__name">${esc(l.name)}<small>${money(l.price)} c/u</small></div>
      <div class="qty"><button data-q="-1" data-id="${l.id}" aria-label="Quitar uno">−</button><span>${l.qty}</span><button data-q="1" data-id="${l.id}" aria-label="Sumar uno">+</button></div>
      <div class="cline__price">${money(l.total)}</div></div>`).join("")
      : `<div class="empty"><b>Tu bodega está vacía</b>Sumá algo de la carta con el <strong>+</strong> o pedile a AvIA que lo arme por vos.<br><br><a class="btn btn--primary" href="#menu" data-close-drawer>Ver la carta</a></div>`;
    $("#drawerTotal").textContent = money(cartTotal());
    $("#drawerGo").hidden = !n;
    if (typeof funnelPreview === "function") funnelPreview();
    if (funnel.step === 2) renderStep2Cart();
  }
  document.addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]"); if (add) { e.preventDefault(); addToCart(add.dataset.add); }
    const q = e.target.closest("[data-q]");
    if (q) { const n = { ...cart }; n[q.dataset.id] = (n[q.dataset.id] || 0) + +q.dataset.q; if (n[q.dataset.id] <= 0) delete n[q.dataset.id]; setCart(n); }
    if (e.target.closest("[data-open-cart]")) openDrawer();
    if (e.target.closest("[data-close-drawer]")) closeDrawer();
    if (e.target.closest("[data-open-chat]")) { e.preventDefault(); closeMnav(); openChat(); }
    const tab = e.target.closest("[data-tab]"); if (tab) setTimeout(() => selectTab(tab.dataset.tab), 0);
  });

  /* drawer */
  let lastFocus;
  function openDrawer() { lastFocus = document.activeElement; $("#drawer").classList.add("is-open"); $("#scrim").classList.add("is-open"); $("#drawerClose").focus(); updateBars(); }
  function closeDrawer() { $("#drawer").classList.remove("is-open"); $("#scrim").classList.remove("is-open"); if (lastFocus) lastFocus.focus(); updateBars(); }
  $("#drawerClose").onclick = closeDrawer; $("#scrim").onclick = closeDrawer;
  $("#drawerGo").onclick = () => { closeDrawer(); funnel.intent = funnel.intent || "pickup"; goStep(2); };
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if ($("#drawer").classList.contains("is-open")) closeDrawer(); else if ($("#chat").classList.contains("is-open")) closeChat(); else closeMnav(); } });

  /* ---------------- live status ---------------- */
  const happy = D.weekly[0];
  function statuses() { return D.branches.map((b) => ({ b, s: C.branchStatus(b, TZ) })); }
  function openCount() { const st = statuses(); const known = st.filter((x) => x.s.state !== "unknown"); return { open: st.filter((x) => x.s.state === "open" || x.s.state === "closing").length, known: known.length, total: st.length, st }; }

  /* ---------------- ticker ---------------- */
  function renderTicker() {
    const hs = C.promoStatus(happy, TZ);
    const items = [
      `ATIS SCZ ${C.localParts(TZ).hhmm} · <b>${openCount().open} de ${D.branches.length}</b> hangares abiertos`,
      `Burgers Hércules desde <b>${money(49)}</b> · Boeing 210 g a <b>${money(61)}</b>`,
      hs.state === "on" ? `<b>Happy Lunch ${money(49)}</b> en vuelo: hoy hasta las 16:00` : `<b>Happy Lunch ${money(49)}</b> · lunes a viernes 11:30–16:00`,
      `Alitas con <b>10 salsas</b> · de Sweet a Hiroshima 🔥`,
      `Pedí por WhatsApp o con <b>AvIA ✨</b>, tu copiloto`,
    ];
    const one = items.map((t) => `<span class="ticker__item">${icon("i-plane")}<span>${t}</span></span>`).join("");
    $("#ticker").innerHTML = one + one.replace(/<span class="ticker__item">/g, '<span class="ticker__item" aria-hidden="true">');
  }

  /* ---------------- header ---------------- */
  const hdr = $("#hdr");
  function onScroll() { hdr.classList.toggle("is-solid", scrollY > parseInt(getComputedStyle(document.documentElement).getPropertyValue("--tick")) + 10); updateBars(); }
  addEventListener("scroll", onScroll, { passive: true });
  const mnav = $("#mnav");
  function closeMnav() { mnav.classList.remove("is-open"); $("#burger").setAttribute("aria-expanded", "false"); }
  $("#burger").onclick = () => { mnav.classList.add("is-open"); $("#burger").setAttribute("aria-expanded", "true"); $("#mnavClose").focus(); };
  $("#mnavClose").onclick = closeMnav;
  $$("a", mnav).forEach((a) => a.addEventListener("click", closeMnav));
  function renderLive() {
    const { open, total, st } = openCount();
    const anyUnknown = st.some((x) => x.s.state === "unknown");
    $("#liveCount").innerHTML = `<span class="dot ${open ? "" : "dot--off"}"></span><span>${open} de ${total} abiertas</span>`;
  }

  /* ---------------- hero: torre de control ---------------- */
  const hero = $(".hero");
  // HUD compass ticks
  (function ticks() {
    const g = $(".hud__ticks"); let h = "";
    for (let a = 0; a < 360; a += 10) { const r1 = a % 30 === 0 ? 240 : 246, rad = (a * Math.PI) / 180; h += `<line class="${a % 90 === 0 ? "major" : ""}" x1="${300 + r1 * Math.cos(rad)}" y1="${300 + r1 * Math.sin(rad)}" x2="${300 + 254 * Math.cos(rad)}" y2="${300 + 254 * Math.sin(rad)}"/>`; }
    g.innerHTML = h;
  })();
  // throttle up: the propeller spins up while a CTA is hovered or focused
  $$("[data-throttle]").forEach((b) => {
    const on = () => hero.classList.add("is-throttle"), off = () => hero.classList.remove("is-throttle");
    b.addEventListener("mouseenter", on); b.addEventListener("mouseleave", off); b.addEventListener("focus", on); b.addEventListener("blur", off);
  });
  // subtle parallax on the stage
  const stage = $(".hero__stage");
  if (!reduced && matchMedia("(pointer:fine)").matches) hero.addEventListener("pointermove", (e) => {
    const r = hero.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    stage.style.transform = `translate3d(${x * -14}px, ${y * -10}px, 0) rotateX(${y * 4}deg) rotateY(${x * -5}deg)`;
  });
  // split-flap departures board: today's deals with live status
  const FLAP = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-";
  function flapHTML(text, cls = "") { return `<span class="flap ${cls}">${[...text].map((c) => c === " " ? '<b class="sp"> </b>' : `<b>${esc(c)}</b>`).join("")}</span>`; }
  function flipIn(root) {
    if (reduced) return;
    $$(".flap b:not(.sp)", root).forEach((b, i) => {
      const final = b.textContent; let n = 6 + (i % 7);
      const t = setInterval(() => { b.textContent = n-- > 0 ? FLAP[(Math.random() * FLAP.length) | 0] : final; if (n < 0) clearInterval(t); }, 45);
    });
  }
  function boardRows() {
    const hs = C.promoStatus(happy, TZ); const anyOpen = openCount().open > 0;
    const hst = hs.state === "on" ? ["go", "Embarcando"] : hs.state === "later" ? ["ok", `Hoy ${happy.from}`] : ["off", hs.label.replace(/^Vuelve /, "").replace(/ a las.*/, "")];
    const ontime = anyOpen ? ["ok", "A tiempo"] : ["off", "En tierra"];
    return [
      { code: "AV049", dest: "HAPPY LUNCH", det: "Burger + papas + chopp · Lun–Vie", price: CAT["happy-lunch"].price, st: hst, add: "happy-lunch" },
      { code: "AV061", dest: "BOEING 210G", det: "Cualquier burger, tamaño Boeing", price: 61, st: ontime, tab: "boeing" },
      { code: "AV034", dest: "ALITAS X6", det: "10 salsas · de Sweet a Hiroshima", price: CAT["alitas-6"].price, st: ontime, add: "alitas-6" },
      { code: "AV139", dest: "FULL RACK BBQ", det: "1 kg de costillas · para 2", price: CAT["full-rack"].price, st: ontime, add: "full-rack" },
      { code: "AV210", dest: "ALL-ABOARD", det: "Picada para 6 tripulantes", price: CAT["all-aboard"].price, st: ontime, add: "all-aboard" },
    ];
  }
  let boardKey = "";
  function renderBoard(force) {
    const rows = boardRows(); const key = JSON.stringify(rows.map((r) => r.st));
    if (!force && key === boardKey) return; boardKey = key;
    $("#board").innerHTML = rows.map((r) => `<li><button type="button" class="brow" ${r.add ? `data-add="${r.add}"` : `data-tab="${r.tab}" data-go="#menu"`} aria-label="${esc(r.dest)}: ${esc(r.det)}, ${money(r.price)}, ${esc(r.st[1])}">
      <span class="code">${flapHTML(r.code, "flap--y")}</span><span>${flapHTML(r.dest)}</span><span class="det">${esc(r.det)}</span><span>${flapHTML(String(r.price), "flap--y")}</span><span><span class="st-b st-b--${r.st[0]}">${esc(r.st[1])}</span></span></button></li>`).join("");
    flipIn($("#board"));
  }
  $("#board").addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) $(b.dataset.go).scrollIntoView({ behavior: reduced ? "auto" : "smooth" }); });
  function clocks() { const t = C.localParts(TZ).hhmm; $("#heroClock").textContent = t; $("#boardClock").textContent = t; }
  renderBoard(true);
  // flip the board again when it scrolls into view
  new IntersectionObserver(([en], io) => { if (en.isIntersecting) { renderBoard(true); io.disconnect(); } }, { threshold: .3 }).observe($(".board"));

  /* ---------------- order box ---------------- */
  const SERVICES = D.config.delivery
    ? [["delivery", "Delivery", "i-scooter"], ["pickup", "Para recoger", "i-store"]]
    : [["pickup", "Para recoger", "i-store"], ["dinein", "Reservar mesa", "i-table"]];
  let obIntent = SERVICES[0][0];
  $("#obSeg").innerHTML = SERVICES.map(([id, l, ic], i) => `<button type="button" aria-pressed="${i === 0}" data-intent="${id}">${icon(ic)}${l}</button>`).join("");
  $("#obSeg").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; obIntent = b.dataset.intent; $$("button", $("#obSeg")).forEach((x) => x.setAttribute("aria-pressed", x === b)); });
  function branchOptions(sel) {
    return D.branches.map((b) => { const s = C.branchStatus(b, TZ); return `<option value="${b.id}" ${sel === b.id ? "selected" : ""}>${esc(b.name)} · ${esc(s.state === "open" ? "Abierto" : s.label)}</option>`; }).join("");
  }
  function renderOrderbox() {
    const v = $("#obBranch").value; $("#obBranch").innerHTML = branchOptions(v || D.branches[0].id);
    passDest();
    const { open, total, st } = openCount();
    if (open) $("#obStatus").innerHTML = `<span class="dot"></span><span><b>${open} de ${total}</b> sucursales abiertas ahora</span>`;
    else { const nx = st.find((x) => x.s.state === "opens") || st.find((x) => x.s.state === "closed"); $("#obStatus").innerHTML = `<span class="dot dot--off"></span><span>${esc(nx ? nx.s.label : "Consultá el horario por WhatsApp")}</span>`; }
  }
  const CODES = { equipetrol: "EQP", "contenedores-norte": "CTN" };
  function passDest() { const b = branchById($("#obBranch").value) || D.branches[0]; $("#passCode").textContent = CODES[b.id] || b.name.slice(0, 3).toUpperCase(); $("#passDest").textContent = `Aviator ${b.name}`; }
  $("#obBranch").addEventListener("change", passDest);
  $("#orderbox").addEventListener("submit", (e) => { e.preventDefault(); funnel.intent = obIntent; funnel.branch = $("#obBranch").value; renderIntents(); goStep(2); $("#pedir").scrollIntoView({ behavior: reduced ? "auto" : "smooth" }); });
  $$("[data-start]").forEach((a) => a.addEventListener("click", () => { if (funnel.step === 1) renderIntents(); }));

  /* ---------------- rails ---------------- */
  function railSetup(id) {
    const r = document.getElementById(id); if (!r) return;
    const prev = $(`[data-rail-prev="${id}"]`), next = $(`[data-rail-next="${id}"]`);
    const step = () => Math.max(260, r.clientWidth * .7);
    prev && (prev.onclick = () => r.scrollBy({ left: -step(), behavior: "smooth" }));
    next && (next.onclick = () => r.scrollBy({ left: step(), behavior: "smooth" }));
    const upd = () => { if (prev && prev.classList.contains("rail-btn")) { prev.hidden = r.scrollLeft < 10; next.hidden = r.scrollLeft + r.clientWidth >= r.scrollWidth - 10; } };
    r.addEventListener("scroll", upd, { passive: true }); addEventListener("resize", upd); upd();
  }
  $("#offersRail").innerHTML = D.offers.map((o) => `<a class="offer" href="${esc(o.href)}" ${o.tab ? `data-tab="${esc(o.tab)}"` : ""}><img src="${esc(o.img)}" width="900" height="900" alt="${esc(o.alt)}" loading="lazy"><span>${esc(o.label)}</span></a>`).join("");
  railSetup("offersRail");
  const gal = [["costillas-chopp", "Costillas BBQ con chopp Paceña"], ["torre-chopp", "La torre-cohete de chopp"], ["burger-camote", "Burger con camotes fritos"], ["steak-nose-art", "Bajo la nariz de tiburón"], ["cocteles", "Cócteles en el hangar"], ["parrilla-mix", "Costillas, alitas y cortes"], ["fachada", "El hangar de la Av. San Martín"], ["torre-chopp-2", "Chopp para el escuadrón"]];
  $("#galRail").innerHTML = gal.map(([s, c]) => `<a class="reel" href="${esc(D.config.instagram)}" target="_blank" rel="noopener"><img src="assets/img/${s}.webp" width="900" height="900" alt="${esc(c)}" loading="lazy"><span>${esc(c)}</span></a>`).join("");
  railSetup("galRail");

  /* ---------------- happy lunch spotlight ---------------- */
  function renderSpot() {
    const s = C.promoStatus(happy, TZ);
    $("#happy-lunch").innerHTML = `<div class="wrap spot__grid">
      <div class="spot__img reveal">${s.state === "on" ? '<span class="today-tag">Hoy · en vuelo</span>' : ""}<img src="assets/img/combo-happy-lunch.webp" width="720" height="540" alt="Burgers con papas rizadas y jugo" loading="lazy"></div>
      <div class="reveal">
        <p class="eyebrow">Promo del mediodía</p>
        <h2 class="display" id="hlTitle">Happy <span class="hl">Lunch</span></h2>
        <p class="spot__lede">${esc(happy.desc)} De lunes a viernes, de 11:30 a 16:00.</p>
        <div class="chips">${["Lun", "Mar", "Mié", "Jue", "Vie"].map((d, i) => `<span class="chip ${C.localParts(TZ).day === i + 1 ? "chip--on" : ""}">${d}</span>`).join("")}<span class="chip">${esc(s.label)}</span></div>
        <div class="price"><span class="price__cur">Bs</span><span class="price__num">${happy.price}</span></div>
        <div class="ctas"><button class="btn btn--accent btn--lg" data-add="happy-lunch">Sumar Happy Lunch</button><a class="btn btn--ghost btn--lg" href="#menu" data-tab="hercules">Ver burgers</a></div>
      </div></div>`;
  }

  /* ---------------- menu ---------------- */
  let size = "hercules", tab = "burgers";
  const TABS = [["burgers", "Burgers"], ...D.menu.filter((c) => !c.size).map((c) => [c.id, c.name])];
  function selectTab(t) {
    if (t === "hercules" || t === "boeing") { size = t; t = "burgers"; }
    if (!TABS.some(([id]) => id === t)) return;
    tab = t; renderMenu();
  }
  function renderMenu() {
    $("#coins").hidden = tab !== "burgers";
    $("#coins").innerHTML = D.menu.filter((c) => c.size).map((c) => { const [lbl, g] = D.sizes[c.size].split(" · "); return `<button class="coin" aria-pressed="${size === c.size}" data-size="${c.size}"><b>${parseInt(g)}<small>g</small></b><span>${esc(lbl)}<small>${money(c.items[0].price)} cualquier burger</small></span></button>`; }).join("");
    $("#tabs").innerHTML = TABS.map(([id, n]) => `<button class="tab" role="tab" aria-selected="${tab === id}" data-t="${id}">${esc(n)}</button>`).join("");
    const cat = tab === "burgers" ? D.menu.find((c) => c.size === size) : D.menu.find((c) => c.id === tab);
    $("#menuNote").hidden = !cat.note; $("#menuNote").textContent = cat.note ? "✈ " + cat.note : "";
    $("#mlist").innerHTML = cat.items.map((it) => `<li class="mitem"><div class="mitem__main"><div class="mitem__name">${esc(it.name)}${it.veg ? '<span class="tag tag--veg">Sin carne</span>' : ""}${it.hot ? '<span class="tag tag--hot">Nuevo</span>' : ""}</div>${it.desc ? `<p class="mitem__desc">${esc(it.desc)}</p>` : ""}</div><span class="mitem__price"><small>Bs</small> ${it.price}</span><button class="plus" data-add="${it.id}" aria-label="Sumar ${esc(CAT[it.id].name)}">${icon("i-plus")}</button></li>`).join("");
    const many = cat.items.length > 6;
    $("#mlist").dataset.collapsed = many ? "true" : "false";
    $("#more").textContent = `Ver los ${cat.items.length} ↓`; $("#more").style.display = many && matchMedia("(max-width:860px)").matches ? "flex" : "none";
  }
  $("#coins").addEventListener("click", (e) => { const b = e.target.closest("[data-size]"); if (b) { size = b.dataset.size; renderMenu(); } });
  $("#tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) { tab = b.dataset.t; renderMenu(); } });
  $("#tabs").addEventListener("keydown", (e) => { if (!/Arrow(Left|Right)/.test(e.key)) return; const i = TABS.findIndex(([id]) => id === tab); tab = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length][0]; renderMenu(); $(`[data-t="${tab}"]`).focus(); });
  $("#more").onclick = () => { $("#mlist").dataset.collapsed = "false"; $("#more").style.display = "none"; };
  function renderAddons() {
    const cards = D.addons.map((g) => `<div class="acard reveal"><h3>${esc(g.name)}</h3><p>${esc(g.note || (g.kind === "side" ? "Para acompañar lo que pidas" : "Sumale lo tuyo"))}</p><div class="achips">${g.items.map((a) => a.id ? `<button class="achip" data-add="${a.id}">${esc(a.name)} <b>+${a.price}</b></button>` : `<span class="achip">${esc(a.name)}${a.hot ? " 🔥" : ""}</span>`).join("")}</div></div>`);
    cards.push(`<div class="acard reveal"><h3>Bebidas</h3><p>Gaseosas, jugos naturales de temporada</p><div class="achips">${D.drinks.map((d) => `<button class="achip" data-add="${d.id}">${esc(d.name)} <b>+${d.price}</b></button>`).join("")}</div></div>`);
    $("#addons").innerHTML = cards.join("");
  }

  /* ---------------- combos + featured ---------------- */
  function renderCombos() {
    $("#combos").innerHTML = D.combos.map((c) => `<article class="ccard ${c.star ? "ccard--star" : ""} reveal">
      <div class="ccard__img">${c.img ? `<img src="${esc(c.img)}" width="720" height="540" alt="${esc(c.name)}" loading="lazy">` : `<div class="ccard__type"><div><strong>${esc(c.name)}</strong><small>${esc(c.note)}</small></div></div>`}
      ${c.star ? '<span class="tag">Favorito</span>' : c.share ? '<span class="tag tag--hot">Para compartir</span>' : ""}</div>
      <div class="ccard__body"><h3>${esc(c.name)}</h3><p>${esc(c.note)}</p><div class="ccard__foot"><span class="ccard__price"><small>Bs</small> ${c.price}</span><button class="plus plus--cream" data-add="${c.id}" aria-label="Sumar ${esc(c.name)}">${icon("i-plus")}</button></div></div></article>`).join("");
    $("#featured").innerHTML = D.featured.map((f) => { const it = CAT[f.ref]; const price = it ? it.price : f.price; return `<article class="fcard reveal"><img src="${esc(f.img)}" width="900" height="900" alt="${esc(f.name)}" loading="lazy"><div class="fcard__body"><span class="fcard__tag">${esc(f.tag)}</span><h3>${esc(f.name)}</h3><p>${esc(f.desc)}</p><div class="ccard__foot"><span class="ccard__price"><small>Bs</small> ${price}</span>${it ? `<button class="plus plus--cream" data-add="${it.id}" aria-label="Sumar ${esc(f.name)}">${icon("i-plus")}</button>` : `<a class="btn btn--cream btn--sm" href="#menu" data-tab="${esc(f.tab)}">Elegir burger</a>`}</div></div></article>`; }).join("");
  }

  /* ---------------- branches ---------------- */
  const ST_CLASS = { open: "st--open", closing: "st--closing", opens: "st--opens", closed: "st--closed", unknown: "st--unknown" };
  function renderBranches() {
    const now = C.localParts(TZ); const { open, total } = openCount();
    $("#clockpill").innerHTML = `<span class="dot ${open ? "" : "dot--off"}"></span><span>${now.hhmm} en Santa Cruz · <b>${open} de ${total}</b> abiertas</span>`;
    $("#branches").innerHTML = D.branches.map((b) => { const s = C.branchStatus(b, TZ); return `<article class="bcard">
      ${b.img ? `<div class="bcard__img"><img src="${esc(b.img)}" width="900" height="824" alt="Fachada de Aviator ${esc(b.name)}" loading="lazy"></div>` : ""}
      <div class="bcard__body"><span class="st ${ST_CLASS[s.state]}">${s.state === "open" ? '<span class="dot"></span>' : ""}${esc(s.label)}</span>
      <h3>${esc(b.name)}</h3><p>${esc(b.address)}</p>
      <p><b>Horario:</b> ${b.open ? `todos los días ${esc(b.open)} – ${esc(C.fmtClose(b.close))}` : "por confirmar, consultá por WhatsApp"}</p>
      <div class="perks">${(b.perks || []).map((p) => `<span>${esc(p)}</span>`).join("")}</div>
      <div class="bcard__links"><a class="btn btn--whatsapp btn--sm" href="${waUrl(b.whatsapp, `¡Hola Aviator ${b.name}! ✈️`)}" target="_blank" rel="noopener">${icon("i-wa")} ${fmtPhone(b.whatsapp)}</a><a class="btn btn--outline btn--sm" href="https://www.google.com/maps/search/?api=1&query=${b.lat},${b.lng}" target="_blank" rel="noopener">Cómo llegar ↗</a></div></div></article>`; }).join("") +
      `<article class="bcard bcard--cta"><p class="eyebrow">Central</p><h3 style="font-size:2rem">¿Dudas?<br>Llamá a la torre</h3><p style="margin:10px 0 18px">Consultas generales, reservas y eventos.</p><div class="bcard__links"><a class="btn btn--accent" href="tel:+${D.config.callCenter}">${icon("i-phone")} ${fmtPhone(D.config.callCenter)}</a><button class="btn btn--ghost" data-open-chat>Preguntar a AvIA</button></div></article>`;
    $("#band").innerHTML = `<div><b>${D.config.delivery ? "Delivery y para recoger" : "Para recoger o para quedarte"}</b>Pedí por WhatsApp a tu sucursal y pasá a recoger, o reservá tu mesa para el partido.</div><a class="btn btn--dark" href="#pedir">Pedir ahora →</a>`;
    $("#footBranches").innerHTML = D.branches.map((b) => `<li><a href="${waUrl(b.whatsapp, `¡Hola Aviator ${b.name}! ✈️`)}" target="_blank" rel="noopener">${esc(b.name)}</a></li>`).join("");
    const eq = D.branches.find((b) => b.open);
    $("#footMeta").textContent = `${eq ? `${eq.name}: todos los días ${eq.open}–${C.fmtClose(eq.close)}` : ""} · Santa Cruz de la Sierra, Bolivia · © ${new Date().getFullYear()} Aviator`;
  }

  /* ---------------- story + feed ---------------- */
  function renderStory() {
    const s = D.story;
    $("#hangar").innerHTML = `<div class="wrap story__grid"><div class="story__media reveal"><img src="${esc(s.img)}" width="900" height="824" alt="El hangar de Aviator en la Av. San Martín al atardecer" loading="lazy"></div>
      <div class="reveal"><p class="eyebrow">${esc(s.eyebrow)}</p><h2 class="display" id="storyTitle">${esc(s.title)} <span class="hl">${esc(s.hl)}</span></h2>
      ${s.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}
      <ul class="timeline">${s.timeline.map((t) => `<li><b>${esc(t.year)}</b>${esc(t.text)}</li>`).join("")}</ul></div></div>`;
    $("#feed").innerHTML = D.feed.map((f) => `<a href="${esc(f.url)}" target="_blank" rel="noopener" aria-label="${esc(f.alt)} (Instagram)"><img src="${esc(f.img)}" width="900" height="900" alt="${esc(f.alt)}" loading="lazy"></a>`).join("");
  }
  /* footer: one open at a time, click outside closes */
  const groups = $$(".fgroup");
  groups.forEach((g) => g.addEventListener("toggle", () => { if (g.open && matchMedia("(min-width:861px)").matches) groups.forEach((o) => o !== g && (o.open = false)); }));
  document.addEventListener("click", (e) => { if (matchMedia("(min-width:861px)").matches && !e.target.closest(".fgroup")) groups.forEach((g) => (g.open = false)); });

  /* ---------------- WhatsApp funnel ---------------- */
  const funnel = { step: 1, intent: null, branch: D.branches[0].id, name: "", phone: "", address: "", reference: "", when: "asap", time: "", note: "", date: "", guests: "", occasion: "", topic: "", clientRef: null, refCart: null, sent: null };
  Object.assign(funnel, sstore.get("aviator.funnel", {}), { step: 1, sent: null });
  const INTENTS = [
    ...(D.config.delivery ? [["delivery", "Delivery", "Te lo llevamos", "i-scooter"]] : []),
    ["pickup", "Para recoger", "Pedís y pasás a buscarlo", "i-store"],
    ["dinein", "Reservar mesa o evento", "Para el partido, cumple o la oficina", "i-table"],
    ["question", "Tengo una consulta", "Horarios, carta, lo que sea", "i-q"],
  ];
  function renderIntents() { $("#intents").innerHTML = INTENTS.map(([id, t, s, ic]) => `<button type="button" class="intent" data-i="${id}" aria-pressed="${funnel.intent === id}">${icon(ic)}<b>${t}</b><span>${s}</span></button>`).join(""); }
  $("#intents").addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) { funnel.intent = b.dataset.i; goStep(2); } });
  const isOrder = () => funnel.intent === "delivery" || funnel.intent === "pickup";
  function goStep(n) {
    funnel.step = n; $("#fmsg").textContent = "";
    $$(".fstep").forEach((s) => s.classList.toggle("is-active", +s.dataset.step === n));
    $$(".steps li").forEach((l, i) => l.classList.toggle("done", i < n));
    $("#fback").hidden = n === 1; $("#fnext").hidden = n === 1 || n === 4;
    if (n === 2) renderStep2(); if (n === 3) renderStep3(); if (n === 4) renderStep4();
    funnelPreview();
  }
  $("#fback").onclick = () => goStep(funnel.step - 1);
  $("#fnext").onclick = () => { const err = validate(funnel.step); if (err) { $("#fmsg").textContent = err; return; } goStep(funnel.step + 1); };
  function renderStep2() {
    const t = $("#s2title"), s = $("#s2");
    if (isOrder()) {
      t.textContent = "Armá tu pedido";
      s.innerHTML = `<div class="fcart" id="fcart"></div><div class="picker"><input class="input" id="pickq" placeholder="Buscá: alitas, boeing, costillas…" aria-label="Buscar en la carta"><div id="picks"></div></div>`;
      renderStep2Cart(); renderPicks("");
      $("#pickq").addEventListener("input", (e) => renderPicks(e.target.value));
    } else if (funnel.intent === "dinein") {
      t.textContent = "Tu reserva";
      s.innerHTML = `<div class="row2"><label class="field"><span>Fecha</span><input class="input" type="date" id="fdate" value="${esc(funnel.date)}"></label><label class="field"><span>Personas</span><input class="input" type="number" min="1" max="200" id="fguests" value="${esc(funnel.guests)}" placeholder="Ej: 8"></label></div>
        <label class="field"><span>Ocasión</span><select class="input" id="focc">${["", "Ver el partido", "Cumpleaños", "Salida de la oficina", "Cita", "Otra"].map((o) => `<option ${funnel.occasion === o ? "selected" : ""} value="${o}">${o || "Elegí una opción"}</option>`).join("")}</select></label>`;
      s.oninput = () => { funnel.date = $("#fdate").value; funnel.guests = $("#fguests").value; funnel.occasion = $("#focc").value; save(); };
    } else {
      t.textContent = "Tu consulta";
      s.innerHTML = `<label class="field"><span>¿Sobre qué?</span><textarea class="input" id="ftopic" rows="4" placeholder="Ej: ¿Tienen opciones vegetarianas?">${esc(funnel.topic)}</textarea></label><button type="button" class="btn btn--cream" data-open-chat>Preguntale ya a AvIA ✨</button>`;
      s.oninput = () => { funnel.topic = $("#ftopic").value; save(); };
    }
  }
  function renderStep2Cart() {
    const el = $("#fcart"); if (!el) return;
    const ls = cartLines();
    el.innerHTML = ls.length ? ls.map((l) => `<div class="fcart__line"><span>${l.qty}× ${esc(l.name)}</span><span class="qty" style="background:transparent;box-shadow:none"><button type="button" data-q="-1" data-id="${l.id}" aria-label="Quitar uno">−</button><button type="button" data-q="1" data-id="${l.id}" aria-label="Sumar uno">+</button> ${money(l.total)}</span></div>`).join("") + `<div class="fcart__total"><span>Total</span><span>${money(cartTotal())}</span></div>` : `<p class="fcart__empty">Tu pedido está vacío. Buscá abajo o sumá desde la carta.</p>`;
  }
  function renderPicks(q) {
    const nq = norm(q);
    const items = Object.values(CAT).filter((it) => !nq || norm(it.name + " " + it.desc).includes(nq)).slice(0, nq ? 30 : 60);
    $("#picks").innerHTML = items.map((it) => `<button type="button" class="pick" data-add="${it.id}"><span>${esc(it.name)}</span><b>+ ${money(it.price)}</b></button>`).join("") || `<p style="padding:8px;opacity:.7">No encontramos eso. Probá con AvIA ✨</p>`;
  }
  const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  function renderStep3() {
    const s = $("#s3"); const del = funnel.intent === "delivery";
    s.innerHTML = `<div class="row2"><label class="field"><span>Tu nombre</span><input class="input" id="fname" autocomplete="given-name" value="${esc(funnel.name)}"></label>
      <label class="field"><span>Tu WhatsApp</span><input class="input" id="fphone" inputmode="tel" autocomplete="tel" placeholder="7xxxxxxx" value="${esc(funnel.phone)}"></label></div>
      <label class="field"><span>Sucursal</span><select class="input" id="fbranch">${branchOptions(funnel.branch)}<option value="central" ${funnel.branch === "central" ? "selected" : ""}>Central · consultas generales</option></select></label>
      ${del ? `<label class="field"><span>Dirección</span><input class="input" id="faddr" autocomplete="street-address" value="${esc(funnel.address)}"></label><label class="field"><span>Referencia</span><input class="input" id="fref" value="${esc(funnel.reference)}" placeholder="Casa verde, portón negro…"></label>` : ""}
      ${isOrder() ? `<div class="field"><span>¿Para cuándo?</span><div class="tchips" id="fwhen"><button type="button" class="tchip" data-w="asap" aria-pressed="${funnel.when === "asap"}">Lo antes posible</button><button type="button" class="tchip" data-w="later" aria-pressed="${funnel.when !== "asap"}">Programar</button><input class="input" type="time" id="ftime" value="${esc(funnel.time)}" style="width:auto;${funnel.when === "asap" ? "display:none" : ""}" aria-label="Hora"></div></div>` : ""}
      <label class="field"><span>Nota (opcional)</span><input class="input" id="fnote" value="${esc(funnel.note)}" placeholder="${isOrder() ? "Salsas de las alitas, sin cebolla…" : "Algo que debamos saber"}"></label>`;
    s.oninput = s.onchange = () => {
      funnel.name = $("#fname").value.trim(); funnel.phone = $("#fphone").value.trim(); funnel.branch = $("#fbranch").value; funnel.note = $("#fnote").value.trim();
      if (del) { funnel.address = $("#faddr").value.trim(); funnel.reference = $("#fref").value.trim(); }
      if ($("#ftime")) funnel.time = $("#ftime").value;
      save(); funnelPreview(); $("#phoneTo").textContent = branchLabel();
    };
    const w = $("#fwhen"); if (w) w.onclick = (e) => { const b = e.target.closest("[data-w]"); if (!b) return; funnel.when = b.dataset.w; $$("[data-w]", w).forEach((x) => x.setAttribute("aria-pressed", x === b)); $("#ftime").style.display = funnel.when === "asap" ? "none" : ""; if (funnel.when !== "asap") $("#ftime").focus(); save(); funnelPreview(); };
  }
  const normPhone = (p) => { const d = String(p).replace(/\D/g, "").replace(/^591/, ""); return /^[67]\d{7}$/.test(d) ? d : null; };
  function validate(step) {
    if (step === 2) {
      if (isOrder() && !cartCount()) return "Sumá al menos un producto para despegar.";
      if (funnel.intent === "dinein" && (!funnel.date || !funnel.guests)) return "Contanos la fecha y cuántas personas vienen.";
      if (funnel.intent === "question" && !funnel.topic.trim()) return "Escribí tu consulta.";
    }
    if (step === 3) {
      if (!funnel.name) return "¿Cómo te llamás?";
      if (!normPhone(funnel.phone)) return "Tu WhatsApp debe tener 8 dígitos y empezar con 6 o 7.";
      if (funnel.intent === "delivery" && !funnel.address) return "Necesitamos tu dirección.";
      if (isOrder() && funnel.when !== "asap" && !/^\d\d:\d\d$/.test(funnel.time)) return "Elegí la hora.";
      if (isOrder() && funnel.branch === "central") return "Para un pedido elegí una sucursal.";
      if (isOrder()) { const e = hoursError(); if (e) return e; }
    }
    return "";
  }
  function hoursError() {
    const b = branchById(funnel.branch); if (!b) return "";
    const now = C.localParts(TZ); const at = funnel.when === "asap" ? now.minutes : C.toMin(funnel.time);
    if (funnel.when !== "asap" && at < now.minutes) return "Esa hora ya pasó. Elegí una más tarde.";
    if (C.isOpenAt(b, at) === false) return `${b.name} está cerrada a esa hora (abre ${b.open} – ${C.fmtClose(b.close)}).`;
    if (cart["happy-lunch"] && !(happy.days.includes(now.day) && at >= C.toMin(happy.from) && at < C.toMin(happy.to))) return "El Happy Lunch es de lunes a viernes de 11:30 a 16:00. Quitalo o cambiá la hora.";
    return "";
  }
  const branchLabel = () => funnel.branch === "central" ? "Aviator · Central" : `Aviator ${branchById(funnel.branch)?.name || ""}`;
  const save = () => { const { step, sent, ...rest } = funnel; sstore.set("aviator.funnel", rest); };
  function buildMessage(extra) {
    const b = branchLabel();
    const L = [];
    if (funnel.intent === "question") L.push(`¡Hola ${b}! ✈️ Tengo una consulta:`, "", funnel.topic || "…");
    else if (funnel.intent === "dinein") L.push(`¡Hola ${b}! ✈️ Quiero reservar una mesa:`, "", `📅 Fecha: ${funnel.date || "…"}`, `👥 Personas: ${funnel.guests || "…"}`, funnel.occasion ? `🎉 Ocasión: ${funnel.occasion}` : "");
    else {
      L.push(`¡Hola ${b}! ✈️ Quiero hacer un pedido ${funnel.intent === "delivery" ? "para *delivery*" : "para *recoger*"}:`, "");
      cartLines().forEach((l) => L.push(`• ${l.qty}× ${l.name} — ${money(l.total)}`));
      L.push("", `*Total: ${money(extra?.total ?? cartTotal())}*`);
      L.push(`🕐 ${funnel.when === "asap" ? "Lo antes posible" : `Para las ${funnel.time || "…"}`}`);
      if (funnel.intent === "delivery") { L.push(`📍 ${funnel.address || "…"}`); if (funnel.reference) L.push(`Ref: ${funnel.reference}`); }
    }
    L.push("", `Nombre: ${funnel.name || "…"}`, `WhatsApp: ${funnel.phone || "…"}`);
    if (funnel.note) L.push(`Nota: ${funnel.note}`);
    if (extra?.code) L.push("", `Pedido *${extra.code}*`, `Seguí tu pedido: ${extra.track}`);
    return L.filter((x, i, a) => !(x === "" && a[i - 1] === "")).join("\n").trim();
  }
  function funnelPreview() { const m = $("#phoneMsg"); if (!m) return; m.innerHTML = `${esc(funnel.intent ? buildMessage() : "Elegí qué necesitás y acá vas a ver tu mensaje armándose en vivo ✍️")}<time>ahora</time>`; }
  function renderStep4() {
    const ord = isOrder();
    $("#s4").innerHTML = `<div class="fcart">${ord ? cartLines().map((l) => `<div class="fcart__line"><span>${l.qty}× ${esc(l.name)}</span><span>${money(l.total)}</span></div>`).join("") + `<div class="fcart__total"><span>Total</span><span>${money(cartTotal())}</span></div>` : `<p style="margin:0">${esc(funnel.intent === "dinein" ? `Reserva para ${funnel.guests} el ${funnel.date}` : funnel.topic)}</p>`}</div>
      <p style="opacity:.8;font-size:.95rem">Se envía a <b>${esc(branchLabel())}</b> por WhatsApp${ord ? " con tu código de pedido para seguirlo en vivo" : ""}.</p>
      <button type="button" class="btn btn--whatsapp btn--lg btn--block" id="fsend">${icon("i-wa")} ${ord ? "Registrar y enviar por WhatsApp" : "Enviar por WhatsApp"}</button><div id="fdone"></div>`;
    $("#fsend").onclick = sendFunnel;
  }
  async function sendFunnel() {
    const btn = $("#fsend"); btn.disabled = true; btn.textContent = "Despegando…";
    const b = branchById(funnel.branch); const to = b ? b.whatsapp : D.config.callCenter;
    let extra = null;
    if (isOrder()) {
      const key = JSON.stringify(cart) + funnel.branch + funnel.phone;
      if (funnel.refCart !== key) { funnel.clientRef = "web-" + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + Math.random().toString(36).slice(2)); funnel.refCart = key; save(); }
      const r = await placeOrderRPC({
        client_ref: funnel.clientRef, channel: "web", store: funnel.branch, service: funnel.intent,
        customer_name: funnel.name, customer_phone: "+591" + normPhone(funnel.phone), address: funnel.address || null, reference: funnel.reference || null,
        lat: null, lng: null, scheduled_for: funnel.when === "asap" ? null : funnel.time, notes: funnel.note || null,
        items: cartLines().map((l) => ({ id: l.id, qty: l.qty })),
      });
      if (r && r.error) { btn.disabled = false; btn.innerHTML = `${icon("i-wa")} Reintentar`; $("#fmsg").textContent = r.error; return; }
      if (r && r.ok) extra = { code: r.code, total: r.total, track: `${CFG.siteUrl}${CFG.trackPath}?t=${r.tracking_token}`, token: r.tracking_token };
      saveHistory({ id: extra?.code || "AV-" + Date.now().toString(36).slice(-5).toUpperCase(), at: Date.now(), branch: funnel.branch, service: funnel.intent, cart: { ...cart }, track: extra?.token || null });
    }
    const url = waUrl(to, buildMessage(extra));
    window.open(url, "_blank", "noopener");
    $("#fdone").innerHTML = `<div class="success" style="margin-top:16px"><span>¡Pedido en pista!</span><strong>${esc(extra?.code || "Enviado")}</strong><p style="margin:6px 0 14px;opacity:.9">${extra ? "Tu pedido quedó registrado. Confirmá el mensaje en WhatsApp." : "Si WhatsApp no se abrió, tocá el botón."}</p><div class="ctas" style="justify-content:center">${extra ? `<a class="btn btn--accent" href="${esc(extra.track)}">📍 Seguir mi pedido</a>` : ""}<a class="btn btn--whatsapp" href="${esc(url)}" target="_blank" rel="noopener">Abrir WhatsApp</a></div></div>`;
    btn.remove();
    if (isOrder()) { setCart({}); funnel.refCart = null; save(); }
  }
  const ERRORS = {
    store_paused: "Esa sucursal pausó los pedidos un ratito. Probá con la otra o escribinos por WhatsApp.",
    delivery_unavailable: "El delivery no está disponible ahora en esa sucursal. Probá para recoger.",
    pickup_unavailable: "Esa sucursal no está tomando pedidos para recoger ahora.",
    invalid_phone: "Revisá tu número de WhatsApp (8 dígitos).", missing_address: "Necesitamos tu dirección.",
    rate_limited: "Hiciste varios pedidos seguidos. Esperá unos minutos o escribinos por WhatsApp.",
    customer_blocked: "No pudimos registrar el pedido. Escribinos por WhatsApp, por favor.",
  };
  async function placeOrderRPC(payload) {
    if (!CFG.supabaseUrl || !CFG.supabaseKey) return null;
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
    try {
      const res = await fetch(`${CFG.supabaseUrl}/rest/v1/rpc/place_order`, { method: "POST", signal: ctl.signal, headers: { apikey: CFG.supabaseKey, Authorization: `Bearer ${CFG.supabaseKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ payload }) });
      const j = await res.json().catch(() => null);
      if (res.ok && j && j.ok) return j;
      const m = String((j && (j.message || j.error)) || "");
      const key = Object.keys(ERRORS).find((k) => m.includes(k));
      if (key) return { error: ERRORS[key] };
      if (m.startsWith("sold_out:")) return { error: `Se nos acabó ${m.split(":")[1]} en esa sucursal. Quitalo o cambiá de sucursal.` };
      if (res.status >= 400 && res.status < 500 && m) return { error: "No pudimos registrar el pedido: " + m };
      return null;
    } catch { return null; } finally { clearTimeout(t); }
  }
  function saveHistory(entry) { const h = store.get("aviator.history", []); h.unshift(entry); store.set("aviator.history", h.slice(0, 3)); }

  /* ---------------- AvIA chat ---------------- */
  const chat = $("#chat"), log = $("#chatLog");
  let msgs = sstore.get("avia.msgs", []), aState = sstore.get("avia.state", {}), busy = false, chatStarted = false;
  function openChat() { chat.classList.add("is-open"); document.body.classList.add("chat-open"); if (!chatStarted) startChat(); setTimeout(() => $("#chatInput").focus(), 200); updateBars(); }
  function closeChat() { chat.classList.remove("is-open"); document.body.classList.remove("chat-open"); stopVoice(); updateBars(); }
  $("#chatClose").onclick = closeChat;
  function startChat() {
    chatStarted = true; log.innerHTML = "";
    msgs.forEach((m) => m.role === "user" ? addMsg("user", m.content) : addMsg("bot", m.content));
    if (!msgs.length) {
      addMsg("bot", "¡Bienvenido a bordo! ✈️ Soy **AvIA**, tu copiloto de Aviator. Te armo el pedido, te cuento las promos o te digo qué sucursal está abierta.");
      const hist = store.get("aviator.history", []);
      chips([...(hist.length ? ["🍔 Lo de siempre"] : []), "¿Qué promos hay hoy?", "Quiero pedir", "¿Qué sucursal está abierta?", "Opciones sin carne"]);
    }
  }
  const mdLite = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").split(/\n{2,}/).map((p) => /^\s*[-•] /m.test(p) ? `<ul>${p.split("\n").filter(Boolean).map((l) => `<li>${l.replace(/^\s*[-•]\s*/, "")}</li>`).join("")}</ul>` : `<p>${p.replace(/\n/g, "<br>")}</p>`).join("");
  function addMsg(who, text) { const d = document.createElement("div"); d.className = `msg msg--${who}`; d.innerHTML = who === "bot" ? mdLite(text) : esc(text); log.appendChild(d); log.scrollTop = log.scrollHeight; return d; }
  function addNode(html) { const d = document.createElement("div"); d.innerHTML = html; const n = d.firstElementChild; log.appendChild(n); log.scrollTop = log.scrollHeight; return n; }
  function chips(opts) { if (!opts || !opts.length) return; const n = addNode(`<div class="qr-chips">${opts.slice(0, 5).map((o) => `<button>${esc(o)}</button>`).join("")}</div>`); n.onclick = (e) => { const b = e.target.closest("button"); if (b) { n.remove(); send(b.textContent); } }; }
  const safeWa = (u) => typeof u === "string" && u.startsWith("https://wa.me/") ? u : null;
  const safeTrack = (u) => { try { const x = new URL(u, location.href); return x.pathname.replace(/\/$/, "") === CFG.trackPath.replace(/\/$/, "") && /^[0-9a-f-]{36}$/i.test(x.searchParams.get("t") || "") ? x.href : null; } catch { return null; } };
  $("#chatForm").addEventListener("submit", (e) => { e.preventDefault(); const v = $("#chatInput").value.trim(); if (v) { $("#chatInput").value = ""; send(v); } });

  async function send(text, channel = "text") {
    if (busy) return; busy = true;
    $$(".qr-chips", log).forEach((c) => c.remove());
    addMsg("user", text); msgs.push({ role: "user", content: text }); msgs = msgs.slice(-20);
    const typing = addNode(`<div class="msg msg--bot"><span class="typing"><i></i><i></i><i></i></span></div>`);
    setVoice(channel === "voice" ? "thinking" : null);
    aState.cart = { ...cart }; aState.history = store.get("aviator.history", []);
    let bubble = null, full = "", cartCard = null;
    try {
      const res = await fetch("/api/avia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: msgs.slice(-16), state: aState, channel }) });
      if (!res.ok || !res.body) throw Object.assign(new Error("http"), { status: res.status });
      const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
          let ev; try { ev = JSON.parse(line); } catch { continue; }
          if (typing.isConnected) typing.remove();
          if (ev.type === "text") { if (!bubble) bubble = addMsg("bot", ""); full += ev.text; bubble.innerHTML = mdLite(full); log.scrollTop = log.scrollHeight; }
          else if (ev.type === "cart") { setCart(ev.cart || {}, { bump: true }); const h = cartCardHTML(); if (cartCard && cartCard.isConnected) cartCard.outerHTML = h, cartCard = log.lastElementChild; else cartCard = addNode(h); bubble = null; }
          else if (ev.type === "options") chips(ev.options);
          else if (ev.type === "readback") { addNode(`<div class="receipt">${esc(ev.summary)}</div>`); bubble = null; }
          else if (ev.type === "location") { const n = addNode(`<div class="chat__actions"><button class="btn btn--primary">📍 Compartir mi ubicación</button></div>`); n.onclick = () => shareLocation(n); }
          else if (ev.type === "order") orderCard(ev);
          else if (ev.type === "track") { const u = safeTrack(ev.url); if (u) addNode(`<div class="chat__actions"><a class="btn btn--accent" href="${esc(u)}">📍 Seguir mi pedido ${esc(ev.code || "")}</a></div>`); }
          else if (ev.type === "handoff") { const u = safeWa(ev.url); if (u) addNode(`<div class="chat__actions"><a class="btn btn--whatsapp" href="${esc(u)}" target="_blank" rel="noopener">${icon("i-wa")} Hablar con ${esc(ev.to || "una persona")}</a></div>`); }
          else if (ev.type === "state") { aState = ev.state || {}; sstore.set("avia.state", aState); }
          else if (ev.type === "error") throw Object.assign(new Error("ev"), { status: ev.kind === "rate" ? 429 : 500 });
        }
      }
      if (typing.isConnected) typing.remove();
      if (full) { msgs.push({ role: "assistant", content: full }); sstore.set("avia.msgs", msgs); if (channel === "voice") speak(full); else setVoice(null); }
      else setVoice(null);
    } catch (err) {
      if (typing.isConnected) typing.remove();
      msgs.pop(); sstore.set("avia.msgs", msgs);
      const s = err.status;
      const t = [503, 404, 501, 405].includes(s) ? "Estoy calentando motores 🛠️ Muy pronto voy a poder tomar tu pedido. Mientras tanto:" : s === 429 ? "Uy, muchas preguntas seguidas. Esperá un minuto y seguimos ✈️" : "Se cortó la conexión con la torre. Probá de nuevo o:";
      addMsg("bot", t); addNode(`<div class="chat__actions"><a class="btn btn--primary" href="#menu" data-close-chat>Ver la carta</a><a class="btn btn--accent" href="#pedir" data-close-chat>Pedir por WhatsApp</a></div>`);
      $$("[data-close-chat]", log).forEach((a) => a.onclick = closeChat);
      setVoice(null);
    } finally { busy = false; }
  }
  function cartCardHTML() { const ls = cartLines(); return `<div class="ccard-chat"><h4>Tu pedido</h4>${ls.length ? ls.map((l) => `<div class="row"><span>${l.qty}× ${esc(l.name)}</span><span>${money(l.total)}</span></div>`).join("") + `<div class="row tot"><span>Total</span><span>${money(cartTotal())}</span></div>` : "<div>Vacío</div>"}</div>`; }
  function orderCard(ev) {
    const u = safeWa(ev.url), tr = ev.track ? safeTrack(ev.track) : null;
    if (ev.entry) saveHistory(ev.entry);
    addNode(`<div class="okcard"><b>Pedido ${esc(ev.id)} listo ✈️</b><span>${esc(ev.branch || "")} · ${money(ev.total)}</span>${u ? `<a class="btn btn--whatsapp" href="${esc(u)}" target="_blank" rel="noopener">${icon("i-wa")} Enviar por WhatsApp a ${esc(ev.branch || "la sucursal")}</a>` : ""}${tr ? `<a class="btn btn--cream" href="${esc(tr)}">📍 Seguir mi pedido</a>` : ""}</div>`);
  }
  function shareLocation(node) {
    if (!navigator.geolocation) { node.remove(); send("No puedo compartir la ubicación, te escribo la dirección"); return; }
    navigator.geolocation.getCurrentPosition((p) => { aState.order = { ...(aState.order || {}), location: { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) } }; sstore.set("avia.state", aState); node.remove(); send("📍 Ubicación compartida"); },
      () => { node.remove(); addMsg("bot", "No pude acceder a tu ubicación. Escribime la dirección y una referencia 🙏"); }, { enableHighAccuracy: true, timeout: 10000 });
  }

  /* ---------------- voice (Web Speech API) ---------------- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, listening = false, wake = null;
  const mic = $("#mic");
  function setVoice(st) {
    const labels = { idle: "Tocá el micro y hablá", listening: "Escuchando…", thinking: "Pensando…", speaking: "Hablando… tocá para interrumpir" };
    const s = st || "idle"; mic.dataset.state = s; $("#voiceStatus").textContent = labels[s];
  }
  if (SR) {
    $("#voicebar").hidden = false;
    mic.onclick = () => { if (speechSynthesis.speaking) { speechSynthesis.cancel(); } if (listening) { rec && rec.stop(); return; } listen(); };
  }
  function listen() {
    rec = new SR(); rec.lang = "es-BO"; rec.interimResults = true; rec.maxAlternatives = 1;
    let final = "";
    rec.onstart = async () => { listening = true; setVoice("listening"); try { wake = await navigator.wakeLock?.request("screen"); } catch {} };
    rec.onresult = (e) => { let interim = ""; for (const r of e.results) (r.isFinal ? (final = r[0].transcript) : (interim += r[0].transcript)); $("#chatInput").value = final || interim; };
    rec.onerror = (e) => { listening = false; setVoice(null); if (e.error === "not-allowed" || e.error === "service-not-allowed") addMsg("bot", "No tengo permiso para el micrófono. Escribime nomás ✍️"); else if (e.error === "language-not-supported") { rec.lang = "es-419"; } };
    rec.onend = () => { listening = false; const t = $("#chatInput").value.trim(); $("#chatInput").value = ""; if (final && t) send(t, "voice"); else setVoice(null); };
    try { rec.start(); } catch {}
  }
  function stopVoice() { try { rec && rec.abort(); } catch {} try { speechSynthesis.cancel(); } catch {} listening = false; setVoice(null); if (wake) { wake.release().catch(() => {}); wake = null; } }
  function speak(text) {
    if (!("speechSynthesis" in window)) { setVoice(null); return; }
    const clean = text.replace(/\*\*/g, "").replace(/https?:\S+/g, "").replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}✈️]/gu, "").replace(/Bs\.?\s?(\d+)/g, "$1 bolivianos").replace(/^\s*[-•]\s*/gm, "").trim();
    const u = new SpeechSynthesisUtterance(clean); u.lang = "es-BO";
    const v = speechSynthesis.getVoices(); u.voice = v.find((x) => x.lang === "es-BO") || v.find((x) => /es-(419|MX|US|AR)/.test(x.lang)) || v.find((x) => x.lang.startsWith("es")) || null;
    u.onstart = () => setVoice("speaking");
    u.onend = () => { setVoice(null); if ($("#handsfree").checked && chat.classList.contains("is-open")) listen(); };
    speechSynthesis.speak(u);
  }

  /* ---------------- mobile bar / fab visibility ---------------- */
  let footerVisible = false, funnelVisible = false, heroOn = true;
  new IntersectionObserver(([e]) => { footerVisible = e.isIntersecting; updateBars(); }).observe($("footer"));
  new IntersectionObserver(([e]) => { funnelVisible = e.isIntersecting; updateBars(); }, { threshold: .15 }).observe($("#pedir"));
  new IntersectionObserver(([e]) => { heroOn = e.isIntersecting; updateBars(); }, { threshold: .35 }).observe(hero);
  function updateBars() {
    const overlay = chat.classList.contains("is-open") || $("#drawer").classList.contains("is-open");
    $("#mbar").classList.toggle("is-hidden", overlay || footerVisible || funnelVisible || heroOn);
    $("#aifab").classList.toggle("is-hidden", overlay || footerVisible);
  }

  /* ---------------- reveal ---------------- */
  function reveal() {
    if (reduced || !("IntersectionObserver" in window)) { $$(".reveal").forEach((r) => r.classList.add("is-in")); return; }
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } }), { threshold: .12 });
    $$(".reveal:not(.is-in)").forEach((r) => io.observe(r));
  }

  /* ---------------- boot ---------------- */
  function live() { renderLive(); renderOrderbox(); renderBranches(); clocks(); renderBoard(); }
  renderTicker(); renderSpot(); renderMenu(); renderAddons(); renderCombos(); renderStory(); renderIntents(); live(); renderCartUI(); funnelPreview(); onScroll(); reveal();
  setInterval(() => { live(); renderTicker(); }, 60000);
  if (location.hash === "#avia") openChat();
})();
