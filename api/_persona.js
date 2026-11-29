/* AvIA · original lines in Aviator's voice (cruceño, aviation-themed). One line, then back to ordering.
 * No sarcasm about orders, no calorie guilt, no pushy upsells, no fake urgency. */
"use strict";
const LINES = {
  greeting: [
    "¡Bienvenido a bordo! ✈️ Soy AvIA, tu copiloto. ¿Qué despegamos hoy?",
    "Torre de control lista 🛫 ¿Burgers, alitas o costillas?",
    "¡Buenas! Abrochate el cinturón que el hambre se termina acá. ¿Qué te armo?",
  ],
  order_confirmed: [
    "¡Pedido en pista! Tocá el botón verde y despega por WhatsApp 🛫",
    "Plan de vuelo aprobado ✈️ Mandalo por WhatsApp con el botón verde.",
    "¡Listo, capitán! Solo falta tocar el botón verde para enviarlo.",
  ],
  big_order: [
    "¡Eso ya es un escuadrón completo! 🛩️",
    "Pedido de tripulación entera, me encanta.",
  ],
  late_night: [
    "Vuelo nocturno 🌙 Revisamos qué sucursal sigue abierta.",
    "A esta hora el hangar sigue con luces prendidas, veamos qué pista te recibe.",
  ],
  rain: ["Día de lluvia, día de alitas calientitas 🌧️"],
  voice_listening: ["Te escucho, capitán.", "Adelante, torre de control escuchando."],
  robot: ["Soy una IA, sí: copiloto digital de Aviator. Pero el hambre la resolvemos igual de rápido 🤖✈️"],
  joke: ["¿Sabés por qué el avión no come papas? Porque ya tiene alas… ¡y nosotros también, en salsa Buffalo! 😄"],
  favorite: ["No tengo boca, pero si tuviera, arrancaría por unas alitas Hiroshima 🔥"],
  sing: ["Cantar no es lo mío, lo mío es despegar pedidos 🎶✈️"],
  sad: ["Uy, lo siento 💛 Una burger no arregla todo, pero ayuda. ¿Te armo algo rico?"],
};
function pick(tag, used = []) {
  const opts = (LINES[tag] || []).filter((l) => !used.includes(l));
  const pool = opts.length ? opts : LINES[tag] || [];
  return pool[Math.floor(Math.random() * pool.length)] || "";
}
module.exports = { LINES, pick };
