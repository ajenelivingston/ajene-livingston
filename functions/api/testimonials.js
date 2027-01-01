// Cloudflare Pages Function: GET /api/testimonials?page=home
// Returns testimonials from the Voices tab of Ajené's site manager Sheet that are Published,
// have "Permission granted" checked, and list Website under "Approved uses".
// If any are tagged for this page under "Featured on", only those are returned.
// With strict=1 (service pages), only tagged testimonials are returned, even if that is none.
// With no page, every published testimonial is returned with its "Featured on" tags, so the site can fill
// every spot on a page from one request. Order: "Lead on testimonials page" first, then "Display order", then newest.

import { SHEET_TABS, cachedTabs, sheetReady, read } from './_sheets.js';
import { photoUrl } from './_photos.js';

const PAGES = ['Home', 'About', 'Impact', 'Work', 'Services', 'Speaking', 'Partnerships', 'Leadership', 'Community', 'Tastes of Coatesville', 'Ruth Legacy Project', 'Juneteenth', 'Cultural Society', 'Business on Board', 'America250'];

function attribution(f) {
  const name = String(f['Full name'] || '').trim();
  let parts = name.split(/\s+/);
  if (parts.length > 2 && /^(dr|mr|mrs|ms|mx|rev|prof)\.?$/i.test(parts[0])) parts = parts.slice(1);
  const short = parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : name;
  const title = String(f['Title or role'] || '').trim();
  const org = String(f['Organization'] || '').trim();
  const join = (...xs) => xs.filter(Boolean).join(', ');
  switch (String(f['Display name as'] || '').trim()) {
    case 'Full name and organization': return { name, line: join(name, org), lead: name, detail: org };
    case 'First name, last initial, and organization': return { name: short, line: join(short, org), lead: short, detail: org };
    case 'Title and organization only': return { name: '', line: join(title, org), lead: title || org, detail: title ? org : '' };
    case 'Anonymous': { const rel = f['How we worked together'] || 'Client'; return { name: '', line: rel, lead: rel, detail: '' }; }
    default: return { name, line: join(name, title, org), lead: name, detail: join(title, org) };
  }
}

const json = (body, maxAge) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${maxAge}` } });

export async function onRequestGet({ request, env }) {
  const params = new URL(request.url).searchParams;
  const pageParam = params.get('page') || '';
  const strict = params.get('strict') === '1';
  const page = PAGES.find((p) => p.toLowerCase() === pageParam.toLowerCase());
  if (!sheetReady(env)) return json({ testimonials: [] }, 60);

  const data = await cachedTabs(env, 'voices', [SHEET_TABS.voices]);
  let rows = ((data && data[SHEET_TABS.voices]) || []).filter((f) =>
    String(f.Status || '').trim() === 'Published' && read.yes(f['Permission granted']) && read.list(f['Approved uses']).includes('Website') && String(f.Testimonial || '').trim());

  const order = (f) => { const n = read.num(f['Display order']); return n === null ? 9999 : n; };
  rows = rows.sort((a, b) =>
    (read.yes(b['Lead on testimonials page']) ? 1 : 0) - (read.yes(a['Lead on testimonials page']) ? 1 : 0)
    || order(a) - order(b)
    || String(b.Submitted || '').localeCompare(String(a.Submitted || '')));

  if (page) {
    const tagged = rows.filter((f) => read.list(f['Featured on']).includes(page));
    if (tagged.length || strict) rows = tagged;
  }

  const testimonials = rows.map((f) => {
    const a = attribution(f);
    const anonymous = String(f['Display name as'] || '').trim() === 'Anonymous';
    const override = String(f['Byline override'] || '').trim();
    if (override && !anonymous) { a.detail = override; a.line = [a.lead, override].filter(Boolean).join(', '); }
    const edited = String(f['Edited quote'] || '').trim();
    const quote = read.yes(f['OK to edit for length']) && edited ? edited : String(f.Testimonial).trim();
    const focus = read.num(f['Photo focus']);
    return {
      quote,
      name: a.name,
      attribution: a.line,
      lead: a.lead,
      detail: a.detail,
      featured: read.yes(f['Lead on testimonials page']),
      pages: read.list(f['Featured on']),
      pull: String(f['Pull line'] || '').trim(),
      room: String(f.Room || '').trim(),
      organization: anonymous || override ? '' : String(f.Organization || '').trim(),
      photo: !anonymous && read.yes(f['Show my photo']) ? photoUrl(String(f.Headshot || '').trim()) : '',
      // "Photo focus": 0 (top) to 100 (bottom) for where the round crop sits. Blank means the middle.
      photoFocus: focus === null ? null : Math.min(100, Math.max(0, Math.round(focus))),
      logo: !anonymous && read.yes(f['Show organization logo']) ? photoUrl(String(f['Organization logo'] || '').trim()) : ''
    };
  });

  return json({ testimonials }, 300);
}
