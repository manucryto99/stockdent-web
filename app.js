/* StockDent — gestion de stock de matériel dentaire */
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const fmtDate = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
const daysUntil = d => Math.round((new Date(d + 'T00:00:00') - new Date(todayISO() + 'T00:00:00')) / 86400000);

/* ---------- Réglages (propres à l'appareil) ---------- */
const Settings = {
  _k: 'sd_settings',
  all() { try { return JSON.parse(localStorage.getItem(this._k)) || {}; } catch { return {}; } },
  get(k, d) { const v = this.all()[k]; return v === undefined ? d : v; },
  set(k, v) { const a = this.all(); a[k] = v; localStorage.setItem(this._k, JSON.stringify(a)); }
};

/* ---------- Données : local ou Supabase ---------- */
const S = { products: [], lots: [], movements: [] };
const Store = {
  sb: null, session: null,
  isCloud() { return !!this.sb; },
  async init() {
    const url = Settings.get('sbUrl'), key = Settings.get('sbKey');
    if (url && key && window.supabase) {
      this.sb = window.supabase.createClient(url, key);
      const { data } = await this.sb.auth.getSession();
      this.session = data.session;
      this.sb.auth.onAuthStateChange((_e, s) => { this.session = s; });
    }
  },
  async load() {
    if (this.isCloud()) {
      if (!this.session) return;
      const [p, l, m] = await Promise.all([
        this.sb.from('products').select('*').order('name'),
        this.sb.from('lots').select('*'),
        this.sb.from('movements').select('*').order('at', { ascending: false }).limit(400)
      ]);
      const err = p.error || l.error || m.error; if (err) throw err;
      S.products = p.data; S.lots = l.data; S.movements = m.data;
    } else {
      try { Object.assign(S, JSON.parse(localStorage.getItem('sd_data')) || {}); } catch { }
    }
  },
  saveLocal() { localStorage.setItem('sd_data', JSON.stringify({ products: S.products, lots: S.lots, movements: S.movements.slice(0, 2000) })); },
  async put(table, row) {
    if (this.isCloud()) { const { error } = await this.sb.from(table).upsert(row); if (error) throw error; }
    const arr = S[table], i = arr.findIndex(x => x.id === row.id);
    if (table === 'movements') { if (i < 0) arr.unshift(row); } else if (i >= 0) arr[i] = row; else arr.push(row);
    if (!this.isCloud()) this.saveLocal();
  },
  async del(table, id) {
    if (this.isCloud()) { const { error } = await this.sb.from(table).delete().eq('id', id); if (error) throw error; }
    S[table] = S[table].filter(x => x.id !== id);
    if (table === 'products') S.lots = S.lots.filter(l => l.product_id !== id);
    if (!this.isCloud()) this.saveLocal();
  }
};

/* ---------- Règles de stock ---------- */
const prodById = id => S.products.find(p => p.id === id);
const lotsOf = pid => S.lots.filter(l => l.product_id === pid && l.qty > 0)
  .sort((a, b) => (a.expiry || '9999') < (b.expiry || '9999') ? -1 : 1);
const totalOf = pid => lotsOf(pid).reduce((s, l) => s + l.qty, 0);
const warnDays = () => +Settings.get('warnDays', 30);

function computeAlerts() {
  const t = todayISO(), wd = warnDays(), expired = [], soon = [], low = [];
  for (const l of S.lots) {
    if (!l.expiry || l.qty <= 0) continue;
    const p = prodById(l.product_id); if (!p) continue;
    const d = daysUntil(l.expiry);
    if (l.expiry < t) expired.push({ p, l, d }); else if (d <= wd) soon.push({ p, l, d });
  }
  for (const p of S.products) {
    const tot = totalOf(p.id), min = p.min_qty ?? 1;
    if (min > 0 && tot <= min) low.push({ p, tot, min });
  }
  expired.sort((a, b) => a.d - b.d); soon.sort((a, b) => a.d - b.d); low.sort((a, b) => a.tot - b.tot);
  return { expired, soon, low, count: expired.length + soon.length + low.length };
}
function productStatus(p) {
  const t = todayISO(), wd = warnDays(), ls = lotsOf(p.id), tot = totalOf(p.id);
  if (ls.some(l => l.expiry && l.expiry < t)) return ['red', 'Périmé'];
  if (tot === 0) return ['red', 'Rupture'];
  if (ls.some(l => l.expiry && daysUntil(l.expiry) <= wd)) return ['amb', 'Bientôt périmé'];
  if (tot <= (p.min_qty ?? 1)) return ['amb', 'Stock bas'];
  return ['', 'OK'];
}

