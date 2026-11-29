// Bereitet alles vor, was Minecraft + Loothub+ zum Starten braucht:
// Java, Fabric-Loader, Fabric API und die aktuelle Loothub+-Version.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const cfg = require('./config');

const UA = { 'User-Agent': 'Lootlauncher/0.2 (github.com/Kaledoss)' };

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers: { ...UA, ...headers } });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res.json();
}

async function download(url, dest, onProgress) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`Download fehlgeschlagen: ${url} (HTTP ${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  let done = 0;
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const tmp = dest + '.part';
  const body = Readable.fromWeb(res.body);
  body.on('data', (c) => { done += c.length; if (total && onProgress) onProgress(done / total); });
  await pipeline(body, fs.createWriteStream(tmp));
  await fsp.rename(tmp, dest);
}

// ---------- Java ----------
function javaPlatform() {
  const os = { win32: 'windows', darwin: 'mac', linux: 'linux' }[process.platform];
  const arch = process.arch === 'arm64' ? 'aarch64' : 'x64';
  return { os, arch };
}

function javaExe(home) {
  if (process.platform === 'win32') return path.join(home, 'bin', 'javaw.exe');
  if (process.platform === 'darwin') return path.join(home, 'Contents', 'Home', 'bin', 'java');
  return path.join(home, 'bin', 'java');
}

async function ensureJava(baseDir, log, progress) {
  const dir = path.join(baseDir, 'runtime', `java-${cfg.javaMajor}`);
  if (fs.existsSync(dir)) {
    const sub = (await fsp.readdir(dir)).find((n) => fs.existsSync(javaExe(path.join(dir, n))));
    if (sub) return javaExe(path.join(dir, sub));
  }
  const { os, arch } = javaPlatform();
  log(`Lade Java ${cfg.javaMajor} herunter …`);
  const ext = os === 'windows' ? 'zip' : 'tar.gz';
  const archive = path.join(baseDir, 'runtime', `java.${ext}`);
  await download(
    `https://api.adoptium.net/v3/binary/latest/${cfg.javaMajor}/ga/${os}/${arch}/jre/hotspot/normal/eclipse`,
    archive, progress,
  );
  log('Entpacke Java …');
  await fsp.mkdir(dir, { recursive: true });
  if (ext === 'zip') await require('extract-zip')(archive, { dir: dir });
  else await require('tar').x({ file: archive, cwd: dir });
  await fsp.rm(archive, { force: true });
  const sub = (await fsp.readdir(dir)).find((n) => fs.existsSync(javaExe(path.join(dir, n))));
  if (!sub) throw new Error('Java wurde entpackt, aber nicht gefunden.');
  return javaExe(path.join(dir, sub));
}

// ---------- Fabric ----------
async function ensureFabric(root, log) {
  const mc = cfg.minecraftVersion;
  const loaders = await getJson(`https://meta.fabricmc.net/v2/versions/loader/${mc}`);
  const loader = (loaders.find((l) => l.loader.stable) || loaders[0]).loader.version;
  const id = `fabric-loader-${loader}-${mc}`;
  const file = path.join(root, 'versions', id, `${id}.json`);
  const isNew = !fs.existsSync(file);
  if (isNew) {
    log(`Installiere Fabric Loader ${loader} …`);
    const profile = await getJson(`https://meta.fabricmc.net/v2/versions/loader/${mc}/${loader}/profile/json`);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, JSON.stringify(profile, null, 2));
  }
  return { id, loader, isNew };
}

// ---------- Mods ----------
// Ersetzt alte Versionen einer Mod (erkannt am Dateinamen-Präfix) durch die neue.
async function placeMod(modsDir, prefix, fileName, url, log, label) {
  await fsp.mkdir(modsDir, { recursive: true });
  const target = path.join(modsDir, fileName);
  if (fs.existsSync(target)) return false;
  log(`Lade ${label} herunter …`);
  await download(url, target);
  for (const f of await fsp.readdir(modsDir)) {
    if (f !== fileName && f.toLowerCase().startsWith(prefix) && f.endsWith('.jar')) {
      await fsp.rm(path.join(modsDir, f), { force: true });
    }
  }
  return true;
}

