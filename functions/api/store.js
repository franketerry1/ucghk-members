// /api/store
// The members' site's storage, kept on Cloudflare at the same address as the site, so it also works where Google is blocked.
// A Cloudflare Pages Function with a D1 database. The setup steps are in the README beside this folder.
//
// What it does
//   1. Takes every Festival registration from the Festival Registration page and emails it to the Festival coordinator as it
//      comes in, with a copy to the person who registered. Nothing about the registration is kept here, apart from a tally of
//      how many people are coming (numbers only, no names), unless KEEP_REGISTRATIONS is set to yes.
//   2. With KEEP_REGISTRATIONS set to yes, also saves each registration and hands the list of everyone who has registered to
//      the site, only when the pastor's word has been typed on the entry screen. Otherwise the pastor's view says they are emailed.
//   3. Keeps "Send a message" notes from the Contact the pastor page, to be read under the pastor's word.
//      It can also email each one to the pastor; that part is optional (see the README).
//   4. Keeps the speaker for each Sabbath, entered under the pastor's word and shown to every member.
//   5. Keeps the announcements for each Sabbath, entered with the entry code and shown to every member.
//
// Nothing private is written in this file. The words and the pastor's email are set in the Cloudflare dashboard
// (this Pages project > Settings > Variables and Secrets), where only the account's owner can see them:
//   MEMBER_WORD     the members' word, the same as on the site. Left out: the check is skipped.
//   PASTOR_WORD     the pastor's word. Left out: every request that needs it is refused.
//   ANNOUNCE_CODE   optional. A separate entry code for announcements. The pastor's word always works for them too.
//   FEAST           optional. The heading for the list, such as "Feast of Tabernacles 2027".
//   EMAIL_FROM, EMAIL_ACCOUNT_ID, EMAIL_API_TOKEN   all three together: turn email on. Registrations cannot be sent without them.
//   REG_EMAIL       the Festival coordinator's address, where each registration is emailed as it comes in. Left out: PASTOR_EMAIL.
//   PASTOR_EMAIL    optional, with the three above: also email each message to the pastor. Registrations go here when REG_EMAIL is left out.
//   KEEP_REGISTRATIONS   optional. yes: registrations are also saved here and the pastor sees the list on the site.
//                   Left out, or anything else: they are only emailed, and nothing but the tally is kept.
// The database is connected under Settings > Bindings > D1 database, with the variable name DB. Its tables are made here on first use.
//
// Who can see the data
//   The registrations: nobody here, because they are not kept. With KEEP_REGISTRATIONS set to yes: whoever types the pastor's word
//   on the site, and the owner of the Cloudflare account. The messages: the same two. Nobody else.
//   The speakers' names and the announcements: every member, on the home page.
//   How many people have registered (a number only, no names): every member, on the Feast page.
//   The pastor's word is checked here, never on the site, and too many wrong tries close the door for a while.

const MAX_WRONG_TRIES = 20;            // after this many wrong words...
const LOCK_MINUTES = 15;               // ...within this many minutes, every word is refused until the minutes have passed
const MAX_MESSAGES_PER_DAY = 40;       // keeps a flood of messages out
const MAX_REGISTRATIONS_PER_DAY = 200; // and a flood of registrations
const MAX_BODY = 20000;                // the largest request accepted, in characters
const KEEP_DAYS = 14;                  // speakers and announcements from this many days ago onward are handed to the site

// The list's column headings. The site finds each column by these names, so they are the same as in the earlier Google Sheet.
const REG_HEAD = ['Received (Hong Kong time)', 'Reference', 'Household', 'Email', 'Phone', 'Language', 'People', 'Adults', 'Children',
  'Who is coming', 'Feast site', 'Arriving', 'Leaving', 'Nights', 'Accommodation', 'Meals and needs', 'Offering to serve', 'Notes'];
const PEOPLE_HEAD = ['Reference', 'Household', 'Name', 'Age', 'Baptized', 'Feast site', 'Arriving', 'Leaving'];

