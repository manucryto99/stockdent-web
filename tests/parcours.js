/* Tests des parcours essentiels de StockDent, dans un vrai navigateur (format mobile). Voir tests/README.md */
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { start } = require('./backend');
const lib = p => { for (const d of [process.env.LIBS, path.join(__dirname, 'node_modules')]) if (d && fs.existsSync(path.join(d, p))) return path.join(d, p); throw new Error('Bibliothèque absente : ' + p); };
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const yymmdd = iso => iso.slice(2).replace(/-/g, '');
const tests = []; const test = (n, f) => tests.push([n, f]);
let B, browser, n = 0;

async function open({ local } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block' });
  await ctx.route(/unpkg\.com/, r => r.fulfill({ path: lib('html5-qrcode/html5-qrcode.min.js') }));
  await ctx.route(/cdn\.jsdelivr\.net/, r => r.fulfill({ path: lib('@supabase/supabase-js/dist/umd/supabase.js') }));
  await ctx.route(/supabase\.co/, r => { throw new Error('Accès à la production interdit : ' + r.request().url()); });
  await ctx.addInitScript(([u, l]) => { if (!localStorage.sd_settings) localStorage.sd_settings = JSON.stringify({ sbUrl: u, sbKey: 'cle-test', localOnly: !!l, autoCam: false }); window.open = x => { window.__opened = x; return null; }; }, [B.url, local]);
  const p = await ctx.newPage(); p.errors = []; p.dialogs = [];
  p.on('pageerror', e => p.errors.push(e.message)); p.on('dialog', d => { p.dialogs.push(d.message()); d.accept(); });
  p.setDefaultTimeout(6000); await p.goto(B.url + '/'); await p.waitForSelector('#splash', { state: 'detached' });
  return p;
}
async function signup(p, email) {
  await p.click('#lSwitch'); await p.fill('#lEmail', email); await p.fill('#lEmail2', email); await p.fill('#lPass', 'motdepasse'); await p.click('#lGo'); await p.waitForSelector('#kGo');
}
async function cabinet() {     // nouveau compte + nouveau cabinet
  const p = await open(), id = ++n; p.cab = 'Cabinet Test ' + id; p.email = `u${id}@cabinet-test.fr`;
  await signup(p, p.email); await p.click('#sheet .seg [data-t=create]'); await p.waitForSelector('#kCode2');
  await p.fill('#kName', p.cab); await p.fill('#kCode', '123456'); await p.fill('#kCode2', '123456'); await p.fill('#kUser', 'Ana'); await p.click('#kGo');
  await closed(p); await p.waitForFunction(() => S.suppliers.length === 6); return p;
}
async function join(cab) {
  const p = await open(), id = ++n; p.email = `u${id}@cabinet-test.fr`; await signup(p, p.email);
  await p.selectOption('#kPick', cab); await p.fill('#kCode', '123456'); await p.fill('#kUser', 'Bob'); await p.click('#kGo'); await closed(p); return p;
}
const closed = p => p.waitForFunction(() => !document.querySelector('#sheetBg').classList.contains('open'));
const tab = (p, v) => p.click(`#nav [data-v=${v}]`);
async function scan(p, code) { await p.fill('#manualCode', code); await p.click('#manualGo'); await p.waitForSelector('#sheetBg.open'); }
async function mode(p, m) { await tab(p, 'scan'); await p.click(`#view .seg [data-m=${m}]`); }
async function entree(p, code, { name, qty, lot, exp, min, price } = {}) {
  await mode(p, 'in'); await scan(p, code);
  if (name) await p.fill('#pName', name); if (min != null) await p.fill('#pMin', String(min)); if (lot) await p.fill('#pLot', lot); if (exp) await p.fill('#pExp', exp);
  if (price) await p.fill('#pPrice', price); if (qty) await p.fill('#pQty', String(qty)); await p.click('#ok'); await closed(p);
}
async function sortie(p, code, qty = 1) { await mode(p, 'out'); await scan(p, code); await p.fill('#pQty', String(qty)); await p.click('#ok'); await closed(p); }
const dbTotal = (cab, code) => +B.sql(`select coalesce(sum(l.qty),0) from lots l join products p on p.id=l.product_id join clinics c on c.id=p.clinic_id where c.name='${cab}' and p.code='${code}'`);
const dbMoves = cab => B.sql(`select string_agg(qty::text, ',' order by at) from movements m join clinics c on c.id=m.clinic_id where c.name='${cab}'`);
const EAN = '3401234567890', KEY = '03401234567890';

