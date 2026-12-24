/* StockDent — gestion de stock de matériel dentaire */
'use strict';
const APP_VERSION = '2.29';
const PRICE_CLINIC = 15;          // abonnement mensuel par cabinet (€)
const PRICE_YEAR = 150;           // abonnement annuel par cabinet (€) : 2 mois offerts
const SUPPORT_EMAIL = 'manu1999@gmail.com';   // adresse de contact affichée aux cabinets
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const fmtDate = d => d ? new Date(d + 'T00:00:00').toLocaleDateString(LOC(), { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
const daysUntil = d => Math.round((new Date(d + 'T00:00:00') - new Date(todayISO() + 'T00:00:00')) / 86400000);

/* ---------- Réglages (propres à l'appareil) ---------- */
const Settings = {
  _k: 'sd_settings',
  all() { try { return JSON.parse(localStorage.getItem(this._k)) || {}; } catch { return {}; } },
  get(k, d) { const v = this.all()[k]; return v === undefined ? d : v; },
  set(k, v) { const a = this.all(); a[k] = v; localStorage.setItem(this._k, JSON.stringify(a)); }
};

/* ---------- Serveur partagé par défaut (clé publique : sans compte connecté, elle ne donne accès à rien) ---------- */
const DEFAULT_SB = { url: 'https://oltujhxjdhwlgymsglsx.supabase.co', key: 'sb_publishable_JaRaUTzgkJWnpgyKtMukBQ_2I5kIHlT' };
function sbConfig() {
  if (Settings.get('localOnly')) return null;
  return { url: Settings.get('sbUrl') || DEFAULT_SB.url, key: Settings.get('sbKey') || DEFAULT_SB.key };
}

/* ---------- Données : local ou Supabase ---------- */
const S = { products: [], lots: [], movements: [], catalog: [], outs: [], suppliers: [] };
const Store = {
  sb: null, session: null, clinic: null, isAdmin: false, catalogCount: 0,
  isCloud() { return !!this.sb; },
  async init() {
    const cfg = sbConfig();
    if (cfg && window.supabase) {
      this.sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { flowType: 'implicit', detectSessionInUrl: true, persistSession: true } });
      this.recovery = /type=recovery/.test(location.hash);       // arrivée par le lien « Reset Password »
      this.sb.auth.onAuthStateChange((e, s) => { this.session = s; if (e === 'PASSWORD_RECOVERY') this.recovery = true; });
      const { data } = await this.sb.auth.getSession();
      this.session = data.session;
    }
  },
  async load() {
    consCache = null;                                          // consommation recalculée avec les données fraîches
    if (this.isCloud()) {
      if (!this.session) return;
      const { data: cl, error: ce } = await this.sb.rpc('my_clinic');
      if (ce) throw ce;
      this.clinic = cl;
      try { const { data: ad } = await this.sb.rpc('is_platform_admin'); this.isAdmin = ad === true; } catch { this.isAdmin = false; }
      if (!cl) { S.products = []; S.lots = []; S.movements = []; S.catalog = []; return; }
      const [p, l, m] = await Promise.all([
        this.all('products', 'name'), this.all('lots', 'id'),
        this.sb.from('movements').select('*').order('at', { ascending: false }).limit(400)
      ]);
      if (m.error) throw m.error;
      S.products = p; S.lots = l; S.movements = m.data;
      S.outs = await this.outs();
      try { const { data } = await this.sb.from('suppliers').select('*').order('name'); S.suppliers = data || []; } catch { S.suppliers = []; }
      S.catalog = [];
      try { const { data } = await this.sb.rpc('catalog_count'); this.catalogCount = data || 0; } catch { this.catalogCount = 0; }
    } else {
      try { Object.assign(S, JSON.parse(localStorage.getItem('sd_data')) || {}); } catch { }
      const since = new Date(Date.now() - CONS_DAYS * 864e5).toISOString();
      S.outs = (S.movements || []).filter(m => m.type === 'out' && m.at >= since).map(m => ({ product_id: m.product_id, qty: m.qty, at: m.at }));
    }
  },
  // Sorties de stock des 90 derniers jours (pour la consommation moyenne)
  async outs() {
    const since = new Date(Date.now() - CONS_DAYS * 864e5).toISOString(), out = [];
    for (let from = 0; from < 20000; from += 1000) {
      const { data, error } = await this.sb.from('movements').select('product_id,qty,at').eq('type', 'out').gte('at', since).order('at').range(from, from + 999);
      if (error) return out;
      out.push(...data); if (data.length < 1000) break;
    }
    return out;
  },
  // Lecture complète par pages de 1000 (limite Supabase par requête)
  async all(table, order) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await this.sb.from(table).select('*').order(order).range(from, from + 999);
      if (error) throw error;
      out.push(...data); if (data.length < 1000) return out;
    }
  },
  saveLocal() { localStorage.setItem('sd_data', JSON.stringify({ products: S.products, lots: S.lots, movements: S.movements.slice(0, 2000), catalog: S.catalog, suppliers: S.suppliers })); },
  // Enregistrement en masse (import de catalogue), clé = code
  async putMany(table, rows, key) {
    if (this.isCloud()) {
      rows = rows.map(r => ({ ...r, clinic_id: this.clinic.id }));
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await this.sb.from(table).upsert(rows.slice(i, i + 500), { onConflict: 'clinic_id,' + key }); if (error) throw error;
      }
    }
    const idx = new Map(S[table].map((x, i) => [x[key], i]));
    for (const r of rows) { const i = idx.get(r[key]); if (i !== undefined) S[table][i] = r; else { idx.set(r[key], S[table].length); S[table].push(r); } }
    if (!this.isCloud()) this.saveLocal();
  },
  async clear(table) {
    if (this.isCloud()) { const { error } = await this.sb.from(table).delete().neq('code', ''); if (error) throw error; }
    S[table] = []; if (!this.isCloud()) this.saveLocal();
  },
  async put(table, row) {
    if (this.isCloud()) {
      // Produit existant : on n'envoie que les champs modifiés, pour ne pas écraser ce qu'un collègue vient de changer
      const old = table === 'products' && prodById(row.id);
      if (old) {
        const diff = Object.fromEntries(Object.entries(row).filter(([k, v]) => (v ?? null) !== (old[k] ?? null)));
        if (Object.keys(diff).length) {
          const { data, error } = await this.sb.from(table).update(diff).eq('id', row.id).select(); if (error) throw error;
          if (!data.length) throw new Error('Produit introuvable : il a peut-être été supprimé par un collègue');
          row = data[0];
        }
      } else { const { error } = await this.sb.from(table).upsert(row); if (error) throw error; }
    }
    const arr = S[table], i = arr.findIndex(x => x.id === row.id);
    if (table === 'movements') { if (i < 0) arr.unshift(row); } else if (i >= 0) arr[i] = row; else arr.push(row);
    if (!this.isCloud()) this.saveLocal();
    if (table === 'products' && row.supplier && !supRow(row.supplier)) setTimeout(() => syncSuppliers(), 0);   // nouveau fournisseur → nouvelle ligne dans Réglages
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
const reorderDays = () => +Settings.get('reorderDays', 30);   // alerte si le stock ne couvre plus que N jours de consommation
const coverDays = () => +Settings.get('coverDays', 60);       // la commande suggérée couvre N jours de consommation

/* ---------- Consommation moyenne (sorties des 90 derniers jours) ---------- */
const CONS_DAYS = 90, CONS_MIN_DAYS = 14;
let consCache = null;
function consumption(p) {
  if (!consCache) { consCache = new Map(); for (const m of S.outs || []) { if (!m.product_id) continue; const a = consCache.get(m.product_id) || []; a.push(m); consCache.set(m.product_id, a); } }
  const created = p.created_at ? new Date(p.created_at).getTime() : 0;
  const days = Math.min(CONS_DAYS, created ? (Date.now() - created) / 864e5 : CONS_DAYS);
  if (days < CONS_MIN_DAYS) return null;                       // pas assez de recul
  const since = Date.now() - days * 864e5, ms = (consCache.get(p.id) || []).filter(m => new Date(m.at).getTime() >= since);
  const q = ms.reduce((s, m) => s + (+m.qty || 0), 0);
  if (ms.length < 2 || q <= 0) return null;                    // au moins 2 sorties sur la période
  const perDay = q / days, tot = totalOf(p.id);
  return { perDay, days: Math.round(days), left: Math.floor(tot / perDay) };
}
const fmtRate = c => { const w = c.perDay * 7; return w >= 1 ? `≈ ${(Math.round(w * 10) / 10).toLocaleString(LOC())} / ${LANG === 'en' ? 'wk' : 'sem.'}` : `≈ ${(Math.round(c.perDay * 30 * 10) / 10).toLocaleString(LOC())} / ${LANG === 'en' ? 'month' : 'mois'}`; };

// Produit « en commande » : marqué depuis la liste de commande, effacé à la réception (ou au bout de 45 jours)
const isOrdered = p => !!(p && p.ordered_at && Date.now() - new Date(p.ordered_at).getTime() < 45 * 864e5);
function computeAlerts() {
  const t = todayISO(), wd = warnDays(), rd = reorderDays(), expired = [], soon = [], low = [], reorder = [];
  for (const l of S.lots) {
    if (!l.expiry || l.qty <= 0) continue;
    const p = prodById(l.product_id); if (!p) continue;
    const d = daysUntil(l.expiry);
    if (l.expiry < t) expired.push({ p, l, d }); else if (d <= wd) soon.push({ p, l, d });
  }
  for (const p of S.products) {
    const tot = totalOf(p.id), min = p.min_qty ?? 1;
    if (min > 0 && tot <= min) { low.push({ p, tot, min, ordered: isOrdered(p) }); continue; }
    if (tot > 0 && rd > 0 && !isOrdered(p)) { const c = consumption(p); if (c && c.left <= rd) reorder.push({ p, tot, c }); }
  }
  expired.sort((a, b) => a.d - b.d); soon.sort((a, b) => a.d - b.d); low.sort((a, b) => a.tot - b.tot); reorder.sort((a, b) => a.c.left - b.c.left);
  return { expired, soon, low, reorder, count: expired.length + soon.length + low.filter(x => !x.ordered).length + reorder.length };
}
/* ---------- Valorisation du stock (prix d'achat unitaire du produit) ---------- */
const priceOf = p => (p && p.unit_price != null && p.unit_price !== '' && !isNaN(+p.unit_price)) ? +p.unit_price : null;
const eur = v => (+v || 0).toLocaleString(LOC(), { style: 'currency', currency: 'EUR' });
const parsePrice = v => { const t = String(v ?? '').replace(/\s|€/g, '').replace(',', '.'); if (!t) return null; const n = Math.round(+t * 100) / 100; return isNaN(n) || n < 0 ? NaN : n; };
const valueOf = p => { const pr = priceOf(p); return pr == null ? null : pr * totalOf(p.id); };
function stockValue(list = S.products) {
  let v = 0, missing = 0;
  for (const p of list) { const pr = priceOf(p); if (pr == null) { if (totalOf(p.id) > 0) missing++; } else v += pr * totalOf(p.id); }
  return { v, missing };
}
// Compléter les prix manquants (produits en stock sans prix d'achat)
const missingPrice = () => S.products.filter(p => priceOf(p) == null && totalOf(p.id) > 0)
  .sort((a, b) => (a.category || '~').localeCompare(b.category || '~', 'fr') || a.name.localeCompare(b.name, 'fr'));
function showPriceFill(fromStart) {
  const list = missingPrice(); if (!list.length) return toast('Tous les produits en stock ont un prix');
  const dec = LANG === 'en' ? '.' : ',';
  openSheet(`<h3>Prix des produits en stock</h3>
    <p class="hint"><span>${list.length}</span> <span>${list.length > 1 ? 'produits en stock n\'ont pas encore de prix d\'achat.' : 'produit en stock n\'a pas encore de prix d\'achat.'}</span> <span>Indiquez le prix unitaire pour calculer la valeur du stock ; laissez vide ceux que vous ne connaissez pas.</span></p>
    ${Store.isCloud() ? '<button class="btn ghost block" id="pfAuto" style="margin-bottom:6px">🔄 Récupérer les prix automatiquement</button>' : ''}
    <div class="list">${list.map(p => `<div class="item" style="gap:10px"><div class="grow" style="min-width:0"><div class="t">${esc(p.name)}</div><div class="s"><span>${esc(p.category || 'Sans catégorie')}</span> · <span>en stock</span> : ${totalOf(p.id)}</div></div>
      <input class="pf" data-id="${p.id}" inputmode="decimal" placeholder="€" style="width:92px;text-align:right"></div>`).join('')}</div>
    <div class="row" style="margin-top:14px"><button class="btn ghost" style="flex:1" id="pfLater">${fromStart ? 'Plus tard' : 'Fermer'}</button><button class="btn" style="flex:2" id="pfSave">Enregistrer les prix</button></div>
    ${fromStart ? '<p class="hint" style="text-align:center;margin-top:10px"><a href="#" id="pfNever">Ne plus me le proposer à l\'ouverture</a></p>' : ''}`);
  const inputs = [...document.querySelectorAll('#sheet .pf')];
  inputs.forEach((el, i) => el.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); (inputs[i + 1] || $('#pfSave')).focus(); } });
  const later = () => { Settings.set('priceAsk', { ...Settings.get('priceAsk', {}), until: todayISO() }); closeSheet(); };
  $('#pfLater').onclick = later;
  $('#pfAuto') && ($('#pfAuto').onclick = () => safe(async () => {
    $('#pfAuto').disabled = true; $('#pfAuto').innerHTML = '<span class="spin">⏳</span> <span>Recherche des prix…</span>';
    const n = await autoPrices(true); closeSheet(); if (missingPrice().length) showPriceFill(false); else render();
  }));
  $('#pfNever') && ($('#pfNever').onclick = e => { e.preventDefault(); Settings.set('priceAsk', { never: true }); closeSheet(); toast('Vous pourrez compléter les prix depuis l\'onglet Stock', 3500); });
  $('#pfSave').onclick = () => safe(async () => {
    const todo = [];
    for (const el of inputs) {
      const v = parsePrice(el.value); if (v == null) continue;
      if (Number.isNaN(v)) { el.focus(); return toast('Prix invalide'); }
      todo.push([prodById(el.dataset.id), v]);
    }
    if (!todo.length) return later();
    for (const [p, v] of todo) await Store.put('products', { ...p, unit_price: v, price_source: 'manuel' });
    Settings.set('priceAsk', { ...Settings.get('priceAsk', {}), until: todayISO() });
    closeSheet(); render(); toast(`${todo.length} prix enregistré${todo.length > 1 ? 's' : ''} · valeur du stock : ${eur(stockValue().v)}`, 3500);
  });
}
// Récupération automatique des prix : catalogue fournisseur importé, sinon prix de référence (médiane d'au moins 3 cabinets).
// Ne remplace jamais un prix saisi à la main ; met à jour les prix automatiques s'ils ont changé.
async function autoPrices(verbose) {
  if (!Store.isCloud() || !Store.session || !Store.clinic || Store.clinic.access === 'expired') return 0;
  const cand = S.products.filter(p => p.code && (priceOf(p) == null || ['catalogue', 'reference', 'web'].includes(p.price_source)));
  if (!cand.length) { if (verbose) toast('Aucun prix à récupérer'); return 0; }
  const { data, error } = await Store.sb.rpc('ref_prices', { p_codes: [...new Set(cand.map(p => p.code))] });
  if (error || !Array.isArray(data)) { if (verbose) toast('Récupération des prix impossible pour le moment'); return 0; }
  const by = new Map(data.map(r => [r.code, r])); let n = 0;
  for (const { id } of cand) {
    const p = prodById(id), r = p && by.get(p.code); if (!r || p.price_source === 'manuel' && priceOf(p) != null) continue;
    const pr = Math.round(+r.price * 100) / 100;
    if (priceOf(p) === pr && p.price_source === r.source) continue;
    await Store.put('products', { ...p, unit_price: pr, price_source: r.source }); n++;
  }
  // Sinon : prix indicatif trouvé en ligne (Google Shopping / web) pour les produits encore sans prix
  const rest = S.products.filter(p => p.code && priceOf(p) == null && !by.has(p.code));
  const w = rest.length ? await webPrices(rest, verbose ? 25 : 10, !verbose) : 0;
  n += w;
  if (n && ['stock', 'alerts'].includes(view) && !$('#sheetBg').classList.contains('open')) render();
  if (n) toast(`${n} prix récupéré${n > 1 ? 's' : ''} automatiquement`, 3000);
  else if (verbose) toast(webState === 'no_key' ? 'Aucun nouveau prix trouvé (recherche en ligne pas encore activée)' : 'Aucun nouveau prix trouvé pour vos produits', 3500);
  return n;
}
// Recherche de prix en ligne (fonction price-web). Les résultats sont mis en cache côté serveur ;
// côté appareil, on ne relance pas automatiquement un produit déjà cherché depuis moins de 30 jours.
let webState = null;
async function webQuery(items) {
  const { data, error } = await Store.sb.functions.invoke('price-web', { body: { items } });
  if (error || !data) return null;
  if (data.error === 'no_key') { webState = 'no_key'; return null; }
  webState = 'ok'; return data.results || [];
}
async function webPrices(list, max, throttle) {
  if (webState === 'no_key') return 0;
  const tried = Settings.get('webTried', {}), now = Date.now();
  const todo = list.filter(p => !throttle || !tried[p.code] || now - tried[p.code] > 30 * 864e5).slice(0, max);
  if (!todo.length) return 0;
  const res = await webQuery(todo.map(p => ({ code: p.code, name: p.name })));
  if (!res) return 0;
  for (const p of todo) tried[p.code] = now;
  Settings.set('webTried', tried);
  const by = new Map(res.map(r => [r.code, r])); let n = 0;
  for (const p of todo) {
    const r = by.get(p.code), cur = prodById(p.id);
    if (!r || r.price == null || !cur || (priceOf(cur) != null && cur.price_source !== 'web')) continue;
    await Store.put('products', { ...cur, unit_price: Math.round(r.price * 100) / 100, price_source: 'web' }); n++;
  }
  return n;
}
const offersHtml = offers => (offers || []).length ? `<div class="list" style="margin-top:6px">${offers.map(o => `<a class="item" style="gap:8px;text-decoration:none;color:inherit" href="${esc(o.url || '#')}" target="_blank" rel="noopener"><div class="grow" style="min-width:0"><div class="t notr" style="font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(o.title || '')}</div><div class="s notr">${esc(o.seller || '')}</div></div><b>${eur(o.price)}</b></a>`).join('')}</div>` : '';
const priceSrcText = p => ({ catalogue: 'Prix récupéré du catalogue fournisseur importé', reference: 'Prix de référence : médiane constatée dans plusieurs cabinets (estimation)', web: 'Prix web indicatif : médiane des offres trouvées en ligne (à vérifier)' })[p.price_source] || '';
const autoHint = src => ({ catalogue: '🔄 catalogue fournisseur', reference: '🔄 prix de référence', web: '🔎 prix web indicatif' })[src] || '';
function productStatus(p) {
  const t = todayISO(), wd = warnDays(), ls = lotsOf(p.id), tot = totalOf(p.id);
  if (ls.some(l => l.expiry && l.expiry < t)) return ['red', 'Périmé'];
  if (tot === 0) return ['red', 'Rupture'];
  if (ls.some(l => l.expiry && daysUntil(l.expiry) <= wd)) return ['amb', 'Bientôt périmé'];
  if (tot <= (p.min_qty ?? 1)) return ['amb', 'Stock bas'];
  return ['', 'OK'];
}

// Le stock est déjà modifié quand on écrit l'historique : un échec ici ne doit pas faire recommencer (et compter deux fois) le mouvement
async function logMove(type, p, lot, expiry, qty, note) {
  if (type === 'out') { S.outs.push({ product_id: p.id, qty, at: new Date().toISOString() }); consCache = null; }
  const row = {
    id: uuid(), at: new Date().toISOString(), type, product_id: p.id, product_name: p.name,
    lot: lot || null, expiry: expiry || null, qty, user_name: Settings.get('user', '') || Store.clinic?.display_name || null, note: note || null
  };
  for (let i = 1; ; i++) {
    try { return await Store.put('movements', row); }
    catch (e) { if (i === 3) { console.error(e); setTimeout(() => toast('Stock à jour, mais mouvement non inscrit dans l\'historique', 4000), 2600); return; } }
    await new Promise(ok => setTimeout(ok, 400 * i));
  }
}
/* Plusieurs téléphones peuvent modifier le même stock : on relit les lots du produit avant d'écrire,
   et l'écriture n'est acceptée que si la quantité n'a pas changé entre-temps (sinon on relit et on recommence). */
