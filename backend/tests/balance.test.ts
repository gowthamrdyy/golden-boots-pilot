import test from 'node:test';
import assert from 'node:assert/strict';
import { academyEmail } from '../src/comms/academyEmail.js';
import { weeklySlots } from '../src/schedule.js';
import { normalizeTrainingSlots } from '../src/agents/profileAgent.js';
import { trainingConflict } from '../src/agents/tutorMatchAgent.js';
test('one minute works, shorter or over three hours rejected', () => {
  const session = {
    start: '2099-01-01T12:00:00Z',
    end: '2099-01-01T12:01:00Z',
    weeks: 1,
  };
  assert.equal(weeklySlots(session).length, 1);
  for (const end of ['2099-01-01T12:00:59Z', '2099-01-01T15:01:00Z'])
    assert.throws(() => weeklySlots({ ...session, end }));
});
test('practice days protect local football time against one minute classes', () => {
  const slots = normalizeTrainingSlots(
    'MON 17:00-18:00, WED 18:00-19:00',
    'Asia/Kolkata',
  );
  assert.equal(slots.length, 2);
  assert.ok(
    trainingConflict(slots, '2026-12-21T11:30:00Z', '2026-12-21T11:31:00Z'),
  );
  assert.ok(
    !trainingConflict(slots, '2026-12-21T12:30:00Z', '2026-12-21T12:31:00Z'),
  );
});
test('mail retains fallback, escapes fields and provides form button', () => {
  const text =
    'Hello <test>\n\nStudent: A & B\nhttps://docs.google.com/forms/d/e/test/viewform';
  const result = academyEmail({ subject: 'Golden Boots | Coach', text });
  assert.equal(result.text, text);
  assert.match(result.html, /Complete assessment/);
  assert.match(result.html, /A &amp; B/);
  assert.doesNotMatch(result.html, /<test>/);
});
