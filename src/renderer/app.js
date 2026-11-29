const $ = (id) => document.getElementById(id);
const logEl = $('log');
let state = null;
let busy = false;

function setLog(msg, isError = false) {
  logEl.textContent = msg;
  logEl.classList.toggle('error', isError);
}
const clean = (e) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

// ---------- Hauptbildschirm ----------
function render(s) {
  state = s;
  const acc = $('account');
  acc.innerHTML = '';
  if (!s.accounts.length) acc.add(new Option('Kein Konto angemeldet', ''));
  for (const a of s.accounts) acc.add(new Option(a.name, a.uuid, false, a.uuid === s.selected));
  acc.disabled = !s.accounts.length;
  $('logout').disabled = !s.accounts.length;

  $('server').textContent = s.server.name;
  $('lversion').textContent = `Version ${s.launcherVersion}`;
  const lh = !s.settings.loothub ? 'Loothub+ aus'
    : `Loothub+ ${s.loothubVersion || '(wird beim Start installiert)'}`;
  $('version').textContent = `Minecraft ${s.mcVersion} · Fabric · Iris · ${lh}`;

  $('loothub').value = s.settings.loothub ? 'on' : 'off';
  $('loothub-version').disabled = !s.settings.loothub;
  $('ram').value = String(s.settings.ramMb);
  $('join').value = s.settings.autoJoin ? 'yes' : 'no';
  setRunning(s.running);
}

function setRunning(r) {
  busy = r;
  $('play-update').disabled = r;
  $('play-noupdate').disabled = r;
  $('play-update').textContent = r ? 'Läuft …' : 'Aktualisieren & spielen';
}

async function run(fn) {
  try { render(await fn()); } catch (e) { setLog(clean(e), true); }
}

async function play(update) {
  $('fill').style.width = '0';
  setRunning(true);
  try { await window.loot.play(update); } catch (e) { setLog(clean(e), true); setRunning(false); }
}
$('play-update').onclick = () => play(true);
$('play-noupdate').onclick = () => play(false);
$('account').onchange = (e) => run(() => window.loot.saveSettings({ selected: e.target.value }));

// ---------- Einstellungen ----------
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('de-DE') : '');

function fillVersions(select, data, current, label) {
  select.innerHTML = '';
  const auto = document.createElement('optgroup');
  auto.label = 'Automatisch';
  auto.append(new Option('Immer neueste stabile Version', 'latest'), new Option('Immer neueste Testversion', 'latest-test'));
  select.append(auto);

  const known = new Set(['latest', 'latest-test']);
  const group = (title, items) => {
    if (!items?.length) return;
    const g = document.createElement('optgroup');
    g.label = title;
    for (const v of items) {
      g.append(new Option(`${v.tag}${v.date ? ` · ${fmtDate(v.date)}` : ''}`, v.tag));
      known.add(v.tag);
    }
    select.append(g);
  };
  if (data && !data.error) {
    group('Stabil (letzte 3)', data.stable);
    group('Testversionen (letzte 2)', data.test);
  }
  if (!known.has(current)) select.append(new Option(`${current} (fest gewählt)`, current));
  select.value = current;
  return data?.error ? `${label}-Versionen konnten nicht geladen werden: ${data.error}` : '';
}

async function loadVersions() {
  $('loothub-hint').textContent = 'Lade Versionen …';
  $('loothub-hint').classList.remove('error');
  const v = await window.loot.versions();
  const e1 = fillVersions($('loothub-version'), v.loothub, state.settings.loothubVersion, 'Loothub+');
  const e2 = fillVersions($('launcher-version'), v.launcher, state.settings.launcherVersion, 'Launcher');
  $('loothub-hint').textContent = e1 || e2 || 'Wird beim nächsten Spielstart installiert.';
  $('loothub-hint').classList.toggle('error', Boolean(e1 || e2));
}

$('open-settings').onclick = () => { $('settings').classList.remove('hidden'); loadVersions(); };
$('close-settings').onclick = () => $('settings').classList.add('hidden');
$('settings').onclick = (e) => { if (e.target === $('settings')) $('settings').classList.add('hidden'); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('settings').classList.add('hidden'); });

const save = (settings) => run(() => window.loot.saveSettings({ settings }));
$('loothub').onchange = (e) => save({ loothub: e.target.value === 'on' });
$('loothub-version').onchange = (e) => save({ loothubVersion: e.target.value });
$('ram').onchange = (e) => save({ ramMb: Number(e.target.value) });
$('join').onchange = (e) => save({ autoJoin: e.target.value === 'yes' });
$('launcher-version').onchange = (e) => {
  if (busy) { setLog('Bitte erst Minecraft beenden.', true); e.target.value = state.settings.launcherVersion; return; }
  save({ launcherVersion: e.target.value });
};
$('folder').onclick = () => window.loot.openFolder();
$('login').onclick = () => {
  setLog('Microsoft-Anmeldung geöffnet …');
  run(window.loot.login).then(() => setLog('Angemeldet.'));
};
$('logout').onclick = () => run(window.loot.logout);

// ---------- Launcher-Update (läuft automatisch) ----------
function renderLauncherUpdate(u) {
  const box = $('lupdate');
  if (u.status === 'downloading' || u.status === 'ready' || u.status === 'installing') {
    box.classList.remove('hidden');
    $('settings').classList.add('hidden');
    $('lupdate-text').textContent = u.status === 'downloading'
      ? `Lootlauncher ${u.version} wird geladen … ${u.percent ?? 0} %`
      : `Lootlauncher ${u.version} wird installiert, der Launcher startet gleich neu …`;
    $('lupdate-fill').style.width = `${u.status === 'downloading' ? u.percent ?? 0 : 100}%`;
  } else {
    box.classList.add('hidden');
    if (u.status === 'error') setLog(`Launcher-Update fehlgeschlagen: ${u.message}`, true);
  }
}

// ---------- Ereignisse ----------
window.loot.on('log', (m) => setLog(m));
window.loot.on('progress', (p) => { $('fill').style.width = `${Math.round(p * 100)}%`; });
window.loot.on('running', setRunning);
window.loot.on('state', render);
window.loot.on('launcher-update', renderLauncherUpdate);

window.loot.getState().then(render);
window.loot.launcherState().then(renderLauncherUpdate);