const LOT_TRIES = 8, lotBusy = () => new Error('Stock modifié au même moment sur un autre appareil : réessayez');
async function refreshLots(pid) {
  if (!Store.isCloud()) return;
  const { data, error } = await Store.sb.from('lots').select('*').eq('product_id', pid); if (error) throw error;
  S.lots = S.lots.filter(l => l.product_id !== pid).concat(data);
}
async function changeLot(l, delta) {
  const qty = l.qty + delta, row = { ...l, qty, updated_at: new Date().toISOString() };
  if (!Store.isCloud()) { await (qty > 0 ? Store.put('lots', row) : Store.del('lots', l.id)); return true; }
  const t = Store.sb.from('lots');
  const { data, error } = await (qty > 0 ? t.update({ qty, updated_at: row.updated_at }) : t.delete()).eq('id', l.id).eq('qty', l.qty).select('id');
  if (error) throw error;
  if (!data.length) return false;
  S.lots = qty > 0 ? S.lots.map(x => x.id === l.id ? row : x) : S.lots.filter(x => x.id !== l.id);
  return true;
}
async function stockIn(p, lot, expiry, qty) {
  lot = lot || null; expiry = expiry || null;
  for (let i = 0; ; i++) {
    if (i === LOT_TRIES) throw lotBusy();
    await refreshLots(p.id);
    const ex = S.lots.find(l => l.product_id === p.id && (l.lot || null) === lot && (l.expiry || null) === expiry);
    if (!ex) { await Store.put('lots', { id: uuid(), product_id: p.id, lot, expiry, qty, updated_at: new Date().toISOString() }); break; }
    if (await changeLot(ex, qty)) break;
  }
  await logMove('in', p, lot, expiry, qty);
  try { await applyRecvSupplier(p); } catch (e) { console.error(e); }   // secondaire : l'entrée en stock est déjà faite
}
// Sortie : le lot scanné d'abord, puis le plus proche de la péremption ; lotId limite la sortie à ce lot (fiche produit)
async function stockOut(p, lot, qty, { lotId, note } = {}) {
  let done = 0, tries = 0;
  await refreshLots(p.id);
  while (done < qty) {
    const cands = lotsOf(p.id).filter(l => !lotId || l.id === lotId), l = (lot && cands.find(x => x.lot === lot)) || cands[0];
    if (!l) break;
    const take = Math.min(qty - done, l.qty);
    if (await changeLot(l, -take)) { done += take; await logMove('out', p, l.lot, l.expiry, take, note); }
    else { if (++tries === LOT_TRIES) throw lotBusy(); await refreshLots(p.id); }
  }
  if (!done) throw new Error('Plus aucun exemplaire en stock pour ce produit');
  return done;
}
// Nouveau produit ; si un collègue vient d'enregistrer le même code, on reprend sa fiche
async function createProduct(prod) {
  try { await Store.put('products', prod); return prod; }
  catch (e) {
    if (e.code !== '23505' || !prod.code || !Store.isCloud()) throw e;
    const { data, error } = await Store.sb.from('products').select('*').eq('code', prod.code).maybeSingle();
    if (error || !data) throw e;
    if (!prodById(data.id)) S.products.push(data);
    return data;
  }
}

/* ---------- UI de base ---------- */
let view = 'scan', scanMode = Settings.get('scanMode', 'in');
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms); }
function openSheet(html) { $('#sheet').innerHTML = html; $('#sheetBg').classList.add('open'); }
function closeSheet() { $('#sheetBg').classList.remove('open'); $('#sheet').innerHTML = ''; }
const sheetLocked = () => Store.isCloud() && (Store.recovery || !Store.session || !Store.clinic || Store.clinic.access === 'expired');
$('#sheetBg').addEventListener('click', e => { if (e.target.id === 'sheetBg' && !sheetLocked()) { closeSheet(); if (view === 'scan') resumeScan(); } });
async function safe(fn) { try { return await fn(); } catch (e) { console.error(e); toast('Erreur : ' + (e.message || e), 4000); } }
// Comme safe(), en ignorant les appuis répétés tant que l'action du bouton n'est pas terminée
const once = (el, fn) => async () => { if (el.disabled) return; el.disabled = true; try { return await safe(fn); } finally { el.disabled = false; } };

function updateBadge() {
  const n = computeAlerts().count, b = $('#badge');
  b.hidden = !n; b.textContent = n > 99 ? '99+' : n;
  $('#modePill').textContent = Store.isCloud() ? (Store.session ? (Store.clinic ? Store.clinic.name : 'Sans cabinet') : 'Non connecté') : 'Local';
  // Bandeau d'essai gratuit
  let note = $('#planNote');
  if (!note) { note = document.createElement('div'); note.id = 'planNote'; $('header').insertBefore(note, $('header .bar')); }
  const c = Store.isCloud() && Store.clinic;
  if (c && c.access === 'trial') {
    const d = Math.max(0, Math.ceil((new Date(c.trial_ends_at) - new Date()) / 86400000));
    note.className = 'plannote' + (d <= 3 ? ' soon' : '');
    note.textContent = `Essai gratuit : ${d} jour${d > 1 ? 's' : ''} restant${d > 1 ? 's' : ''} (jusqu'au ${new Date(c.trial_ends_at).toLocaleDateString(LOC())})`;
    note.hidden = false;
  } else note.hidden = true;
}
const accessLabel = c => ({ free: 'Offert', active: 'Abonnement actif' + (c.paid_until ? ' jusqu\'au ' + new Date(c.paid_until).toLocaleDateString(LOC()) : ''),
  trial: 'Essai gratuit jusqu\'au ' + new Date(c.trial_ends_at).toLocaleDateString(LOC()), expired: 'Essai terminé' })[c.access] || '';
function showExpired() {
  const admin = Store.clinic.role === 'admin';
  openSheet(`<h3>Période d'essai terminée</h3>
    <p>L'essai gratuit de 14 jours du cabinet <b>${esc(Store.clinic.name)}</b> est terminé.</p>
    <p class="hint"><span>${admin ? 'Pour continuer à utiliser StockDent, activez l\'abonnement du cabinet.' : 'L\'administrateur du cabinet doit activer l\'abonnement.'}</span></p>
    <div class="card valcard"><div class="grow"><div class="val">${PRICE_CLINIC} € <span style="font-size:14px;font-weight:600">/ <span>mois</span></span></div><div class="hint" style="margin:0"><span>ou</span> <b>${PRICE_YEAR} € / <span>an</span></b> <span>(2 mois offerts)</span></div></div>
      <div class="hint" style="margin:0;text-align:right"><span>Pour tout le cabinet</span><br><span>Utilisateurs illimités</span></div></div>
    <p class="hint"><span>L'abonnement en ligne arrive très bientôt.</span>${SUPPORT_EMAIL ? ` <span>En attendant, écrivez à</span> <a href="mailto:${esc(SUPPORT_EMAIL)}">${esc(SUPPORT_EMAIL)}</a>.` : ''} <span>Vos données sont conservées.</span></p>
    <button class="btn ghost block" id="xCsv">Exporter mon stock (Excel)</button>
    <button class="btn ghost block" style="margin-top:8px" id="xRe">J'ai activé l'abonnement : actualiser</button>
    <button class="btn danger block" style="margin-top:8px" id="xOut">Se déconnecter</button>`);
  $('#xCsv').onclick = exportStockCsv;
  $('#xRe').onclick = () => safe(enterCloud);
  $('#xOut').onclick = async () => { setRecvSupplier(''); await Store.sb.auth.signOut(); location.reload(); };
}
function go(v) {
  if (view === 'scan' && v !== 'scan') stopScan();
  view = v;
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('#title').textContent = { scan: 'Scanner', stock: 'Stock', alerts: 'Alertes', history: 'Historique', settings: 'Réglages', admin: 'Administration' }[v];
  render(); window.scrollTo(0, 0);
}
document.querySelectorAll('#nav button').forEach(b => b.addEventListener('click', () => go(b.dataset.v)));

/* ---------- Douchette USB / Bluetooth (se comporte comme un clavier) ----------
   Une douchette « tape » le code très vite puis Entrée : on capte cette rafale partout dans l'appli,
   sans avoir à cliquer dans un champ. Une frappe humaine (plus lente) n'est pas interceptée. */
const WEDGE_GAP = 100, WEDGE_MIN = 6;
const wedge = { buf: '', t: 0 };
let wedgeNoCam = false;
const isField = el => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
document.addEventListener('keydown', e => {
  const tgt = e.target, inManual = tgt && tgt.id === 'manualCode';
  // Séparateur GS1 (FNC1) : envoyé par la plupart des douchettes sous la forme Ctrl+]
  const gs = e.ctrlKey && !e.altKey && (e.code === 'BracketRight' || e.key === ']') || e.key === '\u001d';
  if (inManual && gs) { e.preventDefault(); const i = tgt.selectionStart ?? tgt.value.length; tgt.value = tgt.value.slice(0, i) + '\u001d' + tgt.value.slice(tgt.selectionEnd ?? i); tgt.setSelectionRange(i + 1, i + 1); return; }
  if (isField(tgt)) { wedge.buf = ''; return; }                // l'utilisateur tape dans un champ : on ne touche à rien
  const now = performance.now();
  if (now - wedge.t > WEDGE_GAP) wedge.buf = '';
  wedge.t = now;
  if (gs) { e.preventDefault(); wedge.buf += '\u001d'; return; }
  if (e.key === 'Enter' || e.key === 'Tab') {
    const code = wedge.buf; wedge.buf = '';
    if (code.replace(/\u001d/g, '').length < WEDGE_MIN) return;
    e.preventDefault();
    if ($('#sheetBg').classList.contains('open')) return toast('Validez ou annulez la fiche en cours avant de scanner');
    if (Store.isCloud() && !Store.session) return;               // écran de connexion
    if (view !== 'scan') { wedgeNoCam = true; go('scan'); wedgeNoCam = false; }
    onScan(code);
    return;
  }
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) wedge.buf += e.key;
});
function render() {
  updateBadge();
  const nb = $('#navAdmin'); if (nb) nb.hidden = !(Store.isCloud() && Store.isAdmin);
  ({ scan: renderScan, stock: renderStock, alerts: renderAlerts, history: renderHistory, settings: renderSettings, admin: () => safe(renderAdmin) })[view]();
}

/* ---------- Scanner ---------- */
let qr = null, scanning = false, scanTarget = 'main', pending = null;
function renderScan() {
  $('#view').innerHTML = `
  <div class="seg" style="margin-top:4px">
    <button class="in ${scanMode === 'in' ? 'on' : ''}" data-m="in">＋ Entrée en stock</button>
    <button class="out ${scanMode === 'out' ? 'on' : ''}" data-m="out">－ Sortie</button>
  </div>
  <div class="card" id="recvCard" style="padding:6px 10px;margin-bottom:8px"${scanMode === 'in' ? '' : ' hidden'}>
    <div class="row" style="gap:8px;align-items:center"><span style="white-space:nowrap;font-size:14px;font-weight:600;flex:none">📦 Livraison de</span>
      <input id="recvSup" list="recvList" placeholder="fournisseur (facultatif)" value="${esc(recvSupplier())}" autocomplete="off" style="padding:6px 10px;font-size:14px;flex:1;min-width:0"><datalist id="recvList">${suppliers().map(x => `<option value="${esc(x)}">`).join('')}</datalist>${recvSupplier() ? '<button class="btn ghost" id="recvClr" style="padding:6px 10px">✕</button>' : ''}</div>
    <div class="hint" style="margin:3px 0 0;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Attribué aux produits scannés, jusqu'à la fermeture.</div></div>
  <div id="reader">Caméra arrêtée</div>
  <div class="row"><button class="btn block" id="camBtn">Démarrer la caméra</button></div>
  <div class="card">
    <label style="margin-top:0">Ou saisir / coller un code — avec une douchette, scannez directement, sans cliquer</label>
    <div class="row"><input id="manualCode" placeholder="Code-barres…" autocomplete="off"><button class="btn" id="manualGo">OK</button></div>
    <p class="hint" style="margin-bottom:0">Pas de code sur l'emballage ? Ajoutez le produit depuis l'onglet Stock.</p>
  </div>`;
  // Changement Entrée / Sortie : on ne touche pas à la caméra (la relancer créait une 2e image)
  document.querySelectorAll('#view .seg button').forEach(b => b.onclick = () => {
    scanMode = b.dataset.m; Settings.set('scanMode', scanMode);
    document.querySelectorAll('#view .seg button').forEach(x => x.classList.toggle('on', x.dataset.m === scanMode));
    $('#recvCard').hidden = scanMode !== 'in';
  });
  $('#recvSup').oninput = e => setRecvSupplier(e.target.value.trim());
  $('#recvSup').onchange = e => { const v = e.target.value.trim(); setRecvSupplier(v); if (v) toast(LANG === 'en' ? `Delivery from ${v}` : `Livraison ${v}`); };
  $('#recvClr') && ($('#recvClr').onclick = () => { setRecvSupplier(''); $('#recvSup').value = ''; $('#recvClr').remove(); });
  $('#camBtn').onclick = () => scanning ? stopScan(true) : startScan();
  const go2 = () => { const v = $('#manualCode').value; if (v.trim()) { $('#manualCode').value = ''; onScan(v); } };
  $('#manualGo').onclick = go2;
  $('#manualCode').addEventListener('keydown', e => { if (e.key === 'Enter') go2(); });
  if (Settings.get('autoCam', true) && Settings.get('camOk') && !wedgeNoCam) startScan();
}
// Démarrages de caméra sérialisés : deux démarrages simultanés affichaient deux images côte à côte
let camQueue = Promise.resolve();
function startScan() { camQueue = camQueue.then(startScanNow, startScanNow); return camQueue; }
async function startScanNow() {
  if (!window.Html5Qrcode) return toast('Lecteur indisponible (pas de connexion au premier lancement ?)');
  if (scanning || qr) await stopScan();
  const el = $('#reader'); if (!el) return;
  el.textContent = '';
  const F = Html5QrcodeSupportedFormats;
  // Détecteur natif du téléphone (Android : bien plus fiable sur les codes-barres) quand il existe
  qr = new Html5Qrcode('reader', { verbose: false, experimentalFeatures: { useBarCodeDetectorIfSupported: true },
    formatsToSupport: [F.DATA_MATRIX, F.QR_CODE, F.CODE_128, F.CODE_39, F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.ITF, F.CODE_93, F.AZTEC] });
  try {
    // Zone de lecture presque plein cadre : un code-barres long passe dans tous les sens (horizontal ou vertical)
    const box = (w, h) => ({ width: Math.floor(w * 0.94), height: Math.floor(h * 0.9) });
    const hit = text => { if (navigator.vibrate) navigator.vibrate(60); stopScan().then(() => onScan(text)); };
    try {
      await qr.start({ facingMode: 'environment' }, { fps: 15, qrbox: box, disableFlip: true,
        videoConstraints: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, advanced: [{ focusMode: 'continuous' }] } }, hit, () => { });
    } catch (e1) { // caméra qui refuse la haute résolution : réglages standards
      await qr.start({ facingMode: 'environment' }, { fps: 15, qrbox: box, disableFlip: true }, hit, () => { });
    }
    scanning = true; Settings.set('camOk', true);
    const b = $('#camBtn'); if (b) b.textContent = 'Arrêter la caméra';
  } catch (e) { el.textContent = 'Caméra inaccessible : autorisez-la dans le navigateur.'; toast(String(e.message || e)); }
}
async function stopScan(user) {
  if (qr) { try { if (scanning || qr.isScanning) await qr.stop(); } catch { } try { qr.clear(); } catch { } }
  qr = null; scanning = false;
  if (user) Settings.set('camOk', false);
  const b = $('#camBtn'); if (b) b.textContent = 'Démarrer la caméra';
  const el = $('#reader'); if (el && !el.querySelector('video')) el.textContent = 'Caméra arrêtée';
}
function resumeScan() { scanTarget = 'main'; if (view === 'scan' && Settings.get('camOk')) startScan(); }

