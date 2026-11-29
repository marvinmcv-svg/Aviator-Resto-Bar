/* AvIA · ordering assistant endpoint (Vercel Node function). POST { messages, state, channel } → NDJSON stream.
 * The model proposes tool calls; api/_tools.js executes them deterministically. */
"use strict";
const { TOOLS, openaiTools, runTool, sanitizeState, isYes } = require("./_tools.js");
const { SYSTEM, liveContext } = require("./_prompt.js");
const backend = require("./_backend.js");

const MAX_ROUNDS = 6;
const hits = new Map(); // best-effort per-IP rate limit (per warm instance)
function limited(ip) {
  const now = Date.now(); const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now); hits.set(ip, arr); if (hits.size > 5000) hits.clear();
  return arr.length > 15;
}
function provider() {
  const forced = (process.env.AVIA_PROVIDER || "").toLowerCase();
  if (forced === "nvidia" && process.env.NVIDIA_API_KEY) return "nvidia";
  if (forced === "anthropic" && process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (forced) return null;
  if (process.env.NVIDIA_API_KEY) return "nvidia";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  return null;
}
function cleanMessages(raw) {
  const out = [];
  for (const m of (Array.isArray(raw) ? raw : []).slice(-16)) {
    if (!m || !["user", "assistant"].includes(m.role) || typeof m.content !== "string") continue;
    const content = m.content.replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").slice(0, 1200).trim();
    if (!content) continue;
    if (out.length && out[out.length - 1].role === m.role) out[out.length - 1].content += "\n" + content;
    else out.push({ role: m.role, content });
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}
async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  const chunks = []; for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

/** Core turn runner, provider-agnostic. `model` = { start(system, live, messages) → round() } built below. Exported for tests. */
async function runTurn({ messages, state, channel, now = new Date(), emit, llm, backendImpl = backend }) {
  const st = sanitizeState(state);
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const yes = !!lastUser && isYes(lastUser.content);
  const tokenAtStart = st.stage === "awaiting_confirmation" ? st.token : null;
  const ctx = { state: st, now, emit, backend: backendImpl, guard: { get allowPlace() { return !!tokenAtStart && yes && st.token === tokenAtStart; } } };

  // Guard 1: a clear "yes" to a pending read-back is placed by the server before the model runs.
  let placedByServer = false;
  if (tokenAtStart && yes) { const r = await runTool("place_order", { token: tokenAtStart }, ctx); placedByServer = !!(r && r.ok); }

  let lastText = "";
  const onText = (t) => {
    if (!t) return;
    emit({ type: "text", text: t }); lastText += t;
  };
  const roundBreak = () => { if (lastText && /[.!?…:)🛫✈️]\s*$/u.test(lastText)) emit({ type: "text", text: "\n\n" }); else if (lastText) emit({ type: "text", text: " " }); lastText = ""; };
  const exec = async (name, input) => {
    let out;
    try { out = await runTool(name, input, ctx); } catch (e) { out = { error: "La herramienta falló." }; console.error(e); }
    return JSON.stringify(out);
  };
  const live = () => liveContext(st, now, { placedByServer, channel });
  await llm({ system: SYSTEM, live, messages, onText, roundBreak, exec, maxRounds: MAX_ROUNDS, channel });
  emit({ type: "state", state: st });
  return st;
}

/* ---------------- Claude (Anthropic SDK) ---------------- */
function anthropicLLM() {
  const Anthropic = require("@anthropic-ai/sdk");
  const client = new Anthropic();
  return async ({ system, live, messages, onText, roundBreak, exec, maxRounds, channel }) => {
    const model = channel === "voice" ? process.env.AVIA_VOICE_MODEL || "claude-haiku-5-5" : process.env.AVIA_MODEL || "claude-sonnet-5-5";
    // Server-side refusal fallback where the model supports it (Sonnet/Opus 5.5); set AVIA_FALLBACKS=off to disable.
    const useFallback = process.env.AVIA_FALLBACKS !== "off" && /^claude-(sonnet|opus)-5-5/.test(model);
    const msgs = messages.map((m) => ({ role: m.role, content: m.content }));
    for (let round = 0; round < maxRounds; round++) {
      const params = {
        model, max_tokens: 4096,
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }, { type: "text", text: live() }],
        tools: TOOLS, messages: msgs,
        output_config: { effort: process.env.AVIA_EFFORT || (channel === "voice" ? "low" : "medium") },
      };
      if (round > 0) roundBreak();
      const stream = useFallback
        ? client.beta.messages.stream({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
        : client.messages.stream(params);
      stream.on("text", onText);
      const final = await stream.finalMessage();
      if (final.stop_reason === "refusal") { onText("Eso no te lo puedo responder, pero sí te ayudo con tu pedido ✈️"); return; }
      msgs.push({ role: "assistant", content: final.content });
      const uses = final.content.filter((b) => b.type === "tool_use");
      if (!uses.length || final.stop_reason === "max_tokens") return;
      const results = [];
      for (const u of uses) results.push({ type: "tool_result", tool_use_id: u.id, content: await exec(u.name, u.input) });
      msgs.push({ role: "user", content: results });
    }
  };
}

/* ---------------- NVIDIA NIM (OpenAI-compatible) ---------------- */
function nvidiaLLM() {
  const OpenAI = require("openai");
  const client = new OpenAI({ apiKey: process.env.NVIDIA_API_KEY, baseURL: "https://integrate.api.nvidia.com/v1" });
  return openaiLoop(client, process.env.AVIA_NVIDIA_MODEL || "nvidia/nemotron-3-ultra-550b-a55b");
}
function openaiLoop(client, model) {
  return async ({ system, live, messages, onText, roundBreak, exec, maxRounds }) => {
    const msgs = [{ role: "system", content: `${system}\n\n${live()}` }, ...messages.map((m) => ({ role: m.role, content: m.content }))];
    for (let round = 0; round < maxRounds; round++) {
      if (round > 0) { roundBreak(); msgs[0].content = `${system}\n\n${live()}`; }
      const stream = await client.chat.completions.create({ model, messages: msgs, tools: openaiTools(), tool_choice: "auto", stream: true, temperature: 0.3, max_tokens: 1024 });
      let text = ""; const calls = [];
      for await (const chunk of stream) {
        const d = chunk.choices && chunk.choices[0] && chunk.choices[0].delta; if (!d) continue;
        if (d.content) { text += d.content; onText(d.content); }
        for (const tc of d.tool_calls || []) {
          const c = (calls[tc.index] ||= { id: "", name: "", args: "" });
          if (tc.id) c.id = tc.id; if (tc.function && tc.function.name) c.name += tc.function.name; if (tc.function && tc.function.arguments) c.args += tc.function.arguments;
        }
      }
      const real = calls.filter(Boolean).map((c, i) => ({ ...c, id: c.id || `call_${round}_${i}` }));
      if (!real.length) return;
      msgs.push({ role: "assistant", content: text || null, tool_calls: real.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.args || "{}" } })) });
      for (const c of real) { let input = {}; try { input = JSON.parse(c.args || "{}"); } catch {} msgs.push({ role: "tool", tool_call_id: c.id, content: await exec(c.name, input) }); }
    }
  };
}

