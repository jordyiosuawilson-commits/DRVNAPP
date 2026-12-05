/* DRIVEN: messages between a coach and the client they train, one thread per pair.
 *
 * Who may talk: the two sides of an active trainer grant (org.json), and nobody else. No grant, no
 * thread: a stranger gets 404, the same as for a member they cannot see (docs/TRAINERS.md), and a
 * connection that ended closes the thread for both. The member's categories do not matter here:
 * a message is something one of them chose to send, not data the coach reads out of the profile.
 *
 * Storage: DATA_DIR/chat/<memberId>--<coachId>.json, outside the state document so a sync merge
 * never touches it, written temp-then-rename like every file here. Each holds the messages (the
 * newest KEEP), and per person the moment they last read the thread. A deleted account takes
 * every thread it was in along with it.
 *
 *   createChatStore({ dir })          the files
 *   chatRoutes({ ... })               GET /api/chat/threads, GET /api/chat, POST /api/chat/send, POST /api/chat/seen
 *   addWorkoutNote(store, …)          a coach's comment on a workout, as a message in the thread
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { atomicWrite } from '../durable.js';

const safe = uid => String(uid).replace(/[^a-zA-Z0-9_-]/g, '');
const KEEP = 2000;
export const TEXT_MAX = 2000;

/** A message's text: trimmed, at most TEXT_MAX characters, control characters out (newlines stay). */
export function cleanText(v) {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/\n{4,}/g, '\n\n\n').trim().slice(0, TEXT_MAX);
}

