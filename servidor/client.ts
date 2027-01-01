// Prixma Art — Cliente. Se conecta al servidor de la red y abre la app en su propia ventana.
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';

const VERSION = '__APP_VER__';
const WIN = process.platform === 'win32';
const args = process.argv.slice(2);
const opt = (n: string) => { const i = args.indexOf('--' + n); return i >= 0 ? (args[i + 1] ?? '') : null; };
const has = (n: string) => args.includes('--' + n);

const cfgDir = WIN ? join(process.env.APPDATA || homedir(), 'PrixmaArt') : join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'prixma-art');
const cfgFile = join(cfgDir, 'cliente.json');

function ayuda() {
  console.log(`Prixma Art — Cliente ${VERSION}
Uso:
  prixma-cliente                      Abre la app (la primera vez pide la dirección del servidor)
  prixma-cliente --servidor URL       Guarda la dirección del servidor y abre (ej. 192.168.1.10:8080)
  prixma-cliente --cambiar            Vuelve a pedir la IP y el puerto del servidor
  prixma-cliente --ip 192.168.1.10 --puerto 8080   Guarda la IP y el puerto del servidor y abre
  prixma-cliente --instalar           Crea el acceso directo en el escritorio
  prixma-cliente --version`);
}
function leer(): { url?: string } { try { return JSON.parse(readFileSync(cfgFile, 'utf8')); } catch { return {}; } }
function guardar(url: string) { mkdirSync(cfgDir, { recursive: true }); writeFileSync(cfgFile, JSON.stringify({ url }, null, 2)); }

function normalizar(t: string): string | null {
  t = (t || '').trim().replace(/\/+$/, '');
  if (!t) return null;
  if (!/^https?:\/\//i.test(t)) {
    if (/^\d+\.\d+\.\d+\.\d+$/.test(t)) t += ':8080';
    t = 'http://' + t;
  }
  try { return new URL(t).origin; } catch { return null; }
}
async function probar(url: string): Promise<string | null> {
  try {
    const r = await fetch(url + '/salud', { signal: AbortSignal.timeout(5000) });
    const j: any = await r.json();
    return j && j.ok ? String(j.version || '') : null;
  } catch { return null; }
}
function pedir(msg: string): string { return (prompt(msg) || '').trim(); }

async function elegirServidor(previo?: string): Promise<string | null> {
  for (let i = 0; i < 4; i++) {
    const t = pedir(`Dirección del servidor Prixma Art${previo ? ' [' + previo + ']' : ''} (ej. 192.168.1.10:8080):`) || previo || '';
    const u = normalizar(t);
    if (!u) { console.log('Dirección no válida.'); continue; }
    const v = await probar(u);
    if (v !== null) { console.log(`Conectado a ${u} (servidor ${v}).`); guardar(u); return u; }
    console.log(`No se pudo conectar a ${u}. Verifique que el servidor esté encendido, la dirección y el firewall (puerto 8080).`);
  }
  return null;
}

function lanzar(cmd: string[]) { try { Bun.spawn(cmd, { stdio: ['ignore', 'ignore', 'ignore'] }).unref(); return true; } catch { return false; } }
function abrir(url: string) {
  if (WIN) {
    for (const b of ['msedge', 'chrome']) if (lanzar(['cmd', '/c', 'start', '', b, `--app=${url}`, '--no-first-run'])) return;
    lanzar(['cmd', '/c', 'start', '', url]); return;
  }
  for (const b of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
    if (Bun.which(b) && lanzar([b, `--app=${url}`])) return;
  }
  lanzar(['xdg-open', url]);
}

function instalarAcceso() {
  const exe = process.execPath;
  if (WIN) {
    const ps = `$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\\Prixma Art.lnk');$s.TargetPath='${exe}';$s.WorkingDirectory='${dirname(exe)}';$s.Save()`;
    Bun.spawnSync(['powershell', '-NoProfile', '-Command', ps]);
    console.log('Acceso directo "Prixma Art" creado en el escritorio.');
  } else {
    const d = join(homedir(), '.local/share/applications'); mkdirSync(d, { recursive: true });
    const f = join(d, 'prixma-art.desktop');
    writeFileSync(f, `[Desktop Entry]\nType=Application\nName=Prixma Art\nExec="${exe}"\nTerminal=false\nCategories=Office;\n`);
    const esc = join(homedir(), 'Desktop'); if (existsSync(esc)) try { copyFileSync(f, join(esc, 'prixma-art.desktop')); } catch {}
    console.log('Acceso creado en el menú de aplicaciones: ' + f);
  }
}

if (has('ayuda') || has('help') || has('h')) { ayuda(); process.exit(0); }
if (has('version')) { console.log(VERSION); process.exit(0); }
if (has('instalar')) instalarAcceso();

let url = leer().url || null;
const dado = opt('servidor') || (opt('ip') ? `${opt('ip')}:${opt('puerto') || '8080'}` : null);
if (dado) { const u = normalizar(dado); if (!u) { console.log('Dirección no válida.'); process.exit(1); } if ((await probar(u)) === null) console.log('Aviso: no se pudo verificar el servidor ahora; se guardó igual.'); guardar(u); url = u; }
else if (has('cambiar') || !url) url = await elegirServidor(url || undefined);
else if ((await probar(url)) === null) {
  console.log(`No se encuentra el servidor ${url}.`);
  url = await elegirServidor(url);
}
if (!url) { console.log('No se configuró el servidor.'); process.exit(1); }
if (has('instalar') && !dado) { /* acceso ya creado */ }
abrir(url);
