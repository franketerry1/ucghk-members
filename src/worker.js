// The members' site on Cloudflare Workers.
//
// Cloudflare serves the files in public/ by itself (the page, pictures, fonts, the updates sheet).
// This script is asked only for the addresses listed under assets.run_worker_first in wrangler.jsonc:
//   /api/sermons    lists the recordings in the R2 bucket "sermons" for the Sermons page   (api/sermons.js)
//   /audio/<name>   plays one recording from the bucket, with jumping and resuming        (audio.js)
//   /api/store      the site's storage: registrations, the pastor's list, messages,
//                   speakers and announcements, in the D1 database                          (api/store.js)
// Anything else that reaches it is handed back to the files in public/.
//
// The three files keep the shape of Cloudflare Pages Functions (onRequestGet, onRequestPost, ...),
// so each is handed the same { request, env, waitUntil } it would have had there.

import * as sermons from './api/sermons.js';
import * as store from './api/store.js';
import * as audio from './audio.js';

const ROUTES = [
  { match: p => p === '/api/sermons', fns: sermons },
  { match: p => p === '/api/store', fns: store },
  { match: p => p.startsWith('/audio/'), fns: audio },
];

const HANDLER = { GET: 'onRequestGet', HEAD: 'onRequestHead', POST: 'onRequestPost' };

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const route = ROUTES.find(r => r.match(pathname));
    if (!route) return env.ASSETS.fetch(request);

    let fn = route.fns[HANDLER[request.method]];
    // A HEAD request is answered like GET, without the body, where there is no HEAD of its own.
    if (!fn && request.method === 'HEAD' && route.fns.onRequestGet) fn = route.fns.onRequestGet;
    if (!fn) {
      const allow = Object.entries(HANDLER).filter(([, name]) => route.fns[name]).map(([m]) => m);
      if (allow.includes('GET') && !allow.includes('HEAD')) allow.push('HEAD');
      return new Response('Method not allowed', { status: 405, headers: { allow: allow.join(', '), 'x-robots-tag': 'noindex' } });
    }

    const res = await fn({ request, env, params: {}, waitUntil: p => ctx.waitUntil(p), next: () => env.ASSETS.fetch(request) });
    // _headers in public/ covers only the files; answers from this script carry the same "do not index" instruction.
    const out = new Response(request.method === 'HEAD' ? null : res.body, res);
    out.headers.set('x-robots-tag', 'noindex, nofollow, noarchive');
    return out;
  },
};