async function logMove(type, p, lot, expiry, qty, note) {
  await Store.put('movements', {
    id: uuid(), at: new Date().toISOString(), type, product_id: p.id, product_name: p.name,
    lot: lot || null, expiry: expiry || null, qty, user_name: Settings.get('user', '') || null, note: note || null
  });
}
async function stockIn(p, lot, expiry, qty) {
  lot = lot || null; expiry = expiry || null;
  const ex = S.lots.find(l => l.product_id === p.id && (l.lot || null) === lot && (l.expiry || null) === expiry);
  const row = ex ? { ...ex, qty: ex.qty + qty } : { id: uuid(), product_id: p.id, lot, expiry, qty };
  row.updated_at = new Date().toISOString();
  await Store.put('lots', row);
  await logMove('in', p, lot, expiry, qty);
}
async function stockOut(p, lot, qty) {
  let cands = lotsOf(p.id);
  if (lot) { const same = cands.filter(l => l.lot === lot); if (same.length) cands = same.concat(cands.filter(l => l.lot !== lot)); }
  const avail = cands.reduce((s, l) => s + l.qty, 0);
  if (avail === 0) throw new Error('Plus aucun exemplaire en stock pour ce produit');
  let rest = Math.min(qty, avail);
  for (const l of cands) {
    if (!rest) break;
    const take = Math.min(rest, l.qty); rest -= take;
    if (l.qty - take <= 0) await Store.del('lots', l.id);
    else await Store.put('lots', { ...l, qty: l.qty - take, updated_at: new Date().toISOString() });
    await logMove('out', p, l.lot, l.expiry, take);
  }
  return Math.min(qty, avail);
}

/* ---------- UI de base ---------- */
let view = 'scan', scanMode = Settings.get('scanMode', 'in');
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms); }
function openSheet(html) { $('#sheet').innerHTML = html; $('#sheetBg').classList.add('open'); }
function closeSheet() { $('#sheetBg').classList.remove('open'); $('#sheet').innerHTML = ''; }
$('#sheetBg').addEventListener('click', e => { if (e.target.id === 'sheetBg') { closeSheet(); if (view === 'scan') resumeScan(); } });
async function safe(fn) { try { return await fn(); } catch (e) { console.error(e); toast('Erreur : ' + (e.message || e), 4000); } }

function updateBadge() {
  const n = computeAlerts().count, b = $('#badge');
  b.hidden = !n; b.textContent = n > 99 ? '99+' : n;
  $('#modePill').textContent = Store.isCloud() ? (Store.session ? 'Partagé' : 'Non connecté') : 'Local';
}
function go(v) {
  if (view === 'scan' && v !== 'scan') stopScan();
  view = v;
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('#title').textContent = { scan: 'Scanner', stock: 'Stock', alerts: 'Alertes', history: 'Historique', settings: 'Réglages' }[v];
  render(); window.scrollTo(0, 0);
}
document.querySelectorAll('#nav button').forEach(b => b.addEventListener('click', () => go(b.dataset.v)));
function render() { updateBadge(); ({ scan: renderScan, stock: renderStock, alerts: renderAlerts, history: renderHistory, settings: renderSettings })[view](); }

