// Prixma Art · Servidor todo en uno (programa + base de datos SQLite) en un solo ejecutable.
import { Database } from 'bun:sqlite';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { networkInterfaces } from 'node:os';
import qrcode from 'qrcode-generator';
import appHtml from './app.html' with { type: 'text' };
import swJs from './assets/sw.js' with { type: 'text' };
import manifest from './assets/manifest.webmanifest' with { type: 'text' };
import icon192 from './assets/icon-192.png' with { type: 'file' };
import icon512 from './assets/icon-512.png' with { type: 'file' };
import icon180 from './assets/icon-180.png' with { type: 'file' };

const VERSION = '__APP_VER__';
const args = process.argv.slice(2);
const opt = (n: string, d = '') => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : (i >= 0 ? 'true' : d); };
const has = (n: string) => args.includes('--' + n);
const exeDir = dirname(process.execPath.toLowerCase().includes('bun') && !process.execPath.toLowerCase().includes('prixma') ? resolve('.') : process.execPath);

if (has('ayuda') || has('help') || has('h')) {
  console.log(`Prixma Art · servidor ${VERSION}
Uso: prixma-servidor [opciones]
  --puerto N              Puerto (por defecto 8080)
  --ip DIRECCIÓN          IP donde escucha el servidor (por defecto 0.0.0.0 = todas las redes)
  --listar-ip             Muestra las IP de este equipo (la recomendada va primero)
  --datos CARPETA         Dónde guardar la base de datos (por defecto ./datos junto al programa)
  --clave NUEVA           Cambia la clave de la base de datos (cierra las sesiones abiertas)
  --cert ARCHIVO --key ARCHIVO   Activa https con tu certificado
  --configurar            Solo guarda la clave (--clave) y termina (lo usa el instalador)
  --instalar-servicio     Lo deja arrancando solo con el servidor (Windows o Linux, como administrador)
  --version               Muestra la versión`);
  process.exit(0);
}
if (has('version')) { console.log(VERSION); process.exit(0); }
if (has('listar-ip')) { const d = direcciones(); console.log(d.length ? d.map((x, i) => `${x.ip}|${x.nombre}|${i === 0 ? 'recomendada' : ''}`).join('\n') : ''); process.exit(0); }

const DATA = resolve(opt('datos', process.env.PRIXMA_DATOS || join(exeDir, 'datos')));
mkdirSync(DATA, { recursive: true }); mkdirSync(join(DATA, 'respaldos'), { recursive: true });
/* Red: --puerto e --ip se recuerdan en datos/red.json (se pueden editar ahí) */
const redPath = join(DATA, 'red.json'); let red: { puerto?: number; ip?: string } = {}; try { red = JSON.parse(readFileSync(redPath, 'utf8')); } catch { }
const PORT = Number(opt('puerto', String(red.puerto || process.env.PORT || '8080')));
const BIND = opt('ip', red.ip || '0.0.0.0');
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) { console.log('Puerto no válido: ' + PORT); process.exit(1); }
if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(BIND) || BIND.split('.').some(n => Number(n) > 255)) { console.log('IP no válida: ' + BIND + ' (ejemplo: 192.168.1.10, o 0.0.0.0 para todas las redes)'); process.exit(1); }
if (has('puerto') || has('ip')) { try { writeFileSync(redPath, JSON.stringify({ puerto: PORT, ip: BIND }, null, 1)); } catch { } }