const TABLES = [
  `CREATE TABLE IF NOT EXISTS registrations (id TEXT PRIMARY KEY, received TEXT NOT NULL, household TEXT NOT NULL, email TEXT, phone TEXT, language TEXT,
     people INTEGER, adults INTEGER, children INTEGER, who TEXT, site TEXT, arriving TEXT, leaving TEXT, nights INTEGER, accommodation TEXT, meals TEXT, serving TEXT, notes TEXT)`,
  `CREATE TABLE IF NOT EXISTS people (reg_id TEXT NOT NULL, household TEXT, name TEXT, age TEXT, baptized TEXT, site TEXT, arriving TEXT, leaving TEXT)`,
  `CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, received TEXT NOT NULL, name TEXT, reply TEXT, message TEXT)`,
  `CREATE TABLE IF NOT EXISTS speakers (sabbath TEXT PRIMARY KEY, speaker TEXT NOT NULL, entered TEXT)`,
  `CREATE TABLE IF NOT EXISTS announcements (sabbath TEXT NOT NULL, k TEXT NOT NULL, title TEXT NOT NULL, details TEXT, link TEXT, entered TEXT, PRIMARY KEY (sabbath, k))`,
  `CREATE TABLE IF NOT EXISTS guard (id INTEGER PRIMARY KEY CHECK (id = 1), since INTEGER NOT NULL, n INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS counts (kind TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (kind, day))`,
];

/** Opening /api/store in a browser shows this, as a quick check of the setup. It never shows the words themselves. */
export async function onRequestGet({ env }) {
  return json({
    ok: true, service: 'UCG Hong Kong members storage',
    database: env.DB ? 'connected' : 'not connected yet (binding DB)',
    membersWord: env.MEMBER_WORD ? 'set' : 'not set',
    pastorsWord: env.PASTOR_WORD ? 'set' : 'not set',
    registrations: keeps(env) ? 'emailed and saved here' : 'emailed to the Festival coordinator, not saved here',
    email: sendReady(env) ? 'set' : 'not set yet (EMAIL_FROM, EMAIL_ACCOUNT_ID, EMAIL_API_TOKEN)',
    registrationEmail: regReady(env) ? 'set' : (keeps(env) ? 'not set (optional)' : 'NOT SET: registrations cannot be sent until REG_EMAIL and the three email settings are set'),
    emailToPastor: emailReady(env) ? 'set' : 'not set (optional)',
  });
}

/** Every request from the site arrives here as JSON text. */
export async function onRequestPost(context) {
  return handleStore(context.request, context.env, context);
}

export async function handleStore(request, env, ctx) {
  try {
    if (!env.DB) return json({ ok: false, error: 'setup' });
    const raw = await request.text();
    if (raw.length > MAX_BODY) return json({ ok: false, error: 'size' });
    let d;
    try { d = JSON.parse(raw || '{}'); } catch (err) { return json({ ok: false, error: 'json' }); }
    if (!d || typeof d !== 'object' || Array.isArray(d)) return json({ ok: false, error: 'json' });
    await ready(env.DB);

    const action = String(d.action || 'register');
    // with the pastor's word
    if (action === 'list') return json(await list(env, d));
    if (action === 'speaker') return json(await speaker(env, d));
    if (action === 'messages') return json(await messages(env, d));
    if (action === 'message-remove') return json(await messageRemove(env, d));
    // with the announcements entry code, or the pastor's word
    if (action === 'add' || action === 'remove') return json(await announce(env, d, action));
    // with the members' word
    if (env.MEMBER_WORD && !(await same(d.word, env.MEMBER_WORD))) return json({ ok: false, error: 'word' });
    if (action === 'register') return json(await register(env, d, ctx));
    if (action === 'message') return json(await message(env, d, ctx));
    if (action === 'speakers') return json({ ok: true, speakers: await speakers(env.DB), announcements: await announcements(env.DB), coming: await coming(env) });
    return json({ ok: false, error: 'action' });
  } catch (err) {
    console.error(err);
    return json({ ok: false, error: 'server' });
  }
}

