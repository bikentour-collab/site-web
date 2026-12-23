// Tableau de bord SEO de l'admin (/admin/seo/) : Google Search Console + Google Analytics 4 (API Data).
// Variables Railway :
//   GOOGLE_SERVICE_ACCOUNT : contenu JSON de la clé du compte de service Google (ou ce même JSON encodé en base64)
//   GSC_SITE               : propriété Search Console, par défaut « sc-domain:bikentour.com »
//   GA4_PROPERTY_ID        : identifiant numérique de la propriété GA4 (Admin GA4 → Détails de la propriété)
// Le compte de service doit être ajouté comme utilisateur (lecture) dans Search Console et dans la propriété GA4.
'use strict';
const crypto = require('crypto');

const OAUTH_URL = () => process.env.GOOGLE_OAUTH_URL || 'https://oauth2.googleapis.com/token';
const GSC_URL = () => process.env.GSC_API_URL || 'https://www.googleapis.com/webmasters/v3';
const GA4_URL = () => process.env.GA4_API_URL || 'https://analyticsdata.googleapis.com/v1beta';
const SCOPES = 'https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly';
const EVENTS = ['reservation_lokki', 'generate_lead', 'sign_up', 'demande_fiche_gpx', 'clic_telephone', 'clic_whatsapp', 'candidature'];

function serviceAccount() {
  const raw = (process.env.GOOGLE_SERVICE_ACCOUNT || '').trim();
  if (!raw) return null;
  try {
    const txt = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    const sa = JSON.parse(txt);
    return sa.client_email && sa.private_key ? sa : null;
  } catch (e) { return null; }
}
const b64u = b => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

let token = null, tokenExp = 0;
async function accessToken() {
  if (token && Date.now() < tokenExp - 60000) return token;
  const sa = serviceAccount();
  if (!sa) throw new Error('compte de service absent ou illisible');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' +
    b64u(JSON.stringify({ iss: sa.client_email, scope: SCOPES, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key);
  const r = await fetch(OAUTH_URL(), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + b64u(sig) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('jeton Google refusé (' + r.status + ')');
  token = j.access_token; tokenExp = Date.now() + (j.expires_in || 3600) * 1000;
  return token;
}
async function gpost(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + await accessToken(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = (j.error && j.error.message) || '';
    const disabled = /has not been used|is disabled|SERVICE_DISABLED|accessNotConfigured/i.test(msg);
    const e = new Error(disabled ? "API non activée dans le projet Google Cloud (bouton « Activer » sur la page indiquée)"
      : r.status === 403 ? 'accès refusé : ajoutez le compte de service comme utilisateur (lecture)' : `erreur Google ${r.status}`);
    e.detail = msg.slice(0, 200); throw e;
  }
  return j;
}

const iso = d => d.toISOString().slice(0, 10);
const daysAgo = n => { const d = new Date(); d.setUTCDate(d.getUTCDate() - n); return d; };

// Périodes comparées : la période choisie (7, 28 ou 90 jours), la même période un an avant (N-1) et deux ans avant (N-2).
// Décalage de 364 et 728 jours pour garder les mêmes jours de la semaine (samedi face à samedi).
const SHIFT = [0, 364]; // N et N-1 (N-2 retiré à la demande du client)
const LABELS = ['Période actuelle', 'N-1', 'N-2'];
const addDays = (d, n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() - n); return x; };

// ---------------- Search Console (Google conserve 16 mois de données : N-2 n'est pas disponible)
async function gsc(days) {
  const site = process.env.GSC_SITE || 'sc-domain:bikentour.com';
  const url = `${GSC_URL()}/sites/${encodeURIComponent(site)}/searchAnalytics/query`;
  // les données Search Console arrivent avec 2 à 3 jours de décalage
  const end = daysAgo(2), start = daysAgo(days + 1);
  const q = (s, e, extra) => gpost(url, { startDate: iso(s), endDate: iso(e), dataState: 'all', ...extra });
  const row = x => (x.rows && x.rows[0]) || { clicks: 0, impressions: 0, ctr: 0, position: 0 };
  const map = (x, k) => (x.rows || []).map(r => ({ [k]: r.keys[0], clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position }));
  const LIMIT = daysAgo(16 * 30); // limite de conservation Search Console
  const periods = await Promise.all(SHIFT.map(async (sh, i) => {
    const s = addDays(start, sh), e = addDays(end, sh);
    const base = { label: LABELS[i], start: iso(s), end: iso(e) };
    if (s < LIMIT) return { ...base, available: false, reason: 'Google Search Console conserve 16 mois de données' };
    const [tot, daily] = await Promise.all([q(s, e, {}), q(s, e, { dimensions: ['date'], rowLimit: 500 })]);
    return { ...base, available: true, totals: row(tot), daily: map(daily, 'date') };
  }));
  const TYPES = ['web', 'image', 'video', 'news', 'discover'];
  const [queries, pages, devices, countries, ...types] = await Promise.all([
    q(start, end, { dimensions: ['query'], rowLimit: 250 }),
    q(start, end, { dimensions: ['page'], rowLimit: 25 }),
    q(start, end, { dimensions: ['device'] }),
    q(start, end, { dimensions: ['country'], rowLimit: 12 }),
    // d'où viennent les clics Google : recherche web, Images, Vidéos, Actualités, Discover (type indisponible = 0)
    ...TYPES.map(t => q(start, end, { type: t }).catch(() => ({}))),
  ]);
  const allQ = map(queries, 'query');
  return {
    site, start: iso(start), end: iso(end), periods,
    totals: periods[0].totals,
    queries: allQ.slice(0, 25),
    // « quick wins » : requêtes vues souvent mais classées en 2e page ou bas de 1re page
    opportunities: allQ.filter(r => r.position >= 4 && r.position <= 20 && r.impressions >= 20).sort((a, b) => b.impressions - a.impressions).slice(0, 12),
    pages: map(pages, 'page'),
    devices: map(devices, 'device'),
    countries: map(countries, 'country').sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions),
    sources: TYPES.map((t, i) => ({ type: t, ...row(types[i]) })).filter(r => r.clicks || r.impressions),
  };
}

// ---------------- Google Analytics 4
async function ga4(days) {
  const prop = String(process.env.GA4_PROPERTY_ID || '').replace(/\D/g, '');
  const url = `${GA4_URL()}/properties/${prop}:runReport`;
  const rep = body => gpost(url, body);
  const M = ['activeUsers', 'sessions', 'screenPageViews', 'engagementRate', 'averageSessionDuration'];
  const num = v => Number(v || 0);
  const rows = (x, k, ms) => (x.rows || []).map(r => ({ [k]: r.dimensionValues[0].value, ...Object.fromEntries(ms.map((m, i) => [m, num(r.metricValues[i].value)])) }));
  const end = daysAgo(1), start = daysAgo(days);
  const periods = await Promise.all(SHIFT.map(async (sh, i) => {
    const s = addDays(start, sh), e = addDays(end, sh);
    const range = { startDate: iso(s), endDate: iso(e) };
    const [tot, daily] = await Promise.all([
      rep({ dateRanges: [range], metrics: M.map(name => ({ name })) }),
      rep({ dateRanges: [range], dimensions: [{ name: 'date' }], metrics: [{ name: 'sessions' }, { name: 'activeUsers' }], orderBys: [{ dimension: { dimensionName: 'date' } }], limit: 400 }),
    ]);
    const r = (tot.rows || [])[0];
    const totals = Object.fromEntries(M.map((m, j) => [m, r ? num(r.metricValues[j].value) : 0]));
    const d = rows(daily, 'date', ['sessions', 'activeUsers']).map(x => ({ ...x, date: `${x.date.slice(0, 4)}-${x.date.slice(4, 6)}-${x.date.slice(6, 8)}` }));
    // pas de données du tout = la propriété GA4 n'existait pas encore ou ne mesurait pas le site
    return { label: LABELS[i], start: iso(s), end: iso(e), available: d.length > 0 || totals.sessions > 0, reason: 'aucune donnée Google Analytics sur cette période', totals, daily: d };
  }));
  const range = { startDate: iso(start), endDate: iso(end) };
  const [pages, channels, events, countries] = await Promise.all([
    rep({ dateRanges: [range], dimensions: [{ name: 'pagePath' }], metrics: [{ name: 'screenPageViews' }, { name: 'activeUsers' }], orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }], limit: 15 }),
    rep({ dateRanges: [range], dimensions: [{ name: 'sessionDefaultChannelGroup' }], metrics: [{ name: 'sessions' }], orderBys: [{ metric: { metricName: 'sessions' }, desc: true }], limit: 8 }),
    rep({ dateRanges: [range], dimensions: [{ name: 'eventName' }], metrics: [{ name: 'eventCount' }],
      dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: EVENTS } } } }),
    rep({ dateRanges: [range], dimensions: [{ name: 'countryId' }], metrics: [{ name: 'activeUsers' }], orderBys: [{ metric: { metricName: 'activeUsers' }, desc: true }], limit: 8 }),
  ]);
  const ev = Object.fromEntries(EVENTS.map(e => [e, 0]));
  rows(events, 'event', ['count']).forEach(r => { ev[r.event] = r.count; });
  return {
    property: prop, start: iso(start), end: iso(end), periods,
    totals: periods[0].totals,
    pages: rows(pages, 'page', ['views', 'users']),
    channels: rows(channels, 'channel', ['sessions']),
    countries: rows(countries, 'country', ['users']),
    events: ev,
  };
}

