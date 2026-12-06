/* DRIVEN: club programming (club.js), what is kept of a day and a result, the store, and end to
   end against the real server.js: the gym lead writes a day (a draft first), members see it once
   published, log results at a scaling level, and the leaderboard shows only what each chose to
   make public, while the coach sees everything. A benchmark brings back your earlier results. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';
import { cleanDay, cleanScore, cleanLiftScore, cleanDone, createClubStore } from '../club.js';

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = crypto.randomBytes(32).toString('hex');
const mint = uid => {
  const payload = `${uid}:${Date.now() + 86400000}:0`;
  return payload + '.' + crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
};
const USERS = [
  { id: 'u_admin', name: 'Jordy', admin: true, owner: true },
  { id: 'u_kai', name: 'Kai' },
  { id: 'u_mia', name: 'Mia' },
  { id: 'u_tim', name: 'Tim' },
];
const iso = d => d.toISOString().slice(0, 10);
const today = iso(new Date());
const daysAgo = n => iso(new Date(Date.now() - n * 86400000));

const FRAN_LIKE = {
  title: 'Heavy Friday',
  warmup: '3 rounds: 10 air squats, 10 PVC pass-throughs, 200 m row',
  strength: { lifts: [{ ex: '0043', name: 'Back squat', rows: [{ sets: 5, reps: 3, pct: 80 }, { sets: 1, reps: 1, pct: 90 }] }], note: 'Rest 2 min' },
  wod: { name: 'Twenty-One', benchmark: true, format: 'fortime', min: 10, score: 'time',
    levels: { rxplus: '21-15-9 thrusters 50/35 kg, chest-to-bar pull-ups', rx: '21-15-9 thrusters 43/30 kg, pull-ups', int: '21-15-9 thrusters 35/25 kg, jumping pull-ups', sc: '15-12-9 thrusters 20/15 kg, ring rows' } },
  accessory: '3 × 12 GHD sit-ups',
};

test('what is kept of a day', () => {
  assert.equal(cleanDay({}), null);
  assert.equal(cleanDay({ wod: { levels: {} } }), null);
  const d = cleanDay({ ...FRAN_LIKE, published: false, extra: 'x', wod: { ...FRAN_LIKE.wod, format: 'nope', team: 2, levels: { ...FRAN_LIKE.wod.levels, rxx: 'no' } } });
  assert.equal(d.published, false);
  assert.equal(d.extra, undefined);
  assert.equal(d.wod.format, 'other');
  assert.equal(d.wod.team, 2);
  assert.deepEqual(Object.keys(d.wod.levels), ['rxplus', 'rx', 'int', 'sc']);
  assert.deepEqual(d.strength.lifts[0].rows, [{ sets: 5, reps: 3, pct: 80 }, { sets: 1, reps: 1, pct: 90 }]);
  // A lift needs an exercise or a name; a silly percentage is dropped, not clamped.
  const [clean] = cleanDay({ strength: { lifts: [{}, { name: 'Clean', rows: [{ sets: 3, reps: 2, pct: 900 }] }] } }).strength.lifts;
  assert.deepEqual({ ...clean, id: 'x' }, { id: 'x', name: 'Clean', rows: [{ sets: 3, reps: 2 }] });
  assert.equal(cleanDay({ warmup: 'Jog' }).published, true);
});

test('a lift keeps its id and what members log for it; ids are made, and never shared', () => {
  const lifts = cleanDay({ strength: { lifts: [
    { id: 'lsq', ex: '0043', score: 'load', rows: [] },
    { id: 'lsq', name: 'Press', score: 'pct', rows: [] },
    { id: 'bad id!', name: 'Pull-ups', score: 'reps', rows: [] },
    { name: 'Row', score: 'time', rows: [] },
  ] } }).strength.lifts;
  assert.equal(lifts[0].id, 'lsq');
  assert.notEqual(lifts[1].id, 'lsq');
  assert.match(lifts[2].id, /^l[0-9a-f]{8}$/);
  assert.deepEqual(lifts.map(l => l.score), ['load', 'pct', 'reps', undefined]);
  assert.equal(new Set(lifts.map(l => l.id)).size, 4);
});

test('a WOD keeps how to score it, unless it is not scored', () => {
  const wod = x => cleanDay({ wod: { levels: { rx: 'Row' }, ...x } }).wod;
  assert.equal(wod({ score: 'cal', scoreNote: ' Total calories, all 5 rounds ' }).scoreNote, 'Total calories, all 5 rounds');
  assert.equal(wod({ score: 'none', scoreNote: 'Anything' }).scoreNote, undefined);
  assert.equal(wod({ score: 'tonnage' }).score, 'none');
  assert.equal(wod({ score: 'hold', scoreNote: 'x'.repeat(300) }).scoreNote.length, 120);
});

test('what is kept of a result, by the way the WOD is scored', () => {
  const wod = s => ({ score: s, team: 0 });
  assert.deepEqual(cleanScore({ level: 'rx', result: { sec: 245 } }, wod('time')), { level: 'rx', type: 'time', result: { sec: 245 }, public: true });
  assert.deepEqual(cleanScore({ level: 'sc', result: { capped: true, reps: 81 }, public: false }, wod('time')).result, { capped: true, reps: 81 });
  assert.deepEqual(cleanScore({ result: { rounds: 7, reps: 12 } }, wod('rounds')).result, { rounds: 7, reps: 12 });
  assert.equal(cleanScore({ result: { rounds: 0, reps: 0 } }, wod('rounds')), null);
  assert.deepEqual(cleanScore({ result: { kg: 102.5 } }, wod('load')).result, { kg: 102.5 });
  assert.deepEqual(cleanScore({ result: {} }, wod('none')).result, { done: true });
  assert.equal(cleanScore({ level: 'elite', result: { reps: 40 } }, wod('reps')).level, 'rx');
  // Team names only for a team WOD.
  assert.equal(cleanScore({ result: { sec: 300 }, team: 'with Mia' }, wod('time')).team, undefined);
  assert.equal(cleanScore({ result: { sec: 300 }, team: 'with Mia' }, { score: 'time', team: 2 }).team, 'with Mia');
});

test('every other way a result can be given', () => {
  const r = (type, result) => cleanScore({ result }, { score: type })?.result ?? null;
  assert.deepEqual(r('completed', { rounds: 14 }), { rounds: 14 });
  assert.equal(r('completed', { rounds: 0 }), null);
  assert.deepEqual(r('pct', { pct: 82.5, kg: 105 }), { pct: 82.5, kg: 105 });
  assert.deepEqual(r('pct', { pct: 85 }), { pct: 85 });
  assert.equal(r('pct', { pct: 900 }), null);
  assert.deepEqual(r('cal', { cal: 63.4 }), { cal: 63 });
  assert.deepEqual(r('dist', { m: 2150 }), { m: 2150 });
  assert.equal(r('dist', { m: -5 }), null);
  assert.deepEqual(r('hold', { sec: 95 }), { sec: 95 });
  assert.equal(r('hold', { capped: true }), null);
  assert.deepEqual(r('points', { pts: 87.5 }), { pts: 87.5 });
  assert.equal(r('points', { pts: 0 }), null);
  // A lift is scored the way its coach asked, with no level and no team; by its weight when they did not say.
  const lift = { id: 'l1', score: 'load' };
  assert.deepEqual(cleanLiftScore({ level: 'rx', team: 'x', result: { kg: 140 }, public: false }, lift), { type: 'load', result: { kg: 140 }, public: false });
  assert.deepEqual(cleanLiftScore({ result: { kg: 140 } }, { id: 'l2' }), { type: 'load', result: { kg: 140 }, public: true });
  assert.equal(cleanLiftScore({ result: { reps: 0 } }, { id: 'l3', score: 'reps' }), null);
});

test('the load of every set, how it felt, and things only marked done', () => {
  const lift = { id: 'l1' };
  // The best set is the result; a missed set is a 0, junk is dropped.
  assert.deepEqual(cleanLiftScore({ result: { sets: [100, 102.5, 105, 0, 'x', 105] } }, lift).result, { kg: 105, sets: [100, 102.5, 105, 0, 105] });
  assert.deepEqual(cleanLiftScore({ result: { kg: 90, sets: [0, 0] } }, lift).result, { kg: 90 });
  assert.equal(cleanLiftScore({ result: { sets: [0] } }, lift), null);
  assert.equal(cleanLiftScore({ result: { sets: Array(40).fill(60) } }, lift).result.sets.length, 30);
  // RPE 1 to 10, and the note says how it felt.
  const s = cleanScore({ result: { sec: 300 }, rpe: 8.4, note: ' Spicy by round 3 ' }, { score: 'time' });
  assert.equal(s.rpe, 8);
  assert.equal(s.note, 'Spicy by round 3');
  assert.equal(cleanScore({ result: { sec: 300 }, rpe: 11 }, { score: 'time' }).rpe, undefined);
  assert.equal(cleanLiftScore({ result: { kg: 100 }, rpe: 9 }, lift).rpe, 9);
  assert.deepEqual(cleanDone({ rpe: 6, public: true, result: { kg: 1 } }), { type: 'none', result: { done: true }, public: false, rpe: 6 });
  assert.equal(cleanDone(null), null);
});

test('the pieces of a day: gymnastics, coach notes, how strength is done, a recovery day', () => {
  const d = cleanDay({
    title: 'Heavy lower + engine',
    strength: { format: 'build', rest: 120, min: 15, every: 90, lifts: [{ id: 'skill', name: 'Back squat', rows: [{ sets: 1, reps: 1 }] }, { id: 'wod', name: 'Front squat', rows: [] }] },
    skill: { name: 'Strict pull-ups', format: 'emom', every: 60, min: 10, score: 'reps', note: 'Strict, no kip', levels: { rx: '5 strict pull-ups', sc: '5 ring rows' } },
    wod: { format: 'onoff', work: 180, rest: 60, rounds: 4, score: 'cal', note: 'Should feel spicy by round 3', levels: { rx: '15 WB 9/6 kg, 12 T2B, max cal row' } },
    accessory: '3 × 12 GHD sit-ups, then 5 min couch stretch',
  });
  assert.equal(d.title, 'Heavy lower + engine');
  assert.deepEqual({ ...d.strength, lifts: d.strength.lifts.length }, { lifts: 2, format: 'build', rest: 120, min: 15 });
  // A lift never takes the id of another part.
  assert.ok(d.strength.lifts.every(l => /^l[0-9a-f]{8}$/.test(l.id)));
  assert.deepEqual(d.skill, { format: 'emom', score: 'reps', levels: { rx: '5 strict pull-ups', sc: '5 ring rows' }, name: 'Strict pull-ups', note: 'Strict, no kip', min: 10, every: 60 });
  assert.deepEqual([d.wod.format, d.wod.work, d.wod.rest, d.wod.rounds, d.wod.note], ['onoff', 180, 60, 4, 'Should feel spicy by round 3']);
  assert.equal(cleanDay({ wod: { format: 'chipper', levels: { rx: '50-40-30-20-10' } } }).wod.format, 'chipper');
  assert.equal(cleanDay({ strength: { format: 'emom', every: 90, lifts: [{ name: 'Clean', rows: [] }] } }).strength.every, 90);
  assert.equal(cleanDay({ strength: { format: 'sets', lifts: [{ name: 'Clean', rows: [] }] } }).strength.format, undefined);
  // A recovery day, with its line or none.
  assert.deepEqual(cleanDay({ recovery: { text: ' Zone 2 run 30-45 min ' } }), { recovery: { text: 'Zone 2 run 30-45 min' }, published: true });
  assert.deepEqual(cleanDay({ recovery: {} }), { recovery: {}, published: true });
  assert.equal(cleanDay({ recovery: 'yes' }), null);
});

test('the store: days, results by month, and a deleted account', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'club-'));
  try {
    const s = createClubStore({ dir });
    s.setDay('g1', '2026-11-30', cleanDay(FRAN_LIKE), 'u_admin');
    s.setDay('g1', '2026-12-04', cleanDay(FRAN_LIKE), 'u_admin');
    s.setDay('g1', '2026-12-05', cleanDay({ warmup: 'Jog' }), 'u_admin');
    assert.deepEqual(s.days('g1', '2026-12-01', '2026-12-31').map(d => d.d), ['2026-12-04', '2026-12-05']);
    assert.deepEqual(s.benchmarkDays('g1', ' twenty-one '), ['2026-11-30', '2026-12-04']);
    s.setScore('g1', '2026-11-30', 'u_kai', { level: 'rx', result: { sec: 300 }, public: true });
    s.setScore('g1', '2026-12-04', 'u_kai', { level: 'rx', result: { sec: 280 }, public: true });
    s.setScore('g1', '2026-12-04', 'u_mia', { level: 'int', result: { sec: 260 }, public: false });
    s.setPref('g1', 'u_kai', { public: false });
    s.setLiftScore('g1', '2026-12-04', 'lsq', 'u_kai', { type: 'load', result: { kg: 140 }, public: true });
    s.setLiftScore('g1', '2026-12-04', 'lsq', 'u_mia', { type: 'load', result: { kg: 90 }, public: true });
    s.setLiftScore('g1', '2026-12-04', 'lpr', 'u_kai', { type: 'load', result: { kg: 60 }, public: true });
    assert.ok(fs.existsSync(path.join(dir, 'g1', 'scores-2026-11.json')));
    assert.ok(fs.existsSync(path.join(dir, 'g1', 'lifts-2026-12.json')));
    s.removeUser('u_kai');
    const again = createClubStore({ dir });
    assert.deepEqual(again.liftScores('g1', '2026-12-04'), { lsq: { u_mia: { type: 'load', result: { kg: 90 }, public: true, at: again.liftScores('g1', '2026-12-04').lsq.u_mia.at } } });
    assert.deepEqual(Object.keys(again.scores('g1', '2026-12-04')), ['u_mia']);
    assert.deepEqual(again.scores('g1', '2026-11-30'), {});
    assert.equal(again.pref('g1', 'u_kai'), null);
    s.setDay('g1', '2026-12-05', null);
    assert.equal(createClubStore({ dir }).day('g1', '2026-12-05'), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

async function start(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-club-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({ users: USERS.map(u => ({ ...u, created: new Date().toISOString() })), creds: [], subs: [], invites: [] }));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN: 'http://localhost:8080', RP_ID: 'localhost', TRAINERS: 'on' }
  });
  const h = { log: '' };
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

test('the club: a coach programs, members log, the leaderboard keeps private results private', async t => {
  const { call } = await start(t);
  // Jordy opens the Pro Club as its lead; Kai and Mia join with the gym code, Tim does not.
  const gym = (await call('u_admin', 'POST', '/api/admin/gyms/new', { name: 'DRIVEN Pro Club' })).body.gym;
  assert.equal((await call('u_admin', 'POST', '/api/admin/gyms/staff', { gymId: gym.id, userId: 'u_admin', role: 'lead', on: true })).status, 200);
  const { code } = (await call('u_admin', 'POST', '/api/gym/code', { gymId: gym.id })).body;
  for (const who of ['u_kai', 'u_mia']) {
    const pv = (await call(who, 'POST', '/api/sharing/code', { code })).body;
    assert.equal((await call(who, 'POST', '/api/sharing/connect', { code, consent: pv.consent, lang: 'en' })).status, 200);
  }
  const clubs = (await call('u_kai', 'GET', `/api/club?today=${today}`)).body.clubs;
  assert.deepEqual(clubs.map(c => [c.gym.name, c.role, c.today]), [['DRIVEN Pro Club', 'member', null]]);
  assert.equal((await call('u_admin', 'GET', `/api/club?today=${today}`)).body.clubs[0].role, 'coach');
  assert.deepEqual((await call('u_tim', 'GET', '/api/club')).body.clubs, []);

  // Only a coach writes; a draft is the coach's alone.
  assert.equal((await call('u_kai', 'POST', '/api/club/day', { gym: gym.id, d: today, day: FRAN_LIKE })).status, 404);
  assert.equal((await call('u_admin', 'POST', '/api/club/day', { gym: gym.id, d: today, day: { ...FRAN_LIKE, published: false } })).status, 200);
  assert.equal((await call('u_kai', 'GET', `/api/club?today=${today}`)).body.clubs[0].today, null);
  assert.equal((await call('u_admin', 'GET', `/api/club?today=${today}`)).body.clubs[0].today.wod.name, 'Twenty-One');
  assert.equal((await call('u_kai', 'POST', '/api/club/score', { gym: gym.id, d: today, today, result: { sec: 300 } })).status, 404);

  // Published, and the same benchmark a week ago, when Kai did it in 5:20.
  assert.equal((await call('u_admin', 'POST', '/api/club/day', { gym: gym.id, d: today, day: FRAN_LIKE })).status, 200);
  assert.equal((await call('u_admin', 'POST', '/api/club/day', { gym: gym.id, d: daysAgo(7), day: FRAN_LIKE })).status, 200);
  // A day far ahead stays the coach's until the night before.
  assert.equal((await call('u_admin', 'POST', '/api/club/day', { gym: gym.id, d: iso(new Date(Date.now() + 3 * 86400000)), day: { warmup: 'Secret' } })).status, 200);
  const range = `from=${daysAgo(10)}&to=${iso(new Date(Date.now() + 5 * 86400000))}&today=${today}`;
  assert.deepEqual((await call('u_kai', 'GET', `/api/club/days?gym=${gym.id}&${range}`)).body.days.map(d => d.d), [daysAgo(7), today]);
  assert.equal((await call('u_admin', 'GET', `/api/club/days?gym=${gym.id}&${range}`)).body.days.length, 3);
  assert.equal((await call('u_kai', 'GET', `/api/club/days?gym=${gym.id}&from=2026-01-01&to=2026-12-31`)).status, 400);
  assert.equal((await call('u_tim', 'GET', `/api/club/days?gym=${gym.id}&${range}`)).status, 404);

  assert.equal((await call('u_kai', 'POST', '/api/club/score', { gym: gym.id, d: daysAgo(7), today, level: 'rx', result: { sec: 320 } })).status, 200);
  // Today: Kai public at Rx, Mia keeps hers private.
  let r = await call('u_kai', 'POST', '/api/club/score', { gym: gym.id, d: today, today, level: 'rx', result: { sec: 290 }, note: 'Unbroken thrusters' });
  assert.equal(r.status, 200);
  assert.equal(r.body.score.public, true);
  r = await call('u_mia', 'POST', '/api/club/score', { gym: gym.id, d: today, today, level: 'int', result: { capped: true, reps: 80 }, public: false });
  assert.equal(r.body.score.public, false);
  assert.equal((await call('u_mia', 'GET', `/api/club?today=${today}`)).body.clubs[0].public, false);
  assert.equal((await call('u_kai', 'POST', '/api/club/score', { gym: gym.id, d: today, today, result: {} })).status, 400);

  const kai = (await call('u_kai', 'GET', `/api/club/scores?gym=${gym.id}&d=${today}&today=${today}`)).body;
  assert.deepEqual(kai.scores.map(s => s.who.name), ['Kai']);
  assert.deepEqual(kai.history, [{ d: daysAgo(7), level: 'rx', result: { sec: 320 } }]);
  // Looking back at last week's Fran, today's later try is not its "best before".
  assert.deepEqual((await call('u_kai', 'GET', `/api/club/scores?gym=${gym.id}&d=${daysAgo(7)}&today=${today}`)).body.history, []);
  const mia = (await call('u_mia', 'GET', `/api/club/scores?gym=${gym.id}&d=${today}&today=${today}`)).body;
  assert.deepEqual(mia.scores.map(s => [s.who.name, s.mine]).sort(), [['Kai', false], ['Mia', true]]);
  const coach = (await call('u_admin', 'GET', `/api/club/scores?gym=${gym.id}&d=${today}&today=${today}`)).body;
  assert.deepEqual(coach.scores.map(s => s.who.name).sort(), ['Kai', 'Mia']);
  assert.equal((await call('u_tim', 'GET', `/api/club/scores?gym=${gym.id}&d=${today}`)).status, 404);

  // Taken back, and gone.
  assert.equal((await call('u_kai', 'POST', '/api/club/score/delete', { gym: gym.id, d: today })).status, 200);
  assert.deepEqual((await call('u_admin', 'GET', `/api/club/scores?gym=${gym.id}&d=${today}&today=${today}`)).body.scores.map(s => s.who.name), ['Mia']);

  // Mia leaves the club: her result is not shown any more, and the club is gone from her list.
  assert.equal((await call('u_mia', 'POST', '/api/sharing/leave', { gymId: gym.id })).status, 200);
  assert.deepEqual((await call('u_admin', 'GET', `/api/club/scores?gym=${gym.id}&d=${today}&today=${today}`)).body.scores, []);
  assert.deepEqual((await call('u_mia', 'GET', '/api/club')).body.clubs, []);
  assert.equal((await call(null, 'GET', '/api/club')).status, 401);
});

test('a lift scored on its own leaderboard, and a WOD whose scoring changes after results are in', async t => {
  const { call } = await start(t);
  const gym = (await call('u_admin', 'POST', '/api/admin/gyms/new', { name: 'DRIVEN Pro Club' })).body.gym;
  await call('u_admin', 'POST', '/api/admin/gyms/staff', { gymId: gym.id, userId: 'u_admin', role: 'lead', on: true });
  const { code } = (await call('u_admin', 'POST', '/api/gym/code', { gymId: gym.id })).body;
  for (const who of ['u_kai', 'u_mia']) {
    const pv = (await call(who, 'POST', '/api/sharing/code', { code })).body;
    await call(who, 'POST', '/api/sharing/connect', { code, consent: pv.consent, lang: 'en' });
  }
  const day = {
    strength: { lifts: [
      { ex: '0043', score: 'load', rows: [{ sets: 1, reps: 1 }] },
      { name: 'Strict press', rows: [{ sets: 5, reps: 5, pct: 70 }] },
    ] },
    wod: { name: 'Row', format: 'intervals', work: 60, rest: 60, rounds: 5, score: 'cal', scoreNote: 'Total calories', levels: { rx: 'Row hard' } },
  };
  const saved = (await call('u_admin', 'POST', '/api/club/day', { gym: gym.id, d: today, day })).body.day;
  const [squat, press] = saved.strength.lifts;
  assert.match(squat.id, /^l[0-9a-f]{8}$/);
  assert.equal(saved.wod.scoreNote, 'Total calories');

  // The squat takes a weight; the press, which the coach did not score, the weight of each set.
  assert.equal((await call('u_kai', 'POST', '/api/club/score', { gym: gym.id, d: today, today, part: squat.id, result: { kg: 142.5 } })).status, 200);
  assert.equal((await call('u_mia', 'POST', '/api/club/score', { gym: gym.id, d: today, today, part: squat.id, result: { kg: 95 }, public: false })).status, 200);
  assert.equal((await call('u_kai', 'POST', '/api/club/score', { gym: gym.id, d: today, today, part: press.id, result: { sets: [50, 52.5, 55, 55, 55] }, rpe: 8 })).status, 200);
  assert.equal((await call('u_kai', 'POST', '/api/club/score', { gym: gym.id, d: today, today, part: 'lnope', result: { kg: 60 } })).status, 400);
  assert.equal((await call('u_kai', 'POST', '/api/club/score', { gym: gym.id, d: today, today, part: 'skill', result: { reps: 5 } })).status, 400);
  assert.equal((await call('u_kai', 'POST', '/api/club/score', { gym: gym.id, d: today, today, result: { cal: 88 } })).status, 200);

  let kai = (await call('u_kai', 'GET', `/api/club/scores?gym=${gym.id}&d=${today}&today=${today}`)).body;
  assert.deepEqual(Object.keys(kai.lifts), [squat.id, press.id]);
  assert.deepEqual(kai.lifts[press.id].map(s => [s.result.kg, s.result.sets.length, s.rpe]), [[55, 5, 8]]);
  assert.deepEqual(kai.lifts[squat.id].map(s => [s.who.name, s.result.kg]), [['Kai', 142.5]]);
  assert.deepEqual(kai.scores.map(s => s.result), [{ cal: 88 }]);
  const coach = (await call('u_admin', 'GET', `/api/club/scores?gym=${gym.id}&d=${today}&today=${today}`)).body;
  assert.deepEqual(coach.lifts[squat.id].map(s => s.who.name).sort(), ['Kai', 'Mia']);

  // The coach makes it a distance instead: the calories logged before are left out until logged again.
  await call('u_admin', 'POST', '/api/club/day', { gym: gym.id, d: today, day: { ...saved, wod: { ...saved.wod, score: 'dist' } } });
  kai = (await call('u_kai', 'GET', `/api/club/scores?gym=${gym.id}&d=${today}&today=${today}`)).body;
  assert.deepEqual(kai.scores, []);
  assert.deepEqual(kai.lifts[squat.id].map(s => s.who.name), ['Kai']);
  assert.equal((await call('u_kai', 'POST', '/api/club/score', { gym: gym.id, d: today, today, result: { m: 1450 } })).status, 200);

  // Taking back the lift leaves the WOD alone.
  assert.equal((await call('u_kai', 'POST', '/api/club/score/delete', { gym: gym.id, d: today, part: squat.id })).status, 200);
  kai = (await call('u_kai', 'GET', `/api/club/scores?gym=${gym.id}&d=${today}&today=${today}`)).body;
  assert.deepEqual(kai.lifts[squat.id], []);
  assert.deepEqual(kai.scores.map(s => s.result), [{ m: 1450 }]);
});

test('a day of pieces: block weeks, gymnastics on its own board, accessory work and the session done, kept to yourself', async t => {
  const { call } = await start(t);
  const gym = (await call('u_admin', 'POST', '/api/admin/gyms/new', { name: 'DRIVEN Pro Club' })).body.gym;
  await call('u_admin', 'POST', '/api/admin/gyms/staff', { gymId: gym.id, userId: 'u_admin', role: 'lead', on: true });
  const { code } = (await call('u_admin', 'POST', '/api/gym/code', { gymId: gym.id })).body;
  for (const who of ['u_kai', 'u_mia']) {
    const pv = (await call(who, 'POST', '/api/sharing/code', { code })).body;
    await call(who, 'POST', '/api/sharing/connect', { code, consent: pv.consent, lang: 'en' });
  }
  const clubs = async who => (await call(who, 'GET', `/api/club?today=${today}`)).body.clubs;

  // Block 1 starts when the coach says; only a coach can say it.
  assert.equal((await clubs('u_kai'))[0].cycle, null);
  assert.equal((await call('u_kai', 'POST', '/api/club/cycle', { gym: gym.id, start: daysAgo(14) })).status, 404);
  assert.equal((await call('u_admin', 'POST', '/api/club/cycle', { gym: gym.id, start: 'soon' })).status, 400);
  assert.equal((await call('u_admin', 'POST', '/api/club/cycle', { gym: gym.id, start: daysAgo(14) })).status, 200);
  assert.deepEqual((await clubs('u_kai'))[0].cycle, { start: daysAgo(14) });

  await call('u_admin', 'POST', '/api/club/day', { gym: gym.id, d: today, day: {
    title: 'Heavy lower + engine',
    skill: { name: 'Strict pull-ups', format: 'emom', min: 10, score: 'reps', levels: { rx: '5 strict pull-ups', sc: '5 ring rows' } },
    wod: { format: 'amrap', min: 16, score: 'rounds', levels: { rx: '10 T2B, 15 WB 9/6 kg' } },
    accessory: '3 × 12 GHD sit-ups',
  } });
  await call('u_admin', 'POST', '/api/club/day', { gym: gym.id, d: daysAgo(1), day: { recovery: { text: 'Zone 2 run 30-45 min' } } });

  assert.equal((await call('u_kai', 'POST', '/api/club/score', { gym: gym.id, d: today, today, part: 'skill', level: 'rx', result: { reps: 52 }, rpe: 7 })).status, 200);
  assert.equal((await call('u_mia', 'POST', '/api/club/score', { gym: gym.id, d: today, today, part: 'skill', level: 'sc', result: { reps: 60 } })).status, 200);
  assert.equal((await call('u_kai', 'POST', '/api/club/score', { gym: gym.id, d: today, today, part: 'acc', public: true, note: 'Abs on fire' })).status, 200);
  assert.equal((await call('u_kai', 'POST', '/api/club/score', { gym: gym.id, d: today, today, part: 'day', rpe: 8 })).status, 200);
  assert.equal((await call('u_kai', 'POST', '/api/club/score', { gym: gym.id, d: daysAgo(1), today, part: 'day' })).status, 200);
  // A day with no accessory work has none to mark done.
  assert.equal((await call('u_kai', 'POST', '/api/club/score', { gym: gym.id, d: daysAgo(1), today, part: 'acc' })).status, 400);

  const kai = (await call('u_kai', 'GET', `/api/club/scores?gym=${gym.id}&d=${today}&today=${today}`)).body;
  // Gymnastics ranks by level first, like the WOD.
  assert.deepEqual(kai.skill.map(s => [s.who.name, s.level, s.result.reps]).sort(), [['Kai', 'rx', 52], ['Mia', 'sc', 60]]);
  assert.equal(kai.done.acc.public, false);
  assert.equal(kai.done.acc.note, 'Abs on fire');
  assert.equal(kai.done.day.rpe, 8);
  const mia = (await call('u_mia', 'GET', `/api/club/scores?gym=${gym.id}&d=${today}&today=${today}`)).body;
  assert.deepEqual(mia.done, { acc: null, day: null });
  // Remembering the choice is for leaderboards: marking the session done did not make Kai private.
  assert.equal((await clubs('u_kai'))[0].public, true);
  assert.equal((await call('u_kai', 'POST', '/api/club/score/delete', { gym: gym.id, d: today, part: 'day' })).status, 200);
  assert.equal((await call('u_kai', 'GET', `/api/club/scores?gym=${gym.id}&d=${today}&today=${today}`)).body.done.day, null);
  const rest = (await call('u_kai', 'GET', `/api/club/days?gym=${gym.id}&from=${daysAgo(1)}&to=${daysAgo(1)}&today=${today}`)).body.days[0];
  assert.deepEqual(rest.recovery, { text: 'Zone 2 run 30-45 min' });
});
