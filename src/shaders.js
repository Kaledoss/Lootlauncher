// Shader-Verwaltung: installierte Shaderpacks, aktiver Shader (über die Iris-Konfiguration),
// Suche und Download über Modrinth, eigene Shaderpacks hinzufügen und entfernen.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const cfg = require('./config');

const UA = { 'User-Agent': 'Lootlauncher (github.com/Kaledoss/Lootlauncher)' };

const packDir = (root) => path.join(root, 'shaderpacks');
const irisFile = (root) => path.join(root, 'config', 'iris.properties');

// ---------- Iris-Konfiguration ----------
function readIris(root) {
  try {
    const lines = fs.readFileSync(irisFile(root), 'utf8').split(/\r?\n/);
    const props = {};
    for (const l of lines) {
      const m = l.match(/^\s*([^#!][^=]*?)\s*=\s*(.*)$/);
      if (m) props[m[1]] = m[2].replace(/\\(.)/g, '$1');
    }
    return { lines, props };
  } catch { return { lines: [], props: {} }; }
}

// Ändert nur die nötigen Schlüssel und lässt alle anderen Iris-Einstellungen stehen.
async function writeIris(root, changes) {
  const { lines } = readIris(root);
  const esc = (v) => String(v).replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/=/g, '\\=');
  const done = new Set();
  const out = lines.map((l) => {
    const m = l.match(/^\s*([^#!][^=]*?)\s*=/);
    if (m && m[1] in changes) { done.add(m[1]); return `${m[1]}=${esc(changes[m[1]])}`; }
    return l;
  }).filter((l, i, arr) => !(i === arr.length - 1 && l === ''));
  for (const [k, v] of Object.entries(changes)) if (!done.has(k)) out.push(`${k}=${esc(v)}`);
  await fsp.mkdir(path.dirname(irisFile(root)), { recursive: true });
  await fsp.writeFile(irisFile(root), out.join('\n') + '\n');
}

// ---------- Installierte Shader ----------
async function list(root) {
  await fsp.mkdir(packDir(root), { recursive: true });
  const entries = await fsp.readdir(packDir(root), { withFileTypes: true });
  const packs = entries
    .filter((e) => (e.isFile() && e.name.toLowerCase().endsWith('.zip')) || e.isDirectory())
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, 'de'));
  const { props } = readIris(root);
  const enabled = props.enableShaders === 'true';
  const active = enabled && packs.includes(props.shaderPack) ? props.shaderPack : '';
  return { packs, active };
}

// name = Dateiname eines installierten Shaders oder '' für „Aus“.
async function setActive(root, name) {
  if (name) {
    const { packs } = await list(root);
    if (!packs.includes(name)) throw new Error(`Shader „${name}“ ist nicht installiert.`);
    await writeIris(root, { shaderPack: name, enableShaders: 'true' });
  } else {
    await writeIris(root, { enableShaders: 'false' });
  }
  return list(root);
}

async function remove(root, name) {
  const target = path.join(packDir(root), path.basename(name));
  await fsp.rm(target, { recursive: true, force: true });
  const { props } = readIris(root);
  if (props.shaderPack === name) await writeIris(root, { enableShaders: 'false' });
  return list(root);
}

// Eigene Shaderpacks (.zip) in den Ordner kopieren.
async function importFiles(root, files) {
  await fsp.mkdir(packDir(root), { recursive: true });
  const added = [];
  for (const f of files) {
    if (!f.toLowerCase().endsWith('.zip')) continue;
    await fsp.copyFile(f, path.join(packDir(root), path.basename(f)));
    added.push(path.basename(f));
  }
  return { added, ...(await list(root)) };
}

// ---------- Modrinth ----------
async function getJson(url) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`Modrinth antwortet mit HTTP ${res.status}`);
  return res.json();
}

async function search(query = '') {
  const facets = encodeURIComponent(JSON.stringify([['project_type:shader'], ['categories:iris']]));
  const q = encodeURIComponent(query.trim());
  const data = await getJson(
    `https://api.modrinth.com/v2/search?query=${q}&facets=${facets}&index=${q ? 'relevance' : 'downloads'}&limit=20`,
  );
  return data.hits.map((h) => ({
    id: h.project_id,
    slug: h.slug,
    title: h.title,
    author: h.author,
    description: h.description,
    downloads: h.downloads,
    icon: h.icon_url || '',
    url: `https://modrinth.com/shader/${h.slug}`,
  }));
}

// Lädt die passende Version eines Shaders (bevorzugt für die eigene Minecraft-Version).
async function install(root, projectId, onProgress) {
  const base = `https://api.modrinth.com/v2/project/${encodeURIComponent(projectId)}/version`;
  const gv = encodeURIComponent(JSON.stringify([cfg.minecraftVersion]));
  let versions = await getJson(`${base}?game_versions=${gv}`);
  if (!versions.length) versions = await getJson(base); // Shader laufen meist versionsübergreifend
  const irisOk = (v) => !v.loaders?.length || v.loaders.includes('iris');
  const v = versions.find((x) => irisOk(x) && x.version_type === 'release') || versions.find(irisOk);
  if (!v) throw new Error('Keine passende Shader-Version gefunden.');
  const file = v.files.find((x) => x.primary) || v.files[0];
  const name = path.basename(file.filename);
  const target = path.join(packDir(root), name);
  await fsp.mkdir(packDir(root), { recursive: true });

  const res = await fetch(file.url, { headers: UA });
  if (!res.ok) throw new Error(`Download fehlgeschlagen (HTTP ${res.status})`);
  const total = Number(res.headers.get('content-length')) || file.size || 0;
  let done = 0;
  const body = Readable.fromWeb(res.body);
  body.on('data', (c) => { done += c.length; if (total && onProgress) onProgress(done / total); });
  await pipeline(body, fs.createWriteStream(target + '.part'));
  await fsp.rename(target + '.part', target);

  // Ältere Versionen desselben Shaders entfernen (gleicher Namensanfang vor der Versionsnummer).
  const stem = name.replace(/[ _-]*v?\d.*$/i, '').toLowerCase();
  if (stem.length >= 4) {
    for (const f of await fsp.readdir(packDir(root))) {
      if (f !== name && f.toLowerCase().endsWith('.zip') && f.toLowerCase().replace(/[ _-]*v?\d.*$/i, '') === stem) {
        await fsp.rm(path.join(packDir(root), f), { force: true });
      }
    }
  }
  return { installed: name, version: v.version_number };
}

module.exports = { list, setActive, remove, importFiles, search, install, packDir };
