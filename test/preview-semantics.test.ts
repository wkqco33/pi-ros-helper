import assert from 'node:assert/strict';
import test from 'node:test';
import register from '../extensions/index.ts';

interface RegisteredTool {
  name: string;
  execute: (
    id: string,
    params: Record<string, unknown>,
    signal: undefined,
    update: undefined,
    ctx: { cwd: string },
  ) => Promise<{ details?: { ok?: boolean; commands?: unknown[] } }>;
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
const PREVIEWS: [string, Record<string, unknown>][] = [
  ['ros_lifecycle_transition', { node: '/n', transition: 'configure' }],
  ['ros_service_call', { service: '/s', type: 'std_srvs/srv/Empty', request: '{}' }],
];

for (const [name, params] of PREVIEWS) {
  test(`${name} preview is not reported as ok`, async () => {
    const tool = loadTools().get(name);
    assert.ok(tool, `${name} is registered`);
    const out = await tool.execute('t', params, undefined, undefined, { cwd: process.cwd() });
    assert.equal(out.details?.ok, false);
    assert.ok((out.details?.commands ?? []).length > 0, 'the previewed command is still returned');
  });
}