/* ---------- 1. save a registration ---------- */
async function register(env, d, ctx) {
  const household = line(d.household, 80), email = line(d.email, 120);
  const people = (Array.isArray(d.people) ? d.people : []).slice(0, 40)
    .map(p => ({ name: line(p && p.name, 80), age: line(p && p.age, 3), baptized: String(p && p.bap) === 'yes' ? 'Yes' : 'No' }))
    .filter(p => p.name);
  if (!household || !people.length) return { ok: false, error: 'missing' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'email' };   // the email is needed: the confirmation goes there

  const now = Date.now();
  if (await bump(env.DB, 'registrations', now) > MAX_REGISTRATIONS_PER_DAY) return { ok: false, error: 'busy' };

  const children = people.filter(p => p.age !== '' && Number(p.age) < 18).length;
  const who = people.map(p => p.name + (p.age ? ', ' + p.age : '') + (p.baptized === 'Yes' ? ', baptized' : '')).join('; ');
  const site = line(d.site, 80), arriving = line(d.arriving, 20), leaving = line(d.leaving, 20);
  const t = stamp(now);                                  // 2027-08-02 20:14:55, Hong Kong time
  const id = 'R' + t.slice(5, 7) + t.slice(8, 10) + '-' + t.slice(11).replace(/:/g, '') + '-' + Math.floor(10 + Math.random() * 90);

  const db = env.DB;
  if (!keeps(env)) {
    // Email only: the email to the Festival coordinator is the only record, so it has to get through before the site is told "sent".
    if (!regReady(env)) return { ok: false, error: 'setup' };
    const went = await sendEmail(env, regTo(env), subjectFor(household, people), notice(env, d, id, household, email, people, now, false), 'the Festival coordinator', email);
    if (!went) return { ok: false, error: 'send' };
    await tally(db, now, people.length);
    const copy = sendEmail(env, email, 'Your registration for the ' + feastName(env), confirmation(env, d, id, household, email, people), 'the confirmation to ' + email);
    if (ctx && ctx.waitUntil) ctx.waitUntil(copy); else await copy;
    return { ok: true, id, email: 'on', coordinator: 'on', kept: 'no' };
  }
  await db.batch([
    db.prepare(`INSERT INTO registrations (id, received, household, email, phone, language, people, adults, children, who, site, arriving, leaving, nights, accommodation, meals, serving, notes)
                VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)`)
      .bind(id, t.slice(0, 16), household, email, line(d.phone, 40), line(d.language, 30), people.length, people.length - children, children, who,
        site, arriving, leaving, Math.max(0, Math.min(999, Math.round(Number(d.nights)) || 0)), line(d.accommodation, 160), line(d.meals, 200), line(d.serving, 300), text(d.notes, 2000)),
    ...people.map(p => db.prepare('INSERT INTO people (reg_id, household, name, age, baptized, site, arriving, leaving) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)')
      .bind(id, household, p.name, p.age, p.baptized, site, arriving, leaving)),
  ]);
  await tally(db, now, people.length);
  // The registration is saved. The emails are an extra, so a failure there does not lose it.
  if (sendReady(env)) {
    const sending = Promise.all([
      sendEmail(env, email, 'Your registration for the ' + feastName(env), confirmation(env, d, id, household, email, people), 'the confirmation to ' + email),
      regReady(env) ? sendEmail(env, regTo(env), subjectFor(household, people), notice(env, d, id, household, email, people, now, true), 'the Festival coordinator', email) : null,
    ]);
    if (ctx && ctx.waitUntil) ctx.waitUntil(sending); else await sending;
  }
  return { ok: true, id, email: sendReady(env) ? 'on' : 'off', coordinator: regReady(env) ? 'on' : 'off', kept: 'yes' };
}

