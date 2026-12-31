import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readRides } from '../netlify/lib/rides.mjs';
import { RODE_2026 } from '../netlify/lib/rode-2026.mjs';
import handler, { page } from '../netlify/functions/rides-page.mjs';

const TZ = `BEGIN:VTIMEZONE\r\nTZID:America/Los_Angeles\r\nBEGIN:DAYLIGHT\r\nTZOFFSETFROM:-0800\r\nTZOFFSETTO:-0700\r\nTZNAME:PDT\r\nDTSTART:19700308T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU\r\nEND:DAYLIGHT\r\nBEGIN:STANDARD\r\nTZOFFSETFROM:-0700\r\nTZOFFSETTO:-0800\r\nTZNAME:PST\r\nDTSTART:19701101T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU\r\nEND:STANDARD\r\nEND:VTIMEZONE`;
const feed = (...events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Google Inc//Google Calendar 70.9054//EN', TZ,
  ...events.map((e, i) => `BEGIN:VEVENT\r\n${/UID:/.test(e) ? '' : `UID:${i}@google.com\r\n`}DTSTAMP:20261231T000000Z\r\n${e.join('\r\n')}\r\nEND:VEVENT`), 'END:VCALENDAR', ''].join('\r\n');
const PORT_COSTA = ['DTSTART:20270101T190000Z', 'DTEND:20270101T190000Z', 'SUMMARY:Dames Do Port Costa',
  'LOCATION:Cole Coffee in Oakland - 306 63rd St\\, Oakland\\, CA 94618', 'DESCRIPTION:Get to Cole Coffee early for a hot cup and then ride to Port Costa ',
  ' for lunch at the Warehouse. KSU at 11am sharp'];
const read = (today, ...e) => readRides(feed(...e), today);

test('a Discord ride with no length', () => {
  const [r] = read('2026-12-31', PORT_COSTA);
  assert.deepEqual(r, { name: 'Dames Do Port Costa', spot: 'Cole Coffee in Oakland - 306 63rd St, Oakland, CA 94618',
    notes: 'Get to Cole Coffee early for a hot cup and then ride to Port Costa for lunch at the Warehouse. KSU at 11am sharp',
    date: '2027-01-01', time: '11:00', last: '2027-01-01' });
  const html = page([r], '2026-12-31');
  assert.match(html, /Friday, January 1, 2027, 11:00 AM</);
  assert.match(html, /"startDate":"2027-01-01T11:00-08:00"/);
  assert.doesNotMatch(html, /endDate/);
});
test('all-day, multi-day, summer and overnight', () => {
  const [a, b, c, d] = read('2027-01-01', ['DTSTART;VALUE=DATE:20270605', 'DTEND;VALUE=DATE:20270606', 'SUMMARY:One Day'],
    ['DTSTART;VALUE=DATE:20270829', 'DTEND;VALUE=DATE:20270902', 'SUMMARY:Long One'],
    ['DTSTART:20270904T160000Z', 'DTEND:20270904T190000Z', 'SUMMARY:Morning'], ['DTSTART:20270905T050000Z', 'DTEND:20270905T080000Z', 'SUMMARY:Night']);
  assert.deepEqual([a.date, a.last, a.time], ['2027-06-05', '2027-06-05', undefined]);
  assert.deepEqual([b.date, b.last], ['2027-08-29', '2027-09-01']);
  assert.deepEqual([c.time, c.endTime], ['09:00', '12:00']);
  assert.deepEqual([d.date, d.time, d.last, d.endTime], ['2027-09-04', '22:00', '2027-09-05', '01:00']);
  assert.match(page([c], '2027-01-01'), /9:00 AM to 12:00 PM/);
  assert.match(page([c], '2027-01-01'), /09:00-07:00/);
  assert.match(page([b], '2027-10-01'), /Aug 29–Sept 1</);
});
test('a ride stays up on its day, then moves to its year', () => {
  const rides = read('2027-01-01', PORT_COSTA);
  assert.match(page(rides, '2027-01-01'), /id="upcoming"[\s\S]*Dames Do Port Costa[\s\S]*id="rode-2026"/);
  const after = page(rides, '2027-01-02');
  assert.match(after, /No rides are posted[\s\S]*id="rode-2027"[\s\S]*Dames Do Port Costa[\s\S]*id="rode-2026"/);
  assert.doesNotMatch(after, /306 63rd/); // past rides don't keep the address
});
test('repeating rides: next four, with skipped, moved and cancelled dates', () => {
  const rides = read('2027-03-10', ['UID:w@google.com', 'DTSTART;TZID=America/Los_Angeles:20270307T100000', 'DTEND;TZID=America/Los_Angeles:20270307T110000',
    'RRULE:FREQ=WEEKLY', 'EXDATE;TZID=America/Los_Angeles:20270321T100000', 'SUMMARY:Sunday Ride'],
  ['UID:w@google.com', 'RECURRENCE-ID;TZID=America/Los_Angeles:20270328T100000', 'DTSTART;TZID=America/Los_Angeles:20270328T130000', 'DTEND;TZID=America/Los_Angeles:20270328T140000', 'SUMMARY:Later Sunday Ride'],
  ['UID:w@google.com', 'RECURRENCE-ID;TZID=America/Los_Angeles:20270404T100000', 'DTSTART;TZID=America/Los_Angeles:20270404T100000', 'STATUS:CANCELLED', 'SUMMARY:Sunday Ride']);
  assert.deepEqual(rides.map(r => `${r.date} ${r.time} ${r.name}`), ['2027-03-07 10:00 Sunday Ride', '2027-03-14 10:00 Sunday Ride',
    '2027-03-28 13:00 Later Sunday Ride', '2027-04-11 10:00 Sunday Ride', '2027-04-18 10:00 Sunday Ride']);
});
test('typed text cannot become page code', () => {
  const [r] = read('2027-01-01', ['DTSTART;VALUE=DATE:20270605', 'SUMMARY:</script><script>alert(1)</script>"', 'LOCATION:"><img src=x onerror=alert(1)>',
    'DESCRIPTION:&lt\\;b&gt\\; <a href="javascript:x">go</a><br>line two']);
  assert.equal(r.notes, '<b> go\nline two');
  const html = page([r], '2027-01-01');
  assert.doesNotMatch(html, /<script>alert|<img src=x|javascript:|<b>/);
  assert.equal(html.match(/<\/script>/g).length, 1);
});
test('calendar down: page still works and is not kept', async () => {
  const real = globalThis.fetch, log = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => new Response('no', { status: 500 });
    const res = await handler();
    assert.equal(res.headers.get('netlify-cdn-cache-control'), 'no-store');
    assert.match(await res.text(), /can't load the upcoming rides/);
    globalThis.fetch = async () => new Response(feed(PORT_COSTA));
    assert.match((await handler()).headers.get('netlify-cdn-cache-control'), /max-age=300/);
  } finally { globalThis.fetch = real; console.error = log; }
});
test('2026 list matches the Join page', () => {
  const join = [...readFileSync(new URL('../join.html', import.meta.url), 'utf8').matchAll(/<li><time datetime="([\d-]+)">[^<]*<\/time><span>([^<]+)</g)].map(m => [m[1], m[2]]);
  assert.deepEqual(RODE_2026.map(r => [r.date, r.name]), join);
});
test('the year under the title follows the next ride', () => {
  const year = (rides, today) => page(rides, today).match(/class="year">(\d+)</)[1];
  const [r] = read('2026-12-31', PORT_COSTA);
  assert.equal(year([r], '2026-12-31'), '2027');
  assert.equal(year([], '2027-06-01'), '2027');
});
