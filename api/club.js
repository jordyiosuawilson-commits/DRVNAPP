/* DRIVEN: club programming. A gym's coaches write the day's session (warm-up, strength at a
 * percentage of each athlete's 1RM, the WOD, accessory work) and the gym's members follow it, log
 * their result at a scaling level, and see the day's leaderboard.
 *
 * Who is who, from org.json (trainers/org-store.js): the gym's leads and trainers are its coaches,
 * its members are the people who joined it with a gym code. A coach writes and sees everything; a
 * member sees the published days and the results others made public, plus their own. The club
 * leaderboard is the only place a result is shown to other members, and only when its owner chose
 * it: a 1:1 client's training stays between them and their coach (docs/TRAINERS.md).
 *
 * A day is made of pieces, each optional: the warm-up, strength (lifts at a percentage of the
 * 1RM, as sets × reps, a build to a heavy single or an EMOM), gymnastics / skill and the WOD (each
 * with a format, scaling levels, how it is scored and the coach's notes), accessory and cool-down
 * work. A recovery day has only its own line ("Zone 2 run 30-45 min") or nothing at all.
 *
 * Storage: DATA_DIR/club/<gymId>/program.json  { v, days: { 'YYYY-MM-DD': day }, cycle: { start } }
 *          DATA_DIR/club/<gymId>/scores-YYYY-MM.json  { v, days: { 'YYYY-MM-DD': { <uid>: score } } }   the WOD
 *          DATA_DIR/club/<gymId>/lifts-YYYY-MM.json   { v, days: { 'YYYY-MM-DD': { <part>: { <uid>: score } } } }
 *            every other part: a lift by its id, 'skill', 'acc' (accessory done) and 'day' (the
 *            session marked complete)
 *          DATA_DIR/club/<gymId>/prefs.json    { v, users: { <uid>: { public } } }
 * written temp-then-rename like every file here. A deleted account takes its results along.
 *
 *   createClubStore({ dir })   the files
 *   cleanDay(v), cleanScore(v, wod), cleanLiftScore(v, lift)   what is kept of what the app sends
 *   clubRoutes({ ... })        GET /api/club, GET /api/club/days, POST /api/club/day, POST /api/club/cycle,
 *                              GET /api/club/scores, POST /api/club/score, POST /api/club/score/delete
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { atomicWrite } from './durable.js';

const safe = v => String(v).replace(/[^a-zA-Z0-9_-]/g, '');
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const isISO = v => typeof v === 'string' && ISO.test(v) && !Number.isNaN(Date.parse(v));
const DAY_MS = 86400000;

export const FORMATS = ['fortime', 'amrap', 'emom', 'tabata', 'intervals', 'chipper', 'onoff', 'other'];
/** How strength is done: sets × reps, building to a heavy single, or on the minute. */
export const STRENGTH_FORMATS = ['sets', 'build', 'emom'];
/**
 * How a result is given, the coach's choice. time: the fastest (or the reps done when the cap
 * stopped you); rounds: rounds + reps; reps: total reps; completed: rounds (or minutes) completed,
 * an EMOM to failure; load: the weight; pct: the weight as a percentage of your 1RM; cal:
 * calories; dist: metres; hold: the longest time; points; none: done, not scored.
 */
export const SCORE_TYPES = ['time', 'rounds', 'reps', 'completed', 'load', 'pct', 'cal', 'dist', 'hold', 'points', 'none'];
/** What a strength lift can be scored by. */
export const LIFT_SCORES = ['load', 'pct', 'reps'];
export const LEVELS = ['rxplus', 'rx', 'int', 'sc'];
const TEXT = { title: 80, name: 80, text: 2000, note: 200, team: 80, how: 120, coach: 1000 };
const MAX_LIFTS = 4, MAX_ROWS = 8;

const str = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');
const int = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n * 100) / 100 : null; };

