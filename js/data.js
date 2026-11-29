/* Aviator · all site content + catalog().
 * Shared by the website (window.AVIATOR), the AvIA assistant tools and the DB seed (module.exports).
 *
 * SOURCES (Instagram blocked automated reads during the build, so facts come from these public listings):
 *   [MC-EQ] https://mundocamba.com/place/aviator-equipetrol/          (menu, prices, branch, phone, email)
 *   [MC-CN] https://mundocamba.com/place/aviator-contenedores-norte/  (same menu + 2nd branch, phone)
 *   [WL]    https://wanderlog.com/place/details/2829086/aviator       (hours 11–24 daily, ratings)
 *   [IG]    https://www.instagram.com/aviator_bolivia/                (official account)
 * Photos: the restaurant's own professional shoot, published on the [MC-EQ] listing (Aviator-001…024.jpg).
 * Prices were published in 2024 and marked "not verified" by the listing: the owner must confirm them (see README).
 */
(function (root) {
  "use strict";

  const SRC_MC = "https://mundocamba.com/place/aviator-equipetrol/";

  const AVIATOR = {
    config: {
      brand: "Aviator",
      assistant: "AvIA",
      city: "Santa Cruz de la Sierra",
      callCenter: "59175552233",            // [MC-EQ] tel/WhatsApp 75552233; [WL] +591 75552233
      instagram: "https://www.instagram.com/aviator_bolivia/", // [IG]
      facebook: "https://www.facebook.com/AviatorBolivia/",   // [WL] website field, [MC-CN]
      email: "admin@aviatorbolivia.com",    // [MC-EQ]
      timezone: "America/La_Paz",
      currency: "Bs",
      locale: "es-BO",
      phonePrefix: "591",
      phoneDigits: 8,
      // Delivery is NOT confirmed by any public source → off until the owner confirms (needs owner input).
      // Flip to true and the order box, funnel, assistant and pin delivery all switch on.
      delivery: false,
      rating: { google: 4.5, reviews: 2112, tripadvisor: 4.5 }, // [WL]
    },

    base: "Pan de la casa con el logo de Aviator a fuego",  // visible on every burger photo [MC-EQ] Aviator-013/014/020/023
    sizes: { hercules: "Hércules · 165 g", boeing: "Boeing · 210 g" }, // [MC-EQ] "HERCULES 165 gr. 49 Bs. / BOEING 210 gr. 61 Bs."

    menu: [],      // filled below
    addons: [],
    drinks: [],
    weekly: [],
    combos: [],
    special: null, // no monthly special published
    partner: null, // no partner brand published
    offers: [],
    featured: [],
    branches: [],
    facts: [],
    story: null,
    jobs: null,
    reels: [],     // no reels downloadable during the build (needs owner input)
    feed: [],
  };

  // ---- Burgers: every burger comes in two sizes, named after aircraft. [MC-EQ] Hamburguesas ----
  const BURGERS = [
    ["tamarindo-smokey-bomb", "Tamarindo Smokey Bomb"],
    ["macho-pilot", "Macho Pilot"],
    ["honolulu", "Honolulu"],
    ["american-aviator", "American Aviator"],
    ["smoke-kamikaze", "Smoke Kamikaze"],
    ["aviator", "Aviator"],
    ["bacon-airwolf", "Bacon Airwolf"],
    ["black-box", "Black Box"],
    ["kimcheese", "Kimcheese"],
    ["mayday", "Mayday", { veg: true, desc: "La burger vegetariana de la casa." }], // [MC-EQ] "MAYDAY (VEGETARIANA)"
  ];
  const burgerItems = (suffix, price) => BURGERS.map(([id, name, extra = {}]) => ({
    id: `${id}-${suffix}`, name, price, desc: extra.desc || "", veg: !!extra.veg, src: SRC_MC,
  }));

  AVIATOR.menu = [
    { id: "hercules", name: "Burgers Hércules", size: "hercules", group: "burgers", items: burgerItems("h", 49) }, // 49 Bs [MC-EQ]
    { id: "boeing", name: "Burgers Boeing", size: "boeing", group: "burgers", items: burgerItems("b", 61) },       // 61 Bs [MC-EQ]
    { id: "costillas", name: "Costillas BBQ", note: "Salsas: Barbacoa, Hot Barbacoa o Sweet.", items: [
      { id: "full-rack", name: "Full Rack", price: 139, desc: "1 kg de costillas de cerdo BBQ. Para 2 personas.", src: SRC_MC },
      { id: "medio-rack", name: "Medio Rack", price: 78, desc: "½ kg de costillas de cerdo BBQ.", src: SRC_MC },
    ] },
    { id: "wings", name: "Wings & Tenders", note: "Elegí 1 salsa cada 6 alitas. Salsa extra Bs 5.", items: [
      { id: "alitas-6", name: "Alitas Aviator · 6 pzs", price: 34, desc: "6 alitas con 1 salsa a elección.", src: SRC_MC },
      { id: "alitas-12", name: "Alitas Aviator · 12 pzs", price: 63, desc: "12 alitas con 2 salsas a elección.", src: SRC_MC },
      { id: "alitas-18", name: "Alitas Aviator · 18 pzs", price: 93, desc: "18 alitas con 3 salsas a elección.", src: SRC_MC },
      { id: "alitas-24", name: "Alitas Aviator · 24 pzs", price: 124, desc: "24 alitas con 4 salsas a elección.", src: SRC_MC },
      { id: "chicken-tenders", name: "Chicken Tenders", price: 38, desc: "", src: SRC_MC },
    ] },
    { id: "piqueos", name: "Piqueos", items: [
      { id: "nachos-1", name: "Nachos Aviator · para 1 y medio", price: 58, desc: "", src: SRC_MC },
      { id: "nachos-2", name: "Nachos Aviator · para 2 y medio", price: 113, desc: "", src: SRC_MC },
      { id: "all-aboard", name: "All-Aboard", price: 210, desc: "Picada para 6 personas.", src: SRC_MC },
      { id: "fire-squad", name: "Fire Squad", price: 169, desc: "Picada para 4 personas.", src: SRC_MC },
      { id: "aviator-mix", name: "Aviator Mix", price: 42, desc: "", src: SRC_MC },
      { id: "misiles-mozzarella", name: "Misiles de Mozzarella", price: 37, desc: "Bastones de mozzarella apanados.", veg: true, src: SRC_MC }, // photo Aviator-012
      { id: "torpedo-marino", name: "Torpedo Marino", price: 83, desc: "", src: SRC_MC },
      { id: "submarine-bites", name: "Submarine Bites", price: 72, desc: "", src: SRC_MC },
    ] },
    { id: "steaks", name: "Signature Steaks", note: "Cocinamos cada corte al momento: puede tardar hasta 45 minutos.", items: [
      { id: "red-sky-steak", name: "Red Sky Steak", price: 104, desc: "", src: SRC_MC },
      { id: "surf-turf", name: "Surf & Turf", price: 135, desc: "Corte a la parrilla con camarones apanados.", src: SRC_MC }, // photo Aviator-008
      { id: "jumbo-steak", name: "Jumbo Steak", price: 95, desc: "", src: SRC_MC },
    ] },
    { id: "ensaladas", name: "Ensaladas", items: [
      { id: "captain-caesar", name: "Captain Caesar", price: 37, desc: "", src: SRC_MC },
      { id: "mexican-chopper", name: "Mexican Chopper", price: 37, desc: "", src: SRC_MC },
    ] },
    { id: "postres", name: "Postres", items: [
      { id: "brownie", name: "Brownie", price: 25, desc: "", veg: true, src: SRC_MC },
      { id: "brownie-helado", name: "Brownie con helado", price: 30, desc: "", veg: true, src: SRC_MC },
      { id: "milkshake-oreo", name: "Milkshake de Oreo", price: 30, desc: "", veg: true, src: SRC_MC },
    ] },
  ];

  AVIATOR.addons = [
    { id: "acompanamientos", kind: "side", name: "Acompañamientos", items: [ // [MC-EQ] Ensaladas y Acompañamientos
      { id: "papas-aviator", name: "Papas fritas Aviator", price: 15 },
      { id: "aros-cebolla", name: "Aros de cebolla", price: 21 },
      { id: "camotes-fritos", name: "Camotes fritos", price: 18 },
      { id: "coleslaw", name: "Coleslaw extra", price: 7 },
      { id: "pure-camotes", name: "Puré de camotes extra", price: 10 },
    ] },
    { id: "extras", kind: "extra", name: "Extras", items: [
      { id: "extra-queso", name: "Queso extra (papas o camotes)", price: 5 }, // [MC-EQ] "extra cheese +5 Bs."
      { id: "extra-salsa", name: "Salsa extra", price: 5 },                   // [MC-EQ] "extra sauce 5 bs"
    ] },
    { id: "salsas", kind: "sauce", name: "Salsas para alitas", note: "1 salsa cada 6 alitas", items: [ // [MC-EQ]
      { name: "Sweet" }, { name: "BBQ" }, { name: "Mostaza y miel" }, { name: "Parmesan Garlic" }, { name: "Hot Barbacoa" },
      { name: "Sweet Buffalo" }, { name: "Honey Buffalo" }, { name: "Buffalo Mild" }, { name: "Buffalo Hot" }, { name: "Hiroshima", hot: true },
    ] },
  ];

  AVIATOR.drinks = [ // [MC-EQ] Bebidas
    { id: "gaseosa-500", name: "Gaseosa 500 ml", price: 12, desc: "Línea Pepsi, Coca-Cola, Guaraná Antártica o agua." },
    { id: "jugo-vaso", name: "Jugo natural · vaso", price: 15, desc: "Fruta de temporada." },
    { id: "jugo-jarra", name: "Jugo natural · jarra 1 L", price: 40, desc: "Fruta de temporada." },
  ];

  // Lunes a viernes 11:30–16:00 [MC-EQ] "HAPPY LUNCH 49 Bs. … Lunes a Viernes 11:30 a 16:00"
  AVIATOR.weekly = [{
    id: "happy-lunch", days: [1, 2, 3, 4, 5], from: "11:30", to: "16:00",
    name: "Happy Lunch", title: "Happy Lunch", price: 49,
    desc: "Hamburguesa + papas + chopp Paceña (o Pepsi / 7up).",
    cats: ["hercules", "boeing"], img: "assets/img/combo-happy-lunch.webp", src: SRC_MC,
  }];

  AVIATOR.combos = [
    { id: "happy-lunch", name: "Happy Lunch", price: 49, img: "assets/img/combo-happy-lunch.webp", star: true, kind: "promo",
      note: "Hamburguesa + papas + chopp Paceña (o Pepsi / 7up). Lunes a viernes de 11:30 a 16:00.",
      // parts: used only to compare value (Hércules burger + papas + gaseosa = Bs 76). The owner should confirm which burgers apply.
      parts: ["@hercules", "papas-aviator", "gaseosa-500"], window: "happy-lunch" },
    { id: "full-rack", ref: true, name: "Full Rack", price: 139, img: "assets/img/combo-full-rack.webp", note: "1 kg de costillas BBQ. Para 2 personas.", share: true },
    { id: "fire-squad", ref: true, name: "Fire Squad", price: 169, note: "Picada para 4 personas.", share: true },
    { id: "all-aboard", ref: true, name: "All-Aboard", price: 210, note: "Picada para 6 personas.", share: true },
  ];

  AVIATOR.offers = [
    { img: "assets/img/burgers-jugo.webp", href: "#happy-lunch", alt: "Happy Lunch Bs 49", label: "Happy Lunch · 49" },
    { img: "assets/img/costillas-alitas.webp", href: "#menu", tab: "costillas", alt: "Costillas BBQ", label: "Costillas BBQ" },
    { img: "assets/img/alitas.webp", href: "#menu", tab: "wings", alt: "Alitas Aviator", label: "Alitas · 10 salsas" },
    { img: "assets/img/burger-bacon.webp", href: "#menu", tab: "hercules", alt: "Burgers", label: "Burgers desde 49" },
    { img: "assets/img/steak-parrilla.webp", href: "#menu", tab: "steaks", alt: "Signature Steaks", label: "Signature Steaks" },
    { img: "assets/img/misiles-mozzarella.webp", href: "#menu", tab: "piqueos", alt: "Misiles de Mozzarella", label: "Piqueos" },
  ];

  AVIATOR.featured = [
    { ref: "misiles-mozzarella", name: "Misiles de Mozzarella", tag: "Para picar", img: "assets/img/misiles-mozzarella.webp", desc: "Bastones de mozzarella apanados, perfectos con un chopp." },
    { ref: "surf-turf", name: "Surf & Turf", tag: "Signature", img: "assets/img/surf-turf.webp", desc: "Corte a la parrilla con camarones apanados." },
    { ref: "boeing", name: "Burgers Boeing", tag: "210 g", img: "assets/img/burger-queso.webp", desc: "Cualquier burger de la carta en tamaño Boeing: 210 g de carne." , price: 61, tab: "boeing" },
  ];

  AVIATOR.branches = [
    { id: "equipetrol", name: "Equipetrol", short: "Av. San Martín",
      address: "Av. San Martín esq. C. Leonardo Nava (entre 3er y 4to anillo)", // [MC-EQ]
      lat: -17.76119622047735, lng: -63.198022378881895,                         // [MC-EQ]
      open: "11:00", close: "24:00",                                            // [WL] "11–12AM" every day
      whatsapp: "59175552233",                                                  // [MC-EQ]
      perks: ["Aire acondicionado", "Acepta tarjeta"], img: "assets/img/fachada.webp" },
    { id: "contenedores-norte", name: "Contenedores Norte", short: "4to anillo",
      address: "Patio de comidas Contenedores Norte, 4to anillo entre Av. Beni y Av. Banzer", // [MC-CN]
      lat: -17.749929190013958, lng: -63.171110345246404,                                     // [MC-CN]
      open: null, close: null,                                                                // not published → needs owner input
      whatsapp: "59169203924",                                                                // [MC-CN]
      perks: ["Aire libre", "Música en vivo", "Parqueo", "Acepta tarjeta"] },
  ];

  AVIATOR.facts = [
    "Aviator es un restaurante y bar temático de aviación en Santa Cruz de la Sierra: burgers, alitas, costillas BBQ y cortes a la parrilla.",
    "Las burgers vienen en dos tamaños: Hércules (165 g, Bs 49) y Boeing (210 g, Bs 61).",
    "Las alitas llevan 1 salsa cada 6 piezas; la salsa extra cuesta Bs 5. Hay 10 salsas.",
    "Happy Lunch: hamburguesa + papas + chopp Paceña (o Pepsi / 7up) a Bs 49, de lunes a viernes de 11:30 a 16:00.",
    "Los Signature Steaks se cocinan al momento y pueden tardar hasta 45 minutos.",
    "La sucursal Equipetrol está en Av. San Martín esq. Leonardo Nava, abre de 11:00 a 24:00 y tiene aire acondicionado.",
    "La sucursal Contenedores Norte está en el patio de comidas de Contenedores Norte (4to anillo), al aire libre, con música en vivo y parqueo.",
    "Ambas sucursales aceptan tarjeta.",
    "Aviator tiene 4.5 estrellas en Google con más de 2.000 reseñas.",
  ];

  AVIATOR.story = {
    eyebrow: "Bitácora de vuelo",
    title: "Un hangar en plena", hl: "Av. San Martín",
    paragraphs: [
      "Aviator es un hangar de verdad: arcos de acero, luces ámbar y nariz de tiburón pintada como en los cazas de la vieja escuela. Acá se viene a comer burgers con el pan marcado a fuego, alitas bañadas en salsa y costillas BBQ que se comparten.",
      "Tenemos dos pistas de aterrizaje en Santa Cruz: el hangar de Equipetrol, con aire acondicionado, y Contenedores Norte, al aire libre, con música en vivo y los partidos en pantalla grande.",
    ],
    timeline: [
      { year: "4.5 ★", text: "en Google, con más de 2.000 reseñas de pasajeros." },
      { year: "2", text: "sucursales: Equipetrol y Contenedores Norte." },
      { year: "10", text: "salsas para tus alitas, de Sweet a Hiroshima." },
    ],
    img: "assets/img/fachada.webp",
    video: null,
  };

  AVIATOR.feed = [
    { img: "assets/img/burger-camote.webp", alt: "Burger con camotes fritos" },
    { img: "assets/img/torre-chopp.webp", alt: "Torre de chopp Paceña en forma de cohete" },
    { img: "assets/img/steak-nose-art.webp", alt: "Steak con la nariz de tiburón de fondo" },
    { img: "assets/img/cocteles.webp", alt: "Cócteles en el hangar" },
    { img: "assets/img/costillas-chopp.webp", alt: "Costillas BBQ con chopp" },
    { img: "assets/img/piqueo-queso.webp", alt: "Piqueo bañado en queso" },
    { img: "assets/img/mesa-aviator.webp", alt: "Mesa completa vista desde arriba" },
    { img: "assets/img/papas-queso.webp", alt: "Papas con queso y tocino" },
  ].map((f) => ({ ...f, url: "https://www.instagram.com/aviator_bolivia/" }));

  // ---- catalog(): id → item, shared by site, assistant and DB seed ----
  AVIATOR.catalog = function catalog() {
    const out = {};
    let sort = 0;
    for (const cat of AVIATOR.menu) {
      for (const it of cat.items) {
        out[it.id] = { id: it.id, name: cat.size ? `${it.name} ${cat.size === "hercules" ? "Hércules" : "Boeing"}` : it.name,
          short: it.name, price: it.price, kind: "main", cat: cat.id, size: cat.size || null,
          desc: it.desc || "", veg: !!it.veg, hot: !!it.hot, sort: sort++ };
      }
    }
    for (const c of AVIATOR.combos) {
      if (c.ref || out[c.id]) continue;
      out[c.id] = { id: c.id, name: c.name, short: c.name, price: c.price, kind: c.kind || "combo", cat: "combos", size: null, desc: c.note, veg: false, hot: !!c.hot, sort: sort++ };
    }
    for (const d of AVIATOR.drinks) out[d.id] = { id: d.id, name: d.name, short: d.name, price: d.price, kind: "drink", cat: "bebidas", size: null, desc: d.desc || "", veg: true, hot: false, sort: sort++ };
    for (const g of AVIATOR.addons) for (const a of g.items) {
      if (!a.id) continue;
      out[a.id] = { id: a.id, name: a.name, short: a.name, price: a.price, kind: g.kind, cat: g.id, size: null, desc: "", veg: true, hot: false, sort: sort++ };
    }
    return out;
  };

  if (typeof module === "object" && module.exports) module.exports = AVIATOR;
  else root.AVIATOR = AVIATOR;
})(typeof window !== "undefined" ? window : globalThis);
