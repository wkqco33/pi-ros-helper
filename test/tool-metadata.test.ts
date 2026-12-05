import assert from 'node:assert/strict';
import test from 'node:test';
import register from '../extensions/index.ts';
import { isHighRiskTopic, riskForTopic } from '../src/core/safety.ts';

interface Tool {
  name: string;
  description?: string;
  promptSnippet?: string;
  promptGuidelines?: string[];
}

function loadTools(): Tool[] {
  const tools: Tool[] = [];
  register({
    registerTool: (tool: Tool) => tools.push(tool),
    registerCommand: () => undefined,
  } as unknown as Parameters<typeof register>[0]);
  return tools;
}

test('every tool has a description and a prompt snippet', () => {
  for (const tool of loadTools()) {
    assert.ok(tool.description, `${tool.name} needs a description`);
    assert.ok(tool.promptSnippet, `${tool.name} needs a promptSnippet`);
  }
});

// These tools change robot state or write files, so the model must be told the
// preview-first and no-retry rules by name.
const STATE_CHANGING = [
  'ros_lifecycle_transition',
  'ros_service_call',
  'ros_action_goal',
  'ros_topic_publish',
  'ros_package_scaffold',
];

for (const name of STATE_CHANGING) {
  test(`${name} carries guidelines that name it`, () => {
    const tool = loadTools().find((entry) => entry.name === name);
    assert.ok(tool, `${name} is registered`);
    assert.ok(tool.promptGuidelines?.length, `${name} needs promptGuidelines`);
    assert.ok(
      tool.promptGuidelines.some((line) => line.includes(name)),
      `${name} guidelines must mention the tool by name`,
    );
  });
}

test('actuation topics are classified as actuation', () => {
  for (const topic of [
    '/cmd_vel',
    '/arm/joint_trajectory',
    '/joint_trajectory_controller/joint_trajectory',
    '/servo_node/delta_twist_cmds',
    '/servo/command',
    '/gripper/command',
    '/forward_position_controller/commands',
  ]) {
    assert.equal(riskForTopic(topic), 'actuation', topic);
  }
});

test('plain sensor topics stay read-only', () => {
  for (const topic of ['/scan', '/odom', '/tf', '/camera/image_raw', '/diagnostics', '/observer']) {
    assert.equal(isHighRiskTopic(topic), false, topic);
  }
});
