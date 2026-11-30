(() => {
  const $ = (id) => document.getElementById(id);
  const API = '/admin/api/newsletter/abonnes/';
  const post = (a, body) => fetch(API + a, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) });

  /* ---------- onglets ---------- */
  const tabs = [...document.querySelectorAll('.nl-tab')], panels = [...document.querySelectorAll('[data-panel]')];
  let loaded = false;
  function show(name) {
    tabs.forEach((t) => { if (t.dataset.tab === name) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); });
    panels.forEach((p) => { p.hidden = p.dataset.panel !== name; });
    if (name === 'abonnes' && !loaded) { loaded = true; load(); }
  }

  /* ---------- liste ---------- */
  let list = [];
  const msg = $('sb-msg');
  const say = (t, kind) => { msg.textContent = t || ''; msg.className = 'nl-msg' + (kind ? ' ' + kind : ''); };
  const fmt = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  async function load() {
    say('Chargement…');
    try {
      const r = await fetch(API + 'liste', { credentials: 'same-origin' });
      if (r.status === 401) { location.href = '/admin/login?next=/admin/newsletter/'; return; }
      const j = await r.json();
      if (!j.ok) { say(j.message || 'Liste indisponible.', 'err'); return; }
      list = j.abonnes; say(''); render();
    } catch (e) { say('Liste indisponible (connexion).', 'err'); }
  }
  function render() {
    const actifs = list.filter((c) => !c.desabonne).length;
    $('st-actifs').textContent = actifs; $('st-desab').textContent = list.length - actifs; $('tab-count').textContent = actifs;
    const q = $('sb-search').value.trim().toLowerCase(), f = $('sb-filter').value;
    const rows = list.filter((c) => (!q || (c.email + ' ' + c.prenom + ' ' + c.nom).toLowerCase().includes(q)) && (!f || (f === 'actifs' ? !c.desabonne : c.desabonne)))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const body = $('sb-body'); body.textContent = '';
    if (!rows.length) { const tr = body.insertRow(); const td = tr.insertCell(); td.colSpan = 5; td.className = 'nl-hint'; td.textContent = list.length ? 'Aucun abonné ne correspond.' : 'Aucun abonné pour le moment.'; }
    rows.slice(0, 500).forEach((c) => {
      const tr = body.insertRow();
      tr.insertCell().textContent = c.email;
      tr.insertCell().textContent = [c.prenom, c.nom].filter(Boolean).join(' ');
      tr.insertCell().textContent = fmt(c.date);
      const st = tr.insertCell(); const pill = document.createElement('span'); pill.className = 'sb-pill ' + (c.desabonne ? 'off' : 'on'); pill.textContent = c.desabonne ? 'Désabonné' : 'Abonné'; st.append(pill);
      const act = tr.insertCell(); act.className = 'act';
      const b1 = document.createElement('button'); b1.type = 'button'; b1.className = 'g-btn'; b1.textContent = c.desabonne ? 'Réabonner' : 'Désabonner';
      b1.setAttribute('aria-label', `${b1.textContent} ${c.email}`);
      b1.addEventListener('click', () => toggle(c, b1));
      const b2 = document.createElement('button'); b2.type = 'button'; b2.className = 'g-btn'; b2.textContent = 'Supprimer'; b2.setAttribute('aria-label', `Supprimer ${c.email}`);
      b2.addEventListener('click', () => remove(c, b2));
      act.append(b1, ' ', b2);
    });
    $('sb-more').textContent = rows.length > 500 ? `${rows.length} résultats : affinez la recherche pour voir les autres.` : '';
  }
  $('sb-search').addEventListener('input', render); $('sb-filter').addEventListener('change', render); $('btn-reload').addEventListener('click', load);
  async function toggle(c, btn) {
    if (!c.desabonne && !confirm(`Désabonner ${c.email} ? Cette personne ne recevra plus la newsletter.`)) return;
    if (c.desabonne && !confirm(`Réabonner ${c.email} ? Faites-le seulement si cette personne vous l'a demandé.`)) return;
    btn.disabled = true;
    try { const r = await post('statut', { email: c.email, desabonne: !c.desabonne }); const j = await r.json(); if (!j.ok) throw new Error(); c.desabonne = !c.desabonne; render(); say(`${c.email} : ${c.desabonne ? 'désabonné' : 'réabonné'}.`, 'ok'); }
    catch (e) { say('La modification n\'a pas abouti.', 'err'); btn.disabled = false; }
  }
  async function remove(c, btn) {
    if (!confirm(`Supprimer définitivement ${c.email} de la liste ? (Pour qu'elle ne reçoive plus rien, « Désabonner » suffit.)`)) return;
    btn.disabled = true;
    try { const r = await post('supprimer', { id: c.id }); const j = await r.json(); if (!j.ok) throw new Error(); list = list.filter((x) => x !== c); render(); say(`${c.email} supprimé.`, 'ok'); }
    catch (e) { say('La suppression n\'a pas abouti.', 'err'); btn.disabled = false; }
  }

  /* ---------- import CSV / Excel ---------- */
  let sheet = null; // { headers: [], rows: [[]] }
  const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/i;
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  function parseCsv(text) {
    text = text.replace(/^﻿/, '');
    const first = text.split(/\r?\n/)[0] || '';
    const sep = [';', ',', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => String(c).trim()));
  }
  const loadXlsx = () => new Promise((res, rej) => { if (window.XLSX) return res(); const s = document.createElement('script'); s.src = '/admin/newsletter/vendor/xlsx.full.min.js'; s.onload = res; s.onerror = rej; document.head.append(s); });
  async function readFile(f) {
    if (/\.(xlsx|xls)$/i.test(f.name)) {
      await loadXlsx();
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' }).filter((r) => r.some((c) => String(c).trim()));
    }
    return parseCsv(await f.text());
  }
  function guess(headers, words) { const i = headers.findIndex((h) => words.some((w) => norm(h).includes(w))); return i; }
  async function onFile(f) {
    if (!f) return;
    $('file-label').textContent = f.name;
    try {
      let rows = await readFile(f);
      if (!rows.length) throw new Error('vide');
      // en-tête présent ? (aucune cellule de la 1re ligne n'est un email)
      const hasHeader = !rows[0].some((c) => EMAIL.test(String(c).trim()));
      const width = Math.max(...rows.map((r) => r.length));
      const headers = hasHeader ? rows[0].map((h, i) => String(h).trim() || `Colonne ${i + 1}`) : Array.from({ length: width }, (_, i) => `Colonne ${i + 1}`);
      if (hasHeader) rows = rows.slice(1);
      sheet = { headers, rows };
      let ie = guess(headers, ['mail', 'courriel']);
      if (ie < 0) ie = headers.findIndex((_, i) => rows.slice(0, 20).filter((r) => EMAIL.test(String(r[i] || '').trim())).length >= 1);
      const fill = (sel, idx, optional) => { sel.textContent = ''; if (optional) sel.append(new Option('(aucune)', '-1')); headers.forEach((h, i) => sel.append(new Option(h, String(i)))); sel.value = String(idx >= 0 ? idx : (optional ? -1 : 0)); };
      fill($('col-email'), ie, false); fill($('col-prenom'), guess(headers, ['prenom', 'first']), true); fill($('col-nom'), headers.findIndex((h) => ['nom', 'nom de famille', 'last name', 'lastname', 'surname'].includes(norm(h).trim()) || /^last/.test(norm(h))), true);
      $('import-preview').hidden = false; preview();
    } catch (e) { $('import-summary').textContent = "Ce fichier n'a pas pu être lu. Utilisez un CSV ou un fichier Excel."; $('import-preview').hidden = false; }
  }
  function mapped() {
    const ie = +$('col-email').value, ip = +$('col-prenom').value, inm = +$('col-nom').value;
    const seen = new Set(), ok = []; let bad = 0, dup = 0;
    sheet.rows.forEach((r) => {
      const email = String(r[ie] || '').trim().toLowerCase();
      if (!EMAIL.test(email)) { bad++; return; }
      if (seen.has(email)) { dup++; return; }
      seen.add(email); ok.push({ email, prenom: ip >= 0 ? String(r[ip] || '').trim() : '', nom: inm >= 0 ? String(r[inm] || '').trim() : '' });
    });
    return { ok, bad, dup };
  }
  function preview() {
    const { ok, bad, dup } = mapped();
    const known = new Set(list.map((c) => c.email.toLowerCase()));
    const fresh = ok.filter((r) => !known.has(r.email)).length;
    $('import-summary').textContent = `${ok.length} adresse${ok.length > 1 ? 's' : ''} valide${ok.length > 1 ? 's' : ''}` + (loaded ? ` dont ${fresh} nouvelle${fresh > 1 ? 's' : ''}` : '') + (bad ? ` · ${bad} ligne${bad > 1 ? 's' : ''} sans email valide (ignorée${bad > 1 ? 's' : ''})` : '') + (dup ? ` · ${dup} doublon${dup > 1 ? 's' : ''}` : '') + '.';
    const t = $('import-table'); t.textContent = '';
    const h = t.createTHead().insertRow(); ['Email', 'Prénom', 'Nom'].forEach((x) => { const th = document.createElement('th'); th.scope = 'col'; th.textContent = x; h.append(th); });
    const b = t.createTBody(); ok.slice(0, 8).forEach((r) => { const tr = b.insertRow(); [r.email, r.prenom, r.nom].forEach((v) => { tr.insertCell().textContent = v; }); });
    if (ok.length > 8) { const tr = b.insertRow(); const td = tr.insertCell(); td.colSpan = 3; td.className = 'nl-hint'; td.textContent = `… et ${ok.length - 8} autres`; }
    $('btn-import').disabled = !ok.length || !$('import-consent').checked;
  }
  ['col-email', 'col-prenom', 'col-nom'].forEach((id) => $(id).addEventListener('change', preview));
  $('import-consent').addEventListener('change', () => { if (sheet) preview(); });
  $('file').addEventListener('change', (e) => onFile(e.target.files[0]));
  const drop = document.querySelector('.sb-drop');
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('drag'); }));
  drop.addEventListener('drop', (e) => onFile(e.dataTransfer.files[0]));

  $('btn-import').addEventListener('click', async () => {
    const { ok } = mapped();
    if (!ok.length || !$('import-consent').checked) return;
    $('btn-import').disabled = true;
    try {
      const r = await post('import', { lignes: ok, consentement: true }); const j = await r.json();
      if (!j.ok) { $('import-progress').hidden = false; $('import-status').textContent = j.message || "L'import n'a pas démarré."; $('btn-import').disabled = false; return; }
      $('import-preview').hidden = true; poll();
    } catch (e) { $('import-status').textContent = "L'import n'a pas démarré (connexion)."; $('btn-import').disabled = false; }
  });
  async function poll() {
    $('import-progress').hidden = false;
    try {
      const j = await (await fetch(API + 'import', { credentials: 'same-origin' })).json();
      const job = j.job; if (!job) return;
      $('import-bar').style.width = Math.round((job.traites / job.total) * 100) + '%';
      $('import-status').textContent = job.fini
        ? `Import terminé : ${job.crees} ajouté${job.crees > 1 ? 's' : ''}, ${job.existants} déjà inscrit${job.existants > 1 ? 's' : ''}` + (job.erreurs ? `, ${job.erreurs} erreur${job.erreurs > 1 ? 's' : ''}.` : '.')
        : `Import en cours : ${job.traites} / ${job.total}… (vous pouvez rester sur cette page)`;
      if (job.fini) { load(); $('import-consent').checked = false; $('file').value = ''; $('file-label').innerHTML = '<strong>Choisir un fichier</strong> ou le glisser ici'; sheet = null; return; }
    } catch (e) { /* on réessaie */ }
    setTimeout(poll, 2000);
  }
  window.addEventListener('hashchange', () => show(location.hash === '#abonnes' ? 'abonnes' : 'ecrire'));
  show(location.hash === '#abonnes' ? 'abonnes' : 'ecrire');
  // un import lancé depuis un autre onglet est encore en cours ?
  fetch(API + 'import', { credentials: 'same-origin' }).then((r) => r.json()).then((j) => { if (j.job && !j.job.fini) { show('abonnes'); poll(); } }).catch(() => {});
})();