const LIFT_ID = /^[a-zA-Z0-9]{1,12}$/;
/** The parts that are not lifts: a lift never takes one of these ids. */
export const PARTS = ['wod', 'skill', 'acc', 'day'];
const newLiftId = () => 'l' + crypto.randomBytes(4).toString('hex');

/**
 * A strength lift: the exercise and its rows of sets × reps at a percentage of the 1RM, and what
 * members log for it, if anything. Its id keeps its results with it when lifts move or go.
 */
function cleanLift(v) {
  if (!v || typeof v !== 'object') return null;
  const ex = typeof v.ex === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(v.ex) ? v.ex : null;
  const name = str(v.name, TEXT.name);
  if (!ex && !name) return null;
  const rows = (Array.isArray(v.rows) ? v.rows : []).slice(0, MAX_ROWS).map(r => ({
    sets: int(r?.sets, 1, 20) ?? 1,
    reps: int(r?.reps, 1, 100) ?? 1,
    ...(num(r?.pct, 1, 150) != null ? { pct: num(r.pct, 1, 150) } : {}),
  }));
  const id = typeof v.id === 'string' && LIFT_ID.test(v.id) && !PARTS.includes(v.id) ? v.id : newLiftId();
  const out = { id, ...(ex ? { ex } : {}), ...(name ? { name } : {}), rows };
  if (LIFT_SCORES.includes(v.score)) out.score = v.score;
  return out;
}

/** The WOD, or gymnastics / skill: its format and clock, how it is scored, what each scaling level does, and the coach's notes. */
function cleanWod(v) {
  if (!v || typeof v !== 'object') return null;
  const levels = {};
  for (const l of LEVELS) { const s = str(v.levels?.[l], TEXT.text); if (s) levels[l] = s; }
  const name = str(v.name, TEXT.name);
  if (!levels.rx && !name) return null;
  const format = FORMATS.includes(v.format) ? v.format : 'other';
  const out = { format, score: SCORE_TYPES.includes(v.score) ? v.score : 'none', levels };
  if (name) out.name = name;
  const how = str(v.scoreNote, TEXT.how);
  if (how && out.score !== 'none') out.scoreNote = how;
  if (v.benchmark === true && name) out.benchmark = true;
  const note = str(v.note, TEXT.coach);
  if (note) out.note = note;
  const team = int(v.team, 1, 6);
  if (team && team > 1) out.team = team;
  // Minutes: the time cap of a For Time, the length of an AMRAP or an EMOM.
  const min = num(v.min, 0.5, 180);
  if (min != null) out.min = min;
  if (format === 'emom') { const every = int(v.every, 10, 600); if (every) out.every = every; }
  if (format === 'tabata' || format === 'intervals' || format === 'onoff') {
    const work = int(v.work, 5, 600), rest = int(v.rest, 0, 600), rounds = int(v.rounds, 1, 100);
    if (work) out.work = work;
    if (rest != null) out.rest = rest;
    if (rounds) out.rounds = rounds;
  }
  return out;
}

