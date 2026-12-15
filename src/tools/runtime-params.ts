import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { Type } from 'typebox';
import { result } from '../core/result.ts';
import { runtimeFailure } from './errors.ts';
import { inspectParameters, diffParameters } from '../runtime/params.ts';
import { validateParameterContract } from '../runtime/parameter-contract.ts';
import { text } from './common.ts';

export function registerRuntimeParamTools(pi: ExtensionAPI): void {
  pi.registerTool({
    name: 'ros_param_inspect',
    label: 'ROS Parameters',
    description: 'Dump parameters from a running ROS 2 node with likely secret values redacted.',
    promptSnippet: 'Inspect ROS 2 node parameters',
    parameters: Type.Object({ node: Type.String() }),
    async execute(_id, params, signal, _update, ctx) {
      const started = Date.now();
      try {
        const data = await inspectParameters(ctx.cwd, params.node, signal);
        return text(
          result(ctx.cwd, started, {
            ok: true,
            summary: `Read ${Object.keys(data.parameters).length} parameter(s) from ${params.node}.`,
            data,
            evidence: [{ kind: 'parameters', node: params.node }],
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
    name: 'ros_param_diff',
    label: 'ROS Parameter Diff',
    description:
      'Compare two parameter maps supplied as JSON objects without changing a running node.',
    promptSnippet: 'Compare ROS 2 parameter sets',
    parameters: Type.Object({
      left: Type.Record(Type.String(), Type.String()),
      right: Type.Record(Type.String(), Type.String()),
    }),
    async execute(_id, params, _signal, _update, ctx) {
      const started = Date.now();
      const data = diffParameters(params.left, params.right);
      return text(
        result(ctx.cwd, started, {
          ok: true,
          summary: data.length
            ? `${data.length} parameter difference(s) found.`
            : 'Parameter sets are identical.',
          data,
          evidence: [{ kind: 'parameter_diff', count: data.length }],
          warnings: [],
          errors: [],
          suggestions: [],
        }),
      );
    },
  });

  pi.registerTool({
    name: 'ros_parameter_validate',
    label: 'ROS Parameter Validate',
    description:
      'Compare declared ROS 2 parameter types with a supplied configuration map without changing a running node. Read-only.',
    promptSnippet: 'Validate a ROS 2 parameter configuration contract',
    parameters: Type.Object({
      declared: Type.Record(Type.String(), Type.String(), {
        description: 'Parameter name to declared type, e.g. queue_depth: integer',
      }),
      configured: Type.Record(Type.String(), Type.String(), {
        description: 'Parameter name to configured scalar value as text',
      }),
    }),
    async execute(_id, params, _signal, _update, ctx) {
      const started = Date.now();
      const data = validateParameterContract(params.declared, params.configured);
      return text(
        result(ctx.cwd, started, {
          ok: data.ok,
          summary: data.ok
            ? 'Parameter configuration matches the declared contract.'
            : `Parameter contract has ${data.missing.length + data.unknown.length + data.typeMismatches.length} issue(s).`,
          data,
          evidence: [
            ...data.missing.map((name) => ({ kind: 'missing_parameter', name })),
            ...data.unknown.map((name) => ({ kind: 'unknown_parameter', name })),
            ...data.typeMismatches.map((item) => ({ kind: 'parameter_type_mismatch', ...item })),
          ],
          warnings: [
            ...data.missing.map((name) => ({
              code: 'MISSING_PARAMETER',
              message: `${name} is declared but not configured.`,
              severity: 'warning' as const,
            })),
            ...data.unknown.map((name) => ({
              code: 'UNKNOWN_PARAMETER',
              message: `${name} is configured but not declared.`,
              severity: 'warning' as const,
            })),
          ],
          errors: data.typeMismatches.map((item) => ({
            code: 'PARAMETER_TYPE_MISMATCH',
            message: `${item.name} expects ${item.expected} but looks like ${item.actual}.`,
            severity: 'error' as const,
          })),
          suggestions: data.ok
            ? []
            : [
                {
                  message:
                    'Review the parameter declaration and YAML/launch value before starting the node.',
                  confidence: 'high',
                },
              ],
        }),
      );
    },
  });
}
