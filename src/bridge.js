// Lokale Verbindung zwischen Lootlauncher und Loothub+ im Spiel.
//
// Beim Spielstart bekommt Minecraft diese Java-Eigenschaften mit:
//   -Dlootlauncher=true
//   -Dlootlauncher.version=<Launcher-Version>
//   -Dlootlauncher.bridge=http://127.0.0.1:<Port>
//   -Dlootlauncher.token=<Zufallsschlüssel>
// Zusätzlich liegt alles in <Spielordner>/config/loothub/lootlauncher.json.
//
// Loothub+ ruft die Schnittstelle mit dem Header "X-Lootlauncher-Token" auf.
// Sie lauscht nur auf 127.0.0.1, ist also von außen nicht erreichbar.
const http = require('http');
const crypto = require('crypto');

let server = null;
let port = 0;
const token = crypto.randomBytes(24).toString('hex');
let handlers = {};

function reply(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 64 * 1024) req.destroy(); });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); } });
  });
}

// routes: { 'GET /v1/info': async (body) => data, ... }
function start(routes) {
  handlers = routes;
  if (server) return Promise.resolve(info());
  server = http.createServer(async (req, res) => {
    const given = Buffer.from(String(req.headers['x-lootlauncher-token'] || ''));
    const expected = Buffer.from(token);
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
      return reply(res, 401, { error: 'Falscher Schlüssel.' });
    }
    const key = `${req.method} ${req.url.split('?')[0]}`;
    const fn = handlers[key];
    if (!fn) return reply(res, 404, { error: 'Nicht gefunden.' });
    try {
      reply(res, 200, (await fn(await readBody(req))) ?? { ok: true });
    } catch (e) {
      reply(res, 500, { error: String(e.message || e) });
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      port = server.address().port;
      resolve(info());
    });
  });
}

const info = () => ({ url: `http://127.0.0.1:${port}`, port, token });

function jvmArgs(version) {
  return [
    '-Dlootlauncher=true',
    `-Dlootlauncher.version=${version}`,
    `-Dlootlauncher.bridge=http://127.0.0.1:${port}`,
    `-Dlootlauncher.token=${token}`,
  ];
}

module.exports = { start, info, jvmArgs };
