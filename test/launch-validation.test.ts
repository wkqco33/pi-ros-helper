import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import register from '../extensions/index.ts';

interface RegisteredTool {
  name: string;
  execute: (
    id: string,
    params: Record<string, unknown>,
    signal: undefined,
    update: undefined,
    ctx: { cwd: string },
  ) => Promise<{
    details?: {
      ok?: boolean;
      data?: { validation?: { missingFiles?: string[]; ok?: boolean } };
      errors?: { code?: string; path?: string }[];
    };
  }>;
}

function loadTool(name: string): RegisteredTool {
  const tools = new Map<string, RegisteredTool>();
  register({
    registerTool: (tool: RegisteredTool) => tools.set(tool.name, tool),
    registerCommand: () => undefined,
  } as unknown as Parameters<typeof register>[0]);
  const tool = tools.get(name);
  assert.ok(tool, `${name} is registered`);
  return tool;
}

test('ros_launch_validate resolves relative paths against ctx.cwd', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ros-launch-validate-'));
  try {
    await mkdir(join(dir, 'launch'), { recursive: true });
    await writeFile(
      join(dir, 'launch', 'demo.launch.py'),
      "IncludeLaunchDescription(PythonLaunchDescriptionSource('included.launch.py'))\nNode(name='demo')\n",
    );
    await writeFile(join(dir, 'launch', 'included.launch.py'), 'x = 1\n');
    const relativePath = relative(process.cwd(), join(dir, 'launch', 'demo.launch.py'));
    const out = await loadTool('ros_launch_validate').execute(
      't',
      { path: relativePath },
      undefined,
      undefined,
      { cwd: process.cwd() },
    );
    assert.equal(out.details?.ok, true);
    assert.deepEqual(out.details?.data?.validation?.missingFiles, []);

    await rm(join(dir, 'launch', 'included.launch.py'));
    const missing = await loadTool('ros_launch_validate').execute(
      't',
      { path: relativePath },
      undefined,
      undefined,
      { cwd: process.cwd() },
    );
    assert.equal(missing.details?.ok, false);
    assert.equal(missing.details?.errors?.[0]?.code, 'MISSING_LAUNCH_FILE');
    assert.equal(missing.details?.errors?.[0]?.path, resolve(dir, 'launch', 'included.launch.py'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
