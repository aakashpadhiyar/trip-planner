// Cloudflare Worker: CORS proxy for Kilo's free AI gateway so the static GitHub Pages site can use it.
// Deploy: cd worker && npx wrangler deploy   (free Cloudflare account, no card)
const KILO = 'https://api.kilo.ai/api/openrouter/chat/completions';
const ALLOWED = ['https://aakashpadhiyar.github.io', 'http://localhost:8765']; // sites allowed to call this proxy
const MAX_BODY = 100000; // chars; trip prompts are ~2 KB, StudyAI sends ~8 KB of book text plus chat history
const MODELS = ['kilo-auto/free', 'nvidia/nemotron-3.5-lightning:free']; // free models the apps may pick (default: first)
const MAX_TOKENS = 8000;

export default {
  async fetch(req) {
    const origin = req.headers.get('Origin');
    const cors = {
      'Access-Control-Allow-Origin': ALLOWED.includes(origin) ? origin : ALLOWED[0],
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin',
    };
    const reply = (body, status = 200) => new Response(body, {status, headers: {...cors, 'Content-Type': 'application/json'}});

    if (req.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors});
    if (req.method === 'GET') return reply('ok'); // app pings this to detect the proxy
    if (req.method !== 'POST') return reply('{"error":"method not allowed"}', 405);
    if (origin && !ALLOWED.includes(origin)) return reply('{"error":"origin not allowed"}', 403);

    const text = await req.text();
    if (text.length > MAX_BODY) return reply('{"error":"request too large"}', 413);
    let body;
    try { body = JSON.parse(text); } catch { return reply('{"error":"bad json"}', 400); }

    // only forward what the apps send: an allow-listed free model, capped output
    const r = await fetch(KILO, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({model: MODELS.includes(body.model) ? body.model : MODELS[0], messages: body.messages, max_tokens: Math.min(+body.max_tokens || MAX_TOKENS, MAX_TOKENS)}),
    });
    return reply(await r.text(), r.status);
  },
};
