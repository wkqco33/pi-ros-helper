import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBagInfo } from '../src/bag/info.ts';

const jazzy = `
Files:             demo_0.db3
Bag size:          28.0 KiB
Storage id:        sqlite3
Duration:          2.5s
Start:             Dec  5 2026 10:00:00.000 (1)
End:               Dec  5 2026 10:00:02.500 (3)
Messages:          42
Topic information: Topic: /chatter | Type: std_msgs/msg/String | Count: 30 | Serialization Format: cdr
                   Topic: /scan | Type: sensor_msgs/msg/LaserScan | Count: 12 | Serialization Format: cdr
`;

test('parseBagInfo reads pipe-separated topic lines and the Messages count', () => {
  const info = parseBagInfo('/bags/demo', jazzy);
  assert.equal(info.storageId, 'sqlite3');
  assert.equal(info.duration, '2.5s');
  assert.equal(info.messages, 42);
  assert.deepEqual(info.topics, [
    { name: '/chatter', type: 'std_msgs/msg/String', count: 30 },
    { name: '/scan', type: 'sensor_msgs/msg/LaserScan', count: 12 },
  ]);
});

test('parseBagInfo keeps a zero message count and falls back to the block layout', () => {
  const info = parseBagInfo(
    '/bags/empty',
    'Messages:          0\n  - Topic: /a\n    Type: pkg/msg/T\n    Count: 0\n',
  );
  assert.equal(info.messages, 0);
  assert.deepEqual(info.topics, [{ name: '/a', type: 'pkg/msg/T', count: 0 }]);
  assert.equal('raw' in info, false);
});
