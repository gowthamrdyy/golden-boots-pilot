import test from 'node:test';
import assert from 'node:assert/strict';
import { weeklySlots, overlaps } from '../src/schedule.js';
const a = {
  start: '2099-01-01T12:00:00Z',
  end: '2099-01-01T13:00:00Z',
  weeks: 4,
};
const slots = weeklySlots(a);
test('weekly proposal dates', () => {
  assert.equal(slots.length, 4);
  assert.equal(slots[3]?.start, '2099-01-22T12:00:00.000Z');
});
test('past and excessive requests', () => {
  assert.throws(() => weeklySlots({ ...a, weeks: 9 }));
  assert.throws(() =>
    weeklySlots({
      ...a,
      start: '2000-01-01T12:00:00Z',
      end: '2000-01-01T13:00:00Z',
    }),
  );
});
test('collision on last date for either participant', () => {
  const b = {
    player_id: 'p',
    tutor_id: 't',
    proposed_start: slots[3]?.start,
    proposed_end: slots[3]?.end,
  };
  assert.ok(overlaps(b, slots, 'p', 'other'));
  assert.ok(overlaps(b, slots, 'other', 't'));
  assert.ok(!overlaps(b, slots, 'other', 'other'));
  assert.ok(!overlaps({ ...b, expires_at: '2000-01-01' }, slots, 'p', 't'));
});
