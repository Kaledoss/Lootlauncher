const $ = (id) => document.getElementById(id);
const logEl = $('log');

function setLog(msg, isError = false) {
  logEl.textContent = msg;
  logEl.classList.toggle('error', isError);
}

function render(s) {
  const acc = $('account');
  acc.innerHTML = '';
  if (!s.accounts.length) {
    acc.add(new Option('Kein Konto angemeldet', ''));
  } else {
    for (const a of s.accounts) acc.add(new Option(a.name, a.uuid, false, a.uuid === s.selected));
  }
  acc.disabled = !s.accounts.length;
  $('logout').disabled = !s.accounts.length;
  $('ram').value = String(s.settings.ramMb);
  $('channel').value = s.settings.testVersions ? 'test' : 'stable';
  $('loothub').value = s.settings.loothub ? 'on' : 'off';
  $('channel').disabled = !s.settings.loothub;
  $('join').value = s.settings.autoJoin ? 'yes' : 'no';
  $('server').textContent = s.server.name;
  const lh = !s.settings.loothub ? 'Loothub+ aus'
    : `Loothub+ ${s.loothubVersion || '(wird beim Start installiert)'}`;
  $('version').textContent = `Minecraft ${s.mcVersion} · Fabric · Iris · ${lh}`;
  setRunning(s.running);
}

function setRunning(r) {
  $('play').disabled = r;
  $('update').disabled = r;
  $('play').textContent = r ? 'Läuft …' : 'Spielen';
}

async function run(fn) {
  try { render(await fn()); } catch (e) { setLog(clean(e), true); }
}
const clean = (e) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

$('login').onclick = () => { setLog('Microsoft-Anmeldung geöffnet …'); run(window.loot.login).then(() => setLog('Angemeldet.')); };
$('logout').onclick = () => run(window.loot.logout);
$('account').onchange = (e) => run(() => window.loot.saveSettings({ selected: e.target.value }));
$('ram').onchange = (e) => run(() => window.loot.saveSettings({ settings: { ramMb: Number(e.target.value) } }));
$('channel').onchange = (e) => run(() => window.loot.saveSettings({ settings: { testVersions: e.target.value === 'test' } }));
$('loothub').onchange = (e) => run(() => window.loot.saveSettings({ settings: { loothub: e.target.value === 'on' } }));
$('join').onchange = (e) => run(() => window.loot.saveSettings({ settings: { autoJoin: e.target.value === 'yes' } }));
$('update').onclick = async () => {
  $('update').disabled = true;
  $('play').disabled = true;
  try {
    const r = await window.loot.update();
    setLog(r.changed.length ? `Aktualisiert: ${r.changed.join(', ')}` : 'Alles ist auf dem neuesten Stand.');
    render(r.state);
  } catch (e) { setLog(clean(e), true); setRunning(false); }
};
$('folder').onclick = () => window.loot.openFolder();
$('play').onclick = async () => {
  $('fill').style.width = '0';
  try { await window.loot.play(); } catch (e) { setLog(clean(e), true); setRunning(false); }
};

window.loot.on('log', (m) => setLog(m));
window.loot.on('progress', (p) => { $('fill').style.width = `${Math.round(p * 100)}%`; });
window.loot.on('running', setRunning);

// ---------- Launcher-Update ----------
function renderLauncherUpdate(u) {
  const box = $('lupdate'), text = $('lupdate-text'), btn = $('lupdate-btn');
  if (u.current) $('lversion').textContent = `Lootlauncher ${u.current}`;
  const show = (t, withBtn) => { box.classList.remove('hidden'); text.textContent = t; btn.classList.toggle('hidden', !withBtn); };
  if (u.status === 'downloading') show(`Launcher-Update ${u.version} wird geladen … ${u.percent ?? 0} %`, false);
  else if (u.status === 'ready') show(`Launcher-Update ${u.version} ist bereit.`, true);
  else box.classList.add('hidden');
}
$('lupdate-btn').onclick = () => window.loot.launcherInstall().catch((e) => setLog(clean(e), true));
window.loot.on('launcher-update', renderLauncherUpdate);
window.loot.launcherState().then(renderLauncherUpdate);

window.loot.getState().then(render);
