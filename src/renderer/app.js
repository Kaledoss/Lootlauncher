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
  const on = (id) => s.settings.mods && s.settings.mods[id] !== false;
  const bm = on('litematica') ? ' · Litematica' : '';
  const shader = on('iris') ? sh : 'ohne Iris';
  $('version').textContent = `Minecraft ${s.mcVersion} · Fabric · ${shader}${bm} · ${lh}`;

  $('loothub').value = s.settings.loothub ? 'on' : 'off';
  $('loothub-version').disabled = !s.settings.loothub;
  $('ram').value = String(s.settings.ramMb);
  $('join').value = s.settings.autoJoin ? 'yes' : 'no';
  $('dark').value = s.settings.darkLoading ? 'on' : 'off';
  renderModList();
  renderHotkeys();
  setRunning(s.running);
}

// Update-Knopf nur, wenn wirklich etwas zu aktualisieren ist – sonst nur „Spielen“.
let updates = { items: [] };
function renderButtons() {
  const has = updates.items.length > 0;
  $('play-noupdate').classList.toggle('hidden', !has || busy);
  $('play-update').disabled = busy;
  $('play-noupdate').disabled = busy;
  $('play-update').textContent = busy ? 'Läuft …' : has ? 'Aktualisieren & spielen' : 'Spielen';
  $('play-update').title = has ? 'Installiert die Updates und startet dann' : '';
  $('update-info').classList.toggle('hidden', !has);
  $('update-info').textContent = has ? `Update verfügbar: ${updates.items.join(', ')}` : '';
}
function setRunning(r) {
  busy = r;
  renderButtons();
}

async function run(fn) {
  try { render(await fn()); } catch (e) { setLog(clean(e), true); }
}

async function play(update) {
  $('fill').style.width = '0';
  setRunning(true);
  try { await window.loot.play(update); } catch (e) { setLog(clean(e), true); setRunning(false); }
}
$('play-update').onclick = () => play(updates.items.length > 0);
$('play-noupdate').onclick = () => play(false);
$('account').onchange = (e) => run(() => window.loot.saveSettings({ selected: e.target.value }))
  .then(() => { friendsData = null; loadFriends(true); });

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

$('open-settings').onclick = () => { $('friends').classList.add('hidden'); $('settings').classList.remove('hidden'); loadVersions(); loadShaders(); };
$('close-settings').onclick = () => { listening = null; $('settings').classList.add('hidden'); };
$('settings').onclick = (e) => { if (e.target === $('settings')) $('settings').classList.add('hidden'); };
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('browser').classList.contains('hidden')) $('browser').classList.add('hidden');
  else { $('settings').classList.add('hidden'); $('friends').classList.add('hidden'); }
});

const save = (settings) => run(() => window.loot.saveSettings({ settings }));
$('loothub').onchange = (e) => save({ loothub: e.target.value === 'on' });
$('loothub-version').onchange = (e) => save({ loothubVersion: e.target.value });
$('dark').onchange = (e) => save({ darkLoading: e.target.value === 'on' });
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

// ---------- Mods an/aus ----------
function renderModList() {
  if (!state || !state.modList) return;
  const names = Object.fromEntries(state.modList.map((m) => [m.id, m.label]));
  const rows = state.modList.map((m) => {
    const row = document.createElement('div');
    row.className = 'modrow';
    const info = document.createElement('div');
    info.append(Object.assign(document.createElement('div'), { className: 'mname', textContent: m.label }));
    const need = m.requires.length ? ` · braucht ${m.requires.map((r) => names[r] || r).join(', ')}` : '';
    info.append(Object.assign(document.createElement('div'), { className: 'mdesc', textContent: m.desc + need }));
    const sel = document.createElement('select');
    if (m.locked) {
      sel.add(new Option('Immer an', 'on'));
      sel.disabled = true;
    } else {
      sel.add(new Option('An', 'on'));
      sel.add(new Option('Aus', 'off'));
      sel.value = state.settings.mods[m.id] !== false ? 'on' : 'off';
      sel.onchange = () => run(() => window.loot.saveSettings({ modToggle: { id: m.id, on: sel.value === 'on' } }));
    }
    row.append(info, sel);
    return row;
  });
  $('mod-list').replaceChildren(...rows);
}

