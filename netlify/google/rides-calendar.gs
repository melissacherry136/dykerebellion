// Google Apps Script, run from the dyke@dykerebellion.com account (script.google.com).
// It adds and removes rides on the club calendar when the website passes one along from Discord.
// Setup: paste, Save, Deploy > New deployment > Web app, Execute as: Me, Who has access: Anyone.
// Then run showAddress once and copy the address it prints.
const CALENDAR_ID = 'c_404e18c70ebc9415812e085c05c17fa01ad8685dfaafc5a12904f0964868cd9d@group.calendar.google.com';
const ZONE = 'America/Los_Angeles';

function key_() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('KEY')) p.setProperty('KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  return p.getProperty('KEY');
}

function showAddress() {
  CalendarApp.getCalendarById(CALENDAR_ID).getName(); // makes Google ask for calendar access now
  Logger.log(ScriptApp.getService().getUrl() + '?key=' + key_());
}

function doPost(e) {
  let out;
  try {
    if (e.parameter.key !== key_()) throw new Error('bad key');
    const r = JSON.parse(e.postData.contents);
    const cal = CalendarApp.getCalendarById(CALENDAR_ID);
    if (r.action === 'add') {
      const opts = { location: r.spot, description: plain_(r.notes || '') };
      const at = s => Utilities.parseDate(s, ZONE, 'yyyy-MM-dd HH:mm');
      const ev = r.allDay ? cal.createAllDayEvent(r.name, at(r.date + ' 12:00'), opts)
        : cal.createEvent(r.name, at(r.start), at(r.end), opts);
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