const keeps = env => String(env.KEEP_REGISTRATIONS || '').trim().toLowerCase() === 'yes';   // whether registrations are saved here, or only emailed
const subjectFor = (household, people) => 'Feast registration: ' + household + ' (' + people.length + (people.length === 1 ? ' person)' : ' people)');
const feastName = env => env.FEAST || 'Feast of Tabernacles 2027';

/** The lines of one registration. They are written here from what was saved, not taken from the page. */
function summary(d, id, household, email, people) {
  const none = v => { const x = line(v, 300); return x && x !== '\u2014' ? x : 'None'; };
  return [
    'Reference: ' + id,
    'Household: ' + household,
    'Email: ' + email,
    'Phone: ' + (line(d.phone, 40) || 'None'),
    'Preferred language: ' + (line(d.language, 30) || 'None'),
    '',
    'Who is coming (' + people.length + '):',
    ...people.map(p => '  - ' + p.name + (p.age ? ', ' + p.age : '') + (p.baptized === 'Yes' ? ', baptized' : '')),
    '',
    'Meals and needs: ' + none(d.meals),
    'Offering to serve: ' + none(d.serving),
    'Notes: ' + (text(d.notes, 2000) || 'None'),
  ];
}

/** The summary emailed to the person who registered. */
function confirmation(env, d, id, household, email, people) {
  return [
    'Thank you for registering for the ' + feastName(env) + '. This is a summary of your registration.',
    '',
    ...summary(d, id, household, email, people),
    '',
    'To change anything, contact the Festival coordinator or the pastor.',
    '',
    'United Church of God, Hong Kong',
  ].join('\n');
}

/** The same registration, emailed to the Festival coordinator as it comes in. Replying to it reaches the household. */
function notice(env, d, id, household, email, people, now, kept) {
  return [
    'A new registration for the ' + feastName(env) + ' came in through the members site on ' + asOf(now) + ' (Hong Kong time).',
    '',
    ...summary(d, id, household, email, people),
    '',
    'Reply to this email to reach ' + household + '. ' + (kept
      ? 'The whole list is on the Festival Registration page of the members site, under the pastor\'s word.'
      : 'Nothing is kept on the site: this email is the only record of the registration.'),
  ].join('\n');
}

/* ---------- 2. hand the list to the site when the pastor's word is typed ---------- */
async function list(env, d) {
  const refused = await guard(env, d.code);
  if (refused) return refused;
  if (!keeps(env)) {   // registrations are emailed, not kept: the pastor's view gets the tally and a note
    const c = await coming(env);
    return { ok: true, kept: 'no', feast: feastName(env), asOf: asOf(Date.now()), households: c.households, people: c.people, head: REG_HEAD, rows: [], peopleHead: PEOPLE_HEAD, peopleRows: [] };
  }
  const db = env.DB, s = v => (v == null ? '' : String(v));
  const reg = (await db.prepare('SELECT * FROM registrations ORDER BY received, id').all()).results || [];
  const ppl = (await db.prepare('SELECT p.* FROM people p JOIN registrations r ON r.id = p.reg_id ORDER BY r.received, r.id, p.rowid').all()).results || [];
  const sum = k => reg.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  return {
    ok: true, kept: 'yes', feast: feastName(env), asOf: asOf(Date.now()),
    households: reg.length, people: sum('people'), adults: sum('adults'), children: sum('children'),
    head: REG_HEAD,
    rows: reg.map(r => [r.received, r.id, r.household, r.email, r.phone, r.language, r.people, r.adults, r.children, r.who, r.site, r.arriving, r.leaving, r.nights,
      r.accommodation, r.meals, r.serving, r.notes].map(s)),
    peopleHead: PEOPLE_HEAD,
    peopleRows: ppl.map(p => [p.reg_id, p.household, p.name, p.age, p.baptized, p.site, p.arriving, p.leaving].map(s)),
  };
}

