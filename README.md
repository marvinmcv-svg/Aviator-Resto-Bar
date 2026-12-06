# Aviator · website, AvIA ordering assistant, Radar tracking and backoffice

The website for **Aviator** ([@aviator_bolivia](https://www.instagram.com/aviator_bolivia/)), the aviation-themed burger, wings and BBQ-ribs bar in Santa Cruz de la Sierra, Bolivia.

It has four parts:

- **Homepage:** promo carousel, menu, cart and a 4-step WhatsApp ordering funnel per branch.
- **AvIA** ("Avi" + "IA"): a tool-using AI ordering assistant with voice mode.
- **Radar Aviator:** a public order-tracking page.
- **Torre de control:** the `/admin` staff backoffice on Supabase.

## Stack

- Static HTML/CSS/vanilla JS, with no build step.
- Vercel serverless function at `api/avia.js` for the assistant, Node ≥ 20.
- Supabase (Postgres, Auth and Realtime) for orders, CRM, staff and audit.
- Fonts: **Titan One** (close to the chunky lettering of the hangar sign) and **DM Sans**.
- Brand: the propeller mark (radial engine + three blades) traced from Aviator's wrapping paper and branded buns (`assets/brand/emblem-mark.svg`). Palette from the hangar: military olive drab, gunmetal, khaki, cream, propeller-hub yellow, and shark-mouth nose-art red for accents.

```
index.html            homepage + SEO (Open Graph, schema.org Restaurant)
css/styles.css        design system (brand tokens + sampling notes at the top)
js/data.js            ALL content + catalog(): shared by the site, AvIA and the DB seed (source URL next to facts)
js/core.js            hours / open-now / Happy Lunch window / money helpers (browser + Node)
js/config.js          public backend config: supabaseUrl, publishable key, siteUrl
js/app.js             rendering, carousel, cart, funnel, live open/closed, AvIA chat + voice
api/avia.js           assistant endpoint: tool-calling agent loop, NDJSON stream
api/_tools.js         deterministic tools (menu, cart, deals, order, handoff) + schemas
api/_prompt.js        system prompt (cacheable) + live context
api/_persona.js       AvIA's own lines and easter eggs
api/_backend.js       place_order / track_order RPC calls (publishable key, 6 s timeout)
radar/index.html      public tracking page  →  /radar/?t=<tracking_token>   (/radar/?demo=1 shows a sample)
admin/                backoffice (login, role-based nav, lazy views)
supabase/migrations/  001_core_schema, 002_ops_security_rpcs, 003_rpcs
supabase/seed.sql     generated from data.js (npm run seed). Never edit by hand.
tests/tools.test.js   golden tests for AvIA's tools (npm test)
tests/backend.e2e.js  live checks against Supabase
```

## Features

- **Promo carousel**, with 5 banners:
  - Happy Lunch Bs 49
  - Costillas BBQ Full Rack Bs 139
  - Alitas from Bs 34
  - Surf & Turf Bs 135
  - Signature Steaks from Bs 95

  It autoplays, supports swipe, and pauses on hover, focus, a hidden tab or reduced motion.
- **Promo ticker** that shows whether Happy Lunch is "in flight" right now (in La Paz time).
- **Header** in two rows that snaps to a single row when you scroll. It recolours over the light banner. Phones get a burger menu.
- **"¿Dónde aterriza tu pedido?" box**:
  - Pick-up or table booking, plus delivery once enabled.
  - Shows each branch's live status.
- **Menu**:
  - Burgers come in **Hércules (165 g, Bs 49)** or **Boeing (210 g, Bs 61)**. You choose the size with the "coins".
  - Category tabs.
  - Sides, extras, wing sauces and drinks, all addable to the cart.
- **Happy Lunch spotlight**. It knows if today is a Happy Lunch day.
- **"Para compartir" cards** and featured dishes.
- **Hangar gallery rail**.
- **Instagram grid**.
- **Branches** with live open / closing-soon / closed status, refreshed every 60 s.
- **WhatsApp funnel in 4 steps**, with a live phone mockup. It validates:
  - the phone number (8 digits starting with 6 or 7);
  - branch hours;
  - the Happy Lunch window.

  The order is recorded via `place_order` **before** WhatsApp opens, and the WhatsApp message carries the order code and a Radar link. If the database is down, WhatsApp still opens.
- **Mi Vuelo**: the last 3 orders are kept on the device, so you can ask for "lo de siempre".
- **Aterrizaje con Pin**: delivery to a shared map pin. It switches on with delivery.
- **Radar Aviator**: order tracking.

## AvIA (assistant)

The model only proposes tool calls. `api/_tools.js` computes every price, total, deal, opening hour and order. The database then re-prices each order from its own `menu_items`.

Request: `POST /api/avia { messages, state, channel: "text"|"voice" }`. The response is NDJSON, one event per line:

- `text`, `cart` (live cart sync), `options`
- `readback`, `location`, `order`, `track`, `handoff`
- `state`, `error`

Guards built in from day one:

- A clear "sí" to a pending read-back is placed **by the server**. Any `place_order` the model attempts without that "sí" is refused.
- Totals are quoted from the tools' `total_if_accepted`.
- Links only travel as buttons.

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Claude key |
| `AVIA_MODEL` / `AVIA_VOICE_MODEL` | optional overrides (defaults `claude-sonnet-5-5` / `claude-haiku-5-5`) |
| `AVIA_EFFORT` | optional effort override (`medium` for text and `low` for voice by default) |
| `AVIA_FALLBACKS` | `off` disables the server-side refusal fallback (on by default for Sonnet 5.5) |
| `NVIDIA_API_KEY` / `AVIA_NVIDIA_MODEL` | NVIDIA NIM alternative (model must support tool calling) |
| `AVIA_PROVIDER` | force `anthropic` or `nvidia` |

Until a key is set, the chat answers "Estoy calentando motores 🛠️" and offers the menu and the WhatsApp funnel instead.

**Teaching AvIA new words:** search the function logs for `{"evt":"avia_miss"...}`. Add the customer's word to `SYNONYMS` in `api/_tools.js`, mapped to a canonical menu word, and add a line to `tests/tools.test.js`.

## Backend (Supabase)

1. Create a project in **São Paulo (sa-east-1)**, the region closest to Santa Cruz.
2. Run the three migrations in order, then `node scripts/seed-sql.js > supabase/seed.sql` and run the seed.
3. Create the owner:
   1. Dashboard → Authentication → Add user (auto-confirm).
   2. `insert into public.staff (user_id, full_name, email, role) select id, 'Dueño', email, 'owner' from auth.users where email = '<owner email>';`
4. Put the project URL and the **publishable** key into `js/config.js`. Never use the service-role key here.
5. Dashboard settings:
   - Auth → **turn off "Allow new users to sign up"**.
   - **Turn on leaked-password protection**.
   - Run the Security and Performance advisors.

**Roles:**

| Role | Can do |
|---|---|
| owner / admin | Everything, across all stores |
| manager | Their own store: pause the store, recall orders, cancel after cooking starts |
| cashier | Create orders, customers, reports. Cannot cancel once cooking has started |
| kitchen | Move orders only up to "Listo", and mark items "86" (sold out) |
| rider | "En camino" and "Entregado" only |

**Security:**

- Row-level security is on for every table.
- The public key can only call `place_order` / `track_order` and read the catalog.
- Status and prices change only through RPCs.
- An audit log records changes to stores, menu, availability, staff, and order status/money.

**Checks:**

- `npm test` runs the 21 golden tests for AvIA.
- `tests/backend.e2e.js` runs live checks once Supabase is connected. Set `E2E_OWNER`, `E2E_MANAGER`, `E2E_KITCHEN` (and optionally `E2E_CASHIER`), then:

```bash
node tests/backend.e2e.js <ownerPw> <managerPw> <kitchenPw> [cashierPw]
```

**Keep prices in sync.** The site and AvIA show `js/data.js`, and the database charges `menu_items`. After a price change, update both. You can edit in `/admin` → Carta **and** in `data.js`, or edit `data.js`, run `npm run seed` and re-run the seed.

## WhatsApp routing

Each branch has its own WhatsApp in `data.js` → `branches[].whatsapp`:

- Equipetrol: 7555-2233
- Contenedores Norte: 6920-3924

Questions go to the central number (7555-2233). The QR code in the hero points to the central number.

## Run locally

```bash
npm install
npm test
npx vercel dev
```

`npx vercel dev` serves the site and `/api/avia`. Any static server works for the site alone.

## Updating content

Everything is in `js/data.js`: menu, prices, promos, branches, hours and facts. Each fact has its source next to it. Hero banner prices are written in `index.html`, so keep them matching.
