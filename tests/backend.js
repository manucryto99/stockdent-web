/* Faux Supabase local : vrai PostgreSQL + vraies migrations + PostgREST ; Auth et fonctions Edge simulées.
   Aucune connexion au projet Supabase de production. */
'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { execFileSync, spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), SECRET = 'secret-de-test-local-0123456789abcdef', PG = 5499, REST = 5498, PORT = 5497;
const bin = process.env.PG_BIN || '/usr/lib/postgresql/16/bin', POSTGREST = process.env.POSTGREST || 'postgrest';
const MIGRATIONS = ['../schema', 'multicabinet', 'admin', 'v16', 'v17', 'v171', 'v18', 'v22', 'v24', 'v25', 'v26', 'v27', 'v28', 'v29', 'v30', 'v31', 'v32', 'v33', 'v34'];
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = u => { const h = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }); return h + '.' + crypto.createHmac('sha256', SECRET).update(h).digest('base64url'); };
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };

async function start() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stockdent-pg-'));
  // PostgreSQL refuse de tourner en root : on passe par l'utilisateur postgres si besoin
  const asPg = process.getuid() === 0 ? (c, a) => ['runuser', ['-u', 'postgres', '--', c, ...a]] : (c, a) => [c, a];
  if (process.getuid() === 0) execFileSync('chown', ['postgres', dir]);
  const run = (c, a) => { const [x, y] = asPg(c, a); return execFileSync(x, y, { cwd: '/', stdio: ['ignore', 'ignore', 'inherit'] }); };
  run(bin + '/initdb', ['-D', dir + '/d', '-U', 'postgres', '-A', 'trust', '--locale=C.UTF-8', '-E', 'UTF8']);
  run(bin + '/pg_ctl', ['-D', dir + '/d', '-w', '-l', dir + '/log', '-o', `-p ${PG} -k ${dir} -c fsync=off`, 'start']);
  const sql = q => execFileSync('psql', ['-h', '127.0.0.1', '-p', PG, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt'], { input: q, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  sql(fs.readFileSync(path.join(__dirname, 'stub.sql'), 'utf8'));
  for (const m of MIGRATIONS) {
    const f = path.join(ROOT, 'supabase', m + '.sql'); if (!fs.existsSync(f)) continue;
    sql(fs.readFileSync(f, 'utf8').replace(/^.*(pg_cron|cron\.schedule).*$/gm, ''));     // pg_cron n'existe que chez Supabase
  }
  const rest = spawn(POSTGREST, [], { env: { ...process.env, PGRST_DB_URI: `postgres://authenticator@127.0.0.1:${PG}/postgres`, PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: SECRET, PGRST_SERVER_PORT: String(REST), PGRST_DB_MAX_ROWS: '1000', PGRST_LOG_LEVEL: 'crit' }, stdio: 'ignore' });

  const B = { url: `http://localhost:${PORT}`, sql, delay: 0, fail: null, names: {}, calls: [] };   // fail(req) → true : simule une coupure réseau
  const session = u => ({ access_token: jwt(u), refresh_token: u.id, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated' } });
  const q = s => "'" + String(s).replace(/'/g, "''") + "'";
  const user = w => { const r = sql(`select row_to_json(u) from auth.users u where ${w}`); return r ? JSON.parse(r) : null; };
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, B.url), chunks = []; for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
    const json = (s, o) => { res.writeHead(s, { ...cors, 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    const api = /^\/(rest|auth|functions)\/v1/.test(u.pathname);
    if (api && req.method === 'OPTIONS') return json(200, {});
    if (api) {
      B.calls.push(req.method + ' ' + u.pathname);
      if (B.delay) await new Promise(r => setTimeout(r, B.delay));
      if (B.fail && B.fail(req.method, u.pathname)) return req.socket.destroy();
    }
    const d = () => { try { return JSON.parse(body); } catch { return {}; } };
    if (u.pathname.startsWith('/rest/v1')) {
      const h = { ...req.headers }; delete h.host; delete h.connection; if (!/^Bearer ey/.test(h.authorization || '')) delete h.authorization;
      const p = http.request({ port: REST, host: '127.0.0.1', method: req.method, path: u.pathname.slice(8) + u.search, headers: h }, r => { const rh = { ...r.headers, ...cors }; res.writeHead(r.statusCode, rh); r.pipe(res); });
      p.on('error', () => json(502, { message: 'PostgREST indisponible' })); return p.end(body);
    }
    if (u.pathname === '/auth/v1/signup') { const { email, password } = d(); if (user(`email=${q(email)}`)) return json(422, { msg: 'User already registered' }); sql(`insert into auth.users(email,password) values(${q(email)},${q(password)})`); return json(200, session(user(`email=${q(email)}`))); }
    if (u.pathname === '/auth/v1/token') { const b = d(), x = b.refresh_token ? user(`id=${q(b.refresh_token)}`) : user(`email=${q(b.email)} and password=${q(b.password)}`); return x ? json(200, session(x)) : json(400, { error: 'invalid_grant', error_description: 'Invalid login credentials' }); }
    if (u.pathname.startsWith('/auth/v1')) return json(200, {});
    if (u.pathname === '/functions/v1/lookup-udi') return json(200, u.search ? { sources: [], checked_at: new Date().toISOString() } : B.names[d().code] || { found: false });
    if (u.pathname === '/functions/v1/price-web') return json(200, { results: (d().items || []).map(i => ({ code: i.code, price: null, offers: [] })) });
    // Fichiers de l'appli
    const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => srv.listen(PORT, r));
  for (let i = 0; ; i++) { try { if ((await fetch(`http://127.0.0.1:${REST}/`)).ok) break; } catch { } if (i > 80) throw new Error('PostgREST ne démarre pas'); await new Promise(r => setTimeout(r, 100)); }
  B.stop = () => { rest.kill(); srv.close(); srv.closeAllConnections(); try { run(bin + '/pg_ctl', ['-D', dir + '/d', '-m', 'immediate', 'stop']); } catch { } fs.rmSync(dir, { recursive: true, force: true }); };
  return B;
}
module.exports = { start };