export function createChatStore({ dir, now = Date.now, keep = KEEP } = {}) {
  const file = (memberId, coachId) => path.join(dir, `${safe(memberId)}--${safe(coachId)}.json`);
  const cache = new Map();

  function read(memberId, coachId) {
    const f = file(memberId, coachId);
    if (cache.has(f)) return cache.get(f);
    let doc;
    try { doc = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { doc = null; }
    if (!doc || !Array.isArray(doc.messages)) doc = { v: 1, memberId, coachId, messages: [], seen: {} };
    if (!doc.seen || typeof doc.seen !== 'object') doc.seen = {};
    cache.set(f, doc);
    return doc;
  }
  function write(doc) {
    doc.messages = doc.messages.slice(-keep);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const f = file(doc.memberId, doc.coachId);
    atomicWrite(f, JSON.stringify(doc), 0o600);
    cache.set(f, doc);
  }
  // Never two messages at the same millisecond in one thread, so `after` paging cannot skip one.
  const stamp = doc => Math.max(now(), (doc.messages[doc.messages.length - 1]?.at || 0) + 1);

  return {
    /** Adds a message from `from` (one of the two). `ref` points at what it is about, e.g. a workout. */
    add(memberId, coachId, { from, text, ref = null }) {
      const doc = read(memberId, coachId);
      const msg = { id: 'm_' + crypto.randomBytes(6).toString('base64url'), from, text, at: stamp(doc), ...(ref ? { ref } : {}) };
      doc.messages.push(msg);
      // Sending is reading: your own message never counts as unread for you.
      doc.seen[from] = msg.at;
      write(doc);
      return msg;
    },
    /** The messages after `after` (ms, exclusive), oldest first, at most `limit` (the newest ones). */
    list(memberId, coachId, { after = 0, limit = 200 } = {}) {
      const all = read(memberId, coachId).messages.filter(m => m.at > after);
      return all.slice(-Math.max(1, Math.min(500, limit)));
    },
    last(memberId, coachId) {
      const m = read(memberId, coachId).messages;
      return m.length ? m[m.length - 1] : null;
    },
    seenBy(memberId, coachId, uid) { return read(memberId, coachId).seen[uid] || 0; },
    /** Marks the thread read for `uid` up to now (or `at`). */
    markSeen(memberId, coachId, uid, at = now()) {
      const doc = read(memberId, coachId);
      // A message stamped a hair ahead of the clock (stamp) still counts as read.
      at = Math.max(at, doc.messages[doc.messages.length - 1]?.at || 0);
      if ((doc.seen[uid] || 0) >= at) return;
      doc.seen[uid] = at;
      write(doc);
    },
    /** Messages from the other side that `uid` has not read yet. */
    unread(memberId, coachId, uid) {
      const doc = read(memberId, coachId);
      const since = doc.seen[uid] || 0;
      return doc.messages.filter(m => m.from !== uid && m.at > since).length;
    },
    /** Every thread `uid` is in goes (account deleted). */
    removeUser(uid) {
      const id = safe(uid);
      let names = [];
      try { names = fs.readdirSync(dir); } catch { return; }
      for (const n of names) {
        const [m, c] = n.replace(/\.json$/, '').split('--');
        if (m !== id && c !== id) continue;
        try { fs.unlinkSync(path.join(dir, n)); } catch { /* already gone */ }
        cache.delete(path.join(dir, n));
      }
    }
  };
}

/** A coach's comment on a workout, also as a message in the thread, so the client can answer it there. */
export function addWorkoutNote(store, { memberId, coachId, text, workout }) {
  return store.add(memberId, coachId, { from: coachId, text, ref: { kind: 'workout', id: String(workout.id), d: workout.d, name: String(workout.name || '').slice(0, 80) } });
}

/**
 * The routes. `pushTo(uid, payload)` sends a Web Push, `copy(uid, name, text)` builds it in the
 * receiver's language. Budgets: 'chat.read' and 'chat.send' (api/budgets.js).
 */
export function chatRoutes({ json, readBody, readSession, userById, org, budgets, on, store, pushTo = () => {}, copy }) {
  const guard = (budget, fn) => async (req, res) => {
    if (!on()) return json(res, 404, { error: 'trainers are off on this server', code: 'trainers-off' });
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    const wait = budgets.take(budget, user.id);
    if (wait) return json(res, 429, { error: 'slow down a little', code: 'rate-limited', retryAfter: wait }, { 'Retry-After': String(wait) });
    await fn(req, res, user);
  };
  const live = uid => { const u = userById(uid); return u && !u.disabled ? u : null; };
  const active = () => org.get().grants.filter(g => g.kind === 'trainer' && g.status === 'active');

  /** The thread between `user` and `otherId`, if an active connection joins them. */
  function pairOf(user, otherId) {
    if (!otherId || otherId === user.id || !live(otherId)) return null;
    for (const g of active()) {
      if (g.granteeId === user.id && g.memberId === otherId) return { memberId: otherId, coachId: user.id, role: 'client' };
      if (g.memberId === user.id && g.granteeId === otherId) return { memberId: user.id, coachId: otherId, role: 'coach' };
    }
    return null;
  }
  const person = uid => ({ id: uid, name: userById(uid)?.name || '' });
  const otherOf = (p, user) => (p.memberId === user.id ? p.coachId : p.memberId);
  const preview = m => (m ? { from: m.from, at: m.at, text: m.text.slice(0, 140), ...(m.ref ? { ref: m.ref } : {}) } : null);
  const idParam = v => (typeof v === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(v) ? v : null);
  const query = req => new URL(req.url, 'http://x').searchParams;

  return {
    /** Every thread of this person, as coach and as client, newest first, with what is unread. */
    'GET /api/chat/threads': guard('chat.read', async (req, res, user) => {
      const threads = [];
      const seen = new Set();
      for (const g of active()) {
        let p = null;
        if (g.granteeId === user.id && live(g.memberId)) p = { memberId: g.memberId, coachId: user.id, role: 'client' };
        else if (g.memberId === user.id && live(g.granteeId)) p = { memberId: user.id, coachId: g.granteeId, role: 'coach' };
        if (!p) continue;
        const key = p.memberId + '--' + p.coachId;
        if (seen.has(key)) continue;
        seen.add(key);
        threads.push({ with: person(otherOf(p, user)), role: p.role, unread: store.unread(p.memberId, p.coachId, user.id), last: preview(store.last(p.memberId, p.coachId)) });
      }
      threads.sort((a, b) => (b.last?.at || 0) - (a.last?.at || 0) || a.with.name.localeCompare(b.with.name));
      json(res, 200, { threads, unread: threads.reduce((n, x) => n + x.unread, 0) });
    }),

    /** One thread: the messages after `after` (or the newest 200), and when the other side last read it. */
    'GET /api/chat': guard('chat.read', async (req, res, user) => {
      const q = query(req);
      const p = pairOf(user, idParam(q.get('with')));
      if (!p) return json(res, 404, { error: 'no conversation with them', code: 'not-found' });
      const other = otherOf(p, user);
      const after = Math.max(0, Number(q.get('after')) || 0);
      json(res, 200, { with: person(other), role: p.role, messages: store.list(p.memberId, p.coachId, { after }), theirSeen: store.seenBy(p.memberId, p.coachId, other) });
    }),

    'POST /api/chat/send': guard('chat.send', async (req, res, user) => {
      const body = await readBody(req);
      const p = pairOf(user, idParam(body.with));
      if (!p) return json(res, 404, { error: 'no conversation with them', code: 'not-found' });
      const text = cleanText(body.text);
      if (!text) return json(res, 400, { error: 'say something first', code: 'empty' });
      const msg = store.add(p.memberId, p.coachId, { from: user.id, text });
      const other = otherOf(p, user);
      // Never awaited: a slow push service does not hold up the message.
      try {
        const payload = copy ? copy(other, user.name, text) : { title: user.name, body: text.slice(0, 180) };
        Promise.resolve(pushTo(other, { ...payload, tag: 'chat-' + user.id, url: '#/chat/' + user.id })).catch(e => console.error('chat push', e.message));
      } catch (e) { console.error('chat push', e.message); }
      json(res, 200, { message: msg });
    }),

    'POST /api/chat/seen': guard('chat.read', async (req, res, user) => {
      const body = await readBody(req);
      const p = pairOf(user, idParam(body.with));
      if (!p) return json(res, 404, { error: 'no conversation with them', code: 'not-found' });
      store.markSeen(p.memberId, p.coachId, user.id);
      json(res, 200, { ok: true });
    }),
  };
}