// ---------- Hotkeys ----------
// Physische Taste (KeyboardEvent.code) → Minecraft-Name. Wie in Minecraft ist die Position
// auf der Tastatur gemeint; die Beschriftung merken wir uns zusätzlich für die Anzeige.
const CODE_TO_MC = {
  Space: 'space', Tab: 'tab', CapsLock: 'caps.lock', Enter: 'enter',
  ShiftLeft: 'left.shift', ShiftRight: 'right.shift', ControlLeft: 'left.control', ControlRight: 'right.control',
  AltLeft: 'left.alt', AltRight: 'right.alt', Backquote: 'grave.accent', Minus: 'minus', Equal: 'equal',
  BracketLeft: 'left.bracket', BracketRight: 'right.bracket', Backslash: 'backslash', Semicolon: 'semicolon',
  Quote: 'apostrophe', Comma: 'comma', Period: 'period', Slash: 'slash', IntlBackslash: 'world.2',
  Insert: 'insert', Delete: 'delete', Home: 'home', End: 'end', PageUp: 'page.up', PageDown: 'page.down',
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  NumpadAdd: 'keypad.add', NumpadSubtract: 'keypad.subtract', NumpadMultiply: 'keypad.multiply',
  NumpadDivide: 'keypad.divide', NumpadDecimal: 'keypad.decimal', NumpadEnter: 'keypad.enter',
};
const NICE = {
  space: 'Leertaste', tab: 'Tab', 'caps.lock': 'Feststelltaste', enter: 'Enter',
  'left.shift': 'Umschalt links', 'right.shift': 'Umschalt rechts', 'left.control': 'Strg links',
  'right.control': 'Strg rechts', 'left.alt': 'Alt', 'right.alt': 'Alt Gr', insert: 'Einfg', delete: 'Entf',
  home: 'Pos1', end: 'Ende', 'page.up': 'Bild auf', 'page.down': 'Bild ab',
  up: 'Pfeil hoch', down: 'Pfeil runter', left: 'Pfeil links', right: 'Pfeil rechts',
};
function codeToMc(code) {
  let m;
  if ((m = code.match(/^Key([A-Z])$/))) return `key.keyboard.${m[1].toLowerCase()}`;
  if ((m = code.match(/^Digit(\d)$/))) return `key.keyboard.${m[1]}`;
  if ((m = code.match(/^F(\d{1,2})$/))) return `key.keyboard.f${m[1]}`;
  if ((m = code.match(/^Numpad(\d)$/))) return `key.keyboard.keypad.${m[1]}`;
  return CODE_TO_MC[code] ? `key.keyboard.${CODE_TO_MC[code]}` : null;
}
function keyLabel(mc, saved) {
  if (!mc) return 'Keine Taste';
  if (saved) return saved;
  const rest = mc.replace(/^key\.(keyboard|mouse)\./, '');
  if (mc.startsWith('key.mouse.')) return rest === 'middle' ? 'Mausrad-Klick' : `Maustaste ${rest}`;
  if (NICE[rest]) return NICE[rest];
  if (rest.startsWith('keypad.')) return `Num ${rest.slice(7)}`;
  return rest.toUpperCase();
}
// Tasten, die Minecraft selbst schon nutzt (Standardbelegung)
const VANILLA = new Set(['w', 'a', 's', 'd', 'space', 'left.shift', 'left.control', 'e', 'q', 'f', 't', 'slash',
  'tab', 'f1', 'f2', 'f3', 'f5', 'f11', 'p', 'c', 'x', '1', '2', '3', '4', '5', '6', '7', '8', '9']
  .map((k) => `key.keyboard.${k}`));

let listening = null; // Aktion, die gerade auf eine Taste wartet

