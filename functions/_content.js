// Page sections Ajené edits in his site manager Sheet, filled into the page before it reaches the visitor.
// Each section in the HTML carries data-sheet="news" (or writing, roles, numbers) and keeps a built-in
// version. The built-in version shows whenever the Sheet can't be read or a tab has no rows marked Show,
// so the page is never left empty. Search engines see the Sheet's version, since it's in the HTML itself.

import { SHEET_TABS, cachedTabs, sheetReady, read } from './api/_sheets.js';
import { esc } from './api/_mail.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };
const str = (v) => String(v ?? '').trim();

// A link must be a full web address or one of the site's own pages, like impact.html#parks.
const link = (v) => { const s = str(v); return /^https?:\/\/[^\s"<>]+\.[^\s"<>]+$/.test(s) || /^[a-z0-9-]+\.html(#[a-z0-9-]+)?$/i.test(s) ? s : ''; };
const photo = (v) => { const s = str(v); return /^[a-z0-9-]+\.(jpg|png|svg)$/.test(s) ? `assets/images/${s}` : ''; };
const POSITIONS = { top: '50% 10%', upper: '50% 25%', middle: '50% 50%', lower: '50% 75%' };
const shown = (rows) => (rows || []).filter((r) => read.yes(r.Show));
const byOrder = (a, b) => (read.num(a.Order) ?? 9999) - (read.num(b.Order) ?? 9999);
const newest = (a, b) => read.date(b.Date).localeCompare(read.date(a.Date));

function news(rows) {
  return shown(rows).filter((r) => str(r.Headline) && link(r.Link)).sort(newest).map((r) => {
    const d = read.date(r.Date);
    const outlet = [str(r.Outlet), d ? longDate(d) : ''].filter(Boolean).join(' · ');
    return `<li>${outlet ? `<p class="press__outlet">${esc(outlet)}</p>` : ''}<a class="press__headline" href="${esc(link(r.Link))}">${esc(str(r.Headline))}</a></li>`;
  }).join('');
}

function writing(rows) {
  return shown(rows).filter((r) => str(r.Title) && link(r.Link)).sort(newest).map((r) => {
    const d = read.date(r.Date);
    const where = [str(r.Where), d ? longDate(d) : ''].filter(Boolean).join(' · ');
    return `<li>${where ? `<p class="press__outlet">${esc(where)}</p>` : ''}<a class="press__headline" href="${esc(link(r.Link))}">${esc(str(r.Title))}</a>${str(r['One line']) ? `<p>${esc(str(r['One line']))}</p>` : ''}</li>`;
  }).join('');
}

const LOGOS = '<span class="pcard__img pcard__logos"><img src="assets/images/logo-cyi.png" alt="Coatesville Youth Initiative logo" loading="lazy"><img src="assets/images/logo-silo.jpg" alt="Oxford SILO logo" loading="lazy"><img src="assets/images/logo-ymca.svg" alt="Coatesville YMCA logo" loading="lazy"></span>';

function roles(rows) {
  return shown(rows).filter((r) => str(r.Organization)).sort(byOrder).map((r) => {
    const href = link(r['Read more link']);
    const pic = str(r.Photo);
    const src = photo(pic);
    const alt = str(r['Photo description']);
    let img = '';
    if (/^board logos$/i.test(pic)) img = LOGOS;
    // A photo shows only with a description, so every image on the site has alt text.
    else if (src && alt) img = `<img class="pcard__img" src="${esc(src)}" loading="lazy" alt="${esc(alt)}" style="object-position:${POSITIONS[str(r['Photo position']).toLowerCase()] || '50% 50%'}">`;
    const text = `<span class="pcard__text"><span class="card__org">${esc(str(r.Role))}</span><span class="pcard__title">${esc(str(r.Organization))}</span>${str(r['One line']) ? `<span class="pcard__sum">${esc(str(r['One line']))}</span>` : ''}${href ? '<span class="pcard__more">Read more</span>' : ''}${str(r['Photo credit']) ? `<span class="pcard__credit">${esc(str(r['Photo credit']))}</span>` : ''}</span>`;
    return href ? `<li class="pcard"><a class="pcard__link" href="${esc(href)}">${img}${text}</a></li>` : `<li class="pcard"><div class="pcard__link">${img}${text}</div></li>`;
  }).join('');
}

function numbers(rows) {
  // The band is laid out for four. Extra rows marked Show wait their turn by Order.
  return shown(rows).filter((r) => read.num(r.Number) !== null && str(r.Label)).sort(byOrder).slice(0, 4).map((r) => {
    const n = read.num(r.Number);
    // Only the dropdown's own choices count, so a cell showing a Sheet error like #ERROR! never reaches the page.
    const before = /^\$$/.test(str(r.Before)) ? '$' : '', after = /^(\+|%|K\+?|M\+?)$/.test(str(r.After)) ? str(r.After) : '';
    const shownNum = before + n.toLocaleString('en-US') + after;
    return `<li class="stat"><span class="stat__num" data-count="${n}"${before ? ` data-prefix="${esc(before)}"` : ''}${after ? ` data-suffix="${esc(after)}"` : ''}>${esc(shownNum)}</span><span class="stat__label">${esc(str(r.Label))}</span></li>`;
  }).join('');
}

const RENDER = { news: [SHEET_TABS.news, news], writing: [SHEET_TABS.writing, writing], roles: [SHEET_TABS.roles, roles], numbers: [SHEET_TABS.numbers, numbers] };

// { news: '<li>…</li>', … } for the sections that have rows to show. Empty object if the Sheet is unreachable.
export async function sections(env) {
  if (!sheetReady(env)) return {};
  const data = await cachedTabs(env, 'content', Object.values(RENDER).map((x) => x[0]));
  if (!data) return {};
  const out = {};
  for (const [name, [tab, fn]] of Object.entries(RENDER)) {
    try { const html = fn(data[tab]); if (html) out[name] = html; } catch (e) { console.log('section failed', name, e.message); }
  }
  return out;
}
