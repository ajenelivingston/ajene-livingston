// Fills the Sheet-driven sections into the home, About, Speaking and Writing pages.
// Every other address passes straight through untouched.

import { sections } from './_content.js';

const PAGES = new Set(['', 'index', 'about', 'speaking', 'writing']);

export async function onRequest({ request, env, next }) {
  const url = new URL(request.url);
  const page = url.pathname.replace(/^\/+|\/+$/g, '').replace(/\.html$/, '');
  if (request.method !== 'GET' || !PAGES.has(page)) return next();

  const res = await next();
  if (!(res.headers.get('content-type') || '').includes('text/html')) return res;

  let html;
  try { html = await sections(env); } catch (e) { console.log('sections failed', e.message); return res; }
  if (!Object.keys(html).length) return res;

  return new HTMLRewriter()
    .on('[data-sheet]', {
      element(el) {
        const name = el.getAttribute('data-sheet');
        if (!html[name]) return;
        el.setInnerContent(html[name], { html: true });
        el.removeAttribute('hidden');
      }
    })
    .transform(res);
}
