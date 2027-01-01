// Turns Opt Out Rights' broker directory (CSV) into recipes/directory.json, the
// list of public brokers the app uses to recognise links and focus searches.
// Source: https://github.com/OptOutRights/broker-directory (CC BY 4.0, Opt Out Rights Foundation)
// Usage: node scripts/import-directory.mjs <path to brokers.csv>
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) throw new Error('Usage: node scripts/import-directory.mjs <path to brokers.csv>');

// A small CSV reader: quoted fields, doubled quotes and line breaks inside quotes.
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows;
}

const [header, ...rows] = parseCsv(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const col = (start) => {
  const i = header.findIndex((h) => h.trim().toLowerCase().startsWith(start));
  if (i < 0) throw new Error(`Column not found: ${start}`);
  return i;
};
const C = {
  name: col('name'),
  website: col('website'),
  sensitivity: col('data sensitivity'),
  category: col('category'),
  type: col('broker type'),
  optOut: col('opt-out url'),
  email: col('privacy support email'),
};

// Some rows give the website without https://, such as "example.org".
const hostOf = (url) => {
  const value = url.trim();
  if (!value) return undefined;
  try {
    return new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname
      .toLowerCase()
      .replace(/^www\./, '');
  } catch {
    return undefined;
  }
};
const httpsUrl = (url) => {
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' ? u.href : undefined;
  } catch {
    return undefined;
  }
};

const seen = new Set();
const brokers = [];
for (const r of rows) {
  if (!r[C.type]?.trim().toLowerCase().startsWith('public')) continue;
  const domain = hostOf(r[C.website] ?? '');
  if (!domain || seen.has(domain)) continue;
  seen.add(domain);
  const email = r[C.email]?.trim();
  brokers.push({
    name: r[C.name].trim(),
    domain,
    category: r[C.category]?.trim() || undefined,
    sensitivity: Number(r[C.sensitivity]) || 0,
    optOutUrl: httpsUrl(r[C.optOut] ?? ''),
    email: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined,
  });
}
brokers.sort((a, b) => b.sensitivity - a.sensitivity || a.name.localeCompare(b.name));

const out = {
  source: 'https://github.com/OptOutRights/broker-directory',
  license: 'CC BY 4.0, Opt Out Rights Foundation',
  brokers,
};
writeFileSync('recipes/directory.json', JSON.stringify(out, null, 2) + '\n');
console.log(`Wrote ${brokers.length} public brokers to recipes/directory.json`);
