// Zugriff auf den Loothub-Server (derselbe wie in Loothub+), z. B. für die Freundesliste.
// Anfragen werden genau wie in der Mod unterschrieben: mit dem Spieler-Schlüssel, den Mojang für das
// Minecraft-Konto ausstellt (player/certificates). Der Server prüft Mojangs Beglaubigung und die Unterschrift.
const crypto = require('crypto');

const BASE = 'https://loothub.kaledoss564.workers.dev';
const certCache = new Map(); // uuid → { keys, refreshAt }

const dashed = (u) => {
  const s = String(u).replace(/-/g, '').toLowerCase();
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
};
const pemBody = (pem) => pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');

// Mojang beschriftet die Schlüssel als „RSA …“, liefert aber meist PKCS#8/SPKI – beides abfangen.
function privateKey(pem) {
  const der = Buffer.from(pemBody(pem), 'base64');
  for (const type of ['pkcs8', 'pkcs1']) {
    try { return crypto.createPrivateKey({ key: der, format: 'der', type }); } catch { /* nächster Typ */ }
  }
  throw new Error('Spieler-Schlüssel nicht lesbar.');
}
function publicKeySpkiB64(pem) {
  const der = Buffer.from(pemBody(pem), 'base64');
  for (const type of ['spki', 'pkcs1']) {
    try {
      return crypto.createPublicKey({ key: der, format: 'der', type }).export({ format: 'der', type: 'spki' }).toString('base64');
    } catch { /* nächster Typ */ }
  }
  throw new Error('Spieler-Schlüssel nicht lesbar.');
}

async function certificates(uuid, accessToken) {
  const cached = certCache.get(uuid);
  if (cached && Date.now() < cached.refreshAt) return cached.keys;
  const res = await fetch('https://api.minecraftservices.com/player/certificates', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error(`Mojang-Schlüssel nicht verfügbar (HTTP ${res.status}).`);
  const c = await res.json();
  const keys = {
    privateKey: privateKey(c.keyPair.privateKey),
    publicKey: publicKeySpkiB64(c.keyPair.publicKey),
    keySignature: c.publicKeySignatureV2,
    expiresAt: Date.parse(c.expiresAt),
  };
  const refreshAt = Math.min(Date.parse(c.refreshedAfter) || Infinity, keys.expiresAt - 60 * 60 * 1000);
  certCache.set(uuid, { keys, refreshAt });
  return keys;
}

// session = { uuid, name, accessToken }
async function lh(session, payload) {
  const uuid = dashed(session.uuid);
  const keys = await certificates(uuid, session.accessToken);
  const ts = Date.now();
  const text = JSON.stringify(payload);
  const signature = crypto.sign('sha256', Buffer.from(`loothub-lh\n${uuid}\n${ts}\n${text}`, 'utf8'), keys.privateKey)
    .toString('base64');
  const res = await fetch(`${BASE}/lh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'Lootlauncher' },
    body: JSON.stringify({
      uuid, me: session.name, ts, payload: text,
      publicKey: keys.publicKey, expiresAt: keys.expiresAt, keySignature: keys.keySignature, signature,
    }),
  });
  let data = null;
  try { data = await res.json(); } catch { /* keine lesbare Antwort */ }
  if (!data) throw new Error(`Loothub-Server antwortet nicht (HTTP ${res.status}).`);
  return data;
}

// Fehlerschlüssel des Servers → verständlicher Text
const ERRORS = {
  'no player': 'Diesen Namen kennt Loothub nicht. Dein Freund muss Loothub+ mindestens einmal genutzt haben.',
  self: 'Du kannst dich nicht selbst hinzufügen.',
  already: 'Ihr seid schon befreundet.',
  pending: 'Die Anfrage ist schon unterwegs.',
  full: 'Deine Freundesliste ist voll.',
  too_many: 'Zu viele offene Anfragen. Warte, bis welche angenommen werden.',
  'bad op': 'Der Loothub-Server ist noch nicht auf dem neuesten Stand.',
  stale: 'Uhrzeit deines PCs stimmt nicht – bitte die Systemzeit prüfen.',
};
const errorText = (e) => ERRORS[e] || `Fehler: ${e}`;

const friends = {
  list: (s) => lh(s, { op: 'friends_view' }),
  add: (s, name) => lh(s, { op: 'friend_add', target: String(name).trim() }),
  act: (s, op, u) => {
    if (!['friend_accept', 'friend_decline', 'friend_remove'].includes(op)) throw new Error('Ungültige Aktion.');
    return lh(s, { op, u });
  },
};

module.exports = { friends, errorText };
