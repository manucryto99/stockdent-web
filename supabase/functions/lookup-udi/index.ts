// StockDent — recherche du nom d'un dispositif médical à partir de son UDI-DI
// Sources interrogées en parallèle, par ordre de priorité : EUDAMED via BEUDAMED (clé BEUDAMED_API_KEY),
// EUDAMED datalake (API publique, en panne sur /udi depuis le 08/12/2026), puis GUDID (FDA).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Cache des noms officiels (table official_names, écrite uniquement ici avec la clé de service)
const SB_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
async function cache(code: string, hit: Hit | null, reliable: boolean) {
  if (!SB_URL || !SB_KEY) return;
  if (!hit && !reliable) return; // une source n'a pas répondu : on ne mémorise pas un « introuvable »
  const h = { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": "application/json" };
  try {
    const cur = await fetch(SB_URL + "/rest/v1/official_names?select=source,found&code=eq." + encodeURIComponent(code), { headers: h });
    const row = cur.ok ? (await cur.json())[0] : null;
    if (row?.found && row.source === "StockDent (validé)") return; // nom corrigé par l'administrateur : prioritaire
    await fetch(SB_URL + "/rest/v1/official_names?on_conflict=code", {
      method: "POST", headers: { ...h, Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ code, found: !!hit, name: hit?.name ?? null, manufacturer: hit?.manufacturer ?? null,
        reference: hit?.reference ?? null, source: hit?.source ?? "EUDAMED + GUDID", checked_at: new Date().toISOString() }),
    });
  } catch (e) { console.warn("cache", e); }
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};
type Hit = { name: string; manufacturer?: string; reference?: string; source: string; di: string };

// Journal de diagnostic (statut HTTP de chaque source), propre à chaque requête
async function getJson(diag: string[], url: string, ms = 5000): Promise<any | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  const host = new URL(url).hostname.split(".").slice(-3).join(".");
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: "application/json", "User-Agent": "StockDent/1.0" } });
    diag.push(host + ":" + r.status);
    if (!r.ok) return null;
    return await r.json();
  } catch (e) { diag.push(host + ":" + ((e as Error)?.name === "AbortError" ? "timeout" : "erreur")); return null; }
  finally { clearTimeout(t); }
}

// Texte d'un champ EUDAMED (chaîne, ou objet multilingue)
function txt(v: any): string {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number") return String(v).trim();
  if (Array.isArray(v)) {
    const pick = v.find((x) => /fr/i.test(JSON.stringify(x?.language ?? x?.lang ?? ""))) ??
      v.find((x) => /en/i.test(JSON.stringify(x?.language ?? x?.lang ?? ""))) ?? v[0];
    return txt(pick?.text ?? pick?.value ?? pick);
  }
  if (typeof v === "object") return txt(v.texts ?? v.text ?? v.value ?? v.name ?? "");
  return "";
}

// Cherche récursivement la première valeur dont la clé correspond
function findKey(o: any, re: RegExp, depth = 0): any {
  if (!o || typeof o !== "object" || depth > 6) return undefined;
  for (const [k, v] of Object.entries(o)) if (re.test(k) && txt(v)) return v;
  for (const v of Object.values(o)) { const r = findKey(v, re, depth + 1); if (r !== undefined) return r; }
  return undefined;
}
const normDi = (s: string) => String(s ?? "").replace(/^\++/, "").trim().toUpperCase();

async function eudamedLake(diag: string[], di: string): Promise<Hit | null> {
  const u = "https://api.datalake.sante.service.ec.europa.eu/eudamed/udi?format=json&api-version=v1.0&PRIMARY_DI=" + encodeURIComponent(di);
  const j = await getJson(diag, u, 4000);
  if (!j) return null;
  const rows: any[] = Array.isArray(j) ? j : (j.value ?? j.data ?? j.items ?? j.results ?? [j]);
  for (const r of rows) {
    const name = txt(findKey(r, /^trade.?name$/i)) || txt(findKey(r, /^device.?name$/i));
    if (name) {
      return { name, manufacturer: txt(findKey(r, /(manufacturer|mf).*name/i)) || undefined,
        reference: txt(findKey(r, /^reference$/i)) || undefined, source: "EUDAMED", di };
    }
  }
  return null;
}

// BEUDAMED (relais EUDAMED, compte OpenRegulatory) : 1 crédit par appel, 1 000 crédits/mois en offre gratuite
const BEU_KEY = Deno.env.get("BEUDAMED_API_KEY") ?? "";
async function beudamedRaw(di: string, ms = 5000): Promise<{ status: number | string; json: any }> {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch("https://beudamed.com/api/v1/eudamed_devices/" + encodeURIComponent(di), {
      signal: ctl.signal, headers: { Accept: "application/json", Authorization: "Bearer " + BEU_KEY, "User-Agent": "StockDent/1.0" } });
    let json: any = null; try { json = await r.json(); } catch { /* corps vide */ }
    return { status: r.status, json };
  } catch (e) { return { status: (e as Error)?.name === "AbortError" ? "timeout" : "erreur", json: null }; }
  finally { clearTimeout(t); }
}
async function beudamed(diag: string[], di: string): Promise<Hit | null> {
  if (!BEU_KEY) return null;
  const { status, json } = await beudamedRaw(di);
  diag.push("beudamed.com:" + status);
  if (status !== 200 || !json) return null;
  const j = json.data ?? json;
  // Champs normalisés : name (nom commercial), manufacturer_name, reference ; secours : tradeName du dossier EUDAMED brut
  const name = txt(j.name) || txt(findKey(j.raw, /^trade.?names?$/i));
  if (!name) return null;
  return { name, manufacturer: txt(j.manufacturer_name) || undefined, reference: txt(j.reference) || undefined, source: "EUDAMED", di };
}

