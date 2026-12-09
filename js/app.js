// AI providers, tried in order. All keyless/free.
// 1. Kilo free gateway via a proxy: local `node server.js` (/ai) or the Cloudflare Worker (WORKER): no reply-size cap, parallel requests → fastest.
// 2. Pollinations direct from the browser: works from a plain file, but capped (~1500 tokens, 1 reply/45s).
// Not usable without an account/credits (tested): g4f.space (402 "no credits"), gen.pollinations.ai (401), Kilo /gateway (401).
// Paste your deployed Cloudflare Worker URL here (see worker/) so the hosted GitHub Pages site can use Kilo too.
const WORKER = 'https://trip-planner-ai.aakashpadhiyar.workers.dev';
const KILO = {name: 'Kilo free', model: 'kilo-auto/free', max: 6000};
const POLL = {name: 'Pollinations', url: 'https://text.pollinations.ai/openai', model: 'openai', max: 8000, json: true};
const ICON = {flight: '✈️', train: '🚆', bus: '🚌', car: '🚗', taxi: '🚕', metro: '🚇', auto: '🛺', ferry: '⛴️', walk: '🚶'};

const $ = s => document.querySelector(s);
const form = $('#form'), statusEl = $('#status'), result = $('#result');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const arr = v => Array.isArray(v) ? v : [];

// default start date: 2 weeks from now
form.date.valueAsDate = new Date(Date.now() + 14 * 864e5);

// Free tier caps each reply at ~1500 tokens, so the plan is fetched in 3 small parts.
const parts = t => {
  const head = `You are an expert Indian travel planner. Trip: "${t.from}" to "${t.to}", starting ${t.date}, ${t.days} days, ${t.people} traveller(s), TOTAL budget ₹${t.budget} INR. Consider the season. Use realistic INR estimates. Reply with ONLY compact single-line valid JSON (no indentation, no markdown), every text field very short. Shape: `;
  return [
    head + `{"options":[{"mode":"flight|train|bus|car","title":"","costPerPerson":0,"duration":"","comfort":"Low|Medium|High","changeAt":"where to change/transfer","tip":"","legs":[{"from":"","to":"","by":"flight|train|bus|car|taxi|metro|auto|ferry|walk","operator":"","duration":"","cost":0,"note":""}]}]}. One end-to-end route per mode, ONLY these modes: ${t.modes.join(', ')}. Max 4 legs each, naming real stations/airports/bus stands and exactly where to change (e.g. bus to Delhi ISBT, then flight to Srinagar, then local taxi).`,
    head + `{"hotels":[{"name":"","area":"","type":"Budget|Mid|Luxury|Homestay|Houseboat","pricePerNight":0,"note":""}],"places":[{"name":"","desc":"","tag":""}],"hiddenGems":[{"name":"","desc":"","tag":""}],"food":[{"dish":"","where":"","price":0}]}. 5 hotels across price ranges, 6 places, 5 hidden gems (offbeat, lesser-known), 6 local foods.`,
    head + `{"summary":"2 sentences","bestTime":"","budgetVerdict":"is budget enough + saving tips","costTotal":{"transport":0,"stay":0,"food":0,"activities":0},"itinerary":[{"day":1,"title":"","plan":"one short sentence"}]}. costTotal is for ALL travellers combined using the cheapest suitable transport. itinerary covers all ${t.days} days.`
  ];
};

async function call(p, text, retried) {
  const r = await fetch(p.url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({model: p.model, messages: [{role: 'user', content: text}], max_tokens: p.max, ...(p.json && {response_format: {type: 'json_object'}})})
  });
  if (r.status === 402 && !retried) { // Pollinations free tier: 1 reply / 45s per IP -> wait and retry once
    const wait = +((await r.text()).match(/Retry after (\d+)s/) || [])[1] || 45;
    const prev = statusEl.innerHTML;
    statusEl.innerHTML = `<span class="spin"></span>Free AI tier is busy — retrying in ${wait + 1}s…`;
    await new Promise(ok => setTimeout(ok, (wait + 1) * 1000));
    statusEl.innerHTML = prev;
    return call(p, text, true);
  }
  if (r.status === 403) throw new Error(p.name + ' rejected this page (it blocks localhost and file:// pages). Run `node server.js` and open http://localhost:8765 to use the free Kilo AI instead');
  if (!r.ok) throw new Error(p.name + ' returned ' + r.status);
  const m = ((await r.json()).choices?.[0]?.message?.content || '').match(/\{[\s\S]*\}/); // tolerate stray text/fences
  if (!m) throw new Error(p.name + ' reply was not JSON');
  return JSON.parse(m[0]);
}

