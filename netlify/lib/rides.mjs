// Reads the club calendar's public feed and lists its rides. Dates and times are Bay Area wall-clock time.
import ICAL from './ical.min.js';
import { addDays, nowInZone } from './when.mjs';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', apos: "'" };
// Calendar notes can hold HTML. Keep the words and line breaks, drop the markup.
const plain = s => (s || '').replace(/<br\s*\/?>|<\/(?:p|div|li)>/gi, '\n').replace(/<\/?[a-z][^>]*>/gi, '')
  .replace(/&(?:#(\d{1,6})|(amp|lt|gt|quot|nbsp|apos));/g, (_, n, e) => (n ? String.fromCodePoint(+n) : ENTITIES[e]))
  .replace(/\n{3,}/g, '\n\n').trim();

function ride(item, start, end) {
  const base = { name: plain(item.summary) || 'Club ride', spot: plain(item.location), notes: plain(item.description) };
  if (start.isDate) {
    const date = start.toString();
    const last = end ? addDays(end.toString(), -1) : date; // all-day events end the morning after
    return { ...base, date, last: last < date ? date : last };
  }
  const a = nowInZone(start.toJSDate()), b = nowInZone((end || start).toJSDate());
  // The same start and end means whoever posted it gave no length, so none is shown.
  const timed = end && end.compare(start) > 0;
  return { ...base, date: a.date, time: a.time, last: timed ? b.date : a.date, ...(timed && { endTime: b.time }) };
}

export function readRides(ics, today) {
  const cal = new ICAL.Component(ICAL.parse(ics));
  for (const z of cal.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(z);
  const until = addDays(today, 366), all = [];
  const live = item => item.component.getFirstPropertyValue('status') !== 'CANCELLED';
  // Changed copies of a repeating ride are picked up through the ride they belong to.
  const events = cal.getAllSubcomponents('vevent').map(c => new ICAL.Event(c)).filter(e => !e.isRecurrenceException());
  const changed = cal.getAllSubcomponents('vevent').filter(c => c.hasProperty('recurrence-id'));
  for (const e of events) {
    if (!live(e)) continue;
    if (!e.isRecurring()) { all.push(ride(e, e.startDate, e.endDate)); continue; }
    for (const c of changed) if (c.getFirstPropertyValue('uid') === e.uid) e.relateException(c);
    const dates = e.iterator();
    let ahead = 0;
    for (let n = 0, next; n < 2000 && ahead < 4 && (next = dates.next()); n++) { // only the next four of a repeating ride
      const o = e.getOccurrenceDetails(next);
      if (!live(o.item)) continue;
      const r = ride(o.item, o.startDate, o.endDate);
      if (r.date > until) break;
      all.push(r);
      if (r.last >= today) ahead++;
    }
  }
  const order = r => `${r.date} ${r.time || ''}`;
  return all.sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
}
