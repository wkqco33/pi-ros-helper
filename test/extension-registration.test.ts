import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTransport, type RunResult } from 'pi-helper-core';
import register from '../extensions/index.ts';

interface RegisteredTool {
  name: string;
  parameters: { properties?: Record<string, { anyOf?: { const?: string }[] }> };
  execute: (
    id: string,
    params: Record<string, unknown>,
    signal: undefined,
    update: undefined,
    ctx: { cwd: string },
  ) => Promise<{ details?: { data?: { files?: Record<string, string> } } }>;
}

function loadExtension(): { tools: Map<string, RegisteredTool>; commands: string[] } {
  const tools = new Map<string, RegisteredTool>();
  const commands: string[] = [];
  register({
    registerTool: (tool: RegisteredTool) => {
      tools.set(tool.name, tool);
    },
    registerCommand: (name: string) => {
      commands.push(name);
    },
  } as unknown as Parameters<typeof register>[0]);
  return { tools, commands };
}

test('parameter inspection redacts values across the full tool response', async () => {
  let run: Partial<RunResult> = {
    stdout: `/demo:
  ros__parameters:
    port: 8080
    apiToken: plain-test-credential
    auth:
      password: nested-test-credential
    profiles:
      - account: demo
        private_key: |-
          multiline-test-credential
`,
  };
  setTransport({
    id: 'test-ros',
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
        ...run,
      };
    },
  });
  try {
    const tool = loadExtension().tools.get('ros_param_inspect');
    assert.ok(tool);
    const call = async () =>
      tool.execute('param', { node: '/demo' }, undefined, undefined, { cwd: process.cwd() });
    const success = JSON.stringify(await call());
    assert.doesNotMatch(success, /test-credential|"raw"/);
    assert.match(success, /8080/);
    assert.match(success, /<redacted>/);

    run = { code: 1, stderr: 'stderr-test-credential' };
    assert.doesNotMatch(JSON.stringify(await call()), /test-credential/);

    run = { stdout: '/demo: [\n  invalid-yaml-test-credential' };
    const invalid = JSON.stringify(await call());
    assert.doesNotMatch(invalid, /test-credential/);
    assert.match(invalid, /valid parameter mapping/);
  } finally {
    setTransport(null);
  }
});

test('TDD checkpoint cannot pass when Git changes are unavailable', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'ros-tdd-'));
  try {
    const tool = loadExtension().tools.get('ros_tdd_checkpoint');
    assert.ok(tool);
    const response = await tool.execute('tdd', {}, undefined, undefined, { cwd });
    assert.match(JSON.stringify(response), /GIT_CHANGES_UNAVAILABLE/);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('extension registers its core tools without a ROS install', () => {
  const { tools, commands } = loadExtension();
  for (const name of [
    'ros_environment',
    'ros_workspace_inspect',
    'ros_package_analyze',
    'ros_failure_diagnose',
    'ros_test_select',
    'ros_dependency_plan',
    'ros_parameter_validate',
    'ros_launch_validate',
    'ros_graph_assert',
    'ros_tdd_checkpoint',
    'ros_completion_evidence',
    'ros_validation_bundle',
    'ros_build',
    'ros_test',
    'ros_log_analyze',
    'ros_scaffold_preview',
    'ros_interface_show',
    'ros_param_set',
    'ros_launch_execute',
  ]) {
    assert.ok(tools.has(name), `expected ${name} to be registered`);
  }
  assert.equal(tools.size, 37, 'all 37 ROS tools should be registered');
  assert.deepEqual(commands, ['ros-status']);
});

test('ros_param_set and ros_launch_execute preview without executing', async () => {
  const { tools } = loadExtension();
  const paramSet = tools.get('ros_param_set');
  const launchExec = tools.get('ros_launch_execute');
  assert.ok(paramSet && launchExec);

  const pRes = await paramSet.execute(
    'id1',
    { node: '/demo', name: 'rate', value: '10', execute: false },
    undefined,
    undefined,
    { cwd: process.cwd(), hasUI: false },
  );
  assert.equal(pRes.details?.ok, false);

  const lRes = await launchExec.execute(
    'id2',
    { package: 'demo_pkg', launchFile: 'demo.launch.py', execute: false },
    undefined,
    undefined,
    { cwd: process.cwd(), hasUI: false },
  );
  assert.equal(lRes.details?.ok, false);
  assert.equal(lRes.details?.data?.executed, false);
});

test('ros_scaffold_preview accepts the node kind and emits parameter code', async () => {
  const { tools } = loadExtension();
  const tool = tools.get('ros_scaffold_preview');
  assert.ok(tool);
  const kinds = (tool.parameters.properties?.kind?.anyOf ?? []).map((entry) => entry.const);
  assert.deepEqual(kinds, ['publisher', 'subscriber', 'node']);

  const response = await tool.execute(
    'id',
    { name: 'telemetry_node', language: 'cpp', kind: 'node' },
    undefined,
    undefined,
    { cwd: process.cwd() },
  );
  const files = response.details?.data?.files ?? {};
  assert.match(files['telemetry_node/src/telemetry_node.cpp'] ?? '', /declare_parameter/);
});

test('individual tool registrar modules can be invoked independently', async () => {
  const { registerEnvironmentTools, registerBuildTools } = await import('../src/tools/index.ts');
  const tools = new Map<string, RegisteredTool>();
  const mockApi = {
    registerTool: (tool: RegisteredTool) => {
      tools.set(tool.name, tool);
    },
    registerCommand: () => {},
  } as unknown as Parameters<typeof register>[0];

  registerEnvironmentTools(mockApi);
  assert.ok(tools.has('ros_environment'));
  assert.equal(tools.size, 1);

  registerBuildTools(mockApi);
  assert.ok(tools.has('ros_build'));
  assert.ok(tools.has('ros_test'));
  assert.ok(tools.has('ros_failure_diagnose'));
  assert.ok(tools.has('ros_test_select'));
  assert.equal(tools.size, 5);
});
