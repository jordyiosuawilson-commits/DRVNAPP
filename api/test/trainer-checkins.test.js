// DRIVEN: the daily check-in as the coach reads it (api/trainers/projections.js). Only with the
// `checkins` category shared, never more than the answers, and the two flags the member list shows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize, project, checkinsOf, readCheckin } from '../trainers/projections.js';
import { CATEGORY_IDS, TRAINER_DEFAULTS, cleanScopes } from '../trainers/scopes.js';

const today = '2026-12-05';
const S = () => ({
  unit: 'kg', workouts: [], routines: [],
  dayForm: {
    '2026-12-05': { sleep: 1, energy: 2, sore: 4, stress: 4, _ts: 3 },
    '2026-12-04': { sleep: 4, energy: 4, sore: 2, pain: true, note: 'Left knee on box jumps', _ts: 2 },
    '2026-11-01': { sleep: 5, energy: 5, _ts: 1 },
    'not-a-day': { sleep: 3 },
    '2026-12-06': { sleep: 3, _ts: 4 }, // tomorrow: a clock ahead, not news yet
  },
});
const lv = (o = {}) => Object.fromEntries(CATEGORY_IDS.map(c => [c, o[c] || 'off']));

test('checkins is a category of its own, read only, on by default for a DRIVEN coach', () => {
  assert.ok(CATEGORY_IDS.includes('checkins'));
  assert.equal(cleanScopes({ checkins: 'apply' }).checkins, 'view');
  assert.equal(TRAINER_DEFAULTS.checkins, 'view');
  // 1:1 coaching: the coach writes the plan, and reads the session notes.
  assert.equal(TRAINER_DEFAULTS.plans, 'apply');
  assert.equal(TRAINER_DEFAULTS.notes, 'view');
});

test('a check-in is read back with its score, and a lone low answer is not a rough day', () => {
  assert.deepEqual(readCheckin({ sleep: 1, energy: 2, sore: 4, stress: 4 }), { sleep: 1, energy: 2, sore: 4, stress: 4, score: 1.75, rough: true });
  assert.equal(readCheckin({ sleep: 1 }).rough, false);
  assert.deepEqual(readCheckin({ pain: true, note: '  sore wrist  ' }), { pain: true, note: 'sore wrist', rough: false });
  assert.equal(readCheckin({ sleep: 9, pain: 'yes', note: '' }), null);
  assert.equal(readCheckin(null), null);
  assert.equal(readCheckin({ note: 'x'.repeat(400) }).note.length, 300);
});

test('checkinsOf keeps the window, newest first, and leaves out bad keys and future days', () => {
  assert.deepEqual(checkinsOf(S(), today, 60).map(c => c.d), ['2026-12-05', '2026-12-04', '2026-11-01']);
  assert.deepEqual(checkinsOf(S(), today, 2).map(c => c.d), ['2026-12-05', '2026-12-04']);
  assert.deepEqual(checkinsOf({}, today), []);
});

test('nothing about check-ins without the category', () => {
  const sum = summarize(S(), lv({ metrics: 'view' }), { today });
  assert.equal(sum.checkin, undefined);
  assert.ok(!sum.flags.some(f => f.kind === 'rough' || f.kind === 'pain'));
  const p = project(S(), lv({ metrics: 'view', workouts: 'view' }), { today });
  assert.equal(p.checkins, undefined);
});

test('with it: the latest check-in, a rough-day flag and a pain flag', () => {
  const sum = summarize(S(), lv({ checkins: 'view' }), { today });
  assert.deepEqual(sum.checkin, { d: '2026-12-05', score: 1.75, rough: true });
  assert.deepEqual(sum.flags.find(f => f.kind === 'rough'), { kind: 'rough', d: '2026-12-05', score: 1.75 });
  assert.deepEqual(sum.flags.find(f => f.kind === 'pain'), { kind: 'pain', d: '2026-12-04' });
  const p = project(S(), lv({ checkins: 'view' }), { today });
  assert.equal(p.checkins.days.length, 3);
  assert.equal(p.checkins.days[1].note, 'Left knee on box jumps');
  assert.ok(p.shared.includes('checkins'));
});

test('an old rough day or old pain is history, not a flag', () => {
  const sum = summarize(S(), lv({ checkins: 'view' }), { today: '2026-12-09' });
  assert.ok(!sum.flags.some(f => f.kind === 'rough' || f.kind === 'pain'));
  assert.equal(sum.checkin, null);
});
