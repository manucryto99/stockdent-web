// StockDent — prix indicatifs trouvés sur le web pour un produit (code-barres + nom)
// Sources : Google Shopping via Serper.dev (clé SERPER_API_KEY), sinon recherche web Tavily (clé TAVILY_API_KEY).
// Les résultats sont mis en cache 90 jours dans la table web_prices (partagée : ce sont des prix publics).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SB_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SERPER = Deno.env.get("SERPER_API_KEY") ?? "";
const TAVILY = Deno.env.get("TAVILY_API_KEY") ?? "";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};
const DB = { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": "application/json" };
type Offer = { price: number; seller: string; title: string; url?: string };
type Used = { serper: number; tavily: number };

// « 24,90 € », « €24.90 », « 1 245,00 € », « 24.90 EUR », « €1,245.00 »
function parseEuro(s: string): number | null {
  if (!s || !/€|eur/i.test(s)) return null;
  const n = s.replace(/\u00a0|\u202f/g, " ");
  const en = n.match(/\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?/);
  if (en) { const v = parseFloat(en[0].replace(/,/g, "")); return v > 0 && v < 100000 ? Math.round(v * 100) / 100 : null; }
  const m = n.match(/(\d{1,3}(?:[ .]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)/);
  if (!m) return null;
  let t = m[1];
  if (/,\d{1,2}$/.test(t)) t = t.replace(/[ .]/g, "").replace(",", ".");
  else t = t.replace(/[ ,](?=\d{3}\b)/g, "");
  const v = Math.round(parseFloat(t) * 100) / 100;
  return v > 0 && v < 100000 ? v : null;
}
// Correspondance stricte entre le nom du produit et le titre d'une offre (Google renvoie souvent des produits sans rapport)
const STOP = new Set(["de", "du", "la", "le", "les", "des", "et", "en", "pour", "avec", "the", "and", "for", "with", "of", "pk", "pcs", "pieces", "piece", "refill", "kit", "pack", "lot", "x"]);
const norm = (s: string) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[™®©]/g, "");
const toks = (s: string) => [...new Set(norm(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !STOP.has(w)))];
// Partie utile du nom : « Marque Produit – description longue » → « Marque Produit »
function core(name: string) { const c = (name || "").split(/\s[–—-]\s/)[0].trim(); return toks(c).length >= 2 ? c : name; }
function matches(name: string, title: string) {
  const N = toks(core(name)); if (!N.length) return false;
  const T = new Set(toks(title)), flat = norm(title).replace(/[^a-z0-9]/g, "");
  const hit = (w: string) => T.has(w) || (w.length >= 4 && flat.includes(w)) || (w.length >= 5 && w.endsWith("s") && T.has(w.slice(0, -1)));
  // Les références (mots avec chiffres, ex. 6550a2, b32) doivent toutes figurer dans le titre
  const qty = (w: string) => /^\d+(pk|pcs|x|g|ml|mg|mm|er)$/.test(w);
  if (N.some((w) => /\d/.test(w) && /[a-z]/.test(w) && w.length >= 3 && !qty(w) && !hit(w))) return false;
  const common = N.filter(hit).length;
  return common >= Math.min(2, N.length) && common / N.length >= 0.6;
}
async function post(url: string, headers: Record<string, string>, body: unknown, ms = 8000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: ctl.signal }); return r.ok ? await r.json() : { _status: r.status }; }
  catch { return null; } finally { clearTimeout(t); }
}

