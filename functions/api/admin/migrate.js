// One-time copy from Airtable into the site manager Sheet. Delete this file once the copy is done.
//
// Open https://ajenelivingston.com/api/admin/migrate, type the MIGRATE_KEY you set in Cloudflare,
// and press Start. It runs in steps:
//   1. rows      copies every testimonial into Voices and every contact message into Messages.
//                It refuses to run if either tab already has rows, so it can't copy twice.
//   2. photos    copies headshots and logos into SITE_KV, 10 testimonials per step, and writes
//                each photo's key into the row. The page repeats this step until none are left.
// Needs, in Cloudflare: the old AIRTABLE_TOKEN and AIRTABLE_BASE, plus MIGRATE_KEY, SHEET_ID,
// GOOGLE_SERVICE_ACCOUNT and the SITE_KV binding.

import { SHEET_TABS, appendMany, freshRows, rowCount, setCells, stamp, sheetReady, readTabs, read } from '../_sheets.js';
import { saveBytes } from '../_photos.js';

const TESTIMONIALS = 'tblj1EFi7nbSdH70q';
const CONTACTS = 'tblDjy4C0Y2ePr7sG';
const PHOTO_FIELDS = { Headshot: 'h', 'Organization logo': 'l' };
const VOICES_COLS = ['Submitted', 'Status', 'Full name', 'Email', 'Title or role', 'Organization', 'Organization website', 'LinkedIn', 'How we worked together',
  'Project or program', 'Year', 'Testimonial', 'Edited quote', 'OK to edit for length', 'Pull line', 'Display name as', 'Byline override', 'Show my photo',
  'Photo focus', 'Show organization logo', 'Approved uses', 'Permission granted', 'Room', 'Featured on', 'Lead on testimonials page', 'Display order',
  'Signature', 'Consent statement', 'My notes'];