/* ---- instalar como servicio ---- */
if (has('instalar-servicio')) {
  const exe = process.execPath, extra = `--puerto ${PORT} --ip ${BIND} --datos "${DATA}"` + (opt('cert') ? ` --cert "${opt('cert')}" --key "${opt('key')}"` : '');
  if (process.platform === 'win32') {
    const r = Bun.spawnSync(['schtasks', '/Create', '/F', '/TN', 'PrixmaArt', '/SC', 'ONSTART', '/RU', 'SYSTEM', '/RL', 'HIGHEST', '/TR', `"${exe}" ${extra}`]);
    console.log(new TextDecoder().decode(r.stdout) + new TextDecoder().decode(r.stderr));
    Bun.spawnSync(['schtasks', '/Run', '/TN', 'PrixmaArt']);
    console.log(r.exitCode === 0 ? 'Listo: Prixma Art arranca solo con Windows y ya se está ejecutando.' : 'No se pudo crear la tarea. Ejecuta este programa como Administrador.');
  } else {
    const unit = `[Unit]\nDescription=Prixma Art\nAfter=network.target\n\n[Service]\nExecStart=${exe} ${extra}\nRestart=always\nRestartSec=3\n\n[Install]\nWantedBy=multi-user.target\n`;
    try { writeFileSync('/etc/systemd/system/prixma.service', unit); Bun.spawnSync(['systemctl', 'daemon-reload']); const r = Bun.spawnSync(['systemctl', 'enable', '--now', 'prixma']); console.log(r.exitCode === 0 ? 'Listo: servicio "prixma" instalado y en marcha. Ver estado: systemctl status prixma' : 'No se pudo activar el servicio: ' + new TextDecoder().decode(r.stderr)); }
    catch (e: any) { console.log('No se pudo escribir el servicio (¿ejecutaste con sudo?): ' + e.message + '\n\nContenido para /etc/systemd/system/prixma.service:\n' + unit); }
  }
  process.exit(0);
}

/* ---- configuración y clave ---- */
const cfgPath = join(DATA, 'config.json');
type Cfg = { salt: string; hash: string; secret: string };
const hashPw = (pw: string, salt: string) => scryptSync(pw, salt, 32).toString('hex');
const newPw = () => { const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const b = randomBytes(16); return Array.from(b, x => a[x % a.length]).join(''); };
function setPw(pw: string): Cfg { const salt = randomBytes(16).toString('hex'); const c = { salt, hash: hashPw(pw, salt), secret: randomBytes(32).toString('hex') }; writeFileSync(cfgPath, JSON.stringify(c, null, 1)); return c; }
let cfg: Cfg; const cfgJustSet = !existsSync(cfgPath) && !!opt('clave');
if (existsSync(cfgPath)) cfg = JSON.parse(readFileSync(cfgPath, 'utf8')); else if (opt('clave')) { if (opt('clave').length < 8) { console.log('La clave debe tener al menos 8 caracteres.'); process.exit(1); } cfg = setPw(opt('clave')); console.log('Clave de la base de datos establecida.'); } else { const pw = newPw(); cfg = setPw(pw); writeFileSync(join(DATA, 'CLAVE-INICIAL.txt'), `Clave de la base de datos de Prixma Art:\n\n${pw}\n\nSe pide una sola vez en cada celular o computadora, la primera vez que entras.\nGuarda esta clave y luego borra este archivo.\nPara cambiarla: prixma-servidor --clave NUEVA\n`); console.log('\n*** Primera vez: la clave de la base de datos es:  ' + pw + '  (también está en ' + join(DATA, 'CLAVE-INICIAL.txt') + ') ***\n'); }
if (opt('clave') && !cfgJustSet) { if (opt('clave').length < 8) { console.log('La clave debe tener al menos 8 caracteres.'); process.exit(1); } cfg = setPw(opt('clave')); try { unlinkSync(join(DATA, 'CLAVE-INICIAL.txt')); } catch { } console.log('Clave cambiada. Las sesiones abiertas se cerrarán.'); }

if (has('configurar')) { console.log('Configuración guardada.'); process.exit(0); }

