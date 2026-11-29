/* Public backend config (safe to publish). The Supabase *publishable* key is designed to be public:
 * row-level security limits it to place_order / track_order. Never put a service-role key here.
 * Leave supabaseUrl empty and the site still works: orders go straight to WhatsApp without a code. */
(function (root) {
  "use strict";
  const AVIATOR_CONFIG = {
    supabaseUrl: "",          // e.g. https://<project>.supabase.co
    supabaseKey: "",          // publishable key (sb_publishable_…)
    siteUrl: "https://aviator-resto-bar.vercel.app",
    trackPath: "/radar/",
  };
  if (typeof module === "object" && module.exports) module.exports = AVIATOR_CONFIG;
  else root.AVIATOR_CONFIG = AVIATOR_CONFIG;
})(typeof window !== "undefined" ? window : globalThis);
