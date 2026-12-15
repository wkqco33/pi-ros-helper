import test from 'node:test';
import assert from 'node:assert/strict';
import { setTransport } from 'pi-helper-core';
import { diagnoseTf, parseTfEcho } from '../src/runtime/tf.ts';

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

test('diagnoseTf reports a timeout-killed transform as available', async () => {
  setTransport({
    id: 'tf-test',
    mapCwd: (cwd) => cwd,
    async exec() {
      return {
        code: null,
        stdout: '',
        stderr:
          'At time 12.5\n- Translation: [1.0, 0.0, 0.0]\n- Rotation: in Quaternion [0, 0, 0, 1]\n',
        timedOut: true,
        cancelled: false,
        truncated: false,
        durationMs: 1,
      };
    },
  });
  try {
    const report = await diagnoseTf(process.cwd(), 'map', 'base', undefined, 1000);
    assert.equal(report.available, true);
    assert.deepEqual(report.issues, []);
  } finally {
    setTransport(null);
  }
});

test('diagnoseTf surfaces a spawn failure as RosUnavailableError', async () => {
  setTransport({
    id: 'tf-missing',
    mapCwd: (cwd) => cwd,
    async exec() {
      return {
        code: null,
        stdout: '',
        stderr: 'spawn ros2 ENOENT',
        spawnErrorCode: 'ENOENT',
        timedOut: false,
        cancelled: false,
        truncated: false,
        durationMs: 1,
      };
    },
  });
  try {
    await assert.rejects(diagnoseTf(process.cwd(), 'map', 'base'), { name: 'RosUnavailableError' });
  } finally {
    setTransport(null);
  }
});
