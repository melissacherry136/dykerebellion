// Members add rides from Discord; they land on the public Google Calendar the homepage shows.
// Discord -> this function -> the Google Apps Script in netlify/google/rides-calendar.gs
//
// Netlify environment variables:
//   DISCORD_PUBLIC_KEY   Discord app > General Information
//   DISCORD_GUILD_ID     the club's server; every other server is refused
//   DISCORD_BOT_TOKEN    Discord app > Bot; only used to register the commands
//   RIDES_SCRIPT_URL     Apps Script web app address; the script checks Discord's signature itself
//   DISCORD_RIDES_ROLE_ID (optional) only this role may post rides
import { createPublicKey, verify } from 'node:crypto';
import { parseWhen, showWhen } from '../lib/when.mjs';

export const config = { path: '/api/discord-rides' };

const API = 'https://discord.com/api/v10';
const EPHEMERAL = 64;
const FIELDS = [
  ['name', 'Ride name', 'Sunday Coast Run', 80, true],
  ['date', 'Date', 'Jan 10, 1/10, or Saturday', 40, true],
  ['time', 'Start time', '9:30am, 10am-2pm, 9am for 3 hours, or all day', 40, true],
  ['spot', 'Meeting spot', 'Where to meet', 150, true],
  ['notes', 'Route or notes', 'Kickstands up at 10. Lunch in Pescadero.', 900, false],
];
export const COMMANDS = [
  { name: 'ride', type: 1, description: 'Add a ride to the club calendar', contexts: [0], integration_types: [0] },
  { name: 'ride-button', type: 1, description: 'Post an Add a Ride button to pin in this channel', contexts: [0], integration_types: [0], default_member_permissions: '32' },
];

const json = body => Response.json(body);
const say = content => json({ type: 4, data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } } });
const addButton = { type: 2, style: 1, label: 'Add a Ride', custom_id: 'add' };

export function signed(body, signature, timestamp, publicKey, now = Date.now()) {
  if (!/^[0-9a-f]{128}$/i.test(signature || '') || !/^\d+$/.test(timestamp || '')) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const key = createPublicKey({ format: 'der', type: 'spki',
    key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(publicKey, 'hex')]) });
  return verify(null, Buffer.from(timestamp + body), key, Buffer.from(signature, 'hex'));
}

function form(values = {}) {
  return json({ type: 9, data: { custom_id: 'ride', title: 'Add a Ride', components: FIELDS.map(([id, label, placeholder, max, required]) => ({
    type: 18, label, ...(id === 'time' && { description: 'How long is the ride? Add an end time or hours, or leave that off.' }),
    component: { type: 4, custom_id: id, style: id === 'notes' ? 2 : 1, placeholder, max_length: max, required,
      ...(values[id] && { value: values[id].slice(0, max) }) },
  })) } });
}

async function calendar(i, payload) {
  const res = await fetch(process.env.RIDES_SCRIPT_URL, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...payload, proof: i.proof }), signal: AbortSignal.timeout(20000) });
  const out = JSON.parse(await res.text());
  if (!out.ok) throw new Error(out.error || 'calendar refused');
  return out;
}

const editReply = async (i, body) => {
  const res = await fetch(`${API}/webhooks/${i.application_id}/${i.token}/messages/@original`, { method: 'PATCH',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ allowed_mentions: { parse: [] }, ...body }) });
  if (!res.ok) console.error('Discord reply failed', res.status);
};

async function addRide(i, ride, when) {
  let id;
  try {
    ({ id } = await calendar(i, { action: 'add', name: ride.name, spot: ride.spot, notes: ride.notes, ...when }));
  } catch (e) {
    console.error('add failed', e.message);
    return editReply(i, { content: "I couldn't confirm that ride went on the calendar. Please check dykerebellion.com before trying again." });
  }
  const user = i.member.user.id;
  await editReply(i, {
    embeds: [{ title: ride.name, color: 0x8b5cc4, url: 'https://dykerebellion.com/#rides',
      description: `Added by <@${user}>. It's on the calendar at dykerebellion.com.`,
      fields: [{ name: 'When', value: showWhen(when) }, { name: 'Meet at', value: ride.spot },
        ...(ride.notes ? [{ name: 'Notes', value: ride.notes }] : [])] }],
    components: [{ type: 1, components: [addButton, { type: 2, style: 4, label: 'Remove this ride', custom_id: `rm:${user}:${id}` }] }],
  });
}

