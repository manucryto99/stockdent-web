// StockDent — recherche du nom d'un dispositif médical à partir de son UDI-DI
// Source : GUDID (FDA). EUDAMED retiré en v3 : adresse publique en 404 et API officielle sans réponse (test du 08/12/2026).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};
type Hit = { name: string; manufacturer?: string; reference?: string; source: string; di: string };

// Journal de diagnostic (statut HTTP de chaque source) pour la requête en cours
let diag: string[] = [];
async function getJson(url: string, ms = 5000): Promise<any | null> {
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

async function eudamedUi(di: string): Promise<Hit | null> {
  const u = "https://ec.europa.eu/tools/eudamed/api/devices/udiDiData?page=0&pageSize=10&size=10" +
    "&iso2Code=fr&languageIso2Code=fr&primaryDi=" + encodeURIComponent(di);
  const j = await getJson(u);
  const list: any[] = j?.content ?? [];
  const d = list.find((x) => normDi(x.primaryDi) === normDi(di)) ?? null;
  if (!d) return null;
  const name = txt(d.tradeName) || txt(d.deviceName) || txt(d.description);
  if (!name) return null;
  return { name, manufacturer: txt(d.manufacturerName) || undefined, reference: txt(d.reference) || undefined, source: "EUDAMED", di };
}

async function eudamedLake(di: string): Promise<Hit | null> {
  const u = "https://api.datalake.sante.service.ec.europa.eu/eudamed/udi?format=json&api-version=v1.0&PRIMARY_DI=" + encodeURIComponent(di);
  const j = await getJson(u);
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

async function gudid(di: string): Promise<Hit | null> {
  const j = await getJson("https://accessgudid.nlm.nih.gov/api/v3/devices/lookup.json?di=" + encodeURIComponent(di));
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
function variants(code: string): string[] {
  const c = code.trim();
  if (/^\d{14}$/.test(c)) return c.startsWith("0") ? [c, c.slice(1)] : [c];
  if (/^\d{8,13}$/.test(c)) return [c.padStart(14, "0"), c];
  if (c.startsWith("+")) return [c.replace(/^\++/, "")];
  return [c];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let code = new URL(req.url).searchParams.get("code") ?? "";
  if (!code && req.method === "POST") { try { code = (await req.json())?.code ?? ""; } catch { /* corps vide */ } }
  code = String(code).trim();
  if (!code || code.length > 60) {
    return new Response(JSON.stringify({ found: false, error: "code manquant" }), { status: 400, headers: { ...CORS, "Content-Type": "application/json" } });
  }
  const vs = variants(code);
  const t0 = Date.now();
  diag = [];
  const tasks = vs.map((di) => gudid(di).catch(() => null));
  const results = await Promise.all(tasks);
  const hit: Hit | null = results.find((r) => r) ?? null;
  console.log(JSON.stringify({ code, variants: vs, found: !!hit, source: hit?.source ?? null,
    http: diag, ms: Date.now() - t0 }));
  const debug = new URL(req.url).searchParams.get("debug") === "1";
  return new Response(JSON.stringify(hit ? { found: true, ...hit, ...(debug ? { http: diag } : {}) } : { found: false, ...(debug ? { http: diag } : {}) }), {
    headers: { ...CORS, "Content-Type": "application/json" },
  });
});
