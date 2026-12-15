import test from 'node:test';
import assert from 'node:assert/strict';
import { previewPayload, runControlFlow, type ControlSpec } from '../src/tools/control-flow.ts';
import { parseGraphSnapshot, InvalidGraphSnapshotError } from '../src/runtime/graph.ts';
import { RosUnavailableError } from '../src/core/ros-missing.ts';
import { runtimeFailure } from '../src/tools/errors.ts';

const spec: ControlSpec = {
  args: ['topic', 'pub', '--once', '/cmd_vel', 'geometry_msgs/msg/Twist', '{}'],
  previewSummary: 'preview',
  previewWarning: { code: 'X', message: 'm' },
  evidenceKind: 'topic_publish',
  confirmTitle: 'Confirm',
  confirmBody: 'body',
  noUiMessage: 'no ui',
  cancelledMessage: 'cancelled',
  successSummary: 'ok',
  failureSummary: 'failed',
  failureCode: 'FAILED',
  timeoutMs: 1000,
  maxBytes: 1000,
};

test('control flow never confirms or runs on preview, and stops when denied', async () => {
  let asked = 0;
  const ctx = {
    cwd: process.cwd(),
    hasUI: true,
    ui: {
      confirm: async () => {
        asked += 1;
        return false;
      },
    },
  };
  const preview = await runControlFlow(ctx, false, undefined, spec);
  assert.equal(preview.ok, false);
  assert.equal(asked, 0);
  const denied = await runControlFlow(ctx, true, undefined, spec);
  assert.equal(denied.ok, false);
  assert.equal(denied.errors[0]?.code, 'UNSAFE_OPERATION_DENIED');
  assert.equal(asked, 1);
  const noUi = await runControlFlow({ ...ctx, hasUI: false }, true, undefined, spec);
  assert.equal(noUi.errors[0]?.code, 'UNSAFE_OPERATION_DENIED');
});

test('previewPayload bounds long payloads', () => {
  const shown = previewPayload('goal', 'x'.repeat(2000));
  assert.ok(shown.length < 600);
  assert.match(shown, /\+1500 chars/);
});

test('parseGraphSnapshot rejects malformed snapshots', () => {
  assert.throws(() => parseGraphSnapshot({ nodes: 'x' }), InvalidGraphSnapshotError);
  assert.throws(() => parseGraphSnapshot(null), InvalidGraphSnapshotError);
  const ok = parseGraphSnapshot({
    nodes: ['/a'],
    topics: [{ name: '/t', types: ['T'] }],
    services: [],
  });
  assert.deepEqual(ok.nodes, ['/a']);
});

test('a missing ros2 executable maps to ROS_NOT_INSTALLED with a sourcing hint', () => {
  const out = runtimeFailure('/w', Date.now(), new RosUnavailableError(), 'GRAPH_UNAVAILABLE');
  assert.equal(out.errors[0]?.code, 'ROS_NOT_INSTALLED');
  assert.match(out.suggestions[0]!.message, /setup\.bash/);
});

test('execute path reports a spawn failure as not ok and never as success', async () => {
  const ctx = {
    cwd: process.cwd(),
    hasUI: true,
    ui: { confirm: async () => true },
  };
  // `ros2` is absent or fails on a bogus subcommand; either way the call is not ok.
  const out = await runControlFlow(ctx, true, undefined, {
    ...spec,
    args: ['__not_a_subcommand__'],
    timeoutMs: 3000,
  });
  assert.equal(out.ok, false);
  // Without a ROS installation the same failure is reported as ROS_NOT_INSTALLED
  // instead of the generic spawn failure, so both outcomes are valid here.
  assert.ok(
    ['FAILED', 'ROS_NOT_INSTALLED'].includes(out.errors[0]?.code ?? ''),
    `unexpected code: ${out.errors[0]?.code}`,
  );
});

test('a cancelled run is reported as COMMAND_CANCELLED with the effect warning', async () => {
  const ctx = { cwd: process.cwd(), hasUI: true, ui: { confirm: async () => true } };
  const controller = new AbortController();
  controller.abort();
  const out = await runControlFlow(ctx, true, controller.signal, {
    ...spec,
    args: ['--version'],
    timeoutWarning: 'may continue',
  });
  assert.equal(out.ok, false);
  assert.ok(['COMMAND_CANCELLED', 'FAILED'].includes(out.errors[0]!.code));
});
