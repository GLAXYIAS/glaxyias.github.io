#!/usr/bin/env node
/*
 * Null-X "Ai helper" auto-reply bot
 *
 * Runs from GitHub Actions (see .github/workflows/ai-helper-bot.yml) every few
 * minutes. It signs in as the Ai helper account, reads private messages, and
 * answers the ones that were sent to Ai helper in the last half hour and have
 * not been answered yet.
 *
 * The account password is never stored in this file. It comes from the
 * repository secret AI_HELPER_PASSWORD (Settings -> Secrets and variables ->
 * Actions). Set AI_HELPER_DRY_RUN=1 to test without sending anything.
 */
import { createHash, randomUUID } from 'node:crypto';

const API = 'https://apithingy.jlsniperelite4.workers.dev';
const BOT_NAME = 'Ai helper';
const BOT_HANDLE = '@aihelper';
const PASSWORD = process.env.AI_HELPER_PASSWORD || '';
const DRY_RUN = process.env.AI_HELPER_DRY_RUN === '1';
const WINDOW_MINUTES = 30;
const MAX_REPLIES = 8;
const REPLY =
  "Hey! Thanks for reaching out — I'm the Null-X helper. " +
  "Your message is saved, and a real person will reply here as soon as they can. " +
  "If it's urgent, just say so and I'll make sure it gets seen.";

function hash(text) {
  return createHash('sha256').update(text).digest('hex');
}

// 'Ai helper', '@ai_helper' and '@aihelper' all become 'aihelper'.
function key(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function fromBot(row) {
  return key(row.sender_username) === key(BOT_NAME) || key(row.sender_handle) === key(BOT_HANDLE);
}

function toBot(row) {
  return key(row.recipient_username) === key(BOT_NAME) || key(row.recipient_handle) === key(BOT_HANDLE);
}

function senderName(row) {
  if (row.sender_username) return row.sender_username;
  return String(row.sender_handle || '').replace(/^@/, '');
}

function senderKey(row) {
  return key(row.sender_username) || key(row.sender_handle);
}

async function main() {
  if (!PASSWORD) {
    console.log('AI_HELPER_PASSWORD is not set. Add it in GitHub -> Settings -> Secrets and variables -> Actions.');
    return;
  }

  const signIn = await fetch(API + '/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: BOT_NAME, password: hash(PASSWORD) })
  });
  if (!signIn.ok) {
    console.log('Sign-in failed (status ' + signIn.status + '). Check the password secret.');
    return;
  }
  const session = await signIn.json();
  if (!session.token) {
    console.log('Sign-in did not return a pass.');
    return;
  }
  const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.token };

  const list = await fetch(API + '/private-messages', { headers });
  if (!list.ok) {
    console.log('Could not read messages (status ' + list.status + ').');
    return;
  }
  const body = await list.json();
  const rows = Array.isArray(body) ? body : (body.messages || []);

  const cutoff = Date.now() - WINDOW_MINUTES * 60000;
  const botMessages = rows.filter(fromBot);
  const incoming = rows
    .filter(row => toBot(row) && !fromBot(row) && Date.parse(row.created_at) >= cutoff)
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

  let sent = 0;
  const answeredNow = new Set();

  for (const row of incoming) {
    if (sent >= MAX_REPLIES) break;
    const who = senderName(row);
    const whoKey = senderKey(row);
    if (!whoKey || answeredNow.has(whoKey)) continue;

    // Already answered after this message arrived? Leave it alone.
    const answered = botMessages.some(m =>
      Date.parse(m.created_at) >= Date.parse(row.created_at) &&
      (key(m.recipient_username) === whoKey || key(m.recipient_handle) === whoKey)
    );
    if (answered) continue;

    if (DRY_RUN) {
      console.log('[dry run] would reply to ' + who + ' (message ' + row.id + ')');
      answeredNow.add(whoKey);
      sent++;
      continue;
    }

    const reply = await fetch(API + '/private-messages', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        id: randomUUID(),
        sender_username: BOT_NAME,
        recipient_username: who,
        content: REPLY,
        is_read: 0,
        created_at: new Date().toISOString()
      })
    });
    if (!reply.ok) {
      console.log('Reply to ' + who + ' failed (status ' + reply.status + ').');
      continue;
    }

    // Mark it read so a later run does not answer the same message again.
    await fetch(API + '/private-messages', {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ id: row.id, is_read: 1 })
    }).catch(() => {});

    console.log('Replied to ' + who);
    answeredNow.add(whoKey);
    sent++;
  }

  const label = sent === 1 ? 'reply' : 'replies';
  console.log('Finished: ' + sent + ' ' + label + ', ' + incoming.length + ' new message(s) checked.');
}

main().catch(err => {
  console.log('Bot stopped with an error: ' + (err && err.message ? err.message : err));
  process.exitCode = 1;
});
