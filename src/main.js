const { app, BrowserWindow, ipcMain, safeStorage, shell, dialog, screen } = require('electron');
const fs = require('fs');
const path = require('path');
const { Auth } = require('msmc');
const { Client } = require('minecraft-launcher-core');
const selfUpdate = require('./selfupdate');
const cfg = require('./config');
const setup = require('./setup');
const shaders = require('./shaders');
const bridge = require('./bridge');
const hotkeys = require('./hotkeys');
const loothubApi = require('./loothub-api');
const mods = require('./mods');

const BASE = app.getPath('userData');
// Eigener Spielordner, damit sich nichts mit .minecraft oder LabyMod beißt.
const GAME_ROOT = path.join(BASE, 'minecraft');
const STORE = path.join(BASE, 'lootlauncher.json');

let win;
let running = false;
const APP_ID = 'net.looteria.lootlauncher';
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

// ---------- Speicher (Konten + Einstellungen) ----------
function loadStore() {
  try { return JSON.parse(fs.readFileSync(STORE, 'utf8')); } catch { return {}; }
}
function saveStore(s) {
  fs.mkdirSync(BASE, { recursive: true });
  fs.writeFileSync(STORE, JSON.stringify(s, null, 2));
}
const DEFAULT_SETTINGS = {
  ramMb: cfg.defaultRamMb,
  autoJoin: true,
  loothub: true,
  loothubVersion: 'latest', // 'latest' | 'latest-test' | Tag
  launcherVersion: 'latest', // 'latest' | 'latest-test' | Tag
  hotkeys: hotkeys.defaults(),
  darkLoading: true, // schwarzer statt roter Mojang-Ladebildschirm
  windowMode: 'maximized', // Minecraft-Fenster beim Start: maximized | normal | fullscreen
  mods: mods.defaults(), // mitgebrachte Mods an/aus (siehe mods.js)
};
let store = Object.assign({ accounts: [], selected: null }, loadStore());
// ältere Speicherstände übernehmen (früher: testVersions an/aus)
if (store.settings && store.settings.testVersions && !store.settings.loothubVersion) {
  store.settings.loothubVersion = 'latest-test';
}
store.settings = { ...DEFAULT_SETTINGS, ...(store.settings || {}) };
store.settings.hotkeys = hotkeys.normalize(store.settings.hotkeys);
if (store.settings.buildMods === false) { // früher: ein Schalter für Litematica + Printer
  store.settings.mods = mods.toggle(store.settings.mods, 'litematica', false);
}
delete store.settings.buildMods;
store.settings.mods = mods.normalize(store.settings.mods);
delete store.settings.testVersions;

// Refresh-Token wird mit dem Schlüsselbund des Betriebssystems verschlüsselt.
const enc = (t) => safeStorage.isEncryptionAvailable()
  ? 'enc:' + safeStorage.encryptString(t).toString('base64') : t;
const dec = (t) => t.startsWith('enc:')
  ? safeStorage.decryptString(Buffer.from(t.slice(4), 'base64')) : t;

const newAuth = () => (cfg.azureApp ? new Auth(cfg.azureApp) : new Auth('select_account'));

function publicState() {
  return {
    accounts: store.accounts.map(({ uuid, name }) => ({ uuid, name })),
    selected: store.selected,
    settings: store.settings,
    server: cfg.server,
    modList: mods.MODS.filter((m) => !m.hidden).map((m) => ({
      id: m.id, label: m.label, desc: m.desc, locked: Boolean(m.locked), requires: (m.requires || []).filter((r) => !mods.byId[r].hidden),
    })),
    hotkeyActions: hotkeys.ACTIONS.map(({ id, label, default: d }) => ({ id, label, default: d })),
    mcVersion: cfg.minecraftVersion,
    running,
    loothubVersion: setup.installedLoothub(path.join(GAME_ROOT, 'mods')),
    shader: activeShaderName(),
    launcherVersion: app.getVersion(),
  };
}

function activeShaderName() {
  try {
    const p = fs.readFileSync(path.join(GAME_ROOT, 'config', 'iris.properties'), 'utf8');
    if (!/^enableShaders=true$/m.test(p)) return null;
    const m = p.match(/^shaderPack=(.+)$/m);
    return m ? m[1].replace(/\\(.)/g, '$1') : null;
  } catch { return null; }
}

const send = (ch, data) => win && !win.isDestroyed() && win.webContents.send(ch, data);
const log = (msg) => send('log', msg);
const progress = (p) => send('progress', p);

