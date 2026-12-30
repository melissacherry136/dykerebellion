// Google Apps Script, run from the dyke@dykerebellion.com account (script.google.com).
// It adds and removes rides on the club calendar when the website passes one along from Discord.
// Every request carries Discord's own signature, which is checked here too, so there is no password to keep.
// Setup: paste, Save, Deploy > New deployment > Web app, Execute as: Me, Who has access: Anyone.
const CALENDAR_ID = 'c_404e18c70ebc9415812e085c05c17fa01ad8685dfaafc5a12904f0964868cd9d@group.calendar.google.com';
const ZONE = 'America/Los_Angeles';

const DISCORD_PUBLIC_KEY = '49168a04381537c20ff70fde914c44c26d614a7c24b2990a55121df3a80c9233'; // public, safe to share
const DISCORD_GUILD_ID = '1467206937702830176';

function doPost(e) {
  let out;
  try {
    const r = JSON.parse(e.postData.contents);
    if (!fromDiscord_(r.proof)) throw new Error('not signed by Discord');
    const cal = CalendarApp.getCalendarById(CALENDAR_ID);
    if (r.action === 'add') {
      const opts = { location: r.spot, description: plain_(r.notes || '') };
      const at = s => Utilities.parseDate(s, ZONE, 'yyyy-MM-dd HH:mm');
      const ev = r.allDay ? cal.createAllDayEvent(r.name, at(r.date + ' 12:00'), opts)
        : cal.createEvent(r.name, at(r.start), at(r.end || r.start), opts);
      ev.setTag('from', 'discord');
      out = { ok: true, id: ev.getId() };
    } else if (r.action === 'remove') {
      const ev = cal.getEventById(r.id);
      if (ev && ev.getTag('from') !== 'discord') throw new Error('not a Discord ride');
      if (ev) ev.deleteEvent();
      out = { ok: true };
    } else throw new Error('unknown action');
  } catch (err) {
    out = { ok: false, error: String(err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// Calendar descriptions render HTML, so typed text is shown exactly as typed.
function plain_(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

function fromDiscord_(proof) {
  if (!proof || !/^\d+$/.test(proof.timestamp) || Math.abs(Date.now() / 1000 - Number(proof.timestamp)) > 300) return false;
  if (!ed25519Verify_(proof.signature, proof.timestamp + proof.body, DISCORD_PUBLIC_KEY)) return false;
  return JSON.parse(proof.body).guild_id === DISCORD_GUILD_ID;
}

// Ed25519 signature check (RFC 8032). Apps Script has none built in.
function ed25519Verify_(sigHex, text, keyHex) {
  if (!/^[0-9a-f]{128}$/i.test(sigHex)) return false;
  const B = BigInt, n0 = B(0), n1 = B(1), n2 = B(2);
  const P = (n1 << B(255)) - B(19);
  const L = (n1 << B(252)) + B('27742317777372353535851937790883648493');
  const mod = (a, m) => { const x = a % m; return x < n0 ? x + m : x; };
  const pow = (b, e) => { let r = n1; b = mod(b, P); while (e > n0) { if (e & n1) r = r * b % P; b = b * b % P; e >>= n1; } return r; };
  const inv = a => pow(a, P - n2);
  const D = mod(-B(121665) * inv(B(121666)), P);
  const bytes = hex => hex.match(/../g).map(h => parseInt(h, 16));
  const num = arr => arr.reduceRight((n, b) => (n << B(8)) + B(b), n0); // little-endian
  const add = (p, q) => {
    const a = mod((p[1] - p[0]) * (q[1] - q[0]), P), b = (p[1] + p[0]) * (q[1] + q[0]) % P;
    const c = p[3] * n2 * D % P * q[3] % P, d = p[2] * n2 * q[2] % P;
    const e = b - a, f = d - c, g = d + c, h = b + a;
    return [mod(e * f, P), mod(g * h, P), mod(f * g, P), mod(e * h, P)];
  };
  const mul = (p, k) => { let r = [n0, n1, n1, n0]; while (k > n0) { if (k & n1) r = add(r, p); p = add(p, p); k >>= n1; } return r; };
  const point = arr => {
    let y = num(arr); const sign = y >> B(255); y &= (n1 << B(255)) - n1;
    if (y >= P) return null;
    const x2 = mod(y * y - n1, P) * inv(D * y * y + n1) % P;
    let x = pow(x2, (P + B(3)) / B(8));
    if (mod(x * x - x2, P) !== n0) x = x * pow(n2, (P - n1) / B(4)) % P;
    if (mod(x * x - x2, P) !== n0 || (x === n0 && sign === n1)) return null;
    if ((x & n1) !== sign) x = P - x;
    return [x, y, n1, x * y % P];
  };
  const sig = bytes(sigHex), key = bytes(keyHex);
  const R = point(sig.slice(0, 32)), A = point(key), S = num(sig.slice(32));
  if (!R || !A || S >= L) return false;
  const signed = a => a.map(b => b > 127 ? b - 256 : b);
  const message = signed(sig.slice(0, 32).concat(key)).concat(Array.from(Utilities.newBlob(text).getBytes()));
  const hash = Array.from(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_512, message)).map(b => b & 255);
  const base = point([88].concat(new Array(31).fill(102)));
  const left = mul(base, S), right = add(R, mul(A, num(hash) % L));
  return mod(left[0] * right[2] - right[0] * left[2], P) === n0 && mod(left[1] * right[2] - right[1] * left[2], P) === n0;
}
