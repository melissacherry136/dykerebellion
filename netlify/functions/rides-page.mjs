// dykerebellion.com/rides: upcoming and past rides as plain text that search engines can read.
// Rides come from the club's public Google Calendar, which Discord rides already land on.
import { readRides } from '../lib/rides.mjs';
import { RODE_2026 } from '../lib/rode-2026.mjs';
import { nowInZone, showDate } from '../lib/when.mjs';

export const config = { path: '/rides' };

const CALENDAR = 'c_404e18c70ebc9415812e085c05c17fa01ad8685dfaafc5a12904f0964868cd9d%40group.calendar.google.com';
const FEED = `https://calendar.google.com/calendar/ical/${CALENDAR}/public/basic.ics`;
const OPEN = `https://calendar.google.com/calendar/embed?src=${CALENDAR}&amp;ctz=America%2FLos_Angeles`;

const esc = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'June', 'July', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
const month = d => MONTHS[d.slice(5, 7) - 1];
const day = d => String(+d.slice(8));
const clock = t => { const [h, m] = t.split(':'); return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`; };
const span = r => `${month(r.date)} ${day(r.date)}${r.last === r.date ? ''
  : `–${month(r.last) === month(r.date) ? '' : `${month(r.last)} `}${day(r.last)}`}`;

function when(r) {
  if (!r.time) return r.last === r.date ? showDate(r.date) : `${showDate(r.date)} to ${showDate(r.last)}`;
  const nextDay = r.last !== r.date ? ` ${showDate(r.last)}` : '';
  return `${showDate(r.date)}, ${clock(r.time)}${r.endTime ? ` to ${clock(r.endTime)}${nextDay}` : ''}`;
}

const card = r => `
        <li class="ride">
          <p class="date"><span class="m">${month(r.date)}</span><span class="d">${day(r.date)}</span></p>
          <div class="info">
            <h3>${esc(r.name)}</h3>
            <p><time datetime="${r.date}${r.time ? `T${r.time}` : ''}">${when(r)}</time></p>${r.spot ? `
            <p>Meet at <a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(r.spot)}" target="_blank" rel="noopener">${esc(r.spot)}</a></p>` : ''}${r.notes ? `
            <p class="notes">${esc(r.notes)}</p>` : ''}
          </div>
        </li>`;

// Tells search engines these are events. Pacific offset is worked out per date, so summer rides are right too.
function offset(date) {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', timeZoneName: 'longOffset' })
    .formatToParts(new Date(`${date}T20:00:00Z`)).find(p => p.type === 'timeZoneName').value;
  return name.slice(3);
}
const eventData = r => ({ '@type': 'Event', name: r.name,
  startDate: r.time ? `${r.date}T${r.time}${offset(r.date)}` : r.date,
  ...(r.endTime ? { endDate: `${r.last}T${r.endTime}${offset(r.last)}` } : r.last !== r.date && { endDate: r.last }),
  ...(r.spot && { location: { '@type': 'Place', name: r.spot, address: r.spot } }),
  ...(r.notes && { description: r.notes }), url: 'https://dykerebellion.com/rides' });

export function page(rides, today) {
  const upcoming = (rides || []).filter(r => r.last >= today);
  const past = [...RODE_2026, ...(rides || []).filter(r => r.date >= '2027-01-01')].filter(r => r.last < today);
  const season = (upcoming[0]?.date || today).slice(0, 4); // the year of the next ride, so it turns over by itself
  const years = [...new Set(past.map(r => r.date.slice(0, 4)))].sort().reverse();
  const data = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'CollectionPage', '@id': 'https://dykerebellion.com/rides#page', url: 'https://dykerebellion.com/rides',
      name: 'Rides & Events', isPartOf: { '@id': 'https://dykerebellion.com/#website' },
      about: { '@id': 'https://dykerebellion.com/#club' }, inLanguage: 'en-US' },
    ...upcoming.map(eventData)] };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Rides &amp; Events | Dyke Rebellion™ Motorcycle Club · Bay Area, CA</title>
<meta name="description" content="Upcoming motorcycle rides and past events with Dyke Rebellion™, a San Francisco Bay Area motorcycle club for lesbian, queer women and nonbinary riders. Anyone can ride with us.">
<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="https://dykerebellion.com/rides">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Dyke Rebellion™">
<meta property="og:url" content="https://dykerebellion.com/rides">
<meta property="og:title" content="Rides &amp; Events — Dyke Rebellion™">
<meta property="og:description" content="See what's coming up and where we're meeting. Anyone can ride with us. Bay Area, California.">
<meta property="og:image" content="https://dykerebellion.com/og-image.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://dykerebellion.com/og-image.jpg">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png">
<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<meta name="theme-color" content="#0B0A0E">
<link rel="stylesheet" href="https://use.typekit.net/kbi4kby.css">
<style>
@import url('https://fonts.googleapis.com/css2?family=Bungee&family=Oswald:wght@400;500;600;700&family=Inter:wght@400;500&display=swap');
:root{
  --ink:#0B0A0E; --ink-2:#16121E;
  --purple:#49266D; --purple-lt:#8B5CC4;
  --bone:#F4F1F7; --bone-dim:#A99FB6;
  --red:#D70F15; --line:rgba(244,241,247,.13);
}
*{box-sizing:border-box;margin:0;padding:0}
body{
  background:var(--ink); color:var(--bone);
  font-family:'Inter',system-ui,sans-serif;
  min-height:100vh; display:flex; flex-direction:column;
  align-items:center; text-align:center;
  padding:48px 24px; overflow-x:hidden; position:relative;
}
body::before{
  content:""; position:fixed; inset:0; pointer-events:none; z-index:0;
  background:
    radial-gradient(120% 90% at 50% -10%, rgba(73,38,109,.55), transparent 60%),
    radial-gradient(80% 60% at 80% 110%, rgba(139,92,196,.18), transparent 55%),
    repeating-linear-gradient(0deg, rgba(0,0,0,.18) 0 2px, transparent 2px 4px);
  mix-blend-mode:screen; opacity:.5;
}
.stage{position:relative; z-index:2; max-width:600px; width:100%; margin:auto 0; animation:rise .9s ease both}
@keyframes rise{from{opacity:0;transform:translateY(26px)}to{opacity:1;transform:none}}
.patch{width:min(34vw,140px); margin:0 auto 22px; filter:drop-shadow(0 0 30px rgba(11,10,14,.9))}
.eyebrow{
  font-family:'Oswald',sans-serif; text-transform:uppercase;
  letter-spacing:.4em; font-size:.72rem; font-weight:600;
  color:var(--purple-lt); margin-bottom:14px;
}
h1,h2,h3{font-family:bronson-gothic-jf,'Oswald',sans-serif; text-transform:uppercase; font-weight:400}
h1{line-height:.96; letter-spacing:.01em; font-size:clamp(2.2rem,7vw,3.6rem)}
h2{font-size:clamp(1.5rem,5vw,2rem); letter-spacing:.02em}
.hl{color:var(--purple-lt)}
.tagline{font-family:'Bungee',sans-serif; text-transform:uppercase; font-size:clamp(1rem,4.6vw,1.5rem); line-height:1.2; letter-spacing:.02em; margin-top:18px}
.year{font-family:bronson-gothic-jf,'Oswald',sans-serif; font-size:clamp(2.6rem,10vw,4rem); line-height:1; color:var(--purple-lt); margin-top:16px}
.btn{
  display:inline-block; margin-top:28px;
  font-family:'Oswald',sans-serif; text-transform:uppercase; font-weight:600;
  letter-spacing:.16em; font-size:.92rem; color:#fff; text-decoration:none;
  padding:14px 30px; border:1.5px solid transparent; border-radius:2px;
  background:linear-gradient(92deg,var(--purple),var(--red));
  transition:filter .2s,transform .15s;
}
.btn:hover{transform:translateY(-2px); filter:brightness(1.08)}
section{margin-top:56px}
ul{list-style:none; text-align:left}
.rides{margin-top:20px}
.ride{display:flex; gap:20px; padding:22px 20px; margin-top:14px; border:1.5px solid var(--line); border-radius:10px; background:var(--ink-2)}
.ride .date{flex:0 0 70px; padding-right:16px; border-right:2px solid var(--red); text-align:center; font-family:'Oswald',sans-serif; text-transform:uppercase}
.ride .m,.ride .d{display:block}
.ride .m{font-weight:600; letter-spacing:.14em; font-size:.86rem; color:var(--bone-dim)}
.ride .d{font-weight:700; font-size:1.9rem; line-height:1.2}
.ride .info{min-width:0; overflow-wrap:anywhere}
.ride h3{font-size:1.25rem; letter-spacing:.03em; line-height:1.15}
.ride .info p{margin-top:8px; color:var(--bone-dim); line-height:1.55; font-size:.96rem}
.ride .info time{color:var(--bone)}
.ride .notes{white-space:pre-line}
.none{margin:20px auto 0; max-width:42ch; color:var(--bone-dim); line-height:1.6}
.info a,.none a{color:var(--bone)}
.been{max-width:480px; margin:20px auto 0}
.been li{display:flex; gap:18px; align-items:center; padding:12px 4px; border-top:1px solid var(--line)}
.been li:last-child{border-bottom:1px solid var(--line)}
.been time{flex:0 0 112px; font-family:'Oswald',sans-serif; font-weight:600; letter-spacing:.06em; border-right:2px solid var(--red)}
.been span{line-height:1.4; min-width:0; overflow-wrap:anywhere}
a:focus-visible{outline:3px solid var(--purple-lt); outline-offset:2px}
.back{display:inline-block; margin-top:36px; font-family:'Oswald',sans-serif; text-transform:uppercase; letter-spacing:.16em; font-size:.78rem; color:var(--purple-lt); text-decoration:none}
.back:hover{color:#fff}
footer{position:relative; z-index:2; margin-top:auto; padding-top:48px;
  font-family:'Oswald',sans-serif; text-transform:uppercase; letter-spacing:.2em;
  font-size:.66rem; color:var(--bone-dim)}
@media (prefers-reduced-motion:reduce){ .stage{animation:none} }
</style>
</head>
<body>

  <main class="stage">
    <a href="/"><img class="patch" src="/logo.png" width="1300" height="1126" style="height:auto" alt="Dyke Rebellion™ patch — purple triangle with a flaming spoked motorcycle wheel"></a>
    <p class="eyebrow">Dyke Rebellion™</p>
    <h1>Rides &amp; <span class="hl">Events</span></h1>
    <p class="tagline">Always Riding Never Hiding</p>
    <p class="year">${season}</p>

    <section id="upcoming">
      <h2>Coming <span class="hl">Up</span></h2>${upcoming.length ? `
      <ul class="rides">${upcoming.map(card).join('')}
      </ul>` : `
      <p class="none">${rides ? 'No rides are posted right now. Check back soon, or ask in <a href="https://www.facebook.com/groups/1301056918646880/" target="_blank" rel="noopener">our Facebook group</a>.'
    : `We can't load the upcoming rides right now. You can see them on <a href="${OPEN}" target="_blank" rel="noopener">our Google Calendar</a>.`}</p>`}
      <a class="btn" href="/join.html">Join the Rebellion</a>
    </section>
${years.map(y => `
    <section id="rode-${y}">
      <h2>Past Events <span class="hl">${y}</span></h2>
      <ul class="been">${past.filter(r => r.date.startsWith(y)).map(r => `
        <li><time datetime="${r.date}">${span(r)}</time><span>${esc(r.name)}</span></li>`).join('')}
      </ul>
    </section>`).join('\n')}
    <a class="back" href="/">↑ Back to home</a>
  </main>

  <footer>© ${today.slice(0, 4)} Dyke Rebellion™</footer>
</body>
</html>`;
}

export default async () => {
  const today = nowInZone().date;
  let rides = null;
  for (let tries = 0; !rides && tries < 2; tries++) {
    try {
      const res = await fetch(FEED, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) throw new Error(`calendar answered ${res.status}`);
      rides = readRides(await res.text(), today);
    } catch (e) { console.error('ride feed failed', e.message); }
  }
  return new Response(page(rides, today), { headers: {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'public, max-age=0, must-revalidate',
    // A new or removed ride shows up within minutes. A page made while the calendar was down is never kept.
    'netlify-cdn-cache-control': rides ? 'public, durable, max-age=300, stale-while-revalidate=600' : 'no-store',
  } });
};
