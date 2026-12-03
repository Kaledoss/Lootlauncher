// Frei belegbare Hotkeys. Der Launcher speichert die Belegung, Loothub+ setzt sie im Spiel um.
// Tasten werden mit den Minecraft-Namen gespeichert (z. B. "key.keyboard.l"), damit Loothub+
// sie direkt mit InputUtil.fromTranslationKey(...) übernehmen kann. null = keine Taste.

const ACTIONS = [
  { id: 'open_loothub', label: 'Loothub-Menü öffnen', default: 'key.keyboard.l' },
  { id: 'open_friends', label: 'Freundesliste öffnen', default: 'key.keyboard.o' },
  { id: 'toggle_shader', label: 'Shader an/aus', default: null },
  { id: 'focus_launcher', label: 'Lootlauncher nach vorn holen', default: null },
  { id: 'zoom', label: 'Zoom (halten)', default: 'key.keyboard.c' },
];

const defaults = () => Object.fromEntries(ACTIONS.map((a) => [a.id, a.default]));

// Gespeicherte Belegung bereinigen: unbekannte Aktionen raus, fehlende mit Standard füllen.
function normalize(saved) {
  const out = defaults();
  for (const a of ACTIONS) {
    if (saved && a.id in saved) {
      const v = saved[a.id];
      out[a.id] = typeof v === 'string' && /^key\.(keyboard|mouse)\.[a-z0-9.]+$/.test(v) ? v : null;
    }
  }
  return out;
}

module.exports = { ACTIONS, defaults, normalize };