function renderHotkeys() {
  if (!state) return;
  const keys = state.settings.hotkeys || {};
  const labels = state.settings.hotkeyLabels || {};
  const count = {};
  for (const v of Object.values(keys)) if (v) count[v] = (count[v] || 0) + 1;
  const rows = state.hotkeyActions.map((a) => {
    const row = document.createElement('div');
    row.className = 'hk';
    const name = Object.assign(document.createElement('span'), { textContent: a.label });
    const btn = document.createElement('button');
    const k = keys[a.id];
    btn.textContent = listening === a.id ? 'Taste drücken …' : keyLabel(k, labels[a.id]);
    btn.classList.toggle('none', !k && listening !== a.id);
    btn.classList.toggle('listening', listening === a.id);
    btn.classList.toggle('conflict', Boolean(k && count[k] > 1));
    btn.onclick = () => { listening = listening === a.id ? null : a.id; renderHotkeys(); };
    row.append(name, btn);
    return row;
  });
  $('hotkeys').replaceChildren(...rows);
  const dup = Object.values(keys).some((v) => v && count[v] > 1);
  const vanilla = state.hotkeyActions.filter((a) => keys[a.id] && VANILLA.has(keys[a.id]) && a.id !== 'open_loothub');
  const hint = $('hotkey-hint');
  if (dup) { hint.textContent = 'Eine Taste ist doppelt belegt.'; hint.classList.add('error'); }
  else if (vanilla.length) {
    hint.textContent = `Achtung: ${vanilla.map((a) => keyLabel(keys[a.id], labels[a.id])).join(', ')} nutzt Minecraft schon selbst.`;
    hint.classList.add('error');
  } else {
    hint.textContent = 'Klick auf eine Taste und drück die neue. Rücktaste = keine Taste, Esc = abbrechen. Gilt ab dem nächsten Spielstart (mit Loothub+).';
    hint.classList.remove('error');
  }
}

function assign(mc, label) {
  const id = listening;
  listening = null;
  const keys = { ...state.settings.hotkeys, [id]: mc };
  const labels = { ...(state.settings.hotkeyLabels || {}), [id]: label };
  if (!mc) delete labels[id];
  save({ hotkeys: keys, hotkeyLabels: labels });
}

document.addEventListener('keydown', (e) => {
  if (!listening) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.code === 'Escape') { listening = null; renderHotkeys(); return; }
  if (e.code === 'Backspace') { assign(null, null); return; }
  const mc = codeToMc(e.code);
  if (!mc) return;
  const printable = e.key.length === 1 && e.key !== ' ' ? e.key.toUpperCase() : null;
  assign(mc, printable && !mc.includes('keypad') ? printable : null);
}, true);
document.addEventListener('mousedown', (e) => {
  if (!listening || e.button < 1 || e.button === 2) return; // Links- und Rechtsklick nicht belegen
  e.preventDefault();
  assign(e.button === 1 ? 'key.mouse.middle' : `key.mouse.${e.button + 1}`, null);
}, true);

$('hotkeys-reset').onclick = () => {
  listening = null;
  save({ hotkeys: Object.fromEntries(state.hotkeyActions.map((a) => [a.id, a.default])), hotkeyLabels: {} });
};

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

// ---------- Freunde (dieselbe Liste wie in Loothub+) ----------
let friendsData = null;
let friendsBusy = false;
const friendsHint = (msg, err = false) => {
  $('friends-hint').textContent = msg || '';
  $('friends-hint').classList.toggle('error', err);
};
function ago(ms) {
  if (!ms) return 'Offline';
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 60) return `Zuletzt online vor ${Math.max(m, 1)} Min.`;
  const h = Math.round(m / 60);
  if (h < 48) return `Zuletzt online vor ${h} Std.`;
  return `Zuletzt online am ${new Date(ms).toLocaleDateString('de-DE')}`;
}
function friendRow(p, sub, online, buttons) {
  const el = document.createElement('div');
  el.className = 'friend';
  const img = Object.assign(document.createElement('img'), { src: `https://mc-heads.net/avatar/${p.u}/32`, alt: '' });
  img.onerror = () => { img.style.visibility = 'hidden'; };
  const info = document.createElement('div');
  const name = document.createElement('div');
  name.className = 'fname';
  if (online !== null) name.append(Object.assign(document.createElement('span'), { className: `dot${online ? ' on' : ''}` }));
  name.append(document.createTextNode(p.name));
  info.append(name);
  if (sub) info.append(Object.assign(document.createElement('div'), { className: 'fsub', textContent: sub }));
  const btns = document.createElement('div');
  btns.className = 'fbtns';
  for (const [label, cls, fn] of buttons) {
    const b = Object.assign(document.createElement('button'), { textContent: label, className: cls });
    b.onclick = fn;
    btns.append(b);
  }
  el.append(img, info, btns);
  return el;
}
const empty = (text) => Object.assign(document.createElement('div'), { className: 'empty', textContent: text });