// ---------- Fenster ----------
function createWindow() {
  win = new BrowserWindow({
    width: 1000, height: 620, minWidth: 860, minHeight: 540,
    backgroundColor: '#14100c',
    title: 'Lootlauncher',
    icon: path.join(__dirname, 'renderer', 'img', 'crown.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // Portable .exe: Windows startet eigentlich eine entpackte Kopie im Temp-Ordner. Ohne diese Angaben
  // würde „An Taskleiste anheften“ auf diese Kopie zeigen, die nach dem Beenden verschwindet.
  const exe = process.env.PORTABLE_EXECUTABLE_FILE;
  if (process.platform === 'win32' && exe) {
    win.setAppDetails({
      appId: APP_ID,
      appIconPath: exe,
      appIconIndex: 0,
      relaunchCommand: `"${exe}"`,
      relaunchDisplayName: 'Lootlauncher',
    });
  }
}

// ---------- IPC ----------
ipcMain.handle('state', () => publicState());

ipcMain.handle('login', async () => {
  const xbox = await newAuth().launch('electron', { width: 500, height: 650, title: 'Microsoft-Anmeldung' });
  const mc = await xbox.getMinecraft();
  const acc = { uuid: mc.profile.id, name: mc.profile.name, refresh: enc(xbox.save()) };
  store.accounts = store.accounts.filter((a) => a.uuid !== acc.uuid).concat(acc);
  store.selected = acc.uuid;
  saveStore(store);
  return publicState();
});

ipcMain.handle('logout', () => {
  store.accounts = store.accounts.filter((a) => a.uuid !== store.selected);
  store.selected = store.accounts[0]?.uuid ?? null;
  saveStore(store);
  return publicState();
});

ipcMain.handle('settings', async (_e, s) => {
  if (s.selected !== undefined) store.selected = s.selected;
  if (s.settings) store.settings = { ...store.settings, ...s.settings };
  store.settings.hotkeys = hotkeys.normalize(store.settings.hotkeys);
  store.settings.mods = mods.normalize(store.settings.mods);
  store.settings.hotkeyLabels = Object.fromEntries(Object.entries(store.settings.hotkeyLabels || {})
    .filter(([k, v]) => k in store.settings.hotkeys && typeof v === 'string' && v.length <= 24));
  saveStore(store);
  if (s.settings && 'loothub' in s.settings && !running) {
    await setup.setLoothubEnabled(path.join(GAME_ROOT, 'mods'), store.settings.loothub);
  }
  if (s.modToggle) {
    store.settings.mods = mods.toggle(store.settings.mods, s.modToggle.id, Boolean(s.modToggle.on));
    saveStore(store);
    if (!running) await setup.setModsEnabled(path.join(GAME_ROOT, 'mods'), store.settings.mods);
  }
  if (s.modToggle || (s.settings && ['loothub', 'loothubVersion'].some((k) => k in s.settings))) checkModUpdates();
  // Andere Launcher-Version gewählt → sofort holen und neu starten (nicht während Minecraft läuft).
  if (s.settings && 'launcherVersion' in s.settings && !running) checkLauncherUpdate(true);
  return publicState();
});

ipcMain.handle('open-folder', () => {
  fs.mkdirSync(GAME_ROOT, { recursive: true });
  shell.openPath(GAME_ROOT);
});

// ---------- Minecraft-Sitzung (für den Loothub-Server) ----------
const sessions = new Map(); // uuid → { uuid, name, accessToken, at }
function rememberSession(mc) {
  const a = mc.mclc();
  sessions.set(mc.profile.id, { uuid: mc.profile.id, name: mc.profile.name, accessToken: a.access_token, at: Date.now() });
}
async function currentSession() {
  const acc = store.accounts.find((a) => a.uuid === store.selected);
  if (!acc) throw new Error('Bitte zuerst ein Konto anmelden.');
  const cached = sessions.get(acc.uuid);
  if (cached && Date.now() - cached.at < 12 * 3600 * 1000) return cached;
  const xbox = await newAuth().refresh(dec(acc.refresh));
  const mc = await xbox.getMinecraft();
  acc.refresh = enc(xbox.save());
  saveStore(store);
  rememberSession(mc);
  return sessions.get(acc.uuid);
}

// ---------- Freunde (dieselbe Liste wie in Loothub+) ----------
async function friendsCall(fn) {
  const res = await fn(await currentSession());
  if (res && res.error) throw new Error(loothubApi.errorText(res.error));
  return res;
}
ipcMain.handle('friends-list', () => friendsCall((s) => loothubApi.friends.list(s)));
ipcMain.handle('friends-add', (_e, name) => friendsCall((s) => loothubApi.friends.add(s, name)));
ipcMain.handle('friends-act', (_e, { op, u }) => friendsCall((s) => loothubApi.friends.act(s, op, u)));

// ---------- Verbindung zu Loothub+ im Spiel ----------
let currentAccount = null; // { name, uuid } des gerade spielenden Kontos

const bridgeRoutes = {
  'GET /v1/info': () => ({
    launcher: 'Lootlauncher',
    version: app.getVersion(),
    account: currentAccount,
    server: cfg.server,
    hotkeys: store.settings.hotkeys,
  }),
  'GET /v1/hotkeys': () => store.settings.hotkeys,
  'POST /v1/focus': () => {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  },
};

// ---------- Mod-Menü im Spiel (Loothub+) ----------
// Der Launcher schreibt die Liste der Mods nach config/loothub/lootlauncher-mods.json.
// Loothub+ zeigt sie im Mod-Menü und legt gewünschte Änderungen in lootlauncher-mods-wanted.json ab;
// die übernimmt der Launcher beim nächsten Start (geladene Mods lassen sich nicht im laufenden Spiel tauschen).
const modsFile = () => path.join(GAME_ROOT, 'config', 'loothub', 'lootlauncher-mods.json');
const wantedFile = () => path.join(GAME_ROOT, 'config', 'loothub', 'lootlauncher-mods-wanted.json');

async function writeModsForGame() {
  const modsDir = path.join(GAME_ROOT, 'mods');
  const list = mods.MODS.filter((m) => !m.hidden).map((m) => ({
    id: m.id, name: m.label, desc: m.desc,
    enabled: store.settings.mods[m.id] !== false, locked: Boolean(m.locked),
    requires: (m.requires || []).filter((r) => !mods.byId[r].hidden),
    file: setup.installedModFile(modsDir, m),
  }));
  list.push({
    id: 'loothub', name: 'Loothub+', desc: 'Markt, Jobs, Freunde und mehr für OPSUCHT',
    enabled: store.settings.loothub, locked: false, requires: [], file: null,
  });
  await fs.promises.mkdir(path.dirname(modsFile()), { recursive: true });
  await fs.promises.writeFile(modsFile(), JSON.stringify({ launcher: app.getVersion(), mods: list }, null, 2));
}

function applyWantedFromGame() {
  let wanted;
  try { wanted = JSON.parse(fs.readFileSync(wantedFile(), 'utf8')).mods; } catch { return false; }
  try { fs.rmSync(wantedFile(), { force: true }); } catch { /* egal */ }
  if (!wanted || typeof wanted !== 'object') return false;
  for (const [id, on] of Object.entries(wanted)) {
    if (typeof on !== 'boolean') continue;
    if (id === 'loothub') store.settings.loothub = on;
    else if (mods.byId[id]) store.settings.mods = mods.toggle(store.settings.mods, id, on);
  }
  saveStore(store);
  send('state', publicState());
  log('Mod-Änderungen aus dem Spiel übernommen.');
  return true;
}

// Minecraft-Option „Einfarbiges Logo“ (schwarzer Ladebildschirm) in options.txt setzen, Rest unverändert lassen.
async function applyGameOptions() {
  const file = path.join(GAME_ROOT, 'options.txt');
  let lines = [];
  try { lines = (await fs.promises.readFile(file, 'utf8')).split(/\r?\n/); } catch { /* erster Start */ }
  const set = { darkMojangStudiosBackground: store.settings.darkLoading ? 'true' : 'false' };
  const done = new Set();
  lines = lines.map((l) => {
    const k = l.split(':', 1)[0];
    if (k in set) { done.add(k); return `${k}:${set[k]}`; }
    return l;
  });
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  for (const [k, v] of Object.entries(set)) if (!done.has(k)) lines.push(`${k}:${v}`);
  await fs.promises.mkdir(GAME_ROOT, { recursive: true });
  await fs.promises.writeFile(file, lines.join('\n') + '\n');
}

// Datei für Loothub+: Version, Verbindung und Hotkeys (wird bei jedem Start neu geschrieben).
async function writeGameLink(b) {
  const dir = path.join(GAME_ROOT, 'config', 'loothub');
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, 'lootlauncher.json'), JSON.stringify({
    launcher: 'Lootlauncher',
    version: app.getVersion(),
    bridge: { url: b.url, token: b.token },
    account: currentAccount,
    hotkeys: store.settings.hotkeys,
  }, null, 2));
}

// ---------- Shader ----------
const notWhileRunning = () => {
  if (running) throw new Error('Shader bitte ändern, wenn Minecraft geschlossen ist.');
};
ipcMain.handle('shaders-list', () => shaders.list(GAME_ROOT));
ipcMain.handle('shaders-set', (_e, name) => { notWhileRunning(); return shaders.setActive(GAME_ROOT, name); });
ipcMain.handle('shaders-remove', (_e, name) => { notWhileRunning(); return shaders.remove(GAME_ROOT, name); });
ipcMain.handle('shaders-search', (_e, q) => shaders.search(q));
ipcMain.handle('shaders-install', async (_e, { id, activate }) => {
  const r = await shaders.install(GAME_ROOT, id, (p) => send('shader-progress', { id, p }));
  if (activate && !running) await shaders.setActive(GAME_ROOT, r.installed);
  return { ...r, ...(await shaders.list(GAME_ROOT)) };
});
ipcMain.handle('shaders-import', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Shaderpacks hinzufügen',
    filters: [{ name: 'Shaderpacks', extensions: ['zip'] }],
    properties: ['openFile', 'multiSelections'],
  });
  if (res.canceled) return { added: [], ...(await shaders.list(GAME_ROOT)) };
  return shaders.importFiles(GAME_ROOT, res.filePaths);
});
ipcMain.handle('shaders-open-folder', async () => {
  await fs.promises.mkdir(shaders.packDir(GAME_ROOT), { recursive: true });
  shell.openPath(shaders.packDir(GAME_ROOT));
});
ipcMain.handle('open-external', (_e, url) => {
  if (/^https:\/\/modrinth\.com\//.test(url)) shell.openExternal(url);
});

// ---------- Gibt es Updates? (steuert die Start-Buttons) ----------
let updateInfo = { checked: false, items: [] };
let updateCheck = null;
function checkModUpdates() {
  if (updateCheck) return updateCheck;
  updateCheck = setup.checkUpdates(GAME_ROOT, {
    loothub: store.settings.loothub, loothubChoice: store.settings.loothubVersion, modsState: store.settings.mods,
  }).then((r) => {
    updateInfo = { checked: true, items: r.items };
    send('updates', updateInfo);
    return updateInfo;
  }).catch(() => updateInfo).finally(() => { updateCheck = null; });
  return updateCheck;
}
ipcMain.handle('updates', () => checkModUpdates());
setInterval(() => { if (!running) checkModUpdates(); }, 30 * 60 * 1000);

// Versionslisten für das Einstellungsmenü (letzte 3 stabile, letzte 2 Testversionen).
ipcMain.handle('versions', async () => {
  const safe = (p) => p.then((v) => v, (e) => ({ error: String(e.message || e) }));
  const [loothub, launcher] = await Promise.all([
    safe(setup.listLoothubVersions()),
    safe(selfUpdate.listVersions()),
  ]);
  return { loothub, launcher };
});

ipcMain.handle('play', async (_e, { update = true } = {}) => {
  if (running) return;
  const acc = store.accounts.find((a) => a.uuid === store.selected);
  if (!acc) throw new Error('Bitte zuerst mit einem Microsoft-Konto anmelden.');
  running = true;
  send('running', true);
  try {
    log(`Melde ${acc.name} an …`);
    const xbox = await newAuth().refresh(dec(acc.refresh));
    const mc = await xbox.getMinecraft();
    acc.refresh = enc(xbox.save()); // Token rotiert – neu speichern
    saveStore(store);
    rememberSession(mc);

    const java = await setup.ensureJava(BASE, log, progress);
    const modsDir = path.join(GAME_ROOT, 'mods');

    // Fabric + eingebaute Mods: mit Update immer prüfen, ohne Update nur wenn etwas fehlt.
    let fabricId = update ? null : setup.installedFabric(GAME_ROOT);
    if (!fabricId) fabricId = (await setup.ensureFabric(GAME_ROOT, log)).id;
    applyWantedFromGame(); // Änderungen aus dem Mod-Menü im Spiel übernehmen
    const modState = store.settings.mods;
    await setup.setModsEnabled(modsDir, modState);
    if (update || !setup.builtinModsPresent(modsDir, modState)) await setup.ensureBuiltinMods(modsDir, log, modState);
    await setup.setModsEnabled(modsDir, modState);
    if (modState['litematica-printer']) {
      const pr = await setup.applyPrinterRules(GAME_ROOT);
      log(`Printer nach OPSUCHT-Regeln: Intervall ${pr.interval}, Reichweite ${pr.range}`);
    }

    await setup.setLoothubEnabled(modsDir, store.settings.loothub);
    if (store.settings.loothub) {
      try {
        await setup.ensureLoothub(modsDir, log, store.settings.loothubVersion, { update });
      } catch (e) {
        log(`Loothub+ übersprungen: ${e.message}`);
      }
    } else {
      log('Loothub+ ist ausgeschaltet.');
    }
    send('state', publicState());
    if (update) { updateInfo = { checked: true, items: [] }; send('updates', updateInfo); }

    // Verbindung für Loothub+ vorbereiten
    currentAccount = { name: mc.profile.name, uuid: mc.profile.id };
    const link = await bridge.start(bridgeRoutes);
    await writeGameLink(link);
    await writeModsForGame();
    await applyGameOptions();

    log('Lade Minecraft-Dateien …');
    const client = new Client();
    client.on('progress', (e) => e.total && progress(e.task / e.total));
    client.on('debug', (m) => console.log(m));
    client.on('data', (m) => console.log(String(m).trimEnd()));
    client.on('close', (code) => {
      running = false;
      send('running', false);
      if (code === 0) log('Minecraft wurde beendet.');
      else log('Minecraft ist abgestürzt. Den Absturzbericht findest du im Spielordner unter „crash-reports“.');
      if (applyWantedFromGame()) {
        setup.setModsEnabled(path.join(GAME_ROOT, 'mods'), store.settings.mods)
          .then(() => setup.setLoothubEnabled(path.join(GAME_ROOT, 'mods'), store.settings.loothub)).catch(() => {});
      }
      checkModUpdates();
      if (win && !win.isDestroyed()) win.show();
    });

    const opts = {
      root: GAME_ROOT,
      javaPath: java,
      authorization: mc.mclc(),
      // Typ „Lootlauncher“ erscheint im Spiel unten links im Hauptmenü und im F3-Menü.
      version: { number: cfg.minecraftVersion, type: 'Lootlauncher', custom: fabricId },
      customArgs: bridge.jvmArgs(app.getVersion()),
      memory: { max: `${store.settings.ramMb}M`, min: '1024M' },
    };
    // Fenster beim Start: maximiert (Loothub+ maximiert das Fenster; ohne Loothub+ wenigstens bildschirmgroß),
    // normal oder Vollbild
    if (store.settings.windowMode === 'fullscreen') {
      opts.window = { fullscreen: true };
    } else if (store.settings.windowMode !== 'normal') {
      const d = screen.getPrimaryDisplay();
      opts.window = {
        width: Math.round(d.workAreaSize.width * d.scaleFactor),
        height: Math.round(d.workAreaSize.height * d.scaleFactor * 0.94), // Platz für die Titelleiste
      };
      opts.customArgs = [...opts.customArgs, '-Dlootlauncher.window=maximized'];
    }
    if (store.settings.autoJoin) opts.quickPlay = { type: 'multiplayer', identifier: cfg.server.address };

    const proc = await client.launch(opts);
    if (!proc) throw new Error('Minecraft konnte nicht gestartet werden (Details in der Konsole).');
    log(`Minecraft startet${store.settings.autoJoin ? ` und verbindet zu ${cfg.server.name}` : ''} …`);
    progress(1);
    setTimeout(() => win && !win.isDestroyed() && running && win.minimize(), 4000);
  } catch (e) {
    running = false;
    send('running', false);
    throw e;
  }
});

// ---------- Launcher-Selbstupdate (GitHub-Releases von Kaledoss/Lootlauncher) ----------
const checkLauncherUpdate = (autoInstall = true) => selfUpdate.check(
  (u) => send('launcher-update', { ...u, current: app.getVersion() }),
  { choice: store.settings.launcherVersion, autoInstall },
);

ipcMain.handle('launcher-update-state', () => ({ ...selfUpdate.getState(), current: app.getVersion() }));
ipcMain.handle('launcher-install', () => {
  if (running) throw new Error('Bitte erst Minecraft beenden.');
  selfUpdate.install();
});

app.whenReady().then(() => {
  createWindow();
  // Beim Start: passende Launcher-Version holen und direkt installieren.
  win.webContents.once('did-finish-load', () => checkLauncherUpdate(true));
});
app.on('window-all-closed', () => app.quit());
