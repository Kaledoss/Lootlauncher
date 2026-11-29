// Selbstupdate für die portable Lootlauncher.exe.
// Holt die gewünschte Version aus den GitHub-Releases von Kaledoss/Lootlauncher,
// lädt die .exe herunter und tauscht sie beim Neustart aus.
//
// Auswahl (choice):
//   'latest'      – immer die neueste stabile Version
//   'latest-test' – immer die neueste Version, auch Testversionen
//   'v0.5.0' o. ä. – genau diese Version (auch ältere)
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const versions = require('./versions');

const REPO = 'Kaledoss/Lootlauncher';
const UA = { 'User-Agent': 'Lootlauncher', Accept: 'application/vnd.github+json' };

// Pfad der laufenden portablen .exe (setzt electron-builder automatisch).
const exePath = () => process.env.PORTABLE_EXECUTABLE_FILE || null;

let state = { status: 'idle' };
let downloaded = null;
let cache = { at: 0, list: [] };

async function releases() {
  if (Date.now() - cache.at < 5 * 60 * 1000 && cache.list.length) return cache.list;
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`, { headers: UA });
  if (!res.ok) throw new Error(`GitHub antwortet mit HTTP ${res.status}`);
  const list = (await res.json()).filter((r) => !r.draft && r.assets.some((a) => a.name.toLowerCase().endsWith('.exe')));
  cache = { at: Date.now(), list };
  return list;
}

const listVersions = async () => versions.summarize(await releases());

// Welche Version soll laufen? Gibt das Release zurück oder null, wenn die aktuelle passt.
function target(list, choice) {
  const current = app.getVersion();
  const rel = versions.pickRelease(list, choice);
  if (!rel) return null;
  const pinned = choice !== 'latest' && choice !== 'latest-test';
  if (pinned) return versions.same(rel.tag_name, current) ? null : rel; // auch zurück auf ältere
  return versions.compare(rel.tag_name, current) > 0 ? rel : null; // nur neuere
}

async function check(emit, { choice = 'latest', autoInstall = false } = {}) {
  const set = (s) => { state = s; emit(s); };
  if (!app.isPackaged || !exePath()) return set({ status: 'none', dev: true });
  if (['downloading', 'ready', 'installing'].includes(state.status)) return emit(state);
  set({ status: 'checking' });
  try {
    const rel = target(await releases(), choice);
    if (!rel) return set({ status: 'none' });
    const asset = rel.assets.find((a) => a.name.toLowerCase().endsWith('.exe'));
    const version = versions.strip(rel.tag_name);

    set({ status: 'downloading', version, percent: 0 });
    const file = path.join(os.tmpdir(), `Lootlauncher-${version}.exe`);
    const dl = await fetch(asset.browser_download_url, { headers: { 'User-Agent': 'Lootlauncher' } });
    if (!dl.ok) throw new Error(`Download fehlgeschlagen (HTTP ${dl.status})`);
    const total = Number(dl.headers.get('content-length')) || asset.size || 0;
    let done = 0, last = -1;
    const body = Readable.fromWeb(dl.body);
    body.on('data', (c) => {
      done += c.length;
      const p = total ? Math.floor((done / total) * 100) : 0;
      if (p !== last) { last = p; set({ status: 'downloading', version, percent: p }); }
    });
    await pipeline(body, fs.createWriteStream(file + '.part'));
    fs.renameSync(file + '.part', file);
    downloaded = file;
    set({ status: 'ready', version });
    if (autoInstall) {
      set({ status: 'installing', version });
      setTimeout(install, 1200); // kurz anzeigen, dann neu starten
    }
  } catch (e) {
    set({ status: 'error', message: String(e.message || e) });
  }
}

// Beendet den Launcher, ersetzt die .exe und startet die neue Version.
function install() {
  const oldExe = exePath();
  if (!downloaded || !oldExe) return;
  const script = path.join(os.tmpdir(), 'lootlauncher-update.cmd');
  fs.writeFileSync(script, [
    '@echo off',
    ':wait',
    'timeout /t 1 /nobreak >nul',
    `move /y "${downloaded}" "${oldExe}" >nul 2>&1`,
    'if errorlevel 1 goto wait',
    `start "" "${oldExe}"`,
    'del "%~f0"',
  ].join('\r\n'));
  spawn('cmd.exe', ['/c', script], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  app.quit();
}

module.exports = { check, install, listVersions, getState: () => state };
