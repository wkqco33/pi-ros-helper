import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTransport } from 'pi-helper-core';
import register from '../extensions/index.ts';

interface RegisteredTool {
  name: string;
  execute: (
    id: string,
    params: Record<string, unknown>,
    signal: undefined,
    update: undefined,
    ctx: {
      cwd: string;
      hasUI?: boolean;
      ui?: { confirm: (title: string, body: string) => Promise<boolean> };
    },
  ) => Promise<{ details?: { ok?: boolean; errors?: { code?: string }[] } }>;
}

function loadTools(): Map<string, RegisteredTool> {
  const tools = new Map<string, RegisteredTool>();
  register({
    registerTool: (tool: RegisteredTool) => tools.set(tool.name, tool),
    registerCommand: () => undefined,
  } as unknown as Parameters<typeof register>[0]);
  return tools;
}

async function withMissingRos(body: () => Promise<void>): Promise<void> {
  setTransport({
    id: 'no-ros',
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
    await body();
  } finally {
    setTransport(null);
  }
}

const ctx = { cwd: process.cwd(), hasUI: true, ui: { confirm: async () => true } };

test('missing ros2 maps to ROS_NOT_INSTALLED across runtime tool families', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'ros-no-ros-'));
  const pkg = join(workspace, 'src', 'demo_pkg');
  await mkdir(pkg, { recursive: true });
  await writeFile(
    join(pkg, 'package.xml'),
    '<package format="3"><name>demo_pkg</name><version>0.1.0</version></package>\n',
  );
  await writeFile(join(pkg, 'CMakeLists.txt'), 'cmake_minimum_required(VERSION 3.8)\n');
  try {
    await withMissingRos(async () => {
      const tools = loadTools();
      const cases: [string, Record<string, unknown>][] = [
        [
          'ros_service_call',
          { service: '/s', type: 'std_srvs/srv/Empty', request: '{}', execute: true },
        ],
        ['ros_topic_sample', { topic: '/chatter' }],
        ['ros_bag_inspect', { path: '/bags/demo' }],
        ['ros_bag_query', { bagPath: '/bags/demo' }],
        ['ros_launch_preview', { package: 'demo_pkg', launchFile: 'demo.launch.py' }],
        [
          'ros_launch_execute',
          { package: 'demo_pkg', launchFile: 'demo.launch.py', execute: true },
        ],
        ['ros_build', { path: workspace, execute: true }],
        ['ros_test', { path: workspace, execute: true }],
        ['ros_validation_bundle', { path: workspace, execute: true }],
        ['ros_interface_show', { type: 'std_msgs/msg/String' }],
      ];
      for (const [name, params] of cases) {
        const tool = tools.get(name);
        assert.ok(tool, `${name} is registered`);
        const out = await tool.execute('t', params, undefined, undefined, ctx);
        assert.equal(out.details?.ok, false, `${name} must not pass without ROS`);
        assert.equal(
          out.details?.errors?.[0]?.code,
          'ROS_NOT_INSTALLED',
          `${name} should report ROS_NOT_INSTALLED`,
        );
      }
    });
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});
