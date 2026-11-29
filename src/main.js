const { app, BrowserWindow, ipcMain, safeStorage, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { Auth } = require('msmc');
const { Client } = require('minecraft-launcher-core');
const selfUpdate = require('./selfupdate');
const cfg = require('./config');
const setup = require('./setup');

const BASE = app.getPath('userData');
// Eigener Spielordner, damit sich nichts mit .minecraft oder LabyMod beißt.
const GAME_ROOT = path.join(BASE, 'minecraft');
const STORE = path.join(BASE, 'lootlauncher.json');

let win;
let running = false;

// ---------- Speicher (Konten + Einstellungen) ----------
function loadStore() {
  try { return JSON.parse(fs.readFileSync(STORE, 'utf8')); } catch { return {}; }
}
function saveStore(s) {
  fs.mkdirSync(BASE, { recursive: true });
  fs.writeFileSync(STORE, JSON.stringify(s, null, 2));
}
let store = Object.assign(
  { accounts: [], selected: null, settings: { ramMb: cfg.defaultRamMb, testVersions: false, autoJoin: true, loothub: true } },
  loadStore(),
);
store.settings = { loothub: true, ...store.settings }; // ältere Speicherstände ergänzen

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
    mcVersion: cfg.minecraftVersion,
    running,
    loothubVersion: setup.installedLoothub(path.join(GAME_ROOT, 'mods')),
  };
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
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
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
  saveStore(store);
  if (s.settings && 'loothub' in s.settings && !running) {
    await setup.setLoothubEnabled(path.join(GAME_ROOT, 'mods'), store.settings.loothub);
  }
  return publicState();
});

ipcMain.handle('open-folder', () => {
  fs.mkdirSync(GAME_ROOT, { recursive: true });
  shell.openPath(GAME_ROOT);
});

// Prüft Fabric, Fabric API und Loothub+ auf neue Versionen, ohne das Spiel zu starten.
ipcMain.handle('update', async () => {
  if (running) throw new Error('Während Minecraft läuft, kann nicht aktualisiert werden.');
  const modsDir = path.join(GAME_ROOT, 'mods');
  const changed = [];
  log('Suche nach Updates …');
  checkLauncherUpdate();
  const fabric = await setup.ensureFabric(GAME_ROOT, log);
  if (fabric.isNew) changed.push(`Fabric Loader ${fabric.loader}`);
  for (const m of await setup.ensureBuiltinMods(modsDir, log)) {
    if (m.isNew) changed.push(`${m.label} ${m.version}`);
  }
  if (store.settings.loothub) {
    const lh = await setup.ensureLoothub(modsDir, log, store.settings.testVersions);
    if (lh.isNew) changed.push(`Loothub+ ${lh.version}`);
  }
  return { changed, state: publicState() };
});

ipcMain.handle('play', async () => {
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

    const java = await setup.ensureJava(BASE, log, progress);
    const fabricId = (await setup.ensureFabric(GAME_ROOT, log)).id;
    const modsDir = path.join(GAME_ROOT, 'mods');
    await setup.ensureBuiltinMods(modsDir, log);
    await setup.setLoothubEnabled(modsDir, store.settings.loothub);
    if (store.settings.loothub) {
      try {
        await setup.ensureLoothub(modsDir, log, store.settings.testVersions);
      } catch (e) {
        log(`Loothub+-Update übersprungen: ${e.message}`);
      }
    } else {
      log('Loothub+ ist ausgeschaltet.');
    }

    log('Lade Minecraft-Dateien …');
    const client = new Client();
    client.on('progress', (e) => e.total && progress(e.task / e.total));
    client.on('debug', (m) => console.log(m));
    client.on('data', (m) => console.log(String(m).trimEnd()));
    client.on('close', (code) => {
      running = false;
      send('running', false);
      log(code === 0 ? 'Minecraft wurde beendet.' : `Minecraft wurde mit Code ${code} beendet.`);
      if (win && !win.isDestroyed()) win.show();
    });

    const opts = {
      root: GAME_ROOT,
      javaPath: java,
      authorization: mc.mclc(),
      version: { number: cfg.minecraftVersion, type: 'release', custom: fabricId },
      memory: { max: `${store.settings.ramMb}M`, min: '1024M' },
    };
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
const checkLauncherUpdate = () => selfUpdate.check((u) => send('launcher-update', { ...u, current: app.getVersion() }));

ipcMain.handle('launcher-update-state', () => ({ ...selfUpdate.getState(), current: app.getVersion() }));
ipcMain.handle('launcher-check', () => checkLauncherUpdate());
ipcMain.handle('launcher-install', () => {
  if (running) throw new Error('Bitte erst Minecraft beenden.');
  selfUpdate.install();
});

app.whenReady().then(() => {
  createWindow();
  win.webContents.once('did-finish-load', () => checkLauncherUpdate());
});
app.on('window-all-closed', () => app.quit());