let heldSecondary = null;
async function onScan(text) {
  const c = StockParser.parseCode(text);
  if (scanTarget === 'secondary' && pending) {
    scanTarget = 'main';
    if (c.lot) pending.lot = c.lot; if (c.expiry) pending.expiry = c.expiry;
    if (!c.lot && !c.expiry) toast('Aucun lot ni date trouvés dans ce code');
    return showScanSheet();
  }
  if (c.secondaryOnly) {
    // Étiquette HIBC à deux codes-barres : on mémorise lot / date et on attend le code produit
    heldSecondary = { lot: c.lot, expiry: c.expiry, t: Date.now() };
    toast(`Lot ${c.lot || '—'}${c.expiry ? ' · exp. ' + fmtDate(c.expiry) : ''} noté : scannez maintenant l'autre code-barres (code produit)`, 4000);
    return resumeScan();
  }
  if (heldSecondary && Date.now() - heldSecondary.t < 120000 && c.type === 'HIBC' && !c.lot && !c.expiry) { c.lot = heldSecondary.lot; c.expiry = heldSecondary.expiry; }
  heldSecondary = null;
  if (!c.key) { toast('Code illisible'); return resumeScan(); }
  const p = S.products.find(x => x.code === c.key) || null;
  const cat = !p ? catByCode(c.key) : null;
  pending = { c, p, lot: c.lot, expiry: c.expiry, qty: 1, mode: scanMode, name: cat ? cat.name : '', cat: cat?.category || '', sup: cat?.supplier || null, lookup: null };
  if (p) { const sug = p.category ? null : suggestCat(p.name); pending.cat = p.category || sug || ''; pending.catAuto = !!sug; pending.price = priceOf(p); }
  else if (!pending.cat && pending.name) { const sug = suggestCat(pending.name); if (sug) { pending.cat = sug; pending.catAuto = true; } }
  if (!p && Store.isCloud() && Store.session) {
    const mine = pending, code = c.key;
    const fill = (price, src) => {
      if (pending !== mine || mine.price != null) return;
      mine.price = mine.autoPrice = Math.round(+price * 100) / 100; mine.autoSrc = src;
      const el = $('#pPrice'); if (el && !el.value) { el.value = String(mine.price).replace('.', LANG === 'en' ? '.' : ','); const h = $('#pPriceHint'); if (h) { h.hidden = false; h.textContent = autoHint(src); } }
    };
    Store.sb.rpc('ref_prices', { p_codes: [code] }).then(async ({ data }) => {
      const r = Array.isArray(data) && data[0]; if (r) return fill(r.price, r.source);
      if (webState === 'no_key' || scanMode !== 'in') return;
      await new Promise(ok => setTimeout(ok, 2500));          // laisse le temps au nom officiel d'arriver
      if (pending !== mine || mine.price != null) return;
      const res = await webQuery([{ code, name: mine.name || mine.lookup?.name || '' }]);
      const w = res && res[0]; if (w && w.price != null) fill(w.price, 'web');
    }).catch(() => { });
  }
  if (!p && scanMode === 'in') { pending.lookup = cat ? { state: 'found', name: cat.name, source: 'catalogue' } : { state: 'searching' }; showScanSheet(); lookupName(c); }
  else showScanSheet();
}
const catByCode = code => S.catalog.find(x => x.code === code);
/* ---------- Catégories : liste clé + catégories du cabinet + suggestion automatique ---------- */
function allCats() {
  const own = [...S.products.map(x => x.category), ...Settings.get('customCats', [])].filter(Boolean);
  return [...new Set([...(window.StockCats?.LIST || []), ...own])].sort((a, b) => a.localeCompare(b, 'fr'));
}
const suggestCat = (name, manu) => window.StockCats ? StockCats.suggest(name, manu) : null;
function catSelect(id, value) {
  const list = allCats(); if (value && !list.includes(value)) list.push(value);
  return `<select id="${id}"><option value="">— Sans catégorie —</option>${list.map(c => `<option value="${esc(c)}"${c === value ? ' selected' : ''}>${esc(c)}</option>`).join('')}<option value="__new">➕ Nouvelle catégorie…</option></select>`;
}
// Gère l'option « Nouvelle catégorie » ; onPick(valeur) est appelé à chaque choix de l'utilisateur
function wireCat(id, onPick) {
  const el = $('#' + id); if (!el) return;
  let prev = el.value;
  el.onchange = () => {
    if (el.value === '__new') {
      const n = (prompt('Nom de la nouvelle catégorie') || '').trim().slice(0, 40);
      if (!n) { el.value = prev; return; }
      const cc = Settings.get('customCats', []); if (!cc.includes(n)) Settings.set('customCats', [...cc, n]);
      el.outerHTML = catSelect(id, n); wireCat(id, onPick); onPick && onPick(n); return;
    }
    prev = el.value; onPick && onPick(el.value);
  };
}
function setCatHint(id, auto) { const h = $('#' + id + 'Hint'); if (h) h.hidden = !auto; }
const catalogSize = () => Store.isCloud() ? Store.catalogCount : S.catalog.length;
function setLookup(c, info) {
  if (!pending || pending.c !== c) return;
  pending.lookup = info;
  const inp = $('#pName');
  if (info.name && inp && !inp.value) { inp.value = info.name; pending.name = info.name; }
  const ic = $('#pCat');
  if (!pending.cat || pending.catAuto) {
    const sug = info.category || (info.name ? suggestCat(info.name, info.manufacturer) : null);
    if (sug) { pending.cat = sug; pending.catAuto = !info.category; if (ic) { ic.outerHTML = catSelect('pCat', sug); wireCat('pCat', v => { pending.cat = v; pending.catAuto = false; setCatHint('pCat', false); }); } setCatHint('pCat', pending.catAuto); }
  }
  setLookupHint(info);
}
function lookupText(L) {
  if (!L || L.state === 'searching') return '<span class="spin">⏳</span> <span>Recherche du nom…</span>';
  if (L.state === 'shared') return '<span class="spin">⏳</span> <span>Recherche dans la base commune StockDent…</span>';
  if (L.state === 'official') return '<span class="spin">⏳</span> <span>Recherche dans les bases officielles (EUDAMED, FDA)…</span>';
  if (L.state === 'none') return '<span>Introuvable dans les bases : saisissez le nom une fois.</span>';
  return '<span>✅</span> <span>' + esc('Trouvé (' + L.source + ')' + (L.manufacturer ? ' · ' + L.manufacturer : '') + (L.reference ? ' · réf. ' + L.reference : '')) + '</span>';
}
function setLookupHint(info) {
  const h = $('#lookupHint'); if (!h) return;
  h.innerHTML = lookupText(info);
  h.classList.toggle('busy', ['searching', 'shared', 'official'].includes(info?.state));
}
async function lookupName(c) {
  const known = catByCode(c.key);
  if (known) return setLookup(c, { state: 'found', name: known.name, manufacturer: known.manufacturer, reference: known.reference, source: known.source === 'Import' ? 'catalogue importé' : (known.source || 'catalogue'), category: known.category });
  let hit = null, shared = null, needOfficial = true;
  if (Store.isCloud() && Store.session) {
    setLookup(c, { state: 'shared' });
    try {
      const { data } = await Store.sb.rpc('find_product_name', { p_code: c.key });
      if (data?.name && data.scope !== 'shared')
        return setLookup(c, { state: 'found', name: data.name, manufacturer: data.manufacturer, reference: data.reference, category: data.category,
          source: data.scope === 'official' ? data.source : (data.source === 'Import' ? 'catalogue importé' : (data.source || 'catalogue')) });
      if (data?.name) shared = data;
      if (data && data.need_official === false) needOfficial = false;
    } catch (e) { console.warn('base commune indisponible', e); }
  }
  if (needOfficial) {
    setLookup(c, { state: 'official' });
    try {
      if (Store.isCloud() && Store.session) {
        const { data, error } = await Store.sb.functions.invoke('lookup-udi', { body: { code: c.key } });
        if (!error && data?.found) hit = data;
      } else {
        // Mode local : appel direct à GUDID (peut être bloqué par le navigateur)
        const di = c.type === 'HIBC' ? c.key.replace(/^\+/, '') : c.gtin;
        const ctl = new AbortController(); setTimeout(() => ctl.abort(), 5000);
        const r = await fetch('https://accessgudid.nlm.nih.gov/api/v3/devices/lookup.json?di=' + encodeURIComponent(di), { signal: ctl.signal });
        const d = r.ok ? (await r.json())?.gudid?.device : null;
        if (d) hit = { name: [d.brandName, d.versionModelNumber].filter(Boolean).join(' '), manufacturer: d.companyName, source: 'GUDID (FDA)' };
      }
    } catch (e) { console.warn('recherche impossible', e); }
  }
  if (!hit && shared) return setLookup(c, { state: 'found', name: shared.name, source: 'Base commune StockDent' + (shared.clinics > 1 ? ` (${shared.clinics} cabinets)` : '') });
  if (!hit) return setLookup(c, { state: 'none' });
  setLookup(c, { state: 'found', ...hit });
  // Mémorisé dans le catalogue du cabinet : plus de recherche pour ce code
  if (Store.isCloud()) Store.catalogCount++;
  safe(() => Store.putMany('catalog', [{ code: c.key, name: hit.name, manufacturer: hit.manufacturer || null, reference: hit.reference || null, category: null, source: hit.source, updated_at: new Date().toISOString() }], 'code'));
}
function showScanSheet() {
  const P = pending, p = P.p, isIn = P.mode === 'in';
  const lotsHtml = p ? lotsOf(p.id).map(l => `<div class="lotline"><div class="grow">Lot ${esc(l.lot || '—')} · exp. ${fmtDate(l.expiry)}</div><b>${l.qty}</b></div>`).join('') : '';
  openSheet(`
    <h3>${p ? esc(p.name) : 'Nouveau produit'}</h3>
    <div class="code">${esc(P.c.type)} · ${esc(P.c.key)}</div>
    ${p && !isIn ? `<div class="hint" style="margin-top:6px">🏷️ <span>${esc(p.category || 'Sans catégorie')}</span></div>` : ''}
    ${p && isIn ? `<label>Catégorie <span class="sugg" id="pCatHint"${P.catAuto ? '' : ' hidden'}>✨ suggérée</span></label>${catSelect('pCat', P.cat || '')}` : ''}
    <div class="seg" style="margin:12px 0">
      <button class="in ${isIn ? 'on' : ''}" data-m="in">＋ Entrée</button>
      <button class="out ${!isIn ? 'on' : ''}" data-m="out">－ Sortie</button>
    </div>
    ${!p ? (isIn ? `
      <label>Nom du produit</label><input id="pName" value="${esc(P.name)}" placeholder="ex. Composite A2 seringue 4 g">
      <div class="hint${!P.lookup || ['searching', 'shared', 'official'].includes(P.lookup.state) ? ' busy' : ''}" id="lookupHint">${P.lookup ? lookupText(P.lookup) : ''}</div>
      <label>Catégorie <span class="sugg" id="pCatHint"${P.catAuto ? '' : ' hidden'}>✨ suggérée</span></label>${catSelect('pCat', P.cat || '')}
      <div class="row"><div style="flex:1"><label>Alerte si stock ≤</label><input id="pMin" type="number" min="0" value="${P.min ?? 1}"></div><div style="flex:1"></div></div>`
      : `<div class="card" style="background:var(--redbg);color:var(--red)">Produit inconnu dans le stock : impossible de le sortir. Passez en « Entrée » pour l'enregistrer.</div>`) : ''}
    ${isIn ? `<div class="row"><div style="flex:1"><label>Lot</label><input id="pLot" value="${esc(P.lot || '')}"></div>
      <div style="flex:1"><label>Péremption</label><input id="pExp" type="date" value="${esc(P.expiry || '')}"></div></div>
      ${P.c.type === 'HIBC' && !(P.lot || P.expiry) ? '<button class="btn ghost block" style="margin-top:8px" id="sec">📷 Scanner le code lot / péremption</button>' : ''}`
      : (p ? `<label>Lot ${P.lot ? 'scanné : ' + esc(P.lot) : '(le plus proche de la péremption sera sorti en premier)'}</label>${lotsHtml || '<div class="hint">Aucun exemplaire en stock</div>'}` : '')}
    ${p || isIn ? `<label>Quantité</label>
    <div class="stepper"><button id="qm">−</button><input id="pQty" type="number" min="1" value="${P.qty}"><button id="qp">+</button>
      ${p ? `<span class="hint">En stock : <b>${totalOf(p.id)}</b></span>` : ''}</div>` : ''}
    ${isIn ? `<label>Prix d'achat unitaire (€, facultatif) <span class="sugg" id="pPriceHint"${P.autoSrc && P.price === P.autoPrice ? '' : ' hidden'}>${autoHint(P.autoSrc)}</span></label><input id="pPrice" inputmode="decimal" placeholder="ex. 12,50" value="${P.price != null && !Number.isNaN(P.price) ? String(P.price).replace('.', LANG === 'en' ? '.' : ',') : ''}">` : ''}
    <div class="row" style="margin-top:16px"><button class="btn ghost" style="flex:1" id="cancel">Annuler</button>
    ${p || isIn ? `<button class="btn" style="flex:2" id="ok">${isIn ? 'Ajouter au stock' : 'Retirer du stock'}</button>` : ''}</div>
`);
  wireCat('pCat', v => { P.cat = v; P.catAuto = false; setCatHint('pCat', false); });
  // Nom saisi à la main : suggestion de catégorie tant que l'utilisateur n'en a pas choisi une
  $('#pName') && ($('#pName').oninput = () => {
    if (P.cat && !P.catAuto) return;
    const sug = suggestCat($('#pName').value, P.lookup?.manufacturer);
    if (sug !== (P.cat || null)) { P.cat = sug || ''; P.catAuto = !!sug; $('#pCat').outerHTML = catSelect('pCat', P.cat); wireCat('pCat', v => { P.cat = v; P.catAuto = false; setCatHint('pCat', false); }); setCatHint('pCat', P.catAuto); }
  });
  const keep = () => {
    const g = id => $(id) && $(id).value;
    if ($('#pName')) P.name = g('#pName'); if ($('#pCat')) P.cat = g('#pCat') === '__new' ? '' : g('#pCat'); if ($('#pMin')) P.min = Math.max(0, Math.floor(+g('#pMin')) || 0);
    if ($('#pLot')) P.lot = g('#pLot').trim(); if ($('#pExp')) P.expiry = g('#pExp'); if ($('#pQty')) P.qty = Math.max(1, Math.floor(+g('#pQty')) || 1);
    if ($('#pPrice')) P.price = parsePrice(g('#pPrice'));
  };
  document.querySelectorAll('#sheet .seg button').forEach(b => b.onclick = () => { keep(); P.mode = b.dataset.m; showScanSheet(); });
  $('#qm') && ($('#qm').onclick = () => { $('#pQty').value = Math.max(1, +$('#pQty').value - 1); });
  $('#qp') && ($('#qp').onclick = () => { $('#pQty').value = +$('#pQty').value + 1; });
  $('#sec') && ($('#sec').onclick = () => { keep(); scanTarget = 'secondary'; closeSheet(); toast('Visez le code lot / péremption'); startScan(); });
  $('#cancel').onclick = () => { closeSheet(); pending = null; resumeScan(); };
  $('#ok') && ($('#ok').onclick = once($('#ok'), async () => {
    keep();
    let prod = P.p;
    if (P.mode === 'in') {
      if (!prod) {
        if (!P.name.trim()) return toast('Indiquez le nom du produit');
        if (Number.isNaN(P.price)) return toast('Prix invalide');
        prod = { id: uuid(), code: P.c.key, name: P.name.trim(), category: (P.cat || '').trim() || null, min_qty: isNaN(P.min) ? 1 : P.min, supplier: recvSupplier() || P.sup || null, manufacturer: P.lookup?.manufacturer || null, unit_price: P.price ?? null, price_source: P.price == null ? null : (P.price === P.autoPrice ? P.autoSrc : 'manuel'), created_at: new Date().toISOString() };
        prod = P.p = await createProduct(prod);            // mémorisé : un nouvel essai après une coupure reprend au lot
      }
      else {
        if (Number.isNaN(P.price)) return toast('Prix invalide');
        const upd = {};
        if ((P.cat || null) !== (prod.category || null) && $('#pCat') !== null) upd.category = P.cat || null;
        if (P.price != null && P.price !== priceOf(prod)) { upd.unit_price = P.price; upd.price_source = 'manuel'; }   // dernier prix d'achat connu
        if (Object.keys(upd).length) { prod = { ...prod, ...upd }; await Store.put('products', prod); }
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
  const uncat = S.products.filter(p => !p.category).length;
  // Tiroirs fermés par défaut ; une recherche ou le filtre « À surveiller » les ouvre tous
  const forceOpen = !!q || stockFilter === 'alert';
  const sv = stockValue();
  const opened = new Set(Settings.get('openCats', []));
  $('#view').innerHTML = `
    <div class="row"><input id="q" placeholder="Rechercher…" value="${esc(stockQuery)}"><button class="btn" id="add">＋</button></div>
    <div class="seg" style="margin-top:8px"><button class="${stockFilter === 'all' ? 'on in' : ''}" data-f="all">Tout (${S.products.length})</button><button class="${stockFilter === 'alert' ? 'on out' : ''}" data-f="alert">À surveiller</button></div>
    ${uncat ? `<button class="btn ghost block" id="autoCat" style="margin-top:8px">🏷️ Classer automatiquement (${uncat} sans catégorie)</button>` : ''}
    ${S.products.length ? `<div class="card valcard"><div class="grow"><div class="hint" style="margin:0">Valeur du stock</div><div class="val">${eur(sv.v)}</div></div>
      <div class="hint" style="margin:0;text-align:right">${sv.missing ? `<span>${sv.missing}</span> <span>${sv.missing > 1 ? 'produits sans prix' : 'produit sans prix'}</span><br><a href="#" id="fillPrices">Compléter les prix</a>` : '<span>Tous les produits ont un prix</span>'}</div></div>` : ''}
    ${keys.length > 1 && !forceOpen ? `<div class="row" style="justify-content:flex-end;gap:14px;margin:10px 2px 0;font-size:13px"><a href="#" id="drOpen">Tout ouvrir</a><a href="#" id="drClose">Tout fermer</a></div>` : ''}
    ${keys.length ? keys.map(k => {
      const ps = groups[k].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
      const st = ps.map(productStatus), red = st.filter(x => x[0] === 'red').length, amb = st.filter(x => x[0] === 'amb').length;
      const units = ps.reduce((a, p) => a + totalOf(p.id), 0), open = forceOpen || opened.has(k), gv = stockValue(ps);
      return `<div class="drawer${open ? ' open' : ''}" data-cat="${esc(k)}">
        <button class="drhead" type="button" aria-expanded="${open}"><span class="chev">›</span><span class="drname"><span class="drt">${esc(k)}</span><span class="drcount">${ps.length} <span>${ps.length > 1 ? 'produits' : 'produit'}</span> · ${units} <span>${units > 1 ? 'unités' : 'unité'}</span>${gv.v ? ` · ${eur(gv.v)}` : ''}</span></span>
          ${red ? `<span class="tag red">${red}</span>` : ''}${amb ? `<span class="tag amb">${amb}</span>` : ''}</button>
        <div class="drbody"><div class="card list" style="padding:2px 12px;margin-top:0">${ps.map((p, i) => {
          const [c, lbl] = st[i], next = lotsOf(p.id).find(l => l.expiry);
          return `<div class="item" data-id="${p.id}"><span class="dot ${c}"></span><div class="grow"><div class="t">${esc(p.name)}</div>
            <div class="s">${c ? `<span class="tag ${c}">${lbl}</span> ` : ''}${next ? 'exp. ' + fmtDate(next.expiry) : ''}</div></div><div class="qty">${totalOf(p.id)}</div></div>`;
        }).join('')}</div></div></div>`;
    }).join('') : `<div class="empty">${S.products.length ? 'Aucun résultat' : 'Stock vide.<br>Scannez un produit en mode « Entrée » pour commencer.'}</div>`}`;
  // Tiroirs : l'état ouvert / fermé de chaque catégorie est mémorisé sur le téléphone
  const saveOpen = () => Settings.set('openCats', [...opened]);
  document.querySelectorAll('#view .drhead').forEach(h => h.onclick = () => {
    const d = h.parentElement, k = d.dataset.cat, open = !d.classList.contains('open');
    d.classList.toggle('open', open); h.setAttribute('aria-expanded', open);
    if (!forceOpen) { open ? opened.add(k) : opened.delete(k); saveOpen(); }
  });
  const all = shut => ev => { ev.preventDefault(); keys.forEach(k => shut ? opened.delete(k) : opened.add(k)); saveOpen(); renderStock(); };
  $('#drOpen') && ($('#drOpen').onclick = all(false)); $('#drClose') && ($('#drClose').onclick = all(true));
  const qi = $('#q'); qi.oninput = () => { stockQuery = qi.value; const pos = qi.selectionStart; renderStock(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); };
  document.querySelectorAll('#view .seg button').forEach(b => b.onclick = () => { stockFilter = b.dataset.f; renderStock(); });
  document.querySelectorAll('#view .item').forEach(el => el.onclick = () => showProduct(el.dataset.id));
  $('#add').onclick = () => showProduct(null);
  $('#fillPrices') && ($('#fillPrices').onclick = e => { e.preventDefault(); showPriceFill(false); });
  $('#autoCat') && ($('#autoCat').onclick = () => safe(async () => {
    const todo = S.products.filter(p => !p.category).map(p => [p, suggestCat(p.name)]).filter(x => x[1]);
    const left = uncat - todo.length;
    if (!todo.length) return toast('Aucune catégorie évidente : choisissez-la dans la fiche du produit', 3500);
    if (!confirm(`${todo.length} produit(s) peuvent être classés automatiquement${left ? ` (${left} resteront à classer à la main)` : ''}. Continuer ?`)) return;
    for (const [p, c] of todo) await Store.put('products', { ...p, category: c });
    renderStock(); toast(`${todo.length} produit(s) classé(s)`);
  }));
}
function showProduct(id, back) {
  const p = id ? prodById(id) : { id: uuid(), code: null, name: '', category: null, min_qty: 1, _new: true };
  const ls = id ? lotsOf(id) : [];
  openSheet(`
    <h3>${p._new ? 'Nouveau produit' : esc(p.name)}</h3>${p.code ? `<div class="code">${esc(p.code)}</div>` : ''}
    <label>Nom</label><input id="eName" value="${esc(p.name)}">
    <label>Catégorie <span class="sugg" id="eCatHint" hidden>✨ suggérée</span></label>${catSelect('eCat', p.category || '')}
    <div class="row"><div style="flex:1"><label>Alerte si stock ≤</label><input id="eMin" type="number" min="0" value="${p.min_qty ?? 1}"></div>
      <div style="flex:1"><label>Prix unitaire (€)</label><input id="ePrice" inputmode="decimal" placeholder="ex. 12,50" value="${priceOf(p) != null ? String(priceOf(p)).replace('.', LANG === 'en' ? '.' : ',') : ''}"></div></div>
    ${p.manufacturer ? `<div class="hint" style="margin-top:6px">🏭 <span>Fabricant</span> : <span class="notr">${esc(shortMfr(p.manufacturer))}</span>${p.reference ? ` · <span>réf.</span> <span class="notr">${esc(p.reference)}</span>` : ''}</div>` : ''}
    ${isOrdered(p) ? `<div class="hint" style="margin-top:6px">📦 <span>En commande depuis le</span> ${fmtDate(p.ordered_at.slice(0, 10))}${p.ordered_qty ? ' (' + p.ordered_qty + ')' : ''} · <a href="#" id="eUnord">↩︎ <span>Annuler</span></a></div>` : ''}
    <label>Fournisseur</label><input id="eSup" list="eSupList" placeholder="ex. Henry Schein, Dentaltix…" value="${esc(p.supplier || '')}"><datalist id="eSupList">${suppliers().map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    ${(() => { if (p._new) return ''; const c = consumption(p); return c ? `<div class="hint" style="margin-top:6px">📈 <span>Consommation</span> ${fmtRate(c)} (<span>sur</span> ${c.days} <span>jours</span>) · <span>stock pour</span> <b>≈ ${c.left} <span>jours</span></b></div>` : ''; })()}
    ${!p._new && priceOf(p) != null ? `<div class="hint" style="margin-top:6px">Valeur en stock : <b>${eur(valueOf(p))}</b> (${totalOf(p.id)} × ${eur(priceOf(p))})${priceSrcText(p) ? `<br><span>${p.price_source === 'web' ? '🔎' : '🔄'} ${priceSrcText(p)}</span>` : ''}</div>` : ''}
    ${!p._new && p.code && Store.isCloud() && Store.session ? '<button class="btn ghost block" id="eWeb" style="margin-top:8px">🔎 Chercher le prix en ligne</button><div id="eWebRes"></div>' : ''}
    ${p._new ? '<label>Code-barres (facultatif)</label><input id="eCode" placeholder="Laisser vide si aucun code">' : ''}
    ${!p._new ? `<h2 style="margin-left:0">Lots en stock · total ${totalOf(p.id)}</h2>
    ${ls.length ? ls.map(l => `<div class="lotline" data-l="${l.id}"><div class="grow"><b>Lot ${esc(l.lot || '—')}</b><div class="hint">exp. ${fmtDate(l.expiry)}${l.expiry ? ` (${daysUntil(l.expiry) < 0 ? 'périmé' : 'J-' + daysUntil(l.expiry)})` : ''}</div></div>
      <button class="mini" data-a="-">−</button><b style="min-width:26px;text-align:center">${l.qty}</b><button class="mini" data-a="+">+</button></div>`).join('') : '<div class="hint">Aucun exemplaire en stock</div>'}` : ''}
    <div class="card" style="margin-top:12px"><b>Ajouter des exemplaires</b>
      <div class="row"><div style="flex:1"><label>Lot</label><input id="nLot"></div><div style="flex:1"><label>Péremption</label><input id="nExp" type="date"></div><div style="width:70px"><label>Qté</label><input id="nQty" type="number" min="0" value="${p._new ? 1 : 0}"></div></div></div>
    <div class="row" style="margin-top:14px">${!p._new ? '<button class="btn danger" id="del">Supprimer</button>' : ''}<button class="btn ghost" style="flex:1" id="cl">Fermer</button><button class="btn" style="flex:1" id="sv">Enregistrer</button></div>
`);
  let eAuto = false;
  wireCat('eCat', () => { eAuto = false; setCatHint('eCat', false); });
  const eSuggest = () => {
    if ($('#eCat').value && !eAuto) return;
    const sug = suggestCat($('#eName').value);
    if (sug && sug !== $('#eCat').value) { $('#eCat').outerHTML = catSelect('eCat', sug); wireCat('eCat', () => { eAuto = false; setCatHint('eCat', false); }); }
    eAuto = !!sug; setCatHint('eCat', eAuto);
  };
  $('#eName').oninput = eSuggest; if (!p.category) eSuggest();
  $('#cl').onclick = () => { closeSheet(); if (back) back(); };
  let eWebPrice = null;
  $('#eUnord') && ($('#eUnord').onclick = e => { e.preventDefault(); safe(async () => { await Store.put('products', { ...prodById(p.id), ordered_at: null, ordered_qty: null }); updateBadge(); closeSheet(); showProduct(p.id, back); }); });
  $('#eWeb') && ($('#eWeb').onclick = () => safe(async () => {
    const b = $('#eWeb'); b.disabled = true; b.innerHTML = '<span class="spin">⏳</span> <span>Recherche en ligne…</span>';
    const res = await webQuery([{ code: p.code, name: $('#eName').value.trim() || p.name }]);
    b.disabled = false; b.textContent = '🔎 Chercher le prix en ligne';
    const box = $('#eWebRes'); if (!box) return;
    if (!res) { box.innerHTML = `<p class="hint">${webState === 'no_key' ? 'La recherche de prix en ligne n\'est pas encore activée.' : 'Recherche impossible pour le moment.'}</p>`; return; }
    const r = res[0];
    if (!r || r.price == null) { box.innerHTML = '<p class="hint">Aucun prix trouvé en ligne pour ce produit.</p>'; return; }
    const manual = priceOf(p) != null && p.price_source === 'manuel';
    box.innerHTML = `<p class="hint" style="margin-top:8px">🔎 <span>Prix web indicatif</span> : <b>${eur(r.price)}</b> (<span>médiane de</span> ${r.offers.length} <span>${r.offers.length > 1 ? 'offres' : 'offre'}</span>)${manual ? ' · <a href="#" id="eWebUse">Utiliser ce prix</a>' : ''}</p>${offersHtml(r.offers)}`;
    const use = () => { eWebPrice = Math.round(r.price * 100) / 100; $('#ePrice').value = String(eWebPrice).replace('.', LANG === 'en' ? '.' : ','); };
    if (!manual) use();
    $('#eWebUse') && ($('#eWebUse').onclick = e => { e.preventDefault(); use(); });
  }));
  document.querySelectorAll('#sheet .lotline').forEach(row => row.querySelectorAll('.mini').forEach(b => b.onclick = () => safe(async () => {
    const l = S.lots.find(x => x.id === row.dataset.l); if (!l) return;
    if (b.dataset.a === '+') await stockIn(p, l.lot, l.expiry, 1);
    else await stockOut(p, null, 1, { lotId: l.id, note: 'manuel' });
    showProduct(p.id, back); updateBadge();
  })));
  $('#del') && ($('#del').onclick = () => safe(async () => {
    if (!confirm('Supprimer « ' + p.name + ' » et tout son stock ?')) return;
    await Store.del('products', p.id); closeSheet(); render(); toast('Produit supprimé');
  }));
  $('#sv').onclick = once($('#sv'), async () => {
    const name = $('#eName').value.trim(); if (!name) return toast('Nom obligatoire');
    const code = $('#eCode') ? $('#eCode').value.trim() : p.code;
    const parsed = code ? StockParser.parseCode(code).key : null;
    if (parsed && S.products.some(x => x.code === parsed && x.id !== p.id)) return toast('Ce code est déjà associé à un autre produit');
    const price = parsePrice($('#ePrice').value); if (Number.isNaN(price)) return toast('Prix invalide');
    const keep = Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith('_')));   // conserve fabricant, référence, « en commande »…
    const row = { ...keep, id: p.id, code: p._new ? parsed : p.code, name, category: ($('#eCat').value === '__new' ? '' : $('#eCat').value) || null, min_qty: Math.max(0, Math.floor(+$('#eMin').value) || 0), supplier: $('#eSup').value.trim() || null, unit_price: price, price_source: price == null ? null : (price === eWebPrice ? 'web' : price === priceOf(p) ? (p.price_source || 'manuel') : 'manuel'), created_at: p.created_at || new Date().toISOString() };
    await Store.put('products', row);
    const q = Math.floor(+$('#nQty').value) || 0;
    if (q > 0) await stockIn(row, $('#nLot').value.trim(), $('#nExp').value, q);
    closeSheet(); render(); toast('Enregistré'); if (back) back();
  });
}

/* ---------- Alertes ---------- */
// Valeur des lots périmés (perte) et de ceux qui périment bientôt (à utiliser en priorité)
function lossCard(a) {
  const val = arr => arr.reduce((s, x) => s + (priceOf(x.p) ?? 0) * x.l.qty, 0);
  const lost = val(a.expired), risk = val(a.soon);
  if (!lost && !risk) return '';
  return `<div class="card valcard" style="margin-top:4px">${lost ? `<div class="grow"><div class="hint" style="margin:0">Valeur périmée</div><div class="val" style="color:var(--red)">${eur(lost)}</div></div>` : ''}
    ${risk ? `<div class="grow"><div class="hint" style="margin:0">À utiliser vite</div><div class="val" style="color:var(--amb)">${eur(risk)}</div></div>` : ''}</div>`;
}
function renderAlerts() {
  const a = computeAlerts();
  const line = (c, title, sub, right, pid) => `<div class="item" data-id="${pid}"><span class="dot ${c}"></span><div class="grow"><div class="t">${esc(title)}</div><div class="s">${sub}</div></div>${right}</div>`;
  const block = (t, arr, fn) => arr.length ? `<h2>${t} (${arr.length})</h2><div class="card list" style="padding:2px 12px">${arr.map(fn).join('')}</div>` : '';
  $('#view').innerHTML = a.count ? [
    lossCard(a),
    block('Périmés', a.expired, x => line('red', x.p.name, `Lot ${esc(x.l.lot || '—')} · périmé depuis le ${fmtDate(x.l.expiry)}`, `<span class="tag red">${x.l.qty} ex.</span>`, x.p.id)),
    block(`Périment sous ${warnDays()} jours`, a.soon, x => line('amb', x.p.name, `Lot ${esc(x.l.lot || '—')} · ${fmtDate(x.l.expiry)}`, `<span class="tag amb">J-${x.d}</span>`, x.p.id)),
    block('Stock bas / à commander', a.low, x => line(x.ordered ? 'pri' : x.tot ? 'amb' : 'red', x.p.name, (x.tot ? `Plus que ${x.tot} exemplaire${x.tot > 1 ? 's' : ''} (seuil ${x.min})` : 'Rupture de stock') + (x.ordered ? ' · <span>📦 en commande</span>' : ''), x.ordered ? '<span class="tag pri">📦</span>' : `<span class="tag ${x.tot ? 'amb' : 'red'}">${x.tot}</span>`, x.p.id)),
    block(`À réapprovisionner (rupture prévue sous ${reorderDays()} jours)`, a.reorder, x => line('pri', x.p.name, `<span>Stock</span> : ${x.tot} · <span>consommation</span> ${fmtRate(x.c)}`, `<span class="tag pri">≈ J-${x.c.left}</span>`, x.p.id))
  ].join('') : '<div class="empty">✅ Aucune alerte.<br>Rien de périmé et aucun stock bas.</div>';
  const nOrder = orderItems().length, nOn = S.products.filter(isOrdered).length;
  if (nOrder || nOn) $('#view').insertAdjacentHTML(a.count ? 'afterbegin' : 'beforeend', `<button class="btn block" id="shop" style="margin:4px 0 8px">🛒 <span>Liste de commande</span> (${nOrder})${nOn ? ` · 📦 ${nOn}` : ''}</button>`);
  if (Store.isCloud() && Store.session && Store.clinic) {
    $('#view').insertAdjacentHTML('beforeend', `<h2>Évolution des alertes</h2><div class="card" style="padding:10px 12px">
      <div class="seg small" id="ahRange" style="margin:0 0 8px"><button data-r="30" class="u on">30 jours</button><button data-r="90" class="u">90 jours</button></div>
      <div id="ahChart"><p class="hint"><span class="spin">⏳</span> <span>Chargement…</span></p></div></div>`);
    const load = r => safe(async () => {
      document.querySelectorAll('#ahRange button').forEach(b => b.classList.toggle('on', b.dataset.r === String(r)));
      try { await Store.sb.rpc('record_my_alerts'); } catch { }
      const { data, error } = await Store.sb.rpc('my_alert_history', { p_days: r });
      const box = $('#ahChart'); if (!box || view !== 'alerts') return;
      box.innerHTML = error || !Array.isArray(data) ? '<p class="hint">Historique indisponible</p>' : alertChart(data, r);
    });
    document.querySelectorAll('#ahRange button').forEach(b => b.onclick = () => load(+b.dataset.r));
    load(30);
  }
  document.querySelectorAll('#view .item').forEach(el => el.onclick = () => showProduct(el.dataset.id));
  $('#shop') && ($('#shop').onclick = () => showOrder());
}

/* ---------- Liste de commande par fournisseur ---------- */
// Produits en stock bas ou dont la rupture est prévue ; quantité suggérée pour couvrir N jours de consommation.
function orderItems() {
  const a = computeAlerts(), cov = coverDays();
  return [...a.low.filter(x => !x.ordered).map(x => ({ ...x, c: consumption(x.p), why: 'low' })), ...a.reorder.map(x => ({ ...x, min: x.p.min_qty ?? 1, why: 'reorder' }))].map(x => {
    const min = x.p.min_qty ?? 1;
    const target = x.c ? Math.max(Math.ceil(x.c.perDay * cov), min + 1) : Math.max(min * 2, 1);
    return { ...x, qty: Math.max(1, target - x.tot), price: priceOf(x.p) };
  });
}
const NO_SUP = 'Fournisseur non renseigné';
// Principaux fournisseurs dentaires en ligne : préremplis à la première connexion du cabinet
const DEFAULT_SUPPLIERS = [
  { name: 'Henry Schein', url: 'https://www.henryschein.fr' }, { name: 'GACD', url: 'https://www.gacd.fr' },
  { name: 'Mega Dental', url: 'https://www.megadental.fr' }, { name: 'Dentaltix', url: 'https://www.dentaltix.com/fr' },
  { name: 'Doctor Strong', url: 'https://www.doctorstrong.fr' }, { name: 'Dental Click', url: 'https://www.dentalclick.fr' }];
const supKey = n => (n || '').trim().toLowerCase();
const supRow = n => S.suppliers.find(x => supKey(x.name) === supKey(n));
// Crée une ligne fournisseur pour chaque nouveau nom (préremplis au premier passage, puis un par nouveau fournisseur)
async function syncSuppliers() {
  if (Store.isCloud() && (!Store.clinic || Store.clinic.access === 'expired')) return;
  const first = !S.suppliers.length && !Settings.get('supSeeded_' + (Store.clinic?.id || 'local'));
  const want = [...(first ? DEFAULT_SUPPLIERS : []), ...S.products.map(p => ({ name: (p.supplier || '').trim() })).filter(x => x.name)];
  for (const w of want) {
    if (supRow(w.name)) continue;
    const d = DEFAULT_SUPPLIERS.find(x => supKey(x.name) === supKey(w.name));
    try { await Store.put('suppliers', { id: uuid(), clinic_id: Store.clinic?.id || null, name: w.name, url: w.url || d?.url || null, search_url: null, email: null, updated_at: new Date().toISOString() }); } catch { }
  }
  if (first) Settings.set('supSeeded_' + (Store.clinic?.id || 'local'), 1);
}
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
// Ce qu'on cherche sur le site : référence fabricant, sinon le nom sans la description longue
const searchTerm = p => (p.reference || '').trim() || (p.name || '').split(/\s[–—-]\s/)[0].replace(/[®™]/g, '').trim();
function searchUrl(sup, p) {
  const q = searchTerm(p), r = sup ? supRow(sup) : null;
  if (r?.search_url && r.search_url.includes('{q}')) return r.search_url.replace('{q}', encodeURIComponent(q));
  const h = r?.url ? host(r.url) : '';
  return 'https://www.google.com/search?q=' + encodeURIComponent((h ? 'site:' + h + ' ' : '') + q);
}
const supplierOf = p => (p.supplier || '').trim() || NO_SUP;
const suppliers = () => { const m = new Map(); for (const n of [...S.suppliers.map(x => x.name), ...S.products.map(p => (p.supplier || '').trim())]) if (n && !m.has(supKey(n))) m.set(supKey(n), n); return [...m.values()].sort((a, b) => a.localeCompare(b, 'fr')); };
// « ULTRADENT PRODUCTS, INC. » → « Ultradent », « SEPTODONT SAS SPECIALITES SEPTODONT » → « Septodont »
const MFR_DROP = new Set(['inc', 'gmbh', 'co', 'kg', 'sas', 'sa', 'sarl', 'ag', 'aktiengesellschaft', 'company', 'products', 'specialites', 'ltd', 'llc', 'corp', 'corporation', 'limited', 'srl', 'spa', 'bv', 'nv', 'the', 'de', 'and']);
function shortMfr(m) {
  if (!m) return '';
  const w = [];
  for (const t of String(m).replace(/[.,&()®™]/g, ' ').split(/\s+/).filter(Boolean)) { const l = t.toLowerCase(); if (MFR_DROP.has(l) || w.some(x => x.toLowerCase() === l)) continue; w.push(t); }
  return w.slice(0, 2).map(t => t.length > 3 && t === t.toUpperCase() ? t[0] + t.slice(1).toLowerCase() : t).join(' ') || String(m);
}
// Réception d'une livraison : fournisseur mémorisé seulement pour la session en cours (oublié à la fermeture de l'appli)
const recvSupplier = () => { try { return sessionStorage.getItem('sd_recv') || ''; } catch { return ''; } };
const setRecvSupplier = v => { try { v ? sessionStorage.setItem('sd_recv', v) : sessionStorage.removeItem('sd_recv'); } catch { } };
// Après une entrée en stock : fournisseur de la livraison en cours, et fin du statut « en commande »
async function applyRecvSupplier(p) {
  if (Store.isCloud()) {                                       // commande peut-être passée depuis un autre appareil
    const { data } = await Store.sb.from('products').select('*').eq('id', p.id).maybeSingle();
    if (data) S.products = S.products.map(x => x.id === data.id ? data : x);
  }
  const cur = prodById(p.id) || p, upd = {};
  const sup = recvSupplier(); if (sup && view === 'scan' && scanMode === 'in' && (cur.supplier || '') !== sup) upd.supplier = sup;
  if (cur.ordered_at) { upd.ordered_at = null; upd.ordered_qty = null; }
  if (Object.keys(upd).length) await Store.put('products', { ...cur, ...upd });
}

/* ---------- Réglages : sites de commande des fournisseurs ---------- */
function supListHtml() {
  const rows = [...S.suppliers].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  if (!rows.length) return '<p class="hint">Aucun fournisseur pour le moment.</p>';
  const nb = n => S.products.filter(p => supKey(p.supplier) === supKey(n)).length;
  return rows.map(r => `<div class="supr" data-id="${r.id}" style="border-top:1px solid var(--line);padding:8px 0">
    <div class="row" style="justify-content:space-between;align-items:baseline"><b class="notr">${esc(r.name)}</b><span class="hint" style="margin:0">${nb(r.name)} <span>produit(s)</span> · <a href="#" class="supMore">⚙︎ <span>options</span></a></span></div>
    <input class="supUrl" type="url" inputmode="url" placeholder="https://… (site de commande)" value="${esc(r.url || '')}" style="margin-top:4px;padding:7px 10px;font-size:14px">
    <div class="supOpt" hidden><label style="margin-top:6px">Recherche sur le site (facultatif, {q} = référence)</label><input class="supSearch" placeholder="ex. https://www.site.fr/recherche?q={q}" value="${esc(r.search_url || '')}" style="padding:7px 10px;font-size:14px">
      <label style="margin-top:6px">E-mail de commande (facultatif)</label><input class="supMail" type="email" value="${esc(r.email || '')}" style="padding:7px 10px;font-size:14px"></div></div>`).join('');
}
function wireSupList() {
  document.querySelectorAll('#supList .supr').forEach(el => {
    const r = () => S.suppliers.find(x => x.id === el.dataset.id);
    const save = (k, v) => safe(async () => { let val = v.trim() || null; if (val && k === 'url' && !/^https?:\/\//i.test(val)) val = 'https://' + val; await Store.put('suppliers', { ...r(), [k]: val, updated_at: new Date().toISOString() }); toast('Enregistré'); });
    el.querySelector('.supUrl').onchange = e => save('url', e.target.value);
    el.querySelector('.supSearch').onchange = e => save('search_url', e.target.value);
    el.querySelector('.supMail').onchange = e => save('email', e.target.value);
    el.querySelector('.supMore').onclick = e => { e.preventDefault(); const o = el.querySelector('.supOpt'); o.hidden = !o.hidden; };
  });
}

/* ---------- Attribution des fournisseurs en masse (par fabricant) ---------- */
function showSuppliers(back) {
  let onlyMissing = S.products.some(p => !p.supplier);
  const sel = new Set();
  const draw = () => {
    const list = S.products.filter(p => !onlyMissing || !p.supplier);
    const groups = new Map(); for (const p of list) { const k = shortMfr(p.manufacturer) || tr('Fabricant inconnu'); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
    const keys = [...groups.keys()].sort((a, b) => (a === tr('Fabricant inconnu')) - (b === tr('Fabricant inconnu')) || a.localeCompare(b, 'fr'));
    openSheet(`<h3>🏷️ Attribuer les fournisseurs</h3>
      <p class="hint">Cochez des produits (ou un fabricant entier), puis choisissez le fournisseur chez qui vous les commandez.</p>
      <label class="row" style="gap:8px;margin:6px 0 10px;font-weight:400"><input type="checkbox" id="fOnly" ${onlyMissing ? 'checked' : ''} style="width:20px;height:20px;padding:0;margin:0;accent-color:var(--pri)"> <span>Seulement les produits sans fournisseur</span></label>
      ${keys.length ? keys.map((k, gi) => `<div class="card list" style="padding:6px 12px">
        <label class="row" style="gap:8px;margin:4px 0;font-weight:700"><input type="checkbox" class="fg" data-g="${gi}" style="width:20px;height:20px;padding:0;margin:0;accent-color:var(--pri)"> <span class="notr">${esc(k)}</span> <span class="hint" style="font-weight:400">(${groups.get(k).length})</span></label>
        ${groups.get(k).map(p => `<label class="item" style="gap:8px;padding:8px 2px"><input type="checkbox" class="fp" data-id="${p.id}" data-g="${gi}" ${sel.has(p.id) ? 'checked' : ''} style="width:20px;height:20px;padding:0;margin:0;flex:none;accent-color:var(--pri)">
          <div class="grow"><div class="t" style="font-weight:500">${esc(p.name)}</div>${p.supplier ? `<div class="s">🏷️ <span class="notr">${esc(p.supplier)}</span></div>` : ''}</div></label>`).join('')}</div>`).join('')
        : '<div class="empty">✅ Tous les produits ont un fournisseur.</div>'}
      <div class="card" style="position:sticky;bottom:0;margin-bottom:0;box-shadow:0 -4px 12px rgba(0,0,0,.08)">
        <label style="margin-top:0">Fournisseur</label><input id="fSup" list="fSupList" placeholder="ex. Henry Schein, Dentaltix…"><datalist id="fSupList">${suppliers().map(x => `<option value="${esc(x)}">`).join('')}</datalist>
        <div class="row" style="margin-top:8px"><button class="btn ghost" style="flex:1" id="fClose">Fermer</button><button class="btn" style="flex:1" id="fGo" disabled>Attribuer</button></div></div>`);
    const upd = () => {
      const b = $('#fGo'); b.disabled = !sel.size || !$('#fSup').value.trim();
      b.textContent = sel.size ? (LANG === 'en' ? `Assign (${sel.size})` : `Attribuer (${sel.size})`) : tr('Attribuer');
      document.querySelectorAll('#sheet .fg').forEach(g => { const ps = [...document.querySelectorAll(`#sheet .fp[data-g="${g.dataset.g}"]`)]; g.checked = ps.length && ps.every(x => x.checked); g.indeterminate = !g.checked && ps.some(x => x.checked); });
    };
    document.querySelectorAll('#sheet .fp').forEach(c => c.onchange = () => { c.checked ? sel.add(c.dataset.id) : sel.delete(c.dataset.id); upd(); });
    document.querySelectorAll('#sheet .fg').forEach(g => g.onchange = () => { document.querySelectorAll(`#sheet .fp[data-g="${g.dataset.g}"]`).forEach(c => { c.checked = g.checked; g.checked ? sel.add(c.dataset.id) : sel.delete(c.dataset.id); }); upd(); });
    $('#fOnly').onchange = e => { onlyMissing = e.target.checked; draw(); };
    $('#fSup').oninput = upd;
    $('#fClose').onclick = () => { closeSheet(); if (back) back(); else render(); };
    $('#fGo').onclick = () => safe(async () => {
      const sup = $('#fSup').value.trim(); if (!sup || !sel.size) return;
      const ids = [...sel]; for (const id of ids) { const p = prodById(id); if (p) await Store.put('products', { ...p, supplier: sup }); }
      sel.clear(); toast(LANG === 'en' ? `${ids.length} product(s) assigned to ${sup}` : `${ids.length} produit(s) attribué(s) à ${sup}`, 3000); draw();
    });
    upd();
  };
  draw();
}