/**
 * Checks the pastor's word (or, for announcements, also the entry code). Returns nothing when it is right, and the refusal to send back when it is not.
 * Wrong words are counted: after MAX_WRONG_TRIES within LOCK_MINUTES every word is refused until the minutes have passed,
 * so the word cannot be found by trying thousands of guesses.
 */
async function guard(env, code, alsoAccept) {
  const db = env.DB, now = Date.now(), span = LOCK_MINUTES * 60000;
  const g = await db.prepare('SELECT since, n FROM guard WHERE id = 1').first();
  if (g && now - g.since <= span && g.n >= MAX_WRONG_TRIES) return { ok: false, error: 'locked' };
  for (const right of [env.PASTOR_WORD, alsoAccept]) if (right && await same(code, right)) return null;
  // one wrong try more; the count starts again once LOCK_MINUTES have passed since it began
  await db.prepare(`INSERT INTO guard (id, since, n) VALUES (1, ?1, 1)
                    ON CONFLICT (id) DO UPDATE SET n = CASE WHEN ?1 - since > ?2 THEN 1 ELSE n + 1 END, since = CASE WHEN ?1 - since > ?2 THEN ?1 ELSE since END`)
    .bind(now, span).run();
  await new Promise(r => setTimeout(r, 800));   // slows down anyone guessing the word
  return { ok: false, error: 'code' };
}

/* ---------- 3. messages to the pastor ---------- */
async function message(env, d, ctx) {
  const name = line(d.name, 80), reply = line(d.reply, 120), body = text(d.message, 3000);
  if (!name || !reply || body.length < 3) return { ok: false, error: 'missing' };
  const now = Date.now();
  if (await bump(env.DB, 'messages', now) > MAX_MESSAGES_PER_DAY) return { ok: false, error: 'busy' };
  await env.DB.prepare('INSERT INTO messages (received, name, reply, message) VALUES (?1, ?2, ?3, ?4)').bind(stamp(now).slice(0, 16), name, reply, body).run();
  if (emailReady(env)) {
    const sending = emailPastor(env, name, reply, body);   // the message is already saved; the email is an extra, so a failure there does not lose it
    if (ctx && ctx.waitUntil) ctx.waitUntil(sending); else await sending;
  }
  return { ok: true };
}

/** The messages, newest first, for the pastor's view. */
async function messages(env, d) {
  const refused = await guard(env, d.code);
  if (refused) return refused;
  return { ok: true, messages: await messageList(env.DB) };
}

/** Removes one message once the pastor has dealt with it. */
async function messageRemove(env, d) {
  const refused = await guard(env, d.code);
  if (refused) return refused;
  const id = Number(d.id);
  if (!Number.isInteger(id) || id < 1) return { ok: false, error: 'id' };
  await env.DB.prepare('DELETE FROM messages WHERE id = ?1').bind(id).run();
  return { ok: true, messages: await messageList(env.DB) };
}

async function messageList(db) {
  const r = (await db.prepare('SELECT id, received, name, reply, message FROM messages ORDER BY id DESC LIMIT 200').all()).results || [];
  return r.map(m => ({ id: m.id, received: m.received, name: m.name || '', reply: m.reply || '', message: m.message || '' }));
}

const sendReady = env => !!(env.EMAIL_FROM && env.EMAIL_ACCOUNT_ID && env.EMAIL_API_TOKEN);   // what any email needs
const emailReady = env => !!(env.PASTOR_EMAIL && sendReady(env));                              // and, for messages, the pastor's address
const regTo = env => env.REG_EMAIL || env.PASTOR_EMAIL || '';                                   // where registrations are emailed
const regReady = env => !!(regTo(env) && sendReady(env));

/** Optional: also sends the message to the pastor's email. */
function emailPastor(env, name, reply, body) {
  return sendEmail(env, env.PASTOR_EMAIL, 'Members site: a message from ' + name,
    'From: ' + name + '\nAnswer at: ' + reply + '\n\n' + body + '\n\nSent from the Contact the pastor page of the members site. It is also kept in the pastor\'s view of the site.', 'the pastor');
}

