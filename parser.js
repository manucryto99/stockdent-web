/* StockDent — décodage des codes UDI (GS1 et HIBC) */
(function (root) {
  'use strict';
  const GS = '\u001d';

  // AI GS1 à longueur fixe (longueur des données, hors AI)
  const FIXED2 = { '00': 18, '01': 14, '02': 14, '11': 6, '12': 6, '13': 6, '15': 6, '16': 6, '17': 6, '20': 2 };
  const VAR2 = ['10', '21', '22', '30', '37', '90', '91', '92', '93', '94', '95', '96', '97', '98', '99'];
  const VAR3 = ['235', '240', '241', '242', '243', '250', '251', '253', '254', '400', '401', '403'];
  const FIXED4 = { '7003': 10 };

  function lastDayOfMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function iso(y, m, d) { return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }
  function validYMD(y, m, d) { return m >= 1 && m <= 12 && d >= 1 && d <= lastDayOfMonth(y, m); }

  // YYMMDD (DD=00 -> dernier jour du mois)
  function gs1Date(s) {
    if (!/^\d{6}$/.test(s)) return null;
    const y = 2000 + +s.slice(0, 2), m = +s.slice(2, 4); let d = +s.slice(4, 6);
    if (d === 0 && m >= 1 && m <= 12) d = lastDayOfMonth(y, m);
    return validYMD(y, m, d) ? iso(y, m, d) : null;
  }
  function julian(yy, jjj) {
    const y = 2000 + +yy, n = +jjj;
    if (n < 1 || n > 366) return null;
    const dt = new Date(Date.UTC(y, 0, n));
    return iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }

  function readAI(s, i) {
    const a2 = s.substr(i, 2), a3 = s.substr(i, 3), a4 = s.substr(i, 4);
    if (FIXED2[a2] !== undefined) return { ai: a2, len: FIXED2[a2] };
    if (VAR2.includes(a2)) return { ai: a2, len: 0 };
    if (VAR3.includes(a3)) return { ai: a3, len: 0 };
    if (/^3[1-6]\d\d$/.test(a4)) return { ai: a4, len: 6 };
    if (FIXED4[a4] !== undefined) return { ai: a4, len: FIXED4[a4] };
    if (/^8\d{3}$/.test(a4)) return { ai: a4, len: 0 };
    return null;
  }

  function parseGs1Raw(s) {
    const out = {};
    let i = 0;
    while (i < s.length) {
      if (s[i] === GS) { i++; continue; }
      const h = readAI(s, i);
      if (!h) break;
      i += h.ai.length;
      let v;
      if (h.len) { v = s.substr(i, h.len); i += h.len; }
      else {
        let j = s.indexOf(GS, i); if (j < 0) j = s.length;
        v = s.slice(i, j); i = j;
        // Séparateur GS perdu par certains lecteurs : récupérer un (17)AAMMJJ en fin de champ
        const m = v.match(/^(.+?)17(\d{6})$/);
        if (m && !out['17'] && gs1Date(m[2])) { v = m[1]; out['17'] = m[2]; }
      }
      out[h.ai] = v;
    }
    return out;
  }

  function parseGs1Paren(s) {
    const out = {}; const re = /\((\d{2,4})\)([^(]*)/g; let m;
    while ((m = re.exec(s))) out[m[1]] = m[2].replace(new RegExp(GS, 'g'), '').trim();
    return out;
  }

  function fromGs1(ais, raw) {
    const gtin = ais['01'] || ais['02'] || null;
    return {
      raw, type: 'GS1', key: gtin, gtin,
      lot: ais['10'] || null,
      expiry: ais['17'] ? gs1Date(ais['17']) : null,
      serial: ais['21'] || null,
      ref: ais['240'] || null,
      ok: !!gtin
    };
  }

  function hibcSecondary(d) {
    const r = { lot: null, expiry: null, serial: null, qty: null };
    const parts = d.split('/');
    let s = parts[0];
    if (s.startsWith('$$')) {
      s = s.slice(2);
      if (s[0] === '8') { r.qty = +s.substr(1, 2); s = s.slice(3); }
      else if (s[0] === '9') { r.qty = +s.substr(1, 5); s = s.slice(6); }
      let isSerial = false;
      if (s[0] === '+') { isSerial = true; s = s.slice(1); }
      const f = s[0]; let rest = s;
      if (f === '2') { const t = s.substr(1, 6); r.expiry = gs1Date(t.slice(4, 6) + t.slice(0, 2) + t.slice(2, 4)); rest = s.slice(7); }
      else if (f === '3') { r.expiry = gs1Date(s.substr(1, 6)); rest = s.slice(7); }
      else if (f === '4') { r.expiry = gs1Date(s.substr(1, 6)); rest = s.slice(9); }
      else if (f === '5') { r.expiry = julian(s.substr(1, 2), s.substr(3, 3)); rest = s.slice(6); }
      else if (f === '6') { r.expiry = julian(s.substr(1, 2), s.substr(3, 3)); rest = s.slice(8); }
      else if (f === '7') { rest = s.slice(1); }
      else if (/^\d{4}/.test(s)) { r.expiry = gs1Date(s.substr(2, 2) + s.substr(0, 2) + '00'); rest = s.slice(4); }
      if (isSerial) r.serial = rest || null; else r.lot = rest || null;
    } else if (s.startsWith('$+')) { r.serial = s.slice(2) || null; }
    else if (s.startsWith('$')) { r.lot = s.slice(1) || null; }
    else if (/^\d{5}/.test(s)) { r.expiry = julian(s.substr(0, 2), s.substr(2, 3)); r.lot = s.slice(5) || null; }
    // Données supplémentaires : /14D = péremption AAAAMMJJ, /S = série
    for (const p of parts.slice(1)) {
      if (/^14D\d{8}/.test(p)) {
        const y = +p.substr(3, 4), m = +p.substr(7, 2), dd = +p.substr(9, 2);
        if (validYMD(y, m, dd)) r.expiry = iso(y, m, dd);
      } else if (p.startsWith('S') && !r.serial) r.serial = p.slice(1);
    }
    return r;
  }

  function parseHibc(raw, s) {
    s = s.replace(/^\+/, '');
    let primary = null, sec = null;
    const slash = s.indexOf('/');
    // LIC (code étiqueteur) : 1 lettre puis 3 caractères alphanumériques (ex. D047, DIVO, EKUR)
    if (/^[A-Z][A-Z0-9]{3}/.test(s) && !s.startsWith('$')) {
      if (slash >= 0) { primary = s.slice(0, slash); sec = s.slice(slash + 1, -1); }
      else {
        // clé de contrôle modulo 43 : on ne la retire que si elle est valide (sinon code saisi sans clé)
        const CH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%';
        const body = '+' + s.slice(0, -1);
        const ok = CH[[...body].reduce((a, ch) => a + Math.max(0, CH.indexOf(ch)), 0) % 43] === s.slice(-1);
        primary = ok ? s.slice(0, -1) : s;
      }
    } else {
      // code secondaire seul : caractère de lien + clé de contrôle en fin
      sec = s.slice(0, -2);
    }
    const r = sec ? hibcSecondary(sec) : {};
    return {
      raw, type: 'HIBC', key: primary ? '+' + primary : null, gtin: null,
      lot: r.lot || null, expiry: r.expiry || null, serial: r.serial || null, ref: null,
      secondaryOnly: !primary, ok: !!primary || !!(r.lot || r.expiry)
    };
  }

  function parseCode(input) {
    const raw = String(input || '');
    let s = raw.trim().replace(/^\][A-Za-z]\d/, '');   // identifiant de symbologie (]d2, ]C1…)
    if (s.startsWith(GS)) s = s.slice(1);
    // HIBC lu par un lecteur Code 39 en mode « Full ASCII » : « +E » devient « e »
    if (/^[a-z][A-Z0-9]{3}[A-Z0-9$/.\- ]*$/.test(s)) s = '+' + s[0].toUpperCase() + s.slice(1);
    if (/^\(\d{2,4}\)/.test(s)) return fromGs1(parseGs1Paren(s), raw);
    if (s.startsWith('+') || s.startsWith('*+')) return parseHibc(raw, s.replace(/^\*|\*$/g, ''));
    if (/^\d{8}$|^\d{12,14}$/.test(s)) {
      const g = s.padStart(14, '0');
      return { raw, type: 'EAN', key: g, gtin: g, lot: null, expiry: null, serial: null, ref: null, ok: true };
    }
    if (/^(01|02)\d{14}/.test(s)) return fromGs1(parseGs1Raw(s), raw);
    if (/^https?:\/\//i.test(s)) {           // GS1 Digital Link : https://…/01/GTIN/10/LOT?17=AAMMJJ
      const m = s.match(/\/01\/(\d{14})/);
      if (m) {
        const ais = { '01': m[1] };
        const l = s.match(/\/10\/([^/?#]+)/); if (l) ais['10'] = decodeURIComponent(l[1]);
        const e = s.match(/[?&]17=(\d{6})/); if (e) ais['17'] = e[1];
        return fromGs1(ais, raw);
      }
    }
    return { raw, type: 'AUTRE', key: s || null, gtin: null, lot: null, expiry: null, serial: null, ref: null, ok: !!s };
  }

  const api = { parseCode, gs1Date };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.StockParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