async function removeRide(i, id) {
  const title = i.message.embeds?.[0]?.title || 'Ride';
  try { await calendar(i, { action: 'remove', id }); } catch (e) {
    console.error('remove failed', e.message);
    await fetch(`${API}/webhooks/${i.application_id}/${i.token}`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: "I couldn't remove that ride. Please try again in a minute.", flags: EPHEMERAL }) });
    return;
  }
  await editReply(i, { content: '', embeds: [{ title: `Removed: ${title}`, color: 0xd70f15, description: `Taken off the calendar by <@${i.member.user.id}>.` }],
    components: [{ type: 1, components: [addButton] }] });
}

async function registerCommands(appId) {
  const res = await fetch(`${API}/applications/${appId}/guilds/${process.env.DISCORD_GUILD_ID}/commands`, { method: 'PUT',
    headers: { authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify(COMMANDS) });
  console.log('register commands', res.status);
}

const has = (member, bit) => (BigInt(member.permissions || 0) & (bit | 8n)) !== 0n; // 8 = Administrator

export default async function handler(req, context) {
  if (req.method !== 'POST') return new Response('Not found', { status: 404 });
  const { DISCORD_PUBLIC_KEY, DISCORD_GUILD_ID, DISCORD_RIDES_ROLE_ID, RIDES_SCRIPT_URL } = process.env;
  if (!DISCORD_PUBLIC_KEY || !DISCORD_GUILD_ID || !RIDES_SCRIPT_URL) return new Response('Not set up yet', { status: 503 });
  const body = await req.text();
  if (!signed(body, req.headers.get('x-signature-ed25519'), req.headers.get('x-signature-timestamp'), DISCORD_PUBLIC_KEY)) {
    return new Response('Bad signature', { status: 401 });
  }
  const i = JSON.parse(body);
  i.proof = { body, signature: req.headers.get('x-signature-ed25519'), timestamp: req.headers.get('x-signature-timestamp') };

  // Discord pings when the address is saved in its settings, so that is when the commands get registered.
  if (i.type === 1) {
    if (process.env.DISCORD_BOT_TOKEN) context.waitUntil(registerCommands(i.application_id));
    return json({ type: 1 });
  }
  if (i.guild_id !== DISCORD_GUILD_ID || !i.member) return say("Rides can only be added from the club's own Discord server.");
  const mayPost = !DISCORD_RIDES_ROLE_ID || i.member.roles.includes(DISCORD_RIDES_ROLE_ID) || has(i.member, 32n);
  const noPost = () => say("Your Discord role can't add rides yet. Ask a Founder.");

  if (i.type === 2 && i.data.name === 'ride') return mayPost ? form() : noPost();
  if (i.type === 2 && i.data.name === 'ride-button') {
    if (!has(i.member, 32n)) return say('Only a server admin can post the button.');
    return json({ type: 4, data: { content: '**Got a ride?** Tap below to put it on the club calendar.', components: [{ type: 1, components: [addButton] }] } });
  }

  if (i.type === 3) {
    const cid = i.data.custom_id;
    if (cid === 'add') return mayPost ? form() : noPost();
    if (cid === 'fix') return mayPost ? form(Object.fromEntries(FIELDS.map(([id, label]) =>
      [id, i.message.embeds?.[0]?.fields?.find(f => f.name === label)?.value]))) : noPost();
    if (cid.startsWith('rm:')) {
      const [, owner, ...id] = cid.split(':');
      if (owner !== i.member.user.id && !has(i.member, 32n)) return say('Only the person who added this ride, or an admin, can remove it.');
      context.waitUntil(removeRide(i, id.join(':')));
      return json({ type: 6 });
    }
  }

  if (i.type === 5 && i.data.custom_id === 'ride') {
    if (!mayPost) return noPost();
    const ride = Object.fromEntries(i.data.components.map(c => [c.component.custom_id, (c.component.value || '').trim()]));
    try {
      if (!ride.name || !ride.spot) throw new Error('Please fill in the ride name and meeting spot.');
      const when = parseWhen(ride.date, ride.time);
      context.waitUntil(addRide(i, ride, when));
      return json({ type: 5 });
    } catch (e) {
      // Only the poster sees this. What they typed travels in the embed, so Fix it reopens the form filled in.
      return json({ type: 4, data: { flags: EPHEMERAL, content: e.message,
        embeds: [{ fields: FIELDS.filter(([id]) => ride[id]).map(([id, label]) => ({ name: label, value: ride[id] })) }],
        components: [{ type: 1, components: [{ type: 2, style: 1, label: 'Fix it', custom_id: 'fix' }] }] } });
    }
  }
  return say("I don't know that one. Try /ride.");
}