/** A programmed day, as stored. null when there is nothing in it. */
export function cleanDay(v) {
  if (!v || typeof v !== 'object') return null;
  const out = {};
  const title = str(v.title, TEXT.title);
  if (title) out.title = title;
  const warmup = str(v.warmup, TEXT.text);
  if (warmup) out.warmup = warmup;
  const lifts = (Array.isArray(v.strength?.lifts) ? v.strength.lifts : []).slice(0, MAX_LIFTS).map(cleanLift).filter(Boolean);
  const ids = new Set();
  for (const l of lifts) { while (ids.has(l.id)) l.id = newLiftId(); ids.add(l.id); }
  const sNote = str(v.strength?.note, TEXT.text);
  if (lifts.length || sNote) {
    out.strength = { lifts, ...(sNote ? { note: sNote } : {}) };
    // How it is done (sets × reps unless said), the rest between sets, and its time window.
    const sf = v.strength?.format;
    if (STRENGTH_FORMATS.includes(sf) && sf !== 'sets') out.strength.format = sf;
    const rest = int(v.strength?.rest, 0, 900);
    if (rest) out.strength.rest = rest;
    const min = num(v.strength?.min, 0.5, 120);
    if (min != null) out.strength.min = min;
    if (sf === 'emom') { const every = int(v.strength?.every, 10, 600); if (every) out.strength.every = every; }
  }
  const skill = cleanWod(v.skill);
  if (skill) out.skill = skill;
  const wod = cleanWod(v.wod);
  if (wod) out.wod = wod;
  const accessory = str(v.accessory, TEXT.text);
  if (accessory) out.accessory = accessory;
  // A recovery day: its line, or none for a plain rest day.
  if (v.recovery && typeof v.recovery === 'object') {
    const text = str(v.recovery.text, TEXT.text);
    out.recovery = text ? { text } : {};
  }
  if (!Object.keys(out).length) return null;
  out.published = v.published !== false;
  return out;
}

/** A result of score type `type`, from what the app sent. null when it does not say anything. */
export function resultOf(type, r) {
  r = r && typeof r === 'object' ? r : {};
  switch (type) {
    case 'time':
      if (r.capped === true) { const reps = int(r.reps, 0, 100000); return { capped: true, ...(reps != null ? { reps } : {}) }; }
      { const sec = int(r.sec, 1, 24 * 3600); return sec ? { sec } : null; }
    case 'rounds': {
      const rounds = int(r.rounds, 0, 10000), reps = int(r.reps, 0, 100000) ?? 0;
      return rounds != null && (rounds > 0 || reps > 0) ? { rounds, reps } : null;
    }
    case 'reps': { const reps = int(r.reps, 1, 100000); return reps ? { reps } : null; }
    case 'completed': { const rounds = int(r.rounds, 1, 10000); return rounds ? { rounds } : null; }
    case 'load': {
      // The load of each set, when given: the best of them is the result.
      const sets = (Array.isArray(r.sets) ? r.sets : []).slice(0, 30).map(x => num(x, 0, 2000)).filter(x => x != null);
      const top = sets.length ? Math.max(...sets) : 0;
      const kg = top >= 0.5 ? top : num(r.kg, 0.5, 2000);
      return kg ? { kg, ...(top >= 0.5 ? { sets } : {}) } : null;
    }
    case 'pct': {
      const pct = num(r.pct, 1, 200), kg = num(r.kg, 0.5, 2000);
      return pct ? { pct, ...(kg ? { kg } : {}) } : null;
    }
    case 'cal': { const cal = int(r.cal, 1, 100000); return cal ? { cal } : null; }
    case 'dist': { const m = num(r.m, 1, 1000000); return m ? { m } : null; }
    case 'hold': { const sec = int(r.sec, 1, 24 * 3600); return sec ? { sec } : null; }
    case 'points': { const pts = num(r.pts, 0.01, 1000000); return pts ? { pts } : null; }
    default: return { done: true };
  }
}

/** How it felt: the RPE (1 to 10) and a note, both optional. */
const feel = v => {
  const rpe = int(v.rpe, 1, 10), note = str(v.note, TEXT.note);
  return { ...(rpe ? { rpe } : {}), ...(note ? { note } : {}) };
};

/** A result for the day's WOD (or its gymnastics / skill), by its score type. null when it does not say anything. */
export function cleanScore(v, wod) {
  if (!v || typeof v !== 'object' || !wod) return null;
  const level = LEVELS.includes(v.level) ? v.level : 'rx';
  const type = SCORE_TYPES.includes(wod.score) ? wod.score : 'none';
  const result = resultOf(type, v.result);
  if (!result) return null;
  const team = wod.team ? str(v.team, TEXT.team) : '';
  return { level, type, result, public: v.public !== false, ...feel(v), ...(team ? { team } : {}) };
}