/** Sends one plain-text email through Cloudflare Email Service. Returns whether it was accepted; a failure is logged and never thrown. replyTo is optional. */
async function sendEmail(env, to, subject, body, what, replyTo) {
  try {
    const r = await fetch('https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(env.EMAIL_ACCOUNT_ID) + '/email/sending/send', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + env.EMAIL_API_TOKEN, 'content-type': 'application/json' },
      body: JSON.stringify(Object.assign({ to, from: env.EMAIL_FROM, subject, text: body }, replyTo ? { reply_to: replyTo } : {})),
    });
    if (r.ok) return true;
    console.error('The email to ' + what + ' was not accepted:', r.status, (await r.text()).slice(0, 300));
  } catch (err) {
    console.error('The email to ' + what + ' could not be sent:', err);
  }
  return false;
}

/* ---------- 4. the speaker for each Sabbath ---------- */
/** Saves, changes or clears the speaker for one Sabbath. Only with the pastor's word. d.date is the Sabbath as 2026-12-26. An empty d.name clears it. */
async function speaker(env, d) {
  const refused = await guard(env, d.code);
  if (refused) return refused;
  const date = String(d.date == null ? '' : d.date).trim(), name = line(d.name, 80);
  if (!isDay(date)) return { ok: false, error: 'date' };
  if (name) {
    await env.DB.prepare(`INSERT INTO speakers (sabbath, speaker, entered) VALUES (?1, ?2, ?3)
                          ON CONFLICT (sabbath) DO UPDATE SET speaker = excluded.speaker, entered = excluded.entered`).bind(date, name, stamp(Date.now()).slice(0, 16)).run();
  } else {
    await env.DB.prepare('DELETE FROM speakers WHERE sabbath = ?1').bind(date).run();
  }
  return { ok: true, speakers: await speakers(env.DB) };
}

/** The speakers from two weeks ago onward, as { '2026-12-26': 'Name' }. Members' pages ask for this to show "Speaker". */
/**
 * How many have registered for this Feast so far, for the Feast page: a tally of numbers only, never names.
 * Counted from 1 November before the Feast's year, so last year's registrations are not included.
 */
async function coming(env) {
  const year = Number((feastName(env).match(/\d{4}/) || [hk(Date.now()).getUTCFullYear()])[0]);
  const r = await env.DB.prepare(`SELECT COALESCE(SUM(CASE WHEN kind = 'people' THEN n END), 0) AS p, COALESCE(SUM(CASE WHEN kind = 'households' THEN n END), 0) AS h
                                  FROM counts WHERE kind IN ('people', 'households') AND day >= ?1`).bind((year - 1) + '-11-01').first();
  return { people: Number(r && r.p) || 0, households: Number(r && r.h) || 0 };
}

/** Adds one household and its people to the tally. */
async function tally(db, now, people) {
  const today = day(now);
  await db.batch([
    db.prepare('INSERT INTO counts (kind, day, n) VALUES (?1, ?2, ?3) ON CONFLICT (kind, day) DO UPDATE SET n = n + ?3').bind('people', today, people),
    db.prepare('INSERT INTO counts (kind, day, n) VALUES (?1, ?2, 1) ON CONFLICT (kind, day) DO UPDATE SET n = n + 1').bind('households', today),
  ]);
}

async function speakers(db) {
  const r = (await db.prepare('SELECT sabbath, speaker FROM speakers WHERE sabbath >= ?1 ORDER BY sabbath').bind(day(Date.now() - KEEP_DAYS * 86400000)).all()).results || [];
  const map = {};
  for (const x of r) if (isDay(x.sabbath) && x.speaker) map[x.sabbath] = x.speaker;
  return map;
}

