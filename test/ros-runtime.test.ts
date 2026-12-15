import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { runRosCommand } from '../src/core/ros-runner.ts';
import { detectEnvironment, discoverSetupFiles } from '../src/environment/discovery.ts';

const probe = await runRosCommand('ros2', ['--help'], {
  cwd: process.cwd(),
  timeoutMs: 3000,
  maxBytes: 2048,
});
const runtimeTest = probe.code === 0 ? test : test.skip;

runtimeTest(
  'ROS 2 CLI is available (with auto-sourcing when unsourced) and can enumerate topic types',
  async () => {
    const run = await runRosCommand('ros2', ['topic', 'list', '-t'], {
      cwd: process.cwd(),
      timeoutMs: 10000,
      maxBytes: 65536,
    });
    assert.equal(run.code, 0, run.stderr);
    assert.match(run.stdout, /\[[^\]]+\]/);
  },
);

runtimeTest(
  'detectEnvironment reports ROS 2 as available even before manual sourcing',
  async () => {
    const env = await detectEnvironment(process.cwd());
    assert.equal(env.ros2Available, true);
    assert.ok(
      env.distro,
      'distro should be detected from ROS_DISTRO or /opt/ros/<distro>/setup.bash',
    );
    assert.ok(env.setupFiles.length > 0, 'at least one setup.bash should be discovered');
    if (!process.env.ROS_DISTRO) {
      assert.equal(env.autoSourced, true);
    }
  },
);

test('discoverSetupFiles falls back to an installed distro when ROS_DISTRO is stale', async () => {
  if (!existsSync('/opt/ros')) return;
  const previous = process.env.ROS_DISTRO;
  process.env.ROS_DISTRO = '__pi_missing_distro__';
  try {
    const files = await discoverSetupFiles(process.cwd());
    assert.ok(files.some((file) => /^\/opt\/ros\/[^/]+\/setup\.bash$/.test(file)));
  } finally {
    if (previous === undefined) delete process.env.ROS_DISTRO;
    else process.env.ROS_DISTRO = previous;
  }
});