const LOCAL = location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(location.hostname);
const kiloUrl = (async () => { // first reachable Kilo proxy: local server, else the Worker
  for (const u of ['ai', WORKER]) if (u && await fetch(u).then(r => r.ok, () => false)) return u;
  return null;
})();
let queue = Promise.resolve(); // Pollinations allows one reply at a time
const slow = text => queue = queue.catch(() => {}).then(() => call(POLL, text));
async function ask(text) {
  const url = await kiloUrl;
  if (url) try { return await call({...KILO, url}, text); } catch (e) { console.warn(e.message + ' — falling back'); }
  return slow(text);
}

const place = (p, cls, emoji, q) => `<article class="card pl ${cls}"><div class="ph" data-q="${esc(q)}">${emoji}</div><div class="pb"><h4>${esc(p.name)}</h4><p>${esc(p.desc)}</p>${p.tag ? `<div class="tags"><span class="tag">${esc(p.tag)}</span></div>` : ''}</div></article>`;
const sec = (title, list, body) => list.length ? `<details class="sec" open><summary><h2>${title}</h2></summary>${body}</details>` : '';

function render(t, d) {
  const days = t.days, people = t.people;
  const c = d.costTotal || {}, total = ['transport', 'stay', 'food', 'activities'].reduce((s, k) => s + (+c[k] || 0), 0);
  const over = total > t.budget;
  const colors = {transport: '#ff7a2f', stay: '#6c63ff', food: '#f5b400', activities: '#2eb872'};
  result.innerHTML = `
  <div class="hero" data-q="${esc(t.to)}"><h2>${esc(t.from)} → ${esc(t.to)}</h2></div>
  ${d.summary ? `<section class="card" style="margin-top:16px">
    <p>${esc(d.summary)}</p>
    <div class="stats">
      <div class="stat"><small>Duration</small><b>${days}d, ${Math.max(days - 1, 0)}n</b></div>
      <div class="stat"><small>Travellers</small><b>${people}</b></div>
      <div class="stat"><small>Budget</small><b>${inr(t.budget)}</b></div>
      <div class="stat"><small>Est. total</small><b style="color:${over ? '#c0262d' : '#1f8a4c'}">${inr(total)}</b></div>
    </div>
    <p class="verdict">📅 <b>Best time:</b> ${esc(d.bestTime)}<br>💰 ${esc(d.budgetVerdict)}</p>
    <div class="bar">${Object.keys(colors).map(k => `<span style="width:${total ? (+c[k] || 0) / total * 100 : 0}%;background:${colors[k]}"></span>`).join('')}</div>
    <div class="legend">${Object.keys(colors).map(k => `<span><i style="background:${colors[k]}"></i>${k} ${inr(c[k])}</span>`).join('')}</div>
  </section>` : ''}

  ${sec('How to get there', arr(d.options), arr(d.options).map((o, i) => `<details class="card opt" style="margin-bottom:12px"${i ? '' : ' open'}>
    <summary><b>${ICON[o.mode] || '🧭'} ${esc(o.title)}</b><span class="price">${inr(o.costPerPerson)} <small>/person</small></span></summary>
    <div class="tags"><span class="tag">⏱ ${esc(o.duration)}</span><span class="tag g">Comfort: ${esc(o.comfort)}</span><span class="tag y">${inr(o.costPerPerson * people)} for ${people}</span></div>
    <ul class="legs">${arr(o.legs).map(l => `<li><b>${ICON[l.by] || '➡️'} ${esc(l.from)} → ${esc(l.to)}</b> · ${esc(l.duration)} · ${inr(l.cost)}<small>${esc(l.operator)}${l.note ? ' — ' + esc(l.note) : ''}</small></li>`).join('')}</ul>
    ${o.changeAt ? `<div class="change">🔁 <b>Change at:</b> ${esc(o.changeAt)}</div>` : ''}
    ${o.tip ? `<p class="verdict">💡 ${esc(o.tip)}</p>` : ''}
  </details>`).join(''))}

  ${sec('Where to stay', arr(d.hotels), `<div class="grid">${arr(d.hotels).map(h => `<article class="card pl hot"><div class="ph">🏨</div><div class="pb"><h4>${esc(h.name)}</h4><p>${esc(h.area)} · ${esc(h.note)}</p><div class="tags"><span class="tag">${esc(h.type)}</span><span class="tag y">${inr(h.pricePerNight)}/night</span></div></div></article>`).join('')}</div>`)}
  ${sec('Places to visit', arr(d.places), `<div class="grid">${arr(d.places).map(p => place(p, '', '📍', p.name + ' ' + t.to)).join('')}</div>`)}
  ${sec('Hidden gems', arr(d.hiddenGems), `<div class="grid">${arr(d.hiddenGems).map(p => place(p, 'gem', '💎', p.name + ' ' + t.to)).join('')}</div>`)}
  ${sec('Local food', arr(d.food), `<div class="grid">${arr(d.food).map(f => place({name: f.dish, desc: f.where, tag: f.price ? '~' + inr(f.price) : ''}, 'food', '🍲', f.dish + ' food')).join('')}</div>`)}
  ${sec('Day-by-day', arr(d.itinerary), `<section class="card">${arr(d.itinerary).map((x, i) => `<details class="day"${i ? '' : ' open'}><summary><b class="n">Day ${esc(x.day)}</b><b>${esc(x.title)}</b></summary><p class="verdict">${esc(x.plan)}</p></details>`).join('')}</section>`)}`;
  photos();
}

