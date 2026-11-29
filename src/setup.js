// Bereitet alles vor, was Minecraft + Loothub+ zum Starten braucht:
// Java, Fabric-Loader, Fabric API und die aktuelle Loothub+-Version.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const cfg = require('./config');
const versions = require('./versions');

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
async function latestFabric() {
  const mc = cfg.minecraftVersion;
  const loaders = await getJson(`https://meta.fabricmc.net/v2/versions/loader/${mc}`);
  const loader = (loaders.find((l) => l.loader.stable) || loaders[0]).loader.version;
  return { loader, id: `fabric-loader-${loader}-${mc}` };
}

async function ensureFabric(root, log) {
  const mc = cfg.minecraftVersion;
  const { loader, id } = await latestFabric();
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

// Bereits installierte Fabric-Version (für „Ohne Update spielen“).
function installedFabric(root) {
  const dir = path.join(root, 'versions');
  try {
    const ids = fs.readdirSync(dir).filter((n) => n.startsWith('fabric-loader-') && n.endsWith(`-${cfg.minecraftVersion}`)
      && fs.existsSync(path.join(dir, n, `${n}.json`)));
    return ids.sort().pop() || null;
  } catch { return null; }
}

// ---------- Mods ----------
// Erkennt die Dateien einer Mod am Namensanfang. "exclude" verhindert Verwechslungen,
// z. B. damit "sodium" nicht auch "sodium-extra" erfasst.
const matcher = (prefix, exclude = []) => (name) => {
  const n = name.toLowerCase();
  return n.startsWith(prefix) && !exclude.some((x) => n.startsWith(x));
};

// Ersetzt alte Versionen einer Mod durch die neue.
async function placeMod(modsDir, match, fileName, url, log, label) {
  await fsp.mkdir(modsDir, { recursive: true });
  const target = path.join(modsDir, fileName);
  const isNew = !fs.existsSync(target);
  if (isNew) {
    log(`Lade ${label} herunter …`);
    await download(url, target);
  }
  for (const f of await fsp.readdir(modsDir)) {
    if (f !== fileName && match(f) && /\.jar(\.disabled)?$/i.test(f)) {
      await fsp.rm(path.join(modsDir, f), { force: true });
    }
  }
  return isNew;
}

// Lädt die neueste passende Version eines Modrinth-Projekts (z. B. fabric-api, sodium, iris).
async function latestModrinth(slug, label) {
  const q = encodeURIComponent(JSON.stringify([cfg.minecraftVersion]));
  const versions = await getJson(
    `https://api.modrinth.com/v2/project/${slug}/version?game_versions=${q}&loaders=%5B%22fabric%22%5D`,
  );
  const v = versions.find((x) => x.version_type === 'release') || versions[0];
  if (!v) throw new Error(`Keine ${label}-Version für ${cfg.minecraftVersion} gefunden.`);
  return { v, f: v.files.find((x) => x.primary) || v.files[0] };
}

async function ensureModrinth(modsDir, slug, match, label, log) {
  const { v, f } = await latestModrinth(slug, label);
  const isNew = await placeMod(modsDir, match, f.filename, f.url, log, `${label} ${v.version_number}`);
  return { version: v.version_number, isNew, label };
}

// Mods, die immer mitinstalliert werden. Sodium ist Voraussetzung für Iris und Sodium Extra.
const BUILTIN_MODS = [
  { slug: 'fabric-api', match: matcher('fabric-api'), label: 'Fabric API' },
  { slug: 'sodium', match: matcher('sodium', ['sodium-extra']), label: 'Sodium' },
  { slug: 'sodium-extra', match: matcher('sodium-extra'), label: 'Sodium Extra' },
  { slug: 'iris', match: matcher('iris'), label: 'Iris Shaders' },
  // Bau-Mods (abschaltbar): MaLiLib ist Voraussetzung für Litematica und den Printer
  { slug: 'malilib', match: matcher('malilib'), label: 'MaLiLib', group: 'build' },
  { slug: 'litematica', match: matcher('litematica', ['litematica-printer']), label: 'Litematica', group: 'build' },
  { slug: 'litematica-printer', match: matcher('litematica-printer'), label: 'Litematica Printer', group: 'build' },
];
const activeMods = (opts = {}) => BUILTIN_MODS.filter((m) => m.group !== 'build' || opts.build !== false);

async function ensureBuiltinMods(modsDir, log, opts = {}) {
  const results = [];
  for (const m of activeMods(opts)) {
    try {
      results.push(await ensureModrinth(modsDir, m.slug, m.match, m.label, log));
    } catch (e) {
      if (m.slug === 'fabric-api') throw e; // ohne Fabric API geht nichts
      log(`${m.label} übersprungen: ${e.message}`);
    }
  }
  await fsp.mkdir(path.join(path.dirname(modsDir), 'shaderpacks'), { recursive: true });
  return results;
}

// Sind Fabric API, Sodium und Iris schon im mods-Ordner?
function builtinModsPresent(modsDir, opts = {}) {
  try {
    const files = fs.readdirSync(modsDir).filter((f) => f.toLowerCase().endsWith('.jar'));
    return activeMods(opts).every((m) => files.some((f) => m.match(f)));
  } catch { return false; }
}

// Bau-Mods (Litematica, Printer, MaLiLib) an- oder ausschalten – wie bei Loothub+ per Endung .disabled.
async function setBuildModsEnabled(modsDir, enabled) {
  if (!fs.existsSync(modsDir)) return;
  const build = BUILTIN_MODS.filter((m) => m.group === 'build');
  for (const f of await fsp.readdir(modsDir)) {
    if (!build.some((m) => m.match(f))) continue;
    if (!enabled && /\.jar$/i.test(f)) {
      await fsp.rm(path.join(modsDir, f + '.disabled'), { force: true });
      await fsp.rename(path.join(modsDir, f), path.join(modsDir, f + '.disabled'));
    } else if (enabled && /\.jar\.disabled$/i.test(f)) {
      const target = path.join(modsDir, f.replace(/\.disabled$/i, ''));
      if (fs.existsSync(target)) await fsp.rm(path.join(modsDir, f), { force: true });
      else await fsp.rename(path.join(modsDir, f), target);
    }
  }
}

// Printer-Einstellungen nach OPSUCHT-Regelwerk (§5.10.8): Intervall mindestens 20, Reichweite höchstens 3.
// Stehen in config/litematica.json unter „Generic“. Strengere eigene Werte (z. B. Intervall 30) bleiben erhalten.
const PRINTER_MIN_INTERVAL = 20;
const PRINTER_MAX_RANGE = 3;
async function applyPrinterRules(root) {
  const file = path.join(root, 'config', 'litematica.json');
  let cfgJson = {};
  try { cfgJson = JSON.parse(await fsp.readFile(file, 'utf8')); } catch { cfgJson = {}; }
  if (!cfgJson || typeof cfgJson !== 'object') cfgJson = {};
  const g = cfgJson.Generic && typeof cfgJson.Generic === 'object' ? cfgJson.Generic : {};
  const interval = Number(g.printingInterval);
  const range = Number(g.printingRange);
  g.printingInterval = Number.isFinite(interval) ? Math.max(Math.round(interval), PRINTER_MIN_INTERVAL) : PRINTER_MIN_INTERVAL;
  g.printingRange = Number.isFinite(range) ? Math.min(range, PRINTER_MAX_RANGE) : PRINTER_MAX_RANGE;
  if (g.printingRange < 2.5) g.printingRange = 2.5; // kleinster Wert, den der Printer annimmt
  cfgJson.Generic = g;
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(file, JSON.stringify(cfgJson, null, 2));
  return { interval: g.printingInterval, range: g.printingRange };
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

// ---------- Loothub+-Versionen ----------
const jarOf = (rel) => rel.assets.find((a) => a.name.endsWith('.jar') && !/sources|dev/i.test(a.name));

let releaseCache = { at: 0, list: [] };
async function loothubReleases() {
  if (Date.now() - releaseCache.at < 5 * 60 * 1000 && releaseCache.list.length) return releaseCache.list;
  const releases = await getJson(`https://api.github.com/repos/${cfg.loothubRepo}/releases?per_page=40`,
    { Accept: 'application/vnd.github+json' });
  // Loothub+ veröffentlicht jede Version als v<Version> (die letzten 3 stabilen, die letzten 2 Testversionen)
  // und zusätzlich „latest“ / „test-build“. Diese beiden haben keine Versionsnummer im Tag – sie steht im Titel.
  // Ohne v-Releases (ältere Stände) dienen sie als Ersatz.
  const norm = (r) => {
    if (/^v\d/.test(r.tag_name)) return r;
    const m = String(r.name || '').match(/(\d+\.\d+\.\d+(?:-[A-Za-z]+\.\d+)?)/);
    return m ? { ...r, tag_name: `v${m[1]}`, prerelease: m[1].includes('-') || r.prerelease } : null;
  };
  const seen = new Set();
  const list = releases
    .filter((r) => !r.draft && jarOf(r))
    .sort((a, b) => Number(/^v\d/.test(b.tag_name)) - Number(/^v\d/.test(a.tag_name))) // echte v-Releases zuerst
    .map(norm)
    .filter((r) => r && !seen.has(versions.strip(r.tag_name)) && seen.add(versions.strip(r.tag_name)))
    .sort((a, b) => versions.compare(b.tag_name, a.tag_name));
  releaseCache = { at: Date.now(), list };
  return list;
}

// Für das Einstellungsmenü: die letzten 3 stabilen und die letzten 2 Testversionen.
async function listLoothubVersions() {
  return versions.summarize(await loothubReleases());
}

// Installiert Loothub+. choice = 'latest' (neueste stabile), 'latest-test' (neueste inkl. Testversionen)
// oder ein Release-Tag. Mit update=false wird nur geladen, wenn nichts oder eine andere als die
// fest gewählte Version installiert ist.
async function ensureLoothub(modsDir, log, choice = 'latest', { update = true } = {}) {
  const installed = installedLoothub(modsDir);
  if (!update && installed) {
    const pinned = choice !== 'latest' && choice !== 'latest-test';
    if (!pinned || versions.same(installed, choice)) return { version: installed, isNew: false };
  }
  const rel = versions.pickRelease(await loothubReleases(), choice);
  if (!rel) {
    throw new Error(choice.startsWith('latest')
      ? 'Kein passendes Loothub+-Release auf GitHub gefunden.'
      : `Loothub+ ${choice} gibt es auf GitHub nicht mehr.`);
  }
  const asset = jarOf(rel);
  const isNew = await placeMod(modsDir, matcher('loothub'), asset.name, asset.browser_download_url, log, `Loothub+ ${rel.tag_name}`);
  if (!isNew) log(`Loothub+ ${rel.tag_name} ist installiert.`);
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

// Gibt es Updates? Prüft nur, lädt nichts. Was noch gar nicht installiert ist, zählt nicht als Update
// (das installiert „Spielen“ ohnehin). Ergebnis: Liste wie ["Loothub+ 1.1.3", "Sodium 0.6.14"].
async function checkUpdates(root, { loothub = true, loothubChoice = 'latest', build = true } = {}) {
  const modsDir = path.join(root, 'mods');
  const items = [];
  const jobs = [];

  jobs.push((async () => {
    const have = installedFabric(root);
    if (!have) return;
    const { loader, id } = await latestFabric();
    if (id !== have) items.push(`Fabric Loader ${loader}`);
  })());

  let files = [];
  try { files = fs.readdirSync(modsDir); } catch { /* noch nichts installiert */ }
  for (const m of activeMods({ build })) {
    jobs.push((async () => {
      if (!files.some((f) => m.match(f) && f.toLowerCase().endsWith('.jar'))) return;
      const { v, f } = await latestModrinth(m.slug, m.label);
      if (!files.includes(f.filename)) items.push(`${m.label} ${v.version_number}`);
    })());
  }

  if (loothub) {
    jobs.push((async () => {
      const installed = installedLoothub(modsDir);
      if (!installed) return;
      const rel = versions.pickRelease(await loothubReleases(), loothubChoice);
      if (rel && !versions.same(rel.tag_name, installed)) items.push(`Loothub+ ${versions.strip(rel.tag_name)}`);
    })());
  }

  const results = await Promise.allSettled(jobs);
  const failed = results.filter((r) => r.status === 'rejected').length;
  return { items, failed };
}

module.exports = {
  checkUpdates, setBuildModsEnabled, applyPrinterRules,
  ensureJava, ensureFabric, ensureBuiltinMods, ensureLoothub, listLoothubVersions,
  setLoothubEnabled, installedLoothub, installedFabric, builtinModsPresent,
};