// Lädt die neueste passende Version eines Modrinth-Projekts (z. B. fabric-api, sodium, iris).
async function ensureModrinth(modsDir, slug, prefix, label, log) {
  const q = encodeURIComponent(JSON.stringify([cfg.minecraftVersion]));
  const versions = await getJson(
    `https://api.modrinth.com/v2/project/${slug}/version?game_versions=${q}&loaders=%5B%22fabric%22%5D`,
  );
  const v = versions.find((x) => x.version_type === 'release') || versions[0];
  if (!v) throw new Error(`Keine ${label}-Version für ${cfg.minecraftVersion} gefunden.`);
  const f = v.files.find((x) => x.primary) || v.files[0];
  const isNew = await placeMod(modsDir, prefix, f.filename, f.url, log, `${label} ${v.version_number}`);
  return { version: v.version_number, isNew, label };
}

// Mods, die immer mitinstalliert werden. Sodium ist Voraussetzung für Iris.
const BUILTIN_MODS = [
  { slug: 'fabric-api', prefix: 'fabric-api', label: 'Fabric API' },
  { slug: 'sodium', prefix: 'sodium', label: 'Sodium' },
  { slug: 'iris', prefix: 'iris', label: 'Iris Shaders' },
];

async function ensureBuiltinMods(modsDir, log) {
  const results = [];
  for (const m of BUILTIN_MODS) {
    try {
      results.push(await ensureModrinth(modsDir, m.slug, m.prefix, m.label, log));
    } catch (e) {
      if (m.slug === 'fabric-api') throw e; // ohne Fabric API geht nichts
      log(`${m.label} übersprungen: ${e.message}`);
    }
  }
  await fsp.mkdir(path.join(path.dirname(modsDir), 'shaderpacks'), { recursive: true });
  return results;
}

// Loothub+ an- oder ausschalten: deaktivierte Datei bekommt die Endung .disabled,
// damit Fabric sie nicht lädt. Die Mod-Daten im Ordner .loothub bleiben unberührt.
async function setLoothubEnabled(modsDir, enabled) {
  if (!fs.existsSync(modsDir)) return;
  for (const f of await fsp.readdir(modsDir)) {
    const lower = f.toLowerCase();
    if (!lower.startsWith('loothub')) continue;
    if (!enabled && lower.endsWith('.jar')) {
      const target = path.join(modsDir, f + '.disabled');
      await fsp.rm(target, { force: true });
      await fsp.rename(path.join(modsDir, f), target);
    } else if (enabled && lower.endsWith('.jar.disabled')) {
      const target = path.join(modsDir, f.replace(/\.disabled$/i, ''));
      if (fs.existsSync(target)) await fsp.rm(path.join(modsDir, f), { force: true });
      else await fsp.rename(path.join(modsDir, f), target);
    }
  }
}

// Holt die neueste Loothub+-Version. Mit includeTests auch Testversionen (Pre-Releases).
async function ensureLoothub(modsDir, log, includeTests) {
  const releases = await getJson(`https://api.github.com/repos/${cfg.loothubRepo}/releases?per_page=20`,
    { Accept: 'application/vnd.github+json' });
  const rel = releases.find((r) => !r.draft && (includeTests || !r.prerelease));
  if (!rel) throw new Error('Kein Loothub+-Release auf GitHub gefunden.');
  const asset = rel.assets.find((a) => a.name.endsWith('.jar') && !/sources|dev/i.test(a.name));
  if (!asset) throw new Error(`Release ${rel.tag_name} enthält keine .jar-Datei.`);
  const isNew = await placeMod(modsDir, 'loothub', asset.name, asset.browser_download_url, log, `Loothub+ ${rel.tag_name}`);
  if (!isNew) log(`Loothub+ ${rel.tag_name} ist aktuell.`);
  return { version: rel.tag_name, isNew };
}

// Liest die installierte Loothub+-Version aus dem Dateinamen der .jar.
function installedLoothub(modsDir) {
  try {
    const f = fs.readdirSync(modsDir).find((n) => n.toLowerCase().startsWith('loothub') && /\.jar(\.disabled)?$/i.test(n));
    if (!f) return null;
    const m = f.match(/(\d+\.\d+\.\d+[\w.-]*?)\.jar(\.disabled)?$/i);
    return m ? m[1] : f.replace(/\.jar(\.disabled)?$/i, '');
  } catch { return null; }
}

module.exports = { ensureJava, ensureFabric, ensureBuiltinMods, ensureLoothub, setLoothubEnabled, installedLoothub };