// Photos: first Wikipedia search hit's thumbnail (open, keyless). Emoji stays if nothing found.
const imgs = {};
const wiki = q => imgs[q] ??= fetch(`https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=1&prop=pageimages&piprop=thumbnail&pithumbsize=500&format=json&origin=*`)
  .then(r => r.json()).then(j => Object.values(j.query?.pages || {})[0]?.thumbnail?.source).catch(() => null);
function photos() {
  result.querySelectorAll('[data-q]').forEach(async el => {
    const u = await wiki(el.dataset.q);
    if (!u) return;
    el.style.backgroundImage = `url("${u.replace(/"/g, '%22')}")`;
    if (el.classList.contains('ph')) { el.classList.add('img'); el.textContent = ''; }
  });
}

// ---- Place search (OpenStreetMap Nominatim; keyless) ----
// ponytail: Nominatim asks for ≤1 req/s and discourages autocomplete; 450ms debounce is OK for personal use. Swap GEO for a Photon instance for heavy traffic. India-only via countrycodes.
const GEO = 'https://nominatim.openstreetmap.org/search';
const geo = (q, signal) => fetch(`${GEO}?q=${encodeURIComponent(q)}&format=jsonv2&addressdetails=1&limit=6&countrycodes=in&accept-language=en`, {signal})
  .then(r => r.json()).then(a => Array.isArray(a) ? a.sort((x, y) => y.importance - x.importance) : []); // Nominatim's own order often puts tiny villages first
const label = r => [r.name || r.display_name.split(',')[0], r.address?.state].filter((v, i, a) => v && a.indexOf(v) === i).join(', ');
const sub = r => [r.address?.state_district || r.address?.county, r.address?.state].filter((v, i, a) => v && a.indexOf(v) === i && v !== (r.name)).join(', ') || 'India';
const placeIcon = r => ({city: '🏙️', town: '🏘️', village: '🏡', hamlet: '🏡', suburb: '🌆', neighbourhood: '🌆', quarter: '🌆', state: '🗺️', region: '🗺️', state_district: '🗺️', county: '🗺️', aerodrome: '✈️', station: '🚉', peak: '🏔️', water: '🌊', lake: '🌊', attraction: '🎡'}[r.addresstype] || {railway: '🚉', aeroway: '✈️', natural: '🏞️', tourism: '🎒', waterway: '🌊'}[r.category] || '📍');
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
const setPlace = (input, r) => { input.value = label(r); input.dataset.lat = r.lat; input.dataset.lon = r.lon; };