/** How a lift is logged: what the coach chose, the weight (of each set) when they chose nothing. */
export const liftScoreOf = lift => (LIFT_SCORES.includes(lift?.score) ? lift.score : 'load');

/** A result for one of the day's lifts, by what the coach asked for. null without one. */
export function cleanLiftScore(v, lift) {
  if (!v || typeof v !== 'object' || !lift) return null;
  const type = liftScoreOf(lift);
  const result = resultOf(type, v.result);
  if (!result) return null;
  return { type, result, public: v.public !== false, ...feel(v) };
}

/** Accessory work done, or the whole session marked complete: only for you and your coaches. */
export function cleanDone(v) {
  if (!v || typeof v !== 'object') return null;
  return { type: 'none', result: { done: true }, public: false, ...feel(v) };
}

/** Whether a stored result was given the way the day asks now (a coach can change it after). */
const fits = (s, type) => !s.type || s.type === type;

export function createClubStore({ dir, now = Date.now } = {}) {
  const cache = new Map();
  const fileOf = (gid, name) => path.join(dir, safe(gid), name);
  function read(gid, name) {
    const f = fileOf(gid, name);
    if (cache.has(f)) return cache.get(f);
    let doc = null;
    try { doc = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { doc = null; }
    if (!doc || typeof doc !== 'object') doc = { v: 1 };
    cache.set(f, doc);
    return doc;
  }
  function write(gid, name, doc) {
    const f = fileOf(gid, name);
    fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
    atomicWrite(f, JSON.stringify(doc), 0o600);
    cache.set(f, doc);
  }
  const monthFile = d => `scores-${d.slice(0, 7)}.json`;
  const liftFile = d => `lifts-${d.slice(0, 7)}.json`;
  const program = gid => { const p = read(gid, 'program.json'); p.days ||= {}; return p; };

  return {
    /** When block 1 started: blocks are 4 weeks, the 4th a deload. null when the coach has not said. */
    cycle: gid => program(gid).cycle || null,
    setCycle(gid, start, by) {
      const p = program(gid);
      if (start) p.cycle = { start, by, at: now() };
      else delete p.cycle;
      write(gid, 'program.json', p);
    },
    day: (gid, d) => program(gid).days[d] || null,
    /** The days from `from` to `to` (inclusive), oldest first. */
    days(gid, from, to) {
      return Object.entries(program(gid).days).filter(([d]) => d >= from && d <= to).sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, day]) => ({ d, ...day }));
    },
    setDay(gid, d, day, by) {
      const p = program(gid);
      if (day) p.days[d] = { ...day, by, at: now() };
      else delete p.days[d];
      write(gid, 'program.json', p);
    },
    /** Every programmed day whose WOD is the benchmark `name` (case and spacing ignored). */
    benchmarkDays(gid, name) {
      const key = String(name || '').trim().toLowerCase();
      if (!key) return [];
      return Object.entries(program(gid).days).filter(([, day]) => day.wod?.benchmark && day.wod.name?.trim().toLowerCase() === key).map(([d]) => d).sort();
    },
    scores(gid, d) { const s = read(gid, monthFile(d)); return { ...(s.days?.[d] || {}) }; },
    setScore(gid, d, uid, score) {
      const s = read(gid, monthFile(d));
      s.days ||= {};
      const day = s.days[d] ||= {};
      if (score) day[uid] = { ...score, at: now() };
      else delete day[uid];
      if (!Object.keys(day).length) delete s.days[d];
      write(gid, monthFile(d), s);
    },
    /** The day's lift results: { <liftId>: { <uid>: score } }. */
    liftScores(gid, d) { const s = read(gid, liftFile(d)); return s.days?.[d] || {}; },
    setLiftScore(gid, d, liftId, uid, score) {
      const s = read(gid, liftFile(d));
      s.days ||= {};
      const day = s.days[d] ||= {};
      const lift = day[liftId] ||= {};
      if (score) lift[uid] = { ...score, at: now() };
      else delete lift[uid];
      if (!Object.keys(lift).length) delete day[liftId];
      if (!Object.keys(day).length) delete s.days[d];
      write(gid, liftFile(d), s);
    },
    pref(gid, uid) { return read(gid, 'prefs.json').users?.[uid] || null; },
    setPref(gid, uid, pref) {
      const p = read(gid, 'prefs.json');
      p.users ||= {};
      p.users[uid] = { ...(p.users[uid] || {}), ...pref };
      write(gid, 'prefs.json', p);
    },
    /** A deleted account: its results and its choice go, in every club. */
    removeUser(uid) {
      let gyms = [];
      try { gyms = fs.readdirSync(dir); } catch { return; }
      for (const g of gyms) {
        let names = [];
        try { names = fs.readdirSync(path.join(dir, g)); } catch { continue; }
        for (const n of names) {
          if (n !== 'prefs.json' && !n.startsWith('scores-') && !n.startsWith('lifts-')) continue;
          const doc = read(g, n);
          let changed = false;
          const drop = o => { if (o?.[uid]) { delete o[uid]; changed = true; } };
          if (n === 'prefs.json') drop(doc.users);
          else for (const [d, day] of Object.entries(doc.days || {})) {
            if (n.startsWith('lifts-')) for (const [id, lift] of Object.entries(day)) { drop(lift); if (!Object.keys(lift).length) delete day[id]; }
            else drop(day);
            if (!Object.keys(day).length) delete doc.days[d];
          }
          if (changed) write(g, n, doc);
        }
      }
    },
  };
}