function renderFriends(d) {
  friendsData = d;
  const incoming = d.incoming || [], outgoing = d.outgoing || [], list = d.friends || [];
  const badge = $('friends-badge');
  badge.textContent = String(incoming.length);
  badge.classList.toggle('hidden', !incoming.length);

  $('incoming-sec').classList.toggle('hidden', !incoming.length);
  $('incoming').replaceChildren(...incoming.map((p) => friendRow(p, 'möchte dein Freund sein', null, [
    ['Annehmen', 'mini-btn', () => friendAct('friend_accept', p, `${p.name} ist jetzt dein Freund.`)],
    ['Ablehnen', 'ghost', () => friendAct('friend_decline', p, 'Anfrage abgelehnt.')],
  ])));

  const online = list.filter((f) => f.online).length;
  $('friends-title').textContent = list.length ? `Freunde · ${online} online` : 'Freunde';
  $('friend-list').replaceChildren(...(list.length ? list.map((f) => friendRow(f,
    f.online ? (f.act || 'Online') : ago(f.seen), f.online, [
      ['Entfernen', 'ghost danger', (ev) => {
        const b = ev.currentTarget;
        if (b.dataset.sure) friendAct('friend_remove', f, `${f.name} wurde entfernt.`);
        else { b.dataset.sure = '1'; b.textContent = 'Sicher?'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Entfernen'; }, 3000); }
      }],
    ])) : [empty('Noch keine Freunde. Füg oben jemanden mit seinem Minecraft-Namen hinzu.')]));

  $('outgoing-sec').classList.toggle('hidden', !outgoing.length);
  $('outgoing').replaceChildren(...outgoing.map((p) => friendRow(p, 'Anfrage gesendet', null, [
    ['Zurückziehen', 'ghost', () => friendAct('friend_decline', p, 'Anfrage zurückgezogen.')],
  ])));
}

async function loadFriends(silent = false) {
  if (friendsBusy || !state || !state.accounts.length) return;
  friendsBusy = true;
  if (!silent) friendsHint('Lade …');
  try {
    renderFriends(await window.loot.friends.list());
    if (!silent) friendsHint('');
  } catch (e) {
    if (!silent) friendsHint(clean(e), true);
  } finally { friendsBusy = false; }
}
async function friendAct(op, p, okMsg) {
  try {
    renderFriends(await window.loot.friends.act(op, p.u));
    friendsHint(okMsg);
  } catch (e) { friendsHint(clean(e), true); }
}
$('friend-add').onsubmit = async (e) => {
  e.preventDefault();
  const name = $('friend-name').value.trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) { friendsHint('Bitte einen gültigen Minecraft-Namen eingeben.', true); return; }
  friendsHint('Sende Anfrage …');
  try {
    const r = await window.loot.friends.add(name);
    renderFriends(r);
    $('friend-name').value = '';
    const isFriend = (r.friends || []).some((f) => f.name.toLowerCase() === name.toLowerCase());
    friendsHint(isFriend ? `${name} ist jetzt dein Freund.` : `Anfrage an ${name} gesendet.`);
  } catch (err) { friendsHint(clean(err), true); }
};
$('open-friends').onclick = () => {
  $('settings').classList.add('hidden');
  $('friends').classList.remove('hidden');
  if (friendsData) renderFriends(friendsData);
  loadFriends();
};
$('close-friends').onclick = () => $('friends').classList.add('hidden');
$('friends').onclick = (e) => { if (e.target === $('friends')) $('friends').classList.add('hidden'); };
// jede Minute im Hintergrund: neue Anfragen (Zahl am Symbol), Online-Status
setInterval(() => loadFriends(true), 60_000);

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
window.loot.on('updates', (u) => { updates = u; renderButtons(); });
window.loot.on('launcher-update', renderLauncherUpdate);

window.loot.getState().then((s) => { render(s); loadFriends(true); });
window.loot.updates().then((u) => { updates = u; renderButtons(); });
window.loot.launcherState().then(renderLauncherUpdate);
