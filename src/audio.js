// GET /audio/<file name in the bucket>
// Streams one recording from the R2 bucket "sermons" (binding SERMONS). It answers range requests,
// so the player can jump to any point and pick up where a member stopped listening.

const TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg',
  opus: 'audio/ogg', flac: 'audio/flac', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'audio/webm' };

function keyOf(request) {
  const path = new URL(request.url).pathname.replace(/^\/audio\//, '');
  return path.split('/').map(s => decodeURIComponent(s)).join('/');
}

function headersFor(obj, key) {
  const h = new Headers();
  obj.writeHttpMetadata(h);
  if (!h.get('content-type') || h.get('content-type') === 'application/octet-stream') {
    h.set('content-type', TYPES[(key.split('.').pop() || '').toLowerCase()] || 'application/octet-stream');
  }
  h.set('etag', obj.httpEtag);
  h.set('accept-ranges', 'bytes');
  h.set('cache-control', 'private, max-age=3600');
  h.set('x-robots-tag', 'noindex');
  return h;
}

export async function onRequestGet({ request, env }) {
  if (!env.SERMONS) return new Response('The sermons bucket is not connected to this site yet.', { status: 503 });
  const key = keyOf(request);
  if (!key) return new Response('Not found', { status: 404 });

  const wantsRange = request.headers.has('range');
  let obj;
  try {
    obj = await env.SERMONS.get(key, wantsRange ? { range: request.headers } : {});
  } catch (e) {
    // a range outside the file
    const head = await env.SERMONS.head(key);
    if (!head) return new Response('Not found', { status: 404 });
    return new Response(null, { status: 416, headers: { 'content-range': `bytes */${head.size}` } });
  }
  if (!obj) return new Response('Not found', { status: 404 });

  const h = headersFor(obj, key);
  if (wantsRange && obj.range) {
    const r = obj.range;
    const offset = 'suffix' in r && r.suffix != null ? obj.size - r.suffix : (r.offset || 0);
    const length = r.length != null ? r.length : obj.size - offset;
    h.set('content-range', `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    h.set('content-length', String(length));
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set('content-length', String(obj.size));
  return new Response(obj.body, { status: 200, headers: h });
}

export async function onRequestHead({ request, env }) {
  if (!env.SERMONS) return new Response(null, { status: 503 });
  const key = keyOf(request);
  const obj = key ? await env.SERMONS.head(key) : null;
  if (!obj) return new Response(null, { status: 404 });
  const h = headersFor(obj, key);
  h.set('content-length', String(obj.size));
  return new Response(null, { status: 200, headers: h });
}
