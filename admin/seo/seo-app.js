(() => {
  const $ = (id) => document.getElementById(id);
  const nf = new Intl.NumberFormat('fr-FR');
  const pct = (v) => (v * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' %';
  const dur = (s) => { s = Math.round(s); return s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}` : `${s} s`; };
  const dshort = (d) => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  let days = 28;

  /* ---------- tuiles chiffrées : valeur actuelle, puis écart avec N-1 ---------- */
  function kpi(label, value, comps, opts = {}) {
    const k = el('div', 'kpi');
    const f = (v) => (opts.fmt ? opts.fmt(v) : nf.format(Math.round(v)));
    k.append(el('span', 'kpi-label', label), el('span', 'kpi-value', f(value)));
    (comps || []).forEach(([name, prev]) => {
      if (prev === null || prev === undefined) { k.append(el('span', 'kpi-delta', `${name} : indisponible`)); return; }
      let delta, txt;
      if (opts.abs) { delta = value - prev; txt = (delta > 0 ? '+' : '') + delta.toLocaleString('fr-FR', { maximumFractionDigits: 1 }); }
      else if (prev > 0) { delta = (value - prev) / prev; txt = (delta > 0 ? '+' : '') + Math.round(delta * 100) + ' %'; }
      if (!txt) { k.append(el('span', 'kpi-delta', `${name} : ${f(prev)}`)); return; }
      const good = opts.lowerIsBetter ? delta < 0 : delta > 0;
      k.append(el('span', 'kpi-delta ' + (Math.abs(delta) < 0.005 ? '' : good ? 'up' : 'down'), `${txt} vs ${name} (${f(prev)})`));
    });
    if (opts.help) k.append(el('span', 'kpi-help', opts.help));
    return k;
  }
  const comps = (periods, key) => periods.slice(1).filter((p) => p.available && p.totals).map((p) => [p.label, p.totals[key]]);

  /* ---------- graphique : période actuelle, N-1 superposées jour par jour ---------- */
  const COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)'];
  const DASH = ['', '6 4', '2 4'];
  const dlong = (d) => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  function seriesOf(periods, key, length) {
    // aligne chaque période jour par jour sur la période actuelle (jours sans donnée = 0)
    return periods.map((p) => {
      if (!p.available) return null;
      const byDate = Object.fromEntries((p.daily || []).map((r) => [r.date, r[key]]));
      const out = [];
      for (let i = 0; i < length; i++) { const d = new Date(p.start + 'T12:00:00'); d.setDate(d.getDate() + i); const k = d.toISOString().slice(0, 10); out.push({ d: k, v: byDate[k] || 0 }); }
      return out;
    });
  }
  function compareChart(box, periods, key, label) {
    box.textContent = '';
    const len = Math.round((new Date(periods[0].end) - new Date(periods[0].start)) / 86400000) + 1;
    const series = seriesOf(periods, key, len);
    if (!series[0] || !series[0].some((p) => p.v)) { box.append(el('p', 'tbl empty', 'Pas encore de données sur cette période.')); }
    // légende (toujours présente) avec total de chaque période : l'identité ne repose pas que sur la couleur
    const lg = el('ul', 'legend');
    periods.forEach((p, i) => {
      if (!p.available) return;
      const li = el('li'); const sw = el('span', 'sw' + (i ? ' sw-dash' + i : '')); sw.style.setProperty('--c', COLORS[i]);
      const total = series[i] ? series[i].reduce((a, b) => a + b.v, 0) : null;
      li.append(sw, el('b', '', p.label), ` ${dshort(p.start)} – ${dlong(p.end)}`, el('span', 'lg-val', p.available ? ` · ${nf.format(total)} ${label.toLowerCase()}` : ` · ${p.reason}`));
      if (!p.available) li.classList.add('off');
      lg.append(li);
    });
    box.append(lg);
    if (!series[0] || !series[0].some((p) => p.v)) return;
    const W = 1000, H = 240, L = 44, R = 12, T = 12, B = 26;
    const max = Math.max(1, ...series.filter(Boolean).flat().map((p) => p.v));
    const nice = (m) => { const p = Math.pow(10, Math.floor(Math.log10(m))); const n = m / p; return (n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
    const top = nice(max);
    const x = (i) => L + (len === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (len - 1));
    const y = (v) => T + (H - T - B) * (1 - v / top);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', `${label} par jour : période actuelle comparée à N-1`);
    const mk = (t, a, parent = svg) => { const e = document.createElementNS(ns, t); Object.entries(a).forEach(([k, v]) => e.setAttribute(k, v)); parent.append(e); return e; };
    const g = mk('g', { class: 'grid' }), ax = mk('g', { class: 'axis' });
    [0, 0.5, 1].forEach((f) => { const v = top * f; mk('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), 'vector-effect': 'non-scaling-stroke' }, g); const t = mk('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, ax); t.textContent = nf.format(v); });
    const step = Math.max(1, Math.round(len / 6));
    series[0].forEach((p, i) => { if (i % step === 0 || i === len - 1) { const t = mk('text', { x: x(i), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === len - 1 ? 'end' : 'middle' }, ax); t.textContent = dshort(p.d); } });
    // N-2 puis N-1 dessinées d'abord, la période actuelle par-dessus
    [2, 1, 0].forEach((si) => {
      const s = series[si]; if (!s) return;
      const d = s.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
      if (si === 0) mk('path', { class: 'area', d: `${d}L${x(len - 1)},${y(0)}L${x(0)},${y(0)}Z` });
      mk('path', { class: 'line', d, style: `stroke:${COLORS[si]}`, 'stroke-dasharray': DASH[si], 'vector-effect': 'non-scaling-stroke' });
    });
    const hv = mk('g', { class: 'hover', visibility: 'hidden' });
    const vl = mk('line', { y1: T, y2: H - B, 'vector-effect': 'non-scaling-stroke' }, hv);
    const wrap = el('div', 'chart-plot'); wrap.append(svg); box.append(wrap);
    const dots = series.map((s, i) => { if (!s) return null; const d = el('div', 'dot'); d.style.background = COLORS[i]; wrap.append(d); return d; });
    const tip = el('div', 'tip'); tip.style.display = 'none'; wrap.append(tip);
    const move = (clientX) => {
      const r = svg.getBoundingClientRect(); const fx = ((clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(len - 1, Math.round(((fx - L) / (W - L - R)) * (len - 1))));
      vl.setAttribute('x1', x(i)); vl.setAttribute('x2', x(i)); hv.setAttribute('visibility', 'visible');
      const px = (x(i) / W) * r.width;
      series.forEach((s, si) => { if (!s) return; dots[si].style.display = 'block'; dots[si].style.left = px + 'px'; dots[si].style.top = (y(s[i].v) / H) * r.height + 'px'; });
      tip.style.display = 'block'; tip.style.left = Math.min(Math.max(px, 110), r.width - 110) + 'px'; tip.style.top = '0px';
      tip.textContent = '';
      series.forEach((s, si) => { if (!s) return; const row = el('div', 'tip-row'); const sw = el('span', 'sw' + (si ? ' sw-dash' + si : '')); sw.style.setProperty('--c', COLORS[si]); row.append(sw, `${periods[si].label} · ${dshort(s[i].d)} ${s[i].d.slice(0, 4)} : `, Object.assign(el('b'), { textContent: nf.format(s[i].v) })); tip.append(row); });
    };
    svg.addEventListener('pointermove', (e) => move(e.clientX));
    svg.addEventListener('pointerleave', () => { hv.setAttribute('visibility', 'hidden'); dots.forEach((d) => d && (d.style.display = 'none')); tip.style.display = 'none'; });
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
  const SEARCH_TYPES = { web: 'Recherche Google', image: 'Google Images', video: 'Google Vidéos', news: 'Google Actualités', discover: 'Google Discover' };
  // codes pays Search Console (ISO 3 lettres) → nom en français
  const A3 = { fra: 'FR', deu: 'DE', gbr: 'GB', nld: 'NL', bel: 'BE', che: 'CH', esp: 'ES', ita: 'IT', usa: 'US', can: 'CA', irl: 'IE', lux: 'LU', aut: 'AT', prt: 'PT', dnk: 'DK', swe: 'SE', nor: 'NO', fin: 'FI', pol: 'PL', cze: 'CZ', aus: 'AU', nzl: 'NZ', jpn: 'JP', chn: 'CN', ind: 'IN', bra: 'BR', mar: 'MA', dza: 'DZ', tun: 'TN', isr: 'IL', rus: 'RU', ukr: 'UA', rou: 'RO', hun: 'HU', grc: 'GR', tur: 'TR', mex: 'MX', arg: 'AR', zaf: 'ZA', sgp: 'SG', kor: 'KR', twn: 'TW', hkg: 'HK', are: 'AE', sau: 'SA', isl: 'IS', est: 'EE', lva: 'LV', ltu: 'LT', svk: 'SK', svn: 'SI', hrv: 'HR', srb: 'RS', bgr: 'BG', mco: 'MC', reu: 'RE', glp: 'GP', mtq: 'MQ', guf: 'GF', ncl: 'NC', pyf: 'PF', sen: 'SN', civ: 'CI', cmr: 'CM' };
  const regionNames = (() => { try { return new Intl.DisplayNames(['fr'], { type: 'region' }); } catch (e) { return null; } })();
  const countryName = (c) => { const a2 = A3[String(c).toLowerCase()] || (String(c).length === 2 ? String(c).toUpperCase() : ''); return (a2 && regionNames && regionNames.of(a2)) || String(c).toUpperCase(); };
  const EVENTS = [['reservation_lokki', 'Clics « Réserver »', 'vers Lokki'], ['clic_telephone', 'Appels', 'clic sur le téléphone'], ['clic_whatsapp', 'WhatsApp', 'conversations ouvertes'], ['generate_lead', 'Messages', 'formulaire de contact'], ['demande_fiche_gpx', 'Fiches GPX', 'demandées par email'], ['sign_up', 'Inscriptions', 'à la newsletter'], ['candidature', 'Candidatures', 'reçues']];

  function setup() { $('setup').hidden = true; }

  function err(boxId, e) {
    const sec = $(boxId); sec.hidden = false;
    [...sec.children].forEach((ch, i) => { if (i > 0) ch.hidden = true; });
    const p = el('div', 'seo-err', `Données indisponibles : ${e.error}.` + (e.detail ? ` (${e.detail})` : ''));
    sec.append(p);
  }

  function render(d) {
    setup(d);
    ['sec-gsc', 'sec-ga4', 'sec-visits'].forEach((id) => { const s = $(id); s.querySelectorAll('.seo-err').forEach((x) => x.remove()); [...s.children].forEach((ch) => { ch.hidden = false; }); s.hidden = true; });
    if (d.gsc) {
      if (d.gsc.error) err('sec-gsc', d.gsc);
      else {
        const g = d.gsc; $('sec-gsc').hidden = false;
        $('period-txt').textContent = `Google : du ${new Date(g.start).toLocaleDateString('fr-FR')} au ${new Date(g.end).toLocaleDateString('fr-FR')} (Google publie ses chiffres avec 2 jours de décalage).`;
        const k = $('gsc-kpis'); k.textContent = '';
        const P = g.periods;
        k.append(kpi('Clics depuis Google', g.totals.clicks, comps(P, 'clicks'), { help: 'visiteurs venus de la recherche' }),
          kpi('Affichages dans Google', g.totals.impressions, comps(P, 'impressions'), { help: 'fois où le site est apparu' }),
          kpi('Taux de clic', g.totals.ctr, comps(P, 'ctr'), { fmt: pct, help: 'clics ÷ affichages' }),
          kpi('Position moyenne', g.totals.position, comps(P, 'position'), { fmt: (v) => v ? v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) : '–', abs: true, lowerIsBetter: true, help: '1 = tout en haut' }));
        compareChart($('gsc-chart'), P, 'clicks', 'Clics');
        const qc = [{ label: 'Requête', k: 'query' }, { label: 'Clics', k: 'clicks', n: 1, f: (v) => nf.format(v) }, { label: 'Affichages', k: 'impressions', n: 1, f: (v) => nf.format(v) }, { label: 'Position', k: 'position', n: 1, f: (v) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) }];
        table($('gsc-queries'), qc, g.queries.slice(0, 15), 'clicks');
        table($('gsc-pages'), [{ label: 'Page', k: 'page', f: path, href: (r) => r.page }, { label: 'Clics', k: 'clicks', n: 1, f: (v) => nf.format(v) }, { label: 'Affichages', k: 'impressions', n: 1, f: (v) => nf.format(v) }], g.pages.slice(0, 15), 'clicks');
        table($('gsc-opps'), [{ label: 'Requête', k: 'query' }, { label: 'Affichages', k: 'impressions', n: 1, f: (v) => nf.format(v) }, { label: 'Position', k: 'position', n: 1, f: (v) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) }, { label: 'Clics', k: 'clicks', n: 1, f: (v) => nf.format(v) }], g.opportunities, 'impressions');
        const num = (v) => nf.format(v || 0);
        table($('gsc-countries'), [{ label: 'Pays', k: 'country', f: countryName }, { label: 'Clics', k: 'clicks', n: 1, f: num }, { label: 'Affichages', k: 'impressions', n: 1, f: num }], (g.countries || []).slice(0, 10), 'impressions');
        const totalClicks = (g.sources || []).reduce((a, r) => a + r.clicks, 0) || 1;
        table($('gsc-sources'), [{ label: 'Source', k: 'type', f: (v) => SEARCH_TYPES[v] || v }, { label: 'Clics', k: 'clicks', n: 1, f: num }, { label: 'Part', k: 'clicks', n: 1, f: (v) => Math.round((v / totalClicks) * 100) + ' %' }, { label: 'Affichages', k: 'impressions', n: 1, f: num }], g.sources || [], 'clicks');
        table($('gsc-devices'), [{ label: 'Appareil', k: 'device', f: (v) => DEVICES[v] || v }, { label: 'Clics', k: 'clicks', n: 1, f: num }, { label: 'Affichages', k: 'impressions', n: 1, f: num }], g.devices || [], 'clicks');
      }
    }
    if (d.ga4) {
      if (d.ga4.error) err('sec-ga4', d.ga4);
      else {
        const a = d.ga4; $('sec-ga4').hidden = false;
        const k = $('ga-kpis'); k.textContent = '';
        const P = a.periods;
        k.append(kpi('Visiteurs', a.totals.activeUsers, comps(P, 'activeUsers')),
          kpi('Visites', a.totals.sessions, comps(P, 'sessions')),
          kpi('Pages vues', a.totals.screenPageViews, comps(P, 'screenPageViews')),
          kpi('Durée moyenne d\'une visite', a.totals.averageSessionDuration, comps(P, 'averageSessionDuration'), { fmt: dur }));
        compareChart($('ga-chart'), P, 'sessions', 'Visites');
        const ev = $('ga-events'); ev.textContent = '';
        EVENTS.forEach(([key, label, help]) => ev.append(kpi(label, a.events[key] || 0, undefined, { help })));
        table($('ga-pages'), [{ label: 'Page', k: 'page', f: (v) => (v === '/' ? 'Accueil' : decodeURIComponent(v)), href: (r) => r.page }, { label: 'Vues', k: 'views', n: 1, f: (v) => nf.format(v) }, { label: 'Visiteurs', k: 'users', n: 1, f: (v) => nf.format(v) }], a.pages, 'views');
        table($('ga-channels'), [{ label: 'Source', k: 'channel', f: (v) => CHANNELS[v] || v }, { label: 'Visites', k: 'sessions', n: 1, f: (v) => nf.format(v) }], a.channels, 'sessions');
        table($('ga-countries'), [{ label: 'Pays', k: 'country', f: countryName }, { label: 'Visiteurs', k: 'users', n: 1, f: (v) => nf.format(v) }], a.countries, 'users');
      }
    }
    if (d.visites) {
      const v = d.visites; $('sec-visits').hidden = false;
      const since = v.since ? new Date(v.since + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : null;
      $('visits-note').textContent = (v.stored ? '' : '⚠ Aucun volume de stockage : les chiffres repartent de zéro à chaque mise à jour du site. ')
        + 'Compte tous les visiteurs, sans cookie ni donnée personnelle (robots et administrateurs exclus). '
        + (since ? `Comptage depuis le ${since}.` : 'Le comptage démarre à la première visite.');
      const P = v.periods;
      const k = $('vi-kpis'); k.textContent = '';
      k.append(kpi('Visiteurs', v.totals.visitors, comps(P, 'visitors'), { help: 'personnes différentes par jour' }),
        kpi('Pages vues', v.totals.views, comps(P, 'views')),
        kpi('Pages par visiteur', v.totals.viewsPerVisitor, comps(P, 'viewsPerVisitor'), { fmt: (x) => x.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) }));
      // part des visiteurs qui acceptent les cookies : visiteurs Google Analytics ÷ visiteurs comptés, sur les jours communs
      if (d.ga4 && !d.ga4.error && d.ga4.periods && d.ga4.periods[0].daily) {
        const mine = Object.fromEntries(v.daily.map((r) => [r.date, r.visitors]));
        let ga = 0, own = 0;
        d.ga4.periods[0].daily.forEach((r) => { if (v.since && r.date >= v.since && mine[r.date]) { ga += r.activeUsers || 0; own += mine[r.date]; } });
        if (own >= 20) k.append(kpi('Acceptent les cookies', Math.min(1, ga / own), undefined, { fmt: pct, help: 'part des visiteurs vus par Google Analytics' }));
      }
      compareChart($('vi-chart'), P, 'visitors', 'Visiteurs');
      const num = (x) => nf.format(x || 0);
      table($('vi-pages'), [{ label: 'Page', k: 'page', f: (x) => (x === '/' ? 'Accueil' : decodeURIComponent(x)), href: (r) => r.page }, { label: 'Vues', k: 'views', n: 1, f: num }], v.pages, 'views');
      table($('vi-sources'), [{ label: 'Source', k: 'source' }, { label: 'Visiteurs', k: 'visitors', n: 1, f: num }], v.sources, 'visitors');
      table($('vi-devices'), [{ label: 'Appareil', k: 'device', f: (x) => DEVICES[x] || x }, { label: 'Visiteurs', k: 'visitors', n: 1, f: num }], v.devices, 'visitors');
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
      if (!d.gsc && !d.ga4 && !d.visites) $('msg').textContent = '';
    } catch (e) { $('msg').className = 'seo-msg err'; $('msg').textContent = 'Le tableau de bord n\'a pas pu se charger. Réessayez dans un instant.'; }
  }
  document.querySelectorAll('.seo-seg button').forEach((b) => b.addEventListener('click', () => {
    days = +b.dataset.days; document.querySelectorAll('.seo-seg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); load();
  }));
  $('refresh').addEventListener('click', () => load(true));
  load();
})();