/* ---------- 5. the announcements for each Sabbath ---------- */
/** Adds or removes one announcement. With the announcements entry code (ANNOUNCE_CODE) or the pastor's word. */
async function announce(env, d, action) {
  const refused = await guard(env, d.code, env.ANNOUNCE_CODE);
  if (refused) return refused;
  const date = String(d.date == null ? '' : d.date).trim(), title = line(d.title, 200).replace(/\s+/g, ' ');
  if (!isDay(date)) return { ok: false, error: 'date' };
  if (!title) return { ok: false, error: 'missing' };
  const k = title.toLowerCase();   // one announcement per Sabbath and title, whatever its capitals
  if (action === 'add') {
    await env.DB.prepare(`INSERT INTO announcements (sabbath, k, title, details, link, entered) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                          ON CONFLICT (sabbath, k) DO UPDATE SET title = excluded.title, details = excluded.details, link = excluded.link, entered = excluded.entered`)
      .bind(date, k, title, text(d.details, 600), line(d.link, 500), stamp(Date.now())).run();
  } else {
    await env.DB.prepare('DELETE FROM announcements WHERE sabbath = ?1 AND k = ?2').bind(date, k).run();
  }
  return { ok: true, announcements: await announcements(env.DB) };
}

/** The announcements from two weeks ago onward, in the order they were entered. Members' pages ask for these with the speakers. */
async function announcements(db) {
  const r = (await db.prepare('SELECT sabbath, title, details, link FROM announcements WHERE sabbath >= ?1 ORDER BY sabbath, entered, rowid')
    .bind(day(Date.now() - KEEP_DAYS * 86400000)).all()).results || [];
  return r.map(a => ({ d: a.sabbath, t: a.title, det: a.details || '', link: a.link || '' }));
}

/* ---------- helpers ---------- */
let made = false;
/** Makes the tables the first time. After that this costs nothing. */
async function ready(db) {
  if (made) return;
  await db.batch(TABLES.map(sql => db.prepare(sql)));
  made = true;
}

/** Counts one more of this kind today (Hong Kong time) and returns the new count. These counts are cleared after a month; the tally of who is coming is not. */
async function bump(db, kind, now) {
  const today = day(now);
  const r = await db.batch([
    db.prepare("DELETE FROM counts WHERE day < ?1 AND kind IN ('registrations', 'messages')").bind(day(now - 31 * 86400000)),
    db.prepare('INSERT INTO counts (kind, day, n) VALUES (?1, ?2, 1) ON CONFLICT (kind, day) DO UPDATE SET n = n + 1 RETURNING n').bind(kind, today),
  ]);
  const row = r[1] && r[1].results && r[1].results[0];
  return row ? Number(row.n) : 1;
}

function json(obj) {
  return new Response(JSON.stringify(obj), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  });
}

const norm = v => String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
/** Whether a typed word is the right one. Capital letters and extra spaces do not matter. The comparison takes the same time whatever was typed. */
async function same(typed, right) {
  const r = norm(right);
  if (!r) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(norm(typed))), crypto.subtle.digest('SHA-256', enc.encode(r))]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/** Free text: control characters removed, trimmed, cut to a sensible length. */
function text(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}
/** One line of text: as text, with line breaks turned into spaces. */
function line(v, max) {
  return text(String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' '), max);
}
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s);

// Times are Hong Kong time, whatever part of the world the request reached Cloudflare in.
const pad = n => String(n).padStart(2, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const hk = ms => new Date(ms + 8 * 3600000);
/** 2027-08-02 20:14:55 */
function stamp(ms) {
  const t = hk(ms);
  return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate()) + ' ' + pad(t.getUTCHours()) + ':' + pad(t.getUTCMinutes()) + ':' + pad(t.getUTCSeconds());
}
/** 2027-08-02 */
const day = ms => stamp(ms).slice(0, 10);
/** 2 Aug 2027, 20:14 */
function asOf(ms) {
  const t = hk(ms);
  return t.getUTCDate() + ' ' + MONTHS[t.getUTCMonth()] + ' ' + t.getUTCFullYear() + ', ' + pad(t.getUTCHours()) + ':' + pad(t.getUTCMinutes());
}
