// Die Mods, die der Lootlauncher mitbringt – mit Abhängigkeiten und An/Aus-Regeln.
// Wird vom Launcher (Einstellungen, Installation) und über config/loothub/lootlauncher-mods.json
// vom Mod-Menü im Spiel (Loothub+) genutzt.

// Erkennt die Dateien einer Mod am Namensanfang. "exclude" verhindert Verwechslungen,
// z. B. damit "sodium" nicht auch "sodium-extra" erfasst.
const matcher = (prefix, exclude = []) => (name) => {
  const n = name.toLowerCase();
  return n.startsWith(prefix) && !exclude.some((x) => n.startsWith(x));
};

// id = Modrinth-Projekt. locked = immer an. hidden = Bibliothek, folgt automatisch ihren Nutzern.
const MODS = [
  { id: 'fabric-api', label: 'Fabric API', desc: 'Grundlage für alle Mods', locked: true,
    match: matcher('fabric-api') },
  { id: 'sodium', label: 'Sodium', desc: 'Mehr Bilder pro Sekunde', requires: [],
    match: matcher('sodium', ['sodium-extra']) },
  { id: 'sodium-extra', label: 'Sodium Extra', desc: 'Zusätzliche Grafik-Einstellungen', requires: ['sodium'],
    match: matcher('sodium-extra') },
  { id: 'iris', label: 'Iris Shaders', desc: 'Shader', requires: ['sodium'],
    match: matcher('iris') },
  { id: 'malilib', label: 'MaLiLib', desc: 'Bibliothek für Litematica', hidden: true,
    match: matcher('malilib') },
  { id: 'litematica', label: 'Litematica', desc: 'Bauvorlagen (Schematics) anzeigen', requires: ['malilib'],
    match: matcher('litematica', ['litematica-printer']) },
  { id: 'litematica-printer', label: 'Litematica Printer', desc: 'Setzt Blöcke der Vorlage – nach OPSUCHT-Regeln: Intervall mindestens 20, Reichweite höchstens 3',
    requires: ['litematica', 'malilib'], match: matcher('litematica-printer') },
  { id: 'placeholder-api', label: 'Text Placeholder API', desc: 'Bibliothek für Mod Menu', hidden: true,
    match: matcher('placeholder-api') },
  { id: 'modmenu', label: 'Mod Menu', desc: 'Mod-Übersicht im Minecraft-Menü', requires: ['placeholder-api'],
    match: matcher('modmenu') },
];
const byId = Object.fromEntries(MODS.map((m) => [m.id, m]));

const defaults = () => Object.fromEntries(MODS.map((m) => [m.id, true]));

// Bibliotheken folgen ihren Nutzern: an, wenn mindestens eine sichtbare Mod sie braucht.
function settle(state) {
  const s = { ...state };
  for (const m of MODS) if (m.locked) s[m.id] = true;
  // Ohne Voraussetzung keine Mod
  let changed = true;
  while (changed) {
    changed = false;
    for (const m of MODS) {
      if (m.hidden || !s[m.id]) continue;
      for (const r of m.requires || []) {
        if (byId[r].hidden) continue;
        if (!s[r]) { s[m.id] = false; changed = true; }
      }
    }
  }
  for (const lib of MODS.filter((m) => m.hidden)) {
    s[lib.id] = MODS.some((m) => !m.hidden && s[m.id] && (m.requires || []).includes(lib.id));
  }
  return s;
}

// Gespeicherten Stand bereinigen (unbekannte raus, fehlende an).
function normalize(saved) {
  const s = defaults();
  for (const m of MODS) if (saved && typeof saved[m.id] === 'boolean') s[m.id] = saved[m.id];
  return settle(s);
}

// Eine Mod umschalten: Einschalten schaltet ihre Voraussetzungen mit ein,
// Ausschalten schaltet alle Mods mit aus, die sie brauchen.
function toggle(state, id, on) {
  const m = byId[id];
  if (!m || m.locked || m.hidden) return normalize(state);
  const s = { ...normalize(state) };
  if (on) {
    const stack = [id];
    while (stack.length) {
      const x = stack.pop();
      if (s[x]) continue;
      s[x] = true;
      for (const r of byId[x].requires || []) stack.push(r);
    }
    s[id] = true;
    for (const r of m.requires || []) s[r] = true;
  } else {
    s[id] = false;
    let changed = true;
    while (changed) {
      changed = false;
      for (const d of MODS) {
        if (s[d.id] && (d.requires || []).some((r) => !s[r])) { s[d.id] = false; changed = true; }
      }
    }
  }
  return settle(s);
}

module.exports = { MODS, byId, matcher, defaults, normalize, toggle };
