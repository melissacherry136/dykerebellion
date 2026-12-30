import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseDate, parseTime, parseWhen, showWhen } from '../netlify/lib/when.mjs';

const T = '2026-12-30'; // a Wednesday
test('dates', () => {
  for (const [s, want] of [['1/10', '2027-01-10'], ['Sun Jan 10', '2027-01-10'], ['Sunday, January 10th', '2027-01-10'], ['10 jan 2027', '2027-01-10'],
    ['1/10/27', '2027-01-10'], ['2027-01-10', '2027-01-10'], ['Saturday', '2027-01-02'], ['Wednesday', T], ['Tues', '2027-01-05'], ['thursday', '2026-12-31'],
    ['tomorrow', '2026-12-31'], ['today', T], ['Feb 29 2028', '2028-02-29'], ['Mon March 1', '2027-03-01']]) assert.equal(parseDate(s, T), want, s);
  for (const s of ['12/28', '2/30', 'Sat Jan 10', 'whenever', '1/10/2020', '1/10/2099', 'next saturday']) assert.throws(() => parseDate(s, T), Error, s);
});
test('times', () => {
  const h = x => x * 60;
  for (const [s, a, b] of [['9:30am for 3 hours', 570, 750], ['9 AM, 2.5 hrs', 540, 690], ['noon for 1 hour', 720, 780], ['10pm for about 3h', h(22), h(25)], ['10am-2pm', 600, h(14)], ['10am - 2', 600, h(14)], ['9-1pm', 540, h(13)],
    ['1-3pm', h(13), h(15)], ['9-11:30am', 540, 690], ['10am to 2pm', 600, h(14)], ['11-12pm', 660, 720], ['10pm-1am', h(22), h(25)]])
    assert.deepEqual(parseTime(s), { start: a, end: b }, s);
  for (const [s, start] of [['9:30am', 570], ['9 AM', 540], ['9 a.m.', 540], ['noon', 720], ['14:00', h(14)]]) assert.deepEqual(parseTime(s), { start }, s);
  assert.deepEqual(parseTime('All day'), { allDay: true });
  for (const s of ['9', '9:30', 'morning', '25:00', '13pm', '9:75am', '9am for 20 hours', '9am-1pm for 3 hours', 'all day for 3 hours', '9am for 0 hours']) assert.throws(() => parseTime(s), Error, s);
});
test('when', () => {
  const now = { date: T, time: '10:50' };
  assert.deepEqual(parseWhen('today', '10pm-1am', now), { allDay: false, date: T, start: `${T} 22:00`, end: '2026-12-31 01:00' });
  assert.throws(() => parseWhen('today', '9am', now), /passed/);
  assert.equal(showWhen(parseWhen('1/10', '9:30am', now)), 'Sunday, January 10, 2027, 9:30 AM');
  assert.equal(showWhen(parseWhen('1/10', '9:30am-noon', now)), 'Sunday, January 10, 2027, 9:30 AM to 12:00 PM');
});

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
Object.assign(process.env, { DISCORD_PUBLIC_KEY: publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex'),
  DISCORD_GUILD_ID: 'G', DISCORD_BOT_TOKEN: 'tok', RIDES_SCRIPT_URL: 'https://script.test/exec' });
const { default: handler } = await import('../netlify/functions/discord-rides.mjs');

async function send(i, { calendar = { ok: true, id: 'ev1@google.com' }, tamper } = {}) {
  const calls = [], jobs = [];
  globalThis.fetch = async (url, o) => { calls.push({ url: String(url), method: o.method, body: JSON.parse(o.body) });
    return String(url).startsWith('https://script.test') ? Response.json(calendar) : Response.json({}); };
  const body = JSON.stringify({ application_id: 'APP', token: 'TK', guild_id: 'G', member: { user: { id: 'U1' }, roles: [], permissions: '0' }, ...i });
  const ts = String(Math.floor(Date.now() / 1000));
  const res = await handler(new Request('https://x/api/discord-rides', { method: 'POST', body: tamper ? body + ' ' : body,
    headers: { 'x-signature-ed25519': sign(null, Buffer.from(ts + body), privateKey).toString('hex'), 'x-signature-timestamp': ts } }), { waitUntil: p => jobs.push(p) });
  await Promise.all(jobs);
  return { status: res.status, out: res.status === 200 ? await res.json() : null, calls };
}
const submit = v => ({ type: 5, data: { custom_id: 'ride', components: Object.entries(v).map(([custom_id, value]) => ({ type: 18, component: { type: 4, custom_id, value } })) } });
const good = { name: 'Coast Run', date: 'tomorrow', time: '9:30am', spot: 'Peets', notes: '' };