const cache = new Map();
async function dashboard(days) {
  const key = String(days);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return { ...hit.data, cached: true };
  const conf = { serviceAccount: !!serviceAccount(), gsc: !!serviceAccount(), ga4: !!(serviceAccount() && String(process.env.GA4_PROPERTY_ID || '').replace(/\D/g, '')) };
  const out = { days, generatedAt: new Date().toISOString(), configured: conf, email: (serviceAccount() || {}).client_email || '' };
  const run = async (name, fn) => {
    try { out[name] = await fn(days); }
    catch (e) { out[name] = { error: e.message, detail: e.detail || '' }; console.error(`Tableau SEO (${name}) :`, e.message, e.detail || ''); }
  };
  await Promise.all([conf.gsc && run('gsc', gsc), conf.ga4 && run('ga4', ga4)].filter(Boolean));
  const ok = (!out.gsc || !out.gsc.error) && (!out.ga4 || !out.ga4.error);
  if (ok) cache.set(key, { at: Date.now(), data: out });
  return out;
}

async function handleSeoAdmin(req, res, u, SECURITY_HEADERS) {
  const json = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS }); res.end(JSON.stringify(obj)); };
  if (req.method !== 'GET' || !u.pathname.endsWith('/donnees')) return json(404, { ok: false });
  const days = [7, 28, 90].includes(Number(u.searchParams.get('jours'))) ? Number(u.searchParams.get('jours')) : 28;
  if (u.searchParams.get('rafraichir') === '1') cache.delete(String(days));
  // compteur maison : toujours frais (pas de cache, lu en mémoire)
  try { return json(200, { ...(await dashboard(days)), visites: require('./stats').report(days) }); }
  catch (e) { console.error('Tableau SEO :', e.message); return json(500, { ok: false }); }
}

module.exports = { handleSeoAdmin, EVENTS };