async function serper(q: string, u: Used): Promise<Offer[]> {
  u.serper++;
  const j = await post("https://google.serper.dev/shopping", { "X-API-KEY": SERPER }, { q, gl: "fr", hl: "fr", num: 20 });
  return (j?.shopping ?? []).map((x: any) => ({ price: parseEuro(String(x.price ?? "")), seller: x.source ?? "", title: x.title ?? "", url: x.link }))
    .filter((o: any) => o.price != null);
}
async function tavily(q: string, u: Used): Promise<Offer[]> {
  u.tavily++;
  const j = await post("https://api.tavily.com/search", { Authorization: "Bearer " + TAVILY }, { query: q, search_depth: "basic", max_results: 8, country: "france" });
  const out: Offer[] = [];
  for (const r of j?.results ?? []) {
    const text = String(r.content ?? ""); const m = text.match(/\d[\d .\u00a0\u202f]*[.,]\d{2}\s*€|€\s*\d[\d .,]*/);
    const p = m ? parseEuro(m[0]) : null;
    if (p != null) out.push({ price: p, seller: new URL(r.url).hostname.replace(/^www\./, ""), title: r.title ?? "", url: r.url });
  }
  return out;
}
// Une offre par vendeur (la moins chère), écarte les valeurs aberrantes, garde la médiane
function summarize(offers: Offer[]) {
  const best = new Map<string, Offer>();
  for (const o of offers) { const k = (o.seller || o.url || "").toLowerCase(); if (!best.has(k) || best.get(k)!.price > o.price) best.set(k, o); }
  let list = [...best.values()].sort((a, b) => a.price - b.price);
  if (!list.length) return { price: null, offers: [] };
  const med = (l: Offer[]) => l.length % 2 ? l[(l.length - 1) / 2].price : (l[l.length / 2 - 1].price + l[l.length / 2].price) / 2;
  const m0 = med(list); list = list.filter((o) => o.price >= m0 / 3 && o.price <= m0 * 3);
  return { price: Math.round(med(list) * 100) / 100, offers: list.slice(0, 6) };
}
async function lookup(code: string, name: string, u: Used) {
  const ean = /^\d{14}$/.test(code) && code.startsWith("0") ? code.slice(1) : code.replace(/^\+/, "");
  let offers: Offer[] = []; let query = "";
  if (!name || !toks(core(name)).length) return { price: null, offers: [], query: "" };   // sans nom, impossible de vérifier les offres
  const q = core(name);
  if (SERPER) { query = q; offers = (await serper(q, u)).filter((o) => matches(name, o.title)); }
  if (!offers.length && TAVILY) {
    query = `${q} prix`; offers = (await tavily(query, u)).filter((o) => matches(name, o.title));
    if (!offers.length && /^\d{8,14}$/.test(ean)) { query = `"${ean}"`; offers = (await tavily(query, u)).filter((o) => matches(name, o.title)); }
  }
  return { ...summarize(offers), query };
}

