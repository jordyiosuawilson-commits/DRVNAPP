/* DRIVEN: coach and client chat (trainers/chat.js), the store on its own and end to end against
   the real server.js: a free trainer (a personal coach) and their client write to each other, see
   what is unread, a note on a workout arrives in the thread, strangers and ended connections get
   404, and a deleted account takes its threads along. Plus the daily check-in reaching the coach. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';
import { createChatStore, cleanText } from '../trainers/chat.js';

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = crypto.randomBytes(32).toString('hex');
const mint = uid => {
  const payload = `${uid}:${Date.now() + 86400000}:0`;
  return payload + '.' + crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
};
const USERS = [
  { id: 'u_admin', name: 'Jordy', admin: true, owner: true },
  { id: 'u_kai', name: 'Kai' },
  { id: 'u_tim', name: 'Tim' },
];
const today = new Date().toISOString().slice(0, 10);

test('the store: unread, seen, paging, cleaning and removal', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-'));
  try {
    let t = 1000;
    const s = createChatStore({ dir, now: () => t });
    s.add('kai', 'coach', { from: 'coach', text: 'How did the squats feel?' });
    s.add('kai', 'coach', { from: 'coach', text: 'And the knee?' }); // same clock: stamped one ms later
    assert.equal(s.unread('kai', 'coach', 'kai'), 2);
    assert.equal(s.unread('kai', 'coach', 'coach'), 0);
    const [a, b] = s.list('kai', 'coach');
    assert.ok(b.at > a.at);
    assert.deepEqual(s.list('kai', 'coach', { after: a.at }).map(m => m.text), ['And the knee?']);
    s.markSeen('kai', 'coach', 'kai');
    assert.equal(s.unread('kai', 'coach', 'kai'), 0);
    t = 5000;
    s.add('kai', 'coach', { from: 'kai', text: 'Good, knee is fine' });
    assert.equal(s.unread('kai', 'coach', 'coach'), 1);
    // Written to disk: a fresh store reads the same thread.
    const again = createChatStore({ dir });
    assert.equal(again.list('kai', 'coach').length, 3);
    assert.equal(again.last('kai', 'coach').text, 'Good, knee is fine');
    s.add('tim', 'coach', { from: 'tim', text: 'hi' });
    s.removeUser('kai');
    assert.deepEqual(fs.readdirSync(dir), ['tim--coach.json']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.equal(cleanText('  hi\r\nthere\u0007  '), 'hi\nthere');
  assert.equal(cleanText(42), '');
  assert.equal(cleanText('x'.repeat(3000)).length, 2000);
});

async function start(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-chat-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({ users: USERS.map(u => ({ ...u, created: new Date().toISOString() })), creds: [], subs: [], invites: [] }));
  fs.writeFileSync(path.join(dataDir, 'state-u_kai.json'), JSON.stringify({
    unit: 'kg', _rev: 2, workouts: [{ id: 'w1', name: 'DRIVEN Strength', d: today, start: Date.now() - 3600000, end: Date.now(), entries: [] }],
    dayForm: { [today]: { sleep: 2, energy: 1, sore: 5, pain: true, note: 'Lower back after deadlifts', _ts: 1 } },
  }));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN: 'http://localhost:8080', RP_ID: 'localhost', TRAINERS: 'on' }
  });
  const h = { log: '', dataDir };
  child.stdout.on('data', d => h.log += d);
  child.stderr.on('data', d => h.log += d);
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const port = await boundPort(child, () => h.log);
  h.call = async (who, method, p, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${p}`, {
      method, headers: { 'Content-Type': 'application/json', ...(who ? { Cookie: `gymsid=${mint(who)}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return h;
}

test('a coach and their client: check-in, chat, a note on a session, and the door closing', async t => {
  const { call } = await start(t);
  // Jordy is the admin and a free trainer (a personal coach, no gym). Kai connects with the
  // consent screen's defaults, which for DRIVEN include the daily check-in.
  assert.equal((await call('u_admin', 'POST', '/api/admin/user/trainer', { id: 'u_admin', free: true })).status, 200);
  const { code } = (await call('u_admin', 'POST', '/api/trainer/codes', {})).body;
  const preview = (await call('u_kai', 'POST', '/api/sharing/code', { code })).body;
  const scopes = { metrics: 'view', workouts: 'view', plans: 'apply', bodyweight: 'view', notes: 'view', checkins: 'view' };
  const conn = (await call('u_kai', 'POST', '/api/sharing/connect', { code, scopes, consent: preview.consent, lang: 'en' })).body;
  // Before the coach says yes there is no conversation.
  assert.equal((await call('u_kai', 'POST', '/api/chat/send', { with: 'u_admin', text: 'hi' })).status, 404);
  assert.equal((await call('u_admin', 'POST', '/api/trainer/requests/answer', { id: conn.id, accept: true })).status, 200);

  // The check-in reaches the coach: the row's flags and the detail.
  const list = (await call('u_admin', 'GET', `/api/trainer/members?today=${today}`)).body;
  const row = list.members.find(m => m.member.id === 'u_kai');
  assert.deepEqual(row.summary.flags.filter(f => f.kind === 'rough' || f.kind === 'pain').map(f => f.kind).sort(), ['pain', 'rough']);
  const detail = (await call('u_admin', 'GET', `/api/trainer/member?id=u_kai&today=${today}`)).body;
  assert.equal(detail.checkins.days[0].note, 'Lower back after deadlifts');
  assert.equal(detail.checkins.days[0].pain, true);

  // Chat, both ways, with unread counts on each side.
  let r = await call('u_kai', 'POST', '/api/chat/send', { with: 'u_admin', text: '  Back is tight today  ' });
  assert.equal(r.status, 200);
  assert.equal(r.body.message.text, 'Back is tight today');
  let threads = (await call('u_admin', 'GET', '/api/chat/threads')).body;
  assert.equal(threads.unread, 1);
  assert.equal(threads.threads[0].with.name, 'Kai');
  assert.equal(threads.threads[0].role, 'client');
  assert.equal(threads.threads[0].last.text, 'Back is tight today');
  const conv = (await call('u_admin', 'GET', '/api/chat?with=u_kai')).body;
  assert.equal(conv.messages.length, 1);
  assert.equal(conv.role, 'client');
  assert.equal((await call('u_admin', 'POST', '/api/chat/seen', { with: 'u_kai' })).status, 200);
  assert.equal((await call('u_admin', 'GET', '/api/chat/threads')).body.unread, 0);
  // Kai sees Jordy read it.
  assert.ok((await call('u_kai', 'GET', '/api/chat?with=u_admin')).body.theirSeen >= conv.messages[0].at);

  // A note on a session goes to the thread, pointing at that workout.
  assert.equal((await call('u_admin', 'POST', '/api/trainer/comment', { memberId: 'u_kai', workoutId: 'w1', text: 'Keep the bar closer on the pull' })).status, 200);
  const kai = (await call('u_kai', 'GET', '/api/chat/threads')).body;
  assert.equal(kai.unread, 1);
  assert.equal(kai.threads[0].role, 'coach');
  const after = (await call('u_kai', 'GET', `/api/chat?with=u_admin&after=${conv.messages[0].at}`)).body.messages;
  assert.equal(after.length, 1);
  assert.deepEqual(after[0].ref, { kind: 'workout', id: 'w1', d: today, name: 'DRIVEN Strength' });

  // Empty, a stranger, and someone with no connection.
  assert.equal((await call('u_kai', 'POST', '/api/chat/send', { with: 'u_admin', text: '   ' })).status, 400);
  assert.equal((await call('u_tim', 'GET', '/api/chat?with=u_kai')).status, 404);
  assert.equal((await call('u_tim', 'POST', '/api/chat/send', { with: 'u_admin', text: 'hello?' })).status, 404);
  assert.equal((await call('u_tim', 'GET', '/api/chat/threads')).body.threads.length, 0);
  assert.equal((await call(null, 'GET', '/api/chat/threads')).status, 401);

  // Kai disconnects: the thread closes for both.
  assert.equal((await call('u_kai', 'POST', '/api/sharing/disconnect', { id: conn.id })).status, 200);
  assert.equal((await call('u_admin', 'POST', '/api/chat/send', { with: 'u_kai', text: 'still there?' })).status, 404);
  assert.equal((await call('u_kai', 'GET', '/api/chat/threads')).body.threads.length, 0);
});
