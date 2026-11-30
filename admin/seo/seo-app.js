(() => {
  const $ = (id) => document.getElementById(id);
  const nf = new Intl.NumberFormat('fr-FR');
  const pct = (v) => (v * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' %';
  const dur = (s) => { s = Math.round(s); return s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}` : `${s} s`; };
  const dshort = (d) => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  let days = 28;

  /* ---------- tuiles chiffrées ---------- */
  function kpi(label, value, prev, opts = {}) {
    const k = el('div', 'kpi');
    k.append(el('span', 'kpi-label', label), el('span', 'kpi-value', opts.fmt ? opts.fmt(value) : nf.format(Math.round(value))));
    if (prev !== undefined && prev !== null) {
      let delta, txt;
      if (opts.abs) { delta = value - prev; txt = (delta > 0 ? '+' : '') + delta.toLocaleString('fr-FR', { maximumFractionDigits: 1 }); }
      else if (prev > 0) { delta = (value - prev) / prev; txt = (delta > 0 ? '+' : '') + Math.round(delta * 100) + ' %'; }
      if (txt) {
        const good = opts.lowerIsBetter ? delta < 0 : delta > 0;
        const d = el('span', 'kpi-delta ' + (Math.abs(delta) < 0.005 ? '' : good ? 'up' : 'down'), `${txt} vs période précédente`);
        k.append(d);
      } else k.append(el('span', 'kpi-delta', 'pas de comparaison'));
    }
    if (opts.help) k.append(el('span', 'kpi-help', opts.help));
    return k;
  }

  /* ---------- graphique en ligne (une seule série) avec info-bulle ---------- */
  function lineChart(box, points, label) {
    box.textContent = '';
    if (!points.length) { box.append(el('p', 'tbl empty', 'Pas encore de données sur cette période.')); return; }
    const W = 1000, H = 220, L = 44, R = 12, T = 12, B = 26;
    const max = Math.max(1, ...points.map((p) => p.v));
    const nice = (m) => { const p = Math.pow(10, Math.floor(Math.log10(m))); return Math.ceil(m / p) * p; };
    const top = nice(max);
    const x = (i) => L + (points.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (points.length - 1));
    const y = (v) => T + (H - T - B) * (1 - v / top);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', `${label} : ${points.length} jours, maximum ${nf.format(max)}`);
    const mk = (t, a, parent = svg) => { const e = document.createElementNS(ns, t); Object.entries(a).forEach(([k, v]) => e.setAttribute(k, v)); parent.append(e); return e; };
    const g = mk('g', { class: 'grid' }), ax = mk('g', { class: 'axis' });
    [0, 0.5, 1].forEach((f) => { const v = top * f; mk('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), 'vector-effect': 'non-scaling-stroke' }, g); const t = mk('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, ax); t.textContent = nf.format(v); });
    const step = Math.max(1, Math.round(points.length / 6));
    points.forEach((p, i) => { if (i % step === 0 || i === points.length - 1) { const t = mk('text', { x: x(i), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle' }, ax); t.textContent = dshort(p.d); } });
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
    mk('path', { class: 'area', d: `${d}L${x(points.length - 1)},${y(0)}L${x(0)},${y(0)}Z` });
    mk('path', { class: 'line', d, 'vector-effect': 'non-scaling-stroke' });
    const hv = mk('g', { class: 'hover', visibility: 'hidden' });
    const vl = mk('line', { y1: T, y2: H - B, 'vector-effect': 'non-scaling-stroke' }, hv);
    box.append(svg);
    const dot = el('div'); dot.style.cssText = 'position:absolute;width:10px;height:10px;border-radius:50%;background:var(--navy);border:2px solid #fff;transform:translate(-50%,-50%);pointer-events:none;display:none';
    const tip = el('div', 'tip'); tip.style.display = 'none'; box.append(dot, tip);
    const move = (clientX) => {
      const r = svg.getBoundingClientRect(); const fx = ((clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(points.length - 1, Math.round(((fx - L) / (W - L - R)) * (points.length - 1))));
      const px = (x(i) / W) * r.width, py = (y(points[i].v) / H) * r.height;
      vl.setAttribute('x1', x(i)); vl.setAttribute('x2', x(i)); hv.setAttribute('visibility', 'visible');
      dot.style.display = tip.style.display = 'block'; dot.style.left = px + 'px'; dot.style.top = py + 'px';
      tip.style.left = Math.min(Math.max(px, 70), r.width - 70) + 'px'; tip.style.top = py + 'px';
      tip.innerHTML = ''; tip.append(dshort(points[i].d) + ' · ', Object.assign(el('b'), { textContent: nf.format(points[i].v) }), ' ' + label.toLowerCase());
    };
    svg.addEventListener('pointermove', (e) => move(e.clientX));
    svg.addEventListener('pointerleave', () => { hv.setAttribute('visibility', 'hidden'); dot.style.display = tip.style.display = 'none'; });
  }

  /* ---------- tableaux ---------- */
  function table(box, cols, rows, barKey) {
    box.textContent = '';
    if (!rows.length) { box.append(el('p', 'empty', 'Pas encore de données sur cette période.')); return; }
    const t = el('table'), h = t.createTHead().insertRow();
    cols.forEach((c) => { const th = el('th', c.n ? 'n' : '', c.label); th.scope = 'col'; h.append(th); });
    const max = barKey ? Math.max(...rows.map((r) => r[barKey])) || 1 : 1;
    const b = t.createTBody();
    rows.forEach((r) => {
      const tr = b.insertRow();
      cols.forEach((c, ci) => {
        const td = tr.insertCell(); td.className = c.n ? 'n' : 'q';
        const v = c.f ? c.f(r[c.k], r) : r[c.k];
        if (c.href) { const a = el('a', '', v); a.href = c.href(r); a.target = '_blank'; a.rel = 'noopener'; td.append(a); } else td.textContent = v;
        if (ci === 0 && barKey) { const bar = el('span', 'bar'); bar.style.width = Math.max(2, (r[barKey] / max) * 100) + '%'; td.append(bar); }
      });
    });
    box.append(t);
  }
  const path = (u) => { try { const p = new URL(u).pathname; return p === '/' ? 'Accueil' : decodeURIComponent(p); } catch (e) { return u; } };
  const CHANNELS = { 'Organic Search': 'Recherche Google (naturel)', Direct: 'Accès direct', Referral: 'Autres sites', 'Organic Social': 'Réseaux sociaux', 'Paid Search': 'Annonces', Email: 'Email', Unassigned: 'Non attribué', 'Organic Maps': 'Google Maps', 'Organic Shopping': 'Shopping', 'Paid Social': 'Réseaux (payant)', Display: 'Display', 'Organic Video': 'Vidéo' };
  const DEVICES = { DESKTOP: 'Ordinateur', MOBILE: 'Mobile', TABLET: 'Tablette' };
  const EVENTS = [['reservation_lokki', 'Clics « Réserver »', 'vers Lokki'], ['clic_telephone', 'Appels', 'clic sur le téléphone'], ['clic_whatsapp', 'WhatsApp', 'conversations ouvertes'], ['generate_lead', 'Messages', 'formulaire de contact'], ['demande_fiche_gpx', 'Fiches GPX', 'demandées par email'], ['sign_up', 'Inscriptions', 'à la newsletter'], ['candidature', 'Candidatures', 'reçues']];

  function setup(d) {
    const box = $('setup'); box.textContent = '';
    const c = d.configured || {};
    if (c.gsc && c.ga4) { box.hidden = true; return; }
    box.hidden = false;
    const s = el('div', 'seo-setup');
    s.append(el('h2', '', 'Brancher Google (une seule fois, environ 15 minutes)'));
    s.append(el('p', 'seo-hint', 'À faire par la personne qui gère le site. Ensuite, le tableau de bord se remplit tout seul.'));
    const ol = el('ol');
    const li = (html) => { const l = el('li'); l.innerHTML = html; ol.append(l); };
    li(`Dans <a href="https://console.cloud.google.com/" target="_blank" rel="noopener">Google Cloud</a>, créez un projet, activez les API <b>Google Search Console API</b> et <b>Google Analytics Data API</b>, puis créez un <b>compte de service</b> et téléchargez sa clé (format JSON). ${c.serviceAccount ? '<span class="ok">Fait ✓</span>' : '<span class="ko">À faire</span>'}`);
    li('Dans Railway (Variables), ajoutez <code>GOOGLE_SERVICE_ACCOUNT</code> avec le contenu du fichier JSON.');
    li(`Dans <a href="https://search.google.com/search-console" target="_blank" rel="noopener">Search Console</a> → Paramètres → Utilisateurs, ajoutez ${d.email ? `<code>${d.email.replace(/</g, '')}</code>` : "l'adresse du compte de service"} avec l'accès « Restreint ». Si la propriété n'est pas « Domaine », ajoutez aussi <code>GSC_SITE</code> (ex. <code>https://www.bikentour.com/</code>).`);
    li(`Dans <a href="https://analytics.google.com/" target="_blank" rel="noopener">Google Analytics</a> → Administration → Gestion des accès à la propriété, ajoutez la même adresse en « Lecteur ». Ajoutez dans Railway <code>GA4_PROPERTY_ID</code> (Administration → Détails de la propriété, nombre à 9 chiffres). ${c.ga4 ? '<span class="ok">Fait ✓</span>' : '<span class="ko">À faire</span>'}`);
    li('Dans l\'administration du site → Coordonnées et liens, renseignez l\'<b>identifiant de mesure GA4</b> (G-XXXXXXX) pour que les visites soient comptées (après accord des visiteurs sur les cookies).');
    s.append(ol); box.append(s);
  }

  function err(boxId, e) {
    const sec = $(boxId); sec.hidden = false;
    [...sec.children].forEach((ch, i) => { if (i > 0) ch.hidden = true; });
    const p = el('div', 'seo-err', `Données indisponibles : ${e.error}.` + (e.detail ? ` (${e.detail})` : ''));
    sec.append(p);
  }

  function render(d) {
    setup(d);
    ['sec-gsc', 'sec-ga4'].forEach((id) => { const s = $(id); s.querySelectorAll('.seo-err').forEach((x) => x.remove()); [...s.children].forEach((ch) => { ch.hidden = false; }); s.hidden = true; });
    if (d.gsc) {
      if (d.gsc.error) err('sec-gsc', d.gsc);
      else {
        const g = d.gsc; $('sec-gsc').hidden = false;
        $('period-txt').textContent = `Google : du ${new Date(g.start).toLocaleDateString('fr-FR')} au ${new Date(g.end).toLocaleDateString('fr-FR')} (Google publie ses chiffres avec 2 jours de décalage).`;
        const k = $('gsc-kpis'); k.textContent = '';
        k.append(kpi('Clics depuis Google', g.totals.clicks, g.previous.clicks, { help: 'visiteurs venus de la recherche' }),
          kpi('Affichages dans Google', g.totals.impressions, g.previous.impressions, { help: 'fois où le site est apparu' }),
          kpi('Taux de clic', g.totals.ctr, g.previous.ctr, { fmt: pct, help: 'clics ÷ affichages' }),
          kpi('Position moyenne', g.totals.position, g.previous.position, { fmt: (v) => v ? v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) : '–', abs: true, lowerIsBetter: true, help: '1 = tout en haut' }));
        lineChart($('gsc-chart'), g.daily.map((r) => ({ d: r.date, v: r.clicks })), 'Clics');
        const qc = [{ label: 'Requête', k: 'query' }, { label: 'Clics', k: 'clicks', n: 1, f: (v) => nf.format(v) }, { label: 'Affichages', k: 'impressions', n: 1, f: (v) => nf.format(v) }, { label: 'Position', k: 'position', n: 1, f: (v) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) }];
        table($('gsc-queries'), qc, g.queries.slice(0, 15), 'clicks');
        table($('gsc-pages'), [{ label: 'Page', k: 'page', f: path, href: (r) => r.page }, { label: 'Clics', k: 'clicks', n: 1, f: (v) => nf.format(v) }, { label: 'Affichages', k: 'impressions', n: 1, f: (v) => nf.format(v) }], g.pages.slice(0, 15), 'clicks');
        table($('gsc-opps'), [{ label: 'Requête', k: 'query' }, { label: 'Affichages', k: 'impressions', n: 1, f: (v) => nf.format(v) }, { label: 'Position', k: 'position', n: 1, f: (v) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) }, { label: 'Clics', k: 'clicks', n: 1, f: (v) => nf.format(v) }], g.opportunities, 'impressions');
        const dev = (g.devices || []).map((r) => `${DEVICES[r.device] || r.device} ${nf.format(r.clicks)}`).join(' · ');
        if (dev) $('foot').textContent = `Clics Google par appareil : ${dev}.`;
      }
    }
    if (d.ga4) {
      if (d.ga4.error) err('sec-ga4', d.ga4);
      else {
        const a = d.ga4; $('sec-ga4').hidden = false;
        const k = $('ga-kpis'); k.textContent = '';
        k.append(kpi('Visiteurs', a.totals.activeUsers, a.previous.activeUsers),
          kpi('Visites', a.totals.sessions, a.previous.sessions),
          kpi('Pages vues', a.totals.screenPageViews, a.previous.screenPageViews),
          kpi('Durée moyenne d\'une visite', a.totals.averageSessionDuration, a.previous.averageSessionDuration, { fmt: dur }));
        lineChart($('ga-chart'), a.daily.map((r) => ({ d: r.date, v: r.sessions })), 'Visites');
        const ev = $('ga-events'); ev.textContent = '';
        EVENTS.forEach(([key, label, help]) => ev.append(kpi(label, a.events[key] || 0, undefined, { help })));
        table($('ga-pages'), [{ label: 'Page', k: 'page', f: (v) => (v === '/' ? 'Accueil' : decodeURIComponent(v)), href: (r) => r.page }, { label: 'Vues', k: 'views', n: 1, f: (v) => nf.format(v) }, { label: 'Visiteurs', k: 'users', n: 1, f: (v) => nf.format(v) }], a.pages, 'views');
        table($('ga-channels'), [{ label: 'Source', k: 'channel', f: (v) => CHANNELS[v] || v }, { label: 'Visites', k: 'sessions', n: 1, f: (v) => nf.format(v) }], a.channels, 'sessions');
        table($('ga-countries'), [{ label: 'Pays', k: 'country' }, { label: 'Visiteurs', k: 'users', n: 1, f: (v) => nf.format(v) }], a.countries, 'users');
      }
    }
    const when = new Date(d.generatedAt).toLocaleString('fr-FR', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });
    $('msg').className = 'seo-msg'; $('msg').textContent = d.cached ? `Données du ${when} (mises à jour toutes les 30 minutes).` : '';
  }

  async function load(force) {
    $('msg').className = 'seo-msg'; $('msg').textContent = 'Chargement des données Google…';
    try {
      const r = await fetch(`/admin/api/seo/donnees?jours=${days}${force ? '&rafraichir=1' : ''}`, { credentials: 'same-origin' });
      if (r.status === 401) { location.href = '/admin/login?next=/admin/seo/'; return; }
      const d = await r.json();
      if (d.ok === false) throw new Error();
      render(d);
      if (!d.gsc && !d.ga4) $('msg').textContent = '';
    } catch (e) { $('msg').className = 'seo-msg err'; $('msg').textContent = 'Le tableau de bord n\'a pas pu se charger. Réessayez dans un instant.'; }
  }
  document.querySelectorAll('.seo-seg button').forEach((b) => b.addEventListener('click', () => {
    days = +b.dataset.days; document.querySelectorAll('.seo-seg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); load();
  }));
  $('refresh').addEventListener('click', () => load(true));
  load();
})();