function suggest(input) {
  const ul = input.nextElementSibling;
  let items = [], hi = -1, timer, ctl;
  const pick = r => { setPlace(input, r); ul.hidden = true; updateMap(); };
  const draw = () => {
    ul.innerHTML = items.map((r, i) => `<li role="option" data-i="${i}" class="${i === hi ? 'on' : ''}"><span class="si">${placeIcon(r)}</span><span><b>${esc(r.name || r.display_name.split(',')[0])}</b><small>${esc(sub(r))}</small></span></li>`).join('') || '<li class="none">No places found</li>';
    ul.hidden = false;
  };
  input.addEventListener('input', () => {
    delete input.dataset.lat; delete input.dataset.lon;
    clearTimeout(timer); ctl?.abort();
    if (input.value.trim().length < 2) { ul.hidden = true; return; }
    timer = setTimeout(async () => {
      ctl = new AbortController();
      try { items = await geo(input.value.trim(), ctl.signal); } catch { return; }
      hi = -1; draw();
    }, 450);
  });
  input.addEventListener('keydown', e => {
    if (ul.hidden || !items.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; draw(); }
    else if (e.key === 'Enter' && hi >= 0) { e.preventDefault(); pick(items[hi]); }
    else if (e.key === 'Escape') ul.hidden = true;
  });
  input.addEventListener('blur', () => { ul.hidden = true; });
  ul.addEventListener('mousedown', e => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); pick(items[li.dataset.i]); } });
}
suggest(form.from); suggest(form.to);

$('#swap').onclick = () => {
  const [a, b] = [form.from, form.to];
  [a.value, b.value] = [b.value, a.value];
  for (const k of ['lat', 'lon']) { const x = a.dataset[k]; a.dataset[k] = b.dataset[k] ?? ''; b.dataset[k] = x ?? ''; if (!a.dataset[k]) delete a.dataset[k]; if (!b.dataset[k]) delete b.dataset[k]; }
  updateMap();
};

// Fill coords for typed-but-not-picked names (first match), one request per ~1s.
async function resolve() {
  for (const i of [form.from, form.to]) {
    if (i.dataset.lat || !i.value.trim()) continue;
    const r = (await geo(i.value.trim()).catch(() => []))[0];
    if (r) setPlace(i, r);
    await sleep(1100);
  }
  updateMap();
}

// ---- Map (Leaflet + OSM tiles + OSRM road route) ----
const map = window.L && L.map('map').setView([22.5, 79], 4);
if (map) L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 18, attribution: '© OpenStreetMap'}).addTo(map);
const group = map && L.layerGroup().addTo(map);
let seq = 0;
async function updateMap() {
  if (!map) return;
  const me = ++seq, info = $('#mapInfo');
  const pts = [[form.from, 'A'], [form.to, 'B']].filter(([i]) => i.dataset.lat).map(([i, k]) => ({k, name: i.value, p: [+i.dataset.lat, +i.dataset.lon]}));
  group.clearLayers();
  pts.forEach(x => L.marker(x.p, {icon: L.divIcon({className: '', html: `<div class="pin">${x.k}</div>`, iconSize: [30, 30], iconAnchor: [15, 15]})}).bindTooltip(x.name).addTo(group));
  if (pts.length < 2) { info.textContent = 'Pick From and To to see the route.'; if (pts[0]) map.setView(pts[0].p, 8); return; }
  const [a, b] = pts.map(x => x.p);
  const line = L.polyline([a, b], {color: '#ff7a2f', weight: 3, dashArray: '8 8'}).addTo(group);
  map.fitBounds(L.latLngBounds([a, b]), {padding: [40, 40]});
  info.textContent = `~${Math.round(map.distance(a, b) / 1000)} km in a straight line`;
  try { // road route; falls back to the dashed line above
    const j = await (await fetch(`https://router.project-osrm.org/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=simplified&geometries=geojson`)).json();
    const r = j.routes?.[0];
    if (!r || me !== seq) return;
    group.removeLayer(line);
    const road = L.geoJSON(r.geometry, {style: {color: '#ff7a2f', weight: 4}}).addTo(group);
    map.fitBounds(road.getBounds(), {padding: [40, 40]});
    const h = r.duration / 3600;
    info.textContent = `🚗 ${Math.round(r.distance / 1000)} km by road · ~${Math.floor(h)}h ${Math.round(h % 1 * 60)}m drive`;
  } catch {}
}