const MESSAGE_COLS = ['Submitted', 'Status', 'Name', 'Email', 'Organization', 'Role', 'Interested in', 'Timeline', 'Message', 'Replied on', 'My notes'];

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function same(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function airtable(env, table) {
  const out = [];
  let offset = '';
  do {
    const r = await fetch(`https://api.airtable.com/v0/${env.AIRTABLE_BASE}/${table}?pageSize=100${offset ? '&offset=' + offset : ''}`, { headers: { Authorization: `Bearer ${env.AIRTABLE_TOKEN}` } });
    if (!r.ok) throw new Error(`Airtable ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const j = await r.json();
    out.push(...j.records);
    offset = j.offset || '';
  } while (offset);
  return out;
}

const cell = (v) => {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'object' ? x.name || x.filename || '' : x)).join(', ');
  if (typeof v === 'object') return v.name || '';
  return v;
};
const when = (rec) => { const t = Date.parse(rec.fields.Submitted || rec.createdTime); return Number.isNaN(t) ? '' : stamp(new Date(t)); };

// Copies a record's fields under matching headers. Anything with no column lands in My notes, so nothing is lost.
function toRow(rec, cols, skip) {
  const row = {}, extra = [];
  for (const [k, v] of Object.entries(rec.fields)) {
    if (skip.includes(k)) continue;
    if (cols.includes(k)) row[k] = cell(v);
    else if (String(cell(v)).trim()) extra.push(`${k}: ${cell(v)}`);
  }
  row.Submitted = when(rec);
  row['Airtable ID'] = rec.id;
  if (extra.length) row['My notes'] = [row['My notes'], 'From Airtable:', ...extra].filter(Boolean).join('\n');
  return { row, unmatched: extra.map((e) => e.split(':')[0]) };
}

async function copyRows(env) {
  if (await rowCount(env, SHEET_TABS.voices) || await rowCount(env, SHEET_TABS.messages)) {
    return { already: true };
  }
  const t = await airtable(env, TESTIMONIALS);
  const c = await airtable(env, CONTACTS);
  const sort = (a, b) => String(a.row.Submitted).localeCompare(String(b.row.Submitted));
  const voices = t.map((r) => toRow(r, VOICES_COLS, Object.keys(PHOTO_FIELDS))).sort(sort);
  const messages = c.map((r) => toRow(r, MESSAGE_COLS, [])).sort(sort);
  await appendMany(env, SHEET_TABS.voices, voices.map((x) => x.row));
  await appendMany(env, SHEET_TABS.messages, messages.map((x) => x.row));
  const unmatched = [...new Set([...voices, ...messages].flatMap((x) => x.unmatched))];
  const photos = t.filter((r) => Object.keys(PHOTO_FIELDS).some((f) => (r.fields[f] || []).length)).length;
  return { voices: voices.length, messages: messages.length, photosToCopy: photos, keptInMyNotes: unmatched };
}

async function copyPhotos(env) {
  const rows = await freshRows(env, SHEET_TABS.voices);
  const todo = rows.filter((r) => r['Airtable ID'] && !read.yes(r['Photos copied'])).slice(0, 10);
  if (!todo.length) return { remaining: 0 };
  const recs = await Promise.all(todo.map((r) => fetch(`https://api.airtable.com/v0/${env.AIRTABLE_BASE}/${TESTIMONIALS}/${r['Airtable ID']}`, { headers: { Authorization: `Bearer ${env.AIRTABLE_TOKEN}` } }).then((x) => (x.ok ? x.json() : null))));
  const cells = [];
  for (let i = 0; i < todo.length; i++) {
    const rec = recs[i];
    for (const [field, kind] of Object.entries(PHOTO_FIELDS)) {
      const f = rec && rec.fields[field] && rec.fields[field][0];
      if (!f) continue;
      // The large thumbnail is a browser-ready JPEG even when the original was an iPhone HEIC.
      const src = (f.thumbnails && f.thumbnails.large && f.thumbnails.large.url) || f.url;
      const r = await fetch(src);
      if (!r.ok) continue;
      const type = (r.headers.get('content-type') || '').split(';')[0];
      const key = await saveBytes(env, kind, await r.arrayBuffer(), type);
      if (key) cells.push({ row: todo[i]._row, header: field, value: key });
    }
    cells.push({ row: todo[i]._row, header: 'Photos copied', value: true });
  }
  await setCells(env, SHEET_TABS.voices, cells);
  return { copied: todo.length, remaining: rows.filter((r) => r['Airtable ID'] && !read.yes(r['Photos copied'])).length - todo.length };
}


// Checks each connection in turn and says which one fails, without changing anything.
async function checkAll(env) {
  const out = {};
  out.settings = {
    SHEET_ID: !!env.SHEET_ID, GOOGLE_SERVICE_ACCOUNT: !!env.GOOGLE_SERVICE_ACCOUNT, SITE_KV: !!env.SITE_KV,
    AIRTABLE_TOKEN: !!env.AIRTABLE_TOKEN, AIRTABLE_BASE: !!env.AIRTABLE_BASE, RESEND_API_KEY: !!env.RESEND_API_KEY
  };
  try {
    const sa = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT || '');
    out.serviceAccount = sa.client_email || 'no client_email in the key';
    if (!sa.private_key) out.serviceAccount += ' (the key has no private_key: paste the whole file)';
  } catch { out.serviceAccount = 'GOOGLE_SERVICE_ACCOUNT is not the whole JSON file. Paste everything from the first { to the last }.'; }
  try {
    const t = await readTabs(env, [SHEET_TABS.voices, SHEET_TABS.news]);
    out.sheet = `OK: Voices has ${t[SHEET_TABS.voices].length} rows, In the news has ${t[SHEET_TABS.news].length}`;
  } catch (e) { out.sheet = 'FAILED: ' + e.message; }
  try {
    const r = await fetch(`https://api.airtable.com/v0/${env.AIRTABLE_BASE}/${TESTIMONIALS}?pageSize=1`, { headers: { Authorization: `Bearer ${env.AIRTABLE_TOKEN}` } });
    out.airtable = r.ok ? 'OK' : `FAILED: Airtable ${r.status} ${(await r.text()).slice(0, 160)}`;
    if (r.ok) {
      const c = await fetch(`https://api.airtable.com/v0/${env.AIRTABLE_BASE}/${CONTACTS}?pageSize=100`, { headers: { Authorization: `Bearer ${env.AIRTABLE_TOKEN}` } });
      out.airtableMessages = c.ok ? `${(await c.json()).records.length} contact messages in Airtable` : `FAILED: Contact table ${c.status} ${(await c.text()).slice(0, 160)}`;
    }
  } catch (e) { out.airtable = 'FAILED: ' + e.message; }
  try { await env.SITE_KV.put('check', '1', { expirationTtl: 60 }); out.storage = 'OK'; } catch (e) { out.storage = 'FAILED: ' + e.message; }
  return out;
}

export async function onRequestPost({ request, env }) {
  // Spaces or a line break picked up when copying the key are ignored on both sides.
  const want = String(env.MIGRATE_KEY || '').trim();
  const got = String(request.headers.get('X-Migrate-Key') || '').trim();
  if (!want) return json({ error: 'This deployment has no MIGRATE_KEY. Check it is set for Preview in Cloudflare, then redeploy this branch, since settings only reach deployments built after they were saved.' }, 403);
  if (!same(got, want)) return json({ error: `That key does not match MIGRATE_KEY (the one in Cloudflare is ${want.length} characters, you typed ${got.length}).` }, 403);
  if (!sheetReady(env) || !env.SITE_KV || !env.AIRTABLE_TOKEN || !env.AIRTABLE_BASE) return json({ error: 'Missing in Cloudflare: one of SHEET_ID, GOOGLE_SERVICE_ACCOUNT, the SITE_KV binding, AIRTABLE_TOKEN or AIRTABLE_BASE.' }, 500);
  const step = new URL(request.url).searchParams.get('step');
  if (step === 'check') { try { return json(await checkAll(env)); } catch (e) { return json({ error: 'check failed: ' + e.message }); } }
  try {
    if (step === 'rows') return json(await copyRows(env));
    if (step === 'photos') return json(await copyPhotos(env));
    return json({ error: 'Unknown step' }, 400);
  } catch (e) {
    return json({ error: e.message, where: String(e.stack || '').split('\n').slice(0, 3).join(' | ') }, 502);
  }
}

export function onRequestGet() {
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Copy from Airtable</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:560px;margin:40px auto;padding:0 20px;color:#3B2418}input,button{font:inherit;padding:10px 12px}input{width:100%;box-sizing:border-box;margin:8px 0 12px}button{background:#9A5230;color:#fff;border:0;border-radius:6px;cursor:pointer}pre{white-space:pre-wrap;background:#F5EEE3;padding:12px;border-radius:6px}</style>
<h1>Copy from Airtable to the Sheet</h1>
<p>Runs once. Testimonials and contact messages go into the Sheet first, then the photos, 10 testimonials at a time.</p>
<label for="k">MIGRATE_KEY</label><input id="k" type="text" autocomplete="off" autocapitalize="off" spellcheck="false">
<button id="go">Start</button>
<pre id="log" aria-live="polite"></pre>
<script>
var log=document.getElementById('log');function say(s){log.textContent+=s+'\\n';}
async function step(name){var r=await fetch('?step='+name,{method:'POST',headers:{'X-Migrate-Key':document.getElementById('k').value}});var t=await r.text(),j;try{j=JSON.parse(t);}catch(x){var m=t.match(/<title>([^<]*)/i);throw new Error('the site crashed on step '+name+' (HTTP '+r.status+(m?', '+m[1].trim():'')+')');}if(!r.ok||j.error)throw new Error(j.error+(j.where?' ['+j.where+']':''));return j;}
document.getElementById('go').onclick=async function(){this.disabled=true;log.textContent='';try{
var c=await step('check');say('Checking connections...');Object.keys(c).forEach(function(k){say('  '+k+': '+(typeof c[k]==='object'?JSON.stringify(c[k]):c[k]));});if(String(c.sheet).indexOf('OK')!==0||String(c.airtable).indexOf('OK')!==0||c.storage!=='OK'){say('Fix the FAILED line above, then press Start again.');this.disabled=false;return;}
var a=await step('rows');if(a.already){say('Rows were copied before. Carrying on with photos...');}else{say('Copied '+a.voices+' testimonials and '+a.messages+' messages.');if(a.keptInMyNotes&&a.keptInMyNotes.length)say('Airtable fields with no column, kept in My notes: '+a.keptInMyNotes.join(', '));say(a.photosToCopy+' testimonials have photos. Copying...');}
for(var i=0;i<50;i++){var p=await step('photos');if(!p.remaining){say('All photos copied. You can close this page.');break;}say('Copied 10. '+p.remaining+' left.');}
}catch(e){say('Stopped: '+e.message);this.disabled=false;}};
</script>`, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