// Compteur quotidien des requêtes envoyées (table api_usage)
async function record(u: Used) {
  const day = new Date().toISOString().slice(0, 10);
  for (const p of ["serper", "tavily"] as const) {
    if (!u[p]) continue;
    const r = await fetch(`${SB_URL}/rest/v1/api_usage?select=n&day=eq.${day}&provider=eq.${p}`, { headers: DB });
    const cur = r.ok ? ((await r.json())[0]?.n ?? 0) : 0;
    await fetch(SB_URL + "/rest/v1/api_usage?on_conflict=day,provider", { method: "POST", headers: { ...DB, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ day, provider: p, n: cur + u[p] }) }).catch(() => {});
  }
}
async function getJson(url: string, headers: Record<string, string>) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
  try { const r = await fetch(url, { headers, signal: ctl.signal }); return r.ok ? await r.json() : { _status: r.status }; } catch { return null; } finally { clearTimeout(t); }
}
// Tableau de bord administrateur : quotas restants chez Serper / Tavily + compteur interne
async function usage(req: Request) {
  const adm = await fetch(SB_URL + "/rest/v1/rpc/is_platform_admin", { method: "POST", headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "", Authorization: req.headers.get("Authorization") ?? "", "Content-Type": "application/json" }, body: "{}" });
  if (!adm.ok || (await adm.json()) !== true) return { error: "forbidden" };
  const [sa, ta, rows, wp] = await Promise.all([
    SERPER ? getJson("https://google.serper.dev/account", { "X-API-KEY": SERPER }) : null,
    TAVILY ? getJson("https://api.tavily.com/usage", { Authorization: "Bearer " + TAVILY }) : null,
    fetch(SB_URL + "/rest/v1/api_usage?select=day,provider,n&order=day", { headers: DB }).then((r) => r.ok ? r.json() : []),
    fetch(SB_URL + "/rest/v1/web_prices?select=price", { headers: DB }).then((r) => r.ok ? r.json() : []),
  ]);
  const month = new Date().toISOString().slice(0, 7), today = new Date().toISOString().slice(0, 10);
  const sum = (p: string, f: (d: string) => boolean) => rows.filter((r: any) => r.provider === p && f(r.day)).reduce((a: number, r: any) => a + r.n, 0);
  const num = (v: unknown) => typeof v === "number" ? v : (typeof v === "string" && v.trim() !== "" && !isNaN(+v) ? +v : null);
  return {
    serper: { key: !!SERPER, balance: num(sa?.balance ?? sa?.credits ?? sa?.creditsLeft), status: sa?._status ?? null, fields: sa && typeof sa === "object" ? Object.fromEntries(Object.entries(sa).filter(([, v]) => typeof v === "number")) : null,
      used_total: sum("serper", () => true), used_month: sum("serper", (d) => d.startsWith(month)), used_today: sum("serper", (d) => d === today) },
    tavily: { key: !!TAVILY, plan: ta?.account?.current_plan ?? null, used: num(ta?.account?.plan_usage ?? ta?.key?.usage), limit: num(ta?.account?.plan_limit ?? ta?.key?.limit), status: ta?._status ?? null,
      used_month: sum("tavily", (d) => d.startsWith(month)), used_today: sum("tavily", (d) => d === today) },
    days: rows.filter((r: any) => r.day >= new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10)),
    cache: { codes: wp.length, found: wp.filter((r: any) => r.price != null).length },
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
  if (new URL(req.url).searchParams.get("status") === "1") return json({ serper: !!SERPER, tavily: !!TAVILY });
  if (new URL(req.url).searchParams.get("usage") === "1") return json(await usage(req));
  if (!SERPER && !TAVILY) return json({ error: "no_key", results: [] });
  let items: { code: string; name?: string }[] = [];
  try { items = ((await req.json())?.items ?? []).slice(0, 25); } catch { return json({ error: "bad_request" }, 400); }
  items = items.filter((i) => i && typeof i.code === "string" && i.code.length <= 60);
  const codes = [...new Set(items.map((i) => i.code))];
  // Cache (90 jours ; 30 jours pour un « introuvable »)
  const cached = new Map<string, any>();
  if (codes.length) {
    const r = await fetch(SB_URL + "/rest/v1/web_prices?select=code,price,offers,checked_at&code=in.(" + codes.map((c) => '"' + c.replace(/"/g, "") + '"').join(",") + ")", { headers: DB });
    for (const row of r.ok ? await r.json() : []) {
      const age = (Date.now() - new Date(row.checked_at).getTime()) / 864e5;
      if (age < (row.price == null ? 30 : 90)) cached.set(row.code, row);
    }
  }
  const results = []; const used: Used = { serper: 0, tavily: 0 };
  for (const it of items) {
    let row = cached.get(it.code);
    if (!row) {
      const f = await lookup(it.code, it.name ?? "", used);
      row = { code: it.code, price: f.price, offers: f.offers, query: f.query, checked_at: new Date().toISOString() };
      await fetch(SB_URL + "/rest/v1/web_prices?on_conflict=code", { method: "POST", headers: { ...DB, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(row) }).catch(() => {});
      cached.set(it.code, row);
    }
    results.push({ code: it.code, price: row.price == null ? null : +row.price, offers: row.offers ?? [] });
  }
  await record(used);
  console.log(JSON.stringify({ used, asked: items.length, found: results.filter((r) => r.price != null).length }));
  return json({ results });
});