/* ---------- Scanner ---------- */
let qr = null, scanning = false, scanTarget = 'main', pending = null;
function renderScan() {
  $('#view').innerHTML = `
  <div class="seg" style="margin-top:4px">
    <button class="in ${scanMode === 'in' ? 'on' : ''}" data-m="in">＋ Entrée en stock</button>
    <button class="out ${scanMode === 'out' ? 'on' : ''}" data-m="out">－ Sortie</button>
  </div>
  <div id="reader">Caméra arrêtée</div>
  <div class="row"><button class="btn block" id="camBtn">Démarrer la caméra</button></div>
  <div class="card">
    <label style="margin-top:0">Ou saisir / coller un code (douchette USB ou Bluetooth acceptée)</label>
    <div class="row"><input id="manualCode" placeholder="Code-barres…" autocomplete="off"><button class="btn" id="manualGo">OK</button></div>
    <p class="hint" style="margin-bottom:0">Pas de code sur l'emballage ? Ajoutez le produit depuis l'onglet Stock.</p>
  </div>`;
  document.querySelectorAll('.seg button').forEach(b => b.onclick = () => { scanMode = b.dataset.m; Settings.set('scanMode', scanMode); renderScan(); if (scanning) startScan(); });
  $('#camBtn').onclick = () => scanning ? stopScan(true) : startScan();
  const go2 = () => { const v = $('#manualCode').value; if (v.trim()) { $('#manualCode').value = ''; onScan(v); } };
  $('#manualGo').onclick = go2;
  $('#manualCode').addEventListener('keydown', e => { if (e.key === 'Enter') go2(); });
  if (Settings.get('autoCam', true) && Settings.get('camOk')) startScan();
}
async function startScan() {
  if (!window.Html5Qrcode) return toast('Lecteur indisponible (pas de connexion au premier lancement ?)');
  if (scanning) await stopScan();
  const el = $('#reader'); if (!el) return;
  el.textContent = '';
  const F = Html5QrcodeSupportedFormats;
  qr = new Html5Qrcode('reader', { verbose: false, useBarCodeDetectorIfSupported: true,
    formatsToSupport: [F.DATA_MATRIX, F.QR_CODE, F.CODE_128, F.CODE_39, F.EAN_13, F.EAN_8, F.UPC_A, F.AZTEC] });
  try {
    await qr.start({ facingMode: 'environment' }, { fps: 12, qrbox: (w, h) => { const s = Math.floor(Math.min(w, h) * 0.75); return { width: s, height: s }; } },
      text => { if (navigator.vibrate) navigator.vibrate(60); stopScan().then(() => onScan(text)); }, () => { });
    scanning = true; Settings.set('camOk', true);
    const b = $('#camBtn'); if (b) b.textContent = 'Arrêter la caméra';
  } catch (e) { el.textContent = 'Caméra inaccessible : autorisez-la dans le navigateur.'; toast(String(e.message || e)); }
}
async function stopScan(user) {
  if (qr && scanning) { try { await qr.stop(); qr.clear(); } catch { } }
  scanning = false;
  if (user) Settings.set('camOk', false);
  const b = $('#camBtn'); if (b) b.textContent = 'Démarrer la caméra';
  const el = $('#reader'); if (el && !el.querySelector('video')) el.textContent = 'Caméra arrêtée';
}
function resumeScan() { scanTarget = 'main'; if (view === 'scan' && Settings.get('camOk')) startScan(); }

