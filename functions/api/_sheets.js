// Ajené's site manager: one Google Sheet in his own Google account, read and written by the site.
//
// Cloudflare Pages > Settings > Variables and secrets (Production):
//   GOOGLE_SERVICE_ACCOUNT  the whole JSON key file of the service account in Ajené's Google Cloud (a secret)
//   SHEET_ID                the long ID in the Sheet's address, between /d/ and /edit
// Bindings > KV namespace:
//   SITE_KV                 holds photos, the last good copy of the Sheet, and form rate limits
//
// Columns are found by their header text, so Ajené can reorder columns or add his own.
// Renaming a header breaks what reads it, so header rows carry a warning-only protection.
// Writes go in as RAW, so nothing a visitor types can run as a formula.
// Local testing only: SHEETS_API points at a stand-in server instead of Google.

export const SHEET_TABS = {
  voices: 'Voices',
  messages: 'Messages',
  news: 'In the news',
  writing: 'Writing',
  roles: 'Boards and roles',
  numbers: 'By the numbers'
};

const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uText = (s) => b64u(new TextEncoder().encode(s));
let memToken = null;

async function googleToken(env) {
  if (env.SHEETS_API) return 'local-test';
  if (memToken && memToken.exp > Date.now() + 60000) return memToken.token;
  let sa;
  try { sa = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT); } catch { throw new Error('GOOGLE_SERVICE_ACCOUNT is not valid JSON. Paste the whole key file, from the first { to the last }.'); }
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64uText(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64uText(JSON.stringify({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600
  }));
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const jwt = unsigned + '.' + b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${jwt}`
  });
  if (!r.ok) throw new Error('Google sign-in failed (' + r.status + '): ' + (await r.text()).slice(0, 200));
  const j = await r.json();
  memToken = { token: j.access_token, exp: Date.now() + 50 * 60 * 1000 };
  return memToken.token;
}

export const sheetReady = (env) => !!(env.SHEET_ID && (env.GOOGLE_SERVICE_ACCOUNT || env.SHEETS_API));
const base = (env) => `${env.SHEETS_API || 'https://sheets.googleapis.com'}/v4/spreadsheets/${env.SHEET_ID}`;
const q = (tab) => encodeURIComponent(`'${tab}'`);

async function call(env, path, init = {}) {
  const r = await fetch(base(env) + path, { ...init, headers: { Authorization: `Bearer ${await googleToken(env)}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`Sheets ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

// Grid of values to rows keyed by header. Blank rows are dropped. _row is the Sheet row number.
function toRows(values) {
  const head = (values[0] || []).map((h) => String(h).trim());
  return values.slice(1).map((r, i) => {
    const o = { _row: i + 2 };
    head.forEach((h, k) => { if (h) o[h] = r[k] ?? ''; });
    return o;
  // A row counts only if something in it is filled in. Google reports an unticked checkbox as FALSE,
  // so a row holding nothing but unticked boxes is still blank.
  }).filter((o) => Object.keys(o).some((k) => k !== '_row' && !/^(|false)$/i.test(String(o[k]).trim())));
}

// Writes rows straight after the last filled row. Google's own append would skip past every
// row that holds an unticked checkbox and land below them, so this finds the spot itself,
// and adds more rows to the tab first if it's running out.
async function writeAfterLast(env, tab, rows) {
  const j = await call(env, `/values/${q(tab)}`);
  const values = j.values || [];
  const head = (values[0] || []).map((h) => String(h).trim());
  const filled = toRows(values);
  const start = filled.length ? filled[filled.length - 1]._row + 1 : 2;
  const meta = await call(env, '?fields=sheets.properties(sheetId,title,gridProperties.rowCount)');
  const sheet = (meta.sheets || []).map((x) => x.properties).find((p) => p.title === tab);
  const need = start + rows.length - 1;
  if (sheet && need > sheet.gridProperties.rowCount) {
    await call(env, ':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: [{ appendDimension: { sheetId: sheet.sheetId, dimension: 'ROWS', length: need - sheet.gridProperties.rowCount + 200 } }] }) });
  }
  // Columns a row doesn't fill are sent as null, which Google leaves untouched, so preview formulas keep working.
  const grid = rows.map((o) => head.map((h) => (o[h] === undefined || o[h] === null ? null : o[h])));
  await call(env, `/values/${q(tab)}!A${start}?valueInputOption=RAW`, { method: 'PUT', body: JSON.stringify({ values: grid }) });
}

// Several tabs in one request. Returns { tabName: rows }.
export async function readTabs(env, tabs) {
  const qs = tabs.map((t) => 'ranges=' + q(t)).join('&');
  const j = await call(env, `/values:batchGet?${qs}&valueRenderOption=FORMATTED_VALUE&majorDimension=ROWS`);
  const out = {};
  (j.valueRanges || []).forEach((vr, i) => { out[tabs[i]] = toRows(vr.values || []); });
  return out;
}

// Reads tabs through two safety nets: a 5-minute edge cache, so visitors don't each call Google,
// and a last good copy in KV, so the site keeps showing content if Google is down or a key expires.
export async function cachedTabs(env, name, tabs, ttl = 300) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(`https://sheet.cache/${env.SHEET_ID}/${name}`);
  if (cache) { const hit = await cache.match(key); if (hit) return hit.json(); }
  let data = null;
  try {
    data = await readTabs(env, tabs);
    if (env.SITE_KV) await env.SITE_KV.put('last:' + name, JSON.stringify(data));
  } catch (e) {
    console.log('sheet read failed, using last good copy', name, e.message);
    if (env.SITE_KV) data = await env.SITE_KV.get('last:' + name, 'json');
  }
  if (data && cache) await cache.put(key, new Response(JSON.stringify(data), { headers: { 'Cache-Control': `max-age=${ttl}` } }));
  return data;
}

