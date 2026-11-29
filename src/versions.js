// Versionsvergleich nach SemVer-Art: 1.0.84 > 1.0.84-test.3 > 1.0.84-test.2 > 1.0.83
function parse(v) {
  const [core, pre] = String(v).replace(/^v/i, '').split('-', 2);
  const nums = core.split('.').map((x) => parseInt(x, 10) || 0);
  const preParts = pre ? pre.split('.').map((x) => (/^\d+$/.test(x) ? Number(x) : x)) : null;
  return { nums, pre: preParts };
}

function compare(a, b) {
  const A = parse(a), B = parse(b);
  for (let i = 0; i < Math.max(A.nums.length, B.nums.length); i++) {
    const d = (A.nums[i] || 0) - (B.nums[i] || 0);
    if (d) return Math.sign(d);
  }
  if (!A.pre && !B.pre) return 0;
  if (!A.pre) return 1; // fertige Version ist neuer als ihre Testversionen
  if (!B.pre) return -1;
  for (let i = 0; i < Math.max(A.pre.length, B.pre.length); i++) {
    const x = A.pre[i], y = B.pre[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    if (typeof x === 'number' && typeof y === 'number') return Math.sign(x - y);
    return String(x) < String(y) ? -1 : 1;
  }
  return 0;
}

const same = (a, b) => compare(a, b) === 0;
const strip = (v) => String(v || '').replace(/^v/i, '');

// Wählt aus einer Release-Liste (GitHub, neueste zuerst) das Ziel für eine Auswahl:
// 'latest' = neueste stabile, 'latest-test' = neueste überhaupt, sonst ein Tag.
function pickRelease(list, choice) {
  if (choice === 'latest') return list.find((r) => !r.prerelease) || null;
  if (choice === 'latest-test') {
    return [...list].sort((a, b) => compare(b.tag_name, a.tag_name))[0] || null;
  }
  return list.find((r) => same(r.tag_name, choice)) || null;
}

// Für Dropdowns: letzte 3 stabile und letzte 2 Testversionen.
function summarize(list) {
  const pick = (r) => ({ tag: r.tag_name, date: r.published_at });
  return {
    stable: list.filter((r) => !r.prerelease).slice(0, 3).map(pick),
    test: list.filter((r) => r.prerelease).slice(0, 2).map(pick),
  };
}

module.exports = { compare, same, strip, pickRelease, summarize };