test('rejects tampered requests', async () => assert.equal((await send({ type: 1 }, { tamper: true })).status, 401));
test('ping answers and registers commands', async () => {
  const r = await send({ type: 1 });
  assert.deepEqual(r.out, { type: 1 });
  assert.match(r.calls[0].url, /applications\/APP\/guilds\/G\/commands$/);
});
test('refuses other servers', async () => assert.match((await send({ type: 2, guild_id: 'X', data: { name: 'ride' } })).out.data.content, /own Discord/));
test('/ride opens a form within Discord limits', async () => {
  const d = (await send({ type: 2, data: { name: 'ride' } })).out;
  assert.equal(d.type, 9); assert.equal(d.data.components.length, 5);
  for (const c of d.data.components) assert.ok(c.label.length <= 45 && (c.description || '').length <= 100 && c.component.placeholder.length <= 100);
});
test('adds a ride and posts it', async () => {
  const r = await send(submit(good));
  assert.equal(r.out.type, 5);
  assert.equal(r.calls[0].body.action, 'add'); assert.match(r.calls[0].body.start, /09:30$/);
  assert.equal(r.calls[1].method, 'PATCH');
  assert.equal(r.calls[1].body.components[0].components[1].custom_id, 'rm:U1:ev1@google.com');
});
test('calendar failure is reported, not hidden', async () => {
  const r = await send(submit(good), { calendar: { ok: false, error: 'x' } });
  assert.match(r.calls[1].body.content, /couldn't confirm/);
});
test('bad date offers Fix it with the text kept', async () => {
  const r = await send(submit({ ...good, date: 'someday' }));
  assert.equal(r.calls.length, 0); assert.equal(r.out.data.flags, 64);
  const f = await send({ type: 3, data: { custom_id: 'fix' }, message: { embeds: r.out.data.embeds } });
  assert.equal(f.out.type, 9);
  assert.equal(f.out.data.components[0].component.value, 'Coast Run');
  assert.equal(f.out.data.components[1].component.value, 'someday');
});
test('only the poster or an admin can remove', async () => {
  const rm = who => ({ type: 3, data: { custom_id: 'rm:U1:ev1@google.com' }, message: { embeds: [{ title: 'Coast Run' }] }, member: who });
  assert.equal((await send(rm({ user: { id: 'U2' }, roles: [], permissions: '0' }))).calls.length, 0);
  for (const m of [{ user: { id: 'U1' }, roles: [], permissions: '0' }, { user: { id: 'U3' }, roles: [], permissions: '8' }]) {
    const r = await send(rm(m)); assert.equal(r.out.type, 6); const { proof, ...sent } = r.calls[0].body; assert.ok(proof.signature); assert.deepEqual(sent, { action: 'remove', id: 'ev1@google.com' });
  }
});
test('role limit', async () => {
  process.env.DISCORD_RIDES_ROLE_ID = 'R';
  assert.match((await send(submit(good))).out.data.content, /role/);
  assert.equal((await send({ type: 2, data: { name: 'ride' }, member: { user: { id: 'U' }, roles: ['R'], permissions: '0' } })).out.type, 9);
  delete process.env.DISCORD_RIDES_ROLE_ID;
});

test('calendar script accepts only fresh requests Discord signed for the club server', () => {
  const src = readFileSync(new URL('../netlify/google/rides-calendar.gs', import.meta.url), 'utf8')
    .replace(/DISCORD_PUBLIC_KEY = '[^']+'/, `DISCORD_PUBLIC_KEY = '${process.env.DISCORD_PUBLIC_KEY}'`);
  const signedBytes = b => [...new Int8Array(b)];
  const Utilities = { DigestAlgorithm: { SHA_512: 1 }, newBlob: t => ({ getBytes: () => signedBytes(Buffer.from(t)) }),
    computeDigest: (_, b) => signedBytes(createHash('sha512').update(Buffer.from(b)).digest()), parseDate: s => s };
  const added = [];
  const CalendarApp = { getCalendarById: () => ({ createEvent: (...a) => { added.push(a); return { setTag() {}, getId: () => 'id1' }; } }) };
  const ContentService = { MimeType: {}, createTextOutput: t => ({ setMimeType: () => JSON.parse(t) }) };
  const doPost = new Function('Utilities', 'CalendarApp', 'ContentService', src + '; return doPost;')(Utilities, CalendarApp, ContentService);
  const post = (over = {}, guild = '1467206937702830176', age = 0) => {
    const body = JSON.stringify({ guild_id: guild, note: 'café ™ 🏍' }), timestamp = String(Math.floor(Date.now() / 1000) - age);
    const proof = { body, timestamp, signature: sign(null, Buffer.from(timestamp + body), privateKey).toString('hex'), ...over };
    return doPost({ postData: { contents: JSON.stringify({ action: 'add', name: 'n', spot: 's', start: 'a', end: 'b', proof }) } });
  };
  for (let n = 0; n < 20; n++) assert.deepEqual(post(), { ok: true, id: 'id1' });
  assert.equal(added.length, 20);
  const flip = sign(null, Buffer.from('other'), privateKey).toString('hex');
  for (const bad of [post({ signature: flip }), post({ signature: '0'.repeat(128) }), post({ body: '{"guild_id":"1467206937702830176"}' }), post({}, 'X'), post({}, undefined, 900),
    doPost({ postData: { contents: '{"action":"add"}' } })]) assert.equal(bad.ok, false);
  assert.equal(added.length, 20);
});
