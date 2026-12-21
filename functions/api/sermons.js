// GET /api/sermons
// Lists the recordings in the Cloudflare R2 bucket "sermons", newest first, for the Sermons page.
// The bucket is connected to this Pages project as the binding SERMONS (Settings > Bindings > R2 bucket).
//
// Each recording's title, date and speaker come from, in this order:
//   1. custom metadata on the file in R2: title, title_zh, speaker, date (YYYY-MM-DD), kind, minutes
//   2. the file name, for example "2026-12-19 Walking in the Light - Mr. Chan.mp3"
//      (date first or last, in the form 2026-12-19, 2026_12_19 or 20261219; " - " before the speaker)
//   3. the date the file was uploaded, Hong Kong time, when the name holds no date
// "Sermonette" or "Bible study" in the name or metadata sets the kind; anything else is a Sermon.

const AUDIO = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|mp4|m4v|webm)$/i;

export async function onRequestGet({ env }) {
  if (!env.SERMONS) {
    return json({ ok: false, error: 'The R2 bucket is not connected to this site yet (binding SERMONS).', sermons: [] }, 503);
  }
  const sermons = [];
  let cursor;
  do {
    const page = await env.SERMONS.list({ cursor, limit: 1000, include: ['customMetadata'] });
    for (const o of page.objects) if (AUDIO.test(o.key)) sermons.push(describe(o));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  sermons.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
  return json({ ok: true, sermons });
}

function describe(o) {
  const meta = lower(o.customMetadata || {});
  const name = o.key.split('/').pop().replace(/\.[^.]+$/, '');
  let rest = name;
  let date = '';
  const m = rest.match(/(\d{4})[-_.]?(\d{2})[-_.]?(\d{2})/);
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) {
    date = `${m[1]}-${m[2]}-${m[3]}`;
    rest = (rest.slice(0, m.index) + ' ' + rest.slice(m.index + m[0].length));
  }
  // underscores are spaces; a name with no spaces at all uses hyphens as spaces ("walking-in-the-light")
  rest = rest.replace(/_/g, ' ');
  if (!/\s/.test(rest.trim())) rest = rest.replace(/-/g, ' ');
  rest = rest.replace(/^[\s\-–—.,]+|[\s\-–—.,]+$/g, '').replace(/\s+/g, ' ');
  const parts = rest.split(/\s+[-–—]\s+/);
  let title = parts[0] || '';
  let speaker = parts.length > 1 ? parts.slice(1).join(' - ') : '';
  const by = title.match(/^(.*\S)\s+by\s+(.+)$/i);
  if (!speaker && by) { title = by[1]; speaker = by[2]; }
  if (title && title === title.toLowerCase()) title = titleCase(title);

  const text = `${meta.kind || meta.type || ''} ${name}`;
  const kind = meta.kind || meta.type
    || (/sermonette/i.test(text) ? 'Sermonette' : /bible[\s_-]*study/i.test(text) ? 'Bible Study' : 'Sermon');
  if (/^sermonette\b/i.test(title)) title = title.replace(/^sermonette\s*[:\-–—]?\s*/i, '') || title;

  return {
    key: o.key,
    src: '/audio/' + o.key.split('/').map(encodeURIComponent).join('/'),
    date: validDate(meta.date) || date || hongKongDate(o.uploaded),
    title: meta.title || title || name,
    titleZh: meta.title_zh || meta.titlezh || '',
    speaker: meta.speaker || speaker,
    kind,
    minutes: parseInt(meta.minutes, 10) || 0,
    size: o.size,
  };
}

// a name typed in lower case ("the-fruit-of-patience") gets capitals, except on the small words inside it
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'is', 'nor', 'of', 'on', 'or', 'the', 'to', 'with']);
const titleCase = s => s.split(' ').map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');

const lower = obj => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k.toLowerCase().replace(/[\s-]+/g, '_'), String(v).trim()]));
const validDate = s => (/^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s : '');
const hongKongDate = d => new Date(new Date(d).getTime() + 8 * 3600e3).toISOString().slice(0, 10);

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  });
}