test('Cabinet : création, essai de 14 jours, fournisseurs préremplis, reconnexion', async () => {
  const p = await cabinet();
  assert.equal(await p.textContent('#modePill'), p.cab); assert.match(await p.textContent('#planNote'), /14 jours/);
  await p.reload(); await p.waitForSelector('#splash', { state: 'detached' }); assert.equal(await p.textContent('#modePill'), p.cab); return p;
});
test('Cabinet : mauvais code refusé, bon code accepté, stock partagé', async () => {
  const a = await cabinet(); await entree(a, EAN, { name: 'Gants nitrile M', qty: 5 });
  const b = await open(); const id = ++n; await signup(b, `u${id}@cabinet-test.fr`); await b.selectOption('#kPick', a.cab); await b.fill('#kCode', '000000'); await b.click('#kGo');
  await b.waitForFunction(() => /incorrect/.test(document.querySelector('#toast').textContent));
  await b.fill('#kCode', '123456'); await b.click('#kGo'); await closed(b); await tab(b, 'stock'); assert.match(await b.textContent('#view'), /Gants nitrile M/); return [a, b];
});
test('Cabinet : un cabinet ne voit pas le stock d\'un autre', async () => {
  const a = await cabinet(); await entree(a, EAN, { name: 'Secret A', qty: 5 }); const b = await cabinet();
  assert.equal(await b.evaluate(async () => (await Store.sb.from('products').select('*')).data.length), 0); return [a, b];
});
test('Cabinet : le dernier membre peut supprimer son compte', async () => {
  const p = await cabinet(); await entree(p, EAN, { name: 'Gants', qty: 1 }); await tab(p, 'settings'); await p.click('#cDel'); await p.fill('#dConf', 'SUPPRIMER'); await p.click('#dGo');
  await p.waitForTimeout(1200); assert.equal(B.sql(`select count(*) from auth.users where email='${p.email}'`), '0', 'compte non supprimé : ' + await p.textContent('#toast')); return p;
});
test('Cabinet : essai terminé, lecture seule', async () => {
  const p = await cabinet(); B.sql(`update clinics set trial_ends_at = now() - interval '1 day' where name='${p.cab}'`);
  await p.reload(); await p.waitForSelector('#xCsv'); assert.match(await p.textContent('#sheet'), /essai terminée/);
  assert.ok(await p.evaluate(async () => !!(await Store.sb.from('products').insert({ id: uuid(), name: 'x' })).error)); return p;
});
test('Entrée : GS1 (lot + péremption lus), nom officiel, mouvement enregistré', async () => {
  const p = await cabinet(), exp = day(400); B.names['03661234567899'] = { found: true, name: 'Composite A2', manufacturer: 'Ultradent', source: 'EUDAMED' };
  await mode(p, 'in'); await scan(p, `010366123456789917${yymmdd(exp)}10LOT42`); await p.waitForFunction(() => document.querySelector('#pName').value === 'Composite A2');
  assert.equal(await p.inputValue('#pLot'), 'LOT42'); assert.equal(await p.inputValue('#pExp'), exp); await p.click('#qp'); await p.click('#ok'); await closed(p);
  assert.equal(B.sql(`select l.lot||'|'||l.expiry||'|'||l.qty||'|'||p.manufacturer from lots l join products p on p.id=l.product_id join clinics c on c.id=l.clinic_id where c.name='${p.cab}'`), `LOT42|${exp}|2|Ultradent`);
  await tab(p, 'history'); assert.match(await p.textContent('#view'), /\+2.*Composite A2/s); return p;
});
test('Entrée : HIBC en deux codes (lot d\'abord, puis produit)', async () => {
  const p = await cabinet(); await mode(p, 'in');
  await p.fill('#manualCode', '+$$3' + yymmdd(day(300)) + 'LOTHLC'); await p.click('#manualGo'); await p.waitForFunction(() => /noté/.test(document.querySelector('#toast').textContent));
  await scan(p, '+D123ABC1'); assert.equal(await p.inputValue('#pLot'), 'LOTH'); assert.equal(await p.inputValue('#pExp'), day(300)); return p;
});
test('Entrée : douchette depuis l\'onglet Stock', async () => {
  const p = await cabinet(); await tab(p, 'stock'); await p.keyboard.type(EAN); await p.keyboard.press('Enter'); await p.waitForSelector('#ok'); assert.match(await p.textContent('#sheet .code'), new RegExp(KEY)); return p;
});
test('Entrée : même lot cumulé, lot différent séparé', async () => {
  const p = await cabinet(); await entree(p, EAN, { name: 'Gants', qty: 2, lot: 'A' }); await entree(p, EAN, { qty: 3, lot: 'A' }); await entree(p, EAN, { qty: 1, lot: 'B' });
  assert.equal(await p.evaluate(() => S.lots.map(l => l.lot + l.qty).sort().join()), 'A5,B1'); assert.equal(dbTotal(p.cab, KEY), 6); return p;
});
test('Entrée : double appui sur « Ajouter au stock » compté une seule fois', async () => {
  const p = await cabinet(); await mode(p, 'in'); await scan(p, EAN); await p.fill('#pName', 'Gants'); await p.fill('#pQty', '5'); B.delay = 150;
  await p.evaluate(() => { const b = document.querySelector('#ok'); b.click(); setTimeout(() => b.click(), 40); }); await p.waitForTimeout(2500); B.delay = 0;
  assert.equal(dbTotal(p.cab, KEY), 5); await entree(p, EAN, { qty: 1 });
  await mode(p, 'in'); await scan(p, EAN); await p.fill('#pQty', '5'); B.delay = 150;
  await p.evaluate(() => { const b = document.querySelector('#ok'); b.click(); setTimeout(() => b.click(), 40); }); await p.waitForTimeout(2500); B.delay = 0;
  assert.equal(dbTotal(p.cab, KEY), 11); assert.equal(dbMoves(p.cab), '5,1,5', 'historique'); return p;
});
test('Entrée : coupure réseau entre le produit et le lot, puis nouvel essai', async () => {
  const p = await cabinet(); await mode(p, 'in'); await scan(p, EAN); await p.fill('#pName', 'Gants'); await p.fill('#pQty', '4');
  B.fail = (m, u) => m === 'POST' && /\/lots$/.test(u); await p.click('#ok'); await p.waitForFunction(() => /Erreur/.test(document.querySelector('#toast').textContent) && !document.querySelector('#ok').disabled, null, { timeout: 15000 }); B.fail = null;
  await p.click('#ok'); await p.waitForTimeout(1000); assert.equal(dbTotal(p.cab, KEY), 4, await p.textContent('#toast')); return p;
});
test('Entrée : quantité décimale ramenée à un entier', async () => {
  const p = await cabinet(); await mode(p, 'in'); await scan(p, EAN); await p.fill('#pName', 'Gants'); await p.fill('#pQty', '2.5'); await p.click('#ok'); await p.waitForTimeout(800);
  assert.equal(dbTotal(p.cab, KEY), 2, await p.textContent('#toast')); return p;
});
test('Entrée : prix invalide signalé puis changement de mode', async () => {
  const p = await cabinet(); await mode(p, 'in'); await scan(p, EAN); await p.fill('#pName', 'Gants'); await p.fill('#pPrice', 'abc');
  await p.click('#sheet .seg [data-m=out]'); await p.click('#sheet .seg [data-m=in]'); assert.notEqual(await p.inputValue('#pPrice'), 'NaN'); return p;
});
test('Sortie : lot le plus proche de la péremption d\'abord, à cheval sur deux lots', async () => {
  const p = await cabinet(); await entree(p, EAN, { name: 'Gants', qty: 3, lot: 'TARD', exp: day(300) }); await entree(p, EAN, { qty: 2, lot: 'TOT', exp: day(100) });
  await sortie(p, EAN, 3); assert.equal(await p.evaluate(() => S.lots.map(l => l.lot + l.qty).join()), 'TARD2'); assert.equal(dbTotal(p.cab, KEY), 2);
  assert.equal(B.sql(`select string_agg(lot||qty, ',' order by at) from movements m join clinics c on c.id=m.clinic_id where c.name='${p.cab}' and type='out'`), 'TOT2,TARD1'); return p;
});
test('Sortie : stock insuffisant, stock vide, produit inconnu', async () => {
  const p = await cabinet(); await entree(p, EAN, { name: 'Gants', qty: 2 }); await sortie(p, EAN, 5); assert.match(await p.textContent('#toast'), /－2.*insuffisant/);
  await mode(p, 'out'); await scan(p, EAN); await p.click('#ok'); await p.waitForFunction(() => /Plus aucun/.test(document.querySelector('#toast').textContent)); await p.click('#cancel');
  await scan(p, '4006381333931'); assert.match(await p.textContent('#sheet'), /Produit inconnu/); assert.equal(await p.$('#ok'), null); return p;
});
test('Sortie : deux téléphones en même temps, aucun mouvement perdu', async () => {
  const a = await cabinet(); await entree(a, EAN, { name: 'Gants', qty: 10 }); const b = await join(a.cab);     // B a chargé 10
  await sortie(a, EAN, 3); await sortie(b, EAN, 1); assert.equal(dbTotal(a.cab, KEY), 6, 'sorties 3 + 1 sur 10');
  await entree(a, EAN, { qty: 4 }); assert.equal(dbTotal(a.cab, KEY), 10, 'entrée de 4');
  await sortie(b, EAN, 6); assert.equal(dbTotal(a.cab, KEY), 4, 'sortie de 6 sur un écran périmé'); return [a, b];
});
test('Sortie : lot vidé par un téléphone, réassort oublié par l\'autre', async () => {
  const a = await cabinet(); await entree(a, EAN, { name: 'Gants', qty: 1 }); const b = await join(a.cab); await entree(a, EAN, { qty: 5 });
  await sortie(b, EAN, 1); assert.equal(dbTotal(a.cab, KEY), 5);
  const c = await cabinet(); await entree(c, EAN, { name: 'Gants', qty: 1 }); const d = await join(c.cab); await sortie(c, EAN, 1);
  await entree(d, EAN, { qty: 2 }); assert.equal(dbTotal(c.cab, KEY), 2, 'entrée sur un lot supprimé ailleurs'); return [a, b, c, d];
});
test('Entrée : même nouveau produit scanné sur deux téléphones', async () => {
  const a = await cabinet(), b = await join(a.cab); await entree(a, EAN, { name: 'Gants', qty: 2 });
  await mode(b, 'in'); await scan(b, EAN); await b.fill('#pName', 'Gants'); await b.fill('#pQty', '3'); await b.click('#ok'); await b.waitForTimeout(1200);
  assert.equal(dbTotal(a.cab, KEY), 5, await b.textContent('#toast')); return [a, b];
});
test('Fiche produit : boutons + et −, ajout d\'un lot, suppression', async () => {
  const p = await cabinet(); await entree(p, EAN, { name: 'Gants', qty: 2, lot: 'A' }); await tab(p, 'stock'); await p.click('.drhead'); await p.click('#view .item');
  await p.click('.lotline [data-a="+"]'); await p.waitForFunction(() => /total 3/.test(document.querySelector('#sheet').textContent)); await p.click('.lotline [data-a="-"]'); await p.waitForFunction(() => /total 2/.test(document.querySelector('#sheet').textContent));
  await p.fill('#nLot', 'B'); await p.fill('#nQty', '4'); await p.click('#sv'); await closed(p); assert.equal(dbTotal(p.cab, KEY), 6);
  await p.click('#view .item'); await p.click('#del'); await closed(p); assert.equal(dbTotal(p.cab, KEY), 0); return p;
});
test('Fiche produit : double appui sur « − » retire deux exemplaires, pas plus', async () => {
  const p = await cabinet(); await entree(p, EAN, { name: 'Gants', qty: 5 }); await tab(p, 'stock'); await p.click('.drhead'); await p.click('#view .item'); B.delay = 120;
  await p.evaluate(() => { const b = document.querySelector('.lotline [data-a="-"]'); b.click(); b.click(); }); await p.waitForTimeout(2500); B.delay = 0;
  const out = +B.sql(`select coalesce(sum(qty),0) from movements m join clinics c on c.id=m.clinic_id where c.name='${p.cab}' and type='out'`); assert.equal(dbTotal(p.cab, KEY), 5 - out, `historique : ${out} sorties`); return p;
});
test('Alertes : périmé, bientôt périmé, stock bas, rupture, badge', async () => {
  const p = await cabinet(); await entree(p, EAN, { name: 'Perime', qty: 5, exp: day(-1) }); await entree(p, '4006381333931', { name: 'Bientot', qty: 5, exp: day(30) });
  await entree(p, '5901234123457', { name: 'Limite', qty: 5, exp: day(31) }); await entree(p, '96385074', { name: 'Bas', qty: 2, min: 2 }); await entree(p, '4012345678901', { name: 'Vide', qty: 1 }); await sortie(p, '4012345678901');
  const a = await p.evaluate(() => { const a = computeAlerts(), f = k => a[k].map(x => x.p.name).join(); return [f('expired'), f('soon'), f('low'), a.count]; });
  assert.deepEqual(a, ['Perime', 'Bientot', 'Vide,Bas', 4]); await tab(p, 'alerts'); assert.equal(await p.textContent('#badge'), '4'); assert.match(await p.textContent('#view'), /Rupture de stock/);
  await p.waitForSelector('#ahChart svg'); const h = await p.evaluate(async () => (await Store.sb.rpc('my_alert_history', { p_days: 30 })).data[0]); assert.deepEqual([h.expired, h.soon, h.low], [1, 1, 2]); return p;
});
test('Alertes : à réapprovisionner, recalculé après les sorties d\'un collègue', async () => {
  const p = await cabinet(); await entree(p, EAN, { name: 'Gants', qty: 20 }); B.sql(`update products set created_at = now() - interval '60 days' where clinic_id=(select id from clinics where name='${p.cab}')`);
  await p.evaluate(async () => { await Store.load(); render(); }); assert.equal(await p.evaluate(() => computeAlerts().reorder.length), 0);
  B.sql(`insert into movements(id,at,type,product_id,product_name,qty,clinic_id) select gen_random_uuid(), now()-(g||' days')::interval,'out',p.id,p.name,20,p.clinic_id from products p join clinics c on c.id=p.clinic_id, generate_series(1,3) g where c.name='${p.cab}'`);
  await p.evaluate(async () => { await Store.load(); render(); }); assert.equal(await p.evaluate(() => computeAlerts().reorder.length), 1); return p;
});
test('Commande : liste, ouverture du site, « Commandé », puis réception', async () => {
  const p = await cabinet(); await mode(p, 'in'); await p.fill('#recvSup', 'GACD'); await entree(p, EAN, { name: 'Gants', qty: 1, min: 3, price: '12,50' });
  await tab(p, 'alerts'); await p.click('#shop'); assert.match(await p.textContent('#sheet'), /GACD/); assert.equal(await p.inputValue('.oq'), '5'); assert.match(await p.textContent('#oTot'), /62,50/);
  await p.fill('.oq', '4'); assert.match(await p.textContent('#oTot'), /50,00/); await p.click('[data-site="0"]'); await p.waitForFunction(() => window.__opened); assert.equal(await p.evaluate(() => window.__opened), 'https://www.gacd.fr');
  await p.click('[data-done="0"]'); await p.waitForSelector('.oun'); assert.match(await p.textContent('#sheet'), /En commande \(1\)/); await p.click('#oClose');
  assert.equal(await p.isHidden('#badge'), true); await entree(p, EAN, { qty: 4 }); assert.equal(await p.evaluate(() => S.products[0].ordered_at), null); assert.equal(dbTotal(p.cab, KEY), 5); return p;
});
test('Commande : annulation du statut « en commande », fournisseur manquant', async () => {
  const p = await cabinet(); await entree(p, EAN, { name: 'Gants', qty: 1 }); await tab(p, 'alerts'); await p.click('#shop'); assert.match(await p.textContent('#sheet'), /Fournisseur non renseigné/);
  await p.click('[data-done="0"]'); await p.click('.oun'); await p.waitForSelector('.oq'); assert.equal(await p.evaluate(() => S.products[0].ordered_at), null); return p;
});
test('Commande : passée sur un téléphone, reçue sur un autre', async () => {
  const a = await cabinet(); await entree(a, EAN, { name: 'Gants', qty: 1 }); const b = await join(a.cab);
  await tab(a, 'alerts'); await a.click('#shop'); await a.click('[data-done="0"]'); await a.waitForSelector('.oun'); await entree(b, EAN, { qty: 4 });
  assert.equal(B.sql(`select count(*) from products p join clinics c on c.id=p.clinic_id where c.name='${a.cab}' and ordered_at is not null`), '0', 'toujours « en commande » après réception'); return [a, b];
});
test('Fiche produit : modifications de deux collègues conservées', async () => {
  const a = await cabinet(); await entree(a, EAN, { name: 'Gants', qty: 5, price: '10' }); const b = await join(a.cab);
  for (const [p, f, v] of [[a, '#ePrice', '12,50'], [b, '#eSup', 'GACD']]) { await tab(p, 'stock'); await p.click('.drhead'); await p.click('#view .item'); await p.fill(f, v); await p.click('#sv'); await closed(p); }
  assert.equal(B.sql(`select unit_price||'|'||supplier from products p join clinics c on c.id=p.clinic_id where c.name='${a.cab}'`), '12.50|GACD'); return [a, b];
});
test('Historique : coupure pendant l\'écriture, stock compté une seule fois', async () => {
  const p = await cabinet(); await entree(p, EAN, { name: 'Gants', qty: 5 }); let k = 0; B.fail = (m, u) => m === 'POST' && /\/movements$/.test(u) && ++k === 1;
  await sortie(p, EAN, 2); B.fail = null; assert.equal(dbTotal(p.cab, KEY), 3); assert.equal(dbMoves(p.cab), '5,2'); return p;
});
test('Mode local : entrée, sortie, rechargement', async () => {
  const p = await open({ local: true }); await entree(p, EAN, { name: 'Gants', qty: 3 }); await sortie(p, EAN, 1); await p.reload(); await p.waitForSelector('#splash', { state: 'detached' }); assert.equal(await p.evaluate(() => totalOf(S.products[0].id)), 2); return p;
});
test('Anglais : parcours d\'entrée utilisable', async () => {
  const p = await cabinet(); await p.click('#langBtn'); await p.waitForFunction(() => document.documentElement.lang === 'en' && !document.querySelector('#splash')); await entree(p, EAN, { name: 'Gloves', qty: 2 }); assert.equal(dbTotal(p.cab, KEY), 2); return p;
});

(async () => {
  const only = process.argv[2]; let bad = 0; B = await start(); browser = await chromium.launch();
  try {
    for (const [name, f] of tests.filter(t => !only || new RegExp(only, 'i').test(t[0]))) {
      const before = browser.contexts().length; let e = null, ps = [];
      try { ps = [await f()].flat(); const er = ps.flatMap(p => p.errors); if (er.length) throw new Error('Erreur JavaScript : ' + er[0]); } catch (x) { e = x; }
      B.delay = 0; B.fail = null; console.log((e ? '✗ ' : '✓ ') + name + (e ? '\n    ' + String(e.message).split('\n').slice(0, 6).join('\n    ') : '')); if (e) bad++;
      for (const c of browser.contexts()) await c.close();
    }
  } finally { await browser.close(); B.stop(); }
  console.log(bad ? `${bad} échec(s)` : 'Tout est bon'); process.exit(bad ? 1 : 0);
})();
