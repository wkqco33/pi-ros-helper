import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { Type } from 'typebox';
import { result } from '../core/result.ts';
import { runRosCommand } from '../core/ros-runner.ts';
import { assertRosStarted } from '../core/ros-missing.ts';
import { previewPayload, runControlFlow } from './control-flow.ts';
import { isHighRiskTopic } from '../core/safety.ts';
import { runtimeFailure } from './errors.ts';
import { text } from './common.ts';

export function registerRuntimeControlTools(pi: ExtensionAPI): void {
  pi.registerTool({
    name: 'ros_lifecycle_transition',
    label: 'ROS Lifecycle Transition',
    description:
      'Preview or execute one lifecycle transition. Requires explicit opt-in and interactive confirmation.',
    promptSnippet: 'Preview or confirm one ROS 2 lifecycle transition',
    promptGuidelines: [
      'Use ros_lifecycle_transition with execute false first; a transition changes node runtime state and execution needs interactive confirmation.',
      'Never retry ros_lifecycle_transition after a cancelled or denied confirmation; ask the user instead.',
    ],
    parameters: Type.Object({
      node: Type.String(),
      transition: Type.String(),
      execute: Type.Optional(Type.Boolean()),
    }),
    async execute(_id, params, signal, _update, ctx) {
      return text(
        await runControlFlow(ctx, params.execute, signal, {
          args: ['lifecycle', 'set', params.node, params.transition],
          previewSummary: 'Lifecycle transition preview generated; no transition was made.',
          previewWarning: {
            code: 'CONTROL_PREVIEW',
            message: 'Lifecycle transitions change node runtime state.',
          },
          evidenceKind: 'lifecycle_transition',
          evidence: { node: params.node, transition: params.transition },
          confirmTitle: 'Confirm lifecycle transition',
          confirmBody: `${params.node} → ${params.transition}`,
          noUiMessage: 'Lifecycle transition cancelled or requires interactive confirmation.',
          cancelledMessage: 'Lifecycle transition cancelled or requires interactive confirmation.',
          successSummary: 'Lifecycle transition completed.',
          failureSummary: 'Lifecycle transition failed.',
          failureCode: 'LIFECYCLE_FAILED',
          timeoutMs: 15000,
          maxBytes: 50_000,
        }),
      );
    },
  });

  pi.registerTool({
    name: 'ros_service_call',
    label: 'ROS Service Call',
    description:
      'Preview or execute one ROS 2 service call. Execution requires explicit opt-in and interactive confirmation.',
    promptSnippet: 'Preview or confirm one ROS 2 service call',
    promptGuidelines: [
      'Use ros_service_call with execute false first; a service call may change robot state and execution needs interactive confirmation.',
      'Never retry ros_service_call after a cancelled or denied confirmation; ask the user instead.',
    ],
    parameters: Type.Object({
      service: Type.String(),
      type: Type.String(),
      request: Type.String(),
      execute: Type.Optional(Type.Boolean()),
    }),
    async execute(_id, params, signal, _update, ctx) {
      return text(
        await runControlFlow(ctx, params.execute, signal, {
          args: ['service', 'call', params.service, params.type, params.request],
          previewSummary: 'Service call preview generated; no call was made.',
          previewWarning: {
            code: 'CONTROL_PREVIEW',
            message: 'A service call may change robot state.',
          },
          evidenceKind: 'service_call',
          evidence: { service: params.service },
          confirmTitle: 'Confirm ROS service call',
          confirmBody: `${params.service} (${params.type})\n${previewPayload('request', params.request)}`,
          noUiMessage: 'Service call cancelled or requires interactive confirmation.',
          cancelledMessage: 'Service call cancelled or requires interactive confirmation.',
          successSummary: 'Service call completed.',
          failureSummary: 'Service call failed.',
          failureCode: 'SERVICE_CALL_FAILED',
          timeoutMs: 15000,
          maxBytes: 50_000,
        }),
      );
    },
  });

  pi.registerTool({
    name: 'ros_action_goal',
    label: 'ROS Action Goal',
    description:
      'Preview or execute one ROS 2 action goal. Execution requires explicit opt-in and interactive confirmation. The client is stopped at timeoutSeconds, but the goal may keep running on the action server.',
    promptSnippet: 'Preview or confirm one ROS 2 action goal',
    promptGuidelines: [
      'Use ros_action_goal with execute false first; an action goal can move hardware and execution needs interactive confirmation.',
      'Never retry ros_action_goal after a cancelled or denied confirmation; ask the user instead.',
      'After an ACTION_GOAL_TIMEOUT the goal may still be running; check the action server before sending another goal.',
    ],
    parameters: Type.Object({
      action: Type.String(),
      type: Type.String(),
      goal: Type.String(),
      execute: Type.Optional(Type.Boolean()),
      timeoutSeconds: Type.Optional(Type.Integer({ minimum: 1, maximum: 120 })),
    }),
    async execute(_id, params, signal, _update, ctx) {
      return text(
        await runControlFlow(ctx, params.execute, signal, {
          args: ['action', 'send_goal', params.action, params.type, params.goal],
          previewSummary: 'Action goal preview generated; no goal was sent.',
          previewWarning: {
            code: 'CONTROL_PREVIEW',
            message: 'An action goal may move hardware or run for an extended time.',
          },
          evidenceKind: 'action_goal',
          evidence: { action: params.action },
          confirmTitle: 'Confirm ROS action goal',
          confirmBody: `${params.action} (${params.type})\n${previewPayload('goal', params.goal)}`,
          noUiMessage: 'Action goal cancelled or requires interactive confirmation.',
          cancelledMessage: 'Action goal cancelled or requires interactive confirmation.',
          successSummary: 'Action goal completed.',
          failureSummary: 'Action goal failed.',
          failureCode: 'ACTION_GOAL_FAILED',
          timeoutCode: 'ACTION_GOAL_TIMEOUT',
          timeoutWarning:
            'The ros2 client was stopped by the timeout, but the goal may still be running on the action server.',
          timeoutMs: (params.timeoutSeconds ?? 15) * 1000,
          maxBytes: 50_000,
        }),
      );
    },
  });

  pi.registerTool({
    name: 'ros_topic_sample',
    label: 'ROS Topic Sample',
    description: 'Capture one bounded sample from a ROS 2 topic. Never starts an unbounded echo.',
    promptSnippet: 'Capture a bounded ROS 2 topic sample',
    promptGuidelines: [
      'Use ros_topic_sample for a short bounded capture; it only reads and never publishes.',
    ],
    parameters: Type.Object({
      topic: Type.String(),
      timeoutSeconds: Type.Optional(Type.Integer({ minimum: 1, maximum: 30 })),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const started = Date.now();
      const run = await runRosCommand('ros2', ['topic', 'echo', '--once', params.topic], {
        cwd: ctx.cwd,
        signal,
        timeoutMs: (params.timeoutSeconds ?? 5) * 1000,
        maxBytes: 50_000,
      });
      try {
        assertRosStarted(run);
      } catch (error) {
        return text(runtimeFailure(ctx.cwd, started, error, 'TOPIC_SAMPLE_FAILED'));
      }
      const failed = run.code !== 0 || run.timedOut || run.cancelled;
      return text(
        result(ctx.cwd, started, {
          ok: !failed,
          summary: run.cancelled
            ? 'Topic sample cancelled.'
            : run.timedOut
              ? 'No topic sample arrived before timeout.'
              : failed
                ? `Unable to sample ${params.topic}.`
                : `Captured one sample from ${params.topic}.`,
          data: { topic: params.topic, output: run.stdout, stderr: run.stderr },
          evidence: [{ kind: 'topic_sample', topic: params.topic }],
          warnings: run.truncated
            ? [
                {
                  code: 'OUTPUT_TRUNCATED',
                  message: 'Topic sample was truncated.',
                  severity: 'warning' as const,
                },
              ]
            : [],
          errors: failed
            ? [
                {
                  code: run.timedOut ? 'COMMAND_TIMEOUT' : 'TOPIC_SAMPLE_FAILED',
                  message: run.stderr || 'Topic sample failed.',
                  severity: 'error' as const,
                },
              ]
            : [],
          suggestions: [],
          truncated: run.truncated,
        }),
      );
    },
  });

  pi.registerTool({
    name: 'ros_topic_publish',
    label: 'ROS Topic Publish',
    description:
      'Preview or perform one bounded ROS 2 topic publish. Requires explicit execute=true and interactive confirmation; repeated publishing is not supported.',
    promptSnippet: 'Preview or explicitly confirm one ROS 2 topic publish',
    promptGuidelines: [
      'Use ros_topic_publish with execute false first; publishing to actuation topics (cmd_vel, motors, joint commands) can move the robot and needs interactive confirmation.',
      'Never retry ros_topic_publish after a cancelled or denied confirmation; ask the user instead.',
    ],
    parameters: Type.Object({
      topic: Type.String(),
      type: Type.String(),
      message: Type.String(),
      execute: Type.Optional(Type.Boolean()),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const highRisk = isHighRiskTopic(params.topic);
      return text(
        await runControlFlow(ctx, params.execute, signal, {
          args: ['topic', 'pub', '--once', params.topic, params.type, params.message],
          previewSummary: 'Publish command preview generated; no message was sent.',
          previewWarning: {
            code: 'ACTUATION_PREVIEW',
            message: 'Publishing can affect a running robot.',
          },
          previewSuggestions: [
            {
              message: 'Set execute=true only after reviewing topic, type, and payload.',
              confidence: 'high',
            },
          ],
          evidenceKind: 'topic_publish',
          evidence: { topic: params.topic, highRisk },
          confirmTitle: highRisk
            ? 'Confirm ROS topic publish (ACTUATION TOPIC)'
            : 'Confirm ROS topic publish',
          confirmBody: `${params.topic} (${params.type})\n${previewPayload('message', params.message)}\nOne message will be published. This may affect hardware.${highRisk ? '\nThis topic looks like it drives hardware.' : ''}`,
          noUiMessage: 'Interactive confirmation is required for topic publishing.',
          cancelledMessage: 'Topic publish cancelled by user.',
          successSummary: 'One ROS topic message was published.',
          failureSummary: 'ROS topic publish failed.',
          failureCode: 'PUBLISH_FAILED',
          timeoutMs: 10000,
          maxBytes: 10000,
        }),
      );
    },
  });

  pi.registerTool({
    name: 'ros_param_set',
    label: 'ROS Parameter Set',
    description:
      'Preview or set one parameter on a running ROS 2 node. Requires explicit execute=true and interactive confirmation.',
    promptSnippet: 'Preview or confirm setting a ROS 2 node parameter',
    promptGuidelines: [
      'Use ros_param_set with execute false first; changing parameters can alter running node behaviour and needs interactive confirmation.',
      'Never retry ros_param_set after a cancelled or denied confirmation; ask the user instead.',
    ],
    parameters: Type.Object({
      node: Type.String(),
      name: Type.String(),
      value: Type.String(),
      execute: Type.Optional(Type.Boolean()),
    }),
    async execute(_id, params, signal, _update, ctx) {
      return text(
        await runControlFlow(ctx, params.execute, signal, {
          args: ['param', 'set', params.node, params.name, params.value],
          previewSummary: 'Parameter set command preview generated; no parameter was changed.',
          previewWarning: {
            code: 'PARAMETER_SET_PREVIEW',
            message: 'Setting a parameter changes running node configuration.',
          },
          previewSuggestions: [
            {
              message: 'Set execute=true only after reviewing node, parameter name, and value.',
              confidence: 'high',
            },
          ],
          evidenceKind: 'param_set',
          evidence: { node: params.node, name: params.name },
          confirmTitle: 'Confirm ROS parameter set',
          confirmBody: `${params.node} · ${params.name} = ${previewPayload('value', params.value)}\nThis modifies a running node parameter.`,
          noUiMessage: 'Interactive confirmation is required for setting parameters.',
          cancelledMessage: 'Parameter set cancelled by user.',
          successSummary: `Set parameter ${params.name} on ${params.node}.`,
          failureSummary: 'ROS parameter set failed.',
          failureCode: 'PARAM_SET_FAILED',
          timeoutMs: 10000,
          maxBytes: 10000,
        }),
      );
    },
  });
}
