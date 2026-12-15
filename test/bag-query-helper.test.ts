import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HELPER = fileURLToPath(new URL('../helpers/bag_query.py', import.meta.url));

const FAKE_ROSBAG2_PY = `import json, os

def report(key, value):
    path = os.environ.get("FAKE_ROSBAG_REPORT")
    if not path:
        return
    try:
        with open(path, "r", encoding="utf-8") as handle:
            data = json.load(handle)
    except OSError:
        data = {}
    data[key] = value
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(data, handle)

class StorageOptions:
    def __init__(self, uri, storage_id):
        self.uri = uri
        self.storage_id = storage_id
        report("storage_id", storage_id)

class ConverterOptions:
    def __init__(self, incoming, outgoing):
        pass

class StorageFilter:
    def __init__(self):
        self.topics = []
        self.start_time = None
        self.end_time = None

class SequentialReader:
    def __init__(self):
        self.rows = [("/a", b"aa", 100), ("/b", b"bb", 200), ("/b", b"bb", 300), ("/b", b"bb", 400)]
        self.index = 0

    def open(self, storage, converter):
        self.storage = storage

    def set_filter(self, storage_filter):
        report("filter", {
            "topics": list(storage_filter.topics),
            "start_time": storage_filter.start_time,
            "end_time": storage_filter.end_time,
        })

    def has_next(self):
        return self.index < len(self.rows)

    def read_next(self):
        row = self.rows[self.index]
        self.index += 1
        return row
`;

async function runHelper(
  request: Record<string, unknown>,
  metadata?: string,
): Promise<{ output: Record<string, unknown>; report: Record<string, unknown> }> {
  const dir = await mkdtemp(join(tmpdir(), 'ros-bag-helper-'));
  try {
    const bag = join(dir, 'bag');
    await mkdir(bag, { recursive: true });
    if (metadata !== undefined)
      await writeFile(join(dir, 'bag', 'metadata.yaml'), metadata, 'utf8');
    await writeFile(join(dir, 'rosbag2_py.py'), FAKE_ROSBAG2_PY, 'utf8');
    const reportPath = join(dir, 'report.json');
    await writeFile(reportPath, '{}', 'utf8');
    const stdout = execFileSync('python3', [HELPER], {
      cwd: dir,
      input: JSON.stringify({ bagPath: bag, ...request }),
      env: { ...process.env, PYTHONPATH: dir, FAKE_ROSBAG_REPORT: reportPath },
      timeout: 10_000,
      encoding: 'utf8',
    });
    return {
      output: JSON.parse(stdout) as Record<string, unknown>,
      report: JSON.parse(await readFile(reportPath, 'utf8')) as Record<string, unknown>,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('bag query helper infers storage from metadata.yaml and applies a bounded topic/end filter', async () => {
  const { output, report } = await runHelper(
    { topic: '/b', endNs: 250, limit: 10 },
    'rosbag2_bagfile_information:\n  storage_identifier: mcap\n',
  );
  assert.equal(report.storage_id, 'mcap');
  assert.deepEqual(report.filter, { topics: ['/b'], start_time: null, end_time: 250 });
  assert.equal(output.count, 1);
  assert.deepEqual(output.samples, [
    { topic: '/b', timestampNanoseconds: 200, serializedBytes: 2 },
  ]);
});

test('bag query helper defaults storage to sqlite3 and stops once timestamps pass endNs', async () => {
  const { output, report } = await runHelper({ startNs: 150, endNs: 350, limit: 10 });
  assert.equal(report.storage_id, 'sqlite3');
  assert.deepEqual(report.filter, { topics: [], start_time: 150, end_time: 350 });
  assert.equal(output.count, 2);
  assert.deepEqual(
    (output.samples as { timestampNanoseconds: number }[]).map(
      (sample) => sample.timestampNanoseconds,
    ),
    [200, 300],
  );
});
