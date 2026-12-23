// Compteur de visites « maison », sans cookie (mesure d'audience exemptée de consentement, recommandations CNIL) :
// - compte les pages HTML servies avec succès, hors robots, administrateurs connectés et préchargements ;
// - « visiteur » = une empreinte anonyme (IP + navigateur + sel aléatoire du jour) gardée en mémoire le temps
//   de la journée, jamais écrite sur disque : impossible de suivre quelqu'un d'un jour à l'autre ;
// - ne stocke que des totaux par jour (pages vues, visiteurs, pages, sites d'origine, type d'appareil), 25 mois maximum.
// Stockage : volume Railway (RAILWAY_VOLUME_MOUNT_PATH, ex. /data) ou STATS_DIR. Sans volume, les chiffres
// restent en mémoire et repartent de zéro à chaque redéploiement.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DIR = process.env.STATS_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || '';
const FILE = DIR ? path.join(DIR, 'visites.json') : '';
const KEEP_DAYS = 760; // environ 25 mois (comparaison avec l'année précédente)
const MAX_KEYS = 300; // pages ou sites d'origine différents gardés par jour

const BOT = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|embedly|quora link|whatsapp|telegram|skype|discord|preview|monitor|uptime|pingdom|lighthouse|headless|phantom|python|curl|wget|go-http|java\/|axios|node-fetch|okhttp|scrapy|httpclient|semrush|ahrefs|mj12|dotbot|petal|yandex|baidu|bytespider|gptbot|claude|anthropic|perplexity|ccbot|google-extended|applebot|duckduckbot|qwant|seznam|ia_archiver/i;

let data = { since: null, days: {} };
let dirty = false;
let today = '', salt = '', seen = new Set();

const dayOf = (d = new Date()) => {
  // jour civil à Paris (la boutique est à Nantes)
  const p = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return p; // AAAA-MM-JJ
};

function load() {
  if (!FILE) return;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (j && j.days) data = j;
  } catch (e) { /* premier démarrage : pas encore de fichier */ }
}

