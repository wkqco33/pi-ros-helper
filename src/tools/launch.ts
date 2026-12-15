import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { Type } from 'typebox';
import { dirname, resolve } from 'node:path';
import { stat } from 'node:fs/promises';
import { failure, result } from '../core/result.ts';
import { runRosCommand } from '../core/ros-runner.ts';
import { assertRosStarted } from '../core/ros-missing.ts';
import { analyzeLaunch } from '../launch/analyze.ts';
import { validateLaunch } from '../launch/validate.ts';
import { runtimeFailure } from './errors.ts';
import { tailOutput, text } from './common.ts';

export function registerLaunchTools(pi: ExtensionAPI): void {
  pi.registerTool({
    name: 'ros_launch_preview',
    label: 'ROS Launch Preview',
    description:
      'Resolve launch arguments with ros2 launch --show-args without starting nodes or processes.',
    promptSnippet: 'Preview ROS 2 launch arguments without launching',
    parameters: Type.Object({
      package: Type.String(),
      launchFile: Type.String(),
      arguments: Type.Optional(Type.Array(Type.String())),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const started = Date.now();
      const command = {
        executable: 'ros2',
        args: [
          'launch',
          params.package,
          params.launchFile,
          '--show-args',
          ...(params.arguments ?? []),
        ],
        cwd: ctx.cwd,
      };
      const run = await runRosCommand(command.executable, command.args, {
        cwd: ctx.cwd,
        signal,
        timeoutMs: 15000,
        maxBytes: 50_000,
      });
      try {
        assertRosStarted(run);
      } catch (error) {
        return text(
          runtimeFailure(ctx.cwd, started, error, 'LAUNCH_PREVIEW_FAILED', {
            commands: [command],
          }),
        );
      }
      const failed = run.code !== 0 || run.timedOut || run.cancelled;
      return text(
        result(ctx.cwd, started, {
          ok: !failed,
          summary: failed
            ? 'Launch argument preview failed; no nodes were started.'
            : 'Launch arguments resolved successfully; no nodes were started.',
          data: { stdout: run.stdout, stderr: run.stderr },
          evidence: [
            { kind: 'launch_show_args', package: params.package, launchFile: params.launchFile },
          ],
          warnings: run.truncated
            ? [
                {
                  code: 'OUTPUT_TRUNCATED',
                  message: 'Launch preview output was truncated.',
                  severity: 'warning' as const,
                },
              ]
            : [],
          errors: failed
            ? [
                {
                  code: 'LAUNCH_PREVIEW_FAILED',
                  message: run.stderr || 'ros2 launch --show-args failed.',
                  severity: 'error' as const,
                },
              ]
            : [],
          suggestions: [],
          commands: [command],
          truncated: run.truncated,
        }),
      );
    },
  });

  pi.registerTool({
    name: 'ros_launch_analyze',
    label: 'ROS Launch Analyze',
    description: 'Statically analyze a ROS 2 launch file without executing it.',
    promptSnippet: 'Analyze ROS 2 launch structure',
    parameters: Type.Object({ path: Type.String() }),
    async execute(_id, params, _signal, _update, ctx) {
      const started = Date.now();
      try {
        const data = await analyzeLaunch(params.path);
        return text(
          result(ctx.cwd, started, {
            ok: true,
            summary: `Launch analysis found ${data.nodes.length} node reference(s).`,
            data,
            evidence: [{ kind: 'launch_static_analysis', path: params.path }],
            warnings: data.warnings.map((message) => ({ message, severity: 'warning' as const })),
            errors: [],
            suggestions: [],
          }),
        );
      } catch (error) {
        return text(
          failure(
            ctx.cwd,
            started,
            error instanceof Error ? error.message : String(error),
            'OUTPUT_PARSE_FAILED',
          ),
        );
      }
    },
  });

  pi.registerTool({
    name: 'ros_launch_validate',
    label: 'ROS Launch Validate',
    description:
      'Validate a ROS 2 launch file statically, including included file existence and identifiable nodes. Does not execute the launch file.',
    promptSnippet: 'Validate ROS 2 launch files without starting nodes',
    parameters: Type.Object({ path: Type.String() }),
    async execute(_id, params, _signal, _update, ctx) {
      const started = Date.now();
      try {
        const launchPath = resolve(ctx.cwd, params.path);
        const analysis = await analyzeLaunch(launchPath);
        const existingFiles = [launchPath];
        for (const include of analysis.includes) {
          const candidate = resolve(dirname(analysis.path), include);
          try {
            if ((await stat(candidate)).isFile()) existingFiles.push(candidate);
          } catch {
            // The validator reports missing includes as structured diagnostics.
          }
        }
        const data = validateLaunch(analysis, existingFiles);
        return text(
          result(ctx.cwd, started, {
            ok: data.ok,
            summary: data.ok
              ? 'Launch file passed static validation.'
              : `Launch validation found ${data.missingFiles.length + data.warnings.length} issue(s).`,
            data: { analysis, validation: data },
            evidence: [
              ...data.missingFiles.map((path) => ({ kind: 'missing_launch_file', path })),
              ...data.warnings.map((message) => ({ kind: 'launch_warning', message })),
            ],
            warnings: data.warnings.map((message) => ({
              code: 'LAUNCH_VALIDATION',
              message,
              severity: 'warning' as const,
            })),
            errors: data.missingFiles.map((path) => ({
              code: 'MISSING_LAUNCH_FILE',
              message: `Included launch file does not exist: ${path}`,
              severity: 'error' as const,
              path,
            })),
            suggestions: data.ok
              ? []
              : [
                  {
                    message:
                      'Resolve missing includes or inspect dynamic launch code before executing.',
                    confidence: 'high',
                  },
                ],
          }),
        );
      } catch (error) {
        return text(
          failure(
            ctx.cwd,
            started,
            error instanceof Error ? error.message : String(error),
            'OUTPUT_PARSE_FAILED',
          ),
        );
      }
    },
  });

  pi.registerTool({
    name: 'ros_launch_execute',
    label: 'ROS Launch Execute',
    description:
      'Preview or run a bounded ros2 launch for up to timeoutSeconds, then stop the process and return bounded output. Requires execute=true and interactive confirmation.',
    promptSnippet: 'Preview or run a bounded ROS 2 launch',
    promptGuidelines: [
      'Use ros_launch_execute with execute false first; launching nodes starts processes and requires interactive confirmation.',
      'Never retry ros_launch_execute after a cancelled or denied confirmation; ask the user instead.',
    ],
    parameters: Type.Object({
      package: Type.String(),
      launchFile: Type.String(),
      arguments: Type.Optional(Type.Array(Type.String())),
      timeoutSeconds: Type.Optional(Type.Integer({ minimum: 1, maximum: 60 })),
      execute: Type.Optional(Type.Boolean()),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const started = Date.now();
      const timeoutSeconds = params.timeoutSeconds ?? 10;
      const command = {
        executable: 'ros2',
        args: ['launch', params.package, params.launchFile, ...(params.arguments ?? [])],
        cwd: ctx.cwd,
      };
      if (!params.execute) {
        return text(
          result(ctx.cwd, started, {
            ok: false,
            summary: 'Launch command preview generated; no nodes were started.',
            data: { executed: false, command, timeoutSeconds },
            evidence: [{ kind: 'command_preview', command }],
            warnings: [
              {
                code: 'LAUNCH_PREVIEW',
                message: 'Set execute=true to start the bounded launch after confirmation.',
                severity: 'warning' as const,
              },
            ],
            errors: [],
            suggestions: [
              {
                message: 'Run ros_launch_validate first, then set execute=true.',
                confidence: 'high',
              },
            ],
            commands: [command],
          }),
        );
      }
      if (!ctx.hasUI) {
        return text(
          failure(
            ctx.cwd,
            started,
            'Interactive confirmation is required to execute ros2 launch.',
            'CONFIRMATION_REQUIRED',
            { commands: [command] },
          ),
        );
      }
      const approved = await ctx.ui.confirm(
        'Confirm bounded ROS 2 launch',
        `Package: ${params.package}\nLaunch: ${params.launchFile}\nTimeout: ${timeoutSeconds}s\nArgs: ${(params.arguments ?? []).join(' ') || '(none)'}`,
      );
      if (!approved) {
        return text(
          failure(ctx.cwd, started, 'Launch execution cancelled by user.', 'ACTION_CANCELLED', {
            commands: [command],
          }),
        );
      }
      const run = await runRosCommand(command.executable, command.args, {
        cwd: ctx.cwd,
        signal,
        timeoutMs: timeoutSeconds * 1000,
        maxBytes: 100_000,
      });
      try {
        assertRosStarted(run);
      } catch (error) {
        return text(
          runtimeFailure(ctx.cwd, started, error, 'LAUNCH_FAILED', { commands: [command] }),
        );
      }
      const failed = run.cancelled || (!run.timedOut && run.code !== 0);
      return text(
        result(ctx.cwd, started, {
          ok: !failed,
          summary: run.cancelled
            ? 'Bounded launch was cancelled.'
            : run.timedOut
              ? `Bounded launch ran for ${timeoutSeconds}s and stopped.`
              : failed
                ? `Launch exited early with code ${run.code}.`
                : 'Launch completed cleanly.',
          data: {
            executed: true,
            timedOut: run.timedOut,
            exitCode: run.code,
            stdout: tailOutput(run.stdout),
            stderr: tailOutput(run.stderr),
          },
          evidence: [
            {
              kind: 'launch_execute',
              package: params.package,
              launchFile: params.launchFile,
              timedOut: run.timedOut,
            },
          ],
          warnings: run.truncated
            ? [
                {
                  code: 'OUTPUT_TRUNCATED',
                  message: 'Launch output was truncated.',
                  severity: 'warning' as const,
                },
              ]
            : [],
          errors: failed
            ? [
                {
                  code: 'LAUNCH_FAILED',
                  message: run.stderr || `ros2 launch exited with code ${run.code}.`,
                  severity: 'error' as const,
                },
              ]
            : [],
          suggestions: [],
          commands: [command],
          truncated: run.truncated,
        }),
      );
    },
  });
}
