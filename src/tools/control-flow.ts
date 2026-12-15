import { failure, result } from '../core/result.ts';
import { runRosCommand } from '../core/ros-runner.ts';
import { assertRosStarted } from '../core/ros-missing.ts';
import { runtimeFailure } from './errors.ts';

/** The slice of the pi tool context a confirmed control call needs. */
export interface ControlContext {
  cwd: string;
  hasUI: boolean;
  ui: { confirm(title: string, body: string): Promise<boolean> };
}

export interface ControlSpec {
  args: string[];
  previewSummary: string;
  previewWarning: { code: string; message: string };
  previewSuggestions?: { message: string; confidence: 'high' | 'medium' | 'low' }[];
  /** Extra fields on the preview and success evidence (for example `highRisk`). */
  evidence?: Record<string, unknown>;
  evidenceKind: string;
  confirmTitle: string;
  /** Shown to the user before approval; include the exact payload. */
  confirmBody: string;
  noUiMessage: string;
  cancelledMessage: string;
  successSummary: string;
  failureSummary: string;
  failureCode: string;
  timeoutCode?: string;
  /** Extra warning added when the client was killed by the timeout. */
  timeoutWarning?: string;
  timeoutMs: number;
  maxBytes: number;
}

const PAYLOAD_LIMIT = 500;

/** Bound a payload for display so a huge message cannot bury the confirmation. */
export function previewPayload(label: string, payload: string): string {
  const shown =
    payload.length > PAYLOAD_LIMIT
      ? `${payload.slice(0, PAYLOAD_LIMIT)}… (+${payload.length - PAYLOAD_LIMIT} chars)`
      : payload;
  return `${label}: ${shown}`;
}

/**
 * Shared preview -> confirm -> execute flow for the state-changing ROS tools.
 * A preview runs nothing and therefore reports `ok: false`.
 */
export async function runControlFlow(
  ctx: ControlContext,
  execute: boolean | undefined,
  signal: AbortSignal | undefined,
  spec: ControlSpec,
) {
  const started = Date.now();
  const command = { executable: 'ros2', args: spec.args, cwd: ctx.cwd };
  if (!execute)
    return result(ctx.cwd, started, {
      ok: false,
      summary: spec.previewSummary,
      evidence: [{ kind: 'command_preview', ...command, ...spec.evidence }],
      warnings: [{ ...spec.previewWarning, severity: 'warning' as const }],
      errors: [],
      suggestions: spec.previewSuggestions ?? [],
      commands: [command],
    });
  if (!ctx.hasUI)
    return failure(ctx.cwd, started, spec.noUiMessage, 'UNSAFE_OPERATION_DENIED', {
      commands: [command],
    });
  if (!(await ctx.ui.confirm(spec.confirmTitle, spec.confirmBody)))
    return failure(ctx.cwd, started, spec.cancelledMessage, 'UNSAFE_OPERATION_DENIED', {
      commands: [command],
    });
  const run = await runRosCommand(command.executable, command.args, {
    cwd: ctx.cwd,
    signal,
    timeoutMs: spec.timeoutMs,
    maxBytes: spec.maxBytes,
  });
  try {
    assertRosStarted(run);
  } catch (error) {
    return runtimeFailure(ctx.cwd, started, error, spec.failureCode, { commands: [command] });
  }
  const ok = run.code === 0 && !run.timedOut && !run.cancelled;
  const code = run.cancelled
    ? 'COMMAND_CANCELLED'
    : run.timedOut
      ? (spec.timeoutCode ?? 'COMMAND_TIMEOUT')
      : spec.failureCode;
  return result(ctx.cwd, started, {
    ok,
    summary: ok
      ? spec.successSummary
      : run.timedOut
        ? `${spec.failureSummary} (timed out)`
        : spec.failureSummary,
    data: { stdout: run.stdout, stderr: run.stderr },
    evidence: [{ kind: spec.evidenceKind, ...spec.evidence }],
    warnings:
      (run.timedOut || run.cancelled) && spec.timeoutWarning
        ? [
            {
              code: 'EFFECT_MAY_CONTINUE',
              message: spec.timeoutWarning,
              severity: 'warning' as const,
            },
          ]
        : [],
    errors: ok
      ? []
      : [{ code, message: run.stderr || spec.failureSummary, severity: 'error' as const }],
    suggestions: [],
    commands: [command],
    truncated: run.truncated,
  });
}
