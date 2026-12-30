// Turns what a member types ("Jan 10", "9:30am") into calendar dates and times.
// Everything is Bay Area wall-clock time; no Date math depends on the server's zone.
export const ZONE = 'America/Los_Angeles';
const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const DAYS = ['sun','mon','tue','wed','thu','fri','sat'];
const DAY_RE = /\b(sun|mon|tue|tues|wed|weds|thu|thur|thurs|fri|sat)(?:day|nesday|sday|rsday|urday)?\b/;
const pad = n => String(n).padStart(2, '0');
const iso = d => d.toISOString().slice(0, 10);
const utc = s => new Date(s + 'T00:00:00Z');
export const addDays = (s, n) => iso(new Date(utc(s).getTime() + n * 864e5));

export function nowInZone(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: ZONE, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(now).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

function make(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) throw new Error("That date doesn't exist. Try something like Jan 10.");
  return iso(t);
}

export function parseDate(text, today) {
  const s = text.toLowerCase().replace(/[.,]/g, ' ').replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/\s+/g, ' ').trim();
  if (s === 'today' || s === 'tonight') return today;
  if (s === 'tomorrow') return addDays(today, 1);
  const dayWord = s.match(DAY_RE);
  const weekday = dayWord ? DAYS.indexOf(dayWord[1].slice(0, 3)) : -1;
  const rest = (dayWord ? s.replace(dayWord[0], ' ') : s).replace(/\s+/g, ' ').trim();
  if (weekday >= 0 && (rest === '' || rest === 'this')) {
    return addDays(today, (weekday - utc(today).getUTCDay() + 7) % 7);
  }
  let y, m, d, r;
  const mon = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
  if ((r = rest.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [y, m, d] = [+r[1], +r[2], +r[3]];
  else if ((r = rest.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?$/))) [m, d, y] = [+r[1], +r[2], r[3] && +r[3]];
  else if ((r = rest.match(new RegExp(`^${mon} (\\d{1,2})(?: (\\d{4}))?$`)))) [m, d, y] = [MONTHS.indexOf(r[1]) + 1, +r[2], r[3] && +r[3]];
  else if ((r = rest.match(new RegExp(`^(\\d{1,2}) ${mon}(?: (\\d{4}))?$`)))) [d, m, y] = [+r[1], MONTHS.indexOf(r[2]) + 1, r[3] && +r[3]];
  else throw new Error("I couldn't read that date. Try something like Jan 10 or 1/10.");
  if (y && y < 100) y += 2000;
  let out;
  if (y) out = make(y, m, d);
  else {
    const year = +today.slice(0, 4);
    out = m === 2 && d === 29 && new Date(Date.UTC(year, 1, 29)).getUTCMonth() !== 1 ? make(year + 1, m, d) : make(year, m, d);
    if (out < today) out = make(year + 1, m, d);
    // "12/28" typed on 12/30 is a slip, not a ride a year away.
    if (utc(out) - utc(today) > 330 * 864e5) throw new Error('That date has already passed. Add the year if you mean next year.');
  }
  if (out < today) throw new Error('That date has already passed.');
  if (utc(out) - utc(today) > 731 * 864e5) throw new Error('That date is more than two years away. Please check the year.');
  if (weekday >= 0 && utc(out).getUTCDay() !== weekday) {
    throw new Error(`${showDate(out)} isn't the weekday you typed. Please check the date.`);
  }
  return out;
}

function clock(h, m, ap) {
  h = +h; m = +(m || 0);
  if (m > 59 || h > 23 || (ap && (h < 1 || h > 12))) return null;
  if (ap) h = (h % 12) + (ap === 'p' ? 12 : 0);
  return h * 60 + m;
}

// Returns {allDay:true}, {start} or {start, end} in minutes from midnight (end may pass 1440).
// No end means the poster gave no length, and none is shown anywhere.
export function parseTime(text) {
  const s = text.toLowerCase().replace(/\bnoon\b/g, '12pm').replace(/\bmidnight\b/g, '12am')
    .replace(/([ap])\.?\s?m\b\.?/g, '$1').replace(/\s*(?:-|–|—|\bto\b|\buntil\b|\btill?\b)\s*/g, '-').replace(/\s+/g, '').trim();
  if (/^all-?day$/.test(s)) return { allDay: true };
  const long = s.match(/^(.+?),?(?:for|,)(?:about)?(\d{1,2}(?:\.\d+)?)(?:hours?|hrs?|h)$/); // "9:30am for 3 hours"
  if (long) {
    const { start, end } = parseTime(long[1]);
    const length = Math.round(long[2] * 60);
    if (start === undefined || end !== undefined || length < 1) throw new Error("I couldn't read that time. Try 9:30am for 3 hours.");
    if (length > 960) throw new Error('That ride is over 16 hours long. Please check the times, or use all day.');
    return { start, end: start + length };
  }
  const bad = new Error("I couldn't read that time. Try 9:30am, 10am-2pm, or all day.");
  const r = s.match(/^(\d{1,2})(?::(\d{2}))?([ap])?(?:-(\d{1,2})(?::(\d{2}))?([ap])?)?$/);
  if (!r) throw bad;
  const [, h1, m1, a1, h2, m2, a2] = r;
  const h24 = h => +h > 12 || h === '00';
  if (!a1 && !a2 && !h24(h1)) throw new Error('Please add am or pm to the time, like 9:30am.');
  let start = clock(h1, m1, a1 || (h2 && !h24(h1) ? a2 : undefined));
  if (start === null) throw bad;
  if (!h2) return { start };
  let end = clock(h2, m2, a2 || (h24(h2) ? undefined : a1));
  if (end === null) throw bad;
  if (!a1 && a2 && start >= end && !h24(h1)) start = clock(h1, m1, a2 === 'p' ? 'a' : 'p'); // 9-1pm is 9am-1pm
  if (!a2 && end <= start && end + 720 > start && end < 720) end += 720;                    // 10am-2 is 10am-2pm
  if (end <= start) end += 1440;
  if (end - start > 960) throw new Error('That ride is over 16 hours long. Please check the times, or use all day.');
  return { start, end };
}

const hhmm = min => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
export function parseWhen(dateText, timeText, now = nowInZone()) {
  const date = parseDate(dateText, now.date);
  const t = parseTime(timeText);
  if (t.allDay) return { allDay: true, date };
  if (date === now.date && hhmm(t.start) <= now.time) throw new Error('That time has already passed today.');
  if (t.end === undefined) return { allDay: false, date, start: `${date} ${hhmm(t.start)}` };
  return { allDay: false, date, start: `${date} ${hhmm(t.start)}`, end: `${addDays(date, Math.floor(t.end / 1440))} ${hhmm(t.end)}` };
}

export const showDate = d => new Intl.DateTimeFormat('en-US',
  { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(utc(d));
const show12 = s => { const [h, m] = s.slice(11).split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`; };
export const showWhen = w => w.allDay ? `${showDate(w.date)}, all day` : `${showDate(w.date)}, ${show12(w.start)}${w.end ? ` to ${show12(w.end)}` : ''}`;