function showOrder() {
  const items = orderItems(), ordered = S.products.filter(isOrdered).sort((a, b) => (b.ordered_at || '').localeCompare(a.ordered_at || ''));
  if (!items.length && !ordered.length) return toast('Rien à commander pour le moment');
  const st = new Map(items.map(x => [x.p.id, { on: true, qty: x.qty }]));
  const groups = new Map(); for (const x of items) { const k = supplierOf(x.p); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
  const keys = [...groups.keys()].sort((a, b) => (a === NO_SUP) - (b === NO_SUP) || a.localeCompare(b, 'fr'));
  const sumOf = arr => { let v = 0, miss = 0; for (const x of arr) { const s = st.get(x.p.id); if (!s.on || !s.qty) continue; if (x.price == null) miss++; else v += x.price * s.qty; } return { v, miss }; };
  const amount = ({ v, miss }) => !v && miss ? `<span class="hint">${miss} <span>sans prix</span></span>` : `${eur(v)}${miss ? ` <span class="hint">+ ${miss} <span>sans prix</span></span>` : ''}`;
  const small = 'padding:7px 10px;font-size:13px';
  openSheet(`<h3>🛒 Liste de commande</h3>
    ${items.length ? `<p class="hint"><span>Produits en stock bas ou dont la rupture est prévue sous</span> ${reorderDays()} <span>jours. Quantités suggérées pour couvrir</span> ${coverDays()} <span>jours de consommation (moyenne des 90 derniers jours) ; modifiables.</span></p>` : '<p class="hint">Rien d\'autre à commander pour le moment.</p>'}
    ${keys.map((k, gi) => { const r = k !== NO_SUP ? supRow(k) : null; return `<div class="card list" style="padding:8px 12px" data-g="${gi}">
      <div class="row" style="justify-content:space-between;align-items:baseline"><b class="${k === NO_SUP ? '' : 'notr'}">${esc(k === NO_SUP ? tr(k) : k)}</b><span class="og" data-g="${gi}"></span></div>
      ${groups.get(k).map(x => `<div class="item" style="gap:8px" data-id="${x.p.id}"><input type="checkbox" class="oc" checked style="width:20px;height:20px;padding:0;margin:0;flex:none;accent-color:var(--pri)">
        <div class="grow" style="min-width:0"><div class="t">${esc(x.p.name)}</div><div class="s"><span class="tag ${x.why === 'low' ? (x.tot ? 'amb' : 'red') : 'pri'}">${x.why === 'low' ? (x.tot ? tr('stock bas') : tr('rupture')) : '≈ J-' + x.c.left}</span> <span>stock</span> ${x.tot}${x.c ? ' · ' + fmtRate(x.c) : ''}${x.price != null ? ' · ' + eur(x.price) : ''}${x.p.reference ? ' · <span>réf.</span> <span class="notr">' + esc(x.p.reference) + '</span>' : ''}${k === NO_SUP && x.p.manufacturer ? ' · <span class="notr">' + esc(shortMfr(x.p.manufacturer)) + '</span>' : ''}</div></div>
        <button class="btn ghost osr" title="Chercher sur le site" style="padding:6px 8px;flex:none">🔎</button>
        <input class="oq" type="number" min="0" inputmode="numeric" value="${x.qty}" style="width:58px;padding:8px;text-align:right;flex:none"></div>`).join('')}
      <div class="row" style="gap:6px;margin-top:8px">
        ${k !== NO_SUP ? `<button class="btn" style="flex:1.4;${small}" data-site="${gi}">🌐 <span>${r?.url ? 'Ouvrir le site' : 'Ajouter le site'}</span></button>` : ''}
        <button class="btn ghost" style="flex:1;${small}" data-copy="${gi}">📋 <span>Copier</span></button>
        <button class="btn ghost" style="flex:1.2;${small}" data-done="${gi}">✅ <span>Commandé</span></button></div>
      <div style="text-align:right;margin-top:4px"><a href="#" class="hint" style="font-size:12px" data-mail="${gi}">✉️ <span>par e-mail</span></a></div></div>`; }).join('')}
    ${items.length ? `<div class="card valcard"><div class="grow"><div class="hint" style="margin:0">Montant estimatif</div><div class="val" id="oTot"></div></div></div>
    <p class="hint">🌐 ouvre le site du fournisseur et copie la liste. 🔎 cherche le produit sur ce site (sa référence est copiée). ✅ passe les produits cochés « en commande » jusqu'à leur réception.</p>` : ''}
    ${ordered.length ? `<h4 style="margin:14px 0 6px">📦 En commande (${ordered.length})</h4><div class="card list" style="padding:4px 12px">${ordered.map(p => `<div class="item" style="gap:8px"><div class="grow"><div class="t">${esc(p.name)}</div><div class="s">${p.ordered_qty ? p.ordered_qty + ' · ' : ''}<span class="notr">${esc(p.supplier || '')}</span>${p.supplier ? ' · ' : ''}<span>le</span> ${fmtDate(p.ordered_at.slice(0, 10))}</div></div><button class="btn ghost oun" data-id="${p.id}" style="${small}">↩︎ <span>Annuler</span></button></div>`).join('')}</div>
      <p class="hint">Ils sortent de cette liste dès que la livraison est scannée en entrée.</p>` : ''}
    <button class="btn ghost block" id="oSup" style="margin-top:4px">🏷️ Attribuer les fournisseurs</button>
    <div class="row" style="margin-top:10px"><button class="btn ghost" style="flex:1" id="oClose">Fermer</button>${items.length ? '<button class="btn" style="flex:1" id="oCsv">Export CSV</button>' : ''}</div>`);
  const refresh = () => {
    keys.forEach((k, gi) => { const el = document.querySelector(`#sheet .og[data-g="${gi}"]`); if (el) el.innerHTML = amount(sumOf(groups.get(k))); });
    $('#oTot') && ($('#oTot').innerHTML = amount(sumOf(items)));
  };
  const copy = async (t, msg) => { try { await navigator.clipboard.writeText(t); if (msg) toast(msg, 3500); return true; } catch { return false; } };
  document.querySelectorAll('#sheet .item[data-id]').forEach(row => {
    const s = st.get(row.dataset.id), x = items.find(i => i.p.id === row.dataset.id);
    row.querySelector('.oc').onchange = e => { s.on = e.target.checked; row.style.opacity = s.on ? 1 : .45; refresh(); };
    row.querySelector('.oq').oninput = e => { s.qty = Math.max(0, Math.floor(+e.target.value || 0)); refresh(); };
    row.querySelector('.grow').onclick = () => showProduct(row.dataset.id, showOrder);
    row.querySelector('.osr').onclick = () => { const q = searchTerm(x.p); copy(q, (LANG === 'en' ? 'Copied: ' : 'Copié : ') + q); window.open(searchUrl(x.p.supplier, x.p), '_blank', 'noopener'); };
  });
  const sel = k => groups.get(k).filter(x => st.get(x.p.id).on && st.get(x.p.id).qty);
  const textOf = k => sel(k).map(x => `- ${st.get(x.p.id).qty} × ${x.p.name}${x.p.reference ? ' — réf. ' + x.p.reference : ''}${x.p.code ? ' (' + x.p.code + ')' : ''}`).join('\n');
  keys.forEach((k, gi) => {
    const $g = a => document.querySelector(`#sheet [data-${a}="${gi}"]`);
    $g('copy').onclick = async () => {
      const t = textOf(k); if (!t) return toast('Aucun produit sélectionné');
      const full = tr('Commande') + (k !== NO_SUP ? ' — ' + k : '') + '\n' + t;
      if (!await copy(full, tr('Liste copiée'))) prompt(tr('Copiez la liste :'), full);
    };
    $g('site') && ($g('site').onclick = () => safe(async () => {
      let r = supRow(k);
      if (!r?.url) {
        let u = (prompt(tr('Adresse du site de commande de') + ' ' + k + ' :', 'https://') || '').trim();
        if (!u || u === 'https://') return;
        if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
        r = { ...(r || { id: uuid(), clinic_id: Store.clinic?.id || null, name: k, search_url: null, email: null }), url: u, updated_at: new Date().toISOString() };
        await Store.put('suppliers', r);
        $g('site').innerHTML = '🌐 <span>' + tr('Ouvrir le site') + '</span>';
      }
      const t = textOf(k); if (t) await copy(tr('Commande') + ' — ' + k + '\n' + t, tr('Liste copiée : connectez-vous puis utilisez 🔎 ou la commande rapide du site'));
      window.open(r.url, '_blank', 'noopener');
    }));
    $g('done').onclick = once($g('done'), async () => {
      const xs = sel(k); if (!xs.length) return toast('Aucun produit sélectionné');
      const now = new Date().toISOString();
      for (const x of xs) await Store.put('products', { ...prodById(x.p.id), ordered_at: now, ordered_qty: st.get(x.p.id).qty });
      toast(LANG === 'en' ? `${xs.length} product(s) marked as ordered` : `${xs.length} produit(s) marqué(s) « en commande »`, 3000); updateBadge(); showOrder();
    });
    $g('mail').onclick = e => {
      e.preventDefault();
      const t = textOf(k); if (!t) return toast('Aucun produit sélectionné');
      let r = k !== NO_SUP ? supRow(k) : null, to = r?.email || '';
      if (k !== NO_SUP && !to) { to = (prompt(tr('Adresse e-mail de commande de') + ' ' + k + ' ' + tr('(facultatif, mémorisée)'), '') || '').trim(); if (to) safe(() => Store.put('suppliers', { ...(r || { id: uuid(), clinic_id: Store.clinic?.id || null, name: k, url: null, search_url: null }), email: to, updated_at: new Date().toISOString() })); }
      const cab = Store.clinic?.name || 'StockDent';
      const body = (LANG === 'en' ? 'Hello,\n\nPlease find our order below:\n\n' : 'Bonjour,\n\nVoici notre commande :\n\n') + t + (LANG === 'en' ? '\n\nCould you confirm prices and delivery time?\n\nKind regards,\n' : '\n\nMerci de nous confirmer les prix et le délai de livraison.\n\nCordialement,\n') + cab;
      location.href = `mailto:${encodeURIComponent(to || '')}?subject=${encodeURIComponent((LANG === 'en' ? 'Order — ' : 'Commande — ') + cab)}&body=${encodeURIComponent(body)}`;
    };
  });
  document.querySelectorAll('#sheet .oun').forEach(b => b.onclick = () => safe(async () => {
    const p = prodById(b.dataset.id); if (p) await Store.put('products', { ...p, ordered_at: null, ordered_qty: null });
    updateBadge(); showOrder();
  }));
  $('#oClose').onclick = () => { closeSheet(); render(); };
  $('#oSup').onclick = () => showSuppliers(showOrder);
  $('#oCsv') && ($('#oCsv').onclick = () => {
    const num = v => v == null ? '' : String(Math.round(v * 100) / 100).replace('.', LANG === 'en' ? '.' : ',');
    const rows = [LANG === 'en' ? ['Supplier', 'Product', 'Reference', 'Code', 'Stock', 'Quantity', 'Unit price (€)', 'Amount (€)'] : ['Fournisseur', 'Produit', 'Référence', 'Code', 'Stock', 'Quantité', 'Prix unitaire (€)', 'Montant (€)']];
    for (const k of keys) for (const x of groups.get(k)) { const s = st.get(x.p.id); if (!s.on || !s.qty) continue; rows.push([tr(k), x.p.name, x.p.reference || '', x.p.code || '', x.tot, s.qty, num(x.price), x.price == null ? '' : num(x.price * s.qty)]); }
    download('commande-' + todayISO() + '.csv', '﻿' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n'), 'text/csv');
  });
  refresh();
}

/* ---------- Graphique d'évolution des alertes (un point par jour, enregistré côté serveur) ---------- */
function alertChart(h, days) {
  const S3 = [['expired', 'Périmés', 'var(--red)'], ['soon', 'Bientôt périmés', 'var(--amb)'], ['low', 'Stock bas', 'var(--pri)']];
  const W = 340, H = 140, top = 12, bot = 20, left = 22, right = 8;
  const end = new Date(todayISO() + 'T12:00:00'), start = new Date(end - (days - 1) * 864e5);
  const x = d => left + (W - left - right) * ((new Date(d + 'T12:00:00') - start) / ((days - 1) * 864e5));
  const max = Math.max(1, ...h.flatMap(r => S3.map(k => r[k[0]])));
  const y = v => top + (H - top - bot) * (1 - v / max);
  const step = max <= 4 ? 1 : Math.ceil(max / 4);
  let grid = ''; for (let v = 0; v <= max; v += step) grid += `<line x1="${left}" x2="${W - right}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="${v ? .5 : 1}"/><text x="${left - 4}" y="${y(v) + 3}" font-size="9" text-anchor="end" fill="var(--mute)">${v}</text>`;
  const lines = S3.map(([k, , col]) => {
    const pts = h.map(r => `${x(r.d).toFixed(1)},${y(r[k]).toFixed(1)}`);
    return (h.length > 1 ? `<polyline points="${pts.join(' ')}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round"/>` : '') +
      h.map(r => `<circle cx="${x(r.d).toFixed(1)}" cy="${y(r[k]).toFixed(1)}" r="${h.length > 20 ? 1.6 : 2.6}" fill="${col}"><title>${fmtDate(r.d)} : ${r[k]}</title></circle>`).join('');
  }).join('');
  const lab = d => d.toLocaleDateString(LOC(), { day: 'numeric', month: 'short' });
  const xl = `<text x="${left}" y="${H - 5}" font-size="9" fill="var(--mute)">${lab(start)}</text><text x="${W - right}" y="${H - 5}" font-size="9" text-anchor="end" fill="var(--mute)">${lab(end)}</text>`;
  const last = h[h.length - 1] || {}, ref = h.find(r => r.d >= new Date(end - 7 * 864e5).toISOString().slice(0, 10)) || h[0] || {};
  const trend = k => { const dv = (last[k] ?? 0) - (ref[k] ?? 0); return h.length < 2 || !dv ? '' : dv > 0 ? ` <span style="color:var(--red)">▲${dv}</span>` : ` <span style="color:var(--pri)">▼${-dv}</span>`; };
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Évolution des alertes">${grid}${lines}${xl}</svg>
    <div class="row" style="gap:12px;font-size:13px;margin-top:4px;flex-wrap:wrap">${S3.map(([k, n, col]) => `<span><span class="dot" style="display:inline-block;background:${col}"></span> <span>${n}</span> : <b>${last[k] ?? 0}</b>${trend(k)}</span>`).join('')}</div>
    <p class="hint" style="margin:6px 0 0">${h.length < 2 ? 'L\'historique se remplit jour après jour : un point est enregistré chaque soir pour le cabinet.' : 'Flèches : évolution sur 7 jours. Un point est enregistré chaque soir pour le cabinet.'}</p>`;
}

/* ---------- Aide intégrée (bouton « ? ») ---------- */
function showHelp(back) {
  const H = (window.StockHelp || {})[LANG === 'en' ? 'en' : 'fr']; if (!H) return toast('Aide indisponible');
  openSheet(`<div class="notr help"><h3>${H.title}</h3><p class="hint">${H.intro}</p>
    ${H.sections.map(([t, items], i) => `<details${i === 0 ? ' open' : ''}><summary>${t}</summary><ul>${items.map(x => `<li>${x}</li>`).join('')}</ul></details>`).join('')}
    <p class="hint" style="margin-top:14px">${H.contact} <a href="mailto:${SUPPORT_EMAIL}?subject=StockDent%20v${APP_VERSION}">${esc(SUPPORT_EMAIL)}</a></p>
    <p class="hint"><a href="legal.html" target="_blank">${H.legal}</a> · v${APP_VERSION}</p>
    <button class="btn block" id="hClose" style="margin-top:8px">${H.close}</button></div>`);
  $('#hClose').onclick = () => {
    closeSheet(); if (back) return back();
    // Écrans obligatoires (connexion, choix du cabinet, essai terminé) : on y revient après l'aide
    if (Store.isCloud() && !Store.session) showLogin();
    else if (Store.isCloud() && !Store.clinic) showClinicSetup();
    else if (Store.isCloud() && Store.clinic.access === 'expired') showExpired();
  };
}

/* ---------- Historique ---------- */
function renderHistory() {
  const m = S.movements.slice(0, 300);
  $('#view').innerHTML = m.length ? `<div class="card list" style="padding:2px 12px">${m.map(x => {
    const d = new Date(x.at);
    return `<div class="item"><span class="tag ${x.type === 'in' ? 'ok' : 'red'}">${x.type === 'in' ? '+' : '−'}${x.qty}</span><div class="grow"><div class="t">${esc(x.product_name)}</div>
      <div class="s">${d.toLocaleDateString(LOC())} ${d.toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' })}${x.user_name ? ' · ' + esc(x.user_name) : ''}${x.lot ? ' · lot ' + esc(x.lot) : ''}</div></div></div>`;
  }).join('')}</div>` : '<div class="empty">Aucun mouvement pour l\'instant.</div>';
}

/* ---------- Réglages ---------- */
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
function renderSettings() {
  const cloud = Store.isCloud();
  $('#view').innerHTML = `
  <div class="card"><b>Utilisateur</b>
    <label>Langue / Language</label><select id="sLang"><option value="fr" ${LANG === 'fr' ? 'selected' : ''}>Français</option><option value="en" ${LANG === 'en' ? 'selected' : ''}>English</option></select>
    <label>Votre prénom (affiché dans l'historique)</label><input id="sUser" value="${esc(Settings.get('user', ''))}">
    <label>Alerter combien de jours avant la péremption</label><input id="sDays" type="number" min="0" value="${warnDays()}">
    <div class="row"><div style="flex:1"><label>Prévenir si le stock couvre moins de (jours)</label><input id="sReo" type="number" min="0" value="${reorderDays()}"></div>
      <div style="flex:1"><label>Commander pour couvrir (jours)</label><input id="sCov" type="number" min="7" value="${coverDays()}"></div></div>
    <p class="hint" style="margin-top:4px">Selon la consommation moyenne des 90 derniers jours (0 = désactivé).</p>
    <label><input type="checkbox" id="sAuto" style="width:auto" ${Settings.get('autoCam', true) ? 'checked' : ''}> Rallumer la caméra automatiquement</label>
  </div>
  ${cloud && Store.clinic ? `<div class="card"><b>Cabinet : ${esc(Store.clinic.name)}</b>
    <p class="hint"><span class="tag ${Store.clinic.access === 'expired' ? 'red' : Store.clinic.access === 'trial' ? 'amb' : 'ok'}">${esc(accessLabel(Store.clinic))}</span><br>${Store.clinic.role === 'admin' ? 'Vous êtes administrateur' : 'Membre'} · ${Store.clinic.members} utilisateur(s). Pour ajouter quelqu'un : il crée son compte dans l'appli, choisit « Rejoindre un cabinet » et saisit le nom du cabinet et son code.</p>
    <button class="btn ghost block" id="cTeam">${Store.clinic.role === 'admin' ? 'Gérer l\'équipe' : 'Voir l\'équipe'}</button>
    ${Store.clinic.role === 'admin' ? `<label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="cListed" style="width:auto" ${Store.clinic.listed ? 'checked' : ''}> Afficher le cabinet dans la liste des cabinets StockDent</label>` : ''}
    ${Store.clinic.role === 'admin' ? `<label>Nom du cabinet</label><div class="row"><input id="cName" value="${esc(Store.clinic.name)}" maxlength="80"><button class="btn" id="cNameGo">Renommer</button></div>` : ''}
    ${Store.clinic.role === 'admin' ? `<label>Nouveau code du cabinet (6 chiffres)</label><div class="row"><input id="cCode" inputmode="numeric" maxlength="6" placeholder="••••••"><button class="btn" id="cCodeGo">Changer</button></div>` : ''}
  </div>` : ''}
  <div class="card"><b>Compte et partage</b>
    <p class="hint">${cloud ? (Store.session ? 'Connecté : ' + esc(Store.session.user.email) : 'Connexion requise.') : 'Mode local : les données restent sur ce téléphone, sans partage.'}</p>
    <div class="row" style="margin-top:6px">
    ${cloud && Store.session ? '<button class="btn ghost" style="flex:1" id="sOut">Déconnexion</button>' : ''}
    ${cloud ? '<button class="btn danger" style="flex:1" id="sOff">Utiliser en local</button>' : '<button class="btn" style="flex:1" id="sOn">Activer le partage (compte + cabinet)</button>'}</div>
    <details style="margin-top:10px"><summary class="hint">Serveur personnalisé (avancé)</summary>
      <p class="hint">Laisser vide pour utiliser le serveur StockDent.</p>
      <label>URL du projet</label><input id="sUrl" value="${esc(Settings.get('sbUrl', ''))}" placeholder="${esc(DEFAULT_SB.url)}">
      <label>Clé publique (anon / publishable)</label><input id="sKey" value="${esc(Settings.get('sbKey', ''))}">
      <button class="btn ghost block" style="margin-top:8px" id="sSave">Enregistrer</button>
    </details>
    ${!cloud && S.products.length ? '<p class="hint">Après connexion, utilisez « Envoyer les données locales » pour transférer ce stock dans la base partagée.</p>' : ''}
    ${cloud && Store.session && localStorage.getItem('sd_data') ? '<button class="btn ghost block" style="margin-top:8px" id="sPush">Envoyer les données locales vers Supabase</button>' : ''}
  </div>
  ${cloud && Store.session ? `<div class="card"><b>Mon compte</b><p class="hint">${esc(Store.session.user.email)}</p>
    ${Store.clinic ? '<button class="btn ghost block" id="cLeave">Quitter le cabinet</button>' : ''}
    <button class="btn danger block" style="margin-top:8px" id="cDel">Supprimer mon compte</button></div>` : ''}
  <div class="card"><b>Aide et informations</b>
    <div class="list" style="margin-top:6px">
      <div class="item" id="sHelp" style="cursor:pointer"><span style="font-size:20px">❓</span><div class="grow"><div class="t">Mode d'emploi</div><div class="s">Comment fonctionne StockDent</div></div><span>›</span></div>
      <a class="item" href="mailto:${SUPPORT_EMAIL}?subject=StockDent%20v${APP_VERSION}" style="text-decoration:none;color:inherit"><span style="font-size:20px">✉️</span><div class="grow"><div class="t">Nous contacter</div><div class="s">${esc(SUPPORT_EMAIL)}</div></div><span>›</span></a>
      <a class="item" href="legal.html" target="_blank" style="text-decoration:none;color:inherit"><span style="font-size:20px">📄</span><div class="grow"><div class="t">Mentions légales</div><div class="s">Confidentialité et conditions d'utilisation</div></div><span>›</span></a>
    </div></div>
  <div class="card"><b>Notifications</b>
    <p class="hint">Un résumé des alertes s'affiche une fois par jour à l'ouverture de l'appli.</p>
    <button class="btn ghost block" id="sNotif">${'Notification' in window && Notification.permission === 'granted' ? 'Notifications activées ✓' : 'Activer les notifications'}</button>
  </div>
  ${cloud && Store.session ? `<div class="card"><div class="row" style="justify-content:space-between"><b>Bases de données produits</b><button class="btn ghost" style="padding:6px 10px" id="dbCheck">Vérifier</button></div>
    <p class="hint" style="margin:4px 0 0">Bases publiques interrogées pour trouver le nom d'un produit scanné.</p>
    <div class="list"><div class="item"><span class="dot"></span><div class="grow"><div class="t">Base commune</div><div class="s">Noms partagés par les cabinets et noms officiels mémorisés</div></div><span class="tag ok" id="sharedCount">…</span></div></div>
    <div class="list" id="dbStatus"><div class="hint" style="padding:8px 0">Vérification…</div></div></div>` : ''}
  <div class="card"><b>Fournisseurs</b>
    <p class="hint"><span>Adresse du site de commande de chaque fournisseur, utilisée par la liste de commande (🌐). Un nouveau fournisseur ajoute une ligne ici.</span></p>
    <div id="supList">${supListHtml()}</div>
    <div class="row" style="gap:6px;margin-top:8px"><input id="supNew" placeholder="Nouveau fournisseur" style="flex:1;min-width:0"><button class="btn ghost" id="supAdd" style="padding:8px 12px">＋</button></div>
    <p class="hint">${S.products.filter(p => !p.supplier).length} <span>produit(s) sans fournisseur.</span></p>
    <button class="btn ghost block" id="sSup">🏷️ Attribuer les fournisseurs</button></div>
  <div class="card"><b>Catalogue produits</b>
    <p class="hint">${catalogSize()} référence(s). Les noms trouvés automatiquement y sont mémorisés. Importez une liste fournisseur (Excel, CSV ou PDF avec des codes-barres et des désignations) pour que les produits soient reconnus dès le premier scan.</p>
    <label>Importer un fichier (.xlsx, .xls, .csv, .pdf)</label><input type="file" id="sCat" accept=".xlsx,.xls,.csv,.txt,.pdf,application/pdf">
    ${catalogSize() ? '<button class="btn danger block" style="margin-top:10px" id="sCatClear">Vider le catalogue</button>' : ''}
  </div>
  <div class="card"><b>Données</b>
    <div class="row" style="margin-top:8px"><button class="btn ghost" style="flex:1" id="sCsv">Export Excel (CSV)</button><button class="btn ghost" style="flex:1" id="sJson">Sauvegarde</button></div>
    ${!cloud ? '<label>Restaurer une sauvegarde</label><input type="file" id="sImp" accept=".json">' : ''}
  </div>
  <div class="card"><b>Tester un code</b><label>Collez un code pour voir comment il est décodé</label><input id="sTest"><pre class="code" id="sTestOut"></pre></div>
  <p class="hint" style="text-align:center">StockDent v${APP_VERSION}</p>`;
  $('#sLang').onchange = e => setLang(e.target.value);
  $('#sUser').onchange = e => { const v = e.target.value.trim(); Settings.set('user', v); if (Store.clinic) safe(() => Store.sb.rpc('set_display_name', { p_name: v })); };
  $('#cListed') && ($('#cListed').onchange = () => safe(async () => {
    const v = $('#cListed').checked;
    const { data, error } = await Store.sb.rpc('set_clinic_listed', { p_listed: v }); if (error) throw error;
    if (data?.error) return toast(data.error); Store.clinic.listed = v; toast(v ? 'Cabinet visible dans la liste' : 'Cabinet retiré de la liste');
  }));
  $('#cNameGo') && ($('#cNameGo').onclick = () => safe(async () => {
    const name = $('#cName').value.trim(); if (name === Store.clinic.name) return toast('Nom inchangé');
    if (!confirm('Renommer le cabinet en « ' + name + ' » ?\nLes membres devront utiliser ce nouveau nom pour inviter quelqu\'un.')) return;
    const { data, error } = await Store.sb.rpc('rename_clinic', { p_name: name }); if (error) throw error;
    if (data?.error) return toast(data.error, 4000);
    Store.clinic.name = data.name; toast('Cabinet renommé'); render();
  }));
  $('#cCodeGo') && ($('#cCodeGo').onclick = () => safe(async () => {
    const code = $('#cCode').value.trim(); if (!/^\d{6}$/.test(code)) return toast('Le code doit comporter 6 chiffres');
    const { data, error } = await Store.sb.rpc('change_clinic_code', { p_code: code }); if (error) throw error;
    if (data?.error) return toast(data.error); $('#cCode').value = ''; toast('Code du cabinet modifié');
  }));
  $('#sDays').onchange = e => { Settings.set('warnDays', Math.max(0, +e.target.value || 0)); updateBadge(); };
  $('#sSup').onclick = () => showSuppliers();
  wireSupList();
  $('#supAdd').onclick = () => safe(async () => {
    const n = $('#supNew').value.trim(); if (!n) return; if (supRow(n)) return toast('Ce fournisseur existe déjà');
    const d = DEFAULT_SUPPLIERS.find(x => supKey(x.name) === supKey(n));
    await Store.put('suppliers', { id: uuid(), clinic_id: Store.clinic?.id || null, name: n, url: d?.url || null, search_url: null, email: null, updated_at: new Date().toISOString() });
    $('#supNew').value = ''; $('#supList').innerHTML = supListHtml(); wireSupList();
  });
  $('#sReo').onchange = e => { Settings.set('reorderDays', Math.max(0, +e.target.value || 0)); updateBadge(); };
  $('#sCov').onchange = e => { Settings.set('coverDays', Math.max(7, +e.target.value || 60)); };
  $('#sAuto').onchange = e => Settings.set('autoCam', e.target.checked);
  $('#sHelp') && ($('#sHelp').onclick = () => showHelp());
  $('#sSave').onclick = () => { Settings.set('sbUrl', $('#sUrl').value.trim()); Settings.set('sbKey', $('#sKey').value.trim()); Settings.set('localOnly', false); location.reload(); };
  $('#cTeam') && ($('#cTeam').onclick = () => safe(showTeam));
  $('#cLeave') && ($('#cLeave').onclick = () => safe(async () => {
    const last = Store.clinic.members <= 1;
    if (!confirm(last ? 'Vous êtes le dernier membre : quitter supprimera le cabinet et TOUT son stock. Continuer ?' : 'Quitter le cabinet « ' + Store.clinic.name + ' » ?')) return;
    const { data, error } = await Store.sb.rpc('leave_clinic'); if (error) throw error;
    if (data?.error) return toast(data.error, 4500);
    toast('Vous avez quitté le cabinet'); await enterCloud();
  }));
  $('#cDel') && ($('#cDel').onclick = () => safe(showDeleteAccount));
  $('#sOn') && ($('#sOn').onclick = () => { Settings.set('localOnly', false); location.reload(); });
  $('#sOut') && ($('#sOut').onclick = async () => { setRecvSupplier(''); await Store.sb.auth.signOut(); location.reload(); });
  $('#sOff') && ($('#sOff').onclick = () => { if (confirm('Utiliser l\'appli en local sur ce téléphone (sans partage) ?')) { Settings.set('localOnly', true); location.reload(); } });
  $('#sPush') && ($('#sPush').onclick = () => safe(async () => {
    const d = JSON.parse(localStorage.getItem('sd_data') || '{}');
    if (!confirm(`Envoyer ${d.products?.length || 0} produits et ${d.lots?.length || 0} lots vers la base partagée ?`)) return;
    for (const t of ['products', 'lots', 'movements']) if (d[t]?.length) { const { error } = await Store.sb.from(t).upsert(d[t]); if (error) throw error; }
    localStorage.removeItem('sd_data'); await Store.load(); render(); toast('Données envoyées');
  }));
  $('#sNotif').onclick = async () => { if (!('Notification' in window)) return toast('Notifications non prises en charge sur ce navigateur'); const r = await Notification.requestPermission(); renderSettings(); if (r === 'granted') { Settings.set('lastNotif', ''); dailyNotify(); } };
  $('#sCsv').onclick = exportStockCsv;

  $('#sJson').onclick = () => download('stockdent-sauvegarde-' + todayISO() + '.json', JSON.stringify({ products: S.products, lots: S.lots, movements: S.movements }), 'application/json');
  $('#sImp') && ($('#sImp').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); if (!Array.isArray(d.products)) throw 0; if (!confirm('Remplacer le stock actuel par cette sauvegarde ?')) return; Object.assign(S, { products: d.products, lots: d.lots || [], movements: d.movements || [] }); Store.saveLocal(); toast('Sauvegarde restaurée'); render(); } catch { toast('Fichier invalide'); } });
  if ($('#dbStatus')) { $('#dbCheck').onclick = () => { checkSources(true); loadSharedCount(); }; checkSources(false); loadSharedCount(); }
  $('#sCat').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) safe(() => importCatalog(f)); };
  $('#sCatClear') && ($('#sCatClear').onclick = () => safe(async () => { if (!confirm('Vider tout le catalogue ? (le stock n\'est pas touché)')) return; await Store.clear('catalog'); Store.catalogCount = 0; renderSettings(); toast('Catalogue vidé'); }));
  $('#sTest').oninput = e => { $('#sTestOut').textContent = e.target.value ? JSON.stringify(StockParser.parseCode(e.target.value), null, 1) : ''; };
}

/* ---------- Disponibilité des bases EUDAMED et FDA ---------- */
let srcCache = null;
async function fetchSourceStatus() {
  const { data, error } = await Store.sb.functions.invoke('lookup-udi?status=1', { body: {} });
  if (error || !data?.sources) throw error || new Error('réponse vide');
  srcCache = { t: Date.now(), st: data };
  return data;
}
// Alerte pour l'administrateur de la plateforme : une fois par jour et à chaque changement d'état
async function watchSources() {
  if (!Store.isCloud() || !Store.isAdmin) return;
  let st; try { st = await fetchSourceStatus(); } catch { return; }
  // L'API publique EUDAMED n'est pas signalée tant que BEUDAMED (même base, via relais) répond
  const beuOk = st.sources.some(x => /BEUDAMED/.test(x.name) && x.ok);
  const down = st.sources.filter(x => !x.ok && !(beuOk && x.name === 'EUDAMED')).map(x => x.name);
  const sig = down.join(',') || 'ok', prev = Settings.get('srcAlert', {});
  const changed = prev.sig !== sig, newDay = prev.day !== todayISO();
  if (!down.length) { if (changed && prev.sig && prev.sig !== 'ok') toast('Bases produits : tout est rétabli ✓', 4000); Settings.set('srcAlert', { sig, day: todayISO() }); return; }
  if (!changed && !newDay) return;
  Settings.set('srcAlert', { sig, day: todayISO() });
  const msg = (down.length > 1 ? 'Les bases ' + down.join(' et ') + ' ne répondent pas' : 'La base ' + down[0] + ' ne répond pas') + (down.length < st.sources.length ? ' : le relais est assuré par l\'autre base.' : ' : les noms ne seront pas trouvés automatiquement.');
  toast('⚠️ ' + msg, 6000);
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      const reg = await navigator.serviceWorker?.ready;
      if (reg) reg.showNotification(tr('StockDent — bases produits'), { body: tr(msg), icon: 'icons/icon-192.png', tag: 'sources' });
    }
  } catch { }
}
async function loadSharedCount() {
  try {
    const { data, error } = await Store.sb.rpc('shared_count');
    const el = $('#sharedCount'); if (!el) return;
    el.textContent = error || data == null ? '—' : data.toLocaleString(LOC()) + ' ' + (data > 1 ? 'produits' : 'produit');
  } catch { }
}
async function checkSources(force) {
  const box = $('#dbStatus'); if (!box) return;
  const show = st => {
    const b = $('#dbStatus'); if (!b) return;
    const role = { 'BEUDAMED (EUDAMED)': 'Europe · prioritaire', 'EUDAMED': 'Europe · API publique de la Commission', 'GUDID (FDA)': 'États-Unis · relais' };
    const order = n => /BEUDAMED/.test(n) ? 0 : n === 'EUDAMED' ? 1 : 2;
    b.innerHTML = st.sources.slice().sort((a, c) => order(a.name) - order(c.name)).map(x => {
      const etat = x.ok ? ['ok', 'Disponible', ''] : x.http === 'quota atteint' ? ['amb', 'Quota atteint', 'quota mensuel épuisé, relais par les autres bases'] : x.http === 'clé refusée' ? ['red', 'Clé refusée', 'vérifier BEUDAMED_API_KEY dans Supabase'] : x.http === 404 ? ['red', 'En panne', 'recherche de produits indisponible'] : typeof x.http === 'number' ? ['red', 'En panne', 'erreur ' + x.http] : ['red', 'Hors ligne', String(x.http)];
      return `<div class="item"><span class="dot ${etat[0] === 'ok' ? '' : 'red'}"></span><div class="grow"><div class="t">${esc(x.name)}</div><div class="s">${role[x.name] || ''} · ${etat[2] ? esc(etat[2]) : x.ms + ' ms'}</div></div><span class="tag ${etat[0]}">${etat[1]}</span></div>`;
    }).join('') + `<div class="hint" style="padding-top:6px">Vérifié à ${new Date(st.checked_at).toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' })}${st.sources.some(x => x.ok) ? '' : ' · aucune base disponible : saisissez le nom à la main'}</div>`;
  };
  if (!force && srcCache && Date.now() - srcCache.t < 5 * 60000) return show(srcCache.st);
  box.innerHTML = '<div class="hint" style="padding:8px 0">Vérification en cours…</div>';
  try {
    const data = await fetchSourceStatus();
    show(data);
  } catch (e) { const b = $('#dbStatus'); if (b) b.innerHTML = '<div class="hint" style="padding:8px 0;color:var(--red)">Impossible de joindre le service de recherche. Vérifiez la connexion.</div>'; }
}

/* ---------- Import de catalogue (Excel / CSV) ---------- */
function loadScript(src) { return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error('Chargement impossible : ' + src)); document.head.appendChild(s); }); }
// ---------- Lecture d'un catalogue fournisseur en PDF ----------
const gtinOk = d => { const n = d.split('').map(Number), c = n.pop(); let s = 0; n.reverse().forEach((x, i) => { s += x * (i % 2 === 0 ? 3 : 1); }); return (10 - s % 10) % 10 === c; };
function findCode(txt) {
  const h = txt.match(/\+[A-Z]\d{3}[A-Z0-9]{2,}/); if (h) return h[0];
  const g = txt.match(/\(01\)\s?(\d{14})/); if (g && gtinOk(g[1])) return g[1];
  for (const m of txt.matchAll(/(?<![\d.,])(\d{14}|\d{13}|\d{12}|\d{8})(?![\d.,])/g)) if (gtinOk(m[1])) return m[1];
  return null;
}
async function readPdfTable(file) {
  if (!window.pdfjsLib) {
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const rows = [];
  for (let p = 1; p <= Math.min(pdf.numPages, 80); p++) {
    const items = (await (await pdf.getPage(p)).getTextContent()).items.filter(i => i.str && i.str.trim());
    // Regroupe les morceaux de texte par ligne (même hauteur), puis en cellules (écart horizontal)
    const lines = [];
    for (const it of items) {
      const y = it.transform[5], x = it.transform[4];
      let l = lines.find(l => Math.abs(l.y - y) < 3); if (!l) { l = { y, items: [] }; lines.push(l); }
      l.items.push({ x, w: it.width || 0, s: it.str });
    }
    lines.sort((a, b) => b.y - a.y);
    for (const l of lines) {
      l.items.sort((a, b) => a.x - b.x);
      const cells = []; let cur = null;
      for (const it of l.items) {
        if (cur && it.x - cur.end < 8) { cur.s += (it.x - cur.end > 1 ? ' ' : '') + it.s; cur.end = it.x + it.w; }
        else { cur = { s: it.s, end: it.x + it.w }; cells.push(cur); }
      }
      rows.push(cells.map(c => c.s.replace(/\s+/g, ' ').trim()).filter(Boolean));
    }
  }
  // Pour chaque ligne contenant un code-barres valide : la désignation est la plus longue cellule avec des lettres
  const clean = c => c.replace(/\b(EAN|GTIN|UDI|UPC|DI|Code[- ]?barres?|Code|Réf\.?|Ref\.?|Référence|Prix|PU|HT|TTC)\b\s*:?/gi, '').replace(/\d+[.,]\d{2}\s*€/g, '').replace(/^[\s:;|·-]+|[\s:;|·-]+$/g, '').trim();
  const label = cells => cells.map(clean).filter(c => /[A-Za-zÀ-ÿ]{3}/.test(c) && !findCode(c)).sort((a, b) => b.length - a.length)[0] || '';
  const out = new Map();
  rows.forEach((cells, i) => {
    const code = cells.map(findCode).find(Boolean); if (!code) return;
    let name = label(cells.map(c => c.replace(code, '').trim()).filter(Boolean));
    if (name.length < 3 && i > 0 && !rows[i - 1].some(findCode)) name = label(rows[i - 1]);
    if (name.length < 3 && rows[i + 1] && !rows[i + 1].some(findCode)) name = label(rows[i + 1]);
    // Prix : un montant suivi de « € » sur la ligne (ou la cellule voisine), sinon une cellule « 12,50 »
    const near = [cells, rows[i + 1] && !rows[i + 1].some(findCode) ? rows[i + 1] : []].flat().join('  ');
    const m = near.match(/(\d{1,5}(?:[ .\u202f]\d{3})*[.,]\d{2})\s*€/) || cells.join('  ').match(/(?:^|\s)(\d{1,5}[.,]\d{2})(?:\s|$)/);
    const price = m ? m[1].replace(/[ .\u202f](?=\d{3}[.,])/g, '') : '';
    if (!out.has(code)) out.set(code, [code, name, price]);
  });
  if (!out.size) throw new Error('Aucun code-barres trouvé dans ce PDF (catalogue scanné en image ?)');
  return { header: ['Code-barres', 'Désignation', 'Prix'], body: [...out.values()] };
}
async function readTable(file) {
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') return readPdfTable(file);
  if (!window.XLSX) await loadScript('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js');
  const buf = await file.arrayBuffer();
  let wb;
  if (/\.(csv|txt)$/i.test(file.name)) {
    let text = new TextDecoder('utf-8').decode(buf);
    if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf);   // export Excel français
    wb = XLSX.read(text, { type: 'string', raw: true });
  } else wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' })
    .map(r => r.map(v => typeof v === 'number' && Number.isInteger(v) ? String(v) : String(v ?? '').trim()));
  const h = rows.findIndex(r => r.filter(Boolean).length >= 2);
  if (h < 0) throw new Error('Fichier vide ou illisible');
  return { header: rows[h], body: rows.slice(h + 1).filter(r => r.some(Boolean)) };
}
function guessColumns(header, body) {
  const n = header.length, sample = body.slice(0, 200);
  const score = (i, re) => sample.filter(r => re.test(r[i] || '')).length;
  const byHeader = re => header.findIndex(x => re.test(x));
  let code = byHeader(/ean|gtin|udi|code.?barre|barcode|^di$/i);
  if (code < 0) { let best = 0; for (let i = 0; i < n; i++) { const sc = score(i, /^(\d{8}|\d{12,14}|\+[A-Z]\d{3}\S+)$/); if (sc > best) { best = sc; code = i; } } }
  let name = byHeader(/d[ée]signation|libell|^nom|article|produit|description|intitul/i);
  if (name < 0 || name === code) { let best = 0; for (let i = 0; i < n; i++) { if (i === code) continue; const avg = sample.reduce((a, r) => a + (r[i] || '').length, 0) / (sample.length || 1); if (avg > best) { best = avg; name = i; } } }
  const cat = byHeader(/cat[ée]gor|famille|rayon|gamme/i);
  let price = byHeader(/prix|tarif|^pu\b|p\.u|price|montant|€/i);
  if (price < 0) { let best = 0; for (let i = 0; i < n; i++) { if ([code, name, cat].includes(i)) continue; const sc = score(i, /^\s*\d{1,5}([ .\u202f]\d{3})*[.,]\d{2}\s*(€|eur)?\s*$/i); if (sc > best && sc >= sample.length * 0.5) { best = sc; price = i; } } }
  return { code, name, cat, price };
}
async function importCatalog(file) {
  toast('Lecture du fichier…');
  const { header, body } = await readTable(file);
  const g = guessColumns(header, body);
  const opts = sel => header.map((h, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${esc(h || 'Colonne ' + (i + 1))}</option>`).join('');
  const build = () => {
    const ci = +$('#mCode').value, ni = +$('#mName').value, ki = +$('#mCat').value, pi = +$('#mPrice').value, out = new Map();
    let skipped = 0;
    for (const r of body) {
      const key = r[ci] ? StockParser.parseCode(r[ci]).key : null, name = (r[ni] || '').trim();
      if (!key || !name) { skipped++; continue; }
      const pr = pi >= 0 ? parsePrice(String(r[pi] ?? '').replace(/eur/i, '').replace(/[ .\u202f](?=\d{3}([.,]|$))/g, '')) : null;
      out.set(key, { code: key, name, manufacturer: null, reference: null, category: ki >= 0 ? (r[ki] || null) : null, unit_price: pr > 0 ? pr : null, supplier: $('#mSup').value.trim() || null, source: 'Import', updated_at: new Date().toISOString() });
    }
    return { rows: [...out.values()], skipped };
  };
  openSheet(`<h3>Importer le catalogue</h3><p class="hint">${esc(file.name)} · ${body.length} ligne(s). Vérifiez les colonnes :</p>
    <label>Colonne code-barres (EAN / GTIN / UDI)</label><select id="mCode">${opts(g.code)}</select>
    <label>Colonne désignation</label><select id="mName">${opts(g.name)}</select>
    <label>Colonne catégorie (facultatif)</label><select id="mCat"><option value="-1">— aucune —</option>${opts(g.cat)}</select>
    <label>Colonne prix unitaire (facultatif)</label><select id="mPrice"><option value="-1">— aucune —</option>${opts(g.price)}</select>
    <label>Fournisseur de ce catalogue (facultatif)</label><input id="mSup" list="mSupList" placeholder="ex. Henry Schein"><datalist id="mSupList">${suppliers().map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <div class="card" id="mPrev" style="font-size:13px"></div>
    <div class="row"><button class="btn ghost" style="flex:1" id="mNo">Annuler</button><button class="btn" style="flex:2" id="mGo">Importer</button></div>`);
  const prev = () => { const { rows, skipped } = build(), np = rows.filter(r => r.unit_price != null).length; $('#mPrev').innerHTML = `<b>${rows.length}</b> référence(s) valides${skipped ? `, ${skipped} ligne(s) ignorée(s) (sans code ou sans nom)` : ''}${np ? ` · <b>${np}</b> avec prix` : ''}<br>` + rows.slice(0, 5).map(r => `<div class="code">${esc(r.code)} → ${esc(r.name)}${r.unit_price != null ? ' · ' + eur(r.unit_price) : ''}</div>`).join(''); $('#mGo').disabled = !rows.length; };
  ['#mCode', '#mName', '#mCat', '#mPrice'].forEach(id => $(id).onchange = prev); prev();
  $('#mNo').onclick = closeSheet;
  $('#mGo').onclick = () => safe(async () => {
    const { rows } = build(); $('#mGo').disabled = true; $('#mGo').textContent = 'Import en cours…';
    await Store.putMany('catalog', rows, 'code');
    if (Store.isCloud()) { const { data } = await Store.sb.rpc('catalog_count'); Store.catalogCount = data || 0; }
    closeSheet(); renderSettings(); toast(rows.length + ' référence(s) importée(s)');
    if (rows.some(r => r.unit_price != null)) setTimeout(() => safe(() => autoPrices()), 800);   // applique les prix du catalogue aux produits en stock
    const sup = rows[0]?.supplier;                                                                     // fournisseur attribué aux produits du catalogue qui n'en ont pas
    if (sup) { const codes = new Set(rows.map(r => r.code)); for (const p of S.products.filter(p => p.code && codes.has(p.code) && !p.supplier)) await Store.put('products', { ...p, supplier: sup }); }
  });
}

function exportStockCsv() {
    const rows = [(LANG === 'en' ? ['Product', 'Category', 'Code', 'Lot', 'Expiry', 'Quantity', 'Alert threshold', 'Unit price (€)', 'Value (€)'] : ['Produit', 'Catégorie', 'Code', 'Lot', 'Péremption', 'Quantité', 'Seuil alerte', 'Prix unitaire (€)', 'Valeur (€)'])];
    const num = v => v == null ? '' : String(Math.round(v * 100) / 100).replace('.', LANG === 'en' ? '.' : ',');
    for (const p of S.products) { const ls = lotsOf(p.id), pr = priceOf(p); if (!ls.length) rows.push([p.name, p.category || '', p.code || '', '', '', 0, p.min_qty ?? 1, num(pr), pr == null ? '' : num(0)]); for (const l of ls) rows.push([p.name, p.category || '', p.code || '', l.lot || '', l.expiry || '', l.qty, p.min_qty ?? 1, num(pr), pr == null ? '' : num(pr * l.qty)]); }
    download('stock-' + todayISO() + '.csv', '﻿' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n'), 'text/csv');
}

/* ---------- Administration de la plateforme ---------- */
async function renderAdmin() {
  if (!Store.isCloud() || !Store.isAdmin) return go('scan');
  const put = html => { if (view === 'admin') $('#view').innerHTML = html; return view === 'admin'; };
  put('<p class="hint" style="padding:16px"><span class="spin">⏳</span> <span>Chargement…</span></p>');
  const { data: d, error } = await Store.sb.rpc('admin_stats');
  if (error) throw error;
  let sh = null; try { sh = (await Store.sb.rpc('shared_stats')).data; } catch { }
  if (d?.error) { put('<p class="hint" style="padding:16px">' + esc(d.error) + '</p>'); return; }
  const price = 5, fmt = v => v ? new Date(v).toLocaleDateString(LOC()) : '—';
  const tile = (n, l) => `<div class="card" style="flex:1;margin:4px;padding:10px;text-align:center"><div style="font-size:24px;font-weight:700">${n}</div><div class="hint">${l}</div></div>`;
  if (!put(`<div class="row" style="justify-content:space-between;align-items:center"><p class="hint" style="margin:0">Mis à jour le ${new Date().toLocaleString(LOC())}</p><button class="btn ghost" style="padding:6px 10px" id="aRefresh">↻ Actualiser</button></div>
    <div class="row" style="flex-wrap:wrap;gap:0;margin:0 -4px">${tile(d.users, 'comptes')}${tile(d.users_with_clinic, 'rattachés à un cabinet')}${tile(d.clinics, 'cabinets')}</div>
    <div class="row" style="flex-wrap:wrap;gap:0;margin:0 -4px">${tile('+' + d.users_7d, 'comptes sur 7 j')}${tile('+' + d.users_30d, 'comptes sur 30 j')}${tile(d.active_clinics_30d, 'cabinets actifs 30 j')}</div>
    <div class="row" style="flex-wrap:wrap;gap:0;margin:0 -4px">${tile(d.clinics_paid, 'cabinets payants')}${tile(d.clinics_trial, 'cabinets en essai')}${tile(d.clinics - d.clinics_paid - d.clinics_trial, 'offerts / expirés')}</div>
    <h2 style="margin-left:0">Créations</h2>
    <div class="card" style="padding:10px 12px"><div class="seg small" id="gUnit" style="margin:0 0 8px"><button data-u="day" class="u">Jours</button><button data-u="week" class="u on">Semaines</button><button data-u="month" class="u">Mois</button></div><div id="gChart"><p class="hint"><span class="spin">⏳</span> <span>Chargement…</span></p></div></div>
    ${sh ? `<h2 style="margin-left:0">Base commune</h2><div class="row" style="flex-wrap:wrap;gap:0;margin:0 -4px">${tile(sh.total ?? sh.codes, 'produits connus')}${tile(sh.contributions, 'saisies des cabinets')}${sh.official != null ? tile(sh.official, 'noms officiels mémorisés') : ''}</div>
    <button class="btn ghost block" id="aNames" style="margin-bottom:8px">✏️ Corriger le nom d'un produit</button>` : ''}
    <h2 style="margin-left:0">Recherche de prix en ligne</h2>
    <div class="card" id="aQuota" style="padding:10px 12px"><p class="hint" style="margin:0"><span class="spin">⏳</span> <span>Chargement…</span></p></div>
    <div class="card" style="background:var(--okbg);color:var(--ok)"><b>Revenu mensuel : ${(d.clinics_paid * PRICE_CLINIC).toLocaleString(LOC())} €</b><div style="font-size:13px">${d.clinics_paid} cabinet(s) payant(s) × ${PRICE_CLINIC} € · potentiel si tous les essais convertissent : ${((d.clinics_paid + d.clinics_trial) * PRICE_CLINIC).toLocaleString(LOC())} € (hors commission Google)</div></div>
    <h2 style="margin-left:0">Cabinets (${d.clinics})</h2>
    <div class="card list" style="padding:2px 12px">${d.clinic_list.map(c => `<div class="item" style="flex-wrap:wrap" data-c="${c.id}"><div class="grow"><div class="t">${esc(c.name)}</div>
      <div class="s"><span class="tag ${c.access === 'expired' ? 'red' : c.access === 'trial' ? 'amb' : 'ok'}">${esc(accessLabel(c))}</span> créé le ${fmt(c.created_at)} · ${c.products} produit(s) · ${c.moves_30d} mouvement(s) sur 30 j · dernière activité ${fmt(c.last_activity)}</div></div><div class="qty">${c.members}</div>
      <div class="row" style="width:100%;gap:6px;margin-top:6px"><select class="aAct" style="flex:1;padding:7px"><option value="">Modifier l'accès…</option><option value="month">+1 mois payé</option><option value="year">+1 an payé</option><option value="trial">Essai +14 jours</option><option value="free">Offert</option><option value="stop">Couper l'accès</option></select></div></div>`).join('') || '<div class="hint">Aucun cabinet</div>'}</div>
    <h2 style="margin-left:0">Comptes (${d.users})</h2>
    <div class="card list" style="padding:2px 12px">${d.user_list.map(u => `<div class="item"><div class="grow"><div class="t">${esc(u.email)}</div>
      <div class="s">créé le ${fmt(u.created_at)} · ${u.clinic ? esc(u.clinic) + (u.role === 'admin' ? ' (admin)' : '') : '<span class="tag amb">sans cabinet</span>'} · dernière connexion ${fmt(u.last_sign_in_at)}</div></div></div>`).join('')}</div>
    <button class="btn ghost block" style="margin-top:12px" id="aCsv">Export CSV des comptes</button>`)) return;
  $('#aRefresh').onclick = () => safe(renderAdmin);
  $('#aNames') && ($('#aNames').onclick = () => showNameFix());
  const loadGrowth = u => safe(async () => {
    document.querySelectorAll('#gUnit button').forEach(b => b.classList.toggle('on', b.dataset.u === u));
    const { data: g, error: e } = await Store.sb.rpc('admin_growth', { p_unit: u });
    const box = $('#gChart'); if (!box) return;
    if (e || !Array.isArray(g)) { box.innerHTML = '<p class="hint">Graphique indisponible</p>'; return; }
    box.innerHTML = growthChart(g, u);
  });
  document.querySelectorAll('#gUnit button').forEach(b => b.onclick = () => loadGrowth(b.dataset.u));
  loadGrowth('week');
  safe(loadQuota);
  document.querySelectorAll('#view .aAct').forEach(sel => sel.onchange = () => safe(async () => {
    const a = sel.value; if (!a) return;
    const name = sel.closest('.item').querySelector('.t').textContent;
    if (!confirm(sel.selectedOptions[0].text + ' pour « ' + name + ' » ?')) { sel.value = ''; return; }
    const { data: r, error: e } = await Store.sb.rpc('admin_set_plan', { p_clinic: sel.closest('.item').dataset.c, p_action: a });
    if (e) throw e; if (r?.error) return toast(r.error);
    toast('Accès mis à jour'); renderAdmin();
  }));
  $('#aCsv').onclick = () => {
    const rows = [(LANG === 'en' ? ['Account', 'Created', 'Last sign-in', 'Practice', 'Role'] : ['Compte', 'Créé le', 'Dernière connexion', 'Cabinet', 'Rôle'])].concat(d.user_list.map(u => [u.email, fmt(u.created_at), fmt(u.last_sign_in_at), u.clinic || '', u.role || '']));
    download('stockdent-comptes-' + todayISO() + '.csv', '﻿' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n'), 'text/csv');
  };
}

/* ---------- Quotas des services de recherche de prix (Serper, Tavily) ---------- */
const SERPER_FREE = 2500;
async function loadQuota() {
  const box = () => $('#aQuota');
  const { data: q, error } = await Store.sb.functions.invoke('price-web?usage=1', { body: {} });
  if (!box()) return;
  if (error || !q || q.error) { box().innerHTML = '<p class="hint" style="margin:0">Quotas indisponibles pour le moment</p>'; return; }
  const n = v => Math.max(0, Math.round(v)).toLocaleString(LOC());
  const gauge = (left, total) => { const pc = total ? Math.max(0, Math.min(100, left / total * 100)) : 0, col = pc < 10 ? 'var(--red)' : pc < 25 ? 'var(--amb)' : 'var(--ok)';
    return `<div style="height:8px;border-radius:4px;background:var(--line);margin:6px 0 4px;overflow:hidden"><div style="height:100%;width:${pc}%;background:${col}"></div></div>`; };
  const s = q.serper || {}, t = q.tavily || {};
  // Serper : solde renvoyé par Serper si disponible, sinon estimation depuis notre compteur (2 500 requêtes gratuites, non renouvelées)
  const sLive = s.balance != null, sLeft = sLive ? s.balance : SERPER_FREE - (s.used_total || 0), sTot = sLive ? Math.max(s.balance + (s.used_total || 0), SERPER_FREE) : SERPER_FREE;
  const tLive = t.used != null && t.limit != null, tLeft = tLive ? t.limit - t.used : 1000 - (t.used_month || 0), tTot = tLive ? t.limit : 1000;
  const warn = (left, tot) => left <= 0 ? ' <span class="tag red">épuisé</span>' : left / tot < 0.1 ? ' <span class="tag red">presque épuisé</span>' : left / tot < 0.25 ? ' <span class="tag amb">à surveiller</span>' : '';
  const block = (title, key, left, tot, live, sub) => !key ? `<div style="margin-bottom:10px"><b>${title}</b> <span class="tag amb">clé absente</span></div>` :
    `<div style="margin-bottom:12px"><div class="row" style="justify-content:space-between"><b>${title}</b><span style="white-space:nowrap"><b>${n(left)}</b> / ${n(tot)} <span>restantes</span>${warn(left, tot)}</span></div>${gauge(left, tot)}
      <div class="hint">${live ? '' : '≈ <span>estimation</span> · '}${sub}</div></div>`;
  box().innerHTML =
    block('Serper', s.key, sLeft, sTot, sLive, `<span>Google Shopping</span> · <span>stock unique non renouvelé</span> · <span>aujourd'hui</span> : ${n(s.used_today || 0)} · <span>ce mois</span> : ${n(s.used_month || 0)}`) +
    block('Tavily', t.key, tLeft, tTot, tLive, `<span>recherche web de secours</span> · <span>quota mensuel</span>${t.plan ? ' (' + esc(t.plan) + ')' : ''} · <span>aujourd'hui</span> : ${n(t.used_today || 0)}`) +
    `<div class="hint">${n(q.cache?.found || 0)} <span>prix trouvés</span> / ${n(q.cache?.codes || 0)} <span>produits recherchés (mis en cache 90 jours, partagés entre cabinets)</span></div>`;
}

/* ---------- Graphique des créations de comptes et de cabinets ---------- */
function growthChart(g, unit) {
  const W = 340, H = 150, top = 16, bot = 22, left = 4, n = g.length, slot = (W - left) / n, bw = Math.min(11, slot / 2 - 2);
  const max = Math.max(1, ...g.map(x => Math.max(x.users, x.clinics)));
  const y = v => top + (H - top - bot) * (1 - v / max), h0 = H - bot;
  const lab = p => { const d = new Date(p + 'T12:00:00'); return unit === 'month' ? d.toLocaleDateString(LOC(), { month: 'short' }) : d.toLocaleDateString(LOC(), { day: 'numeric', month: unit === 'day' ? 'numeric' : 'short' }); };
  const bar = (x, v, col) => v ? `<rect x="${x}" y="${y(v)}" width="${bw}" height="${h0 - y(v)}" rx="2" fill="${col}"><title>${v}</title></rect><text x="${x + bw / 2}" y="${y(v) - 3}" font-size="9" text-anchor="middle" fill="var(--mute)">${v}</text>` : '';
  const bars = g.map((x, i) => { const cx = left + slot * i + slot / 2; return bar(cx - bw - 1, x.users, 'var(--pri)') + bar(cx + 1, x.clinics, 'var(--amb)') +
    (i % 2 === n % 2 || n <= 7 ? `<text x="${cx}" y="${H - 6}" font-size="9" text-anchor="middle" fill="var(--mute)">${lab(x.p)}</text>` : ''); }).join('');
  const sum = k => g.reduce((a, x) => a + x[k], 0);
  const per = { day: '12 derniers jours', week: '12 dernières semaines', month: '12 derniers mois' }[unit];
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Créations de comptes et de cabinets"><line x1="0" x2="${W}" y1="${h0}" y2="${h0}" stroke="var(--line)"/>${bars}</svg>
    <div class="row" style="gap:14px;font-size:13px;margin-top:4px;flex-wrap:wrap"><span><span class="dot" style="display:inline-block;background:var(--pri)"></span> <span>Comptes</span> : <b>${sum('users')}</b></span><span><span class="dot" style="display:inline-block;background:var(--amb)"></span> <span>Cabinets</span> : <b>${sum('clinics')}</b></span><span class="hint">${per}</span></div>`;
}

/* ---------- Correction d'un nom dans la base commune (administrateur) ---------- */
function showNameFix(code = '') {
  openSheet(`<h3>Corriger le nom d'un produit</h3>
    <p class="hint">Le nom validé ici remplace, pour tous les cabinets, celui des bases officielles et des saisies des cabinets. Le nom qu'un cabinet a lui-même enregistré reste prioritaire chez lui.</p>
    <label>Code produit (GTIN 14 chiffres ou HIBC)</label>
    <div class="row"><input id="nfCode" style="flex:1" value="${esc(code)}"><button class="btn" id="nfGo">Voir</button></div>
    <div id="nfOut"></div>
    <div class="row" style="margin-top:12px"><button class="btn ghost" style="flex:1" id="nfBack">Retour</button></div>`);
  $('#nfBack').onclick = closeSheet;
  const go = () => safe(async () => {
    const raw = $('#nfCode').value.trim(); if (!raw) return;
    const c = StockParser.parseCode(raw); const k = c.key || raw;
    $('#nfOut').innerHTML = '<p class="hint"><span class="spin">⏳</span> <span>Recherche…</span></p>';
    const { data: d, error } = await Store.sb.rpc('admin_name_info', { p_code: k }); if (error) throw error;
    if (d?.error) return toast(d.error);
    const o = d.official;
    $('#nfOut').innerHTML = `<div class="code" style="margin:8px 0">${esc(k)}</div>
      <div class="card"><b>Nom officiel</b><div class="hint">${o ? (o.found ? esc(o.name) + ' · ' + esc(o.source) : 'introuvable dans les bases officielles') : 'pas encore recherché'}</div></div>
      <div class="card"><b>Saisies des cabinets</b><div class="hint">${d.contributions.length ? d.contributions.map(x => esc(x.name) + ' (' + x.n + ')').join('<br>') : 'aucune'}</div>
      ${d.contributions.length ? '<button class="btn ghost block" id="nfClear" style="margin-top:8px">Effacer ces saisies</button>' : ''}</div>
      <label>Nom validé</label><input id="nfName" value="${esc(o?.found ? o.name : (d.contributions[0]?.name || ''))}">
      <button class="btn block" id="nfSave" style="margin-top:8px">Valider ce nom pour tous les cabinets</button>`;
    $('#nfSave').onclick = () => safe(async () => {
      const { data: r, error: e } = await Store.sb.rpc('admin_set_name', { p_code: k, p_name: $('#nfName').value }); if (e) throw e;
      if (r?.error) return toast(r.error); toast('Nom validé'); go();
    });
    $('#nfClear') && ($('#nfClear').onclick = () => safe(async () => {
      if (!confirm('Effacer les saisies des cabinets pour ce code ?')) return;
      const { data: r, error: e } = await Store.sb.rpc('admin_clear_contributions', { p_code: k }); if (e) throw e;
      if (r?.error) return toast(r.error); toast('Saisies effacées'); go();
    }));
  });
  $('#nfGo').onclick = go;
  $('#nfCode').onkeydown = e => { if (e.key === 'Enter') go(); };
  if (code) go();
}

/* ---------- Fautes de frappe courantes dans les adresses e-mail ---------- */
const MAIL_DOMAINS = ['gmail.com', 'hotmail.fr', 'hotmail.com', 'outlook.fr', 'outlook.com', 'live.fr', 'yahoo.fr', 'yahoo.com', 'orange.fr', 'wanadoo.fr', 'free.fr', 'sfr.fr', 'laposte.net', 'icloud.com', 'me.com', 'bbox.fr', 'neuf.fr', 'aol.com', 'protonmail.com', 'gmx.fr'];
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function emailSuggestion(email) {
  const m = /^([^@\s]+)@([^@\s]+\.[a-z]{2,})$/i.exec(email || ''); if (!m) return null;
  const dom = m[2].toLowerCase(); if (MAIL_DOMAINS.includes(dom)) return null;
  let best = null, bd = 3;
  for (const d of MAIL_DOMAINS) { const x = lev(dom, d); if (x < bd) { bd = x; best = d; } }
  return best && bd <= 2 ? m[1] + '@' + best : null;
}

/* ---------- Équipe du cabinet ---------- */
async function showTeam() {
  const { data: team, error } = await Store.sb.rpc('clinic_team'); if (error) throw error;
  const admin = Store.clinic.role === 'admin';
  openSheet(`<h3>Équipe · ${esc(Store.clinic.name)}</h3>
    <div class="card list" style="padding:2px 12px">${team.map(m => `<div class="item" data-u="${m.user_id}"><div class="grow">
      <div class="t">${esc(m.display_name || m.email)}${m.me ? ' (vous)' : ''}</div>
      <div class="s">${esc(m.email)} · ${m.role === 'admin' ? '<span class="tag ok">administrateur</span>' : 'membre'}</div></div>
      ${admin && !m.me ? `<button class="mini" data-a="role" title="Changer le rôle">${m.role === 'admin' ? '↓' : '★'}</button><button class="mini" data-a="del" title="Retirer">✕</button>` : ''}</div>`).join('')}</div>
    ${admin ? '<p class="hint">★ nommer administrateur · ↓ repasser membre · ✕ retirer du cabinet (son compte est conservé).</p>' : ''}
    <button class="btn block" id="tClose">Fermer</button>`);
  $('#tClose').onclick = () => { closeSheet(); safe(async () => { await Store.load(); render(); }); };
  document.querySelectorAll('#sheet .item .mini').forEach(b => b.onclick = () => safe(async () => {
    const u = b.closest('.item').dataset.u, m = team.find(x => x.user_id === u);
    let r;
    if (b.dataset.a === 'role') r = await Store.sb.rpc('set_member_role', { p_user: u, p_role: m.role === 'admin' ? 'member' : 'admin' });
    else { if (!confirm('Retirer ' + (m.display_name || m.email) + ' du cabinet ?')) return; r = await Store.sb.rpc('remove_member', { p_user: u }); }
    if (r.error) throw r.error; if (r.data?.error) return toast(r.data.error, 4500);
    toast('Équipe mise à jour'); showTeam();
  }));
}

/* ---------- Suppression du compte ---------- */
function showDeleteAccount() {
  const last = Store.clinic && Store.clinic.members <= 1;
  openSheet(`<h3>Supprimer mon compte</h3>
    <p>Votre compte <b>${esc(Store.session.user.email)}</b> sera supprimé définitivement.</p>
    <p class="hint">${last ? '<b>Vous êtes le seul membre du cabinet : le cabinet, son stock, son catalogue et son historique seront aussi supprimés.</b> Pensez à exporter votre stock avant.' : 'Le stock du cabinet est conservé pour les autres membres.'}</p>
    ${last ? '<button class="btn ghost block" id="dCsv">Exporter mon stock (Excel)</button>' : ''}
    <label>Tapez SUPPRIMER pour confirmer</label><input id="dConf" autocomplete="off">
    <div class="row" style="margin-top:12px"><button class="btn ghost" style="flex:1" id="dNo">Annuler</button><button class="btn danger" style="flex:1" id="dGo">Supprimer</button></div>`);
  $('#dCsv') && ($('#dCsv').onclick = exportStockCsv);
  $('#dNo').onclick = closeSheet;
  $('#dGo').onclick = () => safe(async () => {
    if (!['SUPPRIMER', 'DELETE'].includes($('#dConf').value.trim().toUpperCase())) return toast('Tapez SUPPRIMER pour confirmer');
    const { data, error } = await Store.sb.rpc('delete_my_account'); if (error) throw error;
    if (data?.error) return toast(data.error, 5000);
    setRecvSupplier(''); await Store.sb.auth.signOut().catch(() => { });
    localStorage.removeItem('sd_data'); alert('Votre compte a été supprimé.'); location.reload();
  });
}

/* ---------- Confirmation de l'adresse e-mail ---------- */
function showSignupCode(email, notConfirmed = false) {
  openSheet(`<h3>Confirmez votre adresse e-mail</h3>
    <p class="hint">${notConfirmed ? 'Votre adresse n\'est pas encore confirmée. ' : 'Compte créé. '}Un e-mail a été envoyé à <b>${esc(email)}</b> : saisissez le code qu'il contient, ou touchez son lien. Pensez aux spams.</p>
    <label>Code reçu par e-mail</label><input id="sCodeIn" inputmode="numeric" autocomplete="one-time-code" maxlength="10">
    <button class="btn block" style="margin-top:14px" id="sCodeGo">Confirmer</button>
    <button class="btn ghost block" style="margin-top:8px" id="sCodeRe">Renvoyer l'e-mail</button>
    <button class="btn ghost block" style="margin-top:8px" id="sCodeBack">Mauvaise adresse ? Recommencer</button>`);
  $('#sCodeBack').onclick = () => showLogin('new');
  $('#sCodeRe').onclick = () => safe(async () => {
    const { error } = await Store.sb.auth.resend({ type: 'signup', email });
    if (error) throw new Error(/rate|seconds/i.test(error.message) ? 'Patientez une minute avant de renvoyer l\'e-mail' : error.message);
    toast('E-mail renvoyé');
  });
  $('#sCodeGo').onclick = () => safe(async () => {
    const token = $('#sCodeIn').value.replace(/\s/g, ''); if (!/^\d{6,10}$/.test(token)) return toast('Code invalide');
    const { data, error } = await Store.sb.auth.verifyOtp({ email, token, type: 'signup' });
    if (error) throw new Error(/expired|invalid/i.test(error.message) ? 'Code incorrect ou expiré' : error.message);
    Store.session = data.session; toast('Adresse confirmée'); await enterCloud();
  });
}

/* ---------- Mot de passe oublié ---------- */
function showForgot(email = '') {
  openSheet(`<h3>Mot de passe oublié</h3>
    <p class="hint">Saisissez votre e-mail : vous recevrez un code (et un lien) pour choisir un nouveau mot de passe.</p>
    <label>E-mail</label><input id="fEmail" type="email" value="${esc(email)}" autocomplete="username">
    <button class="btn block" style="margin-top:14px" id="fSend">Recevoir le code</button>
    <button class="btn ghost block" style="margin-top:8px" id="fHave">J'ai reçu un code</button>
    <button class="btn ghost block" style="margin-top:8px" id="fBack">Retour à la connexion</button>`);
  $('#fBack').onclick = () => showLogin('in');
  $('#fHave').onclick = () => { const e = $('#fEmail').value.trim(); if (!e) return toast('Indiquez votre e-mail'); showResetCode(e); };
  $('#fSend').onclick = () => safe(async () => {
    const e = $('#fEmail').value.trim(); if (!e) return toast('Indiquez votre e-mail');
    $('#fSend').disabled = true;
    const { error } = await Store.sb.auth.resetPasswordForEmail(e, { redirectTo: location.origin + location.pathname });
    $('#fSend').disabled = false;
    if (error) throw new Error(/rate|seconds/i.test(error.message) ? 'Trop de demandes : patientez quelques minutes avant de redemander un code' : error.message);
    toast('E-mail envoyé (pensez aux spams)', 4000); showResetCode(e);
  });
}
function showResetCode(email) {
  openSheet(`<h3>Nouveau mot de passe</h3>
    <p class="hint">Code envoyé à <b>${esc(email)}</b> (valable environ une heure). Vous pouvez aussi toucher le lien de l'e-mail.</p>
    <label>Code reçu par e-mail</label><input id="rCode" inputmode="numeric" autocomplete="one-time-code" maxlength="10">
    <label>Nouveau mot de passe (6 caractères minimum)</label><input id="rPass" type="password" autocomplete="new-password">
    <label>Confirmez le mot de passe</label><input id="rPass2" type="password" autocomplete="new-password">
    <button class="btn block" style="margin-top:14px" id="rGo">Valider</button>
    <button class="btn ghost block" style="margin-top:8px" id="rBack">Renvoyer un code</button>`);
  $('#rBack').onclick = () => showForgot(email);
  $('#rGo').onclick = () => safe(async () => {
    const code = $('#rCode').value.replace(/\s/g, ''), p = $('#rPass').value;
    if (!/^\d{6,10}$/.test(code)) return toast('Code invalide');
    if (p.length < 6) return toast('Mot de passe trop court'); if (p !== $('#rPass2').value) return toast('Les mots de passe ne correspondent pas');
    const v = await Store.sb.auth.verifyOtp({ email, token: code, type: 'recovery' });
    if (v.error) throw new Error(/expired|invalid/i.test(v.error.message) ? 'Code incorrect ou expiré' : v.error.message);
    const u = await Store.sb.auth.updateUser({ password: p }); if (u.error) throw u.error;
    Store.session = v.data.session; toast('Mot de passe modifié'); await enterCloud();
  });
}
function showNewPassword() {
  openSheet(`<h3>Choisissez un nouveau mot de passe</h3>
    <label>Nouveau mot de passe (6 caractères minimum)</label><input id="nPass" type="password" autocomplete="new-password">
    <label>Confirmez le mot de passe</label><input id="nPass2" type="password" autocomplete="new-password">
    <button class="btn block" style="margin-top:14px" id="nGo">Enregistrer</button>`);
  $('#nGo').onclick = () => safe(async () => {
    const p = $('#nPass').value; if (p.length < 6) return toast('Mot de passe trop court'); if (p !== $('#nPass2').value) return toast('Les mots de passe ne correspondent pas');
    const { error } = await Store.sb.auth.updateUser({ password: p }); if (error) throw error;
    Store.recovery = false; toast('Mot de passe modifié'); history.replaceState(null, '', location.pathname); await enterCloud();
  });
}

/* ---------- Connexion Supabase ---------- */
async function enterCloud() {
  await Store.load();
  if (!Store.clinic) return showClinicSetup();
  closeSheet(); render();
  if (Store.clinic.access === 'expired') return showExpired();
  syncSuppliers();
  dailyNotify(); watchSources();
}
function showLogin(mode = 'in') {
  const isNew = mode === 'new';
  openSheet(`<h3>${isNew ? 'Créer un compte' : 'Connexion'}</h3>
    <p class="hint">${isNew ? 'Chaque personne du cabinet a son propre compte. Vous rejoindrez ensuite votre cabinet (ou le créerez).' : 'Connectez-vous avec votre compte StockDent.'}</p>
    <label>E-mail</label><input id="lEmail" type="email" autocomplete="username" autocapitalize="off">
    <div class="hint" id="lHint"></div>
    ${isNew ? '<label>Confirmez l\'e-mail</label><input id="lEmail2" type="email" autocomplete="off" autocapitalize="off">' : ''}
    <label>Mot de passe${isNew ? ' (6 caractères minimum)' : ''}</label><input id="lPass" type="password" autocomplete="${isNew ? 'new-password' : 'current-password'}">
    <button class="btn block" style="margin-top:14px" id="lGo">${isNew ? 'Créer mon compte' : 'Se connecter'}</button>
    <button class="btn ghost block" style="margin-top:8px" id="lSwitch">${isNew ? 'J\'ai déjà un compte' : 'Créer un compte'}</button>
    ${!isNew ? '<button class="btn ghost block" style="margin-top:8px" id="lForgot">Mot de passe oublié ?</button>' : ''}
    <button class="btn danger block" style="margin-top:8px" id="lLocal">Utiliser en local (sans partage)</button>
    ${isNew ? '<p class="hint" style="margin-top:10px">En créant un compte, vous acceptez les <a href="legal.html#cgu" target="_blank">conditions d\'utilisation</a> et la <a href="legal.html#confidentialite" target="_blank">politique de confidentialité</a>.</p>' : ''}
    <p class="hint" style="margin-top:10px;text-align:center"><a href="#" id="lHelp">Aide</a> · <a href="legal.html" target="_blank">Mentions légales</a> · <a href="mailto:${SUPPORT_EMAIL}">Contact</a></p>`);
  $('#lHelp').onclick = ev => { ev.preventDefault(); showHelp(() => showLogin(mode)); };
  $('#lForgot') && ($('#lForgot').onclick = () => showForgot($('#lEmail').value.trim()));
  const creds = () => ({ email: $('#lEmail').value.trim(), password: $('#lPass').value });
  $('#lSwitch').onclick = () => showLogin(isNew ? 'in' : 'new');
  $('#lEmail').oninput = () => { const sug = emailSuggestion($('#lEmail').value.trim()); $('#lHint').innerHTML = sug ? `Vouliez-vous dire <a href="#" id="lSug">${esc(sug)}</a> ?` : ''; const a = $('#lSug'); if (a) a.onclick = ev => { ev.preventDefault(); $('#lEmail').value = sug; $('#lHint').textContent = ''; }; };
  $('#lGo').onclick = once($('#lGo'), async () => {
    const c = creds(); if (!c.email || !c.password) return toast('E-mail et mot de passe obligatoires');
    if (isNew) {
      if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(c.email)) return toast('Adresse e-mail invalide');
      if (c.email.toLowerCase() !== $('#lEmail2').value.trim().toLowerCase()) return toast('Les deux adresses e-mail ne correspondent pas');
      const sug = emailSuggestion(c.email);
      if (sug && !confirm('Vouliez-vous dire ' + sug + ' ?\n\nOK = garder « ' + c.email + ' »\nAnnuler = corriger')) { $('#lEmail').value = sug; $('#lEmail2').value = ''; return toast('Adresse corrigée : confirmez-la'); }
    }
    if (isNew) {
      const { data, error } = await Store.sb.auth.signUp(c); if (error) throw error;
      if (!data.session) return showSignupCode(c.email);
      Store.session = data.session;
    } else {
      const { data, error } = await Store.sb.auth.signInWithPassword(c);
      if (error && /not confirmed/i.test(error.message)) return showSignupCode(c.email, true);
      if (error) throw new Error(/invalid/i.test(error.message) ? 'E-mail ou mot de passe incorrect' : error.message);
      Store.session = data.session;
    }
    await enterCloud();
  });
  $('#lLocal').onclick = () => { Settings.set('localOnly', true); location.reload(); };
}
async function showClinicSetup(tab = 'join') {
  const create = tab === 'create';
  let listed = [];
  if (!create) { try { const { data } = await Store.sb.rpc('list_clinics'); listed = data || []; } catch { } }
  openSheet(`<h3>Votre cabinet dentaire</h3>
    <p class="hint">Connecté : ${esc(Store.session?.user?.email || '')}. Chaque compte est rattaché à un seul cabinet et ne voit que son stock.</p>
    <div class="seg" style="margin:10px 0"><button class="in ${!create ? 'on' : ''}" data-t="join">Rejoindre un cabinet</button><button class="in ${create ? 'on' : ''}" data-t="create">Créer un cabinet</button></div>
    ${!create && listed.length ? `<label>Choisissez votre cabinet</label><select id="kPick"><option value="">— Choisir dans la liste —</option>${listed.map(n => `<option>${esc(n)}</option>`).join('')}<option value="__other">Mon cabinet n'est pas dans la liste</option></select>` : ''}
    <div id="kNameBox" ${!create && listed.length ? 'hidden' : ''}><label>${!create && listed.length ? 'Nom exact du cabinet' : 'Nom du cabinet'}</label><input id="kName" placeholder="ex. Cabinet dentaire des Lilas" autocomplete="off"></div>
    <div id="kSug" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px"></div>
    <label>${create ? 'Choisissez un code à 6 chiffres' : 'Code du cabinet (6 chiffres)'}</label><input id="kCode" type="password" inputmode="numeric" maxlength="6" autocomplete="off">
    ${create ? '<label>Confirmez le code</label><input id="kCode2" type="password" inputmode="numeric" maxlength="6" autocomplete="off">' : ''}
    ${create ? `<label class="card" style="display:flex;gap:10px;align-items:flex-start;background:var(--okbg);color:var(--ok);margin:12px 0 0;cursor:pointer"><input type="checkbox" id="kListed" checked style="width:auto;margin-top:3px"><span><b>Afficher mon cabinet dans la liste</b><br><span style="font-size:13px">Les membres de votre équipe le trouveront plus facilement. Le code reste secret. Modifiable dans Réglages.</span></span></label>` : ''}
    <label>Votre prénom (affiché dans l'historique)</label><input id="kUser" value="${esc(Settings.get('user', ''))}">
    <p class="hint">${create ? 'Communiquez ensuite le nom exact du cabinet et ce code aux personnes à ajouter.' : 'Demandez le nom exact du cabinet et son code à l\'administrateur.'}</p>
    <button class="btn block" id="kGo">${create ? 'Créer le cabinet' : 'Rejoindre'}</button>
    <button class="btn ghost block" style="margin-top:8px" id="kOut">Se déconnecter</button>`);
  document.querySelectorAll('#sheet .seg button').forEach(b => b.onclick = () => showClinicSetup(b.dataset.t));
  $('#kPick') && ($('#kPick').onchange = () => { const v = $('#kPick').value; $('#kNameBox').hidden = v !== '__other'; if (v === '__other') $('#kName').focus(); else if (v) $('#kCode').focus(); });
  // Saisie du nom : cabinets proches (rejoindre) ou déjà existants (créer)
  let tmr = null;
  $('#kName').oninput = () => {
    clearTimeout(tmr);
    tmr = setTimeout(() => safe(async () => {
      const box = $('#kSug'); if (!box) return; const q = $('#kName').value.trim();
      if (q.length < 3) { box.innerHTML = ''; return; }
      const { data } = await Store.sb.rpc('search_clinics', { p_query: q });
      const list = (data || []).filter(n => n.toLowerCase() !== q.toLowerCase());
      if (create) { box.innerHTML = (data || []).some(n => n.toLowerCase() === q.toLowerCase()) ? '<span class="hint" style="color:var(--red)">Ce cabinet existe déjà : choisissez « Rejoindre ».</span>' : (list.length ? '<span class="hint">Cabinets proches déjà inscrits : ' + list.map(esc).join(', ') + '. Votre cabinet y est peut-être déjà.</span>' : ''); return; }
      box.innerHTML = list.length ? '<span class="hint" style="width:100%">Vouliez-vous dire :</span>' + list.map(n => `<button class="pill" style="border:0" data-n="${esc(n)}">${esc(n)}</button>`).join('') : '';
      box.querySelectorAll('button').forEach(b => b.onclick = () => { $('#kName').value = b.dataset.n; box.innerHTML = ''; $('#kCode').focus(); });
    }), 350);
  };
  $('#kOut').onclick = async () => { setRecvSupplier(''); await Store.sb.auth.signOut(); location.reload(); };
  $('#kGo').onclick = once($('#kGo'), async () => {
    const pick = $('#kPick') ? $('#kPick').value : '';
    const name = (pick && pick !== '__other' ? pick : $('#kName').value).trim(), code = $('#kCode').value.trim(), user = $('#kUser').value.trim();
    if (name.length < 3) return toast('Indiquez le nom du cabinet');
    if (!/^\d{6}$/.test(code)) return toast('Le code doit comporter 6 chiffres');
    if (create && code !== $('#kCode2').value.trim()) return toast('Les deux codes ne correspondent pas');
    if (user) Settings.set('user', user);
    const args = { p_name: name, p_code: code, p_display_name: user || null };
    if (create) args.p_listed = !!$('#kListed')?.checked;
    const { data, error } = await Store.sb.rpc(create ? 'create_clinic' : 'join_clinic', args);
    if (error) throw error;
    if (data?.error) return toast(data.error, 4500);
    toast(create ? 'Cabinet créé' : 'Bienvenue dans ' + data.name);
    await enterCloud();
  });
}

/* ---------- Notification quotidienne ---------- */
async function dailyNotify() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (Settings.get('lastNotif') === todayISO()) return;
  const a = computeAlerts(); if (!a.count) return;
  Settings.set('lastNotif', todayISO());
  const body = tr([a.expired.length && `${a.expired.length} lot(s) périmé(s)`, a.soon.length && `${a.soon.length} bientôt périmé(s)`, a.low.length && `${a.low.length} produit(s) en stock bas`, a.reorder.length && `${a.reorder.length} à réapprovisionner`].filter(Boolean).join(' · '));
  try { const reg = await navigator.serviceWorker?.ready; if (reg) reg.showNotification(tr('StockDent — alertes'), { body, icon: 'icons/icon-192.png', tag: 'daily' }); else new Notification('StockDent — alertes', { body }); } catch { }
}

/* ---------- Démarrage ---------- */
function setLang(l) { Settings.set('lang', l); location.reload(); }
(async function boot() {
  const lb = $('#langBtn'); if (lb) { lb.textContent = LANG === 'en' ? 'FR' : 'EN'; lb.title = LANG === 'en' ? 'Passer en français' : 'Switch to English'; lb.onclick = () => setLang(LANG === 'en' ? 'fr' : 'en'); }
  if (/type=signup/.test(location.hash)) setTimeout(() => { history.replaceState(null, '', location.pathname); toast('Adresse e-mail confirmée'); }, 1500);
  $('#appVer').textContent = 'v' + APP_VERSION;
  const hb = $('#helpBtn'); if (hb) hb.onclick = () => showHelp();
  const spV = $('#spVer'); if (spV) spV.textContent = 'v' + APP_VERSION;
  const t0 = Date.now();
  const hideSplash = () => setTimeout(() => { const sp = $('#splash'); if (!sp) return; sp.classList.add('hide'); setTimeout(() => sp.remove(), 400); }, Math.max(0, 1300 - (Date.now() - t0)));
  setTimeout(hideSplash, 8000); // filet de sécurité si le réseau est lent
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => { });
  await safe(() => Store.init());
  await safe(() => Store.load());
  // Raccourcis de l'icône (appui long) : #scan, #stock, #alerts…
  const hv = location.hash.slice(1); if (['scan', 'stock', 'alerts', 'history', 'settings'].includes(hv)) { history.replaceState(null, '', location.pathname); go(hv); } else render();
  hideSplash();
  if (Store.isCloud() && Store.session && Store.recovery) showNewPassword();
  else if (Store.isCloud() && !Store.session) showLogin();
  else if (Store.isCloud() && !Store.clinic) showClinicSetup();
  else if (Store.isCloud() && Store.clinic.access === 'expired') showExpired();
  else { dailyNotify(); watchSources(); safe(syncSuppliers); setTimeout(() => autoPrices(), 1500); }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Store.isCloud() && Store.session && Store.clinic && !$('#sheetBg').classList.contains('open'))
      safe(async () => { await Store.load(); if (view !== 'scan') render(); else updateBadge(); });
  });
})();
