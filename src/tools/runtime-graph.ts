import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { Type } from 'typebox';
import { result } from '../core/result.ts';
import { runtimeFailure } from './errors.ts';
import {
  snapshotGraph,
  diffGraphs,
  parseGraphSnapshot,
  InvalidGraphSnapshotError,
} from '../runtime/graph.ts';
import { assertGraph } from '../runtime/graph-assert.ts';
import { text } from './common.ts';

export function registerRuntimeGraphTools(pi: ExtensionAPI): void {
  pi.registerTool({
    name: 'ros_graph_snapshot',
    label: 'ROS Graph Snapshot',
    description:
      'Capture a bounded snapshot of ROS 2 nodes, topics with types, and services using ros2 CLI.',
    promptSnippet: 'Capture the current ROS 2 graph',
    promptGuidelines: [
      'Use ros_graph_snapshot to compare runtime state before and after launching nodes.',
    ],
    parameters: Type.Object({}),
    async execute(_id, _params, signal, _update, ctx) {
      const started = Date.now();
      try {
        const data = await snapshotGraph(ctx.cwd, signal);
        return text(
          result(ctx.cwd, started, {
            ok: true,
            summary: `Captured ${data.nodes.length} node(s), ${data.topics.length} topic(s), and ${data.services.length} service(s).`,
            data,
            evidence: [
              {
                kind: 'graph_snapshot',
                nodeCount: data.nodes.length,
                topicCount: data.topics.length,
                serviceCount: data.services.length,
              },
            ],
            warnings: [],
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
    name: 'ros_graph_diff',
    label: 'ROS Graph Diff',
    description:
      'Compare a saved ROS graph snapshot with a current live snapshot or another supplied snapshot.',
    promptSnippet: 'Compare ROS 2 graph snapshots',
    parameters: Type.Object({ previous: Type.Unknown(), current: Type.Optional(Type.Unknown()) }),
    async execute(_id, params, signal, _update, ctx) {
      const started = Date.now();
      try {
        const previous = parseGraphSnapshot(params.previous, 'previous snapshot');
        const current =
          params.current === undefined
            ? await snapshotGraph(ctx.cwd, signal)
            : parseGraphSnapshot(params.current, 'current snapshot');
        const data = diffGraphs(previous, current);
        return text(
          result(ctx.cwd, started, {
            ok: true,
            summary: 'ROS graph comparison completed.',
            data,
            evidence: [{ kind: 'graph_diff', data }],
            warnings: [],
            errors: [],
            suggestions: [],
          }),
        );
      } catch (error) {
        return text(
          runtimeFailure(
            ctx.cwd,
            started,
            error,
            error instanceof InvalidGraphSnapshotError ? 'INVALID_ARGUMENT' : 'GRAPH_UNAVAILABLE',
          ),
        );
      }
    },
  });

  pi.registerTool({
    name: 'ros_graph_assert',
    label: 'ROS Graph Assert',
    description:
      'Compare an expected ROS graph shape with a current or supplied snapshot and report missing or unexpected resources. Read-only.',
    promptSnippet: 'Assert the expected ROS 2 graph state',
    parameters: Type.Object({
      expected: Type.Object({
        nodes: Type.Array(Type.String()),
        topics: Type.Array(Type.String()),
        services: Type.Array(Type.String()),
      }),
      current: Type.Optional(Type.Unknown()),
      mode: Type.Optional(
        Type.Union([Type.Literal('subset'), Type.Literal('exact')], {
          description:
            'subset (default): fail only on missing resources. exact: also fail on unexpected resources, ignoring ROS infrastructure (/rosout, /parameter_events, parameter services).',
        }),
      ),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const started = Date.now();
      try {
        const current =
          params.current === undefined
            ? await snapshotGraph(ctx.cwd, signal)
            : parseGraphSnapshot(params.current, 'current snapshot');
        const shape = {
          nodes: current.nodes,
          topics: current.topics.map((topic) => topic.name),
          services: current.services,
        };
        const data = assertGraph(params.expected, shape, params.mode ?? 'subset');
        return text(
          result(ctx.cwd, started, {
            ok: data.ok,
            summary: data.ok
              ? 'ROS graph matches the expected shape.'
              : 'ROS graph differs from the expected shape.',
            data,
            evidence: [
              ...data.missing.nodes.map((name) => ({ kind: 'missing_node', name })),
              ...data.missing.topics.map((name) => ({ kind: 'missing_topic', name })),
              ...data.unexpected.nodes.map((name) => ({ kind: 'unexpected_node', name })),
              ...data.unexpected.topics.map((name) => ({ kind: 'unexpected_topic', name })),
              ...data.missing.services.map((name) => ({ kind: 'missing_service', name })),
              ...data.unexpected.services.map((name) => ({ kind: 'unexpected_service', name })),
            ],
            warnings: [],
            errors: data.ok
              ? []
              : [
                  {
                    code: 'GRAPH_ASSERTION_FAILED',
                    message: 'Expected ROS graph resources do not match the current graph.',
                    severity: 'error' as const,
                  },
                ],
            suggestions: data.ok
              ? []
              : [
                  {
                    message:
                      'Inspect launch, namespace, discovery, and QoS configuration before changing application code.',
                    confidence: 'high',
                  },
                ],
          }),
        );
      } catch (error) {
        return text(
          runtimeFailure(
            ctx.cwd,
            started,
            error,
            error instanceof InvalidGraphSnapshotError ? 'INVALID_ARGUMENT' : 'GRAPH_UNAVAILABLE',
          ),
        );
      }
    },
  });
}