/**
 * The routes. `org` is the org store, `userById` the account lookup. Budgets: 'club.read' and
 * 'club.write' (api/budgets.js). With `on()` false (TRAINERS off) they answer 404 'trainers-off'.
 */
export function clubRoutes({ json, readBody, readSession, userById, org, budgets, on, store }) {
  const guard = (budget, fn) => async (req, res) => {
    if (!on()) return json(res, 404, { error: 'trainers are off on this server', code: 'trainers-off' });
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    const wait = budgets.take(budget, user.id);
    if (wait) return json(res, 429, { error: 'slow down a little', code: 'rate-limited', retryAfter: wait }, { 'Retry-After': String(wait) });
    await fn(req, res, user);
  };
  const query = req => new URL(req.url, 'http://x').searchParams;
  const idOf = v => (typeof v === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(v) ? v : null);
  // The athlete's own date (their time zone) when it is within a day and a half of the server's.
  const todayOf = v => {
    const server = new Date().toISOString().slice(0, 10);
    return isISO(v) && Math.abs(Date.parse(v) - Date.parse(server)) <= 1.5 * DAY_MS ? v : server;
  };
  const coachOf = (gid, uid) => !!(org.staffOf(gid, uid, 'lead') || org.staffOf(gid, uid, 'trainer'));
  /** The user's place in a club: 'coach', 'member' or null (not in it, or the gym is closed). */
  const roleIn = (gid, uid) => {
    if (!gid || !org.activeGym(gid)) return null;
    if (coachOf(gid, uid)) return 'coach';
    return org.membership(gid, uid) ? 'member' : null;
  };
  const clubsOf = uid => {
    const o = org.get();
    const ids = new Set([
      ...o.staff.filter(s => s.userId === uid && !s.until && (s.role === 'lead' || s.role === 'trainer')).map(s => s.gymId),
      ...o.memberships.filter(m => m.userId === uid && !m.until).map(m => m.gymId),
    ]);
    return [...ids].filter(gid => roleIn(gid, uid)).map(gid => ({ id: gid, name: org.gym(gid).name, role: roleIn(gid, uid) }));
  };
  const person = uid => ({ id: uid, name: userById(uid)?.name || '' });
  const visible = (day, role) => day && (role === 'coach' || day.published);
  // A member sees the published days up to tomorrow (the night-before look); coaches see all.
  const shown = (day, role, today) => visible(day, role) && (role === 'coach' || day.d <= nextDay(today));
  const nextDay = d => new Date(Date.parse(d) + DAY_MS).toISOString().slice(0, 10);
  const strip = ({ by, at, ...day }) => day;

  return {
    /** The clubs this person is in, with today's session in each. */
    'GET /api/club': guard('club.read', async (req, res, user) => {
      const today = todayOf(query(req).get('today'));
      const clubs = clubsOf(user.id).map(c => {
        const day = store.day(c.id, today);
        const cycle = store.cycle(c.id);
        return { gym: { id: c.id, name: c.name }, role: c.role, public: store.pref(c.id, user.id)?.public !== false,
          cycle: cycle ? { start: cycle.start } : null, today: visible(day, c.role) ? strip({ d: today, ...day }) : null };
      });
      json(res, 200, { clubs, today });
    }),

    /** The programmed days between `from` and `to` (at most 62 days). */
    'GET /api/club/days': guard('club.read', async (req, res, user) => {
      const q = query(req);
      const gid = idOf(q.get('gym'));
      const role = roleIn(gid, user.id);
      if (!role) return json(res, 404, { error: 'no such club', code: 'not-found' });
      const from = q.get('from'), to = q.get('to');
      if (!isISO(from) || !isISO(to) || to < from || Date.parse(to) - Date.parse(from) > 62 * DAY_MS) return json(res, 400, { error: 'from and to, at most 62 days apart', code: 'bad-range' });
      const today = todayOf(q.get('today'));
      json(res, 200, { role, today, days: store.days(gid, from, to).filter(d => shown(d, role, today)).map(strip) });
    }),

    /** A coach writes a day, or clears it with `day: null`. */
    'POST /api/club/day': guard('club.write', async (req, res, user) => {
      const body = await readBody(req);
      const gid = idOf(body.gym);
      if (roleIn(gid, user.id) !== 'coach') return json(res, 404, { error: 'no such club', code: 'not-found' });
      if (!isISO(body.d)) return json(res, 400, { error: 'which day?', code: 'bad-day' });
      const day = body.day == null ? null : cleanDay(body.day);
      if (body.day != null && !day) return json(res, 400, { error: 'the day is empty', code: 'empty' });
      store.setDay(gid, body.d, day, user.id);
      json(res, 200, { ok: true, day: day ? { d: body.d, ...day } : null });
    }),

    /** A coach sets the day block 1 started (blocks of 4 weeks, the 4th a deload), or clears it with `start: null`. */
    'POST /api/club/cycle': guard('club.write', async (req, res, user) => {
      const body = await readBody(req);
      const gid = idOf(body.gym);
      if (roleIn(gid, user.id) !== 'coach') return json(res, 404, { error: 'no such club', code: 'not-found' });
      if (body.start != null && !isISO(body.start)) return json(res, 400, { error: 'which day?', code: 'bad-day' });
      store.setCycle(gid, body.start || null, user.id);
      json(res, 200, { ok: true, cycle: body.start ? { start: body.start } : null });
    }),

    /**
     * The day's results, the WOD's and each scored lift's: everyone's for a coach; for a member
     * their own and the ones others made public. With a benchmark, the asker's own earlier results
     * of it as well. A result given some other way than the day asks now is left out.
     */
    'GET /api/club/scores': guard('club.read', async (req, res, user) => {
      const q = query(req);
      const gid = idOf(q.get('gym'));
      const role = roleIn(gid, user.id);
      const d = q.get('d');
      if (!role || !isISO(d)) return json(res, 404, { error: 'no such club', code: 'not-found' });
      const today = todayOf(q.get('today'));
      const day = store.day(gid, d);
      if (!shown(day && { d, ...day }, role, today)) return json(res, 404, { error: 'nothing programmed that day', code: 'no-day' });
      // Results of people who left the club are not shown any more.
      const inClub = uid => !!roleIn(gid, uid) && !userById(uid)?.disabled;
      const seen = (all, type) => Object.entries(all || {})
        .filter(([uid, s]) => inClub(uid) && fits(s, type) && (uid === user.id || role === 'coach' || s.public))
        .map(([uid, s]) => ({ who: person(uid), mine: uid === user.id, ...s }));
      const scores = day.wod ? seen(store.scores(gid, d), day.wod.score) : [];
      const lifts = {};
      const liftScores = store.liftScores(gid, d);
      for (const l of day.strength?.lifts || []) lifts[l.id] = seen(liftScores[l.id], liftScoreOf(l));
      const skill = day.skill ? seen(liftScores.skill, day.skill.score) : [];
      // Accessory work and the session: yours only, coaches see them on your page.
      const own = k => (liftScores[k]?.[user.id] ? { mine: true, ...liftScores[k][user.id] } : null);
      const done = { acc: own('acc'), day: own('day') };
      let history = [];
      if (day.wod?.benchmark) {
        history = store.benchmarkDays(gid, day.wod.name).filter(x => x < d).map(x => {
          const s = store.scores(gid, x)[user.id];
          return s && fits(s, day.wod.score) ? { d: x, level: s.level, result: s.result } : null;
        }).filter(Boolean);
      }
      json(res, 200, { d, wod: day.wod || null, scores, lifts, skill, done, history });
    }),

    /**
     * Your result for the day's WOD, or with `part` a lift's id, for that lift. `public` false
     * keeps it between you and the club's coaches.
     */
    'POST /api/club/score': guard('club.write', async (req, res, user) => {
      const body = await readBody(req);
      const gid = idOf(body.gym);
      const role = roleIn(gid, user.id);
      if (!role || !isISO(body.d)) return json(res, 404, { error: 'no such club', code: 'not-found' });
      const today = todayOf(body.today);
      const day = store.day(gid, body.d);
      if (!visible(day, role) || body.d > today) return json(res, 404, { error: 'nothing to log that day', code: 'no-day' });
      const part = body.part == null || body.part === 'wod' ? 'wod' : idOf(body.part);
      const lift = PARTS.includes(part) ? null : (day.strength?.lifts || []).find(l => l.id === part);
      const there = { wod: !!day.wod, skill: !!day.skill, acc: !!day.accessory, day: true }[part] ?? !!lift;
      if (!there) return json(res, 400, { error: 'nothing to score there', code: 'no-wod' });
      const score = part === 'wod' ? cleanScore(body, day.wod) : part === 'skill' ? cleanScore(body, day.skill)
        : part === 'acc' || part === 'day' ? cleanDone(body) : cleanLiftScore(body, lift);
      if (!score) return json(res, 400, { error: 'no result', code: 'empty' });
      if (part === 'wod') store.setScore(gid, body.d, user.id, score);
      else store.setLiftScore(gid, body.d, part, user.id, score);
      // The choice is remembered for the next result (accessory work and the session are never shown).
      if (part !== 'acc' && part !== 'day') store.setPref(gid, user.id, { public: score.public });
      json(res, 200, { ok: true, score: { who: person(user.id), mine: true, ...score } });
    }),

    'POST /api/club/score/delete': guard('club.write', async (req, res, user) => {
      const body = await readBody(req);
      const gid = idOf(body.gym);
      if (!roleIn(gid, user.id) || !isISO(body.d)) return json(res, 404, { error: 'no such club', code: 'not-found' });
      const part = body.part == null || body.part === 'wod' ? 'wod' : idOf(body.part);
      if (!part) return json(res, 400, { error: 'which part?', code: 'bad-part' });
      if (part === 'wod') store.setScore(gid, body.d, user.id, null);
      else store.setLiftScore(gid, body.d, part, user.id, null);
      json(res, 200, { ok: true });
    }),
  };
}
