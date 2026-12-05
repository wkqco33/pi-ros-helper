import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTfEcho } from '../src/runtime/tf.ts';

test('parseTfEcho treats a printed transform as available even after a timeout kill', () => {
  const out =
    'At time 12.5\n- Translation: [1.0, 0.0, 0.0]\n- Rotation: in Quaternion [0, 0, 0, 1]';
  assert.deepEqual(parseTfEcho(out, true), { available: true, issues: [] });
});

test('parseTfEcho reports missing frames and empty timeouts', () => {
  assert.equal(
    parseTfEcho('Invalid frame ID "x" passed to canTransform - frame does not exist').available,
    false,
  );
  const timeout = parseTfEcho('', true);
  assert.equal(timeout.available, false);
  assert.match(timeout.issues[0]!, /timeout/);
});

test('parseTfEcho lets a printed transform win over an earlier warm-up warning', () => {
  const out =
    'Waiting for transform map -> base: Invalid frame ID "map" - frame does not exist\nAt time 3.0\n- Translation: [0, 0, 0]';
  assert.deepEqual(parseTfEcho(out, true), { available: true, issues: [] });
});
