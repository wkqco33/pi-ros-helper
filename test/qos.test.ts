import assert from 'node:assert/strict';
import test from 'node:test';
import { setTransport, type RunResult } from 'pi-helper-core';
import { inspectQos } from '../src/runtime/qos.ts';

const VERBOSE_DUMP = `Type: std_msgs/msg/String

Publisher count: 1

Node name: talker
Node namespace: /
Topic type: std_msgs/msg/String
Endpoint type: PUBLISHER
GID: 01.0f.00.01
QoS profile:
  Reliability: BEST_EFFORT
  History (Depth): KEEP_LAST (10)
  Durability: VOLATILE
  Lifespan: Infinite
  Deadline: Infinite
  Liveliness: AUTOMATIC
  Liveliness lease duration: Infinite

Subscription count: 2

Node name: listener_a
Node namespace: /
Topic type: std_msgs/msg/String
Endpoint type: SUBSCRIPTION
GID: 01.0f.00.02
QoS profile:
  Reliability: RELIABLE
  History (Depth): KEEP_LAST (5)
  Durability: TRANSIENT_LOCAL
  Lifespan: Infinite
  Deadline: Infinite
  Liveliness: AUTOMATIC
  Liveliness lease duration: Infinite

Node name: listener_b
Node namespace: /ns
Topic type: std_msgs/msg/String
Endpoint type: SUBSCRIPTION
GID: 01.0f.00.03
QoS profile:
  Reliability: BEST_EFFORT
  History (Depth): KEEP_LAST (1)
  Durability: VOLATILE
  Lifespan: Infinite
  Deadline: Infinite
  Liveliness: AUTOMATIC
  Liveliness lease duration: Infinite
`;

function withRun(result: Partial<RunResult>, body: () => Promise<void>): Promise<void> {
  setTransport({
    id: 'qos-test',
    mapCwd: (cwd) => cwd,
    async exec() {
      return {
        code: 0,
        stdout: '',
        stderr: '',
        durationMs: 1,
        cancelled: false,
        timedOut: false,
        truncated: false,
        ...result,
      };
    },
  });
  return body().finally(() => setTransport(null));
}

test('inspectQos parses History (Depth) and flags reliability/durability mismatches', async () => {
  await withRun({ stdout: VERBOSE_DUMP }, async () => {
    const report = await inspectQos(process.cwd(), '/chatter');
    assert.equal(report.type, 'std_msgs/msg/String');
    assert.equal(report.publishers.length, 1);
    assert.deepEqual(report.publishers[0], {
      node: 'talker',
      reliability: 'BEST_EFFORT',
      durability: 'VOLATILE',
      history: 'KEEP_LAST',
      depth: 10,
    });
    assert.equal(report.subscribers.length, 2);
    assert.deepEqual(report.subscribers[0], {
      node: 'listener_a',
      reliability: 'RELIABLE',
      durability: 'TRANSIENT_LOCAL',
      history: 'KEEP_LAST',
      depth: 5,
    });
    assert.equal(report.compatibility, 'potential_mismatch');
    assert.ok(report.notes.some((note) => /Durability/.test(note)));
    assert.ok(report.notes.some((note) => /Reliability/.test(note)));
  });
});

test('inspectQos reports unknown compatibility when there are zero publishers', async () => {
  const dump = VERBOSE_DUMP.replace(
    /Publisher count: 1[\s\S]*?(?=Subscription count:)/,
    'Publisher count: 0\n\n',
  );
  await withRun({ stdout: dump }, async () => {
    const report = await inspectQos(process.cwd(), '/chatter');
    assert.deepEqual(report.publishers, []);
    assert.equal(report.subscribers.length, 2);
    assert.equal(report.subscribers[0]?.history, 'KEEP_LAST');
    assert.equal(report.subscribers[0]?.depth, 5);
    assert.equal(report.compatibility, 'unknown');
  });
});
