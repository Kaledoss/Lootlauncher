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
  const sh = s.shader ? `Shader: ${prettyShader(s.shader)}` : 'Shader aus';
  $('version').textContent = `Minecraft ${s.mcVersion} · Fabric · ${sh} · ${lh}`;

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

const prettyShader = (n) => n.replace(/\.zip$/i, '').replace(/[_]+/g, ' ');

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

$('open-settings').onclick = () => { $('settings').classList.remove('hidden'); loadVersions(); loadShaders(); };
$('close-settings').onclick = () => $('settings').classList.add('hidden');
$('settings').onclick = (e) => { if (e.target === $('settings')) $('settings').classList.add('hidden'); };
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('browser').classList.contains('hidden')) $('browser').classList.add('hidden');
  else $('settings').classList.add('hidden');
});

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

// ---------- Shader ----------
let shaderState = { packs: [], active: '' };
const shaderHint = (msg, err = false) => {
  $('shader-hint').textContent = msg;
  $('shader-hint').classList.toggle('error', err);
};
const refreshState = () => window.loot.getState().then(render);

function renderShaders(st) {
  shaderState = st;
  const sel = $('shader');
  sel.innerHTML = '';
  sel.add(new Option('Aus', ''));
  for (const p of st.packs) sel.add(new Option(prettyShader(p), p));
  sel.value = st.active || '';
  $('shader-remove').disabled = !sel.value;
}
async function loadShaders() {
  try { renderShaders(await window.loot.shaders.list()); } catch (e) { shaderHint(clean(e), true); }
}
async function shaderAction(fn, okMsg) {
  try {
    const r = await fn();
    renderShaders(r);
    if (okMsg) shaderHint(typeof okMsg === 'function' ? okMsg(r) : okMsg);
    refreshState();
    return r;
  } catch (e) { shaderHint(clean(e), true); loadShaders(); return null; }
}
$('shader').onchange = (e) => shaderAction(() => window.loot.shaders.set(e.target.value),
  e.target.value ? `${prettyShader(e.target.value)} ist beim nächsten Start aktiv.` : 'Shader sind ausgeschaltet.');
$('shader-remove').onclick = () => {
  const name = $('shader').value;
  if (name) shaderAction(() => window.loot.shaders.remove(name), `${prettyShader(name)} wurde entfernt.`);
};
$('shader-import').onclick = () => shaderAction(() => window.loot.shaders.import(),
  (r) => (r.added.length ? `Hinzugefügt: ${r.added.map(prettyShader).join(', ')}` : 'Nichts hinzugefügt.'));
$('shader-folder').onclick = () => window.loot.shaders.openFolder();

// Shader-Suche (Modrinth)
const fmtNum = (n) => new Intl.NumberFormat('de-DE', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
let searchTimer = null;
let searchSeq = 0;

function card(h) {
  const el = document.createElement('div');
  el.className = 'card';
  const img = h.icon ? Object.assign(document.createElement('img'), { src: h.icon, alt: '' })
    : Object.assign(document.createElement('div'), { className: 'noimg' });
  const info = document.createElement('div');
  const title = document.createElement('div');
  title.className = 'title';
  const link = Object.assign(document.createElement('a'), { textContent: h.title, title: 'Auf Modrinth ansehen' });
  link.onclick = () => window.loot.openExternal(h.url);
  title.append(link);
  const meta = Object.assign(document.createElement('div'), { className: 'meta', textContent: `von ${h.author} · ${fmtNum(h.downloads)} Downloads` });
  const desc = Object.assign(document.createElement('div'), { className: 'desc', textContent: h.description });
  info.append(title, meta, desc);
  const btn = Object.assign(document.createElement('button'), { className: 'mini-btn', textContent: 'Installieren' });
  btn.onclick = async () => {
    btn.disabled = true;
    btn.textContent = 'Lädt … 0 %';
    btn.dataset.id = h.id;
    try {
      const r = await window.loot.shaders.install(h.id, true);
      renderShaders(r);
      refreshState();
      btn.className = 'installed';
      btn.textContent = 'Installiert ✓';
      $('browser-hint').textContent = `${h.title} ist installiert und aktiv.`;
      $('browser-hint').classList.remove('error');
    } catch (e) {
      btn.disabled = false;
      btn.textContent = 'Installieren';
      $('browser-hint').textContent = clean(e);
      $('browser-hint').classList.add('error');
    }
  };
  el.append(img, info, btn);
  return el;
}

async function runSearch(q) {
  const seq = ++searchSeq;
  $('browser-hint').classList.remove('error');
  $('browser-hint').textContent = 'Suche …';
  try {
    const hits = await window.loot.shaders.search(q);
    if (seq !== searchSeq) return;
    $('results').replaceChildren(...hits.map(card));
    $('browser-hint').textContent = hits.length
      ? (q ? `${hits.length} Treffer auf Modrinth` : 'Beliebteste Shader auf Modrinth')
      : 'Keine Shader gefunden.';
  } catch (e) {
    if (seq !== searchSeq) return;
    $('browser-hint').textContent = `Suche fehlgeschlagen: ${clean(e)}`;
    $('browser-hint').classList.add('error');
  }
}
$('shader-query').oninput = (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => runSearch(e.target.value), 350);
};
$('shader-browse').onclick = () => {
  $('browser').classList.remove('hidden');
  $('shader-query').value = '';
  $('shader-query').focus();
  runSearch('');
};
$('close-browser').onclick = () => $('browser').classList.add('hidden');
$('browser').onclick = (e) => { if (e.target === $('browser')) $('browser').classList.add('hidden'); };
window.loot.on('shader-progress', ({ id, p }) => {
  const b = document.querySelector(`button[data-id="${CSS.escape(id)}"]`);
  if (b && b.disabled) b.textContent = `Lädt … ${Math.round(p * 100)} %`;
});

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
