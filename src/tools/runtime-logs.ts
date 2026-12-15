import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { resolve } from 'node:path';
import { Type } from 'typebox';
import { failure, result } from '../core/result.ts';
import { analyzeLog } from '../runtime/logs.ts';
import { text } from './common.ts';

export function registerRuntimeLogTools(pi: ExtensionAPI): void {
  pi.registerTool({
    name: 'ros_log_analyze',
    label: 'ROS Log Analyze',
    description:
      'Analyze a ROS or colcon log file, summarize errors/warnings, and collapse repeated lines.',
    promptSnippet: 'Analyze ROS 2 logs and find repeated errors',
    parameters: Type.Object({ path: Type.String() }),
    async execute(_id, params, signal, _update, ctx) {
      const started = Date.now();
      try {
        const data = await analyzeLog(resolve(ctx.cwd, params.path), signal);
        return text(
          result(ctx.cwd, started, {
            ok: !data.truncated && data.errors.length === 0 && data.testFailures.length === 0,
            truncated: data.truncated,
            summary: `Analyzed ${data.lines} log line(s) and sampled ${data.errors.length} error(s), ${data.warnings.length} warning(s), and ${data.testFailures.length} failing test line(s).`,
            data,
            evidence: [
              { kind: 'log_summary', path: params.path },
              ...data.testFailures.map((line) => ({ kind: 'test_failure', message: line })),
            ],
            warnings: [
              ...(data.truncated
                ? [
                    {
                      code: 'LOG_TRUNCATED',
                      message:
                        'The log exceeded an analysis limit. Use a smaller log segment for complete results.',
                      severity: 'warning' as const,
                    },
                  ]
                : []),
              ...(data.warnings.length
                ? [
                    {
                      code: 'LOG_WARNINGS',
                      message: `Sampled ${data.warnings.length} warning line(s).`,
                      severity: 'warning' as const,
                    },
                  ]
                : []),
            ],
            errors: [
              ...(data.errors.length
                ? [
                    {
                      code: 'LOG_ERRORS',
                      message: `Sampled ${data.errors.length} error line(s).`,
                      severity: 'error' as const,
                    },
                  ]
                : []),
              ...(data.testFailures.length
                ? [
                    {
                      code: 'TEST_FAILURE',
                      message: `Sampled ${data.testFailures.length} failing test line(s).`,
                      severity: 'error' as const,
                    },
                  ]
                : []),
            ],
            suggestions: [],
          }),
        );
      } catch (error) {
        return text(
          failure(
            ctx.cwd,
            started,
            signal?.aborted
              ? 'ROS log analysis was cancelled.'
              : error instanceof Error
                ? error.message
                : String(error),
            signal?.aborted ? 'COMMAND_CANCELLED' : 'OUTPUT_PARSE_FAILED',
          ),
        );
      }
    },
  });
}