async function gudid(diag: string[], di: string): Promise<Hit | null> {
  const j = await getJson(diag, "https://accessgudid.nlm.nih.gov/api/v3/devices/lookup.json?di=" + encodeURIComponent(di));
  const d = j?.gudid?.device;
  if (!d) return null;
  const brand = String(d.brandName ?? "").trim();
  let desc = String(d.deviceDescription ?? "").trim();
  // Description générique (ex. « Agent, tooth bonding resin ») : on la préfixe par la marque
  if (brand && desc && !desc.toLowerCase().includes(brand.toLowerCase().replace(/[™®]/g, "").split(" ")[0])) desc = brand + " – " + desc;
  const short = [brand, d.versionModelNumber].filter(Boolean).join(" ").trim();
  const name = (desc && desc.length <= 90 ? desc : (desc ? desc.slice(0, 87).replace(/[ ,;-]+\S*$/, "") + "…" : "")) || short;
  if (!name) return null;
  return { name, manufacturer: d.companyName || undefined, reference: d.catalogNumber || undefined, source: "GUDID (FDA)", di };
}

// Variantes du DI à essayer : GTIN-14 et GTIN-13 ; HIBC sans « + »
// Contrôle de disponibilité : chaque base est interrogée avec un produit de référence qu'elle connaît
async function probe(name: string, url: string, isOk: (j: any) => boolean) {
  const t0 = Date.now(); const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: "application/json", "User-Agent": "StockDent/1.0" } });
    let ok = false; if (r.ok) { try { ok = isOk(await r.json()); } catch { ok = false; } }
    return { name, ok, http: r.status, ms: Date.now() - t0 };
  } catch (e) {
    return { name, ok: false, http: (e as Error)?.name === "AbortError" ? "délai dépassé" : "injoignable", ms: Date.now() - t0 };
  } finally { clearTimeout(t); }
}
async function status() {
  const [eudamed, gudidS, beu] = await Promise.all([
    probe("EUDAMED", "https://api.datalake.sante.service.ec.europa.eu/eudamed/udi?format=json&api-version=v1.0&PRIMARY_DI=06958481466379",
      (j) => (Array.isArray(j?.value) ? j.value : []).length > 0),
    probe("GUDID (FDA)", "https://accessgudid.nlm.nih.gov/api/v3/devices/lookup.json?di=30605861009653", (j) => !!j?.gudid?.device),
    BEU_KEY ? (async () => { const t0 = Date.now(); const r = await beudamedRaw("06958481466379", 6000);
      return { name: "BEUDAMED (EUDAMED)", ok: r.status === 200, http: r.status === 402 ? "quota atteint" : r.status === 401 ? "clé refusée" : r.status, ms: Date.now() - t0 }; })() : Promise.resolve(null),
  ]);
  return { checked_at: new Date().toISOString(), sources: [eudamed, gudidS, beu].filter(Boolean) };
}

function variants(code: string): string[] {
  const c = code.trim();
  if (/^\d{14}$/.test(c)) return c.startsWith("0") ? [c, c.slice(1)] : [c];
  if (/^\d{8,13}$/.test(c)) return [c.padStart(14, "0"), c];
  if (c.startsWith("+")) return [c.replace(/^\++/, "")];
  return [c];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (new URL(req.url).searchParams.get("status") === "1") {
    const st = await status();
    console.log(JSON.stringify({ status: st }));
    return new Response(JSON.stringify(st), { headers: { ...CORS, "Content-Type": "application/json" } });
  }
  let code = new URL(req.url).searchParams.get("code") ?? "";
  if (!code && req.method === "POST") { try { code = (await req.json())?.code ?? ""; } catch { /* corps vide */ } }
  code = String(code).trim();
  if (!code || code.length > 60) {
    return new Response(JSON.stringify({ found: false, error: "code manquant" }), { status: 400, headers: { ...CORS, "Content-Type": "application/json" } });
  }
  const vs = variants(code);
  const t0 = Date.now();
  const diag: string[] = [];
  const results = await Promise.all([
    beudamed(diag, vs[0]).catch(() => null),
    ...vs.map((di) => eudamedLake(diag, di).catch(() => null)),
    ...vs.map((di) => gudid(diag, di).catch(() => null)),
  ]);
  const hit: Hit | null = results.find((r) => r) ?? null;
  // Fiable = aucune base en délai dépassé / erreur réseau / erreur serveur (le 404 d'EUDAMED /udi est ignoré tant qu'il est en panne)
  const reliable = !diag.some((d) => (/timeout|erreur|:5\d\d$/.test(d) || /beudamed.*:40[12]$/.test(d)) && !/europa/.test(d));
  await cache(code, hit, reliable);
  console.log(JSON.stringify({ code, variants: vs, found: !!hit, source: hit?.source ?? null,
    http: diag, ms: Date.now() - t0 }));
  const debug = new URL(req.url).searchParams.get("debug") === "1";
  return new Response(JSON.stringify(hit ? { found: true, ...hit, ...(debug ? { http: diag } : {}) } : { found: false, ...(debug ? { http: diag } : {}) }), {
    headers: { ...CORS, "Content-Type": "application/json" },
  });
});
