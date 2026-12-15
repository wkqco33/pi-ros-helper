import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { Type } from 'typebox';
import { failure, result } from '../core/result.ts';
import { runRosCommand } from '../core/ros-runner.ts';
import { assertRosStarted } from '../core/ros-missing.ts';
import { runtimeFailure } from './errors.ts';
import { diagnoseTf } from '../runtime/tf.ts';
import { inspectQos } from '../runtime/qos.ts';
import { text } from './common.ts';

export function registerRuntimeInspectTools(pi: ExtensionAPI): void {
  pi.registerTool({
    name: 'ros_tf_diagnose',
    label: 'ROS TF Diagnose',
    description:
      'Check whether a bounded TF2 lookup succeeds between two frames and summarize common failures.',
    promptSnippet: 'Diagnose a ROS 2 TF transform lookup',
    parameters: Type.Object({
      source: Type.String(),
      target: Type.String(),
      timeoutSeconds: Type.Optional(Type.Integer({ minimum: 1, maximum: 15 })),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const started = Date.now();
      try {
        const data = await diagnoseTf(
          ctx.cwd,
          params.source,
          params.target,
          signal,
          (params.timeoutSeconds ?? 3) * 1000,
        );
        return text(
          result(ctx.cwd, started, {
            ok: data.available,
            summary: data.available
              ? `Transform ${params.source} -> ${params.target} is available.`
              : `Transform ${params.source} -> ${params.target} is unavailable.`,
            data,
            evidence: data.issues.map((message) => ({ kind: 'tf_issue', message })),
            warnings: data.issues.map((message) => ({
              code: 'TF_DIAGNOSTIC',
              message,
              severity: 'warning' as const,
            })),
            errors: [],
            suggestions: [],
          }),
        );
      } catch (error) {
        return text(runtimeFailure(ctx.cwd, started, error, 'GRAPH_UNAVAILABLE'));
      }
    },
  });

  pi.registerTool({
    name: 'ros_qos_check',
    label: 'ROS QoS Check',
    description:
      'Inspect publisher/subscriber QoS for a ROS 2 topic and report likely compatibility mismatches.',
    promptSnippet: 'Check ROS 2 topic QoS compatibility',
    promptGuidelines: [
      'Use ros_qos_check when discovery succeeds but a subscriber receives no messages.',
    ],
    parameters: Type.Object({ topic: Type.String() }),
    async execute(_id, params, signal, _update, ctx) {
      const started = Date.now();
      try {
        const data = await inspectQos(ctx.cwd, params.topic, signal);
        return text(
          result(ctx.cwd, started, {
            ok: data.compatibility !== 'potential_mismatch',
            summary: data.notes.length
              ? `Potential QoS mismatch detected on ${params.topic}.`
              : `No obvious QoS mismatch detected on ${params.topic}.`,
            data,
            evidence: data.notes.map((message) => ({ kind: 'qos_mismatch', message })),
            warnings: data.notes.map((message) => ({
              code: 'QOS_MISMATCH',
              message,
              severity: 'warning' as const,
            })),
            errors: [],
            suggestions: data.notes.length
              ? [
                  {
                    message:
                      'Compare reliability and durability with the intended QoS profile, especially sensor data topics.',
                    confidence: 'high' as const,
                  },
                ]
              : [],
          }),
        );
      } catch (error) {
        return text(runtimeFailure(ctx.cwd, started, error, 'GRAPH_UNAVAILABLE'));
      }
    },
  });

  pi.registerTool({
    name: 'ros_interface_show',
    label: 'ROS Interface Show',
    description:
      'Inspect a ROS 2 msg, srv, or action interface definition using ros2 interface show. Read-only.',
    promptSnippet: 'Show a ROS 2 message, service, or action definition',
    parameters: Type.Object({
      type: Type.String({
        description:
          'Fully qualified interface type, e.g. std_msgs/msg/String or std_srvs/srv/SetBool',
      }),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const started = Date.now();
      try {
        const run = await runRosCommand('ros2', ['interface', 'show', params.type], {
          cwd: ctx.cwd,
          signal,
          timeoutMs: 5000,
          maxBytes: 50_000,
        });
        assertRosStarted(run);
        if (run.cancelled) {
          return text(
            failure(ctx.cwd, started, 'Interface lookup was cancelled.', 'COMMAND_CANCELLED'),
          );
        }
        if (run.timedOut) {
          return text(
            failure(
              ctx.cwd,
              started,
              run.stderr || `Interface ${params.type} lookup timed out.`,
              'COMMAND_TIMEOUT',
            ),
          );
        }
        if (run.code !== 0) {
          return text(
            failure(
              ctx.cwd,
              started,
              run.stderr || `Interface ${params.type} not found.`,
              'INTERFACE_NOT_FOUND',
            ),
          );
        }
        return text(
          result(ctx.cwd, started, {
            ok: true,
            summary: `Retrieved definition for ${params.type}.`,
            data: { type: params.type, definition: run.stdout.trim() },
            evidence: [{ kind: 'interface_show', type: params.type }],
            warnings: [],
            errors: [],
            suggestions: [],
          }),
        );
      } catch (error) {
        return text(runtimeFailure(ctx.cwd, started, error, 'INTERFACE_UNAVAILABLE'));
      }
    },
  });
}
