// Selbstupdate für die portable Lootlauncher.exe.
// Sucht im GitHub-Repo Kaledoss/Lootlauncher nach einem neueren Release,
// lädt die neue .exe herunter und tauscht sie beim Neustart aus.
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const REPO = 'Kaledoss/Lootlauncher';
const UA = { 'User-Agent': 'Lootlauncher', Accept: 'application/vnd.github+json' };

// Pfad der laufenden portablen .exe (setzt electron-builder automatisch).
const exePath = () => process.env.PORTABLE_EXECUTABLE_FILE || null;

function newer(a, b) { // ist Version a neuer als b?
  const pa = a.replace(/^v/, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.replace(/^v/, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  }
  return false;
}

let state = { status: 'idle' };
let downloaded = null;

async function check(emit) {
  const set = (s) => { state = s; emit(s); };
  if (!app.isPackaged || !exePath()) return set({ status: 'none', dev: true });
  if (state.status === 'downloading' || state.status === 'ready') return emit(state);
  set({ status: 'checking' });
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: UA });
    if (res.status === 404) return set({ status: 'none' }); // noch kein Release
    if (!res.ok) throw new Error(`GitHub antwortet mit HTTP ${res.status}`);
    const rel = await res.json();
    if (!newer(rel.tag_name, app.getVersion())) return set({ status: 'none' });
    const asset = rel.assets.find((a) => a.name.toLowerCase().endsWith('.exe'));
    if (!asset) return set({ status: 'none' });

    const version = rel.tag_name.replace(/^v/, '');
    set({ status: 'downloading', version, percent: 0 });
    const target = path.join(os.tmpdir(), `Lootlauncher-${version}.exe`);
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
    await pipeline(body, fs.createWriteStream(target + '.part'));
    fs.renameSync(target + '.part', target);
    downloaded = target;
    set({ status: 'ready', version });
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

module.exports = { check, install, getState: () => state };
