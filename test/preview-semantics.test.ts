import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import register from '../extensions/index.ts';

interface RegisteredTool {
  name: string;
  execute: (
    id: string,
    params: Record<string, unknown>,
    signal: undefined,
    update: undefined,
    ctx: { cwd: string; hasUI?: boolean },
  ) => Promise<{
    details?: {
      ok?: boolean;
      commands?: unknown[];
      warnings?: { code?: string }[];
    };
  }>;
}

function loadTools(): Map<string, RegisteredTool> {
  const tools = new Map<string, RegisteredTool>();
  register({
    registerTool: (tool: RegisteredTool) => tools.set(tool.name, tool),
    registerCommand: () => undefined,
  } as unknown as Parameters<typeof register>[0]);
  return tools;
}

// A preview executes nothing, so it must never read as a passing result.
const COMMAND_PREVIEWS: [string, Record<string, unknown>][] = [
  ['ros_lifecycle_transition', { node: '/n', transition: 'configure' }],
  ['ros_service_call', { service: '/s', type: 'std_srvs/srv/Empty', request: '{}' }],
  ['ros_action_goal', { action: '/a', type: 'demo/action/Do', goal: '{}' }],
  ['ros_topic_publish', { topic: '/cmd_vel', type: 'geometry_msgs/msg/Twist', message: '{}' }],
  ['ros_param_set', { node: '/n', name: 'rate', value: '10' }],
  ['ros_launch_execute', { package: 'demo_pkg', launchFile: 'demo.launch.py' }],
  [
    'ros_package_scaffold',
    { packageName: 'demo_pkg', nodeName: 'demo_node', language: 'python', destination: 'out' },
  ],
];

for (const [name, params] of COMMAND_PREVIEWS) {
  test(`${name} preview is not reported as ok`, async () => {
    const tool = loadTools().get(name);
    assert.ok(tool, `${name} is registered`);
    const out = await tool.execute('t', params, undefined, undefined, { cwd: process.cwd() });
    assert.equal(out.details?.ok, false);
    assert.ok((out.details?.commands ?? []).length > 0, 'the previewed command is still returned');
  });
}

const SCAFFOLD_PREVIEWS: [string, Record<string, unknown>][] = [
  [
    'ros_interface_scaffold_preview',
    { packageName: 'demo_pkg', name: 'Target', kind: 'msg', fields: ['string name'] },
  ],
  [
    'ros_package_scaffold_preview',
    { packageName: 'demo_pkg', nodeName: 'demo_node', language: 'python' },
  ],
  ['ros_scaffold_preview', { name: 'telemetry_node', language: 'cpp', kind: 'publisher' }],
];

for (const [name, params] of SCAFFOLD_PREVIEWS) {
  test(`${name} preview is not reported as ok and carries PREVIEW_ONLY`, async () => {
    const tool = loadTools().get(name);
    assert.ok(tool, `${name} is registered`);
    const out = await tool.execute('t', params, undefined, undefined, { cwd: process.cwd() });
    assert.equal(out.details?.ok, false);
    assert.ok(
      (out.details?.warnings ?? []).some((warning) => warning.code === 'PREVIEW_ONLY'),
      'the preview warns that nothing was written',
    );
  });
}

test('colcon previews are not reported as ok', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'ros-preview-'));
  const pkg = join(workspace, 'src', 'demo_pkg');
  try {
    await mkdir(pkg, { recursive: true });
    await writeFile(
      join(pkg, 'package.xml'),
      '<package format="3"><name>demo_pkg</name><version>0.1.0</version></package>\n',
    );
    await writeFile(join(pkg, 'CMakeLists.txt'), 'cmake_minimum_required(VERSION 3.8)\n');
    const tools = loadTools();
    for (const [name, params] of [
      ['ros_build', { path: workspace }],
      ['ros_test', { path: workspace }],
      ['ros_validation_bundle', { path: workspace }],
    ] as [string, Record<string, unknown>][]) {
      const tool = tools.get(name);
      assert.ok(tool, `${name} is registered`);
      const out = await tool.execute('t', params, undefined, undefined, { cwd: process.cwd() });
      assert.equal(out.details?.ok, false, `${name} preview must not pass`);
      assert.ok((out.details?.commands ?? []).length > 0, `${name} returns its previewed commands`);
    }
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});