// Adds one row under matching headers. Unknown keys are skipped; missing ones stay blank.
export async function append(env, tab, obj) {
  await writeAfterLast(env, tab, [obj]);
}

// How many data rows a tab has, for the one-time copy from Airtable.
export async function rowCount(env, tab) {
  return toRows((await call(env, `/values/${q(tab)}`)).values || []).length;
}

// Many rows at once, for the one-time copy.
export async function appendMany(env, tab, objs) {
  if (objs.length) await writeAfterLast(env, tab, objs);
}

// ---------- tidying what visitors send, and reading what Ajené types ----------
export const clean = {
  text: (v, n = 500) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\r\n?/g, '\n').trim().slice(0, n).replace(/^[=+\-@]/, ' $&'),
  line: (v, n = 200) => clean.text(v, n).replace(/\s+/g, ' '),
  email: (v) => { const e = clean.line(v, 160).toLowerCase(); return /^[^\s@"'<>,;]+@[^\s@"'<>,;]+\.[a-z]{2,}$/.test(e) ? e : ''; },
  url: (v) => { const u = clean.line(v, 500); return /^https?:\/\/[^\s.]+\.\S+$/.test(u) ? u : ''; }
};

export const read = {
  yes: (v) => /^(true|yes|y|x|1|✓)$/i.test(String(v ?? '').trim()),
  num: (v) => { const s = String(v ?? '').replace(/[$,\s%]/g, ''); if (s === '') return null; const n = Number(s); return Number.isFinite(n) ? n : null; },
  list: (v) => String(v ?? '').split(/\s*[,\n]\s*/).map((x) => x.trim()).filter(Boolean),
  // A date typed as 2022-08-17, 8/17/2022 or August 17, 2022. Returns YYYY-MM-DD, or '' if unreadable.
  date: (v) => {
    const s = String(v ?? '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    const t = Date.parse(s); return Number.isNaN(t) ? '' : new Date(t + 12 * 3600e3).toISOString().slice(0, 10);
  }
};

// When the form ran, in Eastern time, as text that sorts correctly: 2026-12-31 11:52 AM ET
export function stamp(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} ${p.dayPeriod} ET`;
}

// Turns a Submitted stamp like 2026-10-19 1:01 PM ET into a number that sorts in time order.
export function when(v) {
  const m = String(v ?? '').match(/(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{1,2}):(\d{2})\s*(AM|PM))?/i);
  if (!m) return 0;
  let h = Number(m[4] || 0) % 12; if (/pm/i.test(m[6] || '')) h += 12;
  return Number(`${m[1]}${m[2]}${m[3]}`) * 10000 + h * 100 + Number(m[5] || 0);
}

// Five sends an hour from one connection, per form. Stops a flood from filling the Sheet or the email allowance.
export async function tooMany(env, request, form, limit = 5) {
  if (!env.SITE_KV) return false;
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const key = `rate:${form}:${ip}:${Math.floor(Date.now() / 3600e3)}`;
  const n = Number(await env.SITE_KV.get(key)) || 0;
  if (n >= limit) return true;
  await env.SITE_KV.put(key, String(n + 1), { expirationTtl: 3700 });
  return false;
}

// Sets single cells by row number and header, in one request. For the one-time copy only.
export async function setCells(env, tab, cells) {
  if (!cells.length) return;
  const head = ((await call(env, `/values/${q(tab)}!1:1`)).values || [[]])[0].map((h) => String(h).trim());
  const col = (i) => { let s = ''; i += 1; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const data = cells.filter((c) => head.includes(c.header)).map(({ row, header, value }) => ({ range: `'${tab}'!${col(head.indexOf(header))}${row}`, values: [[value]] }));
  if (!data.length) return;
  await call(env, '/values:batchUpdate', { method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data }) });
}

// Every row of a tab, read fresh (no cache). For the one-time copy only.
export async function freshRows(env, tab) {
  return toRows((await call(env, `/values/${q(tab)}`)).values || []);
}

// Saves a form row. If Google can't be reached, the row waits in SITE_KV and is added to the Sheet
// the next time any form saves, so a visitor's message is never lost. Returns false only if both fail.
export async function saveRow(env, tab, obj) {
  try {
    await append(env, tab, obj);
  } catch (e) {
    console.log('sheet save failed, holding the row', tab, e.message);
    if (!env.SITE_KV) return false;
    await env.SITE_KV.put(`pending:${Date.now()}:${crypto.randomUUID()}`, JSON.stringify({ tab, obj }));
    return true;
  }
  if (env.SITE_KV) {
    const waiting = await env.SITE_KV.list({ prefix: 'pending:' });
    for (const k of waiting.keys) {
      const item = await env.SITE_KV.get(k.name, 'json');
      try { if (item) await append(env, item.tab, item.obj); await env.SITE_KV.delete(k.name); } catch { break; }
    }
  }
  return true;
}