// Transport: max 2 at once (free AI tier reply size limit)
const boxes = [...form.querySelectorAll('[name=mode]')];
const capModes = () => { const n = boxes.filter(b => b.checked).length; boxes.forEach(b => b.disabled = n >= 2 && !b.checked); };
form.querySelector('.modes').onchange = capModes; capModes();

// saved trips (localStorage)
const KEY = 'triplanner.trips';
const load = () => JSON.parse(localStorage.getItem(KEY) || '[]');
function drawSaved() {
  $('#saved').innerHTML = load().map((s, i) => `<li data-i="${i}"><span>${esc(s.t.from)} → ${esc(s.t.to)}<small>${esc(s.t.days)} days · ${inr(s.t.budget)}</small></span><b class="x" data-x="${i}" title="Delete">✕</b></li>`).join('') || '<li style="cursor:default;color:#6b6b7b">No trips yet</li>';
}
$('#saved').onclick = e => {
  const list = load();
  if (e.target.dataset.x) { list.splice(e.target.dataset.x, 1); localStorage.setItem(KEY, JSON.stringify(list)); return drawSaved(); }
  const li = e.target.closest('li[data-i]'); if (!li) return;
  const {t, d} = list[li.dataset.i];
  statusEl.textContent = ''; render(t, d);
  scrollTo({top: result.offsetTop - 20, behavior: 'smooth'});
};
$('#newTrip').onclick = () => { result.innerHTML = statusEl.textContent = ''; scrollTo({top: 0, behavior: 'smooth'}); form.from.focus(); };

form.onsubmit = async e => {
  e.preventDefault();
  const f = new FormData(form);
  const t = {from: f.get('from').trim(), to: f.get('to').trim(), date: f.get('date'), days: +f.get('days'), budget: +f.get('budget'), people: +f.get('people'), modes: f.getAll('mode')};
  if (!t.modes.length) { statusEl.className = 'err'; statusEl.textContent = 'Pick at least one transport mode.'; return; }
  $('#go').disabled = true; result.innerHTML = '';
  statusEl.className = ''; statusEl.innerHTML = '<span class="spin"></span>Finding places…';
  await resolve();
  t.from = form.from.value.trim(); t.to = form.to.value.trim();
  statusEl.className = '';
  const d = {};
  const fast = !!(await kiloUrl);
  const run = async text => { Object.assign(d, await ask(text)); render(t, d); };
  try {
    statusEl.innerHTML = fast
      ? '<span class="spin"></span>Planning your trip with the free Kilo AI — about a minute…'
      : `<span class="spin"></span>Planning with the free Pollinations AI, one part at a time (~45s each)…${LOCAL ? ' Run <code>node server.js</code> for the faster mode.' : ''}`;
    if (fast) await Promise.all(parts(t).map(run));
    else for (const text of parts(t)) await run(text);
    statusEl.textContent = '';
    localStorage.setItem(KEY, JSON.stringify([{t, d}, ...load()].slice(0, 10)));
    drawSaved();
  } catch (err) {
    statusEl.className = 'err'; statusEl.textContent = 'Could not finish the plan: ' + err.message + '. What loaded is shown above — try again for the rest.';
  } finally { $('#go').disabled = false; }
};
drawSaved();
resolve(); // show default route on the map
