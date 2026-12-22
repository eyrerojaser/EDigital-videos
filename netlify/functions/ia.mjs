// 🤖 Ideas para publicar: la app manda lo que dices en el video y Claude devuelve
// el hook, las frases para la pantalla, el texto para redes, hashtags y título.
// La clave de Claude vive escondida en Netlify (ANTHROPIC_API_KEY), nunca dentro de la app.
// APP_PASSWORD es tu contraseña: sin ella nadie más puede usar tu crédito.

const MODEL = process.env.IA_MODEL || "claude-sonnet-5-5";

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8" } });

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Usa POST" }, 405);
  const key = process.env.ANTHROPIC_API_KEY, pass = process.env.APP_PASSWORD;
  if (!key || !pass) return json({ error: "falta-config" }, 500);
  let body;
  try { body = await req.json(); } catch { return json({ error: "Datos inválidos" }, 400); }
  if (String(body.pass || "") !== pass) return json({ error: "clave" }, 401);

  const lang = body.lang === "en" ? "inglés" : "español";
  if (body.mode === "carrusel") return carrusel(body, key, lang);
  const transcript = String(body.transcript || "").slice(0, 24000);
  const about = String(body.about || "").slice(0, 1500);
  if (!transcript.trim() && !about.trim()) return json({ error: "vacío" }, 400);
  const dest = { yt: "YouTube (horizontal)", reels: "Reels y TikTok (vertical)", ig: "Instagram (vertical)" }[body.dest] || (body.vertical ? "Reels, TikTok e Instagram (vertical)" : "YouTube y Facebook");

  const system = `Eres una experta en contenido para redes sociales que ayuda a emprendedoras hispanas a vender con videos cortos.
Escribes en ${lang} natural, cálido y directo, sin palabras rebuscadas. Nunca inventas datos, precios ni resultados que no estén en el video.
Respondes SOLO con un objeto JSON válido, sin texto antes ni después.`;

  const user = `Este es un video de ${Math.round(body.dur || 0)} segundos para ${dest}.
${body.brand ? `Marca o negocio: ${String(body.brand).slice(0, 120)}.` : ""}
${about ? `De qué trata, en palabras de la creadora: ${about}` : ""}
${transcript ? `Lo que dice en el video, con el segundo en que lo dice:\n${transcript}` : ""}

Devuelve este JSON:
{
  "hooks": ["3 hooks distintos para los primeros 3 segundos, de máximo 10 palabras cada uno, que den curiosidad o toquen un dolor"],
  "frases": [{"t": segundo_donde_poner_la_frase, "texto": "frase corta para la pantalla, máximo 6 palabras"}],
  "caption": "texto para Instagram y Facebook: 3 a 6 líneas cortas, con un emoji o dos, y un llamado a la acción al final",
  "hashtags": ["8 a 12 hashtags relevantes, mezcla de populares y de nicho"],
  "titulo": "título para YouTube de máximo 60 caracteres",
  "miniatura": "texto para la miniatura, máximo 5 palabras",
  "consejo": "un consejo breve para que este video funcione mejor"
}
Pon de 3 a 6 frases, repartidas a lo largo del video, en momentos que tengan sentido con lo que se dice; el segundo debe estar entre 0 y ${Math.max(1, Math.floor((body.dur || 60) - 1))}.`;

  let r;
  try {
    r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, max_tokens: 1800, system, messages: [{ role: "user", content: user }] }),
    });
  } catch (e) { return json({ error: "sin-conexion" }, 502); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) return json({ error: "claude", status: r.status, detail: data && data.error && data.error.message }, 502);
  const text = (data.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
  const m = text.match(/\{[\s\S]*\}/);
  let out;
  try { out = JSON.parse(m ? m[0] : text); } catch { return json({ error: "formato", raw: text.slice(0, 500) }, 502); }
  return json({ ok: true, ideas: out, usage: data.usage || null });
};

// 🖼 Carrusel: la creadora da el tema y Claude escribe las láminas (portada, contenido y cierre con llamado a la acción)
async function carrusel(body, key, lang) {
  const tema = String(body.about || "").slice(0, 1500).trim();
  if (!tema) return json({ error: "vacío" }, 400);
  const n = Math.max(4, Math.min(10, Math.round(+body.n || 7)));
  const system = `Eres una experta en carruseles de Instagram para emprendedoras hispanas. Escribes en ${lang} natural, cálido y directo.
Los carruseles enganchan en la primera lámina, enseñan algo útil y cierran con un llamado a la acción. Nunca inventas datos, precios ni resultados.
Respondes SOLO con un objeto JSON válido, sin texto antes ni después.`;
  const user = `Tema del carrusel, en palabras de la creadora: ${tema}
${body.brand ? `Marca o negocio: ${String(body.brand).slice(0, 120)}.` : ""}
Haz exactamente ${n} láminas. Devuelve este JSON:
{
  "slides": [{"titulo": "máximo 8 palabras", "texto": "máximo 30 palabras, frases cortas; puede ir vacío en la portada"}],
  "caption": "texto para la publicación: 3 a 6 líneas cortas, uno o dos emojis y un llamado a la acción",
  "hashtags": ["8 a 12 hashtags relevantes"]
}
La lámina 1 es la portada: un título que dé curiosidad o toque un dolor. La última invita a guardar, comentar o seguir.`;
  let r;
  try {
    r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, max_tokens: 1800, system, messages: [{ role: "user", content: user }] }),
    });
  } catch (e) { return json({ error: "sin-conexion" }, 502); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) return json({ error: "claude", status: r.status, detail: data && data.error && data.error.message }, 502);
  const text = (data.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
  const m = text.match(/\{[\s\S]*\}/);
  let out;
  try { out = JSON.parse(m ? m[0] : text); } catch { return json({ error: "formato", raw: text.slice(0, 500) }, 502); }
  if (!Array.isArray(out.slides) || !out.slides.length) return json({ error: "formato" }, 502);
  return json({ ok: true, carrusel: out, usage: data.usage || null });
}