/* ---------------- HTTP handler ---------------- */
async function handler(req, res) {
  if (req.method !== "POST") { res.statusCode = 405; res.setHeader("Allow", "POST"); return res.end(JSON.stringify({ error: "method_not_allowed" })); }
  const prov = provider();
  if (!prov) { res.statusCode = 503; res.setHeader("Content-Type", "application/json"); return res.end(JSON.stringify({ error: "not_configured" })); }
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "?").split(",")[0].trim();
  if (limited(ip)) { res.statusCode = 429; res.setHeader("Content-Type", "application/json"); return res.end(JSON.stringify({ error: "rate_limited" })); }
  let body; try { body = await readBody(req); } catch { res.statusCode = 400; return res.end(JSON.stringify({ error: "bad_json" })); }
  const messages = cleanMessages(body.messages);
  if (!messages.length) { res.statusCode = 400; return res.end(JSON.stringify({ error: "no_messages" })); }
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Accel-Buffering", "no");
  const emit = (ev) => { try { res.write(JSON.stringify(ev) + "\n"); } catch {} };
  try {
    await runTurn({ messages, state: body.state, channel: body.channel === "voice" ? "voice" : "text", emit, llm: prov === "nvidia" ? nvidiaLLM() : anthropicLLM() });
  } catch (e) {
    console.error(JSON.stringify({ evt: "avia_error", msg: String(e && e.message), status: e && e.status }));
    emit({ type: "error", kind: e && e.status === 429 ? "rate" : "server" });
  }
  res.end();
}
module.exports = handler;
module.exports.runTurn = runTurn;
module.exports.openaiLoop = openaiLoop;
module.exports.cleanMessages = cleanMessages;