async function onScan(text) {
  const c = StockParser.parseCode(text);
  if (scanTarget === 'secondary' && pending) {
    scanTarget = 'main';
    if (c.lot) pending.lot = c.lot; if (c.expiry) pending.expiry = c.expiry;
    if (!c.lot && !c.expiry) toast('Aucun lot ni date trouvés dans ce code');
    return showScanSheet();
  }
  if (c.secondaryOnly) { toast('Ce code ne contient que le lot / la date. Scannez d\'abord le code produit.'); return resumeScan(); }
  if (!c.key) { toast('Code illisible'); return resumeScan(); }
  const p = S.products.find(x => x.code === c.key) || null;
  pending = { c, p, lot: c.lot, expiry: c.expiry, qty: 1, mode: scanMode, name: '', lookup: null };
  showScanSheet();
  if (!p && scanMode === 'in') lookupGudid(c);
}
async function lookupGudid(c) {
  const di = c.type === 'HIBC' ? c.key : c.gtin; if (!di) return;
  try {
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 5000);
    const r = await fetch('https://accessgudid.nlm.nih.gov/api/v3/devices/lookup.json?di=' + encodeURIComponent(di), { signal: ctl.signal });
    if (!r.ok) return;
    const d = (await r.json())?.gudid?.device; if (!d || !pending || pending.c !== c) return;
    const name = [d.brandName, d.versionModelNumber].filter(Boolean).join(' ');
    pending.lookup = { name, company: d.companyName, desc: d.deviceDescription };
    const inp = $('#pName'); if (inp && !inp.value) { inp.value = name; pending.name = name; }
    const h = $('#lookupHint'); if (h) h.textContent = 'Trouvé dans la base FDA (GUDID) : ' + (d.companyName || '') + (d.deviceDescription ? ' — ' + d.deviceDescription : '');
  } catch { /* base indisponible : saisie manuelle */ }
}
function showScanSheet() {
  const P = pending, p = P.p, isIn = P.mode === 'in';
  const lotsHtml = p ? lotsOf(p.id).map(l => `<div class="lotline"><div class="grow">Lot ${esc(l.lot || '—')} · exp. ${fmtDate(l.expiry)}</div><b>${l.qty}</b></div>`).join('') : '';
  openSheet(`
    <h3>${p ? esc(p.name) : 'Nouveau produit'}</h3>
    <div class="code">${esc(P.c.type)} · ${esc(P.c.key)}</div>
    <div class="seg" style="margin:12px 0">
      <button class="in ${isIn ? 'on' : ''}" data-m="in">＋ Entrée</button>
      <button class="out ${!isIn ? 'on' : ''}" data-m="out">－ Sortie</button>
    </div>
    ${!p ? (isIn ? `
      <label>Nom du produit</label><input id="pName" value="${esc(P.name)}" placeholder="ex. Composite A2 seringue 4 g">
      <div class="hint" id="lookupHint">${P.lookup ? 'Trouvé dans la base FDA (GUDID)' : 'Recherche dans la base publique…'}</div>
      <div class="row"><div style="flex:2"><label>Catégorie</label><input id="pCat" list="cats" value="${esc(P.cat || '')}" placeholder="ex. Restauration"></div>
      <div style="flex:1"><label>Alerte si ≤</label><input id="pMin" type="number" min="0" value="${P.min ?? 1}"></div></div>`
      : `<div class="card" style="background:var(--redbg);color:var(--red)">Produit inconnu dans le stock : impossible de le sortir. Passez en « Entrée » pour l'enregistrer.</div>`) : ''}
    ${isIn ? `<div class="row"><div style="flex:1"><label>Lot</label><input id="pLot" value="${esc(P.lot || '')}"></div>
      <div style="flex:1"><label>Péremption</label><input id="pExp" type="date" value="${esc(P.expiry || '')}"></div></div>
      ${P.c.type === 'HIBC' && !(P.lot || P.expiry) ? '<button class="btn ghost block" style="margin-top:8px" id="sec">📷 Scanner le code lot / péremption</button>' : ''}`
      : (p ? `<label>Lot ${P.lot ? 'scanné : ' + esc(P.lot) : '(le plus proche de la péremption sera sorti en premier)'}</label>${lotsHtml || '<div class="hint">Aucun exemplaire en stock</div>'}` : '')}
    ${p || isIn ? `<label>Quantité</label>
    <div class="stepper"><button id="qm">−</button><input id="pQty" type="number" min="1" value="${P.qty}"><button id="qp">+</button>
      ${p ? `<span class="hint">En stock : <b>${totalOf(p.id)}</b></span>` : ''}</div>` : ''}
    <div class="row" style="margin-top:16px"><button class="btn ghost" style="flex:1" id="cancel">Annuler</button>
    ${p || isIn ? `<button class="btn" style="flex:2" id="ok">${isIn ? 'Ajouter au stock' : 'Retirer du stock'}</button>` : ''}</div>
    <datalist id="cats">${[...new Set(S.products.map(x => x.category).filter(Boolean))].map(c => `<option value="${esc(c)}">`).join('')}</datalist>`);
  const keep = () => {
    const g = id => $(id) && $(id).value;
    if ($('#pName')) P.name = g('#pName'); if ($('#pCat')) P.cat = g('#pCat'); if ($('#pMin')) P.min = +g('#pMin');
    if ($('#pLot')) P.lot = g('#pLot').trim(); if ($('#pExp')) P.expiry = g('#pExp'); if ($('#pQty')) P.qty = Math.max(1, +g('#pQty') || 1);
  };
  document.querySelectorAll('#sheet .seg button').forEach(b => b.onclick = () => { keep(); P.mode = b.dataset.m; showScanSheet(); });
  $('#qm') && ($('#qm').onclick = () => { $('#pQty').value = Math.max(1, +$('#pQty').value - 1); });
  $('#qp') && ($('#qp').onclick = () => { $('#pQty').value = +$('#pQty').value + 1; });
  $('#sec') && ($('#sec').onclick = () => { keep(); scanTarget = 'secondary'; closeSheet(); toast('Visez le code lot / péremption'); startScan(); });
  $('#cancel').onclick = () => { closeSheet(); pending = null; resumeScan(); };
  $('#ok') && ($('#ok').onclick = () => safe(async () => {
    keep();
    let prod = P.p;
    if (P.mode === 'in') {
      if (!prod) {
        if (!P.name.trim()) return toast('Indiquez le nom du produit');
        prod = { id: uuid(), code: P.c.key, name: P.name.trim(), category: (P.cat || '').trim() || null, min_qty: isNaN(P.min) ? 1 : P.min, created_at: new Date().toISOString() };
        await Store.put('products', prod);
      }
      await stockIn(prod, P.lot, P.expiry, P.qty);
      toast(`＋${P.qty} ${prod.name} (stock : ${totalOf(prod.id)})`);
    } else {
      const n = await stockOut(prod, P.lot, P.qty);
      const left = totalOf(prod.id);
      toast(`－${n} ${prod.name} · reste ${left}${n < P.qty ? ' (stock insuffisant)' : ''}${left <= (prod.min_qty ?? 1) ? ' ⚠️' : ''}`, 3500);
    }
    closeSheet(); pending = null; updateBadge(); resumeScan();
  }));
}

/* ---------- Stock ---------- */
let stockQuery = '', stockFilter = 'all';
function renderStock() {
  const q = stockQuery.toLowerCase();
  let items = S.products.filter(p => !q || (p.name + ' ' + (p.category || '') + ' ' + (p.code || '')).toLowerCase().includes(q));
  if (stockFilter === 'alert') items = items.filter(p => productStatus(p)[0]);
  const groups = {};
  for (const p of items) (groups[p.category || 'Sans catégorie'] ||= []).push(p);
  const keys = Object.keys(groups).sort((a, b) => a.localeCompare(b, 'fr'));
  $('#view').innerHTML = `
    <div class="row"><input id="q" placeholder="Rechercher…" value="${esc(stockQuery)}"><button class="btn" id="add">＋</button></div>
    <div class="seg" style="margin-top:8px"><button class="${stockFilter === 'all' ? 'on in' : ''}" data-f="all">Tout (${S.products.length})</button><button class="${stockFilter === 'alert' ? 'on out' : ''}" data-f="alert">À surveiller</button></div>
    ${keys.length ? keys.map(k => `<h2>${esc(k)}</h2><div class="card list" style="padding:2px 12px">${groups[k].sort((a, b) => a.name.localeCompare(b.name, 'fr')).map(p => {
      const [c, lbl] = productStatus(p), next = lotsOf(p.id).find(l => l.expiry);
      return `<div class="item" data-id="${p.id}"><span class="dot ${c}"></span><div class="grow"><div class="t">${esc(p.name)}</div>
        <div class="s">${c ? `<span class="tag ${c}">${lbl}</span> ` : ''}${next ? 'exp. ' + fmtDate(next.expiry) : ''}</div></div><div class="qty">${totalOf(p.id)}</div></div>`;
    }).join('')}</div>`).join('') : `<div class="empty">${S.products.length ? 'Aucun résultat' : 'Stock vide.<br>Scannez un produit en mode « Entrée » pour commencer.'}</div>`}`;
  const qi = $('#q'); qi.oninput = () => { stockQuery = qi.value; const pos = qi.selectionStart; renderStock(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); };
  document.querySelectorAll('#view .seg button').forEach(b => b.onclick = () => { stockFilter = b.dataset.f; renderStock(); });
  document.querySelectorAll('#view .item').forEach(el => el.onclick = () => showProduct(el.dataset.id));
  $('#add').onclick = () => showProduct(null);
}
function showProduct(id) {
  const p = id ? prodById(id) : { id: uuid(), code: null, name: '', category: null, min_qty: 1, _new: true };
  const ls = id ? lotsOf(id) : [];
  openSheet(`
    <h3>${p._new ? 'Nouveau produit' : esc(p.name)}</h3>${p.code ? `<div class="code">${esc(p.code)}</div>` : ''}
    <label>Nom</label><input id="eName" value="${esc(p.name)}">
    <div class="row"><div style="flex:2"><label>Catégorie</label><input id="eCat" list="cats2" value="${esc(p.category || '')}"></div>
    <div style="flex:1"><label>Alerte si ≤</label><input id="eMin" type="number" min="0" value="${p.min_qty ?? 1}"></div></div>
    ${p._new ? '<label>Code-barres (facultatif)</label><input id="eCode" placeholder="Laisser vide si aucun code">' : ''}
    ${!p._new ? `<h2 style="margin-left:0">Lots en stock · total ${totalOf(p.id)}</h2>
    ${ls.length ? ls.map(l => `<div class="lotline" data-l="${l.id}"><div class="grow"><b>Lot ${esc(l.lot || '—')}</b><div class="hint">exp. ${fmtDate(l.expiry)}${l.expiry ? ` (${daysUntil(l.expiry) < 0 ? 'périmé' : 'J-' + daysUntil(l.expiry)})` : ''}</div></div>
      <button class="mini" data-a="-">−</button><b style="min-width:26px;text-align:center">${l.qty}</b><button class="mini" data-a="+">+</button></div>`).join('') : '<div class="hint">Aucun exemplaire en stock</div>'}` : ''}
    <div class="card" style="margin-top:12px"><b>Ajouter des exemplaires</b>
      <div class="row"><div style="flex:1"><label>Lot</label><input id="nLot"></div><div style="flex:1"><label>Péremption</label><input id="nExp" type="date"></div><div style="width:70px"><label>Qté</label><input id="nQty" type="number" min="0" value="${p._new ? 1 : 0}"></div></div></div>
    <div class="row" style="margin-top:14px">${!p._new ? '<button class="btn danger" id="del">Supprimer</button>' : ''}<button class="btn ghost" style="flex:1" id="cl">Fermer</button><button class="btn" style="flex:1" id="sv">Enregistrer</button></div>
    <datalist id="cats2">${[...new Set(S.products.map(x => x.category).filter(Boolean))].map(c => `<option value="${esc(c)}">`).join('')}</datalist>`);
  $('#cl').onclick = closeSheet;
  document.querySelectorAll('#sheet .lotline').forEach(row => row.querySelectorAll('.mini').forEach(b => b.onclick = () => safe(async () => {
    const l = S.lots.find(x => x.id === row.dataset.l);
    if (b.dataset.a === '+') await stockIn(p, l.lot, l.expiry, 1);
    else { if (l.qty <= 1) await Store.del('lots', l.id); else await Store.put('lots', { ...l, qty: l.qty - 1 }); await logMove('out', p, l.lot, l.expiry, 1, 'manuel'); }
    showProduct(p.id); updateBadge();
  })));
  $('#del') && ($('#del').onclick = () => safe(async () => {
    if (!confirm('Supprimer « ' + p.name + ' » et tout son stock ?')) return;
    await Store.del('products', p.id); closeSheet(); render(); toast('Produit supprimé');
  }));
  $('#sv').onclick = () => safe(async () => {
    const name = $('#eName').value.trim(); if (!name) return toast('Nom obligatoire');
    const code = $('#eCode') ? $('#eCode').value.trim() : p.code;
    const parsed = code ? StockParser.parseCode(code).key : null;
    if (parsed && S.products.some(x => x.code === parsed && x.id !== p.id)) return toast('Ce code est déjà associé à un autre produit');
    const row = { id: p.id, code: p._new ? parsed : p.code, name, category: $('#eCat').value.trim() || null, min_qty: Math.max(0, +$('#eMin').value || 0), created_at: p.created_at || new Date().toISOString() };
    await Store.put('products', row);
    const q = +$('#nQty').value || 0;
    if (q > 0) await stockIn(row, $('#nLot').value.trim(), $('#nExp').value, q);
    closeSheet(); render(); toast('Enregistré');
  });
}

/* ---------- Alertes ---------- */
function renderAlerts() {
  const a = computeAlerts();
  const line = (c, title, sub, right, pid) => `<div class="item" data-id="${pid}"><span class="dot ${c}"></span><div class="grow"><div class="t">${esc(title)}</div><div class="s">${sub}</div></div>${right}</div>`;
  const block = (t, arr, fn) => arr.length ? `<h2>${t} (${arr.length})</h2><div class="card list" style="padding:2px 12px">${arr.map(fn).join('')}</div>` : '';
  $('#view').innerHTML = a.count ? [
    block('Périmés', a.expired, x => line('red', x.p.name, `Lot ${esc(x.l.lot || '—')} · périmé depuis le ${fmtDate(x.l.expiry)}`, `<span class="tag red">${x.l.qty} ex.</span>`, x.p.id)),
    block(`Périment sous ${warnDays()} jours`, a.soon, x => line('amb', x.p.name, `Lot ${esc(x.l.lot || '—')} · ${fmtDate(x.l.expiry)}`, `<span class="tag amb">J-${x.d}</span>`, x.p.id)),
    block('Stock bas / à commander', a.low, x => line(x.tot ? 'amb' : 'red', x.p.name, x.tot ? `Plus que ${x.tot} exemplaire${x.tot > 1 ? 's' : ''} (seuil ${x.min})` : 'Rupture de stock', `<span class="tag ${x.tot ? 'amb' : 'red'}">${x.tot}</span>`, x.p.id))
  ].join('') + `<button class="btn ghost block" id="shop" style="margin-top:12px">Copier la liste à commander</button>`
    : '<div class="empty">✅ Aucune alerte.<br>Rien de périmé et aucun stock bas.</div>';
  document.querySelectorAll('#view .item').forEach(el => el.onclick = () => showProduct(el.dataset.id));
  $('#shop') && ($('#shop').onclick = async () => {
    const txt = 'À commander :\n' + a.low.map(x => `- ${x.p.name} (reste ${x.tot})`).join('\n') +
      (a.expired.length ? '\n\nÀ remplacer (périmés) :\n' + a.expired.map(x => `- ${x.p.name}, lot ${x.l.lot || '—'} (${x.l.qty})`).join('\n') : '');
    try { await navigator.clipboard.writeText(txt); toast('Liste copiée'); } catch { prompt('Copiez la liste :', txt); }
  });
}

/* ---------- Historique ---------- */
function renderHistory() {
  const m = S.movements.slice(0, 300);
  $('#view').innerHTML = m.length ? `<div class="card list" style="padding:2px 12px">${m.map(x => {
    const d = new Date(x.at);
    return `<div class="item"><span class="tag ${x.type === 'in' ? 'ok' : 'red'}">${x.type === 'in' ? '+' : '−'}${x.qty}</span><div class="grow"><div class="t">${esc(x.product_name)}</div>
      <div class="s">${d.toLocaleDateString('fr-FR')} ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}${x.user_name ? ' · ' + esc(x.user_name) : ''}${x.lot ? ' · lot ' + esc(x.lot) : ''}</div></div></div>`;
  }).join('')}</div>` : '<div class="empty">Aucun mouvement pour l\'instant.</div>';
}

/* ---------- Réglages ---------- */
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
function renderSettings() {
  const cloud = Store.isCloud();
  $('#view').innerHTML = `
  <div class="card"><b>Utilisateur</b>
    <label>Votre prénom (affiché dans l'historique)</label><input id="sUser" value="${esc(Settings.get('user', ''))}">
    <label>Alerter combien de jours avant la péremption</label><input id="sDays" type="number" min="0" value="${warnDays()}">
    <label><input type="checkbox" id="sAuto" style="width:auto" ${Settings.get('autoCam', true) ? 'checked' : ''}> Rallumer la caméra automatiquement</label>
  </div>
  <div class="card"><b>Partage entre téléphones (Supabase)</b>
    <p class="hint">${cloud ? (Store.session ? 'Connecté : ' + esc(Store.session.user.email) : 'Configuré, connexion requise.') : 'Mode local : les données restent sur ce téléphone.'}</p>
    <label>URL du projet</label><input id="sUrl" value="${esc(Settings.get('sbUrl', ''))}" placeholder="https://xxxx.supabase.co">
    <label>Clé publique (anon / publishable)</label><input id="sKey" value="${esc(Settings.get('sbKey', ''))}">
    <div class="row" style="margin-top:10px"><button class="btn" style="flex:1" id="sSave">Enregistrer</button>
    ${cloud && Store.session ? '<button class="btn ghost" id="sOut">Déconnexion</button>' : ''}${cloud ? '<button class="btn danger" id="sOff">Repasser en local</button>' : ''}</div>
    ${!cloud && S.products.length ? '<p class="hint">Après connexion, utilisez « Envoyer les données locales » pour transférer ce stock dans la base partagée.</p>' : ''}
    ${cloud && Store.session && localStorage.getItem('sd_data') ? '<button class="btn ghost block" style="margin-top:8px" id="sPush">Envoyer les données locales vers Supabase</button>' : ''}
  </div>
  <div class="card"><b>Notifications</b>
    <p class="hint">Un résumé des alertes s'affiche une fois par jour à l'ouverture de l'appli.</p>
    <button class="btn ghost block" id="sNotif">${'Notification' in window && Notification.permission === 'granted' ? 'Notifications activées ✓' : 'Activer les notifications'}</button>
  </div>
  <div class="card"><b>Données</b>
    <div class="row" style="margin-top:8px"><button class="btn ghost" style="flex:1" id="sCsv">Export Excel (CSV)</button><button class="btn ghost" style="flex:1" id="sJson">Sauvegarde</button></div>
    ${!cloud ? '<label>Restaurer une sauvegarde</label><input type="file" id="sImp" accept=".json">' : ''}
  </div>
  <div class="card"><b>Tester un code</b><label>Collez un code pour voir comment il est décodé</label><input id="sTest"><pre class="code" id="sTestOut"></pre></div>
  <p class="hint" style="text-align:center">StockDent v1.0</p>`;
  $('#sUser').onchange = e => Settings.set('user', e.target.value.trim());
  $('#sDays').onchange = e => { Settings.set('warnDays', Math.max(0, +e.target.value || 0)); updateBadge(); };
  $('#sAuto').onchange = e => Settings.set('autoCam', e.target.checked);
  $('#sSave').onclick = () => { Settings.set('sbUrl', $('#sUrl').value.trim()); Settings.set('sbKey', $('#sKey').value.trim()); location.reload(); };
  $('#sOut') && ($('#sOut').onclick = async () => { await Store.sb.auth.signOut(); location.reload(); });
  $('#sOff') && ($('#sOff').onclick = () => { if (confirm('Repasser en mode local sur ce téléphone ?')) { Settings.set('sbUrl', ''); Settings.set('sbKey', ''); location.reload(); } });
  $('#sPush') && ($('#sPush').onclick = () => safe(async () => {
    const d = JSON.parse(localStorage.getItem('sd_data') || '{}');
    if (!confirm(`Envoyer ${d.products?.length || 0} produits et ${d.lots?.length || 0} lots vers la base partagée ?`)) return;
    for (const t of ['products', 'lots', 'movements']) if (d[t]?.length) { const { error } = await Store.sb.from(t).upsert(d[t]); if (error) throw error; }
    localStorage.removeItem('sd_data'); await Store.load(); render(); toast('Données envoyées');
  }));
  $('#sNotif').onclick = async () => { if (!('Notification' in window)) return toast('Notifications non prises en charge sur ce navigateur'); const r = await Notification.requestPermission(); renderSettings(); if (r === 'granted') { Settings.set('lastNotif', ''); dailyNotify(); } };
  $('#sCsv').onclick = () => {
    const rows = [['Produit', 'Catégorie', 'Code', 'Lot', 'Péremption', 'Quantité', 'Seuil alerte']];
    for (const p of S.products) { const ls = lotsOf(p.id); if (!ls.length) rows.push([p.name, p.category || '', p.code || '', '', '', 0, p.min_qty ?? 1]); for (const l of ls) rows.push([p.name, p.category || '', p.code || '', l.lot || '', l.expiry || '', l.qty, p.min_qty ?? 1]); }
    download('stock-' + todayISO() + '.csv', '﻿' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n'), 'text/csv');
  };
  $('#sJson').onclick = () => download('stockdent-sauvegarde-' + todayISO() + '.json', JSON.stringify({ products: S.products, lots: S.lots, movements: S.movements }), 'application/json');
  $('#sImp') && ($('#sImp').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); if (!Array.isArray(d.products)) throw 0; if (!confirm('Remplacer le stock actuel par cette sauvegarde ?')) return; Object.assign(S, { products: d.products, lots: d.lots || [], movements: d.movements || [] }); Store.saveLocal(); toast('Sauvegarde restaurée'); render(); } catch { toast('Fichier invalide'); } });
  $('#sTest').oninput = e => { $('#sTestOut').textContent = e.target.value ? JSON.stringify(StockParser.parseCode(e.target.value), null, 1) : ''; };
}

/* ---------- Connexion Supabase ---------- */
function showLogin() {
  openSheet(`<h3>Connexion au stock partagé</h3><p class="hint">Utilisez le compte du cabinet (ou le vôtre).</p>
    <label>E-mail</label><input id="lEmail" type="email" autocomplete="username">
    <label>Mot de passe</label><input id="lPass" type="password" autocomplete="current-password">
    <button class="btn block" style="margin-top:14px" id="lGo">Se connecter</button>
    <button class="btn ghost block" style="margin-top:8px" id="lNew">Créer un compte</button>
    <button class="btn danger block" style="margin-top:8px" id="lLocal">Utiliser en local</button>`);
  const creds = () => ({ email: $('#lEmail').value.trim(), password: $('#lPass').value });
  $('#lGo').onclick = () => safe(async () => { const { error } = await Store.sb.auth.signInWithPassword(creds()); if (error) throw error; const { data } = await Store.sb.auth.getSession(); Store.session = data.session; closeSheet(); await Store.load(); render(); dailyNotify(); });
  $('#lNew').onclick = () => safe(async () => { const { data, error } = await Store.sb.auth.signUp(creds()); if (error) throw error; if (!data.session) toast('Compte créé : confirmez l\'e-mail reçu puis connectez-vous', 5000); else { Store.session = data.session; closeSheet(); await Store.load(); render(); } });
  $('#lLocal').onclick = () => { Settings.set('sbUrl', ''); Settings.set('sbKey', ''); location.reload(); };
}

/* ---------- Notification quotidienne ---------- */
async function dailyNotify() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (Settings.get('lastNotif') === todayISO()) return;
  const a = computeAlerts(); if (!a.count) return;
  Settings.set('lastNotif', todayISO());
  const body = [a.expired.length && `${a.expired.length} lot(s) périmé(s)`, a.soon.length && `${a.soon.length} bientôt périmé(s)`, a.low.length && `${a.low.length} produit(s) en stock bas`].filter(Boolean).join(' · ');
  try { const reg = await navigator.serviceWorker?.ready; if (reg) reg.showNotification('StockDent — alertes', { body, icon: 'icons/icon-192.png', tag: 'daily' }); else new Notification('StockDent — alertes', { body }); } catch { }
}

/* ---------- Démarrage ---------- */
(async function boot() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => { });
  await safe(() => Store.init());
  await safe(() => Store.load());
  render();
  if (Store.isCloud() && !Store.session) showLogin(); else dailyNotify();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Store.isCloud() && Store.session && !$('#sheetBg').classList.contains('open'))
      safe(async () => { await Store.load(); if (view !== 'scan') render(); else updateBadge(); });
  });
})();