/* ---- base de datos ---- */
const db = new Database(join(DATA, 'prixma.db'), { create: true });
db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;');
db.exec('CREATE TABLE IF NOT EXISTS docs (col TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (col, id)); CREATE INDEX IF NOT EXISTS docs_upd ON docs(updated_at);');
const nowIso = () => new Date().toISOString();
function backup() {
  try {
    const f = join(DATA, 'respaldos', 'prixma-' + nowIso().slice(0, 10) + '.db'); if (existsSync(f)) return;
    db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`);
    const all = readdirSync(join(DATA, 'respaldos')).filter(x => /^prixma-\d{4}-\d\d-\d\d\.db$/.test(x)).sort(); while (all.length > 14) unlinkSync(join(DATA, 'respaldos', all.shift()!));
  } catch (e) { console.log('Respaldo automático falló:', (e as Error).message); }
}
backup(); setInterval(backup, 6 * 3600 * 1000);

/* ---- tokens (JWT HS256) ---- */
const b64 = (x: Buffer | string) => Buffer.from(x).toString('base64url');
const sign = (o: object) => { const h = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' })), p = b64(JSON.stringify(o)); return h + '.' + p + '.' + createHmac('sha256', cfg.secret).update(h + '.' + p).digest('base64url'); };
function verify(t: string, typ: string): boolean {
  const [h, p, s] = (t || '').split('.'); if (!h || !p || !s) return false;
  const e = createHmac('sha256', cfg.secret).update(h + '.' + p).digest('base64url'); if (e.length !== s.length || !timingSafeEqual(Buffer.from(e), Buffer.from(s))) return false;
  try { const o = JSON.parse(Buffer.from(p, 'base64url').toString()); return o.typ === typ && o.exp > Date.now() / 1000; } catch { return false; }
}
const tokens = () => { const t = Math.floor(Date.now() / 1000); return { access_token: sign({ typ: 'access', role: 'authenticated', exp: t + 3600 }), refresh_token: sign({ typ: 'refresh', exp: t + 30 * 86400 }), expires_in: 3600, token_type: 'bearer' }; };
const fails: Record<string, number[]> = {};
function locked(ip: string) { const t = Date.now(); fails[ip] = (fails[ip] || []).filter(x => t - x < 5 * 60000); return fails[ip].length >= 10; }

/* ---- respuestas ---- */
const J = (o: any, status = 200, h: Record<string, string> = {}) => new Response(typeof o === 'string' ? o : JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...h } });
const T = (s: string, type: string) => new Response(s, { headers: { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-cache' } });

/* ---- API tipo PostgREST para la tabla docs ---- */
function where(u: URL): { sql: string; p: any[] } | { error: string } {
  const parts: string[] = [], p: any[] = [];
  for (const [k, v] of u.searchParams) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k)) continue;
    const m = v.match(/^eq\.(.*)$/); if (!m) return { error: 'Filtro no soportado: ' + k };
    if (k === 'col' || k === 'id') { parts.push(k + ' = ?'); p.push(m[1]); }
    else if (k === 'data->>n') { parts.push("CAST(json_extract(data,'$.n') AS TEXT) = ?"); p.push(m[1]); }
    else return { error: 'Filtro no soportado: ' + k };
  }
  return { sql: parts.length ? ' WHERE ' + parts.join(' AND ') : '', p };
}
const rowOut = (r: any, cols: string[]) => { const o: any = {}; for (const c of cols) o[c] = c === 'data' ? JSON.parse(r.data) : r[c]; return o; };
async function docs(req: Request, u: URL) {
  const prefer = req.headers.get('prefer') || '';
  if (req.method === 'GET') {
    const w = where(u); if ('error' in w) return J({ message: w.error }, 400);
    const sel = (u.searchParams.get('select') || '*'), cols = sel === '*' ? ['col', 'id', 'data', 'updated_at'] : sel.split(',').filter(c => ['col', 'id', 'data', 'updated_at'].includes(c));
    const ord = u.searchParams.get('order'); const order = ord === 'updated_at.desc' ? ' ORDER BY updated_at DESC' : ' ORDER BY id ASC';
    const lim = Math.min(Number(u.searchParams.get('limit') || 1e9), 1e9), off = Number(u.searchParams.get('offset') || 0);
    const total = (db.query('SELECT COUNT(*) c FROM docs' + w.sql).get(...w.p) as any).c;
    const rows = db.query('SELECT col,id,data,updated_at FROM docs' + w.sql + order + ' LIMIT ? OFFSET ?').all(...w.p, lim, off) as any[];
    return J(rows.map(r => rowOut(r, cols)), 200, { 'Content-Range': (rows.length ? `${off}-${off + rows.length - 1}` : '*') + '/' + total });
  }
  if (req.method === 'POST') {
    let j: any; try { j = await req.json(); } catch { return J({ message: 'JSON inválido' }, 400); }
    const list = Array.isArray(j) ? j : [j], merge = /merge-duplicates/.test(prefer);
    const ins = db.prepare(merge ? 'INSERT INTO docs(col,id,data,updated_at) VALUES(?,?,?,?) ON CONFLICT(col,id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at' : 'INSERT INTO docs(col,id,data,updated_at) VALUES(?,?,?,?)');
    try { db.transaction(() => { for (const x of list) { if (typeof x.col !== 'string' || typeof x.id !== 'string') throw new Error('faltan col e id'); ins.run(x.col, x.id, JSON.stringify(x.data ?? {}), x.updated_at || nowIso()); } })(); }
    catch (e: any) { return /UNIQUE|constraint/i.test(e.message) ? J({ code: '23505', message: 'duplicate key value violates unique constraint' }, 409) : J({ message: e.message }, 400); }
    return /return=representation/.test(prefer) ? J(list, 201) : new Response(null, { status: 201 });
  }
  if (req.method === 'DELETE') { const w = where(u); if ('error' in w) return J({ message: w.error }, 400); db.query('DELETE FROM docs' + w.sql).run(...w.p); return new Response(null, { status: 204 }); }
  if (req.method === 'PATCH') {
    const w = where(u); if ('error' in w) return J({ message: w.error }, 400); let j: any; try { j = await req.json(); } catch { return J({ message: 'JSON inválido' }, 400); }
    const sets: string[] = [], p: any[] = []; if ('data' in j) { sets.push('data = ?'); p.push(JSON.stringify(j.data)); } sets.push('updated_at = ?'); p.push(j.updated_at || nowIso());
    let rows: any[] = [];
    db.transaction(() => { rows = db.query('SELECT col,id FROM docs' + w.sql).all(...w.p) as any[]; db.query('UPDATE docs SET ' + sets.join(', ') + w.sql).run(...p, ...w.p); })();
    if (/return=representation/.test(prefer)) { const out = rows.map(r => rowOut(db.query('SELECT col,id,data,updated_at FROM docs WHERE col=? AND id=?').get(r.col, r.id), ['col', 'id', 'data', 'updated_at'])); return J(out, 200); }
    return new Response(null, { status: 204 });
  }
  return J({ message: 'Método no permitido' }, 405);
}
async function nextNum(req: Request) {
  const j: any = await req.json().catch(() => ({})); const k = String(j.k || ''); if (!k) return J({ message: 'falta k' }, 400); let n = 0;
  db.transaction(() => {
    const r = db.query("SELECT data FROM docs WHERE col='counters' AND id=?").get(k) as any; n = r ? (JSON.parse(r.data).n || 0) + 1 : 1;
    db.query("INSERT INTO docs(col,id,data,updated_at) VALUES('counters',?,?,?) ON CONFLICT(col,id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at").run(k, JSON.stringify({ n }), nowIso());
  })();
  return J(String(n));
}

/* ---- datos de la empresa, app de celular y dirección recomendada ---- */
const settingsDoc = (id: string): any => { try { const r = db.query("SELECT data FROM docs WHERE col='settings' AND id=?").get(id) as any; return r ? JSON.parse(r.data) : null; } catch { return null; } };
const dataUrl = (u: any): Buffer | null => { const m = /^data:[^;]+;base64,(.+)$/.exec(String(u || '')); return m ? Buffer.from(m[1], 'base64') : null; };
const escH = (t: any) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as any)[c]);
const empresa = () => String((settingsDoc('main') || {}).empresa || '').trim() || 'Prixma Art';
function manifestDin() {
  const ic = settingsDoc('icons'), v = ic && ic.n ? '?v=' + ic.n : '', nom = empresa();
  return JSON.stringify({ name: nom, short_name: nom.length > 14 ? nom.slice(0, 14) : nom, description: 'Software de ventas, inventario y contabilidad de ' + nom, lang: 'es', start_url: '/', scope: '/', display: 'standalone', orientation: 'any', background_color: '#000000', theme_color: '#000000',
    icons: [{ src: '/icon-192.png' + v, sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: '/icon-512.png' + v, sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: '/icon-512.png' + v, sizes: '512x512', type: 'image/png', purpose: 'maskable' }] });
}
function iconoDin(nom: 'i192' | 'i512' | 'i180', def: any): Response {
  const ic = settingsDoc('icons'), b = ic ? dataUrl(ic[nom]) : null;
  return b ? new Response(b, { headers: { 'content-type': 'image/png', 'cache-control': 'no-cache' } }) : new Response(Bun.file(def));
}
/* Dirección recomendada: red privada real (no Docker, VirtualBox, VMware ni 169.254) */
function direcciones() {
  const out: { ip: string; nombre: string; punt: number }[] = [];
  for (const [nombre, l] of Object.entries(networkInterfaces())) for (const x of (l || []) as any[]) {
    if (!x || x.family !== 'IPv4' || x.internal) continue; const ip: string = x.address; let punt = 1;
    if (/^169\.254\./.test(ip)) continue;
    if (/^192\.168\./.test(ip)) punt = 4; else if (/^10\./.test(ip)) punt = 3; else if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) punt = 2;
    if (/^192\.168\.(56|99|137|122)\./.test(ip) || /^172\.(17|18)\./.test(ip) || /docker|vbox|virtual|vmware|vethernet|wsl|br-|veth|tailscale|zerotier/i.test(nombre)) punt = 0.5;
    if (/wi-?fi|wlan|wireless|ethernet|eth|en\d|eno|enp/i.test(nombre)) punt += .5;
    out.push({ ip, nombre, punt });
  }
  return out.sort((a, b) => b.punt - a.punt);
}
function paginaCelular(host: string, port: number, sch: string) {
  const d = direcciones().filter(x => BIND === '0.0.0.0' || x.ip === BIND), rec = d[0], main = settingsDoc('main') || {}, nom = empresa();
  const base = rec ? `${sch}://${rec.ip}:${port}` : `${sch}://${host}`;
  const qr = qrcode(0, 'M'); qr.addData(base + '/'); qr.make(); const svg = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  const logo = main.logo ? `<img src="${escH(main.logo)}" alt="" style="max-width:150px;max-height:80px;border-radius:10px">` : '';
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escH(nom)} en el celular</title><style>
body{margin:0;background:#000;color:#f3f4f6;font:16px/1.5 system-ui,Segoe UI,sans-serif;padding:24px}main{max-width:720px;margin:0 auto;display:flex;flex-direction:column;gap:18px}
h1{font-size:26px;margin:6px 0 0}h2{font-size:18px;margin:0 0 6px}.c{background:#101115;border:1px solid #272932;border-radius:14px;padding:18px}.qr{background:#fff;border-radius:12px;padding:8px;width:240px;max-width:100%}.qr svg{width:100%;height:auto;display:block}
code{background:#1c1e24;padding:2px 8px;border-radius:6px;font-size:17px}.m{color:#a0a4b0;font-size:14px}ol,ul{margin:6px 0 0;padding-left:20px}li{margin:4px 0}a{color:#ff4fa3}</style></head><body><main>
<div>${logo}<h1>${escH(nom)}</h1><div class="m">Software de ventas, inventario y contabilidad</div></div>
<div class="c"><h2>Instalar en el celular</h2><div style="display:flex;gap:20px;flex-wrap:wrap;align-items:center"><div class="qr">${svg}</div><div style="flex:1;min-width:220px">Con el celular conectado a la misma red Wi‑Fi, escanea el código o escribe:<br><br><code>${escH(base)}</code><ol><li>Android (Chrome): menú ⋮ → <b>Agregar a la pantalla principal</b>.</li><li>iPhone (Safari): botón compartir → <b>Agregar a inicio</b>.</li></ol></div></div>
<p class="m">El ícono y el nombre son los de tu empresa. Para que el celular lo instale como aplicación completa (y para notificaciones) hace falta https con un dominio; por IP funciona como acceso directo en pantalla completa.</p></div>
<div class="c"><h2>Dirección y puerto recomendados</h2>${rec ? `<p style="margin:0">Usa <code>${escH(rec.ip)}</code> con el puerto <code>${port}</code> (${escH(rec.nombre)}).</p>` : '<p style="margin:0">No se encontró una red. Conecta este equipo a la red o al Wi‑Fi.</p>'}
<ul><li>Todos los equipos entran por <code>${escH(base)}</code>, o con el programa Cliente.</li><li><b>Fija esa IP</b> para este equipo (en el router, "reservar IP" / DHCP estático) para que no cambie al reiniciar.</li><li>El puerto ${port} debe estar permitido en el firewall (el instalador de Windows lo abre).</li>${d.length > 1 ? `<li>Otras direcciones de este equipo: ${d.slice(1).map(x => `<code>${escH(x.ip)}</code> (${escH(x.nombre)})`).join(', ')}</li>` : ''}</ul></div></main></body></html>`;
}

/* ---- servidor ---- */
const tlsOpts = opt('cert') && opt('key') ? { tls: { cert: Bun.file(opt('cert')), key: Bun.file(opt('key')) } } : {};
const clientIp = (req: Request, srv: any) => srv.requestIP(req)?.address || 'x';
const server = Bun.serve({
  port: PORT, hostname: BIND, maxRequestBodySize: 60 * 1024 * 1024, ...tlsOpts,
  async fetch(req, srv) {
    const u = new URL(req.url), p = u.pathname;
    try {
      if (p === '/' || p === '/index.html' || p === '/pg' || p === '/pg/') return T(appHtml, 'text/html');
      if (p === '/sw.js') return T(swJs, 'application/javascript');
      if (p === '/manifest.webmanifest') return new Response(manifestDin(), { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'no-cache' } });
      if (p === '/celular' || p === '/celular/') return T(paginaCelular(u.hostname + ':' + PORT, PORT, tlsOpts.tls ? 'https' : 'http'), 'text/html');
      if (p === '/version.json') return J({ v: VERSION });
      if (p === '/icon-192.png') return iconoDin('i192', icon192);
      if (p === '/icon-512.png') return iconoDin('i512', icon512);
      if (p === '/icon-180.png') return iconoDin('i180', icon180);
      if (p === '/salud') return J({ ok: true, version: VERSION });
      if (p === '/auth/v1/token' && req.method === 'POST') {
        const ip = clientIp(req, srv); if (locked(ip)) return J({ msg: 'Demasiados intentos. Espera 5 minutos.' }, 429);
        const j: any = await req.json().catch(() => ({})), g = u.searchParams.get('grant_type');
        if (g === 'refresh_token') return verify(j.refresh_token, 'refresh') ? J(tokens()) : J({ msg: 'Invalid refresh token' }, 400);
        if (g === 'password') {
          const ok = typeof j.password === 'string' && (() => { const a = Buffer.from(hashPw(j.password, cfg.salt)), b = Buffer.from(cfg.hash); return a.length === b.length && timingSafeEqual(a, b); })();
          if (!ok) { (fails[ip] = fails[ip] || []).push(Date.now()); return J({ msg: 'Invalid login credentials' }, 400); }
          return J(tokens());
        }
        return J({ msg: 'grant_type no soportado' }, 400);
      }
      if (p.startsWith('/rest/v1/')) {
        const bearer = (req.headers.get('authorization') || '').replace(/^Bearer /, ''); if (!verify(bearer, 'access')) return J({ message: 'JWT inválido o vencido' }, 401);
        if (p === '/rest/v1/docs') return await docs(req, u);
        if (p === '/rest/v1/rpc/next_num' && req.method === 'POST') return await nextNum(req);
        return J({ message: 'No existe' }, 404);
      }
      return new Response('No encontrado', { status: 404 });
    } catch (e: any) { console.log('Error:', e.message); return J({ message: 'Error interno' }, 500); }
  }
});
const sch = tlsOpts.tls ? 'https' : 'http', dirs = direcciones().filter(x => BIND === '0.0.0.0' || x.ip === BIND), rec = dirs[0];
console.log(`Prixma Art ${VERSION} · Software de ventas, inventario y contabilidad\nEn marcha.\n\nEntra desde este equipo:  ${sch}://${BIND === '0.0.0.0' ? 'localhost' : BIND}:${server.port}` + (rec ? `\n\nDIRECCIÓN RECOMENDADA para los demás equipos y celulares:\n     ${sch}://${rec.ip}:${server.port}\n     (fija esa IP en tu router para que no cambie)` : '\n\nNo se encontró red: conecta este equipo a la red.') + (dirs.length > 1 ? '\n\nOtras direcciones:' + dirs.slice(1).map(x => `\n     ${sch}://${x.ip}:${server.port}  (${x.nombre})`).join('') : '') + `\n\nApp para celular con QR:  ${sch}://${BIND === '0.0.0.0' ? 'localhost' : BIND}:${server.port}/celular\nDatos en:  ${DATA}\nPara detenerlo: Ctrl+C`);