function save() {
  if (!FILE || !dirty) return;
  try {
    fs.mkdirSync(DIR, { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, FILE);
    dirty = false;
  } catch (e) { console.error('Compteur de visites : écriture impossible', e.message); }
}

function prune() {
  const keys = Object.keys(data.days).sort();
  while (keys.length > KEEP_DAYS) delete data.days[keys.shift()];
}

function bump(obj, key) {
  if (obj[key] !== undefined) obj[key]++;
  else if (Object.keys(obj).length < MAX_KEYS) obj[key] = 1;
  else obj['(autres)'] = (obj['(autres)'] || 0) + 1;
}

function source(ref, host) {
  if (!ref) return '(accès direct)';
  let h;
  try { h = new URL(ref).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return '(accès direct)'; }
  if (!h || h === host.replace(/^www\./, '') || h.endsWith('.up.railway.app')) return null; // navigation interne
  if (/(^|\.)google\./.test(h)) return 'Google';
  if (/(^|\.)bing\.com$/.test(h)) return 'Bing';
  if (/(^|\.)(duckduckgo\.com|qwant\.com|ecosia\.org|yahoo\.com|search\.brave\.com)$/.test(h)) return 'Autres moteurs';
  if (/(^|\.)(facebook\.com|fb\.com|instagram\.com|l\.instagram\.com|linkedin\.com|lnkd\.in|t\.co|x\.com|twitter\.com|pinterest\.[a-z.]+|youtube\.com|tiktok\.com)$/.test(h)) return 'Réseaux sociaux';
  if (/(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com)$/.test(h)) return 'Assistants IA';
  return h;
}

// à appeler pour chaque page HTML servie avec le statut 200
function record(req, pagePath) {
  try {
    if (req.method !== 'GET') return;
    const ua = req.headers['user-agent'] || '';
    if (!ua || BOT.test(ua)) return;
    const purpose = (req.headers['sec-purpose'] || req.headers.purpose || '').toLowerCase();
    if (purpose.includes('prefetch') || purpose.includes('prerender')) return;
    if (!/text\/html/.test(req.headers.accept || '')) return;
    const dest = req.headers['sec-fetch-dest'];
    if (dest && dest !== 'document') return;

    const d = dayOf();
    if (d !== today) { today = d; salt = crypto.randomBytes(16).toString('hex'); seen = new Set(); }
    if (!data.since) data.since = d;
    const day = data.days[d] || (data.days[d] = { pv: 0, uv: 0, mobile: 0, desktop: 0, pages: {}, refs: {} });

    day.pv++;
    bump(day.pages, pagePath.replace(/\/$/, '') || '/');
    const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
    const id = crypto.createHash('sha256').update(salt + ip + ua).digest('hex').slice(0, 20);
    if (!seen.has(id)) {
      seen.add(id);
      day.uv++;
      if (/Mobi|Android|iPhone|iPad/i.test(ua)) day.mobile++; else day.desktop++;
      const src = source(req.headers.referer || '', (req.headers.host || '').split(':')[0].toLowerCase());
      if (src) bump(day.refs, src);
    }
    dirty = true;
    if (Object.keys(data.days).length > KEEP_DAYS) prune();
  } catch (e) { /* le comptage ne doit jamais casser l'affichage d'une page */ }
}

// totaux sur une période [start, end] (AAAA-MM-JJ inclus)
function range(start, end) {
  const daily = [], pages = {}, refs = {};
  let pv = 0, uv = 0, mobile = 0, desktop = 0;
  for (let t = new Date(start + 'T12:00:00Z'); t.toISOString().slice(0, 10) <= end; t.setUTCDate(t.getUTCDate() + 1)) {
    const k = t.toISOString().slice(0, 10), x = data.days[k];
    daily.push({ date: k, visitors: x ? x.uv : 0, views: x ? x.pv : 0 });
    if (!x) continue;
    pv += x.pv; uv += x.uv; mobile += x.mobile; desktop += x.desktop;
    for (const [p, n] of Object.entries(x.pages)) pages[p] = (pages[p] || 0) + n;
    for (const [s, n] of Object.entries(x.refs)) refs[s] = (refs[s] || 0) + n;
  }
  const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
  return {
    totals: { visitors: uv, views: pv, viewsPerVisitor: uv ? pv / uv : 0 },
    daily,
    pages: top(pages, 15).map(([page, views]) => ({ page, views })),
    sources: top(refs, 10).map(([source, visitors]) => ({ source, visitors })),
    devices: [{ device: 'MOBILE', visitors: mobile }, { device: 'DESKTOP', visitors: desktop }].filter((r) => r.visitors)
  };
}

function report(days) {
  const iso = (d) => d.toISOString().slice(0, 10);
  const end = new Date(dayOf() + 'T12:00:00Z');
  const start = new Date(end); start.setUTCDate(start.getUTCDate() - (days - 1));
  const periods = [0, 364].map((shift, i) => {
    const s = new Date(start), e = new Date(end);
    s.setUTCDate(s.getUTCDate() - shift); e.setUTCDate(e.getUTCDate() - shift);
    const r = range(iso(s), iso(e));
    const available = !!data.since && data.since <= iso(e);
    return { label: i ? 'N-1' : 'Période', start: iso(s), end: iso(e), available,
      reason: data.since ? `compteur installé le ${data.since}` : 'compteur pas encore démarré', ...r };
  });
  // tant qu'il n'y a pas d'historique, la courbe commence au jour d'installation du compteur
  if (data.since && !periods[1].available && data.since > periods[0].start) Object.assign(periods[0], range(data.since, periods[0].end), { start: data.since });
  return { stored: !!FILE, since: data.since, start: periods[0].start, end: periods[0].end, periods, ...periods[0] };
}

load();
setInterval(save, 60 * 1000).unref();
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { dirty = true; save(); process.exit(0); });

module.exports = { record, report, save };
